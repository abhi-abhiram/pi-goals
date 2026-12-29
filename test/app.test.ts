// The Goals app and the push service worker in a real browser, on a phone's screen, with both plugins loaded by a real
// server. Set `SHOTS` to a folder to keep screenshots.
import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type SessionId, until } from "@earendil-works/pi-roam/v1";
import { type OpenedPage, openPage, owner, within } from "@earendil-works/pi-roam/v1/testing";
import { clock, DAY_MS } from "../goals/calendar.ts";
import { due } from "../goals/reminders.ts";
import { remind } from "../goals/server.ts";
import { GoalsStore } from "../goals/store.ts";
import { WORKER_PATH, WORKER_SCOPE } from "../push/own.ts";
import { pluginsCopy } from "./plugins-copy.ts";

const BOOK = "obsidian://open?vault=Personal&file=Books%2FDeep%20Work";
const CHAT = "01a2bd6a-e17f-747c-af57-15bbf5af8315" as SessionId;

let page: OpenedPage;
let copy: string;
beforeEach(async () => {
	copy = await pluginsCopy();
	const viewport = { width: 390, height: 844, phone: true };
	page = await openPage({ plugins: [copy], as: owner, viewport }, context);
	await page.open("/?app=abhi.goals.app");
	await page.browser.wait(`[...document.querySelectorAll("h1")].some((e) => e.textContent === "Today")`);
});
afterEach(async () => {
	await page?.close(context);
	await rm(copy, { recursive: true, force: true });
});

const shot = async (name: string) => {
	if (process.env.SHOTS) await page.browser.screenshot(`${process.env.SHOTS}/${name}.png`);
};
const shows = (text: string) => page.browser.wait(`document.body.textContent.includes(${JSON.stringify(text)})`);

it("shows the goals set elsewhere, their progress, and how past weeks ended", async () => {
	await shows("Tell Pi in any chat");
	await page.server.host.root(async (ctx) => {
		const store = await ctx.get(GoalsStore, {});
		await store.addGoal({ kind: "month", when: "current", text: "Launch the new site" }, ctx);
		const run = await store.addGoal({ kind: "week", when: "current", text: "Run twice", of: 2 }, ctx);
		await store.setProgress({ id: run, progress: { done: 1, of: 2 } }, ctx);
		const ship = await store.addGoal({ kind: "week", when: "current", text: "Fix the signup form" }, ctx);
		await store.setGoal({ id: ship, status: "done" }, ctx);
		const book = await store.addBook({ title: "Deep Work", pages: 300, by: "2099-01-31", link: BOOK }, ctx);
		await store.logPage({ id: book, page: 80 }, ctx);
		const topic = await store.addLearning({ topic: "Rust", next: "Ownership", chat: CHAT }, ctx);
		await store.pauseLearning({ id: topic, stopped: "Borrowing", next: "Lifetimes" }, ctx);
		await store.addProject({ name: "Portfolio", next: "Write the about page" }, ctx);
		store.release();
	}, context);
	// Live: the page was open all along.
	for (const text of [
		"1 of 2 done",
		"Run twice · 1 of 2",
		"Page 80 of 300",
		"Write the about page",
		"Stopped at: Borrowing",
	])
		await shows(text);
	const href = (label: string) => page.browser.evaluate(`document.querySelector('a[aria-label="${label}"]').href`);
	assert.equal(await href("Read Deep Work"), BOOK);
	assert.ok(String(await href("Resume Rust")).includes(CHAT));
	await shot("current");
	// Two weeks on, by the page's clock alone.
	await page.browser.call("Page.addScriptToEvaluateOnNewDocument", {
		source: `{ const now = Date.now; Date.now = () => now() + ${14 * DAY_MS}; }`,
	});
	await page.browser.reload();
	await shows("Left unfinished");
	await shows("Week of");
	await shows("Run twice · not finished · 1 of 2");
	await shot("past");
	assert.equal(await page.browser.evaluate("document.documentElement.scrollWidth <= innerWidth"), true);
});

it("opens from the sidebar, which stays, on a desktop and a phone", async () => {
	const goals = `[...document.querySelectorAll("button, a")].find((e) => e.textContent.trim() === "Goals")`;
	const onPage = `[...document.querySelectorAll("h1")].some((e) => e.textContent === "Today")`;
	await page.browser.size({ width: 1280, height: 800, phone: false });
	await page.open("/?app=pi.coding.app");
	await page.browser.wait(`${goals} !== undefined`);
	await page.browser.evaluate(`${goals}.click()`);
	await page.browser.wait(`${onPage} && ${goals}?.checkVisibility()`);
	const named = `[...document.querySelectorAll("button, a")].filter((e) => e.textContent.trim() === "Goals").length`;
	assert.equal(await page.browser.evaluate(named), 1, "once in the sidebar");
	await shot("sidebar-desktop");
	// As a notification opens it.
	await page.browser.size({ width: 390, height: 844, phone: true });
	await page.open("/?app=abhi.goals.app");
	await page.browser.wait(onPage);
	await shot("sidebar-phone");
});

it("sends a due reminder once a day", async () => {
	const { day } = clock(Date.now(), "UTC");
	const morning = Date.parse(`${day}T08:00:00Z`);
	await page.server.host.root(async (ctx) => {
		const store = await ctx.get(GoalsStore, {});
		await store.setSchedule({ timeZone: "UTC" }, ctx);
		await store.markSent({ kind: "brief", day: "" }, ctx);
		assert.equal(await remind(morning, new Map(), ctx), true);
		await until(store.sent, ({ brief }) => brief === day, within("the day marked", ctx));
		assert.equal(due(morning + 60_000, store.sent.value, store.schedule.value), undefined);
		store.release();
	}, context);
});

it("runs the push worker in its own scope, beside Pi Roam's", async () => {
	const scopes = await page.browser.evaluate<string[]>(`(async () => {
		const made = await navigator.serviceWorker.register(${JSON.stringify(WORKER_PATH)}, { scope: ${JSON.stringify(WORKER_SCOPE)} });
		while (made.active?.state !== "activated") await new Promise((done) => setTimeout(done, 20));
		return (await navigator.serviceWorker.getRegistrations()).map(({ scope }) => new URL(scope).pathname).sort();
	})()`);
	assert.deepEqual(scopes, ["/", WORKER_SCOPE]);
});
