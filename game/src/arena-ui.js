// BotArena UI — five screens over the pure duel engine. No network.
// URL params (?screen=replay&step=37&seed=..&a=taktik-v2&b=sprint) open a
// deterministic state, which is also how the screenshots were rendered.
import { playDuel, verifyDuelLog, START_CAPACITY } from './duel-engine.js';
import { BUILTIN_BOTS, BOTS_BY_ID, botLabel } from './builtin-bots.js';
import { runRoundRobinLeague, compareBotVersions } from './league-and-versions.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

// ---------- shared duel rendering (Arena + Replay) ----------
// A duel view flattens both legs into 60 steps. Step k shows the state
// AFTER k orders; the highlighted event is order k (1-based across legs).
function flattenDuel(log) {
  const steps = [];
  log.legs.forEach((legEvents, legIdx) => {
    legEvents.forEach((event) => steps.push({ ...event, leg: legIdx + 1 }));
  });
  return steps;
}

// Map a leg event back to bot A / bot B (leg 2 seats are swapped).
function eventFromBotView(event) {
  const aSeat = event.leg === 1 ? 0 : 1;
  const bSeat = 1 - aSeat;
  return {
    bidA: event.bids[aSeat], bidB: event.bids[bSeat],
    noteA: event.bidNotes[aSeat], noteB: event.bidNotes[bSeat],
    winner: event.winnerSeat === null ? null : event.winnerSeat === aSeat ? 'A' : 'B',
  };
}

function runningTotals(log, steps, cursor) {
  // Totals for bot A / bot B after `cursor` orders, from leg score snapshots.
  let totalA = 0, totalB = 0, capA = START_CAPACITY, capB = START_CAPACITY;
  for (let i = 0; i < cursor; i++) {
    const event = steps[i];
    const aSeat = event.leg === 1 ? 0 : 1;
    if (i === 29) { /* leg 1 ends: bank its scores, reset capacity */ }
    totalA = (event.leg === 1 ? 0 : log.legScores[0][0]) + event.scoreAfter[aSeat];
    totalB = (event.leg === 1 ? 0 : log.legScores[0][1]) + event.scoreAfter[1 - aSeat];
    capA = event.capacityAfter[aSeat];
    capB = event.capacityAfter[1 - aSeat];
  }
  if (cursor === 30) { capA = START_CAPACITY; capB = START_CAPACITY; }
  return { totalA, totalB, capA, capB };
}

function renderBotCard(element, bot, bid, note, capacity, score, isWinner, seatLabel) {
  element.style.setProperty('--bot-color', bot.color);
  element.classList.toggle('winner', !!isWinner);
  const bidHtml = bid === null || bid === undefined
    ? '<div class="bid-big pass">PASS</div>'
    : `<div class="bid-big" style="color:${bot.color}">${bid}</div>`;
  element.innerHTML = `
    <div class="bot-name">${botLabel(bot)} <span class="dim small">${seatLabel}</span></div>
    <div class="bot-blurb">${bot.blurb}</div>
    ${bidHtml}
    <div class="bid-note">${note}</div>
    <div class="stat-row"><span>score<br><b>${score}</b></span>
      <span>capacity left<br><b>${capacity} / ${START_CAPACITY}</b></span></div>
    <div class="capacity-bar"><div class="capacity-fill" style="width:${(capacity / START_CAPACITY) * 100}%"></div></div>`;
}

