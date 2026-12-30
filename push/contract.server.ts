// Sending a notification, for other plugins' server code.
import { arr, int, method, obj, opt, PersonId, str } from "@earendil-works/pi-roam/v1";
import { PushMessage } from "./contract.ts";
import { pushPlugin } from "./plugin.ts";

/** How many devices it went to, how many push services took it, and the devices to try again (not one that is gone). */
export const Delivery = obj({ devices: int(), sent: int(), failed: arr(str()) });

export const PushSender = pushPlugin.local("sender", {
	version: 1,
	params: {},
	members: {
		/** The people with a device on. */
		persons: arr(PersonId),
		/** Sends to every device. A device that fails is reported, never thrown. */
		send: method(PushMessage, Delivery),
		/**
		 * Sends to the devices of `persons` alone: what not everyone on this Pi may read. With `devices`, only to those of
		 * them that are theirs.
		 */
		sendTo: method(obj({ message: PushMessage, persons: arr(PersonId), devices: opt(arr(str())) }), Delivery),
		/** Sends to `devices` alone, those of them still on: the ones an earlier send reported as `failed`. */
		resend: method(obj({ message: PushMessage, devices: arr(str()) }), Delivery),
	},
});
