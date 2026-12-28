// The scoreboard can run all afternoon. Keep a fixed number of spots for
// the optional chart, and keep the full-run totals separately.
export const chartLimit = 40;

export function createChart() {
  return { recent: [], streak: 0, best: 0, threes: 0, madeThrees: 0 };
}

export function recordAttempt(chart, spot, made, timing) {
  chart.streak = made ? chart.streak + 1 : 0;
  chart.best = Math.max(chart.best, chart.streak);
  if (spot.value === 3) {
    chart.threes++;
    if (made) chart.madeThrees++;
  }
  if (chart.recent.length === chartLimit) chart.recent.shift();
  chart.recent.push({ ...spot, made, timing });
}

// A run only lives in this page. Visiting the board or the timed game
// can pause it, including a pass or rebound in flight. Keyboard and
// pointer state always belong to the current view.
export function practiceRuns() {
  const saved = new Map();
  return {
    keep(game, pivot, high, clean) {
      if (game?.practice) saved.set(game.trait, { game, pivot, high, clean });
    },
    has(trait) { return saved.has(trait); },
    take(trait) {
      const session = saved.get(trait);
      saved.delete(trait);
      return session;
    },
  };
}

export function showChart(panel, game) {
  const { shots, made } = game.practice;
  const { recent, best, threes, madeThrees } = game.chart;
  panel.toggleAttribute('data-long',shots>=100);
  const write = (key, value) => { panel.querySelector('#'+key).textContent = value; };
  const slash = shots>=100 ? '/' : ' / ';
  write('shot-total', made+slash+shots);
  write('shooting-rate', shots ? Math.round(100*made/shots)+'%' : '—');
  write('three-total', madeThrees+slash+threes);
  write('best-run', best);
  write('chart-range', shots>chartLimit ? 'Last '+chartLimit : 'This run');
  const last = recent.at(-1);
  write('last-shot', last ? 'Last shot · '+last.timing : 'Take your first shot');
  const marks = panel.querySelector('#shot-marks');
  marks.replaceChildren();
  // One unit is one metre. The basket sits 1.66 m in from the baseline.
  for (const shot of recent) {
    const mark = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    mark.setAttribute('href', shot.made ? '#make' : '#miss');
    mark.setAttribute('x', shot.x);
    mark.setAttribute('y', -shot.y);
    marks.append(mark);
  }
  const highlight = panel.querySelector('#last-marker');
  highlight.style.display = last ? '' : 'none';
  if (last) {
    highlight.setAttribute('cx',last.x);
    highlight.setAttribute('cy',-last.y);
  }
}
