// The goals plugin's texts people read.
import { goalsPlugin } from "./plugin.ts";

const plural = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? "" : "s"}`;

export const messages = goalsPlugin.messages({
	en: {
		title: "Goals",
		tickRead: "Read",
		tickWrite: "Change goals",
		full: (limit: number) => `That's the limit of ${limit}. Finish, drop or remove one first.`,
		gone: "That isn't on the board any more",
		badDay: "That isn't a date",
		pastEnd: (pages: number) => `The book has ${pages} pages`,
		notOpen: "Only an unfinished goal can be carried over or progressed",
		movedOn: "This goal was carried over, and the later one has moved on. Change that one instead",
		unavailable: "You don't have access to the goals on this Pi",
		thisWeek: "This week",
		nextWeek: "Next week",
		thisMonth: "This month",
		reading: "Reading",
		projects: "Projects",
		past: "Past goals",
		undecided: "Left unfinished",
		undecidedHint: "Tell Pi in a chat whether to carry over, shrink or drop these.",
		nothing: "No goals yet. Tell Pi in any chat what you want to get done, and it shows up here.",
		noPast: "Finished weeks and months show up here.",
		doneOf: (done: number, of: number) => `${done} of ${of} done`,
		counted: (done: number, of: number) => `${done} of ${of}`,
		slipped: (n: number) => `carried over ${plural(n, "time")}`,
		done: "done",
		dropped: "dropped",
		carried: "carried over",
		open: "not finished",
		weekOf: (day: string) => `Week of ${day}`,
		pace: (page: number, pages: number, today: number, by: string) =>
			`Page ${page} of ${pages}. ${plural(today, "page")} a day to finish by ${by}.`,
		bookDone: "Finished",
		older: "Show older",
	},
});
