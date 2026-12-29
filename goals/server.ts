// The goals plugin on the server: its board, and the routine that sends the reminders.
import {
	type Ctx,
	contribute,
	defineFacet,
	type PiRoamPrincipal,
	reportError,
	sleep,
} from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { PushSender } from "../push/contract.server.ts";
import { clock } from "./calendar.ts";
import { BoardKind, GoalsApp } from "./contract.ts";
import { goalsPlugin } from "./plugin.ts";
import { brief, due, type ReminderKind, review } from "./reminders.ts";
import { GoalsStore, serveStore } from "./store.ts";

const CHECK_MS = 30_000;
/** After a send a device missed: its push service may be down, or the Pi offline. */
const RETRY_MS = 5 * 60_000;
/** The push message's bounds (`PushMessage`). */
const BODY_MAX = 1_000;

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
				addGoal: (args, ctx) => store.addGoal(args, ctx),
				editGoal: (args, ctx) => store.editGoal(args, ctx),
				setGoal: (args, ctx) => store.setGoal(args, ctx),
				setProgress: (args, ctx) => store.setProgress(args, ctx),
				carryGoal: (args, ctx) => store.carryGoal(args, ctx),
				addBook: (args, ctx) => store.addBook(args, ctx),
				editBook: (args, ctx) => store.editBook(args, ctx),
				linkBook: (args, ctx) => store.linkBook(args, ctx),
				logPage: (args, ctx) => store.logPage(args, ctx),
				removeBook: (args, ctx) => store.removeBook(args, ctx),
				addLearning: (args, ctx) => store.addLearning(args, ctx),
				pauseLearning: (args, ctx) => store.pauseLearning(args, ctx),
				removeLearning: (args, ctx) => store.removeLearning(args, ctx),
				linkChat: (args, ctx) => store.linkChat(args, ctx),
				addProject: (args, ctx) => store.addProject(args, ctx),
				setNext: (args, ctx) => store.setNext(args, ctx),
				removeProject: (args, ctx) => store.removeProject(args, ctx),
				setSchedule: (args, ctx) => store.setSchedule(args, ctx),
			};
		},
	});
	contribute(host, goalsPlugin.id("reminders"), (self) => {
		self.onLive(async (ctx) => {
			// Not stored: a restart before the last device has it sends to all again, which replaces what they show.
			const missed: Missed = new Map();
			for (;;) {
				let wait = CHECK_MS;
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

/** Sends the reminder due at `now`, if any; `false` when it should be tried again. */
export async function remind(now: number, missed: Missed, ctx: Ctx<PiRoamPrincipal>): Promise<boolean> {
	const store = await ctx.get(GoalsStore, {});
	try {
		const schedule = store.schedule.value;
		const kind = due(now, store.sent.value, schedule);
		if (kind === undefined) return true;
		const { day } = clock(now, schedule.timeZone);
		const { title, body } = (kind === "brief" ? brief : review)(store.board.value, now, schedule);
		const sender = await ctx.get(PushSender, {});
		try {
			const message = {
				title,
				body: body.slice(0, BODY_MAX),
				path: `/?app=${GoalsApp}`,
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
