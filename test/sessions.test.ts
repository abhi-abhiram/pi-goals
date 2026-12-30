// The session notifications on a real server with real session workers and a scripted model, to a fake push service.
// Carl may open every session and never looks: his notification shows that a session's end was handled, so who else got
// none was left out on purpose.
import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { after, before, beforeEach, it } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	until,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { InputAuthor } from "@earendil-works/pi-roam/v1/harness";
import { callerKey, makeWorkspace, SessionAccess, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentKind, SessionControl, SessionPresence, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner as machineOwner,
	type PagePerson,
	Place,
	person,
	TEST_MODEL_PROVIDER,
	TEST_PLACES,
	type TestServer,
	testModelProvider,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { deviceId, PushStore } from "../push/store.ts";
import { AtDesk, InFront, MyNotices } from "../sessions/own.ts";
import { type Arrived, fakePush } from "./fake-push.ts";
import { pluginsCopy } from "./plugins-copy.ts";

let copy: string;
let t: TestServer;
let push: ReturnType<typeof fakePush>;
let owner: PagePerson;
let ann: PagePerson;
let carl: PagePerson;
let team: WorkspaceId;

const asServer = <T>(run: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> => t.host.root(run, context);

// One server: its start is most of the time, and every case makes its own sessions.
before(async () => {
	copy = await pluginsCopy();
	push = fakePush();
	t = await testServer({ plugins: [copy, TEST_MODEL_PROVIDER, TEST_PLACES] }, context);
	owner = await machineOwner(t, context);
	team = await asServer(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: owner.person } as const;
		const made = await makeWorkspace(
			things,
			Place,
			{ workspace: await things.pi({}, ctx), name: "Team", input: {}, by },
			ctx,
		);
		return made.workspace;
	});
	ann = await person(t, { name: "Ann", in: [team] }, context);
	carl = await person(t, { name: "Carl", in: [team] }, context);
	const bob = await person(t, { name: "Bob" }, context);
	await asServer(async (ctx) => {
		await push.turnOn("ann-phone", ann.person, ctx);
		await push.turnOn("carl-phone", carl.person, ctx);
		await push.turnOn("bob-phone", bob.person, ctx);
	});
});
beforeEach(() => push.arrived.splice(0));
after(async () => {
	await t?.close(context);
	push?.restore();
	await rm(copy, { recursive: true, force: true });
});

/** A session in Team whose model answers with `script`. */
async function session(script: string[], failing = false): Promise<SessionId> {
	const provider = await testModelProvider(t, { workspace: team, by: owner, script }, context);
	return asServer(async (ctx) => {
		const made = await makeWorkspace(
			await ctx.get(Things, {}),
			SessionWorkspace,
			{
				workspace: team,
				name: "Fix login",
				input: { model: { provider, model: ids.model("faux-1"), thinking: "off" } },
				by: { kind: "person", person: owner.person },
			},
			ctx,
		);
		// Its model is gone by the time it is asked.
		if (failing) await (await ctx.get(Things, {})).remove({ thing: provider }, ctx);
		return sessionOf(made.workspace);
	});
}

let sends = 0;
const send = (to: SessionId, author: InputAuthor = { kind: "person", person: ann.person, name: ann.name }) =>
	asServer(async (ctx) => {
		const control = await ctx.get(SessionControl, { session: to });
		await control.send({ text: "Go", author, requestId: `${++sends}` }, ctx);
		control.release();
	});

/** The first `count` notifications Carl got, once there. */
async function carls(count: number): Promise<Arrived[]> {
	for (;;) {
		const got = push.arrived.filter(({ device }) => device === "carl-phone");
		if (got.length >= count) return got;
		await new Promise((done) => setTimeout(done, 20));
	}
}
const gotBy = (device: string) => push.arrived.filter((one) => one.device === device).map(({ title }) => title);

