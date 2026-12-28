// What the reminders say and when they are due, from the board and the time alone.
import { addDays, clock, DAY_MS, daysBetween, periodOf } from "./calendar.ts";
import type { Board, Book, Goal } from "./contract.ts";

/** The day each reminder was last sent (`""`: never). */
export type Sent = { readonly brief: string; readonly review: string };
export type ReminderKind = keyof Sent;

/** Daily from 8 AM, sent late until noon; Sundays from 5 PM, sent late until 10 PM. */
const BRIEF = { from: 8, until: 12 };
export const REVIEW = { weekday: 0, from: 17, until: 22 };
/** A project untouched this long is called out. */
const STALE_DAYS = 7;

/** The reminder due at `now`, if one is. */
export function due(now: number, sent: Sent): ReminderKind | undefined {
	const { day, weekday, hour } = clock(now);
	if (hour >= BRIEF.from && hour < BRIEF.until && sent.brief !== day) return "brief";
	if (weekday === REVIEW.weekday && hour >= REVIEW.from && hour < REVIEW.until && sent.review !== day) return "review";
	return undefined;
}

/** Whether the week's review is open: Sunday from 5 PM. */
export function reviewing(now: number): boolean {
	const { weekday, hour } = clock(now);
	return weekday === REVIEW.weekday && hour >= REVIEW.from;
}

/** The goals of `period` still being kept: not dropped, nor continued in a later period. */
export const goalsOf = (board: Board, kind: Goal["kind"], period: string): readonly Goal[] =>
	board.goals.filter(
		(goal) => goal.kind === kind && goal.period === period && goal.status !== "dropped" && goal.status !== "carried",
	);

/** Open goals to decide on: those of past weeks and months, and this week's while it is reviewed. */
export function undecided(board: Board, now: number): readonly Goal[] {
	const { day } = clock(now);
	const open = reviewing(now);
	return board.goals.filter((goal) => {
		if (goal.status !== "open") return false;
		const current = periodOf(goal.kind, day);
		return goal.period < current || (open && goal.kind === "week" && goal.period === current);
	});
}

/** Pages to read a day, today included, to finish `book` on its day; the whole rest once that day is here or past. */
export function pagesToday(book: Book, day: string): number {
	const left = Math.max(0, book.pages - book.page);
	return Math.ceil(left / Math.max(1, daysBetween(day, book.by) + 1));
}

/** A goal in a message: its words, and how far it has come where it is counted. */
const lineOf = ({ text, progress }: Goal): string =>
	progress === undefined ? text : `${text} (${progress.done} of ${progress.of})`;

/** A past week or month with its goals, as they ended. */
export type Past = { readonly kind: Goal["kind"]; readonly period: string; readonly goals: readonly Goal[] };

/** The past weeks and months that had goals, the newest first. */
export function pastPeriods(board: Board, day: string): readonly Past[] {
	const past = new Map<string, { kind: Goal["kind"]; period: string; goals: Goal[] }>();
	for (const goal of board.goals) {
		const { kind, period } = goal;
		if (period >= periodOf(kind, day)) continue;
		const known = past.get(period);
		if (known === undefined) past.set(period, { kind, period, goals: [goal] });
		else known.goals.push(goal);
	}
	return [...past.values()].sort((a, b) => (a.period < b.period ? 1 : -1));
}

/** The 8 AM message. */
export function brief(board: Board, now: number): { readonly title: string; readonly body: string } {
	const { day } = clock(now);
	const week = goalsOf(board, "week", periodOf("week", day));
	const open = week.filter((goal) => goal.status === "open");
	const late = undecided(board, now).length;
	const lines: string[] = [];
	if (late > 0) lines.push(`${count(late, "unfinished goal")} to carry over or drop`);
	if (week.length === 0) lines.push("No goals set for this week yet");
	for (const goal of open) lines.push(`🎯 ${lineOf(goal)}`);
	if (day.endsWith("-01") && goalsOf(board, "month", periodOf("month", day)).length === 0)
		lines.push("New month: set 1 or 2 goals for it");
	for (const book of board.books) {
		const pages = pagesToday(book, day);
		if (pages > 0)
			lines.push(`📖 Read ${count(pages, "page")} of ${book.title}${book.by < day ? " (past its date)" : ""}`);
	}
	// One project a day, in turn; one left alone for a week goes first.
	const { projects } = board;
	const oldest = projects.toSorted((a, b) => a.touchedAt - b.touchedAt)[0];
	const idle = oldest === undefined ? 0 : Math.floor((now - oldest.touchedAt) / DAY_MS);
	const project =
		idle >= STALE_DAYS ? oldest : projects[daysBetween("2026-01-01", day) % Math.max(1, projects.length)];
	if (project !== undefined)
		lines.push(`🛠️ ${project.name}: ${project.next}${idle >= STALE_DAYS ? ` (untouched for ${idle} days)` : ""}`);
	const title =
		week.length > 0 && open.length === 0
			? "🎉 This week's goals are done"
			: open.length === 0
				? "☀️ Good morning"
				: `☀️ ${count(open.length, "goal")} left this week`;
	return { title, body: lines.join("\n") };
}

/** The Sunday message. */
export function review(board: Board, now: number): { readonly title: string; readonly body: string } {
	const { day } = clock(now);
	const week = goalsOf(board, "week", periodOf("week", day));
	const done = week.filter((goal) => goal.status === "done").length;
	const lines = undecided(board, now).map((goal) => `🎯 ${lineOf(goal)}`);
	// The month ends within the next week: its goals need a look too.
	if (addDays(day, 7).slice(0, 7) !== day.slice(0, 7)) lines.push("The month is ending: look at its goals too");
	lines.push("Tell Pi in a chat what to carry over, and next week's goals");
	return {
		title:
			week.length === 0 ? "🌙 Weekly review: plan next week" : `🌙 Weekly review: ${done} of ${week.length} done`,
		body: lines.join("\n"),
	};
}

const count = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? "" : "s"}`;
