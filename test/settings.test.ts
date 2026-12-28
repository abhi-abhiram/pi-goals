// The Goals settings in a real browser: the reader's time zone, a reminder's time and turning one off.
import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { GoalsStore } from "../goals/store.ts";
import { pluginsCopy } from "./plugins-copy.ts";

it("sets the time zone and the reminders", async () => {
	const copy = await pluginsCopy();
	const page = await openPage(
		{ plugins: [copy], as: owner, viewport: { width: 390, height: 844, phone: true } },
		context,
	);
	const { browser } = page;
	const schedule = () =>
		page.server.host.root(async (ctx) => {
			const store = await ctx.get(GoalsStore, {});
			const { value } = store.schedule;
			store.release();
			return value;
		}, context);
	try {
		await browser.call("Emulation.setTimezoneOverride", { timezoneId: "Pacific/Auckland" });
		await page.open("/?app=abhi.goals.app");
		await browser.wait(`document.body.textContent.includes("Use Pacific/Auckland")`);
		const { pathname, search } = new URL(await browser.evaluate<string>("location.href"));
		await page.open(`${pathname.replace(/\/$/, "")}/settings${search}`);
		await browser.wait(`document.querySelector('[aria-label="Daily brief time"]') !== null`);

		await browser.evaluate(
			`[...document.querySelectorAll("button")].find((b) => b.textContent === "Use Pacific/Auckland").click()`,
		);
		await browser.wait(`document.querySelector('[aria-label="Time zone"]').value === "Pacific/Auckland"`);
		assert.equal(await browser.evaluate(`document.body.textContent.includes("Use Pacific/Auckland")`), false);

		const type = async (text: string) => {
			await browser.evaluate(`(() => {
				const field = document.querySelector('[aria-label="Daily brief time"]');
				field.focus();
				field.select();
			})()`);
			await browser.call("Input.insertText", { text });
			await browser.evaluate(`document.activeElement.blur()`);
		};
		await type("7am");
		await browser.wait(`document.querySelector('[role="alert"], [data-error]') !== null`);
		assert.equal((await schedule()).brief.at, "08:00");
		await type("07:15");
		await browser.evaluate(`document.querySelector('[role="switch"][aria-label="Weekly review"]').click()`);
		await browser.wait(`document.querySelector('[aria-label="Weekly review time"]') === null`);
		assert.deepEqual(await schedule(), {
			timeZone: "Pacific/Auckland",
			chosen: true,
			brief: { on: true, at: "07:15" },
			review: { on: false, day: 0, at: "17:00" },
		});
	} finally {
		await page.close(context);
		await rm(copy, { recursive: true, force: true });
	}
});
