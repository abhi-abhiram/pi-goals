// The goals plugin's store: the one board, each change in one commit, and when each reminder was last sent. Server
// only; it checks no caller (the things layer admits the board's holders).
import {
	type Ctx,
	type EpochMs,
	type FacetHost,
	invalid,
	lit,
	method,
	obj,
	type PiRoamPrincipal,
	str,
	union,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { addDays, clock, isDay, nextPeriod, periodOf } from "./calendar.ts";
import { Board, boardMethods, type Goal, LIMITS } from "./contract.ts";
import { messages } from "./messages.ts";
import { goalsPlugin } from "./plugin.ts";
import { goalsOf } from "./reminders.ts";

/** Goals older than this are cleared at the next added goal: a year to look back on. */
const KEEP_DAYS = 400;

const SentDays = obj({ brief: str(), review: str() });

const Stored = goalsPlugin.document("board", {
	version: 3,
	// Version 1's goals had no `progress` and version 2's no `from`; both are optional.
	migrate: (old) => old as { board: Board; sent: { brief: string; review: string } },
	schema: obj({ board: Board, sent: SentDays }),
	persist: true,
	checkpointWhen: () => true,
	initial: () => ({ board: { goals: [], books: [], projects: [] }, sent: { brief: "", review: "" } }),
});

export const GoalsStore = goalsPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		board: Board,
		sent: SentDays,
		...boardMethods,
		markSent: method(obj({ kind: union([lit("brief"), lit("review")]), day: str() })),
	},
});

const full = (limit: number) =>
	invalid("args", `goals: at most ${limit} at once; finish, drop or remove one first`, {
		message: messages.message("full", limit),
	});
const badDay = (day: string) =>
	invalid("args", `goals: ${JSON.stringify(day)} is no date (YYYY-MM-DD)`, { message: messages.message("badDay") });

/** The item `id` of `items`, or a refusal: another page or an agent may have removed it. */
function found<T extends { readonly id: string }>(items: readonly T[], id: string): T {
	const item = items.find((each) => each.id === id);
	if (item === undefined)
		throw invalid("args", `goals: nothing has the id ${id}`, { message: messages.message("gone") });
	return item;
}

/**
 * Takes back the goal that continues the carried `goal`, which is about to change: left there, it would be on the board
 * twice. Refused once that one is no longer as it was carried, or isn't known (carried before goals had `from`).
 */
function takeBack(board: Board, goal: Goal): void {
	const next = board.goals.find(({ from }) => from === goal.id);
	if (next?.status !== "open" || next.progress?.done !== goal.progress?.done)
		throw invalid("args", `goals: goal ${goal.id} was carried over; change the goal that continues it`, {
			message: messages.message("movedOn"),
		});
	board.goals = board.goals.filter(({ id }) => id !== next.id);
}

