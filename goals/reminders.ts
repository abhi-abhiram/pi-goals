// What the reminders say and when they are due, from the board and the time alone.
import { addDays, clock, DAY_MS, daysBetween, minuteOf, periodOf } from "./calendar.ts";
import type { Board, Book, Goal, Project, Schedule } from "./contract.ts";

/** The day each reminder was last sent (`""`: never). */
export type Sent = { readonly brief: string; readonly review: string };
export type ReminderKind = keyof Sent;

/** How many minutes late a reminder is still sent, on its own day: the Pi may have been off. */
const LATE = { brief: 4 * 60, review: 5 * 60 };
/** A project untouched this long is called out. */
const STALE_DAYS = 7;

/** The reminder due at `now`, if one is. */
export function due(now: number, sent: Sent, { timeZone, brief, review }: Schedule): ReminderKind | undefined {
	const { day, weekday, minute } = clock(now, timeZone);
	const within = (at: string, late: number) => minute >= minuteOf(at) && minute < minuteOf(at) + late;
	if (brief.on && sent.brief !== day && within(brief.at, LATE.brief)) return "brief";
	if (review.on && weekday === review.day && sent.review !== day && within(review.at, LATE.review)) return "review";
	return undefined;
}

/** Whether the week's review is open: on its day, from its time. */
export function reviewing(now: number, { timeZone, review }: Schedule): boolean {
	const { weekday, minute } = clock(now, timeZone);
	return review.on && weekday === review.day && minute >= minuteOf(review.at);
}

/** The goals of `period` still being kept: not dropped, nor continued in a later period. */
export const goalsOf = (board: Board, kind: Goal["kind"], period: string): readonly Goal[] =>
	board.goals.filter(
		(goal) => goal.kind === kind && goal.period === period && goal.status !== "dropped" && goal.status !== "carried",
	);

/** Open goals to decide on: those of past weeks and months, and this week's while it is reviewed. */
export function undecided(board: Board, now: number, schedule: Schedule): readonly Goal[] {
	const { day } = clock(now, schedule.timeZone);
	const open = reviewing(now, schedule);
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

/** What a reminder says. */
type Message = { readonly title: string; readonly body: string };

/** The day's project and the days it was left alone: one a day, in turn; one left alone for a week goes first. */
function projectOf({ projects }: Board, now: number, day: string): { project: Project; idle: number } | undefined {
	const oldest = projects.toSorted((a, b) => a.touchedAt - b.touchedAt)[0];
	if (oldest === undefined) return undefined;
	const idle = Math.floor((now - oldest.touchedAt) / DAY_MS);
	return idle >= STALE_DAYS
		? { project: oldest, idle }
		: { project: projects[daysBetween("2026-01-01", day) % projects.length]!, idle: 0 };
}

/**
 * What a chat's card keeps of its reminder: ids and numbers alone, as it draws the goals from the board, for whoever may
 * read that. `to`: the page to reach that day.
 */
export type ReminderData = {
	kind: ReminderKind;
	day: string;
	books: { id: string; pages: number; to: number }[];
	project: string | null;
};

/** Any card's; `goals`: the whole board, asked for with `/goals`. */
export type CardData = Omit<ReminderData, "kind"> & { kind: ReminderKind | "goals" };

export function cardOf(kind: ReminderKind, board: Board, now: number, schedule: Schedule): ReminderData {
	const { day } = clock(now, schedule.timeZone);
	if (kind === "review") return { kind, day, books: [], project: null };
	const books = board.books.flatMap((book) => {
		const pages = pagesToday(book, day);
		return pages > 0 ? [{ id: book.id, pages, to: book.page + pages }] : [];
	});
	return { kind, day, books, project: projectOf(board, now, day)?.project.id ?? null };
}

/** Whether a card is over, shown as one line: from the next day on, and a brief once that day's review is open. */
export function cardOver({ kind, day }: CardData, now: number, schedule: Schedule): boolean {
	return day !== clock(now, schedule.timeZone).day || (kind === "brief" && reviewing(now, schedule));
}

/** The daily message. */
export function brief(board: Board, now: number, schedule: Schedule): Message {
	const { day } = clock(now, schedule.timeZone);
	const week = goalsOf(board, "week", periodOf("week", day));
	const open = week.filter((goal) => goal.status === "open");
	const late = undecided(board, now, schedule).length;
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
	const today = projectOf(board, now, day);
	if (today !== undefined)
		lines.push(
			`🛠️ ${today.project.name}: ${today.project.next}${today.idle > 0 ? ` (untouched for ${today.idle} days)` : ""}`,
		);
	const title =
		week.length > 0 && open.length === 0
			? "🎉 This week's goals are done"
			: open.length === 0
				? "☀️ Your goals today"
				: `☀️ ${count(open.length, "goal")} left this week`;
	return { title, body: lines.join("\n") };
}

/** The weekly message. */
export function review(board: Board, now: number, schedule: Schedule): Message {
	const { day } = clock(now, schedule.timeZone);
	const week = goalsOf(board, "week", periodOf("week", day));
	const done = week.filter((goal) => goal.status === "done").length;
	const lines = undecided(board, now, schedule).map((goal) => `🎯 ${lineOf(goal)}`);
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
