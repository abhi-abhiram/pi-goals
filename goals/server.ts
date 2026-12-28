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
import { brief, due, review } from "./reminders.ts";
import { GoalsStore, serveStore } from "./store.ts";

const CHECK_MS = 30_000;
/** After a send no push service took: it may be down, or the Pi offline. */
const RETRY_MS = 5 * 60_000;
/** The push message's bounds (`PushMessage`). */
const BODY_MAX = 1_000;

export default defineFacet((host) => {
	serveStore(host);
	thingServer(host, BoardKind, {
		implement: ({ self }) => {
			const store = self.get(GoalsStore, {});
			return {
				board: () => store.board,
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
			};
		},
	});
	contribute(host, goalsPlugin.id("reminders"), (self) => {
		self.onLive(async (ctx) => {
			for (;;) {
				let wait = CHECK_MS;
				try {
					if (!(await remind(Date.now(), ctx))) wait = RETRY_MS;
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
export async function remind(now: number, ctx: Ctx<PiRoamPrincipal>): Promise<boolean> {
	const store = await ctx.get(GoalsStore, {});
	try {
		const kind = due(now, store.sent.value);
		if (kind === undefined) return true;
		const { title, body } = (kind === "brief" ? brief : review)(store.board.value, now);
		const sender = await ctx.get(PushSender, {});
		try {
			const { devices, sent } = await sender.send(
				{
					title,
					body: body.slice(0, BODY_MAX),
					path: `/?app=${GoalsApp}`,
					tag: `goals-${kind}`,
					picture: kind === "brief" ? "morning" : "evening",
				},
				ctx,
			);
			if (devices > 0 && sent === 0) return false;
		} finally {
			sender.release();
		}
		// With no device on it counts as sent: turning one on at 9 shouldn't bring the 8 AM message.
		await store.markSent({ kind, day: clock(now).day }, ctx);
		return true;
	} finally {
		store.release();
	}
}
