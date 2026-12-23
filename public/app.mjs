import { possession } from './possession.mjs';
import { fixture, solve } from './solver.mjs';

const byId = id => document.getElementById(id);
const traits = document.querySelectorAll('input[name="trait"]');
const buttons = document.querySelectorAll('[data-action]');
const court = document.querySelector('.court');
const explanation = byId('explanation');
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

function render() {
  const trait = document.querySelector('input[name="trait"]:checked').value;
  const result = solve(possession(trait));
  const { finish, kick, crossover } = result;
  const chance = range(...fixture.finish[trait], percent);
  const finishValue = range(finish.low, finish.high, points);
  byId('finish-value').textContent = finishValue;
  byId('kick-value').textContent = points(kick);
  byId('finish-detail').textContent = `2 pts · ${chance} make`;
  byId('kick-detail').textContent = `3 pts · ${percent(1 - fixture.pass)} turnover risk`;

  for (const button of buttons) {
    button.setAttribute('aria-pressed', String(choice === button.dataset.action));
  }
  court.dataset.choice = choice ?? '';
  explain(result, chance);

  byId('finish-equation').textContent = `${chance} make × 2 = ${finishValue} pts`;
  byId('kick-equation').textContent =
    `${percent(fixture.pass)} pass completion × ${percent(fixture.catchMake)} make given a catch × 3 = ${points(kick)} pts`;
  byId('break-even').textContent =
    `The reads tie at ${points(kick)} ÷ 2 = ${percent(crossover)} finishing. The uncertain setting tests a range of possible make rates without assuming which is most likely.`;
}

for (const input of traits) input.addEventListener('change', render);
for (const button of buttons) {
  button.addEventListener('click', () => {
    choice = button.dataset.action;
    render();
    byId('reason').scrollIntoView({ block: 'nearest' });
  });
}

byId('reset').addEventListener('click', () => {
  traits[0].checked = true;
  choice = null;
  render();
});
for (const id of ['help', 'math']) {
  byId(id).addEventListener('click', () => explanation.showModal());
}

drawBoard(possession('strong'));
render();
