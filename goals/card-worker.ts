// Posts the brief, the review and what `/goals` shows in a chat, on its session's worker.
import {
	allow,
	constant,
	deny,
	type FacetHost,
	invalid,
	type PiRoamPrincipal,
	until,
} from "@earendil-works/pi-roam/v1";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
import { admitBySessionAccess, LiveDoc } from "@earendil-works/pi-roam/v1/worker";
import { SessionHarness, SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { CardEntry, CardPoster, GoalsShower } from "./card-contract.ts";
import { goalsPlugin } from "./plugin.ts";
import type { CardData } from "./reminders.ts";

export function serveCards(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		CardPoster,
		(_params, _principal, _admitted, self) => {
			const harness = self.registry(SessionHarness);
			const settings = self.registry(SessionSettings);
			return {
				post: async ({ card, text }, ctx) => {
					const open = (await until(harness, (value) => value !== undefined, ctx))!;
					// Even an entry that starts no answer resumes work left by an earlier worker.
					await open.ready(ctx);
					const known = await until(settings, (value) => value !== undefined, ctx);
					if (open.closing || !known?.known || known.ended) throw invalid("args", "goals: this chat has ended");
					const chat = (await open.durable.conversation(conversationId(known.main), ctx))!;
					const requestId = `${goalsPlugin.name}:${card.kind}:${card.day}`;
					const read = `The person's goals plugin shows them this ${card.kind === "brief" ? "daily brief" : "weekly review"} as a card here. For your information; don't answer this. They may reply to it in their next message.\n\n${text}`;
					const content = [{ type: "text" as const, text: read }];
					return chat.commit(async (tx) => {
						if ((await tx.submissionByRequest(chat.id, requestId)) !== undefined) return { posted: true };
						if ((await tx.doc(LiveDoc, chat.id)).run !== undefined) return { posted: false };
						const model = [{ role: "user" as const, content, timestamp: Date.now() }];
						await chat.admit(tx, {
							type: "write",
							requestId,
							entry: { kind: CardEntry.kind, data: card, model },
						});
						return { posted: true };
					}, ctx);
				},
			};
		},
		{
			admit: (_params, principal) =>
				constant(principal.kind === "server" ? allow({}) : deny("goals: the server alone posts cards")),
		},
	);
	host.serve(
		GoalsShower,
		(_params, _principal, _admitted, self) => {
			const harness = self.registry(SessionHarness);
			return {
				show: async ({ conversation, day, request }, ctx) => {
					const open = (await until(harness, (value) => value !== undefined, ctx))!;
					await open.ready(ctx);
					const chat = await open.durable.conversation(conversationId(conversation), ctx);
					if (open.closing || chat === undefined) throw invalid("args", "goals: this chat has ended");
					const requestId = `${goalsPlugin.name}:show:${request}`;
					const data: CardData = { kind: "goals", day, books: [], project: null };
					await chat.commit(async (tx) => {
						if ((await tx.submissionByRequest(chat.id, requestId)) !== undefined) return;
						await chat.admit(tx, { type: "write", requestId, entry: { kind: CardEntry.kind, data } });
					}, ctx);
					return null;
				},
			};
		},
		{ admit: admitBySessionAccess(GoalsShower) },
	);
}
