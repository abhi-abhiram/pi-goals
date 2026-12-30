// What the server and the page share: where the push service worker is served, and a person's own devices. The worker's
// scope is its own folder, so it never takes over Pi Roam's worker, which controls the pages.
import { arr, bool, method, obj, PersonId, Server, str } from "@earendil-works/pi-roam/v1";
import { Subscription } from "./contract.ts";
import { pushPlugin } from "./plugin.ts";

export const WORKER_PATH = pushPlugin.route("sw.js");
export const WORKER_SCOPE = WORKER_PATH.slice(0, WORKER_PATH.lastIndexOf("/") + 1);

/** The `BroadcastChannel` on which the worker names, by its tag, each notification the browser took to show. */
export const SHOWN_CHANNEL = pushPlugin.id("shown");

/** The signed-in person's devices, by id; `claim` makes the browser it is called from theirs, if it is on. */
export const MyDevices = pushPlugin.remote("my-devices", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ person: PersonId }),
	state: { ids: arr(str()) },
	methods: { claim: method(Subscription, bool()) },
});
