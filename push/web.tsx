// The push plugin on the page: its thing's title, icon and settings, and its texts.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { InboxIcon, pageHold, thingPage } from "@earendil-works/pi-roam/v1/web";
import { ClaimDevice } from "./claim-device.tsx";
import { PushKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { PushSettings, SETTINGS_READ } from "./settings.tsx";

export default defineFacet((_host, self) => {
	thingPage(self, PushKind, {
		title: messages.message("kindTitle"),
		icon: InboxIcon,
		views: [],
		configuration: true,
		settings: { component: PushSettings, read: SETTINGS_READ },
	});
	pageHold(self, ClaimDevice);
	self.contribute(Translations, messages.translations);
});
