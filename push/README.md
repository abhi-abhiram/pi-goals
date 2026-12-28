# Phone notifications

Web push notifications from this Pi to the devices you turn on. Open the installed web app on the device, then turn
notifications on in Global's "Phone notifications" thing (or in the Goals app) and send a test.

Needs HTTPS. The Pi must reach the browser's push service (Google's for Chrome on Android); the message is encrypted for
the device. The signing key is kept in the Pi's vault.

Another plugin of this repository sends with `PushSender` (`contract.server.ts`):

```ts
const sender = await ctx.get(PushSender, {});
await sender.send({ title: "Done", body: "The agent finished", path: "/", tag: "agent" }, ctx);
```
