import { possession } from './possession.mjs';
import { initialMode, route, navigate } from './navigation.mjs';
import { fixture, solve } from './solver.mjs';

const byId = id => document.getElementById(id);
const practice = byId('practice');
const traits = document.querySelectorAll('input[name="trait"]');
const buttons = document.querySelectorAll('[data-action]');
const reveals = document.querySelectorAll('[data-reveal]');
const court = document.querySelector('.court');
const explanation = byId('explanation');
const cinema = byId('cinema');
const percent = value => Math.round(value * 100) + '%';
const points = value => value.toFixed(2);
const range = (low, high, format) =>
  low === high ? format(low) : format(low) + '–' + format(high);
let choice = null;

function svg(tag, attributes, text = '') {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  element.textContent = text;
  return element;
}

function drawBoard({ players, score, clock }) {
  byId('clock').textContent = clock.toFixed(1);
  byId('our-score').textContent = score[0];
  byId('their-score').textContent = score[1];

  for (const { id, name, x, y, team, role } of players) {
    const token = svg('g', { transform: `translate(${x} ${y})`, class: team });
    token.append(svg('title', {}, `#${id} ${name} · ${role}`));
    if (id === 7) token.append(svg('circle', { r: 39, class: 'halo' }));
    token.append(svg('circle', { r: 29 }), svg('text', { y: 10 }, id));
    if ([7, 11, 32].includes(id)) {
      const label = id === 7 ? 'YOU' : name.split(' ')[1];
      token.append(svg('rect', { x: -33, y: 40, width: 66, height: 29, rx: 7 }),
        svg('text', { y: 61, class: 'caption' }, label));
    }
    byId('players').append(token);
  }
}

function explain(result, finishChance) {
  const { finish, kick, crossover, recommendation } = result;
  const threshold = percent(crossover);
  const tie = recommendation === 'tie';
  const depends = recommendation === 'depends';

  if (tie || depends) {
    byId('verdict').textContent = tie ? 'Both reads are equal' : 'It depends · Both reads are close';
    byId('reason').textContent = (choice ? 'Your read is defensible. ' : '') +
      (tie ? `At ${threshold}, both plays return ${points(kick)} expected points.`
        : `The ${finishChance} range spans the ${threshold} break-even point. Finish above it, kick out below it.`);
    return;
  }

  const preferFinish = recommendation === 'finish';
  const label = preferFinish ? 'Finish' : 'Kick out';
  const edge = preferFinish ? finish.low - kick : kick - finish.high;
  const feedback = !choice ? '' : choice === recommendation
    ? 'You picked the higher-value read. ' : 'Your choice has lower expected value. ';
  byId('verdict').textContent = `${label} leads by ${points(edge)} pts`;
  byId('reason').textContent = feedback + (preferFinish
    ? `At ${finishChance}, your finish beats the ${threshold} needed to match Lin’s three.`
    : `You need ${threshold} at the rim to match Lin’s three. Against Vale, you’re at ${finishChance}.`);
}

function showPrompt() {
  byId('finish-detail').textContent = 'Take on Vale for two';
  byId('kick-detail').textContent = 'Find Lin for a corner three';
  byId('verdict').textContent = 'Read the help';
  byId('reason').textContent =
    'How much trouble will Vale give you at the rim? Choose a play to reveal both values and the math.';
  // Clear the last attempt in the cards and the shared help dialog.
  for (const id of ['finish-value', 'kick-value', 'finish-equation', 'kick-equation', 'break-even']) {
    byId(id).textContent = '';
  }
}

function showValues(trait) {
  const result = solve(possession(trait));
  const { finish, kick, crossover } = result;
  const chance = range(...fixture.finish[trait], percent);
  const finishValue = range(finish.low, finish.high, points);
  byId('finish-value').textContent = finishValue;
  byId('kick-value').textContent = points(kick);
  byId('finish-detail').textContent = `2 pts · ${chance} make`;
  byId('kick-detail').textContent = `3 pts · ${percent(1 - fixture.pass)} turnover risk`;

  explain(result, chance);

  byId('finish-equation').textContent = `${chance} make × 2 = ${finishValue} pts`;
  byId('kick-equation').textContent =
    `${percent(fixture.pass)} pass completion × ${percent(fixture.catchMake)} make given a catch × 3 = ${points(kick)} pts`;
  byId('break-even').textContent =
    `The reads tie at ${points(kick)} ÷ 2 = ${percent(crossover)} finishing. The uncertain setting tests a range of possible make rates without assuming which is most likely.`;
}

function render() {
  const trait = document.querySelector('input[name="trait"]:checked');
  const waiting = practice.checked && !choice;
  const locked = practice.checked && !!choice;
  byId('instructions').textContent = practice.checked
    ? 'Your first pick locks in your read and reveals both values. Choose Try again to repeat the matchup, or change Vale’s rim protection for a fresh attempt. The spacing, score and clock stay fixed.'
    : 'Pick a read, then change only Vale’s rim protection. Your choice stays selected. The other five players, spacing, score and clock stay fixed.';
  byId('read-title').textContent = locked ? 'Your read' : 'Choose your read';
  byId('summary-label').textContent = waiting ? 'Practice' : 'Solver read';
  byId('retry').hidden = !locked;
  for (const element of reveals) element.hidden = waiting;
  for (const button of buttons) {
    button.setAttribute('aria-pressed', String(choice === button.dataset.action));
    button.setAttribute('aria-disabled', String(locked));
  }
  court.dataset.choice = choice ?? '';
  if (waiting) showPrompt();
  else showValues(trait.value);

  const mode = practice.checked ? 'Practice' : 'Compare';
  byId('matchup').textContent = `${mode} · ${trait.value} rim protection`;
  byId('call').textContent = waiting ? 'Drive or kick?' : byId('verdict').textContent;
  byId('quick-finish').textContent = byId('finish-value').textContent;
  byId('quick-kick').textContent = byId('kick-value').textContent;
  byId('review').hidden = !choice;
}

for (const input of document.querySelectorAll('input[name="mode"], input[name="trait"]')) {
  input.addEventListener('change', () => {
    if (input.name === 'mode') {
      const url = route();
      url.searchParams.set('mode',practice.checked ? 'practice' : 'compare');
      navigate(url);
    }
    if (practice.checked) choice = null;
    render();
  });
}
for (const button of buttons) {
  button.addEventListener('click', () => {
    if (practice.checked && choice) return;
    choice = button.dataset.action;
    render();
    if (!cinema.open) byId('reason').scrollIntoView({ block: 'nearest' });
  });
}
byId('review').addEventListener('click', () => cinema.close('review'));

byId('retry').addEventListener('click', () => {
  choice = null;
  render();
  buttons[0].focus();
});
byId('reset').addEventListener('click', () => {
  traits[0].checked = true;
  choice = null;
  render();
});
for (const id of ['help', 'math']) {
  byId(id).addEventListener('click', () => explanation.showModal());
}

const mode = initialMode();
byId(mode === 'practice' ? 'practice' : 'compare').checked = true;
drawBoard(possession('strong'));
render();
