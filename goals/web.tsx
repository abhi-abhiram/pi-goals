// The goals plugin on the page: the board's page and the ways to it.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, TaskAltIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { entryRenderer } from "@earendil-works/pi-roam/v1/web/transcript";
import { GoalsCard } from "./card.tsx";
import { CardEntry } from "./card-contract.ts";
import { BoardKind, GoalsApp } from "./contract.ts";
import { goalsCommand } from "./goals-command.tsx";
import { messages } from "./messages.ts";
import { GoalsAppView } from "./open-goals.tsx";
import { GoalsSettings, SETTINGS_READ } from "./settings.tsx";

export default defineFacet((_host, self) => {
	appView(self, { id: GoalsApp, title: messages.message("title"), icon: TaskAltIcon, component: GoalsAppView });
	goalsCommand(self);
	entryRenderer(self, CardEntry, GoalsCard);
	thingPage(self, BoardKind, {
		title: messages.message("title"),
		icon: TaskAltIcon,
		views: [],
		settings: { component: GoalsSettings, read: SETTINGS_READ },
	});
	self.contribute(Translations, messages.translations);
});
