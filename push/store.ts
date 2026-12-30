// The push plugin's store and sender: the devices, the signing (VAPID) key, and a send to every device. Server only; it
// checks no caller. The private key is in the Pi's vault, bound to the push thing.
import { createHash } from "node:crypto";
import {
	arr,
	bool,
	type Ctx,
	EpochMs,
	type FacetHost,
	invalid,
	map,
	method,
	nul,
	obj,
	opt,
	PersonId,
	type PiRoamPrincipal,
	reportError,
	str,
	type ThingId,
	union,
} from "@earendil-works/pi-roam/v1";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import { Secrets, withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import webPush from "web-push";
import { Delivery } from "./contract.server.ts";
import { Device, PushKind, PushMessage, Subscription } from "./contract.ts";
import { messages } from "./messages.ts";
import { pushPlugin } from "./plugin.ts";

/** Push services name who sends by a contact address. */
const CONTACT = "https://github.com/abhi-abhiram/pi-goals";
/** A push service holds a message this long for a phone that is off: a reminder is stale after that. */
const KEEP_SECONDS = 6 * 60 * 60;
const TIMEOUT_MS = 15_000;

/** The browsers' push services: the server posts to an address a page gave it, so only to these. */
const SERVICES = [
	/^fcm\.googleapis\.com$/,
	// Google's too: Chromium 156 gives addresses there.
	/^jmt17\.google\.com$/,
	/^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/,
	/^([a-z0-9-]+\.)*push\.apple\.com$/,
	/^([a-z0-9-]+\.)*notify\.windows\.com$/,
];

const StoredDevice = obj({ id: str(), label: str(), addedAt: EpochMs, endpoint: str(), p256dh: str(), auth: str() });

const Stored = pushPlugin.document("push", {
	version: 1,
	schema: obj({ key: union([obj({ public: str(), secret: str() }), nul()]), devices: arr(StoredDevice) }),
	persist: true,
	checkpointWhen: () => true,
	initial: () => ({ key: null, devices: [] }),
});

/**
 * Whose each device is, by its id: the person signed in when it last opened Pi Roam. Apart from `Stored`, so an older
 * version of this plugin still reads its devices. A device of nobody's gets only what goes to every device.
 */
const Owners = pushPlugin.document("owners", {
	version: 1,
	schema: obj({ of: map(PersonId) }),
	persist: true,
	checkpointWhen: () => true,
	initial: () => ({ of: {} }),
});

export const PushStore = pushPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		devices: arr(Device),
		publicKey: method(obj({}), str()),
		/** Whose each device is, by its id; none for one that hasn't opened Pi Roam since that is kept. */
		owners: map(PersonId),
		/** Turns a device on, as `person`'s. */
		subscribe: method(obj({ subscription: Subscription, person: PersonId })),
		/** Makes a device that is on `person`'s; whether it is on. Only the browser itself has the whole subscription. */
		claim: method(obj({ subscription: Subscription, person: PersonId }), bool()),
		unsubscribe: method(obj({ id: str() })),
		/** Sends to the devices `only`, or to all of them without it. */
		deliver: method(obj({ message: PushMessage, only: opt(arr(str())) }), Delivery),
	},
});

/** A device's id: its address is a capability, so people get its hash. */
export const deviceId = (endpoint: string): string => createHash("sha256").update(endpoint).digest("hex");

