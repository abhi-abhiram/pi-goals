// The goals in a chat (the brief, the review, or all of them for `/goals`): a card that follows the board while it is
// today's and the chat's newest, then one line.
import { Card, Link, Marker, Stack, Text } from "@earendil-works/elanor-react";
import { PI_WORKSPACE } from "@earendil-works/pi-roam/v1";
import { homePath, useLinkHref, useMessages, useThing } from "@earendil-works/pi-roam/v1/web";
import type { EntryRendererProps } from "@earendil-works/pi-roam/v1/web/transcript";
import type { ReactNode } from "react";
import { BOARD_READ, BookLine, doneIn, GoalLine, shortDay, useNow } from "./board-view.tsx";
import { periodOf } from "./calendar.ts";
import { type Board, BoardKind, GoalsApp } from "./contract.ts";
import styles from "./goals.module.css";
import { messages } from "./messages.ts";
import { useNewest } from "./newest-card.ts";
import { usePiBoard } from "./open-goals.tsx";
import { type CardData, cardOver, goalsOf, undecided } from "./reminders.ts";

const TITLES = { brief: "briefCard", review: "review", goals: "title" } as const;

export function GoalsCard({ entry: { data: card }, committed, session, conversation }: EntryRendererProps<CardData>) {
	const { t, locale } = useMessages(messages);
	const target = usePiBoard();
	const hold = useThing(BoardKind, target?.workspace ?? PI_WORKSPACE, target?.thing, BOARD_READ);
	const now = useNow();
	const day = shortDay(card.day, locale);
	const newest = useNewest(`${session}/${conversation}`, committed?.id);
	// Also for a reader of the chat who may not see the goals.
	if (hold.kind !== "ready" || !newest || cardOver(card, now, hold.held.data.schedule))
		return (
			<Marker.Root>
				<Marker.Label>{`${t(TITLES[card.kind])} · ${day}`}</Marker.Label>
			</Marker.Root>
		);
	const { board, schedule } = hold.held.data;
	if (card.kind === "review") return <ReviewCard card={card} board={board} day={day} />;
	const late = undecided(board, now, schedule).length;
	return card.kind === "brief" ? (
		<BriefCard card={card} board={board} day={day} late={late} />
	) : (
		<AllCard card={card} board={board} day={day} late={late} />
	);
}

type ShownProps = { readonly card: CardData; readonly board: Board; readonly day: string };

function BriefCard({ card, board, day, late }: ShownProps & { readonly late: number }) {
	const { t } = useMessages(messages);
	const goals = goalsOf(board, "week", periodOf("week", card.day));
	const project = board.projects.find(({ id }) => id === card.project);
	return (
		<Frame title={t("briefCard")} day={day}>
			{late > 0 && <Text>{t("lateGoals", late)}</Text>}
			{goals.length === 0 && <Text>{t("noWeek")}</Text>}
			{goals.map((goal) => (
				<GoalLine key={goal.id} goal={goal} />
			))}
			{card.books.map(({ id, pages, to }) => {
				const book = board.books.find((each) => each.id === id);
				return book && <Line key={id} text={t("readPages", pages, book.title)} done={book.page >= to} />;
			})}
			{project && <Line text={t("projectNext", project.name, project.next)} done={false} />}
		</Frame>
	);
}

function ReviewCard({ card, board, day }: ShownProps) {
	const { t } = useMessages(messages);
	const week = periodOf("week", card.day);
	// Those carried over since stay, so the card goes on saying how the week ended.
	const goals = board.goals.filter(
		({ kind, period, status }) => kind === "week" && period === week && status !== "dropped",
	);
	return (
		<Frame title={t("reviewDone", doneIn(goals), goals.length)} day={day}>
			{goals.map((goal) => (
				<GoalLine key={goal.id} goal={goal} />
			))}
			<Text className={styles.quiet}>{t("reviewHint")}</Text>
		</Frame>
	);
}

function AllCard({ card, board, day, late }: ShownProps & { readonly late: number }) {
	const { t } = useMessages(messages);
	const { goals, books, projects } = board;
	return (
		<Frame title={t("title")} day={day}>
			{goals.length + books.length + projects.length === 0 && <Text>{t("noWeek")}</Text>}
			{late > 0 && <Text>{t("lateGoals", late)}</Text>}
			{(["week", "month"] as const).map((kind) => {
				const own = goalsOf(board, kind, periodOf(kind, card.day));
				const title = `${t(kind === "week" ? "thisWeek" : "thisMonth")} · ${t("doneOf", doneIn(own), own.length)}`;
				return (
					own.length > 0 && (
						<Group key={kind} title={title}>
							{own.map((goal) => (
								<GoalLine key={goal.id} goal={goal} />
							))}
						</Group>
					)
				);
			})}
			{books.length > 0 && (
				<Group title={t("reading")}>
					{books.map((book) => (
						<BookLine key={book.id} book={book} day={card.day} />
					))}
				</Group>
			)}
			{projects.length > 0 && (
				<Group title={t("projects")}>
					{projects.map(({ id, name, next }) => (
						<Text key={id} className={styles.item}>
							{t("projectNext", name, next)}
						</Text>
					))}
				</Group>
			)}
		</Frame>
	);
}

function Group({ title, children }: { readonly title: string; readonly children: ReactNode }) {
	return (
		<Stack gap="xxSmall" align="stretch" className={styles.group}>
			<Text className={styles.quiet}>{title}</Text>
			{children}
		</Stack>
	);
}

type FrameProps = { readonly title: string; readonly day: string; readonly children: ReactNode };

function Frame({ title, day, children }: FrameProps) {
	const { t } = useMessages(messages);
	const href = useLinkHref();
	return (
		<Card className={styles.card}>
			<div className={styles.cardHead}>
				<strong>{title}</strong>
				<Text className={styles.quiet}>{day}</Text>
			</div>
			{children}
			<div>
				<Link href={href(homePath([], GoalsApp))}>{t("allGoals")}</Link>
			</div>
		</Card>
	);
}

function Line({ text, done }: { readonly text: string; readonly done: boolean }) {
	const { t } = useMessages(messages);
	return (
		<Stack className={styles.item}>
			<Text>
				<span aria-hidden="true">{done ? "✓ " : "○ "}</span>
				<span className={done ? styles.done : undefined}>{text}</span>
				{done && <span className={styles.quiet}> · {t("done")}</span>}
			</Text>
		</Stack>
	);
}
