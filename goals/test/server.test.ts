// The board on the server: who may change it, its limits, carrying a goal over, and a reminder sent once.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { type KindServer, kindServer, refused, within } from "@earendil-works/pi-roam/v1/testing";
import { clock, nextPeriod, ownZone, periodOf } from "../calendar.ts";
import { BoardKind } from "../contract.ts";
import { goalsPlugin } from "../plugin.ts";
import goalsServer, { type Missed, remind } from "../server.ts";
import { GoalsStore } from "../store.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let k: KindServer<typeof BoardKind>;
beforeEach(async () => {
	k = await kindServer({ name: goalsPlugin.name, root: ROOT, server: goalsServer }, BoardKind, context);
});
afterEach(() => k.close());

const week = () => periodOf("week", clock(Date.now(), ownZone()).day);

it("lets a Participant change the board, not a Viewer", async () => {
	const ann = await k.person("Ann");
	const board = await k.thingIn(k.pi);
	await k.role(k.pi, board, { kind: "person", person: ann.person }, "viewer");
	await k.holding(ann, k.pi, board, async (ref) => assert.equal(ref.addGoal, undefined));
	await k.role(k.pi, board, { kind: "person", person: ann.person }, "participant");
	await k.holding(ann, k.pi, board, async (ref, ctx) => {
		const id = await ref.addGoal!({ kind: "week", when: "current", text: "Run twice" }, ctx);
		await ref.setGoal!({ id, status: "done" }, ctx);
		await until(ref.board!, ({ goals }) => goals[0]?.status === "done", within("the goal", ctx));
		assert.equal(ref.board!.value.goals[0]?.period, week());
	});
});

it("holds 3 goals a week; a dropped one makes room, and can't come back while it is full", async () => {
	const ann = await k.person("Ann");
	const board = await k.thingIn(k.pi);
	await k.role(k.pi, board, { kind: "person", person: ann.person }, "participant");
	await k.holding(ann, k.pi, board, async (ref, ctx) => {
		const add = (text: string) => ref.addGoal!({ kind: "week", when: "current", text }, ctx);
		const first = await add("a");
		await add("b");
		await add("c");
		await refused(add("d"), "invalid", "full");
		await ref.setGoal!({ id: first, status: "dropped" }, ctx);
		await add("d");
		await refused(ref.setGoal!({ id: first, status: "open" }, ctx), "invalid", "full");
	});
});

it("carries an open goal into the next week, once", async () => {
	const ann = await k.person("Ann");
	const board = await k.thingIn(k.pi);
	await k.role(k.pi, board, { kind: "person", person: ann.person }, "participant");
	await k.holding(ann, k.pi, board, async (ref, ctx) => {
		const id = await ref.addGoal!({ kind: "week", when: "current", text: "Run twice" }, ctx);
		const next = await ref.carryGoal!({ id }, ctx);
		await until(ref.board!, ({ goals }) => goals.length === 2, within("the carried goal", ctx));
		const { goals } = ref.board!.value;
		assert.equal(goals.find((goal) => goal.id === id)?.status, "carried");
		const carried = goals.find((goal) => goal.id === next);
		assert.deepEqual([carried?.period, carried?.slips], [nextPeriod("week", week()), 1]);
		await refused(ref.carryGoal!({ id }, ctx), "invalid", "notOpen");
	});
});

it("keeps a book's page within the book, and refuses a day that isn't one", async () => {
	const ann = await k.person("Ann");
	const board = await k.thingIn(k.pi);
	await k.role(k.pi, board, { kind: "person", person: ann.person }, "participant");
	await k.holding(ann, k.pi, board, async (ref, ctx) => {
		await refused(ref.addBook!({ title: "Dune", pages: 300, by: "2027-02-30" }, ctx), "invalid", "badDay");
		const id = await ref.addBook!({ title: "Dune", pages: 300, by: "2027-02-28" }, ctx);
		await refused(ref.logPage!({ id, page: 301 }, ctx), "invalid", "pastEnd");
		await ref.logPage!({ id, page: 120 }, ctx);
		await until(ref.board!, ({ books }) => books[0]?.page === 120, within("the page", ctx));
	});
});

it("finishes a counted goal at its end, and opens it again short of it", async () => {
	const ann = await k.person("Ann");
	const board = await k.thingIn(k.pi);
	await k.role(k.pi, board, { kind: "person", person: ann.person }, "participant");
	await k.holding(ann, k.pi, board, async (ref, ctx) => {
		const id = await ref.addGoal!({ kind: "week", when: "current", text: "Run twice", of: 2 }, ctx);
		const status = (now: string) => until(ref.board!, ({ goals }) => goals[0]?.status === now, within(now, ctx));
		await ref.setProgress!({ id, progress: { done: 2, of: 2 } }, ctx);
		await status("done");
		await ref.setProgress!({ id, progress: { done: 1, of: 2 } }, ctx);
		await status("open");
	});
});

