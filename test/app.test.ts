// The Goals app and the push service worker in a real browser, on a phone's screen, with both plugins loaded by a real
// server. Set `SHOTS` to a folder to keep screenshots.
import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { type OpenedPage, openPage, owner, within } from "@earendil-works/pi-roam/v1/testing";
import { addDays, clock, periodOf } from "../goals/calendar.ts";
import { due } from "../goals/reminders.ts";
import { remind } from "../goals/server.ts";
import { GoalsStore } from "../goals/store.ts";
import { WORKER_PATH, WORKER_SCOPE } from "../push/own.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** The development packages: Pi Roam itself, and the big ones no plugin loads. */
const NOT_COPIED = /node_modules\/(@earendil-works|@biomejs|@typescript|typescript|jsdom)$/;

let page: OpenedPage;
let copy: string;
beforeEach(async () => {
	// The plugins on their own: the build refuses Pi Roam's contracts from a `node_modules` inside the plugins' folder,
	// where this repository's tests have it and an installed plugin never does.
	copy = await mkdtemp(join(tmpdir(), "pi-goals-"));
	for (const part of ["package.json", "push", "goals", "node_modules"])
		await cp(join(ROOT, part), join(copy, part), { recursive: true, filter: (path) => !NOT_COPIED.test(path) });
	const viewport = { width: 390, height: 844, phone: true };
	page = await openPage({ plugins: [copy], as: owner, viewport }, context);
	await page.open("/?app=abhi.goals.app");
	await page.browser.wait(`document.querySelector("h1")?.textContent === "Goals"`);
});
afterEach(async () => {
	await page?.close(context);
	await rm(copy, { recursive: true, force: true });
});

const shot = async (name: string) => {
	if (process.env.SHOTS) await page.browser.screenshot(`${process.env.SHOTS}/${name}.png`);
};
/** Presses the `at`-th button reading `label`. */
const press = async (label: string, at = 0) => {
	const buttons = `[...document.querySelectorAll("button")].filter((b) => (b.ariaLabel ?? b.textContent).trim() === ${JSON.stringify(label)})`;
	await page.browser.wait(`${buttons}[${at}] !== undefined`);
	await page.browser.evaluate(`${buttons}[${at}].click()`);
};
const shows = (text: string) =>
	page.browser.wait(`document.querySelector("main, body").textContent.includes(${JSON.stringify(text)})`);

it("adds and finishes a goal, a book and a project", async () => {
	await shows("Pick up to 3");
	await shot("empty");
	await press("Add a goal");
	await page.browser.type("form input", "Run twice");
	await press("Add");
	await shows("Run twice");
	await press("Add a goal");
	await page.browser.type("form input", "Finish the poster template export");
	await press("Add");
	await shows("poster template export");
	await page.browser.click('[role="checkbox"][aria-label="Run twice"]');
	await page.browser.wait(`document.querySelector('[aria-label="Run twice"]')?.ariaChecked === "true"`);

	await press("Add a book");
	await page.browser.wait(`document.querySelector('form input[type="date"]') !== null`);
	await page.browser.type('form input[id$="-title"]', "Deep Work");
	await page.browser.type('form input[id$="-pages"]', "300");
	await page.browser.evaluate(`(() => {
		const input = document.querySelector('form input[type="date"]');
		Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "2099-01-31");
		input.dispatchEvent(new Event("input", { bubbles: true }));
	})()`);
	await shot("book-form");
	await press("Add");
	await shows("Page 0 of 300");

	await press("Add a project");
	await page.browser.type('form input[id$="-name"]', "Portfolio");
	await page.browser.type('form input[id$="-next"]', "Write the about page");
	await press("Add");
	await shows("Write the about page");
	await shot("filled");
	assert.equal(
		await page.browser.evaluate("document.documentElement.scrollWidth <= innerWidth"),
		true,
		"nothing is wider than the phone",
	);
});

it("reviews the week on Sunday evening: an unfinished goal is carried into the next week", async () => {
	await press("Add a goal");
	await page.browser.type("form input", "Run twice");
	await press("Add");
	await shows("Run twice");
	// The page's clock at this week's Sunday, 6 PM in India; the server's stays, in the same week.
	const sunday = Date.parse(`${addDays(periodOf("week", clock(Date.now()).day), 6)}T18:00:00+05:30`);
	await page.browser.call("Page.addScriptToEvaluateOnNewDocument", { source: `Date.now = () => ${sunday};` });
	await page.browser.reload();
	await shows("Decide on each unfinished goal");
	await shot("review");
	await press("Carry over");
	await page.browser.wait(`!document.body.textContent.includes("Decide on each unfinished goal")`);
	await shows("Next week");
	await shows("Run twice");
	await shot("carried");
});

it("sends a due reminder once a day", async () => {
	const { day } = clock(Date.now());
	const morning = Date.parse(`${day}T08:00:00+05:30`);
	await page.server.host.root(async (ctx) => {
		const store = await ctx.get(GoalsStore, {});
		await store.markSent({ kind: "brief", day: "" }, ctx);
		assert.equal(await remind(morning, ctx), true);
		await until(store.sent, ({ brief }) => brief === day, within("the day marked", ctx));
		assert.equal(due(morning + 60_000, store.sent.value), undefined);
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
