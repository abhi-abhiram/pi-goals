// The session notifications on the server: a person's choices, what their pages say is in front, the sessions' asks, and
// the routine that follows every session's work.
import {
	allow,
	anyOf,
	attention,
	constant,
	contribute,
	defineFacet,
	deny,
	PI_WORKSPACE,
	reportError,
	SelectionList,
	type SelectionRow,
	sessionOf,
	touchedWithin,
	untilAborted,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime, serveSelections } from "@earendil-works/pi-roam/v1/server";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { SessionSummary, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { Notifier, serveNotifier } from "./notifier.ts";
import { AtDesk, InFront, MyNotices, SessionAsks } from "./own.ts";
import { noticesPlugin } from "./plugin.ts";
import { NoticesStore, serveStore } from "./store.ts";
import { type SessionFacts, Turns } from "./turns.ts";

/** The sessions at work, and those whose work just ended: a run too short to be seen at work is among the latter. */
const ActiveSessions = noticesPlugin.selection("active", {
	kinds: [SessionWorkspace],
	depth: "everything",
	where: anyOf(attention("working", "failed"), touchedWithin(10 * 60_000, SessionSummary.field("answeredAt"))),
	sort: [{ by: "touchedAt", dir: "desc" }],
});

const NOT_PERSON = deny("session notifications: people only");
const NOT_ITS_WORKER = deny("session notifications: the session's own worker only");

export default defineFacet((host, self) => {
	serveStore(host);
	serveNotifier(host);
	serveSelections(host, [ActiveSessions]);
	host.serve(
		MyNotices,
		(_params, _principal, { person }, self) => {
			const store = self.get(NoticesStore, {});
			return {
				on: self.derive([store.choices], ([choices]) => !choices[person]?.off),
				muted: self.derive([store.choices], ([choices]) => choices[person]?.muted ?? []),
				setOn: ({ on }, ctx) => store.setOn({ person, on }, ctx),
				setMuted: ({ session, muted }, ctx) => store.setMuted({ person, session, muted }, ctx),
			};
		},
		{
			admit: (_params, principal) =>
				constant(principal.kind === "person" ? allow({ person: principal.person }) : NOT_PERSON),
		},
	);
	for (const Said of [InFront, AtDesk])
		host.serve(Said, () => ({}), {
			admit: (_params, principal) => constant(principal.kind === "person" ? allow({}) : NOT_PERSON),
		});
	host.serve(
		SessionAsks,
		({ session }, _principal, _admitted, self) => {
			const notifier = self.get(Notifier, {});
			const runtime = self.registry(ServerRuntime);
			return {
				asked: async ({ request, type }, ctx) => {
					// As the server: a worker may not ask who else is let in on its session.
					await runtime.value.host.root(async (root) => {
						const place = await root.get(Workspace, { workspace: session });
						const { name } = place.info.value;
						place.release();
						await notifier.asked({ session, name, request, type }, root);
					}, ctx);
					return null;
				},
			};
		},
		{
			admit: ({ session }, principal) =>
				constant(principal.kind === "worker" && principal.session === session ? allow({}) : NOT_ITS_WORKER),
		},
	);
	self.contribute(SessionRemoved, async (session, ctx) => {
		const store = await ctx.get(NoticesStore, {});
		await store.forget({ session }, ctx);
		store.release();
	});
	contribute(host, noticesPlugin.id("watch"), (self) => {
		const notifier = self.get(Notifier, {});
		self.onLive(async (ctx) => {
			const { list, more } = await ctx.get(SelectionList, {
				screen: noticesPlugin.id("watch"),
				selection: ActiveSessions.name,
				workspace: PI_WORKSPACE,
			});
			const since = Date.now();
			const watch = await list.watch(ctx);
			let turns: Turns | undefined;
			const look = async () => {
				// The whole list: a session long at work is far down it.
				while (list.value.moreAfter) await more(ctx);
				const rows = list.value.rows.map((row) => factsOf(row as SelectionRow<WorkspaceId>));
				if (turns === undefined) {
					turns = new Turns(rows, since);
					return;
				}
				// Not waited for: reading one session's answer holds up no other's.
				for (const { session, name, kind } of turns.next(rows))
					void notifier
						.ended({ session: sessionOf(session as WorkspaceId), name, kind }, ctx)
						.catch((error: unknown) => {
							if (ctx.abortSignal?.aborted !== true)
								reportError("session notifications: one was not sent", error, ctx);
						});
			};
			try {
				await look();
				watch.start(async (call) => {
					if (call.kind === "value") await look();
				});
				await untilAborted(ctx);
			} finally {
				await watch.stop();
			}
		});
	});
});

function factsOf({ row, name, attention, touchedAt, summary }: SelectionRow<WorkspaceId>): SessionFacts {
	// The summary is an open map: each value's type is told by `typeof`.
	const run = summary?.run;
	const answeredAt = summary?.answeredAt;
	return {
		session: row,
		name,
		attention,
		touchedAt,
		run: typeof run === "string" ? run : "",
		answeredAt: typeof answeredAt === "number" ? answeredAt : 0,
	};
}
