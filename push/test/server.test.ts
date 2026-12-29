// Sends: which devices are reported to try again, which are forgotten, a send to some alone, and to one person's.
import assert from "node:assert/strict";
import { it, mock } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, defineFacet, until } from "@earendil-works/pi-roam/v1";
import { Secrets } from "@earendil-works/pi-roam/v1/server/secrets";
import { ids, type KindServer, kindServer, within } from "@earendil-works/pi-roam/v1/testing";
import webPush from "web-push";
import { PushSender } from "../contract.server.ts";
import { PushKind } from "../contract.ts";
import { pushPlugin } from "../plugin.ts";
import pushServer from "../server.ts";
import { deviceId, PushStore } from "../store.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const address = (name: string) => `https://fcm.googleapis.com/fcm/send/${name}`;
const subscription = (name: string) => ({ endpoint: address(name), p256dh: "k", auth: "a", label: name });

/** The vault, as far as the sender uses it: it keeps one value. */
const secrets = defineFacet((host) => {
	let kept = new Uint8Array();
	const unused = async () => assert.fail("not used here");
	host.serve(Secrets, () => ({
		put: async ({ value }) => {
			kept = value.slice();
			return "token";
		},
		get: async () => kept.slice(),
		replace: unused,
		remove: unused,
		keepOnly: unused,
		seal: unused,
		unseal: unused,
		stageRecoveryKey: unused,
		unstageRecoveryKey: unused,
	}));
});

/** The push plugin's server with a fake push service: `sentTo` names the devices, `answers` what each answers (201). */
async function pushing(run: (p: Pushing) => Promise<void>) {
	const plugin = { name: pushPlugin.name, root: ROOT, server: pushServer };
	const k = await kindServer(plugin, PushKind, context, [{ name: "pi.secrets", facet: secrets }]);
	const sentTo: string[] = [];
	const answers: Record<string, number> = {};
	const send = mock.method(webPush, "sendNotification", async ({ endpoint }: { endpoint: string }) => {
		const name = endpoint.slice(endpoint.lastIndexOf("/") + 1);
		sentTo.push(name);
		const status = answers[name] ?? 201;
		if (status !== 201) throw new webPush.WebPushError("refused", status, {}, "", endpoint);
		return { statusCode: status, body: "", headers: {} };
	});
	try {
		await run({ k, sentTo, answers });
	} finally {
		send.mock.restore();
		await k.close();
	}
}
type Pushing = {
	readonly k: KindServer<typeof PushKind>;
	readonly sentTo: string[];
	readonly answers: Record<string, number>;
};

const message = { title: "Hi", body: "", path: "/", tag: "hi" };

it("reports the devices a send missed, forgets one that is gone, and sends again to some alone", () =>
	pushing(({ k, sentTo, answers }) =>
		k.host.root(async (ctx) => {
			Object.assign(answers, { phone: 503, old: 410 });
			const store = await ctx.get(PushStore, {});
			const sender = await ctx.get(PushSender, {});
			await store.publicKey({}, ctx);
			for (const name of ["laptop", "phone", "old"])
				await store.subscribe({ subscription: subscription(name), person: ids.person("ann") }, ctx);
			const phone = deviceId(address("phone"));
			assert.deepEqual(await sender.send(message, ctx), { devices: 3, sent: 1, failed: [phone] });
			assert.deepEqual(
				store.devices.value.map(({ label }) => label),
				["laptop", "phone"],
			);
			sentTo.length = 0;
			answers.phone = 201;
			assert.deepEqual(await sender.resend({ message, devices: [phone] }, ctx), {
				devices: 1,
				sent: 1,
				failed: [],
			});
			assert.deepEqual(sentTo, ["phone"]);
			sender.release();
			store.release();
		}, context),
	));

it("sends to one person's devices, and gives a device to who holds its whole subscription", () =>
	pushing(({ k, sentTo }) =>
		k.host.root(async (ctx) => {
			const [ann, bob] = [ids.person("ann"), ids.person("bob")];
			const store = await ctx.get(PushStore, {});
			const sender = await ctx.get(PushSender, {});
			await store.publicKey({}, ctx);
			await store.subscribe({ subscription: subscription("phone"), person: ann }, ctx);
			await store.subscribe({ subscription: subscription("laptop"), person: bob }, ctx);
			await sender.sendTo({ message, persons: [ann] }, ctx);
			assert.deepEqual(sentTo, ["phone"]);

			// Knowing the address is not enough, and a device that is off stays off.
			const claim = (given: ReturnType<typeof subscription>) =>
				store.claim({ subscription: given, person: bob }, ctx);
			assert.equal(await claim({ ...subscription("phone"), auth: "guess" }), false);
			assert.equal(await claim(subscription("tablet")), false);
			assert.equal(await claim(subscription("phone")), true);
			await until(sender.persons, (persons) => persons.length === 1, within("the new owner", ctx));
			sentTo.length = 0;
			assert.deepEqual(await sender.sendTo({ message, persons: [ann] }, ctx), { devices: 0, sent: 0, failed: [] });
			await sender.sendTo({ message, persons: [bob] }, ctx);
			assert.deepEqual(sentTo.toSorted(), ["laptop", "phone"]);
			sender.release();
			store.release();
		}, context),
	));
