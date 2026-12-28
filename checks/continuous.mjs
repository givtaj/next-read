// Optional endurance run. Replay the same control stream with the same seed.
// The time limit on a return is a test assertion only. Practice has no timer.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, step, warmup, pass, targets, handles, crossover, shoot, incoming, callPlay, dunk } from '../public/game.mjs';
import { canDunk, finishes } from '../public/dunk.mjs';
import { chartLimit } from '../public/practice.mjs';
import { animate } from '../public/animation.mjs';

const rig = JSON.parse(readFileSync(new URL('../public/rig.json',import.meta.url)));
const count = Number(process.argv[2] ?? 1000);
const seed = Number(process.argv[3] ?? 62024);
assert.ok(Number.isSafeInteger(count) && count>0, 'Expected a positive shot count');
assert.ok(Number.isInteger(seed) && seed>=0 && seed<=0xffffffff, 'Expected a 32-bit unsigned seed');
const team=process.argv[4]==='team';
const dunks=process.argv[4]==='dunks';
const moves=process.argv[4]==='handles';
assert.ok(!process.argv[4] || team || dunks || moves,'Use team, dunks or handles');
let state = seed;
function random() {
  state = (Math.imul(state,1664525)+1013904223)>>>0;
  return state/2**32;
}

function move() {
  const angle=random()*Math.PI*2;
  const pace=random()<.4 ? random() : 1;
  return random()<.15 ? {} : {x:Math.cos(angle)*pace,y:Math.sin(angle)*pace,sprint:random()>.38};
}

const g=createGame('strong',{practice:true});
const {ball,players,practice}=g;
const stats={queued:0,selfRebounds:0,longestReturn:0};
const lineup=[...players];
if (dunks) for (const style of finishes) stats[style]=0;
if (moves) Object.assign(stats,{boxOuts:0,seals:0,passesOffMove:0,
  moves:Object.fromEntries(handles.map(name=>[name,0]))});
if (team || dunks || moves) Object.assign(stats,{picks:0,slips:0,cuts:0,set:0});
let frames=0,streak=0,best=0,threes=0,madeThrees=0;
function check() {
  assert.equal(g.ball,ball);
  assert.equal(g.players,players);
  assert.equal(g.practice,practice);
  assert.equal(g.clock,null);
  assert.notEqual(g.phase,'over');
  assert.ok(Number.isFinite(ball.x+ball.y+ball.z) && ball.z>=.121-1e-8);
  for (let i=0;i<lineup.length;i++) {
    const p=players[i];
    assert.equal(p,lineup[i]);
    assert.ok(Number.isFinite(p.x+p.y+p.vx+p.vy+p.motion.heading));
  }
  if (++frames%142===0) assert.ok(animate(rig,g).every(Number.isFinite));
}

// The optional "team" stream alternates between reading the floor
// and calling a teammate. All movement and passes use live controls.
function runPlay() {
  const wait=(seconds,input={})=>step(g,input,seconds,check);
  const h=players.find(p=>p.id===g.owner);
  if (g.range<4.96 || h.y> -3) {
    wait(.59+random()*.81,{x:-Math.sign(h.x)*random()*.68,y:-1,sprint:true});
  }
  if (g.play) callPlay(g,'screen');
  if (random()<.3) crossover(g);
  const pick=random()<.65;
  if (!callPlay(g,pick ? 'screen' : 'cut')) return;
  const {id,side,angle}=g.play;
  if (pick) {
    stats.picks++;
    if (random()<.23) {
      wait(.25+random()*.68);
      if (g.play && callPlay(g,'cut')) stats.slips++;
    } else {
      for (let i=0;i<460 && g.play && !g.play.set && ['approach','screen'].includes(g.play.role);i++) {
        step(g);
        check();
      }
      if (g.play?.set) stats.set++;
      if (g.play && random()<.09) callPlay(g,'screen');
      wait(random()*.57);
      const dir=random()<.21 ? -side : side;
      const along=random()*.91;
      const x=Math.sin(angle),y=Math.cos(angle);
      wait(.19+random()*.58,{x:dir*y+along*x,y:along*y-dir*x,sprint:true});
      wait(.13+random()*.9,{x,y,sprint:true});
    }
  } else {
    stats.cuts++;
    wait(.24+random()*1.34);
  }
  if (random()<.83) {
    const target=random()<.8 ? id : targets(g).find(q=>q!==id);
    throwTo(target);
  }
}

function throwTo(id) {
  assert.ok(pass(g,id));
  const queue=random()<.38;
  for (let i=0;i<336 && (g.phase==='pass' || g.cross?.after);i++) {
    step(g);
    check();
    if (queue && incoming(g) && !g.shootOnCatch) {
      assert.ok(shoot(g,true));
      stats.queued++;
    }
  }
  assert.equal(g.phase,queue ? 'gather' : 'live');
  assert.equal(g.owner,id);
}

