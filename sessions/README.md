# Session notifications

Tells your phone about your sessions, through [Phone notifications](../push/README.md). A tap opens the session.

| It says | When |
| --- | --- |
| "Fix login is done" | everything in the session is quiet, after a run a person or another agent started gave an answer; under it the answer's first line |
| "Fix login needs you" | an agent of the session asked for something: a question, an approval, more access, a sign-in |
| "Fix login failed" | a run ended with an error |

Each session has one notification; a newer one replaces it. "Needs you" stays when the run then ends, while
nobody has answered. Nothing comes for a run you stopped, for a subagent's own runs, for one a plugin started by itself (a timer, a
webhook), also when it failed, or while you have the session open in the window in front, on any of your devices.

**Who gets it:** each person who may open the session, on the devices that are theirs. A device is the person's who last
opened Pi Roam on it.

**On which device:** while Pi Roam is open on a computer that has notifications on, in front or in a tab behind, they come
there and not on your phone. With no such page open, or when the push service doesn't take it for that computer, they go to
all your devices. A computer left on with Pi Roam open keeps them, until you press "Use my phone when I'm away" in
Notifications there: Chrome then says when nobody used it for 5 minutes or its screen is locked. Browsers without idle
detection (Safari, Firefox) can't tell.

**Off:** your settings > Notifications has one switch for all sessions. Mute a single one from its menu in the sidebar.

A question an agent only writes in its answer counts as "done": Pi Roam can't tell it from another answer.

## How it knows

- **Done and failed** come from the facts Pi Roam keeps of every session (`turns.ts`): its attention and the time of its
  newest answer. The answer itself is read only once someone is to be told.
- **Needs you:** Pi Roam has a `needs-you` attention that nothing sets yet, so the session's worker tells the server of
  each new open request (`worker.ts`).
- **In front:** each page holds `InFront` while its window is visible and has the focus, and Pi Roam's own
  `SessionPresence` says which sessions that page shows.
- **At a computer:** each page there holds `AtDesk` with its browser's push device, while the person isn't away
  (`at-desk.ts`).
