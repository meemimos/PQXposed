import test from 'node:test';
import assert from 'node:assert/strict';
import { shareLabel, ringFill } from '../portfolio.js';

test('shareLabel never rounds a non-zero share to 0% or 100%', () => {
  assert.equal(shareLabel(1858, 137.4e9), '<0.01%');
  assert.equal(shareLabel(137.4e9 - 1858, 137.4e9), '>99.99%');
  assert.equal(shareLabel(0.5, 100), '0.5%');
  assert.equal(shareLabel(25, 100), '25%');
  assert.equal(shareLabel(0, 100), '0%');
  assert.equal(shareLabel(100, 100), '100%');
  assert.equal(shareLabel(0, 0), '0%');
});

test('ringFill keeps a visible sliver for tiny exposed value', () => {
  assert.equal(ringFill(1858, 137.4e9), 2);
  assert.equal(ringFill(1, 0), 100);
  assert.equal(ringFill(0, 5), 0);
  assert.equal(ringFill(50, 50), 50);
});
