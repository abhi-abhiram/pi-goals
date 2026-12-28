// The ways to the board's page, which the coding app shows beside its sidebar: a button in that sidebar, and the Goals
// app, which only leads there (the app switcher, notifications, whose links name no ids).
import { Button, Container, Text } from "@earendil-works/elanor-react";
import { idOf, PI_WORKSPACE, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { TaskAltIcon, useLinks, useMessages, useThings, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import type { CodingRailSection } from "@earendil-works/pi-roam/v1/web/coding";
import { type ComponentProps, useEffect } from "react";
import { BoardKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { goalsPlugin } from "./plugin.ts";

const INFO = ["info"] as const;

/** The one board as a target seen from `workspace`; `null` for a reader who isn't let in on it. */
function useBoardTarget(workspace: WorkspaceId) {
	const listed = useThings(workspace, { kind: BoardKind });
	if (listed.kind === "unavailable" || listed.kind === "failed") return null;
	if (listed.kind !== "ready") return undefined;
	const thing = listed.rows[0] && idOf(BoardKind, listed.rows[0]);
	return thing === undefined ? null : ({ kind: "thing", workspace, thing } as const);
}

/** Only while the sidebar's things are hidden: shown, the board has a row of its own there, marked while it is open. */
function SidebarGoals({ root, model }: ComponentProps<CodingRailSection["component"]>) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const target = useBoardTarget(root);
	if (model.thingsShown !== "none" || target === null || target === undefined) return null;
	return (
		<Button hierarchy="tertiary" iconStart={<TaskAltIcon />} onClick={() => links.open(target)}>
			{t("title")}
		</Button>
	);
}

/** Below Search (order 2). */
export const SIDEBAR_GOALS: CodingRailSection = {
	slot: "header",
	part: goalsPlugin.id("open"),
	order: 3,
	component: SidebarGoals,
};

export function GoalsAppView() {
	const { t } = useMessages(messages);
	const { replace } = useLinks();
	// Pi by its id: `PI_WORKSPACE` only stands for it where a workspace is held.
	const pi = useWorkspace(PI_WORKSPACE, INFO);
	const info = pi.kind === "ready" ? pi.held.data.info : undefined;
	const workspace = info?.present ? info.workspace : undefined;
	const target = useBoardTarget(PI_WORKSPACE);
	const thing = target?.thing;
	useEffect(() => {
		if (thing !== undefined && workspace !== undefined)
			replace({ kind: "thing", workspace, thing }, { kind: "app", app: CodingApp });
	}, [thing, workspace, replace]);
	return <Container>{target === null && <Text>{t("unavailable")}</Text>}</Container>;
}
