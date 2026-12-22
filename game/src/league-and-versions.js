// Round-robin leaderboard + version comparison, built on the duel engine.
import { playDuel } from './duel-engine.js';

// Every ordered pair (A,B) plays full 2-leg duels on the same seed set, so
// each pairing is covered in both seat orders. League points: win 3, draw 1.
export function runRoundRobinLeague(bots, seeds) {
  const table = new Map(bots.map((bot) => [bot.id, {
    bot, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0, scoreAgainst: 0,
  }]));
  for (const botA of bots) {
    for (const botB of bots) {
      if (botA.id === botB.id) continue;
      for (const seed of seeds) {
        const log = playDuel(seed, botA, botB);
        const rowA = table.get(botA.id), rowB = table.get(botB.id);
        const totalA = log.totals[botA.id], totalB = log.totals[botB.id];
        rowA.played++; rowB.played++;
        rowA.scoreFor += totalA; rowA.scoreAgainst += totalB;
        rowB.scoreFor += totalB; rowB.scoreAgainst += totalA;
        if (totalA > totalB) { rowA.wins++; rowB.losses++; rowA.points += 3; }
        else if (totalB > totalA) { rowB.wins++; rowA.losses++; rowB.points += 3; }
        else { rowA.draws++; rowB.draws++; rowA.points++; rowB.points++; }
      }
    }
  }
  return [...table.values()]
    .map((row) => ({ ...row, averageScore: row.scoreFor / row.played }))
    .sort((a, b) => b.points - a.points || b.averageScore - a.averageScore);
}

// Version X vs version Y against the same opponents on the same seeds.
// Returns per-opponent totals plus every order whose outcome changed.
export function compareBotVersions(versionX, versionY, opponents, seeds) {
  const rows = [];
  const changedOrders = [];
  for (const opponent of opponents) {
    let xTotal = 0, yTotal = 0, opponentVsX = 0, opponentVsY = 0, xWins = 0, yWins = 0, draws = 0;
    for (const seed of seeds) {
      const logX = playDuel(seed, versionX, opponent);
      const logY = playDuel(seed, versionY, opponent);
      xTotal += logX.totals[versionX.id]; opponentVsX += logX.totals[opponent.id];
      yTotal += logY.totals[versionY.id]; opponentVsY += logY.totals[opponent.id];
      if (logX.winner === versionX.id) xWins++; else if (logX.winner === 'draw') draws++;
      if (logY.winner === versionY.id) yWins++; else if (logY.winner === 'draw') draws++;
      for (let leg = 0; leg < 2; leg++) {
        for (let i = 0; i < 30; i++) {
          const ex = logX.legs[leg][i], ey = logY.legs[leg][i];
          // Normalise winner to "version bot" / "opponent" / "none" per leg seat.
          const winnerOf = (event, versionIsSeat0) => event.winnerSeat === null ? 'none'
            : (event.winnerSeat === 0) === versionIsSeat0 ? 'version' : 'opponent';
          const wx = winnerOf(ex, leg === 0), wy = winnerOf(ey, leg === 0);
          const versionBidX = leg === 0 ? ex.bids[0] : ex.bids[1];
          const versionBidY = leg === 0 ? ey.bids[0] : ey.bids[1];
          if (wx !== wy) {
            changedOrders.push({
              opponent: opponent.id, seed, leg: leg + 1, orderIndex: i,
              size: ex.size, ceiling: ex.ceiling,
              bidX: versionBidX, bidY: versionBidY,
              winnerX: wx, winnerY: wy,
            });
          }
        }
      }
    }
    rows.push({ opponent, xTotal, yTotal, opponentVsX, opponentVsY, xWins, yWins, draws, duels: seeds.length });
  }
  return { rows, changedOrders };
}
