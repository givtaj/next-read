import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture, solve } from '../public/solver.mjs';
import { possession as makePossession } from '../public/possession.mjs';

const possession = makePossession('strong');

function withBounds(low, high, overrides = {}) {
  return solve(possession, {
    ...fixture, finish: { ...fixture.finish, strong: [low, high] }, ...overrides,
  });
}

test('changing only rim protection flips the read at the same clock and positions', () => {
  const copy = structuredClone(possession);
  const helper = copy.players.find(player => player.rimProtection);
  assert.deepEqual(solve(copy), {
    finish: { low: 1, high: 1 }, kick: 1.08, crossover: 0.54, recommendation: 'kick',
  });
  helper.rimProtection = 'weak';
  assert.deepEqual(copy, makePossession('weak'));
  assert.deepEqual(solve(copy), {
    finish: { low: 1.2, high: 1.2 }, kick: 1.08, crossover: 0.54, recommendation: 'finish',
  });
  helper.rimProtection = 'uncertain';
  assert.deepEqual(copy, makePossession('uncertain'));
  assert.deepEqual(solve(copy), {
    finish: { low: 1, high: 1.2 }, kick: 1.08, crossover: 0.54, recommendation: 'depends',
  });
});

test('names and roster order do not affect the read', () => {
  const copy = structuredClone(possession);
  for (const player of copy.players) player.name = 'Anonymous';
  assert.deepEqual(solve(copy), solve(possession));
  copy.players.reverse();
  assert.deepEqual(solve(copy), solve(possession));
});

test('same inputs yield identical results without changing the inputs', () => {
  const copy = structuredClone(possession);
  const inputs = structuredClone(fixture);
  const result = solve(copy, inputs);
  assert.deepEqual(solve(copy, inputs), result);
  assert.deepEqual(copy, possession);
  assert.deepEqual(inputs, fixture);
});

test('tie at crossover handles floating-point error without hiding small edges', () => {
  assert.equal(withBounds(0.54, 0.54).recommendation, 'tie');
  assert.equal(withBounds(0.03, 0.03, { pass: 0.1, catchMake: 0.2 }).recommendation, 'tie');
  assert.equal(withBounds(0.5401, 0.5401).recommendation, 'finish');
});

test('ranges must lie strictly to one side of the crossover to favor one action', () => {
  assert.equal(withBounds(0.50, 0.54).recommendation, 'depends');
  assert.equal(withBounds(0.54, 0.55).recommendation, 'depends');
  assert.equal(withBounds(0.50, 0.53).recommendation, 'kick');
  assert.equal(withBounds(0.55, 0.60).recommendation, 'finish');
});

test('valid endpoint probabilities include impossible and certain events', () => {
  assert.equal(withBounds(0, 0, { pass: 0, catchMake: 1 }).recommendation, 'tie');
  assert.equal(withBounds(1, 1, { pass: 1, catchMake: 0 }).recommendation, 'finish');
  assert.deepEqual(withBounds(0, 1, { pass: 1, catchMake: 1 }), {
    finish: { low: 0, high: 2 }, kick: 3, crossover: 1.5, recommendation: 'kick',
  });
});

test('rejects invalid probabilities and malformed intervals', () => {
  for (const p of [-0.01, 1.01, Infinity, NaN, '0.5', null, undefined]) {
    assert.throws(() => withBounds(0, 1, { pass: p }), RangeError);
    assert.throws(() => withBounds(0, 1, { catchMake: p }), RangeError);
    assert.throws(() => withBounds(p, 1), RangeError);
    assert.throws(() => withBounds(0, p), RangeError);
  }
  assert.throws(() => withBounds(0.7, 0.3), /reversed/);
  for (const strong of [undefined, 0.5, [], [0.5], [0, 0.5, 1]]) {
    assert.throws(() => solve(possession, { ...fixture, finish: { strong } }), /two finish/);
  }
});

test('requires a single rim protector with a known trait', () => {
  assert.throws(() => solve({}), /array of players/);
  assert.throws(() => solve({ players: [] }), /exactly one/);
  assert.throws(() => solve(makePossession('toString')), /Unknown/);
  const copy = makePossession('weak');
  copy.players.find(player => !player.rimProtection).rimProtection = 'weak';
  assert.throws(() => solve(copy), /exactly one/);
});