it("tells who may open the session that it is done, with the answer's first line and its address", async () => {
	const to = await session(["## Fixed **it**\n\nThe rest."]);
	await send(to);
	const [got] = await carls(1);
	assert.deepEqual(got, {
		device: "carl-phone",
		title: "Fix login is done",
		body: "Fixed it",
		path: `/at/w/${to}?from=pi.coding.app`,
		tag: to.replaceAll("-", ""),
	});
	await send(to, { kind: "agent", session: to, name: "Another" });
	await carls(2);
	assert.deepEqual(gotBy("ann-phone"), ["Fix login is done", "Fix login is done"]);
	assert.deepEqual(gotBy("bob-phone"), [], "Bob may not open it");
});

it("tells that a session needs a person, and leaves it at that when the run ends", async () => {
	const code = `return await tools.pi__things__workspace__ask({ question: "Ship it?" })`;
	const to = await session([callAnswer("codemode", { code }), "I asked."]);
	await send(to);
	const [got] = await carls(1);
	assert.deepEqual([got?.title, got?.body], ["Fix login needs you", "It asked you a question."]);
	// Another session's end, handled after this one's.
	await idle(to);
	await send(await session(["Fine"]));
	assert.deepEqual(
		(await carls(2)).map(({ title, body }) => [title, body]),
		[
			["Fix login needs you", "It asked you a question."],
			["Fix login is done", "Fine"],
		],
	);
});

it("says it is done to who saw the question on their screen and left", async () => {
	const code = `return await tools.pi__things__workspace__ask({ question: "Ship it?" })`;
	const to = await session([callAnswer("codemode", { code }), callAnswer("bash", { command: "sleep 2" }), "I asked."]);
	const page = await t.client(ann, context);
	try {
		await page.root(async (ctx) => {
			const presence = await ctx.get(SessionPresence, { session: to });
			const front = await ctx.get(InFront, {});
			await send(to);
			await carls(1);
			front.release();
			presence.release();
		}, context);
		while (gotBy("ann-phone").length === 0) await new Promise((done) => setTimeout(done, 20));
		assert.deepEqual(gotBy("ann-phone"), ["Fix login is done"]);
		assert.deepEqual(gotBy("carl-phone"), ["Fix login needs you"]);
	} finally {
		await page.close(context);
	}
});

it("says that a run failed", async () => {
	await send(await session(["never"], true));
	assert.equal((await carls(1))[0]?.title, "Fix login failed");
	assert.deepEqual(gotBy("bob-phone"), []);
});

it("says nothing of a failed run a plugin started", async () => {
	const to = await session(["never"], true);
	await send(to, { kind: "plugin", plugin: ids.plugin("acme.ci"), name: "CI" });
	await idle(to, "failed");
	// Another session's failure, handled after this one's.
	const other = await session(["never"], true);
	await send(other);
	const [got] = await carls(1);
	assert.equal(got?.path, `/at/w/${other}?from=pi.coding.app`);
	await new Promise((done) => setTimeout(done, 500));
	assert.equal(push.arrived.length, 2, "Ann's and Carl's");
});

it("leaves out who has the session open in front, not who has it open behind", async () => {
	const to = await session(["One", "Two"]);
	const page = await t.client(ann, context);
	try {
		await page.root(async (ctx) => {
			const presence = await ctx.get(SessionPresence, { session: to });
			await until(presence.count, (count) => count === 1, ctx);
			const front = await ctx.get(InFront, {});
			await send(to);
			await carls(1);
			assert.deepEqual(gotBy("ann-phone"), []);
			front.release();
			await send(to);
			await carls(2);
			assert.deepEqual(gotBy("ann-phone"), ["Fix login is done"]);
			presence.release();
		}, context);
	} finally {
		await page.close(context);
	}
});

