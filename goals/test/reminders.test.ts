// Dates in a time zone, when each reminder is due, what it says and the reading pace.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { EpochMs } from "@earendil-works/pi-roam/v1";
import { addDays, clock, isDay, isZone, nextPeriod, periodOf } from "../calendar.ts";
import type { Board, Goal, Schedule } from "../contract.ts";
import { brief, cardOf, cardOver, due, pagesToday, review, undecided } from "../reminders.ts";

/** India's time zone, half an hour off UTC's hours; `2026-12-27` is a Sunday. */
const ZONE = "Asia/Kolkata";
const ist = (day: string, time: string) => Date.parse(`${day}T${time}:00+05:30`);
const SCHEDULE: Schedule = {
	timeZone: ZONE,
	chosen: true,
	brief: { on: true, at: "08:00" },
	review: { on: true, day: 0, at: "17:00" },
};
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
	it("follows its zone's day, not UTC's", () => {
		assert.equal(clock(ist("2026-12-28", "00:10"), ZONE).day, "2026-12-28");
		assert.equal(clock(ist("2026-12-27", "23:50"), ZONE).day, "2026-12-27");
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
	it("keeps a zone's clock over a change to summer time", () => {
		const at = (time: string) => clock(Date.parse(time), "America/New_York");
		assert.deepEqual(at("2027-03-14T06:59:00Z"), { day: "2027-03-14", weekday: 0, minute: 119 });
		assert.deepEqual(at("2027-03-14T07:00:00Z"), { day: "2027-03-14", weekday: 0, minute: 180 });
		assert.deepEqual(at("2027-03-15T04:00:00Z"), { day: "2027-03-15", weekday: 1, minute: 0 });
	});
	it("knows a time zone from other text", () => {
		assert.deepEqual(["Europe/Paris", "UTC", "Mars/Base", ""].map(isZone), [true, true, false, false]);
	});
	it("refuses days that don't exist", () => {
		assert.equal(isDay("2026-02-30"), false);
		assert.equal(isDay("2028-02-29"), true);
	});
});

describe("when a reminder is due", () => {
	it("sends the brief once from 8 AM, late until noon", () => {
		assert.equal(due(ist("2026-12-28", "07:59"), NEVER, SCHEDULE), undefined);
		assert.equal(due(ist("2026-12-28", "08:00"), NEVER, SCHEDULE), "brief");
		assert.equal(due(ist("2026-12-28", "11:59"), NEVER, SCHEDULE), "brief");
		assert.equal(due(ist("2026-12-28", "12:00"), NEVER, SCHEDULE), undefined);
		assert.equal(due(ist("2026-12-28", "08:01"), { ...NEVER, brief: "2026-12-28" }, SCHEDULE), undefined);
	});
	it("sends the review on Sundays from 5 PM only", () => {
		assert.equal(due(ist("2026-12-27", "16:59"), NEVER, SCHEDULE), undefined);
		assert.equal(due(ist("2026-12-27", "17:00"), NEVER, SCHEDULE), "review");
		assert.equal(due(ist("2026-12-27", "17:01"), { ...NEVER, review: "2026-12-27" }, SCHEDULE), undefined);
		assert.equal(due(ist("2026-12-28", "17:00"), NEVER, SCHEDULE), undefined);
	});
});

describe("a schedule of one's own", () => {
	const own: Schedule = {
		timeZone: "Europe/Paris",
		chosen: true,
		brief: { on: true, at: "21:30" },
		review: { on: true, day: 5, at: "18:15" },
	};
	it("follows its times and zone, late only until the day ends", () => {
		assert.equal(due(Date.parse("2026-12-28T20:29:00Z"), NEVER, own), undefined);
		assert.equal(due(Date.parse("2026-12-28T20:30:00Z"), NEVER, own), "brief");
		assert.equal(due(Date.parse("2026-12-28T22:59:00Z"), NEVER, own), "brief");
		assert.equal(due(Date.parse("2026-12-28T23:00:00Z"), NEVER, own), undefined);
		assert.equal(due(Date.parse("2027-01-01T17:15:00Z"), NEVER, own), "review");
	});
	it("sends nothing that is off", () => {
		const off = { ...own, brief: { on: false, at: "21:30" }, review: { on: false, day: 5, at: "18:15" } };
		assert.equal(due(Date.parse("2026-12-28T20:30:00Z"), NEVER, off), undefined);
		assert.equal(due(Date.parse("2027-01-01T17:15:00Z"), NEVER, off), undefined);
	});
});

describe("what is left to decide", () => {
	const board = { ...EMPTY, goals: [goal({})] };
	it("asks about this week's goals from Sunday 5 PM, and until they are decided", () => {
		assert.equal(undecided(board, ist("2026-12-27", "16:00"), SCHEDULE).length, 0);
		assert.equal(undecided(board, ist("2026-12-27", "17:00"), SCHEDULE).length, 1);
		assert.equal(undecided(board, ist("2026-12-30", "09:00"), SCHEDULE).length, 1);
	});
	it("never asks about a done, dropped or carried goal", () => {
		const goals = (["done", "dropped", "carried"] as const).map((status) => goal({ status }));
		assert.equal(undecided({ ...EMPTY, goals }, ist("2026-12-30", "09:00"), SCHEDULE).length, 0);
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
				projects: [{ id: "p", name: "Garden", next: "Order seeds", touchedAt: now as EpochMs }],
			},
			now,
			SCHEDULE,
		);
		assert.equal(title, "☀️ 1 goal left this week");
		assert.equal(body, "🎯 Run twice\n📖 Read 2 pages of Dune\n🛠️ Garden: Order seeds");
	});
	it("calls out a project left alone for a week", () => {
		const now = ist("2026-12-24", "08:00");
		const touchedAt = ist("2026-12-14", "08:00") as EpochMs;
		const { body } = brief(
			{ ...EMPTY, projects: [{ id: "p", name: "Site", next: "Write", touchedAt }] },
			now,
			SCHEDULE,
		);
		assert.match(body, /untouched for 10 days/);
	});
	it("counts the week in the review", () => {
		const board = { ...EMPTY, goals: [goal({}), goal({ id: "h", status: "done" })] };
		const { title, body } = review(board, ist("2026-12-27", "17:00"), SCHEDULE);
		assert.equal(title, "🌙 Weekly review: 1 of 2 done");
		assert.match(body, /Run twice/);
	});
});

describe("a chat's card", () => {
	const day = "2026-12-27";
	const board: Board = {
		...EMPTY,
		books: [{ id: "b", title: "Piranesi", pages: 100, page: 60, by: "2026-12-30" }],
		projects: [{ id: "p", name: "Site", next: "Draft", touchedAt: ist(day, "07:00") as EpochMs }],
	};
	it("keeps the page to reach that day, and no words of the goals", () => {
		assert.deepEqual(cardOf("brief", board, ist(day, "08:00"), SCHEDULE), {
			kind: "brief",
			day,
			books: [{ id: "b", pages: 10, to: 70 }],
			project: "p",
		});
	});
	it("is over the next day, a brief once the review is open", () => {
		const card = (kind: "brief" | "review") => cardOf(kind, board, ist(day, "08:00"), SCHEDULE);
		const over = (kind: "brief" | "review", at: number) => cardOver(card(kind), at, SCHEDULE);
		assert.deepEqual([over("brief", ist(day, "16:59")), over("brief", ist(day, "17:00"))], [false, true]);
		assert.deepEqual([over("review", ist(day, "23:59")), over("review", ist("2026-12-28", "00:00"))], [false, true]);
	});
});
