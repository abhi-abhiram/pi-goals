// `/goals` in a chat's composer: listed as you type it, and sent, it shows the goals there instead of asking the agent.
//
// Pi Roam lets a plugin list a command but not take its send, so this one is caught on its way: the composer's Send key,
// and a press of its send button, before the composer sees them. Those are found by marks with no public name; were they
// gone, `/goals` would reach the agent, which can read the goals too.
import { Composer } from "@earendil-works/elanor-react";
import { type FacetSelf, type SessionId, uuidv7 } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { rankLabel } from "@earendil-works/pi-roam/v1/mentions";
import {
	type Command,
	ErrorLine,
	useAction,
	useHeld,
	useKeyMatch,
	useMessages,
	useThing,
} from "@earendil-works/pi-roam/v1/web";
import {
	type ComposerButtonProps,
	composerPart,
	type TextSourceProps,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useRef } from "react";
import { clock } from "./calendar.ts";
import { GoalsShower } from "./card-contract.ts";
import { type BoardId, BoardKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { usePiBoard } from "./open-goals.tsx";
import { goalsPlugin } from "./plugin.ts";

const NAME = "goals";
const NONE = [] as const;
const SCHEDULE = ["schedule"] as const;

/** The composer's own, by its id: the person may have given it another key. */
const SEND: Command = { id: "pi.transcript.send", title: messages.message("title"), keys: ["enter"] };

export function goalsCommand(self: FacetSelf): void {
	composerPart(self, {
		slot: "suggestions",
		part: goalsPlugin.id("command"),
		trigger: { character: "/", position: "start" },
		completes: { kind: "text", title: messages.message("title"), source: GoalsSource },
	});
	// Below the field, where a phone shows every part.
	composerPart(self, { slot: "below", part: goalsPlugin.id("run"), component: RunGoals });
}

function GoalsSource({ query, where, report }: TextSourceProps) {
	const { t } = useMessages(messages);
	const target = usePiBoard();
	const offered = where.session !== undefined && target !== undefined && target !== null;
	const hint = t("commandHint");
	useEffect(() => {
		const score = rankLabel(query, NAME);
		const items = offered && score > 0 ? [{ key: NAME, label: NAME, hint, score, insert: `/${NAME} ` }] : [];
		report({ query, items, done: target !== undefined });
	}, [query, report, offered, target, hint]);
	return null;
}

function RunGoals({ where: { session, conversation } }: ComposerButtonProps) {
	const target = usePiBoard();
	if (session === undefined || conversation === undefined || !target) return null;
	return <Catch session={session} conversation={conversation} target={target} />;
}

type CatchProps = {
	readonly session: SessionId;
	readonly conversation: ConversationKey;
	readonly target: NonNullable<ReturnType<typeof usePiBoard>> & { readonly thing: BoardId };
};

function Catch({ session, conversation, target }: CatchProps) {
	const board = useThing(BoardKind, target.workspace, target.thing, SCHEDULE);
	const shower = useHeld(GoalsShower, { session }, NONE);
	const show = shower.kind === "ready" ? shower.held.can.send?.show : undefined;
	const { run, error } = useAction(shower.kind === "ready" ? shower.held : undefined);
	const actions = Composer.useActions();
	const isSend = useKeyMatch(SEND);
	const zone = board.kind === "ready" ? board.held.data.schedule.timeZone : undefined;
	const mark = useRef<HTMLSpanElement>(null);
	useEffect(() => {
		const composer = mark.current?.closest("[data-composer-below]")?.parentElement;
		if (!composer || show === undefined || zone === undefined) return;
		const ask = async (event: Event) => {
			const value = actions.getValue();
			if (value.length !== 1 || typeof value[0] !== "string" || value[0].trim() !== `/${NAME}`) return;
			event.preventDefault();
			event.stopPropagation();
			const { day } = clock(Date.now(), zone);
			const shown = await run((ctx) => show({ conversation, day, request: uuidv7() }, ctx));
			// Refused, or typed on meanwhile: the words stay.
			if (shown.kind !== "done" || actions.getValue() !== value) return;
			actions.insert("", { at: { start: 0, end: value[0].length } });
			actions.clearHistory();
		};
		const onKey = (event: KeyboardEvent) => {
			const field = event.target instanceof Element && event.target.closest("[data-message]") !== null;
			// A touch screen's Enter adds a line.
			if (field && !event.isComposing && !matchMedia("(pointer: coarse)").matches && isSend(event)) void ask(event);
		};
		const onClick = (event: Event) => {
			if (event.target instanceof Element && event.target.closest("[data-composer-send]") !== null) void ask(event);
		};
		composer.addEventListener("keydown", onKey, true);
		composer.addEventListener("click", onClick, true);
		return () => {
			composer.removeEventListener("keydown", onKey, true);
			composer.removeEventListener("click", onClick, true);
		};
	}, [actions, conversation, zone, isSend, run, show]);
	return (
		<span ref={mark}>
			<ErrorLine text={error} />
		</span>
	);
}
