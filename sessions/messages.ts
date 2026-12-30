// The session notifications' texts people read.
import { noticesPlugin } from "./plugin.ts";

export const messages = noticesPlugin.messages({
	en: {
		title: "Notifications",
		switch: "Tell me about sessions",
		switchHint: "When a session is done, failed or needs you. To mute one session, use its menu in the sidebar.",
		computerFirst:
			"While Pi Roam is open on this computer, sessions notify you here. Your phone gets them when you're away or the screen is locked.",
		computerOnly: "While Pi Roam is open on this computer, sessions notify you here and not on your phone.",
		whenAway: "Use my phone when I'm away",
		mute: "Mute notifications",
		unmute: "Unmute notifications",
	},
});
