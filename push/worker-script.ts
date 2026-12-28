// The push service worker's script, served at `WORKER_PATH`: shows what arrives, and opens its page on a tap.

export const WORKER_SCRIPT = `
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("push", (event) => {
	const { title, body, path, tag } = event.data.json();
	event.waitUntil(self.registration.showNotification(title, {
		body, tag, renotify: true, icon: "/icons/icon-192.png", data: { path },
	}));
});
self.addEventListener("notificationclick", (event) => {
	event.notification.close();
	const url = new URL(event.notification.data.path, self.location.origin);
	if (url.origin === self.location.origin) event.waitUntil(self.clients.openWindow(url.href));
});
`;
