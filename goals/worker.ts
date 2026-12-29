// The board's tools for a session's agents: read it, and one tool per change. Each opens the board for its call.
import { agentTool, defineFacet, obj, str, Workspace } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, getThingWith, thingTools } from "@earendil-works/pi-roam/v1/worker/harness";
import { clock, periodOf } from "./calendar.ts";
import { Board, BoardId, BoardKind, boardMethods, Schedule } from "./contract.ts";

const BOARD_FROM = `\`board\`: the \`thing\` of the row whose \`kind\` is "abhi__goals__board" in ${agentTool(Workspace.name, "things")}({})`;

export default defineFacet((_host, self) => {
	thingTools(self, BoardKind, {
		description:
			"The person's goals, which they set by telling you in plain words: up to 3 a week and 2 a month, 2 books being read, 3 things being learned, 3 active projects. Break a big aim into a monthly goal and small weekly ones that can be finished this week, show them the breakdown, and save it once they agree; progress they report, save at once. When they learn something in this chat that is on the board and stop or pause, save where they stopped and what comes next (`pause_learning`), so its Resume button brings them back here. Add nothing they didn't ask for.",
		tools: () => [
			read(),
			change(
				"addGoal",
				"add-goal",
				'Adds a goal to this week or month (`when: "current"`) or the next; `of` for one that is counted ("run twice": 2). Answers its id.',
			),
			change("editGoal", "edit-goal", "Rewords a goal, for example to make it smaller."),
			change(
				"setGoal",
				"set-goal",
				"Marks a goal done, dropped, or open again. On a carried goal this also removes the later one, unless that has moved on.",
			),
			change(
				"setProgress",
				"set-progress",
				"Sets how far a counted goal has come, as { done, of }: at its end it is done.",
			),
			change(
				"carryGoal",
				"carry-goal",
				"Continues an open goal in the next week or month (the current one, for a goal of the past). Answers the new id.",
			),
			change(
				"addBook",
				"add-book",
				"Adds a book being read, with its page count and the day (YYYY-MM-DD) to finish `by`. `link` is what its Read button opens: for Obsidian `obsidian://open?vault=<vault>&file=<path>`, both URL-encoded; ask for the vault and path, don't guess them.",
			),
			change("editBook", "edit-book", "Changes a book's title, page count and finish day."),
			change(
				"linkBook",
				"link-book",
				"Sets what a book's Read button opens (`link`, as in add_book); leave `link` out to take the button away.",
			),
			change("logPage", "log-page", "Sets the page the person is on in a book."),
			change("removeBook", "remove-book", "Takes a finished or given-up book off the board."),
			change(
				"addLearning",
				"add-learning",
				"Adds something being learned, with what comes next. `chat`: the session id of the chat they learn it in (yours, if it is this one), which its Resume button opens.",
			),
			change(
				"pauseLearning",
				"pause-learning",
				"Saves where they stopped learning (`stopped`) and what comes `next`, in a few words each.",
			),
			change("removeLearning", "remove-learning", "Takes something learned or given up off the board."),
			change(
				"linkChat",
				"link-chat",
				"Sets the chat (a session id) that the button of a goal, a project or something being learned opens; leave `chat` out to take the button away.",
			),
			change("addProject", "add-project", "Adds an active project with its next action."),
			change("setNext", "set-next", "Sets a project's next action, which marks it as worked on."),
			change("removeProject", "remove-project", "Takes a finished or paused project off the board."),
			change(
				"setSchedule",
				"set-schedule",
				"Changes when reminders come, only what it names: the time zone (Europe/Paris), the daily `brief` and the weekly `review` (`on`, `at` as 08:30, and the review's `day`, 0 for Sunday).",
			),
		],
	});
});

function read() {
	return defineTool({
		name: "read",
		description:
			`Reads the goals board (${BOARD_FROM}): \`goals\` (also past ones), \`books\`, \`learning\`, \`projects\`, the reminders' \`schedule\` and, in its time zone, ` +
			"`today`, this `week` (its Monday) and `month`, which a goal's `period` names.",
		parameters: obj({ board: BoardId }),
		structuredOutputSchema: obj({ board: Board, schedule: Schedule, today: str(), week: str(), month: str() }),
		replay: "safe",
		execute: async ({ board }, _api, context) => {
			return answered(
				await chord(async (ctx) => {
					const held = await getThingWith(BoardKind, board, "read", ctx);
					const schedule = held.schedule.value;
					const { day } = clock(Date.now(), schedule.timeZone);
					return {
						board: held.board.value,
						schedule,
						today: day,
						week: periodOf("week", day),
						month: periodOf("month", day),
					};
				}, context),
			);
		},
	});
}

type Changes = typeof boardMethods;

/** The tool `name` (kebab case, or Pi Roam leaves it out) for the board's method `member`: its arguments beside the board's id, its answer as `result`. */
function change<M extends keyof Changes>(member: M, name: string, description: string) {
	const { args, result } = boardMethods[member];
	return defineTool({
		name,
		description: `${description} (${BOARD_FROM}.)`,
		parameters: obj({ board: BoardId, change: args }),
		structuredOutputSchema: obj({ result }),
		execute: async ({ board, change }, _api, context) =>
			answered({
				result: await chord(async (ctx) => {
					const write = await getThingWith(BoardKind, board, "write", ctx);
					return write[member](change as never, ctx);
				}, context),
			}),
	});
}
