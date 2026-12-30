// Which card is the newest in each chat, as this page has drawn them: earlier ones fold, so that asking for the goals
// again leaves one card open. An entry's id rises, and a chat opens at its end, where its newest card is.
import { useCallback, useEffect, useSyncExternalStore } from "react";

const newest = new Map<string, number>();
const changed = new Set<() => void>();

function subscribe(listener: () => void): () => void {
	changed.add(listener);
	return () => changed.delete(listener);
}

/** Whether no later card than `entry` was drawn in `chat`; a card without an id yet is the newest. */
export function useNewest(chat: string, entry: number | undefined): boolean {
	useEffect(() => {
		if (entry === undefined || entry <= (newest.get(chat) ?? 0)) return;
		newest.set(chat, entry);
		for (const listener of changed) listener();
	}, [chat, entry]);
	return useSyncExternalStore(
		subscribe,
		useCallback(() => entry === undefined || entry >= (newest.get(chat) ?? 0), [chat, entry]),
	);
}
