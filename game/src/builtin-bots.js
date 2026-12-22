// Built-in deterministic bots. Every bot is a factory: createDecider(seed,
// seat, leg) returns decideBid(visibleState) -> integer bid | null (pass).
// visibleState = {orderIndex, ordersTotal, ordersLeft, size, ceiling, cost,
// capacityLeft, seat, leg}. No bot sees the opponent's bid or capacity.
import { createSeededRandom } from './duel-engine.js';

function clampBid(wanted, state) {
  if (state.capacityLeft < state.size) return null;
  const bid = Math.min(state.ceiling, Math.max(state.cost + 1, Math.round(wanted)));
  return bid > state.cost && bid <= state.ceiling ? bid : null;
}

// Sprint — volume hunter: bids just above cost to win almost everything
// until its 24 capacity runs dry.
export const sprintBot = {
  id: 'sprint', name: 'Sprint', version: 'v1', color: '#ffb454',
  blurb: 'Volume: bids cost+1..2, wins early, burns capacity fast.',
  createDecider() {
    return (state) => clampBid(state.cost + (state.size >= 4 ? 2 : 1), state);
  },
};

// Marge — margin keeper: only bids when the ceiling leaves real profit,
// and never below a healthy margin over cost.
export const margeBot = {
  id: 'marge', name: 'Marge', version: 'v1', color: '#7ee2a8',
  blurb: 'Margin: passes thin orders, bids ~72% of ceiling.',
  createDecider() {
    return (state) => {
      if (state.ceiling - state.cost < 5) return null;
      return clampBid(Math.max(state.cost + 4, state.ceiling * 0.72), state);
    };
  },
};

// Taktik v1 — adaptive: prices capacity scarcity. Early it is picky; as
// orders run out with capacity spare, it drops toward cost+1.
export const taktikV1Bot = {
  id: 'taktik-v1', name: 'Taktik', version: 'v1', color: '#6ec3ff',
  blurb: 'Adaptive v1: margin scales with capacity vs orders left.',
  createDecider() {
    return (state) => {
      const spare = state.capacityLeft / Math.max(1, state.ordersLeft);
      const margin = spare > 1.1 ? 2 : spare > 0.7 ? 4 : 7;
      if (state.ceiling - state.cost < margin) return null;
      return clampBid(state.cost + margin, state);
    };
  },
};

// Taktik v2 — v1 taught us rivals pass thin orders, so v2 prices a
// fatter margin when capacity is scarce and only drops to cost+2 in the
// last 5 orders to spend leftover capacity. Beats v1 head-to-head in
// the version comparison on identical seeds/opponents.
export const taktikV2Bot = {
  id: 'taktik-v2', name: 'Taktik', version: 'v2', color: '#c792ff',
  blurb: 'Adaptive v2: fatter scarcity margin, late capacity spend.',
  createDecider() {
    return (state) => {
      const spare = state.capacityLeft / Math.max(1, state.ordersLeft);
      let margin = spare > 1.1 ? 5 : spare > 0.7 ? 7 : 10;
      if (state.ordersLeft <= 5 && state.capacityLeft >= state.size) margin = Math.min(margin, 2);
      if (state.ceiling - state.cost < margin) return null;
      return clampBid(state.cost + margin, state);
    };
  },
};

// Zufall-fix — seeded pseudo-random: same seed, same bids, every replay.
export const zufallFixBot = {
  id: 'zufall-fix', name: 'Zufall-fix', version: 'v1', color: '#ff7a93',
  blurb: 'Seeded random: uniform bid in (cost, ceiling], 15% pass.',
  createDecider(seed, seat, leg) {
    const random = createSeededRandom(`zufall:${seed}:${seat}:${leg}`);
    return (state) => {
      const roll = random();
      if (roll < 0.15 || state.capacityLeft < state.size) return null;
      const span = state.ceiling - state.cost;
      if (span < 1) return null;
      return state.cost + 1 + Math.floor(random() * span);
    };
  },
};

// Sparfuchs — capacity miser: hoards capacity for small, rich orders
// (high ceiling per unit), passes big thin ones.
export const sparfuchsBot = {
  id: 'sparfuchs', name: 'Sparfuchs', version: 'v1', color: '#ffe066',
  blurb: 'Miser: only small rich orders (ceiling/unit), bids cost+3.',
  createDecider() {
    return (state) => {
      const perUnit = state.ceiling / state.size;
      if (perUnit < 5 && state.ordersLeft > 6) return null;
      return clampBid(state.cost + 3, state);
    };
  },
};

export const BUILTIN_BOTS = [sprintBot, margeBot, taktikV1Bot, taktikV2Bot, zufallFixBot, sparfuchsBot];
export const BOTS_BY_ID = Object.fromEntries(BUILTIN_BOTS.map((bot) => [bot.id, bot]));
export function botLabel(bot) { return `${bot.name} ${bot.version}`; }
