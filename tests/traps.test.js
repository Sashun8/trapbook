// Run: node --test tests/*.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const TRAPS = require('../app/traps.js');
const T = require('../app/trainer.js');

const sign = (t) => (t.side === 'w' ? 1 : -1);
// Moves named in a sentence: pieces, castling, captures, promotions. Bare squares do not count.
const named = (text) => text.match(/\b(?:O-O(?:-O)?|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8](?:=[QRBN])?)[+#]?/g) || [];
const strip = (san) => san.replace(/[+#]/g, '');

test('ten different traps', () => {
  assert.equal(TRAPS.length, 10);
  assert.equal(new Set(TRAPS.map((t) => t.id)).size, 10);
});

for (const trap of TRAPS) {
  const at = (ply) => T.positionAt(trap, ply);

  test(`${trap.name}: every move is legal and written exactly`, () => {
    const game = new T.Chess();
    trap.moves.forEach((san, i) => assert.equal(game.move(san).san, san, `ply ${i}`));
    assert.ok(T.isMine(trap, trap.moves.length - 1), 'the trap side plays last');
    assert.ok(!T.isMine(trap, trap.turn), 'the mistake is the opponent’s');
  });

  test(`${trap.name}: the final position backs the claim`, () => {
    const end = at(trap.moves.length);
    if (trap.claim.type === 'mate') {
      assert.ok(end.isCheckmate());
      assert.equal(trap.result, `Checkmate on move ${Math.ceil(trap.moves.length / 2)}`);
    } else {
      // Net material after White's or Black's best capture in reply.
      const net = sign(trap) * T.material(end) - T.bestCapture(end).net;
      assert.equal(net, trap.claim.net);
      assert.ok(!end.moves().some((m) => m.endsWith('#')), 'no mate in reply');
      if (/queen/.test(trap.result)) {
        const me = trap.side, taken = [];
        const g = new T.Chess();
        trap.moves.forEach((san) => { const m = g.move(san); if (m.color === me && m.captured) taken.push(m.captured); });
        assert.ok(taken.includes('q'), 'a queen really was taken');
      }
    }
  });

  test(`${trap.name}: the better reply is legal`, () => {
    const game = at(trap.turn);
    assert.notEqual(trap.decline.moves[0], trap.moves[trap.turn]);
    trap.decline.moves.forEach((san) => assert.equal(game.move(san).san, san));
  });

  test(`${trap.name}: explanations fit the board`, () => {
    trap.moves.forEach((san, ply) => {
      if (T.isMine(trap, ply)) assert.ok(trap.why[ply], `why ${ply}`);
      else assert.ok(!trap.why[ply] && !trap.aim[ply] && !trap.wrong[ply], `ply ${ply} is not yours`);
      if (T.isMine(trap, ply) && ply > trap.turn) assert.ok(trap.aim[ply], `aim ${ply}`);
    });
    for (const [ply, set] of Object.entries(trap.wrong)) for (const [san, text] of Object.entries(set)) {
      const game = at(+ply);
      assert.notEqual(san, trap.moves[ply]);
      assert.equal(game.move(san).san, san);
      for (const next of named(text)) {
        const moved = game.move(next);
        assert.equal(strip(moved.san), strip(next), text);
      }
    }
    for (const [ply, list] of Object.entries(trap.also || {})) for (const san of list) {
      assert.equal(at(+ply).move(san).san, san);
      assert.notEqual(san, trap.moves[ply]);
    }
  });

  test(`${trap.name}: every legal wrong move gets one short reason`, () => {
    trap.moves.forEach((right, ply) => {
      if (!T.isMine(trap, ply)) return;
      for (const san of at(ply).moves()) {
        const verdict = T.judge(trap, ply, san);
        assert.equal(verdict.kind === 'right', san === right);
        assert.ok(verdict.text && verdict.text.length <= 110 && !verdict.text.includes('\n'), `${san}: ${verdict.text}`);
      }
    });
  });
}

const byId = (id) => TRAPS.find((t) => t.id === id);

test('Légal: the king has one move after Bxf7+', () => {
  const g = T.positionAt(byId('legal'), 11);
  assert.deepEqual(g.moves(), ['Ke7']);
});

test('Petrov: the queen falls after every reply to the check', () => {
  const g = T.positionAt(byId('petrov'), 9);
  for (const reply of g.moves()) {
    g.move(reply);
    assert.ok(g.moves({ verbose: true }).some((m) => m.captured === 'q'), reply);
    g.undo();
  }
});

test('Tennison: the queen falls after every reply to Bg6+', () => {
  const g = T.positionAt(byId('tennison'), 13);
  for (const reply of g.moves()) {
    g.move(reply);
    assert.ok(g.moves().some((m) => m.startsWith('Qxd8')), reply);
    g.undo();
  }
});

test('Elephant: only a queen block answers Bb4+', () => {
  assert.deepEqual(T.positionAt(byId('elephant'), 14).moves(), ['Qd2']);
});

test('Lasker: every king move loses the queen', () => {
  const g = T.positionAt(byId('lasker'), 16);
  for (const reply of g.moves()) {
    g.move(reply);
    assert.ok(g.moves({ verbose: true }).some((m) => m.captured === 'q'), reply);
    g.undo();
  }
});

test('Noah: the b3 bishop is lost after every reply', () => {
  const g = T.positionAt(byId('noah'), 22);
  for (const reply of g.moves()) {
    g.move(reply);
    // Either the bishop or something bigger can be won for a real gain.
    assert.ok(T.bestCapture(g).net >= 2, `${reply} ${T.bestCapture(g).net}`);
    g.undo();
  }
});

test('Fishing Pole: every reply to g3 allows mate in one', () => {
  const g = T.positionAt(byId('fishing'), 16);
  for (const reply of g.moves()) {
    g.move(reply);
    assert.ok(g.moves().some((m) => m.endsWith('#')), reply);
    g.undo();
  }
});

test('a different checkmate counts as solved', () => {
  assert.equal(T.judge(byId('fishing'), 17, 'Qh2#').kind, 'mate');
});
