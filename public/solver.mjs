// Hand-picked demonstration probabilities for one frozen possession.
// Each finish interval is [minimum, maximum] make probability at the rim.
export const fixture = Object.freeze({
  pass: 0.90,
  catchMake: 0.40,
  finish: Object.freeze({
    strong: Object.freeze([0.50, 0.50]),
    weak: Object.freeze([0.60, 0.60]),
    uncertain: Object.freeze([0.50, 0.60]),
  }),
});

function probability(value, label) {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`${label} must be a finite probability between 0 and 1`);
  }
  return value;
}

function compare(a, b) {
  // Allow for floating-point multiplication error, never round to display precision.
  const tolerance = 4 * Number.EPSILON * Math.max(a, b);
  return Math.abs(a - b) <= tolerance ? 0 : Math.sign(a - b);
}

function recommend(low, high, kick) {
  if (compare(low, kick) > 0) return 'finish';
  if (compare(high, kick) < 0) return 'kick';
  return low === high ? 'tie' : 'depends';
}

// Only the help defender's trait varies. Names, positions and clock are context.
export function solve(possession, inputs = fixture) {
  const players = possession?.players;
  if (!Array.isArray(players)) throw new TypeError('Expected an array of players');
  const helpers = players.filter(player => Object.hasOwn(player, 'rimProtection'));
  if (helpers.length !== 1) throw new TypeError('Expected exactly one rim protector');
  const { rimProtection } = helpers[0];
  if (typeof rimProtection !== 'string' || !Object.hasOwn(fixture.finish, rimProtection)) {
    throw new TypeError('Unknown rim protection trait');
  }

  const pass = probability(inputs.pass, 'Pass completion');
  const catchMake = probability(inputs.catchMake, 'Make given catch');
  const interval = inputs.finish?.[rimProtection];
  if (!Array.isArray(interval) || interval.length !== 2) {
    throw new TypeError('Expected two finish probability bounds');
  }
  const low = 2 * probability(interval[0], 'Minimum finish');
  const high = 2 * probability(interval[1], 'Maximum finish');
  if (low > high) throw new RangeError('Finish probability bounds are reversed');

  // A failed pass or missed shot ends the possession with zero points.
  const kick = pass * catchMake * 3;
  return {
    finish: { low, high },
    kick,
    crossover: kick / 2,
    recommendation: recommend(low, high, kick),
  };
}
