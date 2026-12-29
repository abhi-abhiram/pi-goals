// Goals set in a chat: an agent (on a scripted model) finds the board and changes it through every kind of tool.
import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import {
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { pluginsCopy } from "./plugins-copy.ts";

let copy: string;
let t: TestServer;
let h: TestHarness;
beforeEach(async () => {
	copy = await pluginsCopy();
	t = await testServer({ plugins: [copy, TEST_MODEL_PROVIDER] }, context);
	h = await testHarness(t, { plugins: [copy] }, context);
});
afterEach(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
		await rm(copy, { recursive: true, force: true });
	}
});

const CODE = `
	const { thing: board } = (await tools.pi__things__workspace__things({})).find(({ kind }) => kind === "abhi__goals__board");
	const on = (tool, change) => tools["abhi__goals__board__" + tool]({ board, change }).then(({ result }) => result);
	const run = await on("add_goal", { kind: "week", when: "current", text: "Run twice", of: 2 });
	await on("set_progress", { id: run, progress: { done: 1, of: 2 } });
	await on("edit_goal", { id: run, text: "Run twice, 3 km" });
	await on("carry_goal", { id: run });
	const drop = await on("add_goal", { kind: "month", when: "current", text: "Launch" });
	await on("set_goal", { id: drop, status: "dropped" });
	const book = await on("add_book", { title: "Deep Work", pages: 300, by: "2099-01-31" });
	await on("log_page", { id: book, page: 80 });
	await on("edit_book", { id: book, title: "Deep Work", pages: 304, by: "2099-01-31" });
	const project = await on("add_project", { name: "Portfolio", next: "Draft" });
	await on("set_next", { id: project, next: "Publish" });
	const gone = await on("add_project", { name: "Old", next: "None" });
	await on("remove_project", { id: gone });
	const read = await on("add_book", { title: "Read", pages: 1, by: "2099-01-31" });
	await on("remove_book", { id: read });
	await on("link_book", { id: book, link: "obsidian://open?vault=Personal&file=Deep%20Work" });
	const chat = "01a2bd6a-e17f-747c-af57-15bbf5af8315";
	const rust = await on("add_learning", { topic: "Rust", next: "Ownership", chat });
	await on("pause_learning", { id: rust, stopped: "Borrowing", next: "Lifetimes" });
	await on("link_chat", { id: project, chat });
	const dull = await on("add_learning", { topic: "Dull", next: "None" });
	await on("remove_learning", { id: dull });
	await on("set_schedule", { timeZone: "Europe/Paris", brief: { at: "07:15" } });
	return JSON.stringify((await tools.abhi__goals__board__read({ board })).board);
`;

it("lets a chat's agent set goals and report progress", async () => {
	h.respond([
		fauxAssistantMessage([fauxToolCall("codemode", { code: CODE })], { stopReason: "toolUse" }),
		fauxAssistantMessage([fauxText("Saved.")]),
	]);
	assert.equal((await h.ask("Run twice this week.", context)).status, "done");
	const { text } = h.results()[0]!;
	assert.ok(text.includes('{"goals"'), text);
	const board = JSON.parse(text.slice(text.indexOf('{"goals"'), text.lastIndexOf("}") + 1));
	assert.deepEqual(
		board.goals.map((goal: { text: string; status: string }) => [goal.text, goal.status]),
		[
			["Run twice, 3 km", "carried"],
			["Run twice, 3 km", "open"],
			["Launch", "dropped"],
		],
	);
	assert.deepEqual([board.books.length, board.books[0].page, board.books[0].pages], [1, 80, 304]);
	assert.equal(board.books[0].link, "obsidian://open?vault=Personal&file=Deep%20Work");
	assert.deepEqual([board.learning.length, board.learning[0].stopped], [1, "Borrowing"]);
	assert.equal(board.projects[0].chat, board.learning[0].chat);
	assert.deepEqual([board.projects.length, board.projects[0].next], [1, "Publish"]);
});

it("lets a chat's agent send a notification", async () => {
	const code = `
		const { thing: devices } = (await tools.pi__things__workspace__things({})).find(({ kind }) => kind === "abhi__push__devices");
		const message = { title: "Hi", body: "There", path: "/", tag: "hi", picture: "morning" };
		return JSON.stringify(await tools.abhi__push__devices__send({ devices, message }));
	`;
	h.respond([
		fauxAssistantMessage([fauxToolCall("codemode", { code })], { stopReason: "toolUse" }),
		fauxAssistantMessage([fauxText("Sent.")]),
	]);
	await h.ask("Send me a notification.", context);
	assert.ok(h.results()[0]!.text.includes('{"devices":0,"sent":0}'), h.results()[0]!.text);
});
