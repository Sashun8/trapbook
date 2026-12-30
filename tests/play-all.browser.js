/* Paste into the browser console on the app page. Plays all ten traps through
   the real board (pointer events), one wrong move each, and lists the endings. */
(async () => {
  const board = document.getElementById('board'), log = (window.__log = []);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const tap = (sq) => {
    const r = board.querySelector(`[data-sq="${sq}"]`).getBoundingClientRect();
    for (const type of ['pointerdown', 'pointerup']) board.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }));
  };
  board.setPointerCapture = () => {};
  const turn = async () => { for (let i = 0; i < 80 && !board.querySelector('.mine'); i++) await sleep(100); };
  const click = (text) => [...document.querySelectorAll('#actions button')].find((b) => b.textContent === text)?.click();
  for (const trap of TRAPS) {
    [...document.querySelectorAll('#list button')].find((b) => b.textContent.includes(trap.name)).click();
    click('Play from memory');
    let reason = '';
    for (let ply = 0; ply < trap.moves.length; ply++) {
      if (!Trainer.isMine(trap, ply)) continue;
      await turn();
      const game = Trainer.positionAt(trap, ply);
      if (ply > trap.turn && !reason) {
        const bad = game.moves({ verbose: true }).find((m) => Trainer.judge(trap, ply, m.san).kind === 'wrong' && !m.promotion);
        tap(bad.from); tap(bad.to); await sleep(60);
        reason = document.getElementById('say').textContent;
        await turn();
      }
      const m = game.move(trap.moves[ply]);
      tap(m.from); tap(m.to);
      if (m.promotion) board.querySelector('.promo [aria-label="Promote to ' + Trainer.NAME[m.promotion] + '"]').click();
      await sleep(60);
    }
    await sleep(300);
    const shown = [...board.querySelectorAll('.pc:not(.gone)')].length;
    const real = Trainer.positionAt(trap, trap.moves.length).board().flat().filter(Boolean).length;
    log.push(`${trap.name} | ${reason} | ${document.getElementById('say').textContent} | pieces ${shown}/${real}`);
  }
  log.push('finished');
})();
