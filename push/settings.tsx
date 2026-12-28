// The push thing's settings: this device's switch, and every device that is on, each removable (a lost phone).
import { Button, Stack, Text } from "@earendil-works/elanor-react";
import { ErrorLine, type ThingSettingsProps, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { PushKind } from "./contract.ts";
import { DeviceNotifications } from "./contract.web.tsx";
import { messages } from "./messages.ts";

export const SETTINGS_READ = ["devices"] as const;

export function PushSettings({ held, readOnly }: ThingSettingsProps<typeof PushKind, typeof SETTINGS_READ>) {
	const { devices } = held.data;
	const edit = readOnly ? undefined : held.can.edit;
	const action = useAction(held);
	const { t } = useMessages(messages);
	return (
		<Stack gap="medium">
			{edit !== undefined && <DeviceNotifications />}
			<Text>{t("devices", devices.length)}</Text>
			{devices.map((device) => (
				<Stack key={device.id} direction="row" gap="auto" align="center">
					<Text>{device.label}</Text>
					{edit !== undefined && (
						<Button
							hierarchy="tertiary"
							semantic="negative"
							onClick={() => action.run((ctx) => edit.unsubscribe({ id: device.id }, ctx))}
						>
							{t("remove", device.label)}
						</Button>
					)}
				</Stack>
			))}
			<ErrorLine text={action.error} />
		</Stack>
	);
}
