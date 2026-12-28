// The one board and the time, as the Goals app reads them.
import { idOf, PI_WORKSPACE } from "@earendil-works/pi-roam/v1";
import { useThing, useThings } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import { BoardKind } from "./contract.ts";

export const BOARD_READ = ["board"] as const;

/** The board's hold; `unavailable` also when the reader isn't let in on it. */
export function useBoard() {
	const listed = useThings(PI_WORKSPACE, { kind: BoardKind });
	const row = listed.kind === "ready" ? listed.rows[0] : undefined;
	const hold = useThing(BoardKind, PI_WORKSPACE, row === undefined ? undefined : idOf(BoardKind, row), BOARD_READ);
	return listed.kind === "ready" && row === undefined ? ({ kind: "unavailable" } as const) : hold;
}

/** The time, by the minute: a page left open moves on to the next day and the review. */
export function useNow(): number {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 60_000);
		return () => clearInterval(timer);
	}, []);
	return now;
}
