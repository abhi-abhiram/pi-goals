// The way to the Goals app: a button in the coding app's sidebar.
import { Button } from "@earendil-works/elanor-react";
import { homePath, navigate, TaskAltIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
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
