// The board's page, to look at only (goals are set by telling an agent): the current goals and their progress, reading,
// projects, and how past weeks and months ended.
import { Button, Container, Heading, Link, Meter, Stack, Text } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, type Held, useAction, useLinks, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useState } from "react";
import { DeviceNotifications } from "../push/contract.web.tsx";
import { clock, nextPeriod, ownZone, periodOf } from "./calendar.ts";
import type { Board, BoardId, BoardKind, Book, Goal, Schedule } from "./contract.ts";
import styles from "./goals.module.css";
import { messages } from "./messages.ts";
import { goalsOf, type Past, pagesToday, pastPeriods, undecided } from "./reminders.ts";

/** What the page reads. */
export const BOARD_READ = ["board", "schedule"] as const;

/** Past weeks and months shown at first, and more at each press. */
const PAST_STEP = 6;

type BoardHeld = Held<typeof BoardKind.contract, typeof BOARD_READ>;

type BoardPageProps = {
	readonly held: BoardHeld;
	readonly target: { readonly kind: "thing"; readonly workspace: WorkspaceId; readonly thing: BoardId };
};

export function BoardPage({ held, target }: BoardPageProps) {
	const { t } = useMessages(messages);
	const links = useLinks();
	return (
		<Container>
			<Stack gap="large" align="stretch" className={styles.app}>
				<Heading level={1} size={2}>
					{t("title")}
				</Heading>
				<DeviceNotifications when="off" />
				<ZoneOffer held={held} />
				<BoardScreen board={held.data.board} schedule={held.data.schedule} />
				<DeviceNotifications when="on" />
				<Link href={links.href(target, { kind: "settings" })}>{t("settings")}</Link>
			</Stack>
		</Container>
	);
}

/** While no time zone was chosen and the server's isn't the reader's: an offer to use theirs. */
export function ZoneOffer({ held }: { readonly held: BoardHeld }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const { timeZone, chosen } = held.data.schedule;
	const write = held.can.write;
	const own = ownZone();
	if (chosen || own === timeZone || write === undefined) return null;
	return (
		<Stack gap="small">
			<Text>{t("zoneOffer", timeZone)}</Text>
			<div>
				<Button
					hierarchy="secondary"
					pending={action.pending}
					onClick={() => action.run((ctx) => write.setSchedule({ timeZone: own }, ctx))}
				>
					{t("useZone", own)}
				</Button>
			</div>
			<ErrorLine text={action.error} />
		</Stack>
	);
}

/** The time, by the minute: a page left open moves on to the next day and the review. */
export function useNow(): number {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 60_000);
		return () => clearInterval(timer);
	}, []);
	return now;
}

function BoardScreen({ board, schedule }: { readonly board: Board; readonly schedule: Schedule }) {
	const { t } = useMessages(messages);
	const now = useNow();
	const { day } = clock(now, schedule.timeZone);
	const week = periodOf("week", day);
	const { goals, books, projects } = board;
	if (goals.length + books.length + projects.length === 0) return <Text className={styles.quiet}>{t("nothing")}</Text>;
	const late = undecided(board, now, schedule).filter((goal) => goal.period < periodOf(goal.kind, day));
	return (
		<>
			{late.length > 0 && (
				<Part title={t("undecided")} note={t("undecidedHint")}>
					{late.map((goal) => (
						<GoalLine key={goal.id} goal={goal} />
					))}
				</Part>
			)}
			<Goals title={t("thisWeek")} goals={goalsOf(board, "week", week)} />
			<Goals title={t("nextWeek")} goals={goalsOf(board, "week", nextPeriod("week", week))} />
			<Goals title={t("thisMonth")} goals={goalsOf(board, "month", periodOf("month", day))} />
			{books.length > 0 && (
				<Part title={t("reading")}>
					{books.map((book) => (
						<BookLine key={book.id} book={book} day={day} />
					))}
				</Part>
			)}
			{projects.length > 0 && (
				<Part title={t("projects")}>
					{projects.map(({ id, name, next }) => (
						<Stack key={id} gap="xxSmall" className={styles.item}>
							<Text>{name}</Text>
							<Text className={styles.quiet}>{next}</Text>
						</Stack>
					))}
				</Part>
			)}
			<PastGoals past={pastPeriods(board, day)} />
		</>
	);
}

type PartProps = { readonly title: string; readonly note?: string; readonly children: ReactNode };

