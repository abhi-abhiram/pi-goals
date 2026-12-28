// A send to several devices: which are reported to try again, which are forgotten, and a second send to some alone.
import assert from "node:assert/strict";
import { it, mock } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, defineFacet } from "@earendil-works/pi-roam/v1";
import { Secrets } from "@earendil-works/pi-roam/v1/server/secrets";
import { kindServer } from "@earendil-works/pi-roam/v1/testing";
import webPush from "web-push";
import { PushSender } from "../contract.server.ts";
import { PushKind } from "../contract.ts";
import { pushPlugin } from "../plugin.ts";
import pushServer from "../server.ts";
import { deviceId, PushStore } from "../store.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const address = (name: string) => `https://fcm.googleapis.com/fcm/send/${name}`;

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

it("reports the devices a send missed, forgets one that is gone, and sends again to some alone", async () => {
	const plugin = { name: pushPlugin.name, root: ROOT, server: pushServer };
	const k = await kindServer(plugin, PushKind, context, [{ name: "pi.secrets", facet: secrets }]);
	const sentTo: string[] = [];
	const answers: Record<string, number> = { laptop: 201, phone: 503, old: 410 };
	const send = mock.method(webPush, "sendNotification", async ({ endpoint }: { endpoint: string }) => {
		const name = endpoint.slice(endpoint.lastIndexOf("/") + 1);
		sentTo.push(name);
		const status = answers[name]!;
		if (status !== 201) throw new webPush.WebPushError("refused", status, {}, "", endpoint);
		return { statusCode: status, body: "", headers: {} };
	});
	try {
		await k.host.root(async (ctx) => {
			const store = await ctx.get(PushStore, {});
			const sender = await ctx.get(PushSender, {});
			await store.publicKey({}, ctx);
			for (const name of ["laptop", "phone", "old"])
				await store.subscribe({ endpoint: address(name), p256dh: "k", auth: "a", label: name }, ctx);
			const message = { title: "Hi", body: "", path: "/", tag: "hi" };
			const phone = deviceId(address("phone"));
			assert.deepEqual(await sender.send(message, ctx), { devices: 3, sent: 1, failed: [phone] });
			assert.deepEqual(
				store.devices.value.map(({ label }) => label),
				["laptop", "phone"],
			);
			sentTo.length = 0;
			answers.phone = 201;
			assert.deepEqual(await sender.resend({ message, devices: [phone] }, ctx), { devices: 1, sent: 1, failed: [] });
			assert.deepEqual(sentTo, ["phone"]);
			sender.release();
			store.release();
		}, context);
	} finally {
		send.mock.restore();
		await k.close();
	}
});
