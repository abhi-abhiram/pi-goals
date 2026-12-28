# Goals

Tell an agent your goals in any chat, in plain words: "this month I want to launch the poster app, and run twice a week".
It breaks them down into the month's goals (up to 2), the week's (up to 3), the books you are reading (up to 2) and your
active projects (up to 3), and saves them. Report progress the same way: "ran today", "I'm on page 120".

The Goals app shows where you stand: current goals with their progress, reading, projects, and how
past weeks and months ended. There is nothing to edit in it. Open it from
the sidebar, or on a phone from the title bar.

Reminders go to the devices turned on in Phone notifications:

- **8:00 AM, daily:** the open goals of the week, today's pages and one project's next action.
- **5:00 PM, Sunday:** the weekly review: carry over, shrink or drop what is unfinished, then plan the next week.

Weeks run Monday to Sunday and every time is IST (`calendar.ts`). A reminder missed while the Pi was off is sent when it
is back, until noon for the brief and 10:00 PM for the review.

There is one board per Pi: anyone with a role on the whole Pi can read it.
