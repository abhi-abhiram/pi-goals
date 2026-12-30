// The page's side of the session notifications, in a real browser: a whole app, as it is about its window, its sidebar
// and a tapped address. Set `SHOTS` to a folder to keep screenshots.
import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { afterEach, beforeEach, it } from "node:test";
import { type Ctx, BACKGROUND_CONTEXT as context, type PiRoamPrincipal, until } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionPresence, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids, type OpenedPage, openPage, owner, within } from "@earendil-works/pi-roam/v1/testing";
import { PushSender } from "../push/contract.server.ts";
import { WORKER_PATH, WORKER_SCOPE } from "../push/own.ts";
import { deviceId, PushStore } from "../push/store.ts";
import { AtDesk, InFront } from "../sessions/own.ts";
import { NoticesStore } from "../sessions/store.ts";
import { pluginsCopy } from "./plugins-copy.ts";

let page: OpenedPage;
let copy: string;
let session: string;
const asServer = <T>(run: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> => page.server.host.root(run, context);

beforeEach(async () => {
	copy = await pluginsCopy();
	const viewport = { width: 390, height: 844, phone: true };
	page = await openPage({ plugins: [copy], as: owner, viewport }, context);
	const { person } = await owner(page.server, context);
	session = await asServer(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person } as const;
		const at = { workspace: await things.pi({}, ctx), name: "Fix login", input: { model: null }, by };
		return (await makeWorkspace(things, SessionWorkspace, at, ctx)).workspace;
	});
});
afterEach(async () => {
	await page?.close(context);
	await rm(copy, { recursive: true, force: true });
});
const shot = async (name: string) => {
	if (process.env.SHOTS) await page.browser.screenshot(`${process.env.SHOTS}/${name}.png`);
};

/** Waits until the server has `count` pages in front. */
const inFront = (count: number) =>
	until(page.server.host.references(InFront), ({ length }) => length === count, within(`${count} in front`, context));
const choices = () =>
	asServer(async (ctx) => {
		const store = await ctx.get(NoticesStore, {});
		const { value } = store.choices;
		store.release();
		return Object.values(value);
	});

it("opens the session a tap names, and says it is in front only while its window has the focus", async () => {
	const { browser } = page;
	await page.open(`/at/w/${session}`);
	await browser.wait(`location.pathname.endsWith("/${session}")`);
	await browser.wait(`document.body.textContent.includes("Fix login")`);
	await inFront(1);
	const focus = (has: boolean) =>
		browser.evaluate(
			`{ document.hasFocus = () => ${has}; window.dispatchEvent(new Event("${has ? "focus" : "blur"}")); }`,
		);
	await focus(false);
	await inFront(0);
	await focus(true);
	await inFront(1);
	// The same page shows the session: its two references share an incarnation.
	const [front] = page.server.host.references(InFront).value;
	const showing = page.server.host.references(SessionPresence).value;
	assert.deepEqual(
		showing.map(({ params, incarnation }) => [params.session, incarnation]),
		[[session, front?.incarnation]],
	);
});

it("mutes a session from its menu, and turns them all off in the person's settings", async () => {
	const { browser } = page;
	await browser.size({ width: 1280, height: 800, phone: false });
	await page.open("/?app=pi.coding.app");
	const item = (text: string) =>
		`[...document.querySelectorAll('[role="menuitem"]')].find((e) => e.textContent === "${text}")`;
	const pick = async (text: string) => {
		await browser.click('[aria-label="Actions for Fix login"]');
		await browser.wait(`${item(text)} !== undefined`);
		await shot(text.replace(" ", "-").toLowerCase());
		await browser.evaluate(`${item(text)}.click()`);
		await browser.wait(`${item(text)} === undefined`);
	};
	await browser.wait(`document.querySelector('[aria-label="Actions for Fix login"]') !== null`);
	await pick("Mute notifications");
	assert.deepEqual(await choices(), [{ off: false, muted: [session] }]);
	await pick("Unmute notifications");
	assert.deepEqual(await choices(), [{ off: false, muted: [] }]);

	await browser.size({ width: 390, height: 844, phone: true });
	await page.open("/?app=pi.coding.app&modal=pi.chrome.me/notifications");
	const on = (is: boolean) => browser.wait(`document.querySelector('[role="switch"]')?.ariaChecked === "${is}"`);
	await on(true);
	await shot("settings-phone");
	await browser.evaluate(`document.querySelector('[role="switch"]').click()`);
	await on(false);
	assert.deepEqual(await choices(), [{ off: true, muted: [] }]);
});

