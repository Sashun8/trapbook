const { test } = require('node:test');
const assert = require('node:assert/strict');
const T = require('../app/trainer.js');
const traps = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
const NOW = 1_800_000_000_000, MIN = 60_000, DAY = 1440 * MIN;

test('a missed trap comes back in ten minutes, a clean one tomorrow', () => {
  assert.equal(T.review(null, false, NOW).due - NOW, 10 * MIN);
  assert.equal(T.review(null, true, NOW).due - NOW, DAY);
});

test('clean solves stretch the gap and one miss resets it', () => {
  let c = null, last = 0;
  for (let i = 0; i < 5; i++) {
    c = T.review(c, true, NOW);
    assert.ok(c.due - NOW > last); last = c.due - NOW;
  }
  assert.equal(T.review(c, true, NOW).due - NOW, last, 'stops at the longest gap');
  c = T.review(c, false, NOW);
  assert.equal(c.due - NOW, 10 * MIN);
  assert.equal(c.misses, 1);
});

test('queue: missed and due, then due, then new, then later', () => {
  const cards = {
    a: { due: NOW + DAY, missed: false },
    c: { due: NOW - 5 * DAY, missed: false },
    d: { due: NOW - MIN, missed: true },
  };
  assert.deepEqual(T.queue(traps, cards, NOW).map((t) => t.id), ['d', 'c', 'b', 'a']);
});

test('labels', () => {
  assert.equal(T.dueLabel(null, NOW), 'New');
  assert.equal(T.dueLabel({ due: NOW - 1, missed: true }, NOW), 'Missed, due');
  assert.equal(T.dueLabel({ due: NOW + 9.5 * MIN }, NOW), 'In 10 min');
  assert.equal(T.dueLabel({ due: NOW + DAY }, NOW), 'Tomorrow');
  assert.equal(T.dueLabel({ due: NOW + 7 * DAY }, NOW), 'In 7 days');
});
