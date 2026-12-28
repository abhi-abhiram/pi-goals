// The active projects, each with its next action.
import { Button, Card, Heading, IconButton, Stack, Text } from "@earendil-works/elanor-react";
import { type Action, EditIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { LIMITS, type Project } from "./contract.ts";
import { AddForm, Form, Hint, taken } from "./controls.tsx";
import styles from "./goals.module.css";
import { messages } from "./messages.ts";
import type { Write } from "./write.ts";

type Props = { readonly write: Write | undefined; readonly action: Action };

export function Projects({ projects, write, action }: Props & { readonly projects: readonly Project[] }) {
	const { t } = useMessages(messages);
	return (
		<Card>
			<Stack gap="medium">
				<Heading level={2} size={4}>
					{t("projects")}
				</Heading>
				{projects.map((project) => (
					<ProjectRow key={project.id} project={project} write={write} action={action} />
				))}
				{write !== undefined && projects.length < LIMITS.projects && (
					<AddForm
						label={t("addProject")}
						fields={[
							{ name: "name", label: t("projectName") },
							{ name: "next", label: t("projectNext") },
						]}
						pending={action.pending}
						onSave={({ name = "", next = "" }) =>
							taken(action, (ctx) => write.addProject({ name: name.trim(), next: next.trim() }, ctx))
						}
					/>
				)}
			</Stack>
		</Card>
	);
}

function ProjectRow({ project, write, action }: Props & { readonly project: Project }) {
	const { t } = useMessages(messages);
	const [editing, setEditing] = useState(false);
	const { id, name, next } = project;
	return (
		<Stack gap="xSmall">
			<Stack direction="row" gap="small" align="center" wrap="nowrap">
				<Text className={styles.grow}>{name}</Text>
				{write !== undefined && !editing && (
					<IconButton aria-label={t("edit", name)} onClick={() => setEditing(true)}>
						<EditIcon />
					</IconButton>
				)}
			</Stack>
			{editing && write !== undefined ? (
				<Form
					fields={[{ name: "next", label: t("projectNext"), start: next }]}
					submit={t("save")}
					pending={action.pending}
					onSave={(values) => taken(action, (ctx) => write.setNext({ id, next: (values.next ?? "").trim() }, ctx))}
					onClose={() => setEditing(false)}
				>
					<Button
						hierarchy="tertiary"
						semantic="negative"
						onClick={() => action.run((ctx) => write.removeProject({ id }, ctx))}
					>
						{t("remove")}
					</Button>
				</Form>
			) : (
				<Hint>{next}</Hint>
			)}
		</Stack>
	);
}