function renderDuelView(prefix, view) {
  const { log, steps, cursor } = view;
  const botA = BOTS_BY_ID[log.botA], botB = BOTS_BY_ID[log.botB];
  const totals = runningTotals(log, steps, cursor);
  const event = cursor > 0 ? steps[cursor - 1] : null;
  const fromBots = event ? eventFromBotView(event) : { bidA: null, bidB: null, noteA: 'hidden bid…', noteB: 'hidden bid…', winner: null };
  const seatOfA = !event || event.leg === 1 ? 'seat 0 · tie priority' : 'seat 1';
  const seatOfB = !event || event.leg === 1 ? 'seat 1' : 'seat 0 · tie priority';
  renderBotCard($(prefix + '-card-a'), botA, event ? fromBots.bidA : null,
    event ? fromBots.noteA : 'hidden bid…', totals.capA, totals.totalA, fromBots.winner === 'A', seatOfA);
  renderBotCard($(prefix + '-card-b'), botB, event ? fromBots.bidB : null,
    event ? fromBots.noteB : 'hidden bid…', totals.capB, totals.totalB, fromBots.winner === 'B', seatOfB);

  const next = cursor < 60 ? steps[cursor] : null;
  const shown = event || next;
  const legLabel = shown ? `LEG ${shown.leg} / 2 ${shown.leg === 2 ? '· seats swapped' : ''}` : '';
  const verdict = !event ? 'Press Step — both bots bid hidden, lowest valid bid wins.'
    : fromBots.winner === null ? `Order unfilled — ${event.why}.`
    : `<span class="win">${botLabel(fromBots.winner === 'A' ? botA : botB)} wins</span> +${event.profit} pts · ${event.why}`;
  $(prefix + '-order').innerHTML = `
    <div class="order-title">${legLabel} · ORDER ${shown ? shown.orderIndex + 1 : '–'} / 30</div>
    <div class="order-main">📦 ${shown.size} units <span class="ceil">ceiling ${shown.ceiling}</span></div>
    <div class="order-facts"><span>cost<br><b>${shown.cost} pts</b></span>
      <span>valid bid<br><b>${shown.cost + 1}–${shown.ceiling}</b></span>
      <span>running score<br><b>${totals.totalA} : ${totals.totalB}</b></span></div>
    <div class="verdict">${verdict}</div>`;

  $(prefix + '-seed-hash').textContent =
    `seed ${log.seed} · hash ${log.hash}`;
  $(prefix + '-progress').textContent = `order ${cursor} / 60`;
  const verdictEl = $(prefix + (prefix === 'arena' ? '-verdict' : '-why'));
  if (verdictEl) {
    verdictEl.textContent = cursor === 60
      ? (log.winner === 'draw' ? `Draw ${log.totals[log.botA]} : ${log.totals[log.botB]}`
        : `${botLabel(BOTS_BY_ID[log.winner])} wins the duel ${log.totals[log.botA]} : ${log.totals[log.botB]}`)
      : event ? `Why: ${event.why}` : '';
  }
  $(prefix + '-dots').innerHTML = steps.map((step, i) => {
    const view2 = eventFromBotView(step);
    const cls = i < cursor ? (view2.winner === 'A' ? 'done-a' : view2.winner === 'B' ? 'done-b' : 'done-none') : '';
    return `<span class="dot ${cls} ${i === cursor - 1 ? 'current' : ''}" title="leg ${step.leg} order ${step.orderIndex + 1}">${step.orderIndex + 1}</span>`;
  }).join('');
  const lines = steps.slice(0, cursor).slice(-4).map((step) => {
    const v = eventFromBotView(step);
    const winnerName = v.winner === null ? 'unfilled' : botLabel(v.winner === 'A' ? botA : botB);
    return `L${step.leg} #${step.orderIndex + 1} size ${step.size} ceil ${step.ceiling} cost ${step.cost} · ` +
      `${botA.name} ${v.bidA ?? 'pass'} vs ${botB.name} ${v.bidB ?? 'pass'} → ${winnerName}` +
      (v.winner ? ` (+${step.profit})` : '');
  });
  $(prefix + '-log').textContent = lines.join('\n') || 'No orders played yet.';
}

// ---------- screen 1: arena (live, steppable, play/pause) ----------
const arena = { log: null, steps: [], cursor: 0, timer: null };
function arenaNewDuel() {
  arena.log = playDuel($('arena-seed').value.trim() || 'arena-42',
    BOTS_BY_ID[$('arena-bot-a').value], BOTS_BY_ID[$('arena-bot-b').value]);
  arena.steps = flattenDuel(arena.log);
  arena.cursor = 0;
  stopArenaPlay();
  renderDuelView('arena', arena);
}
function stopArenaPlay() {
  if (arena.timer) { clearInterval(arena.timer); arena.timer = null; $('arena-play').textContent = '▶ Play'; }
}

