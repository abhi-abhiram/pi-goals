# pi-goals

Three [Pi Roam](https://pi.dev) plugins:

- **[Phone notifications](push/README.md)** (`abhi.push`): web push to the devices you turn on, for other plugins to use.
- **[Goals](goals/README.md)** (`abhi.goals`): weekly and monthly goals, reading and projects on one screen, with a daily
  brief and a weekly review sent to your phone, at times you choose.
- **[Session notifications](sessions/README.md)** (`abhi.session-notifications`): tells your phone when a session is done,
  failed or needs you.

## Install

```sh
npm install --ignore-scripts
pi-roam plugin install "$PWD"
```

## Develop

```sh
npm run format
npm run check
npm test
CHROMIUM_BIN=/usr/bin/chromium npm run test:browser   # a real server and headless Chromium
```

After an edit, press Apply on the Plugins page.