function Part({ title, note, children }: PartProps) {
	return (
		<Stack gap="small" align="stretch">
			<Heading level={2} size={4}>
				{title}
			</Heading>
			{note !== undefined && <Text className={styles.quiet}>{note}</Text>}
			{children}
		</Stack>
	);
}

/** A current week's or month's goals; nothing while it has none. */
function Goals({ title, goals }: { readonly title: string; readonly goals: readonly Goal[] }) {
	const { t } = useMessages(messages);
	if (goals.length === 0) return null;
	return (
		<Part title={title} note={t("doneOf", doneIn(goals), goals.length)}>
			{goals.map((goal) => (
				<GoalLine key={goal.id} goal={goal} />
			))}
		</Part>
	);
}

export const doneIn = (goals: readonly Goal[]): number => goals.filter(({ status }) => status === "done").length;

/** ✓ and ○ only help the eye: the words beside them say it too, for a done goal through its line's label. */
export function GoalLine({ goal: { text, status, progress, slips } }: { readonly goal: Goal }) {
	const { t } = useMessages(messages);
	const done = status === "done";
	const more = [
		done ? t("done") : undefined,
		status === "carried" ? t("carried") : undefined,
		progress === undefined ? undefined : t("counted", progress.done, progress.of),
		slips > 0 ? t("slipped", slips) : undefined,
	].filter((each) => each !== undefined);
	return (
		<Stack gap="xxSmall" align="stretch" className={styles.item}>
			<Text>
				<span aria-hidden="true">{done ? "✓ " : "○ "}</span>
				<span className={done ? styles.done : undefined}>{text}</span>
				{more.length > 0 && <span className={styles.quiet}> · {more.join(" · ")}</span>}
			</Text>
			{progress !== undefined && !done && <Bar label={text} value={progress.done} max={progress.of} />}
		</Stack>
	);
}

export function BookLine({ book, day }: { readonly book: Book; readonly day: string }) {
	const { t, locale } = useMessages(messages);
	const { title, page, pages, by } = book;
	const today = pagesToday(book, day);
	return (
		<Stack gap="xxSmall" align="stretch" className={styles.item}>
			<Text>{title}</Text>
			<Bar label={title} value={page} max={pages} />
			<Text className={styles.quiet}>
				{today === 0 ? t("bookDone") : t("pace", page, pages, today, shortDay(by, locale))}
			</Text>
		</Stack>
	);
}

const Bar = ({ label, value, max }: { readonly label: string; readonly value: number; readonly max: number }) => (
	<Meter.Root aria-label={label} value={value} max={max}>
		<Meter.Track className={styles.track}>
			<Meter.Indicator />
		</Meter.Track>
	</Meter.Root>
);

function PastGoals({ past }: { readonly past: readonly Past[] }) {
	const { t, locale } = useMessages(messages);
	const [shown, setShown] = useState(PAST_STEP);
	return (
		<Part title={t("past")} note={past.length === 0 ? t("noPast") : undefined}>
			{past.slice(0, shown).map(({ kind, period, goals }) => (
				<Stack key={period} gap="xxSmall" className={styles.item}>
					<Heading level={3} size={6}>
						{kind === "week" ? t("weekOf", shortDay(period, locale)) : monthName(period, locale)}
						{` · ${t("doneOf", doneIn(goals), goals.length)}`}
					</Heading>
					{goals.map(({ id, text, status, progress }) => (
						<Text key={id}>
							<span aria-hidden="true">{status === "done" ? "✓ " : "– "}</span>
							{text}
							<span className={styles.quiet}>
								{` · ${t(status)}`}
								{progress !== undefined && ` · ${t("counted", progress.done, progress.of)}`}
							</span>
						</Text>
					))}
				</Stack>
			))}
			{past.length > shown && (
				<div>
					<Button hierarchy="tertiary" onClick={() => setShown((now) => now + PAST_STEP)}>
						{t("older")}
					</Button>
				</div>
			)}
		</Part>
	);
}

export const shortDay = (day: string, locale: string | undefined): string =>
	new Date(`${day}T00:00:00Z`).toLocaleDateString(locale, { day: "numeric", month: "short", timeZone: "UTC" });
const monthName = (month: string, locale: string | undefined): string =>
	new Date(`${month}-01T00:00:00Z`).toLocaleDateString(locale, { month: "long", year: "numeric", timeZone: "UTC" });
