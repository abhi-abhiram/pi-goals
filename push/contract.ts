// The push kind (`abhi.push.devices`), one thing in Pi: the devices that get notifications, and turning one on or off.
// A device's address and keys are never in its state.
import {
	arr,
	bool,
	EpochMs,
	editor,
	int,
	method,
	obj,
	oneOf,
	opt,
	participant,
	str,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { pushPlugin } from "./plugin.ts";

/** A device as people see it; `id` is the SHA-256 of its push address, so a page can tell which one it is. */
export const Device = obj({ id: str(), label: str(), addedAt: EpochMs });

/** What a browser's `PushSubscription` holds, with a name for the device. */
export const Subscription = obj({
	endpoint: str({ min: 1, max: 2_000 }),
	p256dh: str({ min: 1, max: 200 }),
	auth: str({ min: 1, max: 100 }),
	label: str({ min: 1, max: 80 }),
});

/**
 * `path` is the page a tap opens; a newer notification with the same `tag` replaces the older one; `picture` shows large
 * when the notification is opened out.
 */
export const PushMessage = obj({
	title: str({ min: 1, max: 120 }),
	body: str({ max: 1_000 }),
	path: str({ pattern: "^/(?!/)", max: 500 }),
	tag: str({ pattern: "^[a-z0-9-]{1,32}$" }),
	picture: opt(oneOf("morning", "evening")),
});

/** The tag of a device's test. */
export const TEST_TAG = "push-test";

/** How many devices there are, and how many push services took the message. */
export const SendResult = obj({ devices: int(), sent: int() });

export const PushKind = pushPlugin.thing("devices", {
	version: 1,
	seed: { name: "Phone notifications", input: {} },
	input: obj({}),
	state: { devices: arr(Device) },
	methods: {
		/** The public signing key a browser subscribes with, made at the first call. */
		publicKey: method(obj({}), str()),
		subscribe: method(Subscription),
		unsubscribe: method(obj({ id: str() })),
		/** Sends a test to device `id`; whether its push service took it. */
		/** Sends to every device that is on. */
		send: method(PushMessage, SendResult),
		test: method(obj({ id: str() }), bool()),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["devices"], atLeast: viewer },
		notify: { label: messages.message("tickSend"), gives: ["read", "send"], atLeast: participant },
		edit: {
			label: messages.message("tickEdit"),
			for: "people",
			gives: ["read", "publicKey", "subscribe", "unsubscribe", "test"],
			atLeast: editor,
		},
	},
});
