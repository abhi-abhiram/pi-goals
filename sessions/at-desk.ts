// Whether this page's person is at this computer: which push device this browser is, and the browser's idle detection
// (Chrome's, once allowed). A page in a tab behind sees no key or mouse itself. Page code only.
import { BACKGROUND_CONTEXT, reportError } from "@earendil-works/pi-roam/v1";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import { isComputer, pushSupport, thisDevice } from "../push/device.ts";
import { MyDevices } from "../push/own.ts";

/** Without a key or the mouse for this long, the person is away; at once when the screen locks. */
const AWAY_MS = 5 * 60_000;

/** The browser's `IdleDetector`, which TypeScript's DOM types don't have. */
type Detector = EventTarget & {
	readonly userState: "active" | "idle" | null;
	readonly screenState: "locked" | "unlocked" | null;
	start(options: { threshold: number; signal: AbortSignal }): Promise<void>;
};
type DetectorClass = { new (): Detector; requestPermission(): Promise<PermissionState> };
const detectorClass = () => (globalThis as { IdleDetector?: DetectorClass }).IdleDetector;

const failed = (error: unknown) =>
	reportError("session notifications: idle detection failed", error, BACKGROUND_CONTEXT);

/** This browser's push device while it is on, is the signed-in person's, and is a computer's. */
export function useThisComputer(): string | undefined {
	const hold = useHeld(MyDevices, {}, ["ids"]);
	const ids = hold.kind === "ready" ? hold.held.data.ids : undefined;
	const [device, setDevice] = useState<string>();
	useEffect(() => {
		if (ids === undefined) return;
		let current = true;
		const usable = pushSupport() === "supported" && isComputer(navigator.userAgent, navigator.maxTouchPoints);
		void (usable ? thisDevice().catch(() => null) : Promise.resolve(null)).then((id) => {
			if (current) setDevice(id !== null && ids.includes(id) ? id : undefined);
		});
		return () => {
			current = false;
		};
	}, [ids]);
	return device;
}

/** Whether the page may use idle detection; `undefined` while not known, or in a browser without it. */
export function useIdlePermission(): PermissionState | undefined {
	const [state, setState] = useState<PermissionState>();
	useEffect(() => {
		if (detectorClass() === undefined) return;
		const stop = new AbortController();
		navigator.permissions
			.query({ name: "idle-detection" as PermissionName })
			.then((status) => {
				if (stop.signal.aborted) return;
				const read = () => setState(status.state);
				status.addEventListener("change", read, { signal: stop.signal });
				read();
			})
			.catch(failed);
		return () => stop.abort();
	}, []);
	return state;
}

/** Asks for idle detection: call it from a press. */
export const askIdle = () => detectorClass()?.requestPermission().catch(failed);

/** Whether the person is at this computer; yes where the browser can't tell. */
export function useAtComputer(): boolean {
	const permission = useIdlePermission();
	const [here, setHere] = useState(true);
	useEffect(() => {
		const Detector = detectorClass();
		if (permission !== "granted" || Detector === undefined) return;
		const stop = new AbortController();
		const detector = new Detector();
		const read = () => setHere(detector.userState !== "idle" && detector.screenState !== "locked");
		detector.addEventListener("change", read, { signal: stop.signal });
		detector.start({ threshold: AWAY_MS, signal: stop.signal }).then(read, (error: unknown) => {
			if (!stop.signal.aborted) failed(error);
		});
		return () => {
			stop.abort();
			setHere(true);
		};
	}, [permission]);
	return here;
}
