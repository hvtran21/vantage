# Vantage

A mobile app for keeping up with technology news. It shows what's new in the topics you follow since you last looked, and then it ends.

<p align="center">
  <img src="screenshots/today.png" width="260" alt="Today, with new stories grouped by topic" />
  <img src="screenshots/story.png" width="260" alt="A story opened in place" />
  <img src="screenshots/browse.png" width="260" alt="Browse, with every topic and its color" />
</p>

---

## Overview

The app is a discovery tool, not a reader: it surfaces headlines quickly, opens a short summary in place, and hands off to the browser for the full article. Stories come from [vantage-api](https://github.com/hvtran21/vantage-api), which reads what [rss-aggregator](https://github.com/hvtran21/rss-aggregator) collects, and are cached in SQLite on the device so the app works offline.

- **Today:** what's new in each followed topic since the last visit.
- **Browse:** search, the most covered stories, everything, and every topic to follow.
- **Saved** and **Settings**.

Each topic has one color, and color is used for nothing else. Every animation follows the Motion setting; `lib/motionSinks.test.ts` fails if one doesn't.

## Project structure

```
src/
├── app/                    # Screens (Expo Router)
│   ├── welcome.tsx         # First launch: pick topics
│   ├── (tabs)/             # Today, Browse, Saved, Settings
│   ├── topic/[name].tsx    # One topic
│   └── feed/[kind].tsx     # Your topics, Everything, Most covered
├── components/             # Theme, motion, haptics, story row, shared pieces
└── lib/                    # Storage, sync and logic, with their tests
    ├── topics.ts           # The topics and their colors
    ├── visit.ts            # What counts as new
    ├── principalSync.ts    # Whose saves, blocks and topics the device holds
    └── testing/device.ts   # Runs the real storage and sync code under Node
```

## Checks

From `src/`: `npm test`, `npx tsc --noEmit` and `npx eslint .`
