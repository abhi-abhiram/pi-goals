// Sending a notification, for other plugins' server code.
import { method } from "@earendil-works/pi-roam/v1";
import { PushMessage, SendResult } from "./contract.ts";
import { pushPlugin } from "./plugin.ts";

export const PushSender = pushPlugin.local("sender", {
	version: 1,
	params: {},
	members: {
		/** Sends to every device. A device that fails is reported, never thrown. */
		send: method(PushMessage, SendResult),
	},
});
