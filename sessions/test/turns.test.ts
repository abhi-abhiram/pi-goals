// What counts as a session's end, from its facts alone, and what a notification says of it.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type SessionFacts, Turns } from "../turns.ts";
import { firstLine, messageOf } from "../words.ts";

const START = 1_000;
const row = (facts: Partial<SessionFacts>): SessionFacts => ({
	session: "s1",
	name: "One",
	attention: "none",
	touchedAt: 0,
	run: "idle",
	answeredAt: 0,
	...facts,
});
const kinds = (turns: Turns, facts: Partial<SessionFacts>) => turns.next([row(facts)]).map(({ kind }) => kind);

describe("endings", () => {
	it("tells an answer once, when all of the session is quiet", () => {
		const turns = new Turns([], START);
		assert.deepEqual(kinds(turns, { attention: "working", run: "busy" }), []);
		assert.deepEqual(kinds(turns, { attention: "working", answeredAt: 1_100 }), [], "a subagent still works");
		assert.deepEqual(kinds(turns, { answeredAt: 1_100 }), ["done"]);
		assert.deepEqual(kinds(turns, { answeredAt: 1_100, name: "Renamed" }), []);
	});

	it("tells a run too short to be seen at work", () => {
		assert.deepEqual(kinds(new Turns([], START), { answeredAt: 1_100 }), ["done"]);
	});

	it("tells nothing that ended before it followed, but the end of what was at work then", () => {
		const turns = new Turns([row({ answeredAt: 900 }), row({ session: "s2", attention: "working" })], START);
		assert.deepEqual(kinds(turns, { answeredAt: 900 }), []);
		assert.deepEqual(kinds(turns, { session: "s2", answeredAt: 1_100 }), ["done"]);
		assert.deepEqual(kinds(new Turns([row({ attention: "failed" })], START), { attention: "failed" }), []);
	});

	it("tells nothing of a stopped run, nor of the answer before it", () => {
		const turns = new Turns([], START);
		kinds(turns, { attention: "working" });
		assert.deepEqual(kinds(turns, { run: "stopped", answeredAt: 1_100 }), []);
		assert.deepEqual(kinds(turns, { answeredAt: 1_100 }), []);
	});

	it("tells each failure once", () => {
		const turns = new Turns([], START);
		assert.deepEqual(kinds(turns, { attention: "failed", run: "failed", touchedAt: 1_100 }), ["failed"]);
		assert.deepEqual(kinds(turns, { attention: "failed", run: "failed", touchedAt: 1_100 }), []);
		kinds(turns, { attention: "working", touchedAt: 1_100 });
		assert.deepEqual(kinds(turns, { attention: "failed", run: "failed", touchedAt: 1_100 }), ["failed"], "a retry");
	});
});

describe("words", () => {
	it("takes an answer's first line that says something, without its marks", () => {
		assert.equal(firstLine("## Fixed **it** in [login](src/login.ts)\n\nMore"), "Fixed it in login");
		assert.equal(firstLine("```ts\nconst a = 1;\n```\n---\n- `npm test` passes"), "npm test passes");
		assert.equal(firstLine("  \n"), "");
		assert.equal(firstLine("a".repeat(500)).length, 160);
	});

	it("keeps what happened when the name is long, and fits the push message's bounds", () => {
		const session = "01a2c2dc-df06-71db-9071-98626219f8a7";
		const { title, tag } = messageOf({ session, name: "n".repeat(200), kind: "asks", body: "" });
		assert.equal(title.length, 120);
		assert.match(title, /… needs you$/);
		assert.match(tag, /^[a-z0-9-]{1,32}$/);
	});
});