// ---------- screen 2: replay from seed ----------
const replay = { log: null, steps: [], cursor: 0 };
function replayLoad() {
  replay.log = playDuel($('replay-seed').value.trim() || 'arena-42',
    BOTS_BY_ID[$('replay-bot-a').value], BOTS_BY_ID[$('replay-bot-b').value]);
  replay.steps = flattenDuel(replay.log);
  replay.cursor = Math.min(60, Math.max(0, replay.cursor));
  $('replay-slider').value = replay.cursor;
  renderDuelView('replay', replay);
}

// ---------- screen 3: leaderboard ----------
function renderLeague() {
  const base = $('league-seed').value.trim() || 'league-7';
  const seeds = [base, base + '-b', base + '-c'];
  const rows = runRoundRobinLeague(BUILTIN_BOTS, seeds);
  $('league-table').innerHTML =
    '<tr><th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th><th>League pts</th><th>Avg score</th><th>Score for:against</th></tr>' +
    rows.map((row, i) => `<tr class="${i === 0 ? 'rank-1' : ''}"><td>${i + 1}</td>
      <td><span class="bot-chip" style="background:${row.bot.color}"></span>${botLabel(row.bot)}</td>
      <td>${row.played}</td><td>${row.wins}</td><td>${row.draws}</td><td>${row.losses}</td>
      <td><b>${row.points}</b></td><td>${row.averageScore.toFixed(1)}</td>
      <td>${row.scoreFor} : ${row.scoreAgainst}</td></tr>`).join('');
  $('league-note').textContent =
    `${BUILTIN_BOTS.length} bots · every ordered pair (both seat orders) · seeds ${seeds.join(', ')} · ` +
    'each duel is 2 legs of 30 orders with seats swapped · deterministic: rerun gives this exact table.';
}

// ---------- screen 4: version comparison ----------
function renderVersions() {
  const base = $('versions-seed').value.trim() || 'versus-9';
  const seeds = [base, base + '-b', base + '-c', base + '-d'];
  const opponents = [BOTS_BY_ID['sprint'], BOTS_BY_ID['marge'], BOTS_BY_ID['zufall-fix']];
  const { rows, changedOrders } = compareBotVersions(BOTS_BY_ID['taktik-v1'], BOTS_BY_ID['taktik-v2'], opponents, seeds);
  $('versions-table').innerHTML =
    '<tr><th>Opponent</th><th>v1 total</th><th>v2 total</th><th>Δ v2−v1</th><th>v1 duel wins</th><th>v2 duel wins</th></tr>' +
    rows.map((row) => `<tr><td><span class="bot-chip" style="background:${row.opponent.color}"></span>${botLabel(row.opponent)}</td>
      <td>${row.xTotal}</td><td><b>${row.yTotal}</b></td>
      <td>${row.yTotal - row.xTotal >= 0 ? '+' : ''}${row.yTotal - row.xTotal}</td>
      <td>${row.xWins}/${row.duels}</td><td>${row.yWins}/${row.duels}</td></tr>`).join('');
  const delta = rows.reduce((sum, row) => sum + row.yTotal - row.xTotal, 0);
  $('versions-summary').textContent =
    `Same opponents, same seeds (${seeds.join(', ')}): Taktik v2 scores ${delta >= 0 ? '+' : ''}${delta} vs v1 overall. ` +
    `${changedOrders.length} orders changed winner.`;
  $('versions-changed').textContent = changedOrders.slice(0, 40).map((c) =>
    `vs ${BOTS_BY_ID[c.opponent].name} ${c.seed} L${c.leg}#${c.orderIndex + 1} sz${c.size} ceil${c.ceiling}: ` +
    `v1 ${c.bidX ?? 'pass'} (${c.winnerX}) → v2 ${c.bidY ?? 'pass'} (${c.winnerY})`).join('\n')
    || 'No order changed.';
}

