// Posts the brief and the review in a chat, on its session's worker.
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
import { LiveDoc } from "@earendil-works/pi-roam/v1/worker";
import { SessionHarness, SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { CardEntry, CardPoster } from "./card-contract.ts";
import { goalsPlugin } from "./plugin.ts";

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
}