/** Refuses one more goal in `period` once it has its limit. */
function checkRoom(board: Board, kind: Goal["kind"], period: string): void {
	if (goalsOf(board, kind, period).length >= LIMITS[kind]) throw full(LIMITS[kind]);
}

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(GoalsStore, (_params, self) => {
		const stored = self.document(Stored);
		/** Runs `change` on the board in one commit and answers what it returned. */
		const commit = async <T>(change: (board: Board) => T, ctx: Ctx<PiRoamPrincipal>): Promise<T> => {
			let answer!: T;
			await stored.change((draft) => {
				answer = change(draft.board);
			}, ctx);
			return answer;
		};
		const today = () => clock(Date.now()).day;
		return {
			board: self.derive([stored], ([{ board }]) => board),
			sent: self.derive([stored], ([{ sent }]) => sent),
			addGoal: ({ kind, when, text, of }, ctx) =>
				commit((board) => {
					const current = periodOf(kind, today());
					const period = when === "current" ? current : nextPeriod(kind, current);
					checkRoom(board, kind, period);
					const id = uuidv7();
					const oldest = addDays(today(), -KEEP_DAYS);
					board.goals = [
						...board.goals.filter((goal) => goal.period >= oldest),
						{
							id,
							kind,
							period,
							text,
							status: "open",
							slips: 0,
							...(of === undefined ? {} : { progress: { done: 0, of } }),
						},
					];
					return id;
				}, ctx),
			editGoal: ({ id, text }, ctx) =>
				commit((board) => {
					found(board.goals, id).text = text;
					return null;
				}, ctx),
			setGoal: ({ id, status }, ctx) =>
				commit((board) => {
					const goal = found(board.goals, id);
					// A dropped or carried goal taken back needs its place again.
					if (status !== "dropped" && (goal.status === "dropped" || goal.status === "carried"))
						checkRoom(board, goal.kind, goal.period);
					if (goal.status === "carried") takeBack(board, goal);
					found(board.goals, id).status = status;
					return null;
				}, ctx),
			setProgress: ({ id, progress }, ctx) =>
				commit((board) => {
					const goal = found(board.goals, id);
					if (goal.status !== "open" && goal.status !== "done")
						throw invalid("args", `goals: goal ${id} is ${goal.status}`, {
							message: messages.message("notOpen"),
						});
					goal.progress = progress;
					goal.status = progress.done >= progress.of ? "done" : "open";
					return null;
				}, ctx),
			carryGoal: ({ id }, ctx) =>
				commit((board) => {
					const goal = found(board.goals, id);
					if (goal.status !== "open")
						throw invalid("args", `goals: goal ${id} is ${goal.status}, not open`, {
							message: messages.message("notOpen"),
						});
					const current = periodOf(goal.kind, today());
					const period = goal.period < current ? current : nextPeriod(goal.kind, goal.period);
					checkRoom(board, goal.kind, period);
					goal.status = "carried";
					const next = uuidv7();
					board.goals.push({
						id: next,
						kind: goal.kind,
						period,
						text: goal.text,
						status: "open",
						slips: goal.slips + 1,
						from: goal.id,
						...(goal.progress === undefined ? {} : { progress: { ...goal.progress } }),
					});
					return next;
				}, ctx),
			addBook: ({ title, pages, by }, ctx) =>
				commit((board) => {
					if (!isDay(by)) throw badDay(by);
					if (board.books.length >= LIMITS.books) throw full(LIMITS.books);
					const id = uuidv7();
					board.books.push({ id, title, pages, page: 0, by });
					return id;
				}, ctx),
			editBook: ({ id, title, pages, by }, ctx) =>
				commit((board) => {
					if (!isDay(by)) throw badDay(by);
					const book = found(board.books, id);
					Object.assign(book, { title, pages, by, page: Math.min(book.page, pages) });
					return null;
				}, ctx),
			logPage: ({ id, page }, ctx) =>
				commit((board) => {
					const book = found(board.books, id);
					if (page > book.pages)
						throw invalid("args", `goals: the book has ${book.pages} pages`, {
							message: messages.message("pastEnd", book.pages),
						});
					book.page = page;
					return null;
				}, ctx),
			removeBook: ({ id }, ctx) =>
				commit((board) => {
					found(board.books, id);
					board.books = board.books.filter((book) => book.id !== id);
					return null;
				}, ctx),
			addProject: ({ name, next }, ctx) =>
				commit((board) => {
					if (board.projects.length >= LIMITS.projects) throw full(LIMITS.projects);
					const id = uuidv7();
					board.projects.push({ id, name, next, touchedAt: Date.now() as EpochMs });
					return id;
				}, ctx),
			setNext: ({ id, next }, ctx) =>
				commit((board) => {
					Object.assign(found(board.projects, id), { next, touchedAt: Date.now() });
					return null;
				}, ctx),
			removeProject: ({ id }, ctx) =>
				commit((board) => {
					found(board.projects, id);
					board.projects = board.projects.filter((project) => project.id !== id);
					return null;
				}, ctx),
			markSent: async ({ kind, day }, ctx) => {
				await stored.change((draft) => {
					draft.sent[kind] = day;
				}, ctx);
				return null;
			},
		};
	});
}
