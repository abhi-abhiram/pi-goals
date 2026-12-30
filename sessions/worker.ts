// On a session's worker: tells the server when an agent of the session (a subagent too) asked a person something. Pi Roam
// gives the server no list of open requests, and gives this worker its session's. A request puts its card into the
// conversation as a write of its own, which says when to look.
import {
	allow,
	awaitWithContext,
	constant,
	contribute,
	defineFacet,
	deny,
	reportError,
	SessionRequests,
	until,
} from "@earendil-works/pi-roam/v1";
import { conversationId, inputAuthor } from "@earendil-works/pi-roam/v1/harness";
import { LiveDoc, WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import { SessionHarness, SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { FailedRun, SessionAsks } from "./own.ts";
import { noticesPlugin } from "./plugin.ts";

/** The newest open requests looked at: an agent leaves far fewer open. */
const LIMIT = 50;

export default defineFacet((host) => {
	host.serve(
		FailedRun,
		(_params, _principal, _admitted, self) => {
			const harness = self.registry(SessionHarness);
			const settings = self.registry(SessionSettings);
			return {
				byPlugin: async (_args, ctx) => {
					const { durable } = (await until(harness, (value) => value !== undefined, ctx))!;
					const known = await until(settings, (value) => value !== undefined, ctx);
					const main = known?.known ? await durable.conversation(conversationId(known.main), ctx) : undefined;
					const byPlugin = await main?.commit(async (tx) => {
						const first = (await tx.doc(LiveDoc, main.id)).runFailure?.first;
						if (first === undefined) return false;
						const query = { conversationId: main.id, minEntryId: first, order: "ascending" } as const;
						return inputAuthor((await tx.scanEntries(query, 1)).items[0])?.kind === "plugin";
					}, ctx);
					return { byPlugin: byPlugin === true };
				},
			};
		},
		{
			admit: (_params, { kind }) =>
				constant(kind === "server" ? allow({}) : deny("session notifications: the server only")),
		},
	);
	contribute(host, noticesPlugin.id("asks"), (self) => {
		const { session } = self.registry(WorkerRuntime).value;
		const harness = self.registry(SessionHarness);
		const requests = self.get(SessionRequests, { session });
		const asks = self.get(SessionAsks, { session });
		self.onLive(async (ctx) => {
			let wrote = Promise.withResolvers<void>();
			let observation: { detach(): void } | undefined;
			const follow = () => {
				observation?.detach();
				observation = harness.value?.durable.observeCommits({
					advance: ({ changes }) => {
						if (changes.some((change) => change.type === "submission" && change.value.type === "write"))
							wrote.resolve();
					},
					end: () => {},
				});
			};
			const open = async () => (await requests.page({ closed: false, limit: LIMIT }, ctx)).rows;
			const opened = await harness.watch(ctx);
			opened.start(async () => follow());
			follow();
			try {
				// Those open before this worker started were told of then.
				const told = new Set((await open()).map(({ request }) => request));
				for (;;) {
					await awaitWithContext(wrote.promise, ctx);
					wrote = Promise.withResolvers();
					try {
						for (const { request, type } of await open()) {
							if (told.has(request)) continue;
							await asks.asked({ request, type }, ctx);
							told.add(request);
						}
					} catch (error) {
						// Tried again at the next write.
						ctx.abortSignal?.throwIfAborted();
						reportError("session notifications: a request was not told", error, ctx);
					}
				}
			} finally {
				observation?.detach();
				await opened.stop();
			}
		});
	});
});
