// The board on the server: who may change it, its limits, carrying a goal over, and a reminder sent once.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { type KindServer, kindServer, refused, within } from "@earendil-works/pi-roam/v1/testing";
import { clock, nextPeriod, periodOf } from "../calendar.ts";
import { BoardKind } from "../contract.ts";
import { goalsPlugin } from "../plugin.ts";
import goalsServer from "../server.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let k: KindServer<typeof BoardKind>;
beforeEach(async () => {
	k = await kindServer({ name: goalsPlugin.name, root: ROOT, server: goalsServer }, BoardKind, context);
});
afterEach(() => k.close());

const week = () => periodOf("week", clock(Date.now()).day);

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
