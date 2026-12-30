// The goals plugin on the page: the board's page and the ways to it.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, TaskAltIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { entryRenderer } from "@earendil-works/pi-roam/v1/web/transcript";
import { BOARD_READ, BoardPage } from "./board-view.tsx";
import { ReminderCard } from "./card.tsx";
import { CardEntry } from "./card-contract.ts";
import { BoardKind, BoardView, GoalsApp } from "./contract.ts";
import { messages } from "./messages.ts";
import { GoalsAppView, SIDEBAR_GOALS } from "./open-goals.tsx";
import { GoalsSettings, SETTINGS_READ } from "./settings.tsx";

export default defineFacet((_host, self) => {
	appView(self, { id: GoalsApp, title: messages.message("title"), icon: TaskAltIcon, component: GoalsAppView });
	self.contribute(CodingRailSections, [SIDEBAR_GOALS]);
	entryRenderer(self, CardEntry, ReminderCard);
	thingPage(self, BoardKind, {
		title: messages.message("title"),
		icon: TaskAltIcon,
		views: [
			{ id: BoardView, title: messages.message("title"), area: "main", component: BoardPage, read: BOARD_READ },
		],
		settings: { component: GoalsSettings, read: SETTINGS_READ },
	});
	self.contribute(Translations, messages.translations);
});
