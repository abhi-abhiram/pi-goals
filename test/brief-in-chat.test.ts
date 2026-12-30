// The brief in a chat: an agent brings it there, it is posted once and never inside an answer, and the page draws it
// from the board. Set `SHOTS` to a folder to keep screenshots.
import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { afterEach, beforeEach, it } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type Reference,
	until,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import {
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import {
	type EntryRecord,
	fauxAssistantMessage,
	fauxToolCall,
	ROOT_CONVERSATION_ID,
} from "@earendil-works/pi-roam/v1/worker";
import { CardEntry, CardPoster, GoalsShower } from "../goals/card-contract.ts";
import type { ReminderData } from "../goals/reminders.ts";
import { remind } from "../goals/server.ts";
import { GoalsStore } from "../goals/store.ts";
import { PushSender } from "../push/contract.server.ts";
import { pluginsCopy } from "./plugins-copy.ts";

let copy: string;
let t: TestServer;
let h: TestHarness;
beforeEach(async () => {
	copy = await pluginsCopy();
	t = await testServer({ plugins: [copy, TEST_MODEL_PROVIDER] }, context);
	h = await testHarness(t, { plugins: [copy], settings: "agent thing" }, context);
});
afterEach(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
		await rm(copy, { recursive: true, force: true });
	}
});

const CARD: ReminderData = { kind: "brief", day: "2026-12-29", books: [], project: null };

/** Posts on the harness's own worker: through the server's host, a second worker would start. */
const post = (card = CARD) =>
	h.host.root(
		async (ctx) =>
			(await ctx.get(CardPoster, { session: h.session })).post({ card, text: "3 goals left\nRun twice" }, ctx),
		context,
		{ principal: { kind: "server" } },
	);

const entries = async (): Promise<readonly EntryRecord[]> => {
	const chat = (await (await h.harness(context)).durable.conversation(ROOT_CONVERSATION_ID, context))!;
	return (await chat.entries({ order: "ascending" }, 100, undefined, context)).items;
};
const cards = async () => (await entries()).filter(({ kind }) => kind === CardEntry.kind);

const script = (here: boolean) => [
	fauxAssistantMessage(
		[
			fauxToolCall("codemode", {
				code: `const { thing: board } = (await tools.pi__things__workspace__things({})).find(({ kind }) => kind === "abhi__goals__board");
					return tools.abhi__goals__board__brief_here({ board, change: { here: ${here} } });`,
			}),
		],
		{ stopReason: "toolUse" },
	),
	fauxAssistantMessage("Done."),
];

it("posts a day's card once, and starts no answer", async () => {
	h.respond([fauxAssistantMessage("Good.")]);
	assert.deepEqual(await post(), { posted: true });
	assert.deepEqual(await post(), { posted: true });
	assert.deepEqual(
		(await entries()).map(({ kind }) => kind),
		[CardEntry.kind],
	);
	await post({ ...CARD, day: "2026-12-30" });
	assert.equal((await cards()).length, 2);
	// Read with the next message.
	assert.equal((await h.ask("ran today", context)).status, "done");
	assert.ok(JSON.stringify((await cards())[0]!.model).includes("Run twice"));
});

it("waits while the agent answers", async () => {
	const began = Promise.withResolvers<void>();
	const release = Promise.withResolvers<void>();
	h.respond([
		async () => {
			began.resolve();
			await release.promise;
			return fauxAssistantMessage("Here it is.");
		},
	]);
	const asked = h.ask("Write me a story.", context);
	await began.promise;
	assert.deepEqual(await post(), { posted: false });
	release.resolve();
	await asked;
	// The run ends a moment after its answer.
	for (let tries = 0; !(await post()).posted; tries++) {
		assert.ok(tries < 100, "never posted");
		await new Promise((settled) => setTimeout(settled, 50));
	}
	assert.equal((await entries()).at(-1)?.kind, CardEntry.kind);
});

it("shows the goals at once while the agent answers, with nothing for the agent to read", async () => {
	const began = Promise.withResolvers<void>();
	const release = Promise.withResolvers<void>();
	h.respond([
		async () => {
			began.resolve();
			await release.promise;
			return fauxAssistantMessage("Here it is.");
		},
	]);
	const asked = h.ask("Write me a story.", context);
	await began.promise;
	const show = (request: string) =>
		h.host.root(
			async (ctx) => {
				const shower = await ctx.get(GoalsShower, { session: h.session });
				const conversation = conversationKey(ROOT_CONVERSATION_ID);
				return shower.show!({ conversation, day: CARD.day, request }, ctx);
			},
			context,
			{ principal: { kind: "server" } },
		);
	await show("a");
	await show("a");
	assert.deepEqual(
		(await cards()).map(({ data, model }) => [data, model]),
		[[{ kind: "goals", day: CARD.day, books: [], project: null }, undefined]],
	);
	release.resolve();
	assert.equal((await asked).status, "done");
});

it("refuses a card from anyone but the server", async () => {
	await assert.rejects(
		h.host.root(
			async (ctx) => (await ctx.get(CardPoster, { session: h.session })).post({ card: CARD, text: "" }, ctx),
			context,
			{
				principal: { kind: "worker", session: h.session },
			},
		),
	);
});

it("brings the brief to the chat that asked, whose notification opens it, until the chat ends it or is archived", async () => {
	const day = "2026-12-29";
	const morning = Date.parse(`${day}T08:00:00Z`);
	const store = <T>(use: (store: Reference<typeof GoalsStore>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
		t.host.root(async (ctx) => {
			const held = await ctx.get(GoalsStore, {});
			try {
				return await use(held, ctx);
			} finally {
				held.release();
			}
		}, context);
	/** Where a tap on the brief's notification leads. */
	const path = () =>
		store(async (held, ctx) => {
			await held.setSchedule({ timeZone: "UTC" }, ctx);
			await held.markSent({ kind: "brief", day: "" }, ctx);
			await until(held.sent, (sent) => sent.brief === "", within("the day cleared", ctx));
			let sent = "";
			const send = async (message: { path: string }) => {
				sent = message.path;
				return { devices: 1, sent: 1, failed: [] };
			};
			// The real context, but for the notifications.
			const faked = new Proxy(ctx, {
				get: (target, name) => {
					if (name === "get")
						return (what: unknown, params: never) =>
							what === PushSender ? { send, release() {} } : target.get(what as never, params);
					const value = Reflect.get(target, name, target);
					return typeof value === "function" ? value.bind(target) : value;
				},
			});
			await remind(morning, new Map(), faked);
			return sent;
		});
	const chat = (session: string | null) =>
		store((held, ctx) => until(held.chat, (now) => now === session, within(`the chat ${session}`, ctx)));

	assert.equal(await path(), "/?app=abhi.goals.app");
	h.respond(script(true));
	await h.ask("Send my brief here", context);
	await chat(h.session);
	assert.equal(await path(), `/at/w/${h.session}?from=pi.coding.app`);
	h.respond(script(false));
	await h.ask("Stop sending it here", context);
	await chat(null);
	assert.equal(await path(), "/?app=abhi.goals.app");

	await store((held, ctx) => held.setChat({ session: h.session }, ctx));
	await t.host.root(async (ctx) => {
		const here = await ctx.get(Workspace, { workspace: h.workspace });
		const { parent } = await until(here.info, (info) => info.present, within("the chat's place", ctx));
		const move = withTicks(await ctx.get(Workspace, { workspace: parent! }), "move")!;
		await move.archiveWorkspace({ workspace: h.workspace, archived: true }, ctx);
	}, context);
	assert.equal(await path(), "/?app=abhi.goals.app");
});
