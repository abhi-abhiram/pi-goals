// What the plugin's server, page and worker share: a person's choices, that a page is in front, and a session's asks.
import { arr, bool, method, obj, PersonId, Server, Session, SessionId, str } from "@earendil-works/pi-roam/v1";
import { noticesPlugin } from "./plugin.ts";

/** The signed-in person's choices: notifications on or off, and the sessions they muted. */
export const MyNotices = noticesPlugin.remote("mine", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ person: PersonId }),
	state: { on: bool(), muted: arr(SessionId) },
	methods: { setOn: method(obj({ on: bool() })), setMuted: method(obj({ session: SessionId, muted: bool() })) },
});

/**
 * Held by a page while its window is in front (visible, with the focus); holding it says so. Which sessions that page
 * shows is `SessionPresence`'s to say. Never lingering: a page put away counts at once.
 */
export const InFront = noticesPlugin.remote(
	"in-front",
	{ version: 1, params: {}, hostAddress: () => Server(), admission: obj({}), state: {} },
	{ linger: false },
);

/**
 * Held by a page open on a computer, in front or not, while its person is at that computer as far as the browser tells;
 * `device` is that browser's push device. What is for them goes there, not to their phone.
 */
export const AtDesk = noticesPlugin.remote(
	"at-desk",
	{ version: 1, params: { device: str() }, hostAddress: () => Server(), admission: obj({}), state: {} },
	{ linger: false },
);

/** Session `session`'s worker tells the server that an agent there asked a person something. */
export const SessionAsks = noticesPlugin.remote("asks", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: { asked: method(obj({ request: str(), type: str() })) },
});

/** On session `session`'s worker, for the server alone: who started the main conversation's run that failed. */
export const FailedRun = noticesPlugin.remote("failed-run", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	methods: { byPlugin: method(obj({}), obj({ byPlugin: bool() })) },
});
