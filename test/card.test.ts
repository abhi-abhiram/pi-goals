// The brief's card in a real browser: it follows the board, and is one line from the next day on; and `/goals`. Set `SHOTS` to a folder to keep screenshots.
import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, sessionOf, Workspace } from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { addDays, clock, DAY_MS } from "../goals/calendar.ts";
import { postCard } from "../goals/server.ts";
import { GoalsStore } from "../goals/store.ts";
import { pluginsCopy } from "./plugins-copy.ts";

it("shows the brief in its chat, live, then folded", async () => {
	const copy = await pluginsCopy();
	const viewport = { width: 1280, height: 800, phone: false };
	const page = await openPage({ plugins: [copy], as: owner, viewport }, context);
	const { browser, server } = page;
	const shot = async (name: string) => {
		await new Promise((settled) => setTimeout(settled, 500));
		if (process.env.SHOTS) await browser.screenshot(`${process.env.SHOTS}/${name}.png`);
	};
	const text = "document.body.innerText";
	const shows = (what: string) => browser.wait(`${text}.includes(${JSON.stringify(what)})`);
	const named = (name: string) =>
		`[...document.querySelectorAll("button, a")].find((e) => e.textContent.trim() === ${JSON.stringify(name)})`;
	try {
		const principal = await owner(server, context);
		const chat = await server.host.root(
			async (ctx) => {
				const pi = await (await ctx.get(Things, {})).pi({}, ctx);
				const place = await ctx.get(Workspace, { workspace: pi });
				const input = { model: null, shared: false };
				const made = await place.makeWorkspace!({ kind: SessionWorkspace.name, name: "Melina", input }, ctx);
				return sessionOf(made.workspace);
			},
			context,
			{ principal },
		);
		const today = clock(Date.now(), "UTC").day;
		const { book, run, dentist } = await server.host.root(async (ctx) => {
			const store = await ctx.get(GoalsStore, {});
			await store.setSchedule({ timeZone: "UTC", review: { on: false } }, ctx);
			await store.setChat({ session: chat }, ctx);
			await store.markPosted({ kind: "brief", day: "" }, ctx);
			const run = await store.addGoal({ kind: "week", when: "current", text: "Run twice", of: 2 }, ctx);
			const dentist = await store.addGoal({ kind: "week", when: "current", text: "Book the dentist" }, ctx);
			const book = await store.addBook({ title: "Piranesi", pages: 60, by: addDays(today, 2) }, ctx);
			await store.addProject({ name: "Portfolio site", next: "Write the About page" }, ctx);
			store.release();
			await postCard(Date.parse(`${today}T08:00:00Z`), ctx);
			return { book, run, dentist };
		}, context);
		await page.open(`/at/w/${chat}?from=pi.coding.app`);
		for (const line of ["Run twice · 0 of 2", "Read 20 pages of Piranesi", "Portfolio site: Write the About page"])
			await shows(line);
		await shot("card-desktop");
		await server.host.root(async (ctx) => {
			const store = await ctx.get(GoalsStore, {});
			await store.logPage({ id: book, page: 20 }, ctx);
			store.release();
		}, context);
		await shows("Read 20 pages of Piranesi · done");

		await browser.call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
		await browser.size({ width: 390, height: 844, phone: true });
		await shows("Run twice · 0 of 2");
		await shot("card-phone-dark");
		assert.equal(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth"), true);
		await browser.evaluate(`${named("All goals")}.click()`);
		await browser.wait(`document.querySelector("h1")?.textContent === "Goals"`);
		await browser.evaluate(`${named("Goals settings")}.click()`);
		await shows("They come as a card in Melina.");
		await shot("settings-phone-dark");

		// The week's review opens: the brief is over, and the review says how the week ended.
		await server.host.root(async (ctx) => {
			const store = await ctx.get(GoalsStore, {});
			const { weekday } = clock(Date.now(), "UTC");
			await store.setSchedule({ review: { on: true, day: weekday, at: "00:00" } }, ctx);
			await store.markPosted({ kind: "review", day: "" }, ctx);
			await store.setProgress({ id: run, progress: { done: 2, of: 2 } }, ctx);
			await store.addGoal({ kind: "month", when: "current", text: "Finish the online course" }, ctx);
			await store.carryGoal({ id: dentist }, ctx);
			store.release();
			await postCard(Date.parse(`${today}T01:00:00Z`), ctx);
		}, context);
		await page.open(`/at/w/${chat}?from=pi.coding.app`);
		for (const line of [
			"Weekly review: 1 of 2 done",
			"Book the dentist · carried over",
			"Say here what to carry over",
		])
			await shows(line);
		await browser.wait(`/Brief · /.test(${text})`);
		await shot("review-phone-dark");

		const type = async (words: string) => {
			await browser.wait(`document.querySelector("[contenteditable=true]") !== null`);
			await browser.evaluate(`document.querySelector("[contenteditable=true]").focus()`);
			await browser.call("Input.insertText", { text: words });
		};
		const field = `document.querySelector("[contenteditable=true]").innerText.trim()`;
		const count = (what: string) => `${text}.split(${JSON.stringify(what)}).length - 1`;
		// On a phone with its send button; no model is there to answer, and none is asked.
		await type("/goals");
		await shows("Show your goals here");
		await shot("command-phone-dark");
		await browser.evaluate(`document.querySelector("[data-composer-send]").click()`);
		await shows("Page 20 of 60");
		await browser.wait(`${field} === "" && /Weekly review · /.test(${text})`);
		await shot("goals-phone-dark");
		// On a desktop with Enter: a second one folds the first.
		await browser.call("Emulation.setEmulatedMedia", {
			features: [{ name: "prefers-color-scheme", value: "light" }],
		});
		await browser.size({ width: 1280, height: 800, phone: false });
		await browser.reload();
		await shows("Page 20 of 60");
		await type("/goals");
		await shows("Show your goals here");
		const enter = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" };
		await browser.call("Input.dispatchKeyEvent", { type: "keyDown", ...enter });
		await browser.wait(`${field} === "" && /Goals · /.test(${text}) && ${count("All goals")} === 1`);
		await shot("goals-desktop");
		// More words are for the agent.
		await type("/goals for next week?");
		await browser.evaluate(`document.querySelector("[data-composer-send]").click()`);
		await browser.wait(`${count("/goals for next week?")} === 1 && ${field} === ""`);

		await browser.call("Page.addScriptToEvaluateOnNewDocument", {
			source: `{ const now = Date.now; Date.now = () => now() + ${DAY_MS}; }`,
		});
		await page.open(`/at/w/${chat}?from=pi.coding.app`);
		await browser.wait(`/Brief · /.test(${text}) && ${count("Goals · ")} === 2`);
		assert.equal(await browser.evaluate(`${text}.includes("Run twice")`), false);
		await shot("folded");
	} finally {
		await page.close(context);
		await rm(copy, { recursive: true, force: true });
	}
});
