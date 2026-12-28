// The Goals app: the whole board on one screen, the review on top while there is something to decide.
import { Card, Container, Heading, Stack, Text } from "@earendil-works/elanor-react";
import { idOf, PI_WORKSPACE } from "@earendil-works/pi-roam/v1";
import { ErrorLine, type Held, useAction, useMessages, useThing, useThings } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import { DeviceNotifications } from "../push/contract.web.tsx";
import { clock, nextPeriod, periodOf } from "./calendar.ts";
import { BoardKind } from "./contract.ts";
import { Hint } from "./controls.tsx";
import { Goals, ReviewRow } from "./goal-rows.tsx";
import styles from "./goals.module.css";
import { messages } from "./messages.ts";
import { Projects } from "./projects.tsx";
import { Reading } from "./reading.tsx";
import { goalsOf, reviewing, undecided } from "./reminders.ts";

const READ = ["board"] as const;

export function GoalsAppView() {
	const { t } = useMessages(messages);
	const listed = useThings(PI_WORKSPACE, { kind: BoardKind });
	const row = listed.kind === "ready" ? listed.rows[0] : undefined;
	const hold = useThing(BoardKind, PI_WORKSPACE, row === undefined ? undefined : idOf(BoardKind, row), READ);
	const unavailable = hold.kind === "unavailable" || (listed.kind === "ready" && row === undefined);
	return (
		<Container>
			<Stack gap="medium" className={styles.app}>
				<Heading level={1} size={2}>
					{t("title")}
				</Heading>
				{hold.kind === "ready" ? <BoardScreen held={hold.held} /> : null}
				{hold.kind === "failed" && <ErrorLine text={hold.error} />}
				{unavailable && <Text>{t("unavailable")}</Text>}
			</Stack>
		</Container>
	);
}

/** The time, by the minute: an app left open moves on to the next day and the review. */
function useNow(): number {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 60_000);
		return () => clearInterval(timer);
	}, []);
	return now;
}

function BoardScreen({ held }: { readonly held: Held<typeof BoardKind.contract, typeof READ> }) {
	const { t } = useMessages(messages);
	const { board } = held.data;
	const { write } = held.can;
	const action = useAction(held);
	const now = useNow();
	const { day } = clock(now);
	const week = periodOf("week", day);
	const open = undecided(board, now);
	const planned = goalsOf(board, "week", nextPeriod("week", week));
	const changes = { write, action };
	return (
		<>
			<DeviceNotifications quiet />
			<ErrorLine text={action.error} />
			{open.length > 0 && (
				<Card>
					<Stack gap="medium">
						<Heading level={2} size={4}>
							{t("review")}
						</Heading>
						<Hint>{t("reviewHint")}</Hint>
						{open.map((goal) => (
							<ReviewRow key={goal.id} goal={goal} {...changes} />
						))}
					</Stack>
				</Card>
			)}
			{(reviewing(now) || planned.length > 0) && (
				<Goals title={t("nextWeek")} empty={t("noWeek")} kind="week" when="next" goals={planned} {...changes} />
			)}
			<Goals
				title={t("thisWeek")}
				empty={t("noWeek")}
				kind="week"
				when="current"
				goals={goalsOf(board, "week", week)}
				{...changes}
			/>
			<Goals
				title={t("thisMonth")}
				empty={t("noMonth")}
				kind="month"
				when="current"
				goals={goalsOf(board, "month", periodOf("month", day))}
				{...changes}
			/>
			<Reading books={board.books} day={day} {...changes} />
			<Projects projects={board.projects} {...changes} />
		</>
	);
}
