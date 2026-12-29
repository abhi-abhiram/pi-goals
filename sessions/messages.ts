// The session notifications' texts people read.
import { noticesPlugin } from "./plugin.ts";

export const messages = noticesPlugin.messages({
	en: {
		title: "Notifications",
		switch: "Tell me about sessions",
		switchHint: "When a session is done, failed or needs you. To mute one session, use its menu in the sidebar.",
		mute: "Mute notifications",
		unmute: "Unmute notifications",
	},
});
