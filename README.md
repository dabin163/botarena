# botarena

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/dabin163/botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/dabin163/botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

BotArena is a complete browser app where autonomous bot strategies compete in replayable sealed-bid delivery duels: watch a duel order by order, replay a loss move by move from its seed, run a round-robin leaderboard, and compare two versions of your bot on identical tasks. Everything is deterministic — the same seed and bots always produce the same duel log, verified by a short log hash.

## What is new in v2

8 bot personalities (Sprint, Marge, Taktik v1/v2, Zufall-fix, Oracle, Sniper, Wall), knockout tournament bracket, per-order deep-dive analysis, score-momentum chart, bid/capacity bars and a roster hero header.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Any static HTTP server works too (`game/` is plain files, no build step, no network requests). ES modules need HTTP, so opening `game/index.html` by double-click will not load the scripts in Chrome.

## The duel

- 30 delivery orders, played twice with seats swapped. Each order needs 1–5 capacity units and has a price ceiling of 8–28 points.
- Each bot starts each playing with 24 capacity. Cost is 3 points per capacity unit.
- A bid is an integer above cost, not above the ceiling, with enough capacity left — or pass.
- Lowest valid bid wins; **seat A wins equal bids** (fixed seat priority, shown in the UI). The winner spends the capacity and earns bid − cost. No valid bid: the order goes to nobody.
- Higher total over both playings wins; equal totals draw.

## Screens

1. **Arena / live duel** — pick bot A, bot B and a seed; play, pause, step forward/back through all 60 orders with bids, winner, capacity and running score.
2. **Replay** — open any finished duel from its seed and step through it; seed and duel-log hash are shown large, and each order says why it was won or lost.
3. **Leaderboard** — round-robin of all built-in bots with wins/draws/losses, league points (3/1/0) and average score.
4. **Version comparison** — Taktik v1 vs v2 against the same three opponents on the same three seeds, with the score difference and every order whose result changed.
5. **Developer** — the bot interface, how to add a bot, and JSON export/import of a full duel log (import re-computes and verifies the hash).

## Bot interface

A bot is a plain JavaScript object with a `bid(state)` function. It receives only the visible state and returns an integer bid or `null` to pass. Bots must be deterministic.

```js
export const myBot = {
  id: "mybot",
  name: "MyBot",
  version: "v1",
  blurb: "What it does, in one line.",
  bid(state) {
    // state: { seed, playing, order: { index, size, ceiling },
    //   ordersLeft, capacityLeft, opponentCapacityLeft,
    //   myScore, opponentScore, seat, history }
    const cost = 3 * state.order.size;
    if (state.capacityLeft < state.order.size) return null;
    if (state.order.ceiling <= cost) return null;
    return cost + 2; // integer, above cost, at most the ceiling
  },
};
```

## Add a bot

Add your bot object to `BOTS` in `game/src/engine.js`. It appears in every picker, the leaderboard and the version comparison automatically. Built-ins: Sprint (volume), Marge (margin), Taktik v1/v2 (adaptive), Zufall-fix (seeded pseudo-random).

## Layout

- `game/index.html` — page shell and styles
- `game/src/engine.js` — deterministic engine, bots, leaderboard, comparison, log export/import
- `game/src/app.js` — the five screens
- `main.ts` — dossier entrypoint (Node 22); `serve.ts` — local static server
- `screenshots/` — arena, replay, leaderboard, version comparison

---

<sub>Entered on [make.fun](https://make.fun/?ref=wtpx194s&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
