// Each person's choices, kept: only what differs from the defaults (on, nothing muted). Server only; it checks no caller.
import {
	arr,
	bool,
	type FacetHost,
	map,
	method,
	obj,
	PersonId,
	type PiRoamPrincipal,
	SessionId,
} from "@earendil-works/pi-roam/v1";
import { noticesPlugin } from "./plugin.ts";

const Choices = map(obj({ off: bool(), muted: arr(SessionId) }));

const Stored = noticesPlugin.document("choices", {
	version: 1,
	schema: obj({ of: Choices }),
	persist: true,
	checkpointWhen: () => true,
	initial: () => ({ of: {} }),
});

export const NoticesStore = noticesPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		/** By person; none for a person who changed nothing. */
		choices: Choices,
		setOn: method(obj({ person: PersonId, on: bool() })),
		setMuted: method(obj({ person: PersonId, session: SessionId, muted: bool() })),
		/** Drops a removed session from everyone's muted ones. */
		forget: method(obj({ session: SessionId })),
	},
});

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(NoticesStore, (_params, self) => {
		const stored = self.document(Stored);
		return {
			choices: self.derive([stored], ([{ of }]) => of),
			setOn: async ({ person, on }, ctx) => {
				await stored.change((draft) => {
					draft.of[person] = { off: !on, muted: draft.of[person]?.muted ?? [] };
				}, ctx);
				return null;
			},
			setMuted: async ({ person, session, muted }, ctx) => {
				await stored.change((draft) => {
					const now = draft.of[person] ?? { off: false, muted: [] };
					const others = now.muted.filter((id) => id !== session);
					draft.of[person] = { off: now.off, muted: muted ? [...others, session] : others };
				}, ctx);
				return null;
			},
			forget: async ({ session }, ctx) => {
				if (!Object.values(stored.value.of).some(({ muted }) => muted.includes(session))) return null;
				await stored.change((draft) => {
					for (const choice of Object.values(draft.of)) choice.muted = choice.muted.filter((id) => id !== session);
				}, ctx);
				return null;
			},
		};
	});
}
