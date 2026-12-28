// Sending a notification, for other plugins' server code.
import { int, method, obj, str } from "@earendil-works/pi-roam/v1";
import { pushPlugin } from "./plugin.ts";

/** `path` is the page a tap opens; a newer notification with the same `tag` replaces the older one. */
export const PushMessage = obj({
	title: str({ min: 1, max: 120 }),
	body: str({ max: 1_000 }),
	path: str({ pattern: "^/(?!/)", max: 500 }),
	tag: str({ pattern: "^[a-z0-9-]{1,32}$" }),
});

/** How many devices there are, and how many push services took the message. */
export const SendResult = obj({ devices: int(), sent: int() });

export const PushSender = pushPlugin.local("sender", {
	version: 1,
	params: {},
	members: {
		/** Sends to every device. A device that fails is reported, never thrown. */
		send: method(PushMessage, SendResult),
	},
});
