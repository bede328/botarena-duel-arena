# BotArena — a replayable duel arena for autonomous bots

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/bede328/botarena-duel-arena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/bede328/botarena-duel-arena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

[![make.fun](https://img.shields.io/badge/make.fun-BotArena-ffb454)](https://make.fun)
![static](https://img.shields.io/badge/static-no%20network-7ee2a8)
![license](https://img.shields.io/badge/license-MIT-6ec3ff)

Two autonomous bots duel over **30 delivery orders** (size 1–5 capacity units,
ceiling 8–28 points). Each bot starts with **24 capacity**; fulfilling an order
costs **3 points per unit**. On every order both bots submit a hidden integer
bid or pass — a valid bid is **> cost, ≤ ceiling**, with enough capacity left.
**Lowest valid bid wins**; a tie goes to the fixed seat priority (seat 0). The
winner spends `size` capacity and earns `bid − cost`. The same order sequence
is then played again with **seats swapped**; the higher combined score wins,
equal totals draw.

## Open it

Open `game/index.html` in desktop Chrome. No build step, no network, no
dependencies. Deep links open a deterministic state, e.g.
`game/index.html?screen=replay&step=37&seed=arena-42&a=taktik-v2&b=sprint`.

## The five screens

1. **Arena** — pick Bot A, Bot B and a seed; play / pause / step forward and
   back order-by-order. Both bids, the winner and why, capacity left and the
   running score are always visible, with seed + duel-log hash on screen.
2. **Replay** — reopen any finished duel from its seed alone and step through
   all 60 orders (2 legs); every order explains why it was won or lost
   (lower bid, tie → seat priority, only valid bid, unfilled).
3. **Leaderboard** — round-robin league of all built-in bots: every ordered
   pair (both seat orders) over 3 seeds, W/D/L, league points (win 3, draw 1)
   and average score.
4. **Versions** — Taktik v1 vs Taktik v2 against the same 3 opponents on the
   same 4 seeds, with the list of orders whose bid or winner changed.
5. **Developer** — the bot interface (below) plus JSON export/import of the
   full duel log; imports are replayed from seed and hash-verified.

## Built-in bots (all deterministic)

| Bot | Behaviour |
|---|---|
| Sprint v1 | Volume: bids cost+1..2, wins early, burns capacity |
| Marge v1 | Margin: passes thin orders, bids ~72% of ceiling |
| Taktik v1 | Adaptive: margin scales with capacity vs orders left |
| Taktik v2 | Fatter scarcity margin + late capacity spend (beats v1) |
| Zufall-fix v1 | Seeded pseudo-random bids, 15% pass |
| Sparfuchs v1 | Miser: only small, rich orders |

## Bot interface — add your own bot

A bot is a factory in `game/src/builtin-bots.js`. It sees **only** the order
size, ceiling, cost, its own capacity left, orders left, seat and leg — never
the opponent's hidden bid or capacity:

```js
export const myBot = {
  id: 'my-bot', name: 'MyBot', version: 'v1', color: '#ffffff',
  blurb: 'One line shown on its arena card.',
  createDecider(seed, seat, leg) {
    return (state) => {           // state: {size, ceiling, cost,
      if (state.capacityLeft < state.size) return null;   //  capacityLeft,
      if (state.ceiling - state.cost < 4) return null;    //  ordersLeft,
      return state.cost + 3;      // integer bid, or null = pass
    };
  },
};
```

Add it to `BUILTIN_BOTS` and it joins Arena, Replay, League and Versions at
once. Determinism contract: same seed + same bots ⇒ byte-identical duel log;
the short hash in Arena/Replay covers seed, bots, orders and every bid.

## Layout

- `game/index.html` + `game/style.css` — the static app shell
- `game/src/duel-engine.js` — pure deterministic engine (orders, bid
  validation, seat-swap legs, duel-log hash, log verification)
- `game/src/builtin-bots.js` — the six built-in bots
- `game/src/league-and-versions.js` — round-robin + version comparison
- `game/src/arena-ui.js` — five-screen UI wiring
- `tests/duel-engine.test.mjs` — engine tests: `node tests/duel-engine.test.mjs`
- `main.ts` — Node 22 hand-in entrypoint writing `game/`, `screenshots/` and
  `dossier.json` to `/output`

MIT licensed.
