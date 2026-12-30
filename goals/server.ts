// The goals plugin on the server: its board, and the routine that sends the reminders.
import {
	type Ctx,
	contribute,
	defineFacet,
	invalid,
	type PiRoamPrincipal,
	reportError,
	type SessionId,
	sleep,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { ServerRuntime, Things, thingServer } from "@earendil-works/pi-roam/v1/server";
import { PushSender } from "../push/contract.server.ts";
import { clock } from "./calendar.ts";
import { CardPoster } from "./card-contract.ts";
import { BoardKind, GoalsApp } from "./contract.ts";
import { messages } from "./messages.ts";
import { goalsPlugin } from "./plugin.ts";
import { brief, cardOf, due, type ReminderKind, review } from "./reminders.ts";
import { GoalsStore, serveStore } from "./store.ts";

const CHECK_MS = 30_000;
/** After a send a device missed: its push service may be down, or the Pi offline. */
const RETRY_MS = 5 * 60_000;
/** The push message's bounds (`PushMessage`). */
const BODY_MAX = 1_000;

/** The longest a card may hold up the notifications: a chat's worker may not start. */
const POST_MS = 60_000;

/** The devices that missed a day's reminder, to try again: not all of them, as the others have it. */
export type Missed = Map<ReminderKind, { readonly day: string; readonly devices: string[] }>;

export default defineFacet((host) => {
	serveStore(host);
	thingServer(host, BoardKind, {
		implement: ({ self }) => {
			const store = self.get(GoalsStore, {});
			return {
				board: () => store.board,
				schedule: () => store.schedule,
				chat: () => store.chat,
				addGoal: (args, ctx) => store.addGoal(args, ctx),
				editGoal: (args, ctx) => store.editGoal(args, ctx),
				setGoal: (args, ctx) => store.setGoal(args, ctx),
				setProgress: (args, ctx) => store.setProgress(args, ctx),
				carryGoal: (args, ctx) => store.carryGoal(args, ctx),
				addBook: (args, ctx) => store.addBook(args, ctx),
				editBook: (args, ctx) => store.editBook(args, ctx),
				logPage: (args, ctx) => store.logPage(args, ctx),
				removeBook: (args, ctx) => store.removeBook(args, ctx),
				addProject: (args, ctx) => store.addProject(args, ctx),
				setNext: (args, ctx) => store.setNext(args, ctx),
				removeProject: (args, ctx) => store.removeProject(args, ctx),
				setSchedule: (args, ctx) => store.setSchedule(args, ctx),
				briefHere: async ({ here }, ctx) => {
					// Its own chat alone, so nobody sends the goals to someone else's.
					const own = ctx.principal?.kind === "worker" ? ctx.principal.session : undefined;
					if (here && own === undefined)
						throw invalid("args", "goals: a chat's agent brings the brief to its own chat", {
							message: messages.message("askInChat"),
						});
					if (!here && own !== undefined && store.chat.value !== own) return null;
					return store.setChat({ session: here ? own! : null }, ctx);
				},
			};
		},
	});
	contribute(host, goalsPlugin.id("reminders"), (self) => {
		const runtime = self.registry(ServerRuntime);
		self.onLive(async (ctx) => {
			// Not stored: a restart before the last device has it sends to all again, which replaces what they show.
			const missed: Missed = new Map();
			for (;;) {
				let wait = CHECK_MS;
				try {
					const timed = withAbortSignal(AbortSignal.timeout(POST_MS), ctx);
					await runtime.value.host.root((root) => postCard(Date.now(), root), timed);
				} catch (error) {
					ctx.abortSignal?.throwIfAborted();
					reportError("goals: a card was not posted", error, ctx);
					wait = RETRY_MS;
				}
				try {
					if (!(await remind(Date.now(), missed, ctx))) wait = RETRY_MS;
				} catch (error) {
					ctx.abortSignal?.throwIfAborted();
					reportError("goals: a reminder was not sent", error, ctx);
					wait = RETRY_MS;
				}
				await sleep(wait, ctx);
			}
		});
	});
});

/** The chat with the cards; none once it is archived or gone. */
async function chatOf(session: SessionId | null, ctx: Ctx<PiRoamPrincipal>): Promise<SessionId | null> {
	if (session === null) return null;
	const things = await ctx.get(Things, {});
	try {
		const [found] = await things.archivedOf({ workspaces: [session] }, ctx);
		return found?.archived === false ? session : null;
	} finally {
		things.release();
	}
}

/** Posts the card due at `now` in the chat, if any; one whose agent is answering gets it at a later call. */
export async function postCard(now: number, ctx: Ctx<PiRoamPrincipal>): Promise<void> {
	const store = await ctx.get(GoalsStore, {});
	try {
		const schedule = store.schedule.value;
		const kind = due(now, store.posted.value, schedule);
		const session = kind === undefined ? null : await chatOf(store.chat.value, ctx);
		if (kind === undefined || session === null) return;
		const board = store.board.value;
		const card = cardOf(kind, board, now, schedule);
		const { title, body } = (kind === "brief" ? brief : review)(board, now, schedule);
		const poster = await ctx.get(CardPoster, { session });
		try {
			const { posted } = await poster.post({ card, text: `${title}\n${body}` }, ctx);
			if (posted) await store.markPosted({ kind, day: card.day }, ctx);
		} finally {
			poster.release();
		}
	} finally {
		store.release();
	}
}

/** Sends the reminder due at `now`, if any; `false` when it should be tried again. */
export async function remind(now: number, missed: Missed, ctx: Ctx<PiRoamPrincipal>): Promise<boolean> {
	const store = await ctx.get(GoalsStore, {});
	try {
		const schedule = store.schedule.value;
		const kind = due(now, store.sent.value, schedule);
		if (kind === undefined) return true;
		const { day } = clock(now, schedule.timeZone);
		const { title, body } = (kind === "brief" ? brief : review)(store.board.value, now, schedule);
		const chat = await chatOf(store.chat.value, ctx);
		const sender = await ctx.get(PushSender, {});
		try {
			const message = {
				title,
				body: body.slice(0, BODY_MAX),
				path: chat === null ? `/?app=${GoalsApp}` : `/at/w/${chat}?from=${CodingApp}`,
				tag: `goals-${kind}`,
				picture: kind === "brief" ? "morning" : "evening",
			} as const;
			const again = missed.get(kind);
			const { failed } =
				again?.day === day
					? await sender.resend({ message, devices: again.devices }, ctx)
					: await sender.send(message, ctx);
			if (failed.length > 0) {
				missed.set(kind, { day, devices: failed });
				return false;
			}
			missed.delete(kind);
		} finally {
			sender.release();
		}
		// With no device on it counts as sent: turning one on later shouldn't bring that day's message.
		await store.markSent({ kind, day }, ctx);
		return true;
	} finally {
		store.release();
	}
}
