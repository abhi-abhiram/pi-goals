// This device's notification switch, for the push thing's settings and for other plugins' pages (each bundles a copy;
// both act on the one push thing).
import { Button, Stack, Text } from "@earendil-works/elanor-react";
import { idOf, PI_WORKSPACE } from "@earendil-works/pi-roam/v1";
import { ErrorLine, useAction, useMessages, useThing, useThings } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import { PushKind, TEST_TAG } from "./contract.ts";
import { askPermission, pushSupport, shownAfter, subscribeDevice, thisDevice, unsubscribeDevice } from "./device.ts";
import { messages } from "./messages.ts";

const READ = ["devices"] as const;
/** The first push after a browser starts can take several seconds. */
const SHOWN_MS = 20_000;

/**
 * Turns notifications on or off for this device and sends a test. `when` limits it to a device they are off for (an
 * offer to turn them on) or on for.
 */
export function DeviceNotifications({ when = "always" }: { readonly when?: "always" | "off" | "on" }) {
	const { t } = useMessages(messages);
	const listed = useThings(PI_WORKSPACE, { kind: PushKind });
	const row = listed.kind === "ready" ? listed.rows[0] : undefined;
	const hold = useThing(PushKind, PI_WORKSPACE, row === undefined ? undefined : idOf(PushKind, row), READ);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(held);
	// This browser's own subscription: unknown until asked; the server must know it too for it to count as on.
	const [own, setOwn] = useState<string | null>();
	const [note, setNote] = useState<string>();
	const support = pushSupport();
	const known = held?.data.devices;
	// Asked again when the server's devices change: another part of this page may have turned this one on or off.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `known` is what asks again.
	useEffect(() => {
		if (support !== "supported") return;
		let shown = true;
		void thisDevice()
			.catch(() => null)
			.then((id) => {
				if (shown) setOwn(id);
			});
		return () => {
			shown = false;
		};
	}, [support, known]);

	const edit = held?.can.edit;
	if (held === undefined || edit === undefined) return null;
	if (support !== "supported")
		return when === "on" || (when === "off" && support === "unsupported") ? null : <Text>{t(support)}</Text>;
	if (own === undefined) return null;
	const on = own !== null && held.data.devices.some((device) => device.id === own);
	if (when !== "always" && on !== (when === "on")) return null;

	const turnOn = async () => {
		setNote(undefined);
		await action.run(async (ctx) => {
			try {
				if (!(await askPermission())) return;
				const subscription = await subscribeDevice(await edit.publicKey({}, ctx));
				await edit.subscribe(subscription, ctx);
				setOwn(await thisDevice());
			} catch (error) {
				setNote(t("failed", error instanceof Error ? error.message : String(error)));
			}
		});
	};
	const turnOff = async (id: string) => {
		setNote(undefined);
		await action.run(async (ctx) => {
			await edit.unsubscribe({ id }, ctx);
			await unsubscribeDevice();
			setOwn(null);
		});
	};
	const test = async (id: string) => {
		setNote(undefined);
		let sent: boolean | undefined;
		const shown = await shownAfter(TEST_TAG, SHOWN_MS, async () => {
			const result = await action.run((ctx) => edit.test({ id }, ctx));
			if (result.kind === "done") sent = result.value;
			if (sent) setNote(t("testSent"));
			return sent === true;
		});
		if (sent !== undefined) setNote(t(shown ? "testShown" : sent ? "testNotShown" : "testNotSent"));
	};
	return (
		<Stack gap="small">
			<Text>{t(on ? "on" : "off")}</Text>
			<Stack direction="row" gap="small" wrap="wrap">
				{on && own !== null ? (
					<>
						<Button hierarchy="secondary" pending={action.pending} onClick={() => test(own)}>
							{t("test")}
						</Button>
						<Button hierarchy="tertiary" pending={action.pending} onClick={() => turnOff(own)}>
							{t("turnOff")}
						</Button>
					</>
				) : (
					<Button hierarchy="primary" pending={action.pending} onClick={turnOn}>
						{t("turnOn")}
					</Button>
				)}
			</Stack>
			{note !== undefined && <Text role="status">{note}</Text>}
			<ErrorLine text={action.error} />
		</Stack>
	);
}
