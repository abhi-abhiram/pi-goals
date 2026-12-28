// The push plugin on the server: its thing, the sender other plugins call, and the service worker's script.
import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { Http, type HttpRoute, thingServer } from "@earendil-works/pi-roam/v1/server";
import { PushSender } from "./contract.server.ts";
import { PushKind } from "./contract.ts";
import { WORKER_PATH } from "./own.ts";
import { pushPlugin } from "./plugin.ts";
import { PushStore, serveStore } from "./store.ts";
import { WORKER_SCRIPT } from "./worker-script.ts";

const SCRIPT = new TextEncoder().encode(WORKER_SCRIPT);

/** Public, as Pi Roam's own worker is: a browser checks it for updates also when signed out, and it holds no data. */
const workerScript: HttpRoute = async () => ({
	kind: "bytes",
	mime: "text/javascript",
	size: SCRIPT.length,
	headers: { "Cache-Control": "no-cache" },
	read: async (offset, length) => SCRIPT.subarray(offset, offset + length),
});

export default defineFacet((host) => {
	serveStore(host);
	host.serve(PushSender, (_params, self) => {
		const store = self.get(PushStore, {});
		return { send: (message, ctx) => store.deliver({ message, only: "" }, ctx) };
	});
	thingServer(host, PushKind, {
		implement: ({ self }) => {
			const store = self.get(PushStore, {});
			return {
				devices: () => store.devices,
				publicKey: (args, ctx) => store.publicKey(args, ctx),
				subscribe: (args, ctx) => store.subscribe(args, ctx),
				unsubscribe: (args, ctx) => store.unsubscribe(args, ctx),
				test: async ({ id }, ctx) => {
					const message = {
						title: "Pi Roam",
						body: "Notifications work on this device.",
						path: "/",
						tag: "push-test",
					};
					return (await store.deliver({ message, only: id }, ctx)).sent === 1;
				},
			};
		},
	});
	contribute(host, pushPlugin.id("worker-script"), (self) =>
		self.contribute(Http, { routes: { [`GET ${WORKER_PATH}`]: { public: true, handler: workerScript } } }),
	);
});
