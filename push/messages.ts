// The push plugin's texts people read.
import { pushPlugin } from "./plugin.ts";

export const messages = pushPlugin.messages({
	en: {
		kindTitle: "Phone notifications",
		tickRead: "Read",
		tickSend: "Send notifications",
		tickEdit: "Turn devices on and off",
		badDevice: "This browser's push service isn't supported",
		turnOn: "Turn on notifications",
		turnOff: "Turn off on this device",
		test: "Send a test",
		on: "Notifications are on for this device.",
		off: "Notifications are off for this device.",
		blocked: "Notifications are blocked. Allow them for this site in your browser's settings, then come back.",
		unsupported: "This browser can't receive notifications. On your phone, open the installed Pi Roam app.",
		failed: (reason: string) => `Couldn't turn notifications on: ${reason}`,
		testSent: "Sent. It should arrive in a few seconds.",
		testNotSent: "The push service didn't accept it. Turn notifications off and on again, then retry.",
		devices: (count: number) => (count === 1 ? "1 device is on" : `${count} devices are on`),
		remove: (label: string) => `Remove ${label}`,
	},
});
