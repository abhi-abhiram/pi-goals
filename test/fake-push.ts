// A fake push service in the test's process: it takes what the server would post to Google's, and reads it as the device
// would. Nothing leaves the machine.
import { createECDH, randomBytes } from "node:crypto";
import { EventEmitter } from "node:events";
import https from "node:https";
import { createRequire } from "node:module";
import { mock } from "node:test";
import { type Ctx, type PersonId, type PiRoamPrincipal, until } from "@earendil-works/pi-roam/v1";
import { FileVaultKind } from "@earendil-works/pi-roam/v1/secrets";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import { PushKind } from "../push/contract.ts";
import { PushStore } from "../push/store.ts";

// The encryption web-push itself uses, which has no types.
const ece = createRequire(createRequire(import.meta.url).resolve("web-push"))("http_ece") as {
	decrypt(body: Buffer, options: object): Buffer;
};

const HOST = "fcm.googleapis.com";

export type Arrived = {
	readonly device: string;
	readonly title: string;
	readonly body: string;
	readonly path: string;
	readonly tag: string;
};

export function fakePush() {
	const arrived: Arrived[] = [];
	const keys = new Map<string, { privateKey: ReturnType<typeof createECDH>; authSecret: Buffer }>();
	const real = https.request;
	const request = mock.method(https, "request", (...args: Parameters<typeof https.request>) => {
		const [options, answer] = args as unknown as [
			{ hostname?: string; path?: string },
			(response: EventEmitter & { statusCode: number; headers: object }) => void,
		];
		if (options.hostname !== HOST) return real(...args);
		const device = options.path!.slice(options.path!.lastIndexOf("/") + 1);
		const parts: Buffer[] = [];
		return Object.assign(new EventEmitter(), {
			setTimeout: () => {},
			write: (part: Buffer) => parts.push(part),
			end: () => {
				const message = ece.decrypt(Buffer.concat(parts), { version: "aes128gcm", ...keys.get(device) });
				arrived.push({ device, ...JSON.parse(message.toString()) });
				const response = Object.assign(new EventEmitter(), { statusCode: 201, headers: {} });
				answer(response);
				response.emit("end");
			},
		});
	});
	return {
		arrived,
		/** Turns a device named `device` on for `person`. */
		turnOn: async (device: string, person: PersonId, ctx: Ctx<PiRoamPrincipal>) => {
			const privateKey = createECDH("prime256v1");
			const p256dh = privateKey.generateKeys("base64url");
			const authSecret = randomBytes(16);
			keys.set(device, { privateKey, authSecret });
			const store = await ctx.get(PushStore, {});
			// The key goes into the Pi's vault, which a new Pi makes a moment after its start.
			for (const kind of [FileVaultKind.name, PushKind.name]) {
				const seeded = await ctx.get(OneThing, { kind });
				await until(seeded.thing, (thing) => thing !== "", ctx);
				seeded.release();
			}
			await store.publicKey({}, ctx);
			const endpoint = `https://${HOST}/fcm/send/${device}`;
			const subscription = { endpoint, p256dh, auth: authSecret.toString("base64url"), label: device };
			await store.subscribe({ subscription, person }, ctx);
			store.release();
		},
		restore: () => request.mock.restore(),
	};
}
