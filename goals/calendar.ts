// Days, weeks and months in India (UTC+5:30, no daylight saving), wherever the server or the phone is. A day is
// `2026-12-28`, a week its Monday's day, a month `2026-12`.

const OFFSET_MS = 5.5 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

export type GoalKind = "week" | "month";

/** The clock in India at `now`: its day, its weekday (0: Sunday) and its hour. */
export function clock(now: number): { readonly day: string; readonly weekday: number; readonly hour: number } {
	const local = new Date(now + OFFSET_MS);
	return { day: local.toISOString().slice(0, 10), weekday: local.getUTCDay(), hour: local.getUTCHours() };
}

const at = (day: string): number => Date.parse(`${day}T00:00:00Z`);

export const addDays = (day: string, days: number): string =>
	new Date(at(day) + days * DAY_MS).toISOString().slice(0, 10);

/** Whole days from `from` to `to`. */
export const daysBetween = (from: string, to: string): number => Math.round((at(to) - at(from)) / DAY_MS);

/** Whether `day` is a real day: `2026-02-30` isn't. */
export function isDay(day: string): boolean {
	const time = at(day);
	return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === day;
}

/** The week or month `day` is in. */
export function periodOf(kind: GoalKind, day: string): string {
	if (kind === "month") return day.slice(0, 7);
	const weekday = new Date(at(day)).getUTCDay();
	return addDays(day, -((weekday + 6) % 7));
}

/** The week or month after `period`. */
export function nextPeriod(kind: GoalKind, period: string): string {
	return kind === "week" ? addDays(period, 7) : addDays(`${period}-01`, 31).slice(0, 7);
}
