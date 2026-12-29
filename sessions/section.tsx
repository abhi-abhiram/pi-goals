// The Notifications section of a person's settings: this device's switch, and the one for sessions.
import { Stack } from "@earendil-works/elanor-react";
import { ErrorLine, RowList, SwitchRow, useAction, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { DeviceNotifications } from "../push/contract.web.tsx";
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