function prepare() {
  if (g.phase==='gather') return;
  step(g,move(),random()*.71);
  if (team && random()<.8 || dunks && random()<.24 || moves && random()<.19) runPlay();
  else if (random()<.39) throwTo(targets(g)[random()<.5 ? 0 : 1]);
  if (g.phase==='gather') return;
  if (moves) {
    for (let i=0;i<3;i++) {
      const kind=handles[Math.floor(random()*handles.length)];
      if (crossover(g,kind)) stats.moves[kind]++;
      step(g,move(),random()*.91,check);
      if (random()<.16) {
        stats.passesOffMove+=Number(!!g.cross);
        throwTo(targets(g)[random()<.5 ? 0 : 1]);
        if (g.phase==='gather') return;
      }
      if (random()<.46) break;
    }
  } else if (random()<.72) crossover(g);
  const p=players.find(q=>q.id===g.owner);
  if (dunks && random()<.83) {
    const range=.12+random()*2.33;
    const targetX=(random()-.5)*Math.min(range,.66);
    const sprint=random()<.89;
    for (let i=0;i<296 && (!canDunk(g) || g.range>range);i++) {
      step(g,{x:targetX-p.x,y:-1.84-p.y,sprint},1/120,check);
    }
    if (canDunk(g)) {
      if (random()<.26) crossover(g);
      const style=finishes[random()<.5 ? 0 : 1];
      assert.ok(dunk(g,style));
      stats[style]++;
      return;
    }
  }
  if (random()<.23) {
    for (let i=0;i<243 && g.range>1.3;i++) step(g,{x:-p.x,y:-1.84-p.y,sprint:true});
  } else step(g,move(),random()*.72);
  assert.ok(shoot(g,true));
}

function attempt(n) {
  prepare();
  assert.ok(g.phase==='gather' || g.cross?.after?.type==='shot');
  if (!g.dunk) {
    const choice=random();
    const delay=g.range<1.65 && choice<.67 ? .067 :
      choice<.43 ? .496 : choice<.73 ? .19+random()*.135 : .642+random()*.242;
    step(g,{},delay);
    if (g.phase==='gather' || g.cross?.after) assert.ok(shoot(g,false));
  }
  const start=g.time, shooter=g.owner, makes=practice.made;
  const queue=n<count && random()<.256;
  let input=move(),self=false,timing;
  const box=moves && random()<.81;
  let boxing=false,sealed=false;
  for (let i=0;i<760;i++) {
    if (i%54===0) input=move();
    if (box) input.box=true;
    step(g,input);
    check();
    if (box) {
      const p=players.find(q=>q.id===shooter);
      if (p.boxing) boxing=true;
      if (p.seal>.25) sealed=true;
    }
    if (g.timing) timing=g.timing;
    if (g.phase==='return' && g.board.id===shooter) self=true;
    if (queue && incoming(g) && !g.shootOnCatch) {
      assert.ok(shoot(g,true));
      stats.queued++;
    }
    if (g.phase==='live' && !g.cross?.after || g.phase==='gather' && !g.released) break;
  }
  assert.equal(g.phase,queue ? 'gather' : 'live',`Seed ${seed}, shot ${n}, phase ${g.phase}`);
  assert.equal(g.owner,shooter);
  assert.equal(g.board,null);
  assert.equal(g.result,'');
  assert.equal(practice.shots,n);
  const hit=timing==='Green' || timing==='Layup' || finishes.includes(timing);
  assert.equal(practice.made,makes+Number(hit));
  const {chart}=g;
  assert.equal(chart.recent.length,Math.min(n,chartLimit));
  const last=chart.recent.at(-1);
  assert.ok(Number.isFinite(last.x+last.y));
  assert.ok(last.value===2 || last.value===3);
  assert.equal(last.made,hit);
  assert.equal(last.timing,timing);
  streak=hit ? streak+1 : 0;
  best=Math.max(best,streak);
  if (last.value===3) {
    threes++;
    if (hit) madeThrees++;
  }
  assert.equal(chart.streak,streak);
  assert.equal(chart.best,best);
  assert.equal(chart.threes,threes);
  assert.equal(chart.madeThrees,madeThrees);
  if (boxing) stats.boxOuts++;
  if (sealed) stats.seals++;
  if (self) stats.selfRebounds++;
  stats.longestReturn=Math.max(stats.longestReturn,g.time-start);
}

warmup(g,1.43);
for (let n=1;n<=count;n++) attempt(n);
console.log('PASS', {seed,...practice,...stats,passes:g.passes,crosses:g.crosses,
  seconds:g.time,phase:g.phase,clock:g.clock,spots:g.chart.recent.length,threes,madeThrees,best});
