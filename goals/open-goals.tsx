// Ways to the Goals app from everywhere: a button in the coding app's sidebar, and on a phone, where the sidebar is
// closed, an icon in the title bar.
import { Button, IconButton } from "@earendil-works/elanor-react";
import { homePath, navigate, TaskAltIcon, useMessages, useNarrowViewport } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import type { CodingRailSection } from "@earendil-works/pi-roam/v1/web/coding";
import { GoalsApp } from "./contract.ts";
import { messages } from "./messages.ts";
import { goalsPlugin } from "./plugin.ts";

const open = () => navigate(homePath([], GoalsApp));

function SidebarGoals() {
	const { t } = useMessages(messages);
	return (
		<Button hierarchy="tertiary" iconStart={<TaskAltIcon />} onClick={open}>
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

/** Rendered for the page's life. */
export function TitleBarGoals() {
	const { t } = useMessages(messages);
	if (!useNarrowViewport()) return null;
	return (
		<TitleBarItem id={goalsPlugin.id("open")}>
			<IconButton density="default" aria-label={t("title")} onClick={open}>
				<TaskAltIcon />
			</IconButton>
		</TitleBarItem>
	);
}
