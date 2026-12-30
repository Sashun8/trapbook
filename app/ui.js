/* Page code: draws the board, takes moves, runs a trap in two passes
   (learn with arrows, then play it from memory) and saves the schedule. */
(function () {
  const { Trainer: T, TRAPS } = window;
  const $ = (id) => document.getElementById(id);
  const STORE = 'trapbook.v1';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const WORD = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

  let cards = load();
  let trap, mode, ply, view, clean, tries, picked, busy, run = 0, crossed, finished, altEnd;
  const squares = {};       // square name -> button
  let pieces = new Map();   // square name -> element

  function load() {
    try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; }
  }
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(cards)); } catch { /* private window: progress lasts until the tab closes */ }
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, reduced ? Math.min(ms, 250) : ms));

  /* ---------- board ---------- */
  const flip = () => trap.side === 'b';
  function spot(sq) {
    const f = sq.charCodeAt(0) - 97, r = +sq[1] - 1;
    return flip() ? { x: 7 - f, y: r } : { x: f, y: 7 - r };
  }
  const put = (el, sq) => { const { x, y } = spot(sq); el.style.transform = `translate(${x * 100}%, ${y * 100}%)`; };

  function buildBoard() {
    const board = $('board');
    board.replaceChildren();
    pieces = new Map();
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const f = flip() ? 7 - x : x, r = flip() ? y : 7 - y;
      const sq = 'abcdefgh'[f] + (r + 1);
      const b = document.createElement('button');
      b.className = 'sq' + ((f + r) % 2 === 0 ? ' dark' : '');
      b.style.left = x * 12.5 + '%'; b.style.top = y * 12.5 + '%';
      b.dataset.sq = sq; b.tabIndex = x === 0 && y === 7 ? 0 : -1;
      if (y === 7) b.insertAdjacentHTML('beforeend', `<i class="f" aria-hidden="true">${sq[0]}</i>`);
      if (x === 0) b.insertAdjacentHTML('beforeend', `<i class="r" aria-hidden="true">${sq[1]}</i>`);
      squares[sq] = b;
      board.append(b);
    }
  }

  function makePiece(color, type, sq) {
    const el = document.createElement('div');
    el.className = 'pc';
    el.dataset.kind = color + type;
    el.innerHTML = `<img src="pieces/${color}${type}.svg" alt="" draggable="false">`;
    put(el, sq);
    $('board').append(el);
    return el;
  }

  // Move the pieces to match a position. Pieces that did not move stay as they are.
  function draw(game, move) {
    if (move && pieces.has(move.from)) {
      const el = pieces.get(move.from);
      pieces.delete(move.from);
      const hit = pieces.get(move.to);
      if (hit) { hit.classList.add('gone'); setTimeout(() => hit.remove(), 200); }
      pieces.set(move.to, el);
      put(el, move.to);
    }
    const seen = new Set();
    for (const row of game.board()) for (const cell of row) {
      if (!cell) continue;
      seen.add(cell.square);
      const el = pieces.get(cell.square), kind = cell.color + cell.type;
      if (el && el.dataset.kind === kind) { put(el, cell.square); continue; }
      if (el) el.remove();
      pieces.set(cell.square, makePiece(cell.color, cell.type, cell.square));
    }
    for (const [sq, el] of pieces) if (!seen.has(sq)) { el.remove(); pieces.delete(sq); }
    marks(game, move);
  }

  function marks(game, last) {
    const inCheck = game.inCheck() ? game.findPiece({ type: 'k', color: game.turn() })[0] : null;
    const mine = !finished && !busy && game.turn() === trap.side;
    for (const [sq, b] of Object.entries(squares)) {
      const p = game.get(sq);
      b.classList.toggle('last', !!last && (last.from === sq || last.to === sq));
      b.classList.toggle('check', sq === inCheck);
      b.classList.toggle('mine', mine && !!p && p.color === trap.side);
      b.classList.remove('sel', 'to', 'full');
      b.setAttribute('aria-label', p ? `${sq}, ${p.color === 'w' ? 'white' : 'black'} ${WORD[p.type]}` : sq);
    }
  }

  function arrow(from, to) {
    clearArrow();
    if (!from) return;
    const a = spot(from), b = spot(to);
    const x1 = a.x * 12.5 + 6.25, y1 = a.y * 12.5 + 6.25, x2 = b.x * 12.5 + 6.25, y2 = b.y * 12.5 + 6.25;
    const len = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / len, uy = (y2 - y1) / len;
    const tx = x2 - ux * 1.5, ty = y2 - uy * 1.5, bx = tx - ux * 4, by = ty - uy * 4;
    $('board').insertAdjacentHTML('beforeend',
      `<svg class="arrow" viewBox="0 0 100 100" aria-hidden="true"><line x1="${x1 + ux * 3}" y1="${y1 + uy * 3}" x2="${bx}" y2="${by}"/>` +
      `<path d="M${tx} ${ty}L${bx - uy * 2.1} ${by + ux * 2.1}L${bx + uy * 2.1} ${by - ux * 2.1}Z"/></svg>`);
  }
  const clearArrow = () => $('board').querySelectorAll('.arrow').forEach((e) => e.remove());

  /* ---------- words ---------- */
  function say(lead, text, tone) {
    const p = $('say');
    p.className = tone || '';
    p.replaceChildren();
    if (lead) { const b = document.createElement('b'); b.textContent = lead; p.append(b, ' '); }
    p.append(text || '');
  }
  function buttons(...list) {
    $('actions').replaceChildren(...list.map(([label, fn, main]) => {
      const b = document.createElement('button');
      b.textContent = label; b.onclick = fn; if (main) b.className = 'main';
      return b;
    }));
  }

  function drawList() {
    const now = Date.now();
    const due = TRAPS.filter((t) => cards[t.id] && cards[t.id].due <= now).length;
    const fresh = TRAPS.filter((t) => !cards[t.id]).length;
    const parts = [];
    if (due) parts.push(`${due} due`);
    if (fresh) parts.push(`${fresh} new`);
    $('tally').textContent = parts.join(', ') || 'Nothing due right now';
    $('list').replaceChildren(...TRAPS.map((t) => {
      const li = document.createElement('li'), b = document.createElement('button');
      const label = T.dueLabel(cards[t.id], now);
      b.innerHTML = '<span class="dot"></span><span class="nm"></span><span class="st"></span>';
      b.children[0].classList.toggle('b', t.side === 'b');
      b.children[1].textContent = t.name;
      b.children[2].textContent = label;
      b.children[2].classList.toggle('now', /due/i.test(label));
      b.setAttribute('aria-label', `${t.name}, you play ${t.side === 'w' ? 'White' : 'Black'}. ${label}.`);
      if (t === trap) b.setAttribute('aria-current', 'true');
      b.onclick = () => { start(t); scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' }); };
      li.append(b);
      return li;
    }));
  }

  function drawSheet() {
    const rows = [];
    const line = altEnd ? [...trap.moves.slice(0, -1), altEnd.san] : trap.moves;
    const shown = finished ? line.length : ply;
    const total = Math.ceil(trap.moves.length / 2);
    for (let n = 0; n < total; n++) {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${n + 1}</td><td></td><td></td>`;
      for (const k of [0, 1]) {
        const i = n * 2 + k, td = tr.children[k + 1];
        if (crossed[i] && crossed[i].length) {
          const box = document.createElement('div');
          for (const san of crossed[i]) { const s = document.createElement('s'); s.textContent = san; box.append(s); }
          td.append(box);
        }
        const label = line[i] + (i === trap.turn ? '?' : '');
        if (i >= shown) continue;
        if (finished) {
          const b = document.createElement('button');
          b.textContent = label;
          if (view === i + 1) b.setAttribute('aria-current', 'true');
          b.onclick = () => look(i + 1);
          td.append(b);
        } else {
          const b = document.createElement('b'); b.textContent = label; td.append(b);
        }
      }
      rows.push(tr);
    }
    $('moves').replaceChildren(...rows);
  }

  /* ---------- a run through one trap ---------- */
  function start(t, how) {
    run++;
    trap = t; ply = 0; view = 0; clean = true; tries = 0; picked = null; busy = false; finished = false; altEnd = null; crossed = {};
    mode = how || (cards[t.id] ? 'recall' : 'learn');
    $('name').textContent = t.name;
    $('sub').textContent = t.idea;
    $('opening').textContent = t.opening;
    $('side').textContent = t.side === 'w' ? 'White' : 'Black';
    $('result').textContent = t.result;
    $('note').textContent = '';
    buildBoard();
    draw(T.positionAt(t, 0), null);
    drawList(); drawSheet();
    next(true);
  }

  async function next(first) {
    const id = run;
    if (ply >= trap.moves.length) return finish();
    if (T.isMine(trap, ply)) return prompt(first);
    busy = true;
    const slip = ply === trap.turn;
    buttons();
    await wait(first ? 500 : 750);
    if (id !== run) return;
    const game = T.positionAt(trap, ply);
    const move = game.move(trap.moves[ply]);
    ply++; busy = false; tries = 0;
    draw(game, move); drawSheet();
    prompt(false, slip);
  }

  function prompt(first, slip) {
    const game = T.positionAt(trap, ply);
    marks(game, lastMove());
    if (mode === 'learn') {
      const m = game.move(trap.moves[ply]);
      arrow(m.from, m.to);
      const verb = m.promotion ? `Push to ${m.to} and choose a ${WORD[m.promotion]}.` : `Play ${m.san}.`;
      say(slip ? `That is the mistake. ${verb}` : verb, trap.why[ply]);
      buttons(['Play from memory', () => start(trap, 'recall')]);
    } else {
      if (slip) say('There is the mistake.', 'Punish it.');
      else if (first || ply < 2) say('Your move.', 'From memory, no arrows.');
      // Otherwise the reason for your last move stays up.
      buttons(['Hint', hint]);
    }
  }

  function lastMove() {
    if (!ply) return null;
    return T.positionAt(trap, ply - 1).move(trap.moves[ply - 1]);
  }

  function hint() {
    clean = false;
    const m = T.positionAt(trap, ply).move(trap.moves[ply]);
    if (tries++ === 0) {
      say('Hint.', trap.aim[ply] || `The ${WORD[m.piece]} on ${m.from} moves.`);
      squares[m.from].classList.add('sel');
    } else {
      say('Hint.', `Play ${m.san}.`);
      arrow(m.from, m.to);
    }
  }

  async function attempt(from, to, promotion, dragged) {
    const id = run;
    const verdict = T.judge(trap, ply, { from, to, promotion });
    unpick();
    if (!verdict) { put(pieces.get(from), from); return; }
    const game = T.positionAt(trap, ply);
    const move = game.move(verdict.move.san);
    clearArrow();
    busy = true;
    if (verdict.kind === 'right' || verdict.kind === 'mate') {
      ply++; tries = 0;
      if (verdict.kind === 'mate') altEnd = move;
      draw(game, move); drawSheet();
      say(`${move.san}.`, verdict.text);
      buttons();
      if (ply >= trap.moves.length || altEnd) return finish(verdict.text);
      return next();
    }
    // Wrong: let the move stand for a moment, then take it back.
    if (verdict.kind === 'wrong') { clean = false; tries++; }
    (crossed[ply] = crossed[ply] || []);
    if (verdict.kind === 'wrong' && !crossed[ply].includes(move.san)) crossed[ply].push(move.san);
    draw(game, move); drawSheet();
    say(`${move.san}.`, verdict.text, verdict.kind === 'wrong' ? 'bad' : '');
    await wait(750);
    if (id !== run) return;
    busy = false;
    const back = T.positionAt(trap, ply);
    draw(back, { from: move.to, to: move.from });
    marks(back, lastMove());
    if (mode === 'learn' || tries >= 3) {
      const m = back.move(trap.moves[ply]);
      arrow(m.from, m.to);
    }
  }

  function finish(text) {
    finished = true; busy = false;
    const game = T.positionAt(trap, trap.moves.length - 1);
    view = trap.moves.length;
    marks(altEnd ? (game.move(altEnd.san), game) : T.positionAt(trap, trap.moves.length), altEnd || lastMove());
    const better = trap.decline;
    const no = Math.floor(trap.turn / 2) + 1, dots = trap.turn % 2 ? '…' : '.';
    $('note').replaceChildren(Object.assign(document.createElement('b'), { textContent: `Better was ${no}${dots}${better.moves[0]}. ` }), better.text);
    const why = text || trap.why[trap.moves.length - 1];
    if (mode === 'learn') {
      say(`${trap.result}.`, why, 'done');
      buttons(['Now from memory', () => start(trap, 'recall'), true]);
    } else {
      cards[trap.id] = T.review(cards[trap.id], clean, Date.now());
      save();
      const when = T.dueLabel(cards[trap.id], Date.now()).toLowerCase();
      say(`${trap.result}.`, `${why} ${clean ? `No mistakes, so it comes back ${when}.` : `It comes back ${when}.`}`, 'done');
      const up = T.queue(TRAPS.filter((t) => t !== trap), cards, Date.now())[0];
      buttons(['Again', () => start(trap, 'recall')], ['Next trap', () => start(up), true]);
    }
    drawList(); drawSheet();
  }

  // Step through the finished game from the score sheet.
  function look(to) {
    view = to;
    const line = altEnd ? [...trap.moves.slice(0, -1), altEnd.san] : trap.moves;
    const game = new T.Chess();
    let m = null;
    for (let i = 0; i < to; i++) m = game.move(line[i]);
    draw(game, m); drawSheet();
    const i = to - 1;
    say(`${line[i]}.`, i === trap.turn ? 'This is the mistake.' : T.isMine(trap, i) ? (altEnd && to === line.length ? 'Checkmate.' : trap.why[i]) : '');
  }

  /* ---------- input: tap, drag or keyboard ---------- */
  function pick(sq) {
    unpick();
    const moves = T.positionAt(trap, ply).moves({ square: sq, verbose: true });
    picked = sq;
    squares[sq].classList.add('sel');
    for (const m of moves) squares[m.to].classList.add('to', ...(m.captured ? ['full'] : []));
  }
  function unpick() {
    picked = null;
    for (const b of Object.values(squares)) b.classList.remove('sel', 'to', 'full');
    $('board').querySelectorAll('.promo').forEach((e) => e.remove());
  }
  const mineAt = (sq) => squares[sq] && squares[sq].classList.contains('mine');

  function tryMove(from, to) {
    const options = T.positionAt(trap, ply).moves({ square: from, verbose: true }).filter((m) => m.to === to);
    if (!options.length) { put(pieces.get(from), from); return false; }
    if (options.length > 1) { choose(from, to); return true; }
    attempt(from, to);
    return true;
  }

  function choose(from, to) {
    put(pieces.get(from), to);
    const { x, y } = spot(to), box = document.createElement('div');
    box.className = 'promo';
    box.style.left = x * 12.5 + '%';
    box.style[y === 0 ? 'top' : 'bottom'] = 0;
    for (const p of ['q', 'n', 'r', 'b']) {
      const b = document.createElement('button');
      b.setAttribute('aria-label', `Promote to ${WORD[p]}`);
      b.innerHTML = `<img src="pieces/${trap.side}${p}.svg" alt="">`;
      b.onclick = (e) => { e.stopPropagation(); attempt(from, to, p); };
      box.append(b);
    }
    $('board').append(box);
    say('Promote.', 'Choose the piece.');
    box.firstChild.focus({ preventScroll: true });
  }

  let drag = null;
  const board = $('board');
  const squareAt = (e) => {
    const r = board.getBoundingClientRect();
    const x = Math.floor((e.clientX - r.left) / r.width * 8), y = Math.floor((e.clientY - r.top) / r.height * 8);
    if (x < 0 || y < 0 || x > 7 || y > 7) return null;
    return flip() ? 'abcdefgh'[7 - x] + (y + 1) : 'abcdefgh'[x] + (8 - y);
  };
  board.addEventListener('pointerdown', (e) => {
    if (e.button || busy || finished || e.target.closest('.promo')) return;
    if (board.querySelector('.promo')) { const back = picked; unpick(); draw(T.positionAt(trap, ply), null); marks(T.positionAt(trap, ply), lastMove()); if (back) return; }
    const sq = squareAt(e);
    if (picked && sq && sq !== picked && !mineAt(sq)) { const from = picked; if (!tryMove(from, sq)) unpick(); return; }
    if (!mineAt(sq)) return;
    const again = picked === sq;
    pick(sq);
    drag = { sq, again, x: e.clientX, y: e.clientY, moved: false };
    board.setPointerCapture(e.pointerId);
  });
  board.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
    drag.moved = true;
    const el = pieces.get(drag.sq), r = board.getBoundingClientRect(), s = r.width / 8;
    el.classList.add('drag');
    el.style.transform = `translate(${e.clientX - r.left - s / 2}px, ${e.clientY - r.top - s / 2}px)`;
  });
  const drop = (e) => {
    if (!drag) return;
    const d = drag; drag = null;
    const el = pieces.get(d.sq);
    if (el) el.classList.remove('drag');
    if (!d.moved) { if (d.again) unpick(); return; }
    const to = e.type === 'pointerup' ? squareAt(e) : null;
    if (!to || to === d.sq || !tryMove(d.sq, to)) { put(el, d.sq); if (to !== d.sq) unpick(); }
  };
  board.addEventListener('pointerup', drop);
  board.addEventListener('pointercancel', drop);

  board.addEventListener('keydown', (e) => {
    const b = e.target.closest('.sq');
    if (!b) return;
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (step) {
      e.preventDefault();
      const all = [...board.querySelectorAll('.sq')], i = all.indexOf(b);
      const x = Math.min(7, Math.max(0, i % 8 + step[0])), y = Math.min(7, Math.max(0, Math.floor(i / 8) + step[1]));
      b.tabIndex = -1; all[y * 8 + x].tabIndex = 0; all[y * 8 + x].focus();
    } else if (e.key === 'Escape') unpick();
    else if ((e.key === 'Enter' || e.key === ' ') && !busy && !finished) {
      e.preventDefault();
      const sq = b.dataset.sq;
      if (picked && sq !== picked && !mineAt(sq)) { const from = picked; if (!tryMove(from, sq)) unpick(); }
      else if (picked === sq) unpick();
      else if (mineAt(sq)) pick(sq);
    }
  });

  start(T.queue(TRAPS, cards, Date.now())[0]);
  setInterval(drawList, 30000);
})();
