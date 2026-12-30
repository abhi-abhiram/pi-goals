// A tap on a notification, on a phone's screen in a real browser, in a Pi whose top place opens with Goals: an address
// naming no app is drawn by that one, whatever it names. The worker's own script answers the tap; the test then goes to
// the address it opens, as Chrome on Android does in an installed app, closed or running.
import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { after, before, it } from "node:test";
import { createContext, runInContext } from "node:vm";
import { BACKGROUND_CONTEXT as context, Workspace, withTicks } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { type OpenedPage, openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { GoalsApp } from "../goals/contract.ts";
import { WORKER_SCRIPT } from "../push/worker-script.ts";
import { messageOf } from "../sessions/words.ts";
import { pluginsCopy } from "./plugins-copy.ts";

let page: OpenedPage;
let copy: string;
let session: string;
let other: string;

before(async () => {
	copy = await pluginsCopy();
	page = await openPage({ plugins: [copy], as: owner, viewport: { width: 390, height: 844, phone: true } }, context);
	const { person } = await owner(page.server, context);
	await page.server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		const by = { kind: "person", person } as const;
		const make = async (name: string) =>
			(await makeWorkspace(things, SessionWorkspace, { workspace: pi, name, input: { model: null }, by }, ctx))
				.workspace;
		session = await make("Fix login");
		other = await make("Other work");
		const top = withTicks(await ctx.get(Workspace, { workspace: pi }), "rename")!;
		await top.setOpensWith({ opensWith: { kind: "app", app: GoalsApp } }, ctx);
	}, context);
});
after(async () => {
	await page?.close(context);
	await rm(copy, { recursive: true, force: true });
});

/** The address the push worker opens for a tap on a notification with `path`. */
async function tapped(path: string): Promise<string> {
	const listeners = new Map<string, (event: object) => void>();
	const opened: string[] = [];
	const self = {
		location: { origin: "https://pi.test" },
		addEventListener: (type: string, listener: (event: object) => void) => listeners.set(type, listener),
		clients: { openWindow: async (url: string) => void opened.push(url) },
	};
	runInContext(WORKER_SCRIPT, createContext({ self, URL }));
	listeners.get("notificationclick")!({ notification: { data: { path }, close: () => {} }, waitUntil: () => {} });
	assert.equal(opened.length, 1);
	const { pathname, search } = new URL(opened[0]!);
	return pathname + search;
}

const GOALS = `document.querySelector("h1")?.textContent === "Goals"`;
const shows = (id: string) =>
	`location.pathname.endsWith("/${id}") && document.querySelector("[contenteditable], textarea") !== null`;

/** Where the app is when the tap comes. */
const FROM = {
	"the app closed": () => page.browser.open("about:blank"),
	"the app on the Goals page": async () => {
		await page.open(`/?app=${GoalsApp}`);
		await page.browser.wait(GOALS);
	},
	"the app in front on another session": async () => {
		await page.open(`/at/w/${other}?from=pi.coding.app`);
		await page.browser.wait(shows(other));
	},
};

for (const [from, start] of Object.entries(FROM)) {
	it(`opens the session, the brief's chat or the Goals page, with ${from}`, async () => {
		const notice = messageOf({ session, name: "Fix login", kind: "done", body: "" });
		// The brief's two paths, as `brief-in-chat.test.ts` has them.
		const taps = [
			[notice.path, shows(session)],
			[`/at/w/${session}?from=pi.coding.app`, shows(session)],
			[`/?app=${GoalsApp}`, GOALS],
		] as const;
		for (const [path, lands] of taps) {
			await start();
			await page.open(await tapped(path));
			// Either page is drawn: which one is the question.
			await page.browser.wait(`(${GOALS}) || (${shows(session)})`);
			assert.equal(await page.browser.evaluate(lands), true, `${path} landed elsewhere`);
		}
	});
}
