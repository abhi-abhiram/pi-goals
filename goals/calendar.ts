// Days, weeks and months in the board's time zone, wherever the server or the phone is. A day is `2026-12-28`, a week
// its Monday's day, a month `2026-12`.

export const DAY_MS = 24 * 60 * 60 * 1000;

export type GoalKind = "week" | "month";

/** The time zone of this process: the server's there, the reader's on a page. */
export const ownZone = (): string => new Intl.DateTimeFormat().resolvedOptions().timeZone;

const formats = new Map<string, Intl.DateTimeFormat>();

/** The date and time parts in `zone`; throws a `RangeError` for a zone that isn't one. */
function formatOf(zone: string): Intl.DateTimeFormat {
	let format = formats.get(zone);
	if (format === undefined) {
		format = new Intl.DateTimeFormat("en-US", {
			timeZone: zone,
			hourCycle: "h23",
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
			hour: "2-digit",
			minute: "2-digit",
		});
		formats.set(zone, format);
	}
	return format;
}

/** Whether `zone` is a time zone: `Europe/Paris`, `UTC`. */
export function isZone(zone: string): boolean {
	try {
		formatOf(zone);
		return true;
	} catch {
		return false;
	}
}

/** The clock in `zone` at `now`: its day, its weekday (0: Sunday) and the minutes since midnight. */
export function clock(
	now: number,
	zone: string,
): { readonly day: string; readonly weekday: number; readonly minute: number } {
	const parts = Object.fromEntries(
		formatOf(zone)
			.formatToParts(now)
			.map(({ type, value }) => [type, value]),
	);
	const day = `${parts.year}-${parts.month}-${parts.day}`;
	return { day, weekday: new Date(at(day)).getUTCDay(), minute: Number(parts.hour) * 60 + Number(parts.minute) };
}

/** The minutes since midnight of `08:30`. */
export const minuteOf = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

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
