// Tells the server whose device this is, on every page: for one turned on before that was kept, or by someone else who
// was signed in here then.
import { BACKGROUND_CONTEXT, reportError } from "@earendil-works/pi-roam/v1";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { useEffect } from "react";
import { pushSupport, thisDevice, thisSubscription } from "./device.ts";
import { MyDevices } from "./own.ts";

export function ClaimDevice() {
	const hold = useHeld(MyDevices, {}, ["ids"]);
	const ids = hold.kind === "ready" ? hold.held.data.ids : undefined;
	const claim = hold.kind === "ready" ? hold.held.plain.claim : undefined;
	useEffect(() => {
		if (ids === undefined || claim === undefined || pushSupport() !== "supported") return;
		void (async () => {
			const id = await thisDevice();
			if (id === null || ids.includes(id)) return;
			const subscription = await thisSubscription();
			if (subscription !== null) await claim(subscription, BACKGROUND_CONTEXT);
		})().catch((error: unknown) => reportError("push: this device was not claimed", error, BACKGROUND_CONTEXT));
	}, [ids, claim]);
	return null;
}
