// The goals kind (`abhi.goals.board`), one board in Pi: goals, books, learning and projects, and one method per change. Read for a
// Viewer; Write for a Participant, which a session's agents are, so "add this to my goals" works in any session.
import {
	arr,
	bool,
	EpochMs,
	type IdOf,
	int,
	lit,
	method,
	obj,
	opt,
	participant,
	type SessionId,
	type Static,
	str,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { goalsPlugin } from "./plugin.ts";

/** How many of each may be active at once: few enough to act on. */
export const LIMITS = { week: 3, month: 2, books: 2, learning: 3, projects: 3 } as const;

export const BoardView = goalsPlugin.view("board");
export const GoalsApp = goalsPlugin.view("app");

const Text = str({ min: 1, max: 200 });
const Pages = int({ min: 1, max: 20_000 });
const Page = int({ min: 0, max: 20_000 });
export const Day = str({ pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" });
export const GoalKindName = union([lit("week"), lit("month")]);
/** `carried`: unfinished, and continued as a new goal in a later period. */
export const GoalStatus = union([lit("open"), lit("done"), lit("dropped"), lit("carried")]);

/** Where a book opens: a web page, or a note or file in Obsidian. No other scheme, as the page makes it a link. */
const BookLink = str({ pattern: "^(https?|obsidian)://[^\\s]+$", max: 2_000 });
/** The chat an item is worked on in, which its button opens. */
const Chat = str<SessionId>({ pattern: "^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$" });

/** How far a goal that is counted has come: 1 of 2 runs. */
export const Progress = obj({ done: int({ min: 0, max: 100_000 }), of: int({ min: 1, max: 100_000 }) });

/**
 * `period`: the week's Monday or the month (`calendar.ts`); `slips`: how often it was carried over; `from`: the goal it
 * continues.
 */
export const Goal = obj({
	id: str(),
	kind: GoalKindName,
	period: str(),
	text: Text,
	status: GoalStatus,
	slips: int(),
	progress: opt(Progress),
	from: opt(str()),
	chat: opt(Chat),
});
export type Goal = Static<typeof Goal>;

/** `by`: the day to finish it. */
export const Book = obj({ id: str(), title: Text, pages: Pages, page: Page, by: Day, link: opt(BookLink) });
export type Book = Static<typeof Book>;

/** Something being learned. `stopped`: where they paused (`""`: not started); `next`: what comes then. */
export const Learning = obj({
	id: str(),
	topic: Text,
	stopped: str({ max: 200 }),
	next: Text,
	touchedAt: EpochMs,
	chat: opt(Chat),
});
export type Learning = Static<typeof Learning>;

/** `next`: the next action. */
export const Project = obj({ id: str(), name: Text, next: Text, touchedAt: EpochMs, chat: opt(Chat) });
export type Project = Static<typeof Project>;

export const Board = obj({ goals: arr(Goal), books: arr(Book), learning: arr(Learning), projects: arr(Project) });
export type Board = Static<typeof Board>;

/** A time of day: `08:30`. */
const Time = str({ pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$" });
/** 0: Sunday. */
const Weekday = int({ min: 0, max: 6 });
export const Brief = obj({ on: bool(), at: Time });
export const Review = obj({ on: bool(), day: Weekday, at: Time });

/** When reminders go out. `timeZone` also decides when a day, a week and a month start; `chosen`: else the server's. */
export const Schedule = obj({ timeZone: str(), chosen: bool(), brief: Brief, review: Review });
export type Schedule = Static<typeof Schedule>;

const Id = obj({ id: str() });

export const boardMethods = {
	/** Adds a goal to this week or month, or the next one; answers its id. */
	addGoal: method(
		obj({
			kind: GoalKindName,
			when: union([lit("current"), lit("next")]),
			text: Text,
			of: opt(int({ min: 1, max: 100_000 })),
		}),
		str(),
	),
	editGoal: method(obj({ id: str(), text: Text })),
	/** On a carried goal it takes the later one back, and is refused once that one has moved on. */
	setGoal: method(obj({ id: str(), status: union([lit("open"), lit("done"), lit("dropped")]) })),
	/** Sets how far a counted goal has come: at its end it is done, short of it open. */
	setProgress: method(obj({ id: str(), progress: Progress })),
	/** Continues an unfinished goal in the next period (the current one, for a goal of the past); answers the new id. */
	carryGoal: method(Id, str()),
	addBook: method(obj({ title: Text, pages: Pages, by: Day, link: opt(BookLink) }), str()),
	editBook: method(obj({ id: str(), title: Text, pages: Pages, by: Day })),
	/** Sets where the book opens; without a `link` it opens nowhere. */
	linkBook: method(obj({ id: str(), link: opt(BookLink) })),
	logPage: method(obj({ id: str(), page: Page })),
	removeBook: method(Id),
	addLearning: method(obj({ topic: Text, next: Text, chat: opt(Chat) }), str()),
	/** Notes where they stopped and what comes next. */
	pauseLearning: method(obj({ id: str(), stopped: Text, next: Text })),
	removeLearning: method(Id),
	/** Sets the chat a goal, a project or something being learned opens; without a `chat` it opens none. */
	linkChat: method(obj({ id: str(), chat: opt(Chat) })),
	addProject: method(obj({ name: Text, next: Text }), str()),
	/** Sets the next action, which marks the project as worked on. */
	setNext: method(obj({ id: str(), next: Text })),
	removeProject: method(Id),
	/** Changes what it names of the schedule, and leaves the rest. */
	setSchedule: method(
		obj({
			timeZone: opt(str({ min: 1, max: 64 })),
			brief: opt(obj({ on: opt(bool()), at: opt(Time) })),
			review: opt(obj({ on: opt(bool()), day: opt(Weekday), at: opt(Time) })),
		}),
	),
};

export const BoardKind = goalsPlugin.thing("board", {
	version: 1,
	seed: { name: "Goals", input: {} },
	input: obj({}),
	state: { board: Board, schedule: Schedule },
	methods: boardMethods,
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["board", "schedule"], atLeast: viewer },
		write: {
			label: messages.message("tickWrite"),
			gives: [
				"read",
				"addGoal",
				"editGoal",
				"setGoal",
				"setProgress",
				"carryGoal",
				"addBook",
				"editBook",
				"linkBook",
				"logPage",
				"removeBook",
				"addLearning",
				"pauseLearning",
				"removeLearning",
				"linkChat",
				"addProject",
				"setNext",
				"removeProject",
				"setSchedule",
			],
			atLeast: participant,
		},
	},
});

export type BoardId = IdOf<typeof BoardKind>;
export const BoardId = str<BoardId>();
