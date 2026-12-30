# Goals

Tell an agent your goals in any chat, in plain words: "this month I want to finish my online course, and run twice a week".
It breaks them down into the month's goals (up to 2), the week's (up to 3), the books you are reading (up to 2) and your
active projects (up to 3), and saves them. Report progress the same way: "ran today", "I'm on page 120".

The Goals page shows where you stand: current goals with their progress, reading, projects, and how
past weeks and months ended. There is nothing to edit in it. Open it from
the app switcher or a card's All goals; it isn't in the sidebar, except among Pi's own things while that shows all of them.

**`/goals`**, sent in any chat, shows them there at once: this week's and this month's, reading and projects. It costs no
model use, as the chat's agent gets nothing of it, and works while the agent is answering. The newest card in a chat is open and follows
your goals; earlier ones, and any from another day, are one line. With more words after it ("/goals for next week?") it goes to the agent as
a message.

Reminders go to the devices turned on in Phone notifications:

- **Daily brief** (8:00 at first): the open goals of the week, today's pages and one project's next action.
- **Weekly review** (Sunday, 17:00 at first): carry over, shrink or drop what is unfinished, then plan the next week.

Change their times, the review's day and the time zone in the Goals settings or by telling an agent ("send my brief at
7:15"); each can be turned off. Until a time zone is chosen the server's is used, and the Goals page offers yours.

**In a chat:** tell a chat, such as your bot's, "send my brief here". The brief and the review then come there as a card,
without an answer from the agent, and a tap on their notification opens that chat, where you can reply. The card follows
your goals during the day; from the next day on it is one line. While the agent is answering, the card waits. One chat at a time has them:
telling another moves them. "Stop sending my brief here", or Stop in the Goals settings, ends it, as does archiving the
chat: the notifications then open the Goals page again. The card holds no goals of its own: a reader of the chat who may not read
the board sees only its line. Its agent reads them, with your next message.

Weeks run Monday to Sunday. A reminder missed while the Pi was off is sent when it is back, on the same day: up to 4
hours late for the brief and 5 for the review.

There is one board per Pi: anyone with a role on the whole Pi can read it.
