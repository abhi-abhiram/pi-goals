// The goals plugin on the page: the Goals app and the ways to it, and the board's title and icon where things are listed.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, pageHold, TaskAltIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { BoardKind, GoalsApp } from "./contract.ts";
import { GoalsAppView } from "./goals-app.tsx";
import { messages } from "./messages.ts";
import { SIDEBAR_GOALS, TitleBarGoals } from "./open-goals.tsx";

export default defineFacet((_host, self) => {
	appView(self, { id: GoalsApp, title: messages.message("title"), icon: TaskAltIcon, component: GoalsAppView });
	self.contribute(CodingRailSections, [SIDEBAR_GOALS]);
	pageHold(self, TitleBarGoals);
	thingPage(self, BoardKind, { title: messages.message("title"), icon: TaskAltIcon, views: [] });
	self.contribute(Translations, messages.translations);
});
