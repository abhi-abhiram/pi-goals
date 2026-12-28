// The goals of a week or a month: tick one done, edit it, add one; and the review's rows, which decide on the unfinished.
import { Button, Card, Checkbox, Heading, IconButton, Stack, Text } from "@earendil-works/elanor-react";
import { type Action, EditIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { Goal } from "./contract.ts";
import { LIMITS } from "./contract.ts";
import { AddForm, Form, Hint, taken } from "./controls.tsx";
import styles from "./goals.module.css";
import { messages } from "./messages.ts";
import type { Write } from "./write.ts";

type Changes = { readonly write: Write | undefined; readonly action: Action };

type GoalsProps = Changes & {
	readonly title: string;
	readonly empty: string;
	readonly kind: Goal["kind"];
	readonly when: "current" | "next";
	readonly goals: readonly Goal[];
};

export function Goals({ title, empty, kind, when, goals, write, action }: GoalsProps) {
	const { t } = useMessages(messages);
	return (
		<Card>
			<Stack gap="small">
				<Heading level={2} size={4}>
					{title}
				</Heading>
				{goals.length === 0 && <Hint>{empty}</Hint>}
				{goals.map((goal) => (
					<GoalRow key={goal.id} goal={goal} write={write} action={action} />
				))}
				{write !== undefined && goals.length < LIMITS[kind] && (
					<AddForm
						label={t("addGoal")}
						fields={[{ name: "text", label: title }]}
						pending={action.pending}
						onSave={({ text = "" }) =>
							taken(action, (ctx) => write.addGoal({ kind, when, text: text.trim() }, ctx))
						}
					/>
				)}
			</Stack>
		</Card>
	);
}

function GoalRow({ goal, write, action }: Changes & { readonly goal: Goal }) {
	const { t } = useMessages(messages);
	const [editing, setEditing] = useState(false);
	const done = goal.status === "done";
	if (editing && write !== undefined)
		return <GoalForm goal={goal} write={write} action={action} onClose={() => setEditing(false)} />;
	return (
		<Stack direction="row" gap="small" align="center" wrap="nowrap">
			<Checkbox.Root
				aria-label={goal.text}
				checked={done}
				disabled={write === undefined}
				onCheckedChange={(checked) =>
					action.overlap(async (ctx) => write?.setGoal({ id: goal.id, status: checked ? "done" : "open" }, ctx))
				}
			>
				<Checkbox.Indicator />
			</Checkbox.Root>
			<Text className={`${styles.grow} ${done ? styles.done : ""}`}>{goal.text}</Text>
			{write !== undefined && (
				<IconButton aria-label={t("edit", goal.text)} onClick={() => setEditing(true)}>
					<EditIcon />
				</IconButton>
			)}
		</Stack>
	);
}

type GoalFormProps = {
	readonly goal: Goal;
	readonly write: Write;
	readonly action: Action;
	readonly onClose: () => void;
};

function GoalForm({ goal, write, action, onClose }: GoalFormProps) {
	const { t } = useMessages(messages);
	return (
		<Form
			fields={[{ name: "text", label: t("edit", ""), start: goal.text }]}
			submit={t("save")}
			pending={action.pending}
			onSave={({ text = "" }) => taken(action, (ctx) => write.editGoal({ id: goal.id, text: text.trim() }, ctx))}
			onClose={onClose}
		>
			<Button
				hierarchy="tertiary"
				semantic="negative"
				onClick={() => action.run((ctx) => write.setGoal({ id: goal.id, status: "dropped" }, ctx))}
			>
				{t("drop")}
			</Button>
		</Form>
	);
}

/** An unfinished goal to decide on. */
export function ReviewRow({ goal, write, action }: Changes & { readonly goal: Goal }) {
	const { t } = useMessages(messages);
	const [editing, setEditing] = useState(false);
	if (write === undefined) return <Text>{goal.text}</Text>;
	if (editing) return <GoalForm goal={goal} write={write} action={action} onClose={() => setEditing(false)} />;
	return (
		<Stack gap="xSmall">
			<Text className={styles.grow}>{goal.text}</Text>
			{goal.slips >= 2 && <Hint>{t("slipped", goal.slips)}</Hint>}
			<Stack direction="row" gap="small" wrap="wrap">
				<Button hierarchy="primary" onClick={() => action.run((ctx) => write.carryGoal({ id: goal.id }, ctx))}>
					{t("carry")}
				</Button>
				<Button
					hierarchy="secondary"
					onClick={() => action.run((ctx) => write.setGoal({ id: goal.id, status: "done" }, ctx))}
				>
					{t("done")}
				</Button>
				<Button hierarchy="tertiary" onClick={() => setEditing(true)}>
					{t("shrink")}
				</Button>
				<Button
					hierarchy="tertiary"
					semantic="negative"
					onClick={() => action.run((ctx) => write.setGoal({ id: goal.id, status: "dropped" }, ctx))}
				>
					{t("drop")}
				</Button>
			</Stack>
		</Stack>
	);
}