it("makes a device turned on earlier the signed-in person's when it opens Pi Roam", async () => {
	const { browser } = page;
	// Headless Chromium has no push service: the browser's subscription is made up, the worker's registration is real.
	const keys = { p256dh: "a2V5", auth: "YXV0aA" };
	const endpoint = "https://fcm.googleapis.com/fcm/send/phone";
	const earlier = ids.person("earlier");
	await asServer(async (ctx) => {
		const store = await ctx.get(PushStore, {});
		await store.subscribe({ subscription: { endpoint, ...keys, label: "Phone" }, person: earlier }, ctx);
		store.release();
	});
	await page.open("/");
	await browser.evaluate(
		`navigator.serviceWorker.register(${JSON.stringify(WORKER_PATH)}, { scope: ${JSON.stringify(WORKER_SCOPE)} }).then(() => true)`,
	);
	await browser.call("Page.addScriptToEvaluateOnNewDocument", {
		source: `PushManager.prototype.getSubscription = async () => ({
			endpoint: "${endpoint}", toJSON: () => (${JSON.stringify({ endpoint, keys })}),
		});`,
	});
	await browser.reload();
	const { person } = await owner(page.server, context);
	await asServer(async (ctx) => {
		const sender = await ctx.get(PushSender, {});
		await until(sender.persons, (persons) => persons.join() === person, within("the claim", ctx));
		sender.release();
	});
});

it("says its person is at this computer while the page is open, also behind, until they are away", async () => {
	const { browser } = page;
	await browser.size({ width: 1280, height: 800, phone: false });
	const keys = { p256dh: "a2V5", auth: "YXV0aA" };
	const endpoint = "https://jmt17.google.com/fcm/send/mac";
	const { person } = await owner(page.server, context);
	await asServer(async (ctx) => {
		const store = await ctx.get(PushStore, {});
		await store.subscribe({ subscription: { endpoint, ...keys, label: "Mac" }, person }, ctx);
		store.release();
	});
	await page.open("/");
	await browser.evaluate(
		`navigator.serviceWorker.register(${JSON.stringify(WORKER_PATH)}, { scope: ${JSON.stringify(WORKER_SCOPE)} }).then(() => true)`,
	);
	// The subscription is made up, as above; so is what the system says of its keys and screen.
	await browser.call("Page.addScriptToEvaluateOnNewDocument", {
		source: `PushManager.prototype.getSubscription = async () => ({
			endpoint: "${endpoint}", toJSON: () => (${JSON.stringify({ endpoint, keys })}),
		});
		Object.defineProperty(Notification, "permission", { get: () => "granted" });
		{
			const status = Object.assign(new EventTarget(), { state: "prompt" });
			const query = navigator.permissions.query.bind(navigator.permissions);
			navigator.permissions.query = async (asked) => (asked.name === "idle-detection" ? status : query(asked));
			window.IdleDetector = class extends EventTarget {
				userState = "active";
				screenState = "unlocked";
				static requestPermission = async () => {
					status.state = "granted";
					status.dispatchEvent(new Event("change"));
					return "granted";
				};
				start = async () => {
					window.idle = (userState, screenState) => {
						Object.assign(this, { userState, screenState });
						this.dispatchEvent(new Event("change"));
					};
				};
			};
		}`,
	});
	const atDesk = (count: number) =>
		until(page.server.host.references(AtDesk), ({ length }) => length === count, within(`${count} at desk`, context));
	await page.open("/?app=pi.coding.app&modal=pi.chrome.me/notifications");
	await atDesk(1);
	assert.equal(page.server.host.references(AtDesk).value[0]?.params.device, deviceId(endpoint));
	await browser.evaluate(`{ document.hasFocus = () => false; window.dispatchEvent(new Event("blur")); }`);
	await inFront(0);
	await atDesk(1);

	const allow = `[...document.querySelectorAll("button")].find((e) => e.textContent === "Use my phone when I'm away")`;
	await browser.wait(`${allow} !== undefined`);
	await shot("settings-computer");
	await browser.evaluate(`${allow}.click()`);
	await browser.wait(`${allow} === undefined && window.idle !== undefined`);
	await shot("settings-computer-allowed");
	const idle = (user: string, screen: string) => browser.evaluate(`window.idle("${user}", "${screen}")`);
	await idle("idle", "unlocked");
	await atDesk(0);
	await idle("active", "unlocked");
	await atDesk(1);
	await idle("active", "locked");
	await atDesk(0);
});
