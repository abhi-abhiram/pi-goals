// The push service worker's script, served at `WORKER_PATH`: shows what arrives, says so to open pages, and opens its
// page on a tap.
import { WORKER_SCOPE as ART, SHOWN_CHANNEL } from "./own.ts";

export const WORKER_SCRIPT = `
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("push", (event) => {
	const { title, body, path, tag, picture } = event.data.json();
	event.waitUntil(self.registration.showNotification(title, {
		body, tag, renotify: true, data: { path },
		icon: "${ART}icon.png", badge: "${ART}badge.png", image: picture && "${ART}" + picture + ".png",
	}).then(() => {
		const channel = new BroadcastChannel("${SHOWN_CHANNEL}");
		channel.postMessage(tag);
		channel.close();
	}));
});
self.addEventListener("notificationclick", (event) => {
	event.notification.close();
	const url = new URL(event.notification.data.path, self.location.origin);
	if (url.origin === self.location.origin) event.waitUntil(self.clients.openWindow(url.href));
});
`;
