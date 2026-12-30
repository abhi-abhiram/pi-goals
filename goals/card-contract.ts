// The brief and the review as a card in a chat: its entry in the transcript, and the object that posts it.
import { arr, bool, int, lit, method, nul, obj, Session, SessionId, str, union } from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { Day } from "./contract.ts";
import { goalsPlugin } from "./plugin.ts";
import type { CardData } from "./reminders.ts";

export const CardEntry = goalsPlugin.entry<CardData>("card");

const Card = obj({
	kind: union([lit("brief"), lit("review")]),
	day: Day,
	books: arr(obj({ id: str(), pages: int(), to: int() })),
	project: union([str(), nul()]),
});

/** Posts a card in session `session`'s main chat, on its worker. For the server alone. */
export const CardPoster = goalsPlugin.remote("card-poster", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	methods: {
		/**
		 * `text`: what the agent reads of it with the next message, as a card starts no answer. A day's card of a kind is
		 * posted once. Not `posted` while the agent is answering, so that it never lands inside an answer: ask again.
		 */
		post: method(obj({ card: Card, text: str({ max: 2_000 }) }), obj({ posted: bool() })),
	},
});

/** Shows the goals in a chat, for whoever may send there. */
export const GoalsShower = goalsPlugin.remote("shower", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	methods: {
		/**
		 * Puts the board's card in `conversation` at once, also while its agent answers. The agent gets nothing of it: it
		 * reads the board with its own tools. A repeated `request` is one card.
		 */
		show: method(obj({ conversation: ConversationKey, day: Day, request: str({ min: 1, max: 100 }) })),
	},
	ticks: { send: { gives: ["show"] } },
});
