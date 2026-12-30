/* Optional second opinion from Stockfish (not shipped, GPL-3.0).
   npm pack stockfish, unpack it, then:
   node tests/engine-check.js path/to/stockfish-19-lite-single.js [depth]
   Prints, for every move you play after the opponent's mistake, which other
   moves are about as good, and what the engine thinks of the better reply. */
const { spawn } = require('node:child_process');
const TRAPS = require('../app/traps.js');
const T = require('../app/trainer.js');
const depth = +(process.argv[3] || 14);
const engine = spawn('node', [process.argv[2]]);
let buffer = '', lines = [], wake = null;
engine.stdout.on('data', (d) => {
  buffer += d;
  const parts = buffer.split('\n'); buffer = parts.pop();
  lines.push(...parts);
  if (wake && parts.some((l) => l.startsWith('bestmove'))) { wake(); wake = null; }
});
const send = (s) => engine.stdin.write(s + '\n');
async function evaluate(game) {
  lines = [];
  send('position fen ' + game.fen());
  const done = new Promise((r) => { wake = r; });
  send('go depth ' + depth);
  await done;
  const best = {};
  for (const l of lines) {
    const m = l.match(/multipv (\d+) score (cp|mate) (-?\d+).* pv (\S+)/);
    if (m) best[m[1]] = { uci: m[4], score: m[2] === 'cp' ? +m[3] / 100 : m[3] > 0 ? 1000 - m[3] : -1000 - m[3] };
  }
  return Object.values(best).map(({ uci, score }) => {
    const move = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    game.undo();
    return { san: move.san, score };
  });
}
(async () => {
  send('uci'); send('setoption name MultiPV value 60'); send('isready');
  for (const trap of TRAPS.filter((t) => !process.argv[4] || process.argv[4].split(',').includes(t.id))) {
    console.log('\n' + trap.name);
    const before = T.positionAt(trap, trap.turn);
    const options = await evaluate(before);
    const slip = options.find((o) => o.san === trap.moves[trap.turn]);
    const better = options.find((o) => o.san === trap.decline.moves[0]);
    console.log(`  opponent: best ${options[0].san} ${options[0].score}, mistake ${slip.san} ${slip.score}, better reply ${better.san} ${better.score}`);
    for (let ply = 0; ply < trap.moves.length; ply++) {
      if (!T.isMine(trap, ply)) continue;
      const list = await evaluate(T.positionAt(trap, ply));
      const mine = list.find((o) => o.san === trap.moves[ply]);
      const close = list.filter((o) => o !== mine && o.score >= mine.score - 0.8);
      const wrong = Object.keys(trap.wrong[ply] || {}).map((s) => `${s} ${list.find((o) => o.san === s).score}`);
      if (ply > trap.turn || wrong.length) console.log(`  ply ${ply} ${mine.san} ${mine.score}` + (ply > trap.turn ? ` | close: ${close.map((o) => `${o.san} ${o.score}`).join(', ') || 'none'}` : '') + (wrong.length ? ` | noted wrong: ${wrong.join(', ')}` : ''));
    }
  }
  send('quit'); engine.kill();
})();
