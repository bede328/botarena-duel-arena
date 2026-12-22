// Engine tests — run: node tests/duel-engine.test.mjs
import assert from 'node:assert';
import { generateOrderSequence, validateBid, playDuel, playLeg, verifyDuelLog } from '../game/src/duel-engine.js';
import { BUILTIN_BOTS, BOTS_BY_ID } from '../game/src/builtin-bots.js';
import { runRoundRobinLeague, compareBotVersions } from '../game/src/league-and-versions.js';

// Order sequence shape + determinism
const orders = generateOrderSequence('arena-42');
assert.equal(orders.length, 30);
for (const o of orders) { assert.ok(o.size >= 1 && o.size <= 5); assert.ok(o.ceiling >= 8 && o.ceiling <= 28); }
assert.deepEqual(generateOrderSequence('arena-42'), orders);
assert.notDeepEqual(generateOrderSequence('other'), orders);

// Bid validity: > cost, <= ceiling, integer, capacity
const order = { index: 0, size: 2, ceiling: 20 }; // cost 6
assert.equal(validateBid(6, order, 24).valid, false, 'bid == cost invalid');
assert.equal(validateBid(7, order, 24).valid, true);
assert.equal(validateBid(20, order, 24).valid, true, 'bid == ceiling valid');
assert.equal(validateBid(21, order, 24).valid, false);
assert.equal(validateBid(7.5, order, 24).valid, false);
assert.equal(validateBid(7, order, 1).valid, false, 'capacity');
assert.equal(validateBid(null, order, 24).pass, true);

// Tie -> seat 0 priority; lowest wins; winner pays capacity, earns bid-cost
const fixed = (bid) => ({ id: 'fixed' + bid, createDecider: () => () => bid });
const tieLeg = playLeg('t', [order], [fixed(10), fixed(10)], 1);
assert.equal(tieLeg.events[0].winnerSeat, 0);
assert.equal(tieLeg.events[0].profit, 4);
assert.deepEqual(tieLeg.events[0].capacityAfter, [22, 24]);
const lowLeg = playLeg('t', [order], [fixed(12), fixed(9)], 1);
assert.equal(lowLeg.events[0].winnerSeat, 1);

// Full duel: determinism (identical log + hash on rerun), seat swap, totals
const duel1 = playDuel('arena-42', BOTS_BY_ID['taktik-v2'], BOTS_BY_ID['sprint']);
const duel2 = playDuel('arena-42', BOTS_BY_ID['taktik-v2'], BOTS_BY_ID['sprint']);
assert.equal(JSON.stringify(duel1), JSON.stringify(duel2));
assert.equal(duel1.hash.length, 12);
assert.equal(duel1.legs[0].length, 30); assert.equal(duel1.legs[1].length, 30);
assert.deepEqual(duel1.orders, generateOrderSequence('arena-42'));
assert.equal(duel1.totals['taktik-v2'], duel1.legScores[0][0] + duel1.legScores[1][1]);
assert.equal(verifyDuelLog(duel1, BOTS_BY_ID).ok, true);
const tampered = JSON.parse(JSON.stringify(duel1)); tampered.legs[0][0].bids[0] = 99;
assert.equal(verifyDuelLog(tampered, BOTS_BY_ID).ok, false);

// Every built-in bot plays a full duel without illegal state
for (const bot of BUILTIN_BOTS) {
  const log = playDuel('check-1', bot, BOTS_BY_ID['marge']);
  for (const leg of log.legs) for (const e of leg) {
    assert.ok(e.capacityAfter[0] >= 0 && e.capacityAfter[1] >= 0);
    if (e.winnerSeat !== null) assert.ok(e.profit > 0);
  }
}

// League + versions run and are deterministic
const league1 = runRoundRobinLeague(BUILTIN_BOTS, ['league-7', 'league-7-b', 'league-7-c']);
const league2 = runRoundRobinLeague(BUILTIN_BOTS, ['league-7', 'league-7-b', 'league-7-c']);
assert.deepEqual(league1.map((r) => [r.bot.id, r.points]), league2.map((r) => [r.bot.id, r.points]));
assert.equal(league1[0].played, 30);
const cmp = compareBotVersions(BOTS_BY_ID['taktik-v1'], BOTS_BY_ID['taktik-v2'],
  [BOTS_BY_ID['sprint'], BOTS_BY_ID['marge'], BOTS_BY_ID['zufall-fix']], ['versus-9']);
assert.equal(cmp.rows.length, 3);
assert.ok(cmp.changedOrders.length > 0, 'v2 must change some orders');

console.log('ALL TESTS PASS');
console.log('duel arena-42 taktik-v2 vs sprint:', duel1.totals, 'hash', duel1.hash, 'winner', duel1.winner);
console.log('league:', league1.map((r) => `${r.bot.id} ${r.points}pts W${r.wins}/D${r.draws}/L${r.losses} avg${r.averageScore.toFixed(1)}`).join(' | '));
console.log('versions changed orders (1 seed):', cmp.changedOrders.length,
  cmp.rows.map((r) => `vs ${r.opponent.id}: v1 ${r.xTotal} v2 ${r.yTotal}`).join(' | '));
