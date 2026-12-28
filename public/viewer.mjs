import { possession } from './possession.mjs';
import { createRenderer } from './renderer.mjs';
import { animate } from './animation.mjs';
import { setupPlay } from './play.mjs';
import { initialMode } from './navigation.mjs';
import { loadCourt } from './assets.mjs';

const stage = document.querySelector('.stage');
const diagram = stage.querySelector('.court');
const scene = stage.querySelector('.scene');
const canvas = document.querySelector('#park');
const menu = document.querySelector('#angle');
const tools = stage.querySelector('.view-tools');
const switchView = document.querySelector('#diagram');
const cinema = document.querySelector('#cinema');
const expand = document.querySelector('#expand');
const board = document.querySelector('.board');
const players = possession('strong').players;
// Position zero gets the ball handler's ring, regardless of roster order.
players.sort((a, b) => Number(b.id === 7) - Number(a.id === 7));
const positions = players.map(p => [(p.x - 400) / 50, (22 - p.y) / 50]);
const [coleX, coleY] = positions[0];
const [linX, linY] = positions[players.findIndex(p => p.id === 11)];

// eye, aim and horizontal half-width at a distance of one metre
const angles = {
  wide:   [2.3, -15.4, 4.55, .25, -4.8, 1.86, .78],
  drive:  [1.37, -8.63, 1.89, -.84, -2.05, 1.60, .85],
  corner: [-8.65, -9.1, 2.65, -1.65, -3.35, 1.35, .97],
  high:   [.01, -8.1, 16, 0, -5.75, .35, .575],
};
const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
let view = angles.wide;
let yaw = 0;
let pitch = 0;
let draw;
let rig;
const arena = document.querySelector('#arena');

function camera(aspect) {
  const [x,y,z,tx,ty,tz,size] = view;
  const azimuth = Math.atan2(tx-x, ty-y) + yaw;
  const distance = Math.hypot(tx-x, ty-y, tz-z);
  const tilt = clamp(Math.asin((z-tz)/distance) + pitch, .025, 1.54);
  const s = Math.sin(azimuth), c = Math.cos(azimuth);
  const h = Math.sin(tilt), v = Math.cos(tilt);
  const forward = [s*v,c*v,-h], right = [c,-s,0], up = [s*h,c*h,v];
  const eye = [tx,ty,tz].map((p,i) => p - distance*forward[i]);
  const w = size * Math.max(1, aspect/1.35);
  return { eye, forward, right, up, span: [w,w/aspect] };
}

const tags = players.flatMap((p,i) => {
  if (![7,11,32].includes(p.id)) return [];
  const label = document.createElement('span');
  label.textContent = p.id === 7 ? 'YOU' : p.name.split(' ')[1];
  label.className = p.id === 7 ? 'me' : p.id === 32 ? 'helper' : '';
  stage.querySelector('.tags').append(label);
  return [{ label, point: [...positions[i], p.id === 7 ? -.27 : 2.12] }];
});

function overlay({ eye, forward, right, up, span }, width, height) {
  const project = point => {
    const p = point.map((x,i) => x-eye[i]);
    const dot = axis => axis.reduce((sum,n,i) => sum + n*p[i], 0);
    const depth = dot(forward);
    return [width/2 * (1 + dot(right)/depth/span[0]), height/2 * (1 - dot(up)/depth/span[1])];
  };
  const placed = [];
  for (const { label, point } of tags) {
    const [x,y] = project(point);
    const crowded = placed.some(([u,v]) => Math.abs(x-u) < 52 && Math.abs(y-v) < 26);
    label.hidden = crowded || x < 24 || x > width-24 || y < 24 || y > height-36;
    if (!label.hidden) placed.push([x,y]);
    label.style.left = x+'px';
    label.style.top = y+'px';
  }
  // Project the chosen route into each camera without simulating an outcome.
  const choice = diagram.dataset.choice;
  const shot = document.querySelector('#shot-path');
  const pass = document.querySelector('#pass-path');
  // Offsets from the players' feet to the ball and the receiver's hands.
  const start = project([coleX+.3825, coleY+.4087, .933]);
  shot.setAttribute('d', choice === 'finish' ?
    'M'+start+' Q'+project([1.37,-3.18,3.98])+' '+project([0,-1.66,3.09]) : '');
  pass.setAttribute('d', choice === 'kick' ?
    'M'+start+' Q'+project([-2.4,-3.94,2.38])+' '+project([linX+.44,linY-.2,1.52]) : '');
}

function paint() {
  if (arena.open || scene.hidden || !draw) return;
  const { clientWidth: w, clientHeight: h } = canvas;
  if (!w || !h) return;
  // Supersample small courts, with a pixel budget for expanded screens.
  const ratio = Math.min(2, Math.sqrt(2300000/(w*h)));
  const width = Math.round(w*ratio), height = Math.round(h*ratio);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const lens = camera(w/h);
  draw(lens);
  overlay(lens,w,h);
}

let animation;
function changeAngle(name, animate = true) {
  cancelAnimationFrame(animation);
  menu.value = name;
  const next = angles[name];
  const start = performance.now(), from = view, dx = yaw, dy = pitch;
  const instant = !animate || matchMedia('(prefers-reduced-motion: reduce)').matches;
  function step(now) {
    const t = instant ? 1 : clamp((now-start)/650, 0, 1);
    const f = t*t*(3-2*t);
    yaw = dx*(1-f);
    pitch = dy*(1-f);
    view = from.map((a,i) => a+(next[i]-a)*f);
    paint();
    if (t < 1) animation = requestAnimationFrame(step);
  }
  step(start);
}

