// What a session's notification says.

import type { Static } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import type { PushMessage } from "../push/contract.ts";

/** The push message's bounds (`PushMessage`), and what a phone shows of a body without opening it out. */
const TITLE_MAX = 120;
const LINE_MAX = 160;

const cut = (text: string, max: number): string => (text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`);

/** The first line of an answer that says something, without its Markdown marks. */
export function firstLine(answer: string): string {
	const prose = answer.replace(/^(```|~~~)[\s\S]*?^\1.*$/gm, "");
	for (const line of prose.split("\n")) {
		const plain = line
			.replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+[.)]\s+)+/, "")
			.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
			.replace(/\*\*|__|`/g, "")
			.trim();
		if (/[\p{L}\p{N}]/u.test(plain)) return cut(plain, LINE_MAX);
	}
	return "";
}

/** What an agent asked for, by its request's type; the question itself stays in Pi Roam. */
const ASKS: Readonly<Record<string, string>> = {
	"pi.things.question": "It asked you a question.",
	"pi.things.elevation": "It asks for more access.",
	"pi.things.thing": "It asks you to make something for it.",
};
export const askLine = (type: string): string => ASKS[type] ?? "It waits for your answer.";

const SAYS = { done: "is done", failed: "failed", asks: "needs you" } as const;
export type Notice = {
	readonly session: string;
	readonly name: string;
	readonly kind: keyof typeof SAYS;
	readonly body: string;
};

/** One notification per session: its tag is the session's id, without the dashes to fit a tag's 32 characters. */
export function messageOf({ session, name, kind, body }: Notice): Static<typeof PushMessage> {
	const says = SAYS[kind];
	return {
		title: `${cut(name, TITLE_MAX - says.length - 1)} ${says}`,
		body,
		// Named, or the app its place opens with draws it: Goals would show its board, not the session.
		path: `/at/w/${session}?from=${CodingApp}`,
		tag: session.replaceAll("-", "").toLowerCase().slice(-32),
	};
}
