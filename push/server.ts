// The push plugin on the server: its thing, the sender other plugins call, and the service worker's script.
import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { Http, type HttpRoute, thingServer } from "@earendil-works/pi-roam/v1/server";
import { ART } from "./art.ts";
import { PushSender } from "./contract.server.ts";
import { PushKind } from "./contract.ts";
import { WORKER_PATH } from "./own.ts";
import { pushPlugin } from "./plugin.ts";
import { PushStore, serveStore } from "./store.ts";
import { WORKER_SCRIPT } from "./worker-script.ts";

const SCRIPT = new TextEncoder().encode(WORKER_SCRIPT);

/**
 * A file as it is, public like Pi Roam's own worker and icons: the browser also asks for these signed out, and they hold
 * no data.
 */
const served =
	(mime: string, cache: string, file: Uint8Array): HttpRoute =>
	async () => ({
		kind: "bytes",
		mime,
		size: file.length,
		headers: { "Cache-Control": cache },
		read: async (offset, length) => file.subarray(offset, offset + length),
	});

const PICTURES = Object.entries(ART).map(
	([name, base64]) =>
		[pushPlugin.route(`${name}.png`), served("image/png", "max-age=86400", Buffer.from(base64, "base64"))] as const,
);

export default defineFacet((host) => {
	serveStore(host);
	host.serve(PushSender, (_params, self) => {
		const store = self.get(PushStore, {});
		return {
			send: (message, ctx) => store.deliver({ message }, ctx),
			resend: ({ message, devices }, ctx) => store.deliver({ message, only: devices }, ctx),
		};
	});
	thingServer(host, PushKind, {
		implement: ({ self }) => {
			const store = self.get(PushStore, {});
			return {
				devices: () => store.devices,
				publicKey: (args, ctx) => store.publicKey(args, ctx),
				subscribe: (args, ctx) => store.subscribe(args, ctx),
				unsubscribe: (args, ctx) => store.unsubscribe(args, ctx),
				send: async (message, ctx) => {
					const { devices, sent } = await store.deliver({ message }, ctx);
					return { devices, sent };
				},
				test: async ({ id }, ctx) => {
					const message = {
						title: "🎉 You're all set",
						body: "Notifications work on this device. See you at 8 tomorrow morning.",
						picture: "morning",
						path: "/",
						tag: "push-test",
					} as const;
					return (await store.deliver({ message, only: [id] }, ctx)).sent === 1;
				},
			};
		},
	});
	contribute(host, pushPlugin.id("files"), (self) =>
		self.contribute(Http, {
			routes: Object.fromEntries(
				[[WORKER_PATH, served("text/javascript", "no-cache", SCRIPT)] as const, ...PICTURES].map(
					([path, handler]) => [`GET ${path}`, { public: true as const, handler }],
				),
			),
		}),
	);
});