function orbit(x,y) {
  cancelAnimationFrame(animation);
  menu.value = 'custom';
  yaw = clamp(yaw+x, -.67, .67);
  pitch = clamp(pitch+y, -.4, .65);
  paint();
}

let drag;
canvas.addEventListener('pointerdown', e => {
  if (!e.isPrimary || e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  drag = e;
});
canvas.addEventListener('pointermove', e => {
  if (!drag || drag.pointerId !== e.pointerId) return;
  orbit((e.clientX-drag.clientX)/canvas.clientWidth*2, (e.clientY-drag.clientY)/canvas.clientHeight);
  drag = e;
});
canvas.addEventListener('lostpointercapture', () => { drag = null; });
canvas.addEventListener('keydown', e => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const keys = { ArrowLeft: [-.09,0], ArrowRight: [.09,0], ArrowUp: [0,.08], ArrowDown: [0,-.08] };
  if (e.key === 'Home') changeAngle('wide');
  else if (Object.hasOwn(keys,e.key)) orbit(...keys[e.key]);
  else return;
  e.preventDefault();
});
menu.addEventListener('change', () => changeAngle(menu.value));

function set3D(active) {
  scene.hidden = !active;
  diagram.toggleAttribute('hidden', active);
  menu.parentElement.hidden = !active;
  switchView.textContent = active ? 'Diagram' : '3D court';
  paint();
}
let preferDiagram = false;
switchView.addEventListener('click', () => {
  preferDiagram = !scene.hidden;
  set3D(!preferDiagram);
});
document.querySelector('#reset').addEventListener('click', () => changeAngle('wide', false));
expand.addEventListener('click', () => {
  if (cinema.open) return cinema.close();
  cinema.returnValue = '';
  cinema.append(stage);
  cinema.showModal();
  expand.ariaLabel = expand.title = 'Close expanded court';
  (scene.hidden ? expand : canvas).focus();
});
cinema.addEventListener('close', () => {
  board.append(stage);
  expand.ariaLabel = expand.title = 'Expand court';
  if (cinema.returnValue === 'review') {
    document.querySelector('#math').focus({ preventScroll: true });
    document.querySelector('.analysis').scrollIntoView({ block: 'nearest' });
  } else {
    (tools.hidden ? document.querySelector('#reset') : expand).focus({ preventScroll: true });
  }
});

function fallback() {
  draw = null;
  if (arena.open) return;
  if (cinema.open) cinema.close();
  set3D(false);
  tools.hidden = true;
}

const mode = initialMode();
const direct = mode==='play' || mode==='3x3';
const opening = document.querySelector('#opening');
const skip = document.querySelector('#use-map');
const transfer = new AbortController();
if (!direct) opening.hidden = true;

async function start() {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
  if (!gl) return;
  const [data, manifest, heads, transfers] = await loadCourt(transfer.signal);
  if (transfer.signal.aborted) return;
  rig = manifest;
  const load = () => {
    draw = createRenderer(gl, data, positions, rig, heads, transfers);
    // A direct game link moves the same canvas to the arena immediately.
    // Avoid allocating a board-sized multisample target for a single frame.
    if (!arena.open && (!direct || opening.hidden)) set3D(!preferDiagram);
    tools.hidden = false;
  };
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    fallback();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    try { load(); } catch { fallback(); }
  });
  load();
  new ResizeObserver(paint).observe(stage);
  new MutationObserver(paint).observe(diagram, { attributes: true, attributeFilter: ['data-choice'] });
}
// A slow or interrupted transfer must not strand the player on the
// loading screen. The map uses the same controls and simulation.
const bypass = new Promise(resolve => {
  skip.onclick = () => {
    transfer.abort();
    resolve();
  };
});
const delayed = setTimeout(() => { skip.hidden = false; }, 2500);
const initialized = Promise.race([start(),bypass]).catch(error => {
  fallback();
  console.warn('Using the court diagram.', error);
}).finally(() => clearTimeout(delayed));

setupPlay({
  initialized,
  available() { return !!draw; },
  playerScale(id) { return rig.players[id].scale; },
  enter() {
    cancelAnimationFrame(animation);
    document.querySelector('#game-world').append(stage);
    set3D(true);
    canvas.tabIndex = -1;
    canvas.title = '';
    canvas.removeAttribute('aria-describedby');
    stage.querySelector('#camera-help').hidden = true;
  },
  render(lens, game, width, height) {
    if (!draw) return false;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    try {
      draw(lens, game, animate(rig, game));
      return true;
    } catch (error) {
      console.warn('Switching to the overhead game.', error);
      fallback();
      return false;
    }
  },
  leave() {
    board.append(stage);
    canvas.tabIndex = 0;
    canvas.title = 'Drag or use arrow keys to orbit';
    canvas.setAttribute('aria-describedby','court-desc camera-help');
    stage.querySelector('#camera-help').hidden = false;
    tools.hidden = !draw;
    set3D(!!draw && !preferDiagram);
  },
});