it("takes the later goal back when a carried one changes, so it is never there twice", async () => {
	const ann = await k.person("Ann");
	const board = await k.thingIn(k.pi);
	await k.role(k.pi, board, { kind: "person", person: ann.person }, "participant");
	await k.holding(ann, k.pi, board, async (ref, ctx) => {
		const id = await ref.addGoal!({ kind: "week", when: "current", text: "Run twice", of: 2 }, ctx);
		const goals = (...expected: string[]) =>
			until(
				ref.board!,
				({ goals }) => goals.map(({ status }) => status).join() === expected.join(),
				within(`the goals ${expected}`, ctx),
			);
		await ref.carryGoal!({ id }, ctx);
		await goals("carried", "open");
		await ref.setGoal!({ id, status: "done" }, ctx);
		await goals("done");
		await ref.setGoal!({ id, status: "open" }, ctx);
		const next = await ref.carryGoal!({ id }, ctx);
		await goals("carried", "open");
		// Worked on since: its progress is not thrown away.
		await ref.setProgress!({ id: next, progress: { done: 1, of: 2 } }, ctx);
		await refused(ref.setGoal!({ id, status: "done" }, ctx), "invalid", "movedOn");
		await refused(ref.setGoal!({ id, status: "dropped" }, ctx), "invalid", "movedOn");
		await ref.carryGoal!({ id: next }, ctx);
		await refused(ref.setGoal!({ id, status: "open" }, ctx), "invalid", "movedOn");
		await goals("carried", "carried", "open");
	});
});

it("tries a reminder again on the devices that missed it, and only then marks the day", async () => {
	const morning = Date.parse("2026-12-28T08:00:00Z");
	const calls: (readonly string[] | "all")[] = [];
	const marked: unknown[] = [];
	const failing = [["phone"], ["phone"], []];
	const answer = (to: readonly string[] | "all") => {
		calls.push(to);
		return { devices: 1, sent: 0, failed: failing.shift()! };
	};
	const store = {
		sent: { value: { brief: "", review: "" } },
		board: { value: { goals: [], books: [], projects: [] } },
		chat: { value: null },
		schedule: {
			value: { timeZone: "UTC", brief: { on: true, at: "08:00" }, review: { on: true, day: 0, at: "17:00" } },
		},
		markSent: async (args: unknown) => marked.push(args),
		release() {},
	};
	const sender = {
		send: async () => answer("all"),
		resend: async ({ devices }: { devices: readonly string[] }) => answer(devices),
		release() {},
	};
	const ctx = { get: async (what: unknown) => (what === GoalsStore ? store : sender) } as never;
	const missed: Missed = new Map();
	assert.equal(await remind(morning, missed, ctx), false);
	assert.equal(await remind(morning + 300_000, missed, ctx), false);
	assert.deepEqual(marked, []);
	assert.equal(await remind(morning + 600_000, missed, ctx), true);
	assert.deepEqual(calls, ["all", ["phone"], ["phone"]]);
	assert.deepEqual(marked, [{ kind: "brief", day: "2026-12-28" }]);
	assert.equal(missed.size, 0);
});

it("starts on the server's time zone, and changes only what a schedule change names", async () => {
	const ann = await k.person("Ann");
	const board = await k.thingIn(k.pi);
	await k.role(k.pi, board, { kind: "person", person: ann.person }, "participant");
	await k.holding(ann, k.pi, board, async (ref, ctx) => {
		const brief = { on: true, at: "08:00" };
		const review = { on: true, day: 0, at: "17:00" };
		assert.deepEqual(ref.schedule!.value, { timeZone: ownZone(), chosen: false, brief, review });
		await ref.setSchedule!({ timeZone: "Europe/Paris", review: { day: 5 } }, ctx);
		await until(ref.schedule!, ({ chosen }) => chosen, within("the time zone", ctx));
		assert.deepEqual(ref.schedule!.value, {
			timeZone: "Europe/Paris",
			chosen: true,
			brief,
			review: { ...review, day: 5 },
		});
		await refused(ref.setSchedule!({ timeZone: "Mars/Base" }, ctx), "invalid", "badZone");
		await refused(ref.setSchedule!({ brief: { at: "25:00" } }, ctx), "invalid");
	});
});