it("tells who has Pi Roam open on a computer there alone, and on the phone once they are away", async () => {
	const to = await session(["One", "Two", "Three"]);
	await asServer((ctx) => push.turnOn("ann-mac", ann.person, ctx));
	const page = await t.client(ann, context);
	const device = (name: string) => deviceId(`https://fcm.googleapis.com/fcm/send/${name}`);
	try {
		await page.root(async (ctx) => {
			const mac = await ctx.get(AtDesk, { device: device("ann-mac") });
			await send(to);
			await carls(1);
			await eventually(() => gotBy("ann-mac").length === 1);
			assert.deepEqual(gotBy("ann-phone"), []);
			mac.release();
			await send(to);
			await eventually(() => gotBy("ann-phone").length === 1);
			// A device that is off, or another person's, takes nothing: the phone gets it.
			const wrong = await ctx.get(AtDesk, { device: device("carl-phone") });
			await send(to);
			await eventually(() => gotBy("ann-phone").length === 2);
			wrong.release();
		}, context);
	} finally {
		await page.close(context);
		await asServer(async (ctx) => {
			const store = await ctx.get(PushStore, {});
			await store.unsubscribe({ id: device("ann-mac") }, ctx);
			store.release();
		});
	}
});

it("says nothing of a run a person stopped, or one a plugin started", async () => {
	const to = await session([callAnswer("bash", { command: "sleep 60" }), "Two", "Three"]);
	await send(to);
	await asServer(async (ctx) => {
		const control = await ctx.get(SessionControl, { session: to });
		while (!(await control.stop({}, ctx)).stopped) await new Promise((done) => setTimeout(done, 20));
		control.release();
	});
	await idle(to);
	await send(to, { kind: "plugin", plugin: ids.plugin("acme.ci"), name: "CI" });
	await idle(to);
	await send(to);
	const [got] = await carls(1);
	assert.deepEqual([got?.title, got?.body], ["Fix login is done", "Three"]);
	assert.equal(push.arrived.length, 2, "Ann's and Carl's");
});

it("tells a session's end once, not its subagents'", async () => {
	const code = `return await tools.pi__subagents__tools__spawn({ name: "helper", task: "Look", tools: [] })`;
	const to = await session([callAnswer("codemode", { code }), "It looks.", "Finished"]);
	await send(to);
	await carls(1);
	await idle(to);
	const helpers = await asServer(async (ctx) => {
		const access = await ctx.get(SessionAccess, {
			session: to,
			callerKey: callerKey({ kind: "person", person: ann.person, name: ann.name }),
		});
		const { agentThing } = (await until(access.answer, (answer) => answer !== null, ctx))!;
		const agent = await ctx.get(AgentKind.contract, { workspace: to, thing: agentThing });
		const watch = await agent.subagents.watch(ctx);
		const names = watch.value.rows.map(({ name }) => name);
		await watch.stop();
		agent.release();
		access.release();
		return names;
	});
	assert.deepEqual(helpers, ["helper"]);
	await send(to);
	assert.equal((await carls(2)).length, 2);
});

it("follows a person's switch and their muted sessions", async () => {
	const to = await session(["One", "Two", "Three"]);
	const page = await t.client(ann, context);
	try {
		await page.root(async (ctx) => {
			const mine = await ctx.get(MyNotices, {});
			await mine.setMuted({ session: to, muted: true }, ctx);
			await send(to);
			await carls(1);
			await mine.setMuted({ session: to, muted: false }, ctx);
			await mine.setOn({ on: false }, ctx);
			await send(to);
			await carls(2);
			assert.deepEqual(gotBy("ann-phone"), []);
			await mine.setOn({ on: true }, ctx);
			await send(to);
			await carls(3);
			assert.deepEqual(gotBy("ann-phone"), ["Fix login is done"]);
			mine.release();
		}, context);
	} finally {
		await page.close(context);
	}
});

async function eventually(is: () => boolean): Promise<void> {
	while (!is()) await new Promise((done) => setTimeout(done, 20));
}

/** Waits until nothing runs in `session`, its last run ended as `state`. */
async function idle(session: SessionId, state: "none" | "failed" = "none"): Promise<void> {
	for (;;) {
		const [facts] = await asServer(async (ctx) => (await ctx.get(Things, {})).factsOf({ rows: [session] }, ctx));
		if (facts?.attention === state) return;
		await new Promise((done) => setTimeout(done, 20));
	}
}
