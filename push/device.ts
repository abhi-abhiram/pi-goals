// This browser's push subscription: reading it, making it, dropping it. Page code only.
import { SHOWN_CHANNEL, WORKER_PATH, WORKER_SCOPE } from "./own.ts";

export type PushSupport = "supported" | "blocked" | "unsupported";

export function pushSupport(): PushSupport {
	if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window))
		return "unsupported";
	return Notification.permission === "denied" ? "blocked" : "supported";
}

/** This browser's subscription, if it has one (`getRegistration` may answer Pi Roam's own worker). */
async function subscription(): Promise<PushSubscription | null> {
	const registration = await navigator.serviceWorker.getRegistration(WORKER_SCOPE);
	if (registration === undefined || new URL(registration.scope).pathname !== WORKER_SCOPE) return null;
	// No page is in the worker's scope, so nothing else asks for its newer script soon.
	void registration.update().catch(() => {});
	return registration.pushManager.getSubscription();
}

/** This device's id as the server names it (the SHA-256 of its push address), or `null` while it has none. */
export async function thisDevice(): Promise<string | null> {
	const current = await subscription();
	if (current === null) return null;
	const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(current.endpoint));
	return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Asks for permission (call it from a press); whether it was given. */
export const askPermission = async (): Promise<boolean> => (await Notification.requestPermission()) === "granted";

/** Subscribes this browser with the server's `publicKey`. */
export async function subscribeDevice(publicKey: string) {
	const registration = await navigator.serviceWorker.register(WORKER_PATH, { scope: WORKER_SCOPE });
	await activated(registration);
	// A subscription made with another key can't be used by this server.
	await (await registration.pushManager.getSubscription())?.unsubscribe();
	return described(
		await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey }),
	);
}

/** This browser's subscription as the server keeps it, or `null` while it has none. */
export async function thisSubscription() {
	const current = await subscription();
	return current === null ? null : described(current);
}

function described(made: PushSubscription) {
	const { endpoint, keys } = made.toJSON();
	if (endpoint === undefined || keys?.p256dh === undefined || keys.auth === undefined)
		throw new Error("the browser gave an incomplete subscription");
	return { endpoint, p256dh: keys.p256dh, auth: keys.auth, label: deviceLabel(navigator.userAgent) };
}

export async function unsubscribeDevice(): Promise<void> {
	await (await subscription())?.unsubscribe();
}

/** Runs `send`; when it sent, whether this browser took a notification tagged `tag` to show within `ms`. */
export async function shownAfter(tag: string, ms: number, send: () => Promise<boolean>): Promise<boolean> {
	const channel = new BroadcastChannel(SHOWN_CHANNEL);
	try {
		const { promise, resolve } = Promise.withResolvers<boolean>();
		channel.onmessage = ({ data }) => {
			if (data === tag) resolve(true);
		};
		if (!(await send())) return false;
		setTimeout(resolve, ms, false);
		return await promise;
	} finally {
		channel.close();
	}
}

/** Resolves once the registration's worker is active, which subscribing needs. */
function activated(registration: ServiceWorkerRegistration): Promise<void> {
	const worker = registration.active ?? registration.waiting ?? registration.installing;
	if (worker === null || worker.state === "activated") return Promise.resolve();
	return new Promise((resolve, reject) => {
		worker.addEventListener("statechange", () => {
			if (worker.state === "activated") resolve();
			else if (worker.state === "redundant") reject(new Error("the notification worker didn't start"));
		});
	});
}

/** Whether a browser runs on a computer, not a phone or tablet. An iPad's names a Mac, but a Mac has no touch screen. */
export function isComputer(agent: string, touchPoints: number): boolean {
	const label = deviceLabel(agent);
	return label === "Windows PC" || label === "Linux PC" || (label === "Mac" && touchPoints === 0);
}

/** A short name for a device: "Android phone", "Mac". */
export function deviceLabel(agent: string): string {
	if (/android/i.test(agent)) return /mobile/i.test(agent) ? "Android phone" : "Android tablet";
	if (/iphone/i.test(agent)) return "iPhone";
	if (/ipad/i.test(agent)) return "iPad";
	if (/mac os/i.test(agent)) return "Mac";
	if (/windows/i.test(agent)) return "Windows PC";
	return /linux/i.test(agent) ? "Linux PC" : "Browser";
}
