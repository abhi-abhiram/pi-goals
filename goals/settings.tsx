// The board's settings: its time zone, and when the daily brief and the weekly review come. An agent changes the same
// ones from a chat.
import { Button, Dropdown, Input, Stack, Switch, Text } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	type ThingSettingsProps,
	useAction,
	useMessages,
	useTargetNames,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { ZoneOffer } from "./board-view.tsx";
import type { BoardKind } from "./contract.ts";
import styles from "./goals.module.css";
import { messages } from "./messages.ts";

export const SETTINGS_READ = ["board", "schedule", "chat"] as const;

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0];

export function GoalsSettings({ held, readOnly }: ThingSettingsProps<typeof BoardKind, typeof SETTINGS_READ>) {
	const { t, locale } = useMessages(messages);
	const { timeZone, brief, review } = held.data.schedule;
	const { chat } = held.data;
	const names = useTargetNames({ workspaces: chat === null ? [] : [chat] }).workspaces;
	const named = chat === null ? undefined : names.get(chat);
	const chatName = named?.present ? named.name : undefined;
	const write = readOnly ? undefined : held.can.write;
	const action = useAction(held);
	type Change = Parameters<NonNullable<typeof write>["setSchedule"]>[0];
	/** Writes `change`; whether the server took it. */
	const save = async (change: Change): Promise<boolean> =>
		write !== undefined && (await action.overlap((ctx) => write.setSchedule(change, ctx))).kind === "done";
	const off = write === undefined;
	const days = WEEKDAYS.map((value) => ({ value, label: weekdayName(value, locale) }));
	return (
		<Stack gap="medium" align="stretch">
			{!off && <ZoneOffer held={held} />}
			<Stack gap="xSmall" align="stretch">
				<Text>{t("timeZone")}</Text>
				<Saved label={t("timeZone")} value={timeZone} off={off} save={(value) => save({ timeZone: value })} />
			</Stack>
			<Stack gap="xSmall" align="stretch">
				<Toggle label={t("brief")} on={brief.on} off={off} flip={(on) => save({ brief: { on } })} />
				{brief.on && (
					<Saved label={t("briefAt")} value={brief.at} off={off} save={(at) => save({ brief: { at } })} />
				)}
			</Stack>
			<Stack gap="xSmall" align="stretch">
				<Toggle label={t("review")} on={review.on} off={off} flip={(on) => save({ review: { on } })} />
				{review.on && (
					<>
						<Dropdown.Root
							items={days}
							value={review.day}
							disabled={off}
							onValueChange={(day) => day !== null && void save({ review: { day } })}
						>
							<Dropdown.Trigger aria-label={t("reviewDay")}>
								<Dropdown.Value />
								<Dropdown.Icon />
							</Dropdown.Trigger>
							<Dropdown.Portal>
								<Dropdown.Positioner>
									<Dropdown.Popup>
										<Dropdown.List>
											{days.map(({ value, label }) => (
												<Dropdown.Item key={value} value={value}>
													<Dropdown.ItemText>{label}</Dropdown.ItemText>
												</Dropdown.Item>
											))}
										</Dropdown.List>
									</Dropdown.Popup>
								</Dropdown.Positioner>
							</Dropdown.Portal>
						</Dropdown.Root>
						<Saved label={t("reviewAt")} value={review.at} off={off} save={(at) => save({ review: { at } })} />
					</>
				)}
			</Stack>
			<Text className={styles.quiet}>{t("timeHint")}</Text>
			<Stack gap="xSmall">
				<Text>{t("briefChat")}</Text>
				<Text className={styles.quiet}>
					{chat === null ? t("noChat") : chatName === undefined ? t("hiddenChat") : t("inChat", chatName)}
				</Text>
				{chat !== null && write !== undefined && (
					<Button
						hierarchy="secondary"
						pending={action.pending}
						onClick={() => action.run((ctx) => write.briefHere({ here: false }, ctx))}
					>
						{t("stopChat")}
					</Button>
				)}
			</Stack>
			<ErrorLine text={action.error} />
		</Stack>
	);
}

type SavedProps = {
	readonly label: string;
	readonly value: string;
	readonly off: boolean;
	readonly save: (value: string) => Promise<boolean>;
};

/** A field written when it loses the focus; what was typed stays until the server took it, so a refusal can be corrected. */
function Saved({ label, value, off, save }: SavedProps) {
	const [draft, setDraft] = useState<string>();
	const write = async () => {
		if (draft === undefined) return;
		if (draft.trim() === value) return setDraft(undefined);
		if (await save(draft.trim())) setDraft((now) => (now === draft ? undefined : now));
	};
	return (
		<Input
			aria-label={label}
			value={draft ?? value}
			disabled={off}
			onChange={(event) => setDraft(event.currentTarget.value)}
			onBlur={write}
		/>
	);
}

type ToggleProps = {
	readonly label: string;
	readonly on: boolean;
	readonly off: boolean;
	readonly flip: (on: boolean) => void;
};

const Toggle = ({ label, on, off, flip }: ToggleProps) => (
	<Stack direction="row" gap="auto" align="center">
		<Text>{label}</Text>
		<Switch.Root aria-label={label} checked={on} disabled={off} onCheckedChange={flip}>
			<Switch.Thumb />
		</Switch.Root>
	</Stack>
);

/** 2026-02-01 was a Sunday. */
const weekdayName = (day: number, locale: string | undefined): string =>
	new Date(Date.UTC(2026, 1, 1 + day)).toLocaleDateString(locale, { weekday: "long", timeZone: "UTC" });
