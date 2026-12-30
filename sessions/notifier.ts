// Sends a session's notification to the people it is for: those with a device on who may open the session, didn't turn
// notifications off or mute it, and don't have it in front now. Who is at a computer gets it there alone.
import {
	type Ctx,
	type FacetHost,
	method,
	obj,
	oneOf,
	type PersonId,
	type PiRoamPrincipal,
	type Reference,
	type RequestId,
	reportError,
	SessionId,
	str,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { callerKey, RequestOutcomeOf, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionPresence } from "@earendil-works/pi-roam/v1/sessions";
import { PushSender } from "../push/contract.server.ts";
import { AtDesk, FailedRun, InFront } from "./own.ts";
import { noticesPlugin } from "./plugin.ts";
import { NoticesStore } from "./store.ts";
import { askLine, firstLine, messageOf } from "./words.ts";

export const Notifier = noticesPlugin.local("notifier", {
	version: 1,
	params: {},
	members: {
		/** Session `session`'s work ended: tells who it is for. */
		ended: method(obj({ session: SessionId, name: str(), kind: oneOf("done", "failed") })),
		/** An agent of session `session` asked a person something: tells who it is for. */
		asked: method(obj({ session: SessionId, name: str(), request: str(), type: str() })),
	},
});

type Asks = Map<SessionId, Map<RequestId, readonly PersonId[]>>;

/** How far back a run's answer is looked for, in entries: a few may follow it. */
const ANSWER_ENTRIES = 10;
/** How long a session's worker may take to say who started a failed run. */
const ASK_MS = 30_000;

export function serveNotifier(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Notifier, (_params, self) => {
		const store = self.get(NoticesStore, {});
		const sender = self.get(PushSender, {});
		const showing = host.references(SessionPresence);
		const inFront = host.references(InFront);
		const atDesk = host.references(AtDesk);
		/** Who was told of each session's requests. In memory: after a restart a "done" may replace a "needs you". */
		const asks: Asks = new Map();

		/** The people to tell about `session` who have right `tick` there, now. */
		const audience = async (session: SessionId, tick: "read" | "send", ctx: Ctx<PiRoamPrincipal>) => {
			const choices = store.choices.value;
			// A page's references share its incarnation: the page in front is the one showing the session.
			const front = new Set(inFront.value.map(({ incarnation }) => incarnation));
			const looking = new Set(
				showing.value.flatMap(({ params, principal, incarnation }) =>
					params.session === session && principal?.kind === "person" && front.has(incarnation)
						? [principal.person]
						: [],
				),
			);
			const asked = sender.persons.value.filter(
				(person) => !looking.has(person) && !choices[person]?.off && !choices[person]?.muted.includes(session),
			);
			const may = await Promise.all(asked.map((person) => mayIn(session, person, tick, ctx)));
			return asked.filter((_, i) => may[i]);
		};
		const tell = async (
			persons: PersonId[],
			notice: Parameters<typeof messageOf>[0],
			ctx: Ctx<PiRoamPrincipal>,
		): Promise<void> => {
			const message = messageOf(notice);
			await Promise.all(
				persons.map(async (person) => {
					const devices = atDesk.value.flatMap(({ params, principal }) =>
						principal?.kind === "person" && principal.person === person ? [params.device] : [],
					);
					if (devices.length > 0 && (await sender.sendTo({ message, persons: [person], devices }, ctx)).sent > 0)
						return;
					await sender.sendTo({ message, persons: [person] }, ctx);
				}),
			);
		};

		return {
			ended: async ({ session, name, kind }, ctx) => {
				// Before the answer is read, which may start the session's worker.
				if ((await audience(session, "read", ctx)).length === 0) return null;
				let told: readonly PersonId[] = [];
				let body = "Open it to see why.";
				// A plugin's own news (a webhook, a timer) started it, not a person or another agent.
				if (kind === "failed" && (await failedForPlugin(session, ctx))) return null;
				if (kind === "done") {
					const answer = await newestAnswer(session, ctx);
					if (answer?.author?.kind === "plugin") return null;
					body = firstLine(answer?.text ?? "");
					// It still waits for them: their "needs you" stays. Last, as an ask right before the end may still arrive.
					told = await stillAsked(asks, session, ctx);
				}
				const persons = (await audience(session, "read", ctx)).filter((person) => !told.includes(person));
				await tell(persons, { session, name, kind, body }, ctx);
				return null;
			},
			asked: async ({ session, name, request: id, type }, ctx) => {
				const request = id as RequestId;
				if (!(await isOpen(request, ctx))) return null;
				const persons = await audience(session, "send", ctx);
				asks.set(session, (asks.get(session) ?? new Map()).set(request, persons));
				await tell(persons, { session, name, kind: "asks", body: askLine(type) }, ctx);
				return null;
			},
		};
	});
}

/** Whether `person` has right `tick` on `session`'s agents, by the rule that lets them open it. */
async function mayIn(session: SessionId, person: PersonId, tick: string, ctx: Ctx<PiRoamPrincipal>): Promise<boolean> {
	const access = await ctx.get(SessionAccess, { session, callerKey: callerKey({ kind: "person", person, name: "" }) });
	return used(access, async () => {
		const watch = await access.answer.watch(ctx);
		try {
			return watch.value?.ticks.includes(tick) === true;
		} finally {
			await watch.stop();
		}
	});
}

/** Whether the run that failed was a plugin's; told as anyone's when the worker can't say. */
async function failedForPlugin(session: SessionId, ctx: Ctx<PiRoamPrincipal>): Promise<boolean> {
	const failed = await ctx.get(FailedRun, { session });
	return used(failed, async () => {
		try {
			return (await failed.byPlugin({}, withAbortSignal(AbortSignal.timeout(ASK_MS), ctx))).byPlugin;
		} catch (error) {
			ctx.abortSignal?.throwIfAborted();
			reportError("session notifications: who started a failed run is not known", error, ctx);
			return false;
		}
	});
}

async function newestAnswer(session: SessionId, ctx: Ctx<PiRoamPrincipal>) {
	const control = await ctx.get(SessionControl, { session });
	return used(control, async () => (await control.answer({ entries: ANSWER_ENTRIES }, ctx)).answers.at(-1));
}

async function isOpen(request: RequestId, ctx: Ctx<PiRoamPrincipal>): Promise<boolean> {
	const outcome = await ctx.get(RequestOutcomeOf, { request });
	return used(outcome, async () => outcome.outcome.value.kind === "open");
}

/** Who was told of a request of `session` that is still open; forgets the others. */
async function stillAsked(asks: Asks, session: SessionId, ctx: Ctx<PiRoamPrincipal>): Promise<PersonId[]> {
	const requests = asks.get(session);
	if (requests === undefined) return [];
	for (const request of [...requests.keys()]) if (!(await isOpen(request, ctx))) requests.delete(request);
	if (requests.size === 0) asks.delete(session);
	return [...requests.values()].flat();
}

async function used<T>(reference: Pick<Reference<typeof NoticesStore>, "release">, use: () => Promise<T>): Promise<T> {
	try {
		return await use();
	} finally {
		reference.release();
	}
}
