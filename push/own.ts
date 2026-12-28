// What the server and the page share: where the push service worker is served. Its scope is its own folder, so it never
// takes over Pi Roam's worker, which controls the pages.
import { pushPlugin } from "./plugin.ts";

export const WORKER_PATH = pushPlugin.route("sw.js");
export const WORKER_SCOPE = WORKER_PATH.slice(0, WORKER_PATH.lastIndexOf("/") + 1);
