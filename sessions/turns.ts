// When a session's work ended, told from the facts Pi Roam keeps of every session (its attention and its newest
// answer's time), never from a transcript. Pure: rows in, endings out.

export type SessionFacts = {
	readonly session: string;
	readonly name: string;
	/** `working` covers the subagents too, so a session ends once, when all of it is quiet. */
	readonly attention: "none" | "working" | "needs-you" | "failed";
	/** When it last got a message or gave an answer. */
	readonly touchedAt: number;
	/** The main conversation's run: `idle` once it ended by itself, `stopped` when a person stopped it. */
	readonly run: string;
	/** Its newest final answer's time; 0 for none. */
	readonly answeredAt: number;
};

export type Ending = { readonly session: string; readonly name: string; readonly kind: "done" | "failed" };

type Seen = { readonly answeredAt: number; readonly failedAt: number | undefined };

export class Turns {
	readonly #since: number;
	readonly #seen = new Map<string, Seen>();

	/** Follows from the rows as they are at `since`: what ended before is no news. */
	constructor(rows: readonly SessionFacts[], since: number) {
		this.#since = since;
		for (const row of rows) this.#see(row);
	}

	/** The endings `rows` show for the first time. */
	next(rows: readonly SessionFacts[]): Ending[] {
		const endings: Ending[] = [];
		for (const row of rows) {
			const seen = this.#seen.get(row.session);
			if (row.attention === "working") {
				// Its earlier answers are old news; one given while its subagents still work is told at the end.
				this.#seen.set(row.session, {
					answeredAt: seen?.answeredAt ?? Math.min(row.answeredAt, this.#since),
					failedAt: undefined,
				});
				continue;
			}
			const { session, name } = row;
			if (row.attention === "failed") {
				if (seen?.failedAt !== row.touchedAt) endings.push({ session, name, kind: "failed" });
			} else if (row.run === "idle" && row.answeredAt > (seen?.answeredAt ?? this.#since))
				endings.push({ session, name, kind: "done" });
			this.#see(row);
		}
		return endings;
	}

	#see({ session, answeredAt, attention, touchedAt }: SessionFacts): void {
		this.#seen.set(session, { answeredAt, failedAt: attention === "failed" ? touchedAt : undefined });
	}
}
