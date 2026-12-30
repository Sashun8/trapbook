/* Trap logic with no page code in it: judging a move, explaining a wrong one,
   and deciding which trap comes back when. Runs in the browser and in Node. */
(function (root) {
  const isNode = typeof module !== 'undefined';
  const ChessGame = isNode ? require('./vendor/chess.js').Chess : root.exports.Chess;

  const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  const MINUTE = 60 * 1000;
  const DAY = 24 * 60 * MINUTE;
  // Box 0 is "missed last time". Each clean solve moves a trap one box up.
  const INTERVALS = [10 * MINUTE, DAY, 3 * DAY, 7 * DAY, 16 * DAY, 35 * DAY];

  const isMine = (trap, ply) => (ply % 2 === 0 ? 'w' : 'b') === trap.side;

  function positionAt(trap, ply) {
    const game = new ChessGame();
    for (let i = 0; i < ply; i++) game.move(trap.moves[i]);
    return game;
  }

  // Material from White's side, in pawns.
  function material(game) {
    let sum = 0;
    for (const row of game.board()) for (const sq of row) if (sq) sum += (sq.color === 'w' ? 1 : -1) * VALUE[sq.type];
    return sum;
  }

  // What the side to move wins by trading on one square, if it may stop any time.
  function exchange(game, square) {
    const takes = game.moves({ verbose: true }).filter((m) => m.to === square && m.captured);
    if (!takes.length) return 0;
    takes.sort((a, b) => VALUE[a.piece] - VALUE[b.piece]);
    const take = takes[0];
    game.move(take);
    const net = VALUE[take.captured] - exchange(game, square);
    game.undo();
    return Math.max(0, net);
  }

  // The best single capture for the side to move, after recaptures.
  function bestCapture(game) {
    let best = { net: 0, move: null };
    for (const m of game.moves({ verbose: true })) {
      if (!m.captured) continue;
      game.move(m);
      const net = VALUE[m.captured] - exchange(game, m.to);
      game.undo();
      if (net > best.net) best = { net, move: m };
    }
    return best;
  }

  const mateInOne = (game) => game.moves().find((san) => san.endsWith('#'));

  function explain(trap, ply, move) {
    const own = trap.wrong[ply] && trap.wrong[ply][move.san];
    if (own) return own;

    const before = positionAt(trap, ply);
    if (mateInOne(before)) return 'There is checkmate in one here, and that is not it.';
    before.move(move.san);

    const mate = mateInOne(before);
    if (mate) return `That allows ${mate}, checkmate.`;

    const loss = bestCapture(before);
    const gained = move.captured ? VALUE[move.captured] : 0;
    if (loss.move && loss.net - gained >= 2) {
      return `That loses your ${NAME[loss.move.captured]} on ${loss.move.to} to ${loss.move.san}.`;
    }
    if (trap.aim[ply]) return trap.aim[ply];
    const need = positionAt(trap, ply).move(trap.moves[ply]);
    return need.piece === move.piece
      ? `Right kind of piece, wrong move for this trap.`
      : `Not this trap. The line needs your ${NAME[need.piece]} here.`;
  }

  /* kind: 'right' (the line), 'mate' (a different checkmate, counts as solved),
     'also' (just as good, no mark against you), 'wrong', or null if illegal. */
  function judge(trap, ply, attempt) {
    const game = positionAt(trap, ply);
    let move;
    try { move = game.move(attempt); } catch { return null; }
    if (move.san === trap.moves[ply]) return { kind: 'right', move, text: trap.why[ply] };
    if (game.isCheckmate()) return { kind: 'mate', move, text: 'Also checkmate. Either move ends it.' };
    if (trap.also && trap.also[ply] && trap.also[ply].includes(move.san)) {
      return { kind: 'also', move, text: 'Also winning, so no mark against you. The trap has a sharper move.' };
    }
    return { kind: 'wrong', move, text: explain(trap, ply, move) };
  }

  function review(card, clean, now) {
    const old = card || { box: 0, misses: 0, runs: 0 };
    const box = clean ? Math.min(old.box + 1, INTERVALS.length - 1) : 0;
    return { box, misses: old.misses + (clean ? 0 : 1), runs: old.runs + 1, missed: !clean, due: now + INTERVALS[box] };
  }

  // Missed and due first, then other due traps, then new ones, then whatever is next.
  function queue(traps, cards, now) {
    const rank = (t) => {
      const c = cards[t.id];
      if (!c) return 2;
      if (c.due > now) return 3;
      return c.missed ? 0 : 1;
    };
    return traps.map((t, i) => ({ t, i, r: rank(t), due: cards[t.id] ? cards[t.id].due : 0 }))
      .sort((a, b) => a.r - b.r || a.due - b.due || a.i - b.i)
      .map((x) => x.t);
  }

  function dueLabel(card, now) {
    if (!card) return 'New';
    const left = card.due - now;
    if (left <= 0) return card.missed ? 'Missed, due' : 'Due';
    if (left < 60 * MINUTE) return `In ${Math.ceil(left / MINUTE)} min`;
    if (left < DAY) return `In ${Math.ceil(left / (60 * MINUTE))} h`;
    const days = Math.round(left / DAY);
    return days === 1 ? 'Tomorrow' : `In ${days} days`;
  }

  const api = { Chess: ChessGame, VALUE, NAME, INTERVALS, isMine, positionAt, material, exchange, bestCapture, explain, judge, review, queue, dueLabel };
  if (isNode) module.exports = api; else root.Trainer = api;
})(typeof window !== 'undefined' ? window : globalThis);
