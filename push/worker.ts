// The notifications' tools for a session's agents: which devices are on, and sending to them.
import { agentTool, arr, defineFacet, type IdOf, obj, str, Workspace } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, getThingWith, thingTools } from "@earendil-works/pi-roam/v1/worker/harness";
import { Device, PushKind, PushMessage, SendResult } from "./contract.ts";

const DEVICES_FROM = `\`devices\`: the \`thing\` of the row whose \`kind\` is "abhi__push__devices" in ${agentTool(Workspace.name, "things")}({})`;
const Devices = str<IdOf<typeof PushKind>>();

export default defineFacet((_host, self) => {
	thingTools(self, PushKind, {
		description: "Notifications on the person's phone and browsers. Send one only when they asked for it.",
		tools: () => [
			defineTool({
				name: "read",
				description: `Lists the devices with notifications on (${DEVICES_FROM}).`,
				parameters: obj({ devices: Devices }),
				structuredOutputSchema: obj({ on: arr(Device) }),
				replay: "safe",
				execute: async ({ devices }, _api, context) =>
					answered({
						on: await chord(
							async (ctx) => (await getThingWith(PushKind, devices, "read", ctx)).devices.value,
							context,
						),
					}),
			}),
			defineTool({
				name: "send",
				description:
					`Sends a notification to every device that is on (${DEVICES_FROM}). \`path\`: the page a tap opens ("/"); \`tag\`: ` +
					"a newer one with the same tag replaces the older. Answers how many devices there are, and how many push " +
					"services took it (not that it was seen).",
				parameters: obj({ devices: Devices, message: PushMessage }),
				structuredOutputSchema: SendResult,
				execute: async ({ devices, message }, _api, context) =>
					answered(
						await chord(
							async (ctx) => (await getThingWith(PushKind, devices, "notify", ctx)).send(message, ctx),
							context,
						),
					),
			}),
		],
	});
});