// ---------- screen 5: developer export / import ----------
function exportDuelLogAsJson() {
  $('dev-json').value = JSON.stringify(arena.log, null, 1);
  $('dev-status').textContent = `exported · hash ${arena.log.hash}`;
  const blob = new Blob([$('dev-json').value], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `botarena-duel-${arena.log.seed}-${arena.log.hash}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
}
function importAndVerifyDuelLogJson() {
  try {
    const log = JSON.parse($('dev-json').value);
    const result = verifyDuelLog(log, BOTS_BY_ID);
    $('dev-status').textContent = result.ok
      ? `✓ verified — replayed from seed "${log.seed}", hash ${log.hash} identical`
      : `✗ rejected — ${result.reason}`;
    if (result.ok) {
      $('replay-bot-a').value = log.botA; $('replay-bot-b').value = log.botB;
      $('replay-seed').value = log.seed; replay.cursor = 60; replayLoad();
    }
  } catch (error) {
    $('dev-status').textContent = '✗ invalid JSON: ' + error.message;
  }
}

// ---------- wiring ----------
function fillBotSelect(element, selectedId) {
  element.innerHTML = BUILTIN_BOTS.map((bot) =>
    `<option value="${bot.id}" ${bot.id === selectedId ? 'selected' : ''}>${botLabel(bot)}</option>`).join('');
}
fillBotSelect($('arena-bot-a'), params.get('a') || 'taktik-v2');
fillBotSelect($('arena-bot-b'), params.get('b') || 'marge');
fillBotSelect($('replay-bot-a'), params.get('a') || 'taktik-v2');
fillBotSelect($('replay-bot-b'), params.get('b') || 'marge');
if (params.get('seed')) { $('arena-seed').value = params.get('seed'); $('replay-seed').value = params.get('seed'); }

document.querySelectorAll('#screen-tabs button').forEach((button) => {
  button.addEventListener('click', () => {
    document.querySelectorAll('#screen-tabs button').forEach((b) => b.classList.toggle('active', b === button));
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === 'screen-' + button.dataset.screen));
  });
});
$('arena-new').addEventListener('click', arenaNewDuel);
$('arena-step').addEventListener('click', () => { arena.cursor = Math.min(60, arena.cursor + 1); renderDuelView('arena', arena); });
$('arena-back').addEventListener('click', () => { arena.cursor = Math.max(0, arena.cursor - 1); renderDuelView('arena', arena); });
$('arena-play').addEventListener('click', () => {
  if (arena.timer) { stopArenaPlay(); return; }
  $('arena-play').textContent = '⏸ Pause';
  arena.timer = setInterval(() => {
    if (arena.cursor >= 60) { stopArenaPlay(); return; }
    arena.cursor++; renderDuelView('arena', arena);
  }, 450);
});
$('replay-load').addEventListener('click', () => { replay.cursor = 0; replayLoad(); });
$('replay-step').addEventListener('click', () => { replay.cursor = Math.min(60, replay.cursor + 1); $('replay-slider').value = replay.cursor; renderDuelView('replay', replay); });
$('replay-back').addEventListener('click', () => { replay.cursor = Math.max(0, replay.cursor - 1); $('replay-slider').value = replay.cursor; renderDuelView('replay', replay); });
$('replay-slider').addEventListener('input', (e) => { replay.cursor = Number(e.target.value); renderDuelView('replay', replay); });
$('league-run').addEventListener('click', renderLeague);
$('versions-run').addEventListener('click', renderVersions);
$('dev-export').addEventListener('click', exportDuelLogAsJson);
$('dev-import').addEventListener('click', importAndVerifyDuelLogJson);

arenaNewDuel();
replay.cursor = Number(params.get('step') || 37);
replayLoad();
renderLeague();
renderVersions();
const startScreen = params.get('screen');
if (startScreen) {
  const button = document.querySelector(`#screen-tabs button[data-screen="${startScreen}"]`);
  if (button) button.click();
}
if (params.get('step') && startScreen !== 'replay') {
  arena.cursor = Math.min(60, Number(params.get('step')));
  renderDuelView('arena', arena);
}