/** Whether `endpoint` is an address of a push service we know. */
export function knownService(endpoint: string): boolean {
	const url = URL.parse(endpoint);
	return url?.protocol === "https:" && url.port === "" && SERVICES.some((service) => service.test(url.hostname));
}

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(PushStore, (_params, self) => {
		const stored = self.document(Stored);
		const owners = self.document(Owners);
		const secrets = self.get(Secrets, {});
		const owner = self.get(OneThing, { kind: PushKind.name });
		let making: Promise<string> | undefined;

		const makeKey = async (ctx: Ctx<PiRoamPrincipal>): Promise<string> => {
			const thing = owner.thing.value as ThingId;
			const keys = webPush.generateVAPIDKeys();
			const secret = await secrets.put({ thing, value: new TextEncoder().encode(keys.privateKey) }, ctx);
			await stored.change((draft) => {
				draft.key = { public: keys.publicKey, secret };
			}, ctx);
			return keys.publicKey;
		};
		const remove = async (id: string, ctx: Ctx<PiRoamPrincipal>) => {
			await stored.change((draft) => {
				draft.devices = draft.devices.filter((device) => device.id !== id);
			}, ctx);
			await owners.change((draft) => {
				delete draft.of[id];
			}, ctx);
		};
		const own = (id: string, person: PersonId, ctx: Ctx<PiRoamPrincipal>) =>
			owners.change((draft) => {
				draft.of[id] = person;
			}, ctx);

		return {
			devices: self.derive([stored], ([{ devices }]) =>
				devices.map(({ id, label, addedAt }) => ({ id, label, addedAt })),
			),
			owners: self.derive([owners], ([{ of }]) => of),
			publicKey: async (_args, ctx) => {
				const key = stored.value.key;
				if (key !== null) return key.public;
				// Two pages asking at once get one key.
				making ??= makeKey(ctx).finally(() => {
					making = undefined;
				});
				return making;
			},
			subscribe: async ({ subscription: { endpoint, p256dh, auth, label }, person }, ctx) => {
				if (!knownService(endpoint))
					throw invalid("args", "push: the subscription is of no known push service", {
						message: messages.message("badDevice"),
					});
				const id = deviceId(endpoint);
				await stored.change((draft) => {
					draft.devices = [
						...draft.devices.filter((device) => device.id !== id),
						{ id, label, addedAt: Date.now() as EpochMs, endpoint, p256dh, auth },
					];
				}, ctx);
				await own(id, person, ctx);
				return null;
			},
			claim: async ({ subscription: { endpoint, p256dh, auth }, person }, ctx) => {
				const id = deviceId(endpoint);
				const on = stored.value.devices.some(
					(device) => device.id === id && device.p256dh === p256dh && device.auth === auth,
				);
				if (on && owners.value.of[id] !== person) await own(id, person, ctx);
				return on;
			},
			unsubscribe: async ({ id }, ctx) => {
				await remove(id, ctx);
				return null;
			},
			deliver: async ({ message, only }, ctx) => {
				const { key, devices } = stored.value;
				const targets = devices.filter((device) => only === undefined || only.includes(device.id));
				if (key === null || targets.length === 0)
					return { devices: targets.length, sent: 0, failed: targets.map(({ id }) => id) };
				const thing = owner.thing.value as ThingId;
				return withSecret(
					secrets,
					{ thing, token: key.secret },
					async (bytes) => {
						const privateKey = new TextDecoder().decode(bytes);
						const vapidDetails = { subject: CONTACT, publicKey: key.public, privateKey };
						const results = await Promise.all(
							targets.map(async ({ id, endpoint, p256dh, auth }) => {
								try {
									await webPush.sendNotification(
										{ endpoint, keys: { p256dh, auth } },
										JSON.stringify(message),
										{
											vapidDetails,
											TTL: KEEP_SECONDS,
											urgency: "high",
											topic: message.tag,
											timeout: TIMEOUT_MS,
										},
									);
									return "sent";
								} catch (error) {
									const status = error instanceof webPush.WebPushError ? error.statusCode : undefined;
									// The browser dropped the subscription: it never works again.
									if (status === 404 || status === 410) {
										await remove(id, ctx);
										return "gone";
									}
									// Not the error itself: it carries the device's address.
									reportError(`push: a notification was not sent (${status ?? "no answer"})`, undefined, ctx);
									return "failed";
								}
							}),
						);
						return {
							devices: targets.length,
							sent: results.filter((result) => result === "sent").length,
							failed: targets.filter((_, i) => results[i] === "failed").map(({ id }) => id),
						};
					},
					ctx,
				);
			},
		};
	});
}
