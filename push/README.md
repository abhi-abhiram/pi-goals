# Phone notifications

Web push notifications from this Pi to the devices you turn on. Open the installed web app on the device, then turn
notifications on in Global's "Phone notifications" thing (or in the Goals app) and send a test.

Needs HTTPS. The Pi must reach the browser's push service (Google's for Chrome on Android); the message is encrypted for
the device. The signing key is kept in the Pi's vault.

Another plugin of this repository sends with `PushSender` (`contract.server.ts`):

```ts
const sender = await ctx.get(PushSender, {});
const message = { title: "Done", body: "The agent finished", path: "/", tag: "agent" };
const { failed } = await sender.send(message, ctx);
if (failed.length > 0) await sender.resend({ message, devices: failed }, ctx); // later: only those that missed it
await sender.sendTo({ message, persons: [person] }, ctx); // only that person's devices
```

A device belongs to the person who last opened Pi Roam on it, signed in. One turned on before that was kept gets only
what goes to every device, until it opens Pi Roam once.
