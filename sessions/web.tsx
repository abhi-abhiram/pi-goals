// The session notifications on the page: a section in a person's settings, Mute in a session's menu, and saying whether
// this window is in front and its person at this computer.
import { type Context, defineFacet, type SessionId, sessionOf, Translations } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { InboxIcon, pageHold, useHeld } from "@earendil-works/pi-roam/v1/web";
import { CodingRailActions, type RailAction, type RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { preferenceSection } from "@earendil-works/pi-roam/v1/web/preferences";
import { useEffect, useSyncExternalStore } from "react";
import { useAtComputer, useThisComputer } from "./at-desk.ts";
import { messages } from "./messages.ts";
import { AtDesk, InFront, MyNotices } from "./own.ts";
import { noticesPlugin } from "./plugin.ts";
import { NoticesSection } from "./section.tsx";

export default defineFacet((_host, self) => {
	/** The person's muted sessions and how to change them, as the page holds them: a menu's item gets its row alone. */
	let mine: Mine | undefined;
	pageHold(self, function MutedHold() {
		const hold = useHeld(MyNotices, {}, ["muted"]);
		const muted = hold.kind === "ready" ? hold.held.data.muted : undefined;
		const setMuted = hold.kind === "ready" ? hold.held.plain.setMuted : undefined;
		useEffect(() => {
			mine = muted === undefined || setMuted === undefined ? undefined : { muted, setMuted };
		}, [muted, setMuted]);
		return null;
	});
	pageHold(self, function InFrontHold() {
		useHeld(InFront, useSyncExternalStore(followFront, isFront) ? {} : undefined, []);
		return null;
	});
	pageHold(self, function AtDeskHold() {
		const device = useThisComputer();
		useHeld(AtDesk, useAtComputer() && device !== undefined ? { device } : undefined, []);
		return null;
	});
	const muting = (mute: boolean): RailAction => ({
		id: noticesPlugin.id(mute ? "mute" : "unmute"),
		title: messages.message(mute ? "mute" : "unmute"),
		order: 80,
		appliesTo: (row: RailRow) =>
			isSession(row) && mine !== undefined && mine.muted.includes(sessionOf(row.workspace)) !== mute,
		run: async (row, ctx) => void (await mine?.setMuted({ session: sessionOf(row.workspace), muted: mute }, ctx)),
	});
	self.contribute(CodingRailActions, [muting(true), muting(false)]);
	preferenceSection(self, {
		name: "notifications",
		title: messages.message("title"),
		icon: InboxIcon,
		component: NoticesSection,
	});
	self.contribute(Translations, messages.translations);
});

type Mine = {
	readonly muted: readonly SessionId[];
	readonly setMuted: (args: { session: SessionId; muted: boolean }, ctx: Context) => Promise<unknown>;
};

const isSession = (row: RailRow): boolean => row.kind === "workspace" && row.workspaceKind === SessionWorkspace.name;
const isFront = (): boolean => document.visibilityState === "visible" && document.hasFocus();

function followFront(changed: () => void): () => void {
	document.addEventListener("visibilitychange", changed);
	for (const event of ["focus", "blur"]) window.addEventListener(event, changed);
	return () => {
		document.removeEventListener("visibilitychange", changed);
		for (const event of ["focus", "blur"]) window.removeEventListener(event, changed);
	};
}
