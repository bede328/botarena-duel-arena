// BotArena duel engine — pure, deterministic, no DOM, no network.
// Rules (exact): 30 orders, size 1-5, ceiling 8-28, each bot starts with
// 24 capacity, fulfilment cost is 3 points per capacity unit. A valid bid is
// an integer > cost, <= ceiling, with enough capacity left. Lowest valid bid
// wins; a tie goes to the fixed seat priority (seat 0). The winner spends
// `size` capacity and earns bid - cost. The same 30-order sequence is played
// twice with seats swapped; higher combined score wins, equal totals draw.

export const ORDERS_PER_LEG = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;

export function hashStringToUint32(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createSeededRandom(seedText) {
  let state = hashStringToUint32(String(seedText)) || 1;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateOrderSequence(seed) {
  const random = createSeededRandom('orders:' + seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_LEG; i++) {
    orders.push({
      index: i,
      size: 1 + Math.floor(random() * 5),        // 1..5 capacity units
      ceiling: 8 + Math.floor(random() * 21),    // 8..28 points
    });
  }
  return orders;
}

export function orderCost(order) {
  return COST_PER_UNIT * order.size;
}

// Returns {valid, reason}. Pass (null/undefined) is a legal non-bid.
export function validateBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, pass: true, reason: 'pass' };
  if (!Number.isInteger(bid)) return { valid: false, pass: false, reason: 'bid is not an integer' };
  if (capacityLeft < order.size) return { valid: false, pass: false, reason: 'not enough capacity' };
  if (bid <= orderCost(order)) return { valid: false, pass: false, reason: 'bid must exceed cost ' + orderCost(order) };
  if (bid > order.ceiling) return { valid: false, pass: false, reason: 'bid exceeds ceiling ' + order.ceiling };
  return { valid: true, pass: false, reason: 'valid' };
}

// One leg: seatBots[0] sits in seat 0 (wins ties), seatBots[1] in seat 1.
// Each bot only sees: order size, ceiling, cost, its own capacity left,
// orders left and its seat — never the opponent's hidden bid or capacity.
export function playLeg(seed, orders, seatBots, legNumber) {
  const deciders = seatBots.map((bot, seat) => bot.createDecider(seed, seat, legNumber));
  const capacity = [START_CAPACITY, START_CAPACITY];
  const score = [0, 0];
  const events = [];
  for (const order of orders) {
    const visible = (seat) => ({
      orderIndex: order.index,
      ordersTotal: ORDERS_PER_LEG,
      ordersLeft: ORDERS_PER_LEG - order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: orderCost(order),
      capacityLeft: capacity[seat],
      seat,
      leg: legNumber,
    });
    const bids = [deciders[0](visible(0)), deciders[1](visible(1))];
    const checks = [validateBid(bids[0], order, capacity[0]), validateBid(bids[1], order, capacity[1])];
    let winnerSeat = null;
    let why;
    if (checks[0].valid && checks[1].valid) {
      if (bids[0] < bids[1]) { winnerSeat = 0; why = 'lower valid bid'; }
      else if (bids[1] < bids[0]) { winnerSeat = 1; why = 'lower valid bid'; }
      else { winnerSeat = 0; why = 'tie — fixed seat priority (seat 0)'; }
    } else if (checks[0].valid || checks[1].valid) {
      winnerSeat = checks[0].valid ? 0 : 1;
      why = 'only valid bid';
    } else {
      why = 'no valid bid — order unfilled';
    }
    let profit = 0;
    if (winnerSeat !== null) {
      profit = bids[winnerSeat] - orderCost(order);
      capacity[winnerSeat] -= order.size;
      score[winnerSeat] += profit;
    }
    events.push({
      leg: legNumber, orderIndex: order.index, size: order.size, ceiling: order.ceiling,
      cost: orderCost(order), bids, bidNotes: checks.map((c) => c.reason),
      winnerSeat, why, profit,
      capacityAfter: [...capacity], scoreAfter: [...score],
    });
  }
  return { events, score, capacityLeft: capacity };
}

// Full duel: leg 1 botA in seat 0, leg 2 seats swapped, same order sequence.
export function playDuel(seed, botA, botB) {
  const orders = generateOrderSequence(seed);
  const leg1 = playLeg(seed, orders, [botA, botB], 1);
  const leg2 = playLeg(seed, orders, [botB, botA], 2);
  const totalA = leg1.score[0] + leg2.score[1];
  const totalB = leg1.score[1] + leg2.score[0];
  const log = {
    format: 'botarena-duel-log/v1',
    seed: String(seed),
    botA: botA.id, botB: botB.id,
    orders,
    legs: [leg1.events, leg2.events],
    legScores: [leg1.score, leg2.score],
    totals: { [botA.id]: totalA, [botB.id]: totalB },
    winner: totalA > totalB ? botA.id : totalB > totalA ? botB.id : 'draw',
  };
  log.hash = duelLogHash(log);
  return log;
}

// Short stable hash of the canonical log (seed + bots + every bid/outcome).
export function duelLogHash(log) {
  const canonical = JSON.stringify([log.seed, log.botA, log.botB, log.orders,
    log.legs.map((leg) => leg.map((e) => [e.bids, e.winnerSeat, e.profit]))]);
  let h1 = hashStringToUint32(canonical);
  let h2 = hashStringToUint32(canonical.split('').reverse().join(''));
  return (h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')).slice(0, 12);
}

export function verifyDuelLog(log, botsById) {
  if (!log || log.format !== 'botarena-duel-log/v1') return { ok: false, reason: 'unknown format' };
  const botA = botsById[log.botA], botB = botsById[log.botB];
  if (!botA || !botB) return { ok: false, reason: 'unknown bot id in log' };
  const replayed = playDuel(log.seed, botA, botB);
  const ok = replayed.hash === log.hash && JSON.stringify(replayed.legs) === JSON.stringify(log.legs);
  return { ok, reason: ok ? 'replayed from seed — log identical' : 'log does not match seed replay', replayed };
}
