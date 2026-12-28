// Dates in India, when each reminder is due, what it says and the reading pace.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { EpochMs } from "@earendil-works/pi-roam/v1";
import { addDays, clock, isDay, nextPeriod, periodOf } from "../calendar.ts";
import type { Board, Goal } from "../contract.ts";
import { brief, due, pagesToday, review, undecided } from "../reminders.ts";

/** A time in India: `2026-12-27` is a Sunday. */
const ist = (day: string, time: string) => Date.parse(`${day}T${time}:00+05:30`);
const NEVER = { brief: "", review: "" };
const EMPTY: Board = { goals: [], books: [], projects: [] };
const goal = (more: Partial<Goal>): Goal => ({
	id: "g",
	kind: "week",
	period: "2026-12-21",
	text: "Run twice",
	status: "open",
	slips: 0,
	...more,
});

describe("the calendar", () => {
	it("follows India's day, not UTC's", () => {
		assert.equal(clock(ist("2026-12-28", "00:10")).day, "2026-12-28");
		assert.equal(clock(ist("2026-12-27", "23:50")).day, "2026-12-27");
	});
	it("starts weeks on Monday and crosses years", () => {
		assert.equal(periodOf("week", "2026-12-27"), "2026-12-21");
		assert.equal(periodOf("week", "2026-12-28"), "2026-12-28");
		assert.equal(periodOf("week", "2027-01-01"), "2026-12-28");
		assert.equal(nextPeriod("week", "2026-12-28"), "2027-01-04");
		assert.equal(nextPeriod("month", "2026-12"), "2027-01");
		assert.equal(nextPeriod("month", "2027-02"), "2027-03");
		assert.equal(nextPeriod("month", "2027-01"), "2027-02");
		assert.equal(addDays("2028-02-28", 1), "2028-02-29");
	});
	it("refuses days that don't exist", () => {
		assert.equal(isDay("2026-02-30"), false);
		assert.equal(isDay("2028-02-29"), true);
	});
});

describe("when a reminder is due", () => {
	it("sends the brief once from 8 AM, late until noon", () => {
		assert.equal(due(ist("2026-12-28", "07:59"), NEVER), undefined);
		assert.equal(due(ist("2026-12-28", "08:00"), NEVER), "brief");
		assert.equal(due(ist("2026-12-28", "11:59"), NEVER), "brief");
		assert.equal(due(ist("2026-12-28", "12:00"), NEVER), undefined);
		assert.equal(due(ist("2026-12-28", "08:01"), { ...NEVER, brief: "2026-12-28" }), undefined);
	});
	it("sends the review on Sundays from 5 PM only", () => {
		assert.equal(due(ist("2026-12-27", "16:59"), NEVER), undefined);
		assert.equal(due(ist("2026-12-27", "17:00"), NEVER), "review");
		assert.equal(due(ist("2026-12-27", "17:01"), { ...NEVER, review: "2026-12-27" }), undefined);
		assert.equal(due(ist("2026-12-28", "17:00"), NEVER), undefined);
	});
});

describe("what is left to decide", () => {
	const board = { ...EMPTY, goals: [goal({})] };
	it("asks about this week's goals from Sunday 5 PM, and until they are decided", () => {
		assert.equal(undecided(board, ist("2026-12-27", "16:00")).length, 0);
		assert.equal(undecided(board, ist("2026-12-27", "17:00")).length, 1);
		assert.equal(undecided(board, ist("2026-12-30", "09:00")).length, 1);
	});
	it("never asks about a done, dropped or carried goal", () => {
		const goals = (["done", "dropped", "carried"] as const).map((status) => goal({ status }));
		assert.equal(undecided({ ...EMPTY, goals }, ist("2026-12-30", "09:00")).length, 0);
	});
});

describe("the messages", () => {
	it("says how many pages finish a book on time", () => {
		const book = { id: "b", title: "Dune", pages: 300, page: 100, by: "2027-01-06" };
		assert.equal(pagesToday(book, "2026-12-28"), 20);
		assert.equal(pagesToday(book, "2027-01-09"), 200);
		assert.equal(pagesToday({ ...book, page: 300 }, "2026-12-28"), 0);
	});
	it("puts the open goals, the pages and one project in the brief", () => {
		const now = ist("2026-12-24", "08:00");
		const { title, body } = brief(
			{
				goals: [goal({}), goal({ id: "h", text: "Ship it", status: "done" })],
				books: [{ id: "b", title: "Dune", pages: 100, page: 90, by: "2026-12-28" }],
				projects: [{ id: "p", name: "Poster app", next: "Fix export", touchedAt: now as EpochMs }],
			},
			now,
		);
		assert.equal(title, "☀️ 1 goal left this week");
		assert.equal(body, "🎯 Run twice\n📖 Read 2 pages of Dune\n🛠️ Poster app: Fix export");
	});
	it("calls out a project left alone for a week", () => {
		const now = ist("2026-12-24", "08:00");
		const touchedAt = ist("2026-12-14", "08:00") as EpochMs;
		const { body } = brief({ ...EMPTY, projects: [{ id: "p", name: "Site", next: "Write", touchedAt }] }, now);
		assert.match(body, /untouched for 10 days/);
	});
	it("counts the week in the review", () => {
		const board = { ...EMPTY, goals: [goal({}), goal({ id: "h", status: "done" })] };
		const { title, body } = review(board, ist("2026-12-27", "17:00"));
		assert.equal(title, "🌙 Weekly review: 1 of 2 done");
		assert.match(body, /Run twice/);
	});
});
