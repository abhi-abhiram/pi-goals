// The Notifications section of a person's settings: this device's switch, on a computer the leave to tell that
// they are away, and the switch for sessions.
import { Button, Stack, Text } from "@earendil-works/elanor-react";
import { ErrorLine, RowList, SwitchRow, useAction, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { DeviceNotifications } from "../push/contract.web.tsx";
import { askIdle, useIdlePermission, useThisComputer } from "./at-desk.ts";
import { messages } from "./messages.ts";
import { MyNotices } from "./own.ts";

export function NoticesSection() {
	const { t } = useMessages(messages);
	const hold = useHeld(MyNotices, {}, ["on"]);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(held);
	return (
		<Stack gap="medium" align="stretch">
			<DeviceNotifications />
			<AwayFromComputer />
			{held !== undefined && (
				<RowList>
					<SwitchRow
						label={t("switch")}
						description={t("switchHint")}
						checked={held.data.on}
						onChange={(on) => void action.overlap((ctx) => held.plain.setOn({ on }, ctx))}
					/>
				</RowList>
			)}
			<ErrorLine text={hold.kind === "failed" ? hold.error : action.error} />
		</Stack>
	);
}

/** On a computer with notifications on: where they go, and the browser's leave to tell when nobody is at it. */
function AwayFromComputer() {
	const { t } = useMessages(messages);
	const device = useThisComputer();
	const permission = useIdlePermission();
	if (device === undefined) return null;
	return (
		<Stack gap="small">
			<Text>{t(permission === "granted" ? "computerFirst" : "computerOnly")}</Text>
			{permission === "prompt" && (
				<Button hierarchy="secondary" onClick={() => void askIdle()}>
					{t("whenAway")}
				</Button>
			)}
		</Stack>
	);
}
