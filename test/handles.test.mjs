import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { animate } from '../public/animation.mjs';
import { radius } from '../public/ball.mjs';
import { createGame, step, shoot, dunk, pass, crossover, canHandle, handles, incoming } from '../public/game.mjs';
import { attack } from '../public/pickup-ai.mjs';
import { rim } from '../public/dunk.mjs';

const rig=JSON.parse(readFileSync(new URL('../public/rig.json',import.meta.url)));
const duel=(blue=7,red=4)=>createGame('strong',{mode:'1x1',duel:[blue,red]});
const player=g=>g.players.find(p=>p.id===g.owner);
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,`${x} differs from ${y}`);
function until(g,ok,input={},timeout=7) {
  const end=g.time+timeout;
  while (!ok(g) && g.time<end && g.phase!=='over') step(g,input);
  assert.ok(ok(g),'Stopped in '+g.phase+' at '+g.time+' with #'+g.owner);
}
function local(g) {
  const p=player(g), c=Math.cos(p.angle),s=Math.sin(p.angle);
  const x=g.ball.x-p.x,y=g.ball.y-p.y;
  return {x:x*c-y*s,y:x*s+y*c};
}

test('each dribble has its own floor contact, hand and change of direction',()=>{
  const results={};
  for (const move of handles) {
    const g=duel(),p=player(g);
    const x=p.x,y=p.y;
    assert.ok(crossover(g,move));
    const {gather,duration}=g.cross;
    step(g,{},gather+duration*.48);
    near(g.ball.z,radius);
    assert.equal(g.bounces,1);
    const contact=local(g);
    assert.ok(animate(rig,g).every(Number.isFinite));
    until(g,g=>!g.cross);
    assert.equal(p.action,'dribble');
    assert.equal(g.bounces,move==='double' ? 2 : 1);
    assert.equal(g.crosses,move==='double' ? 2 : ['hesi','inout'].includes(move) ? 0 : 1);
    assert.equal(p.hand,g.crosses===1 ? -1 : 1);
    assert.ok(p.hand*local(g).x>.29);
    results[move]={x:p.x-x,y:p.y-y,contact};
  }
  assert.ok(results.cross.x<-.6 && results.cross.contact.y>.6);
  assert.ok(Math.hypot(results.legs.contact.x,results.legs.contact.y)<.075);
  assert.ok(results.wrap.contact.y<-.6 && results.wrap.y>.32);
  assert.ok(results.snatch.x<-.5 && results.snatch.y<-.7);
  assert.ok(results.inout.x>.52 && results.inout.contact.x>.15);
  assert.ok(results.hesi.contact.x>.38 && results.hesi.y>.14);
  assert.ok(results.double.x>.12);
});

test('a between-the-legs bounce passes between planted shoes on either hand',()=>{
  for (const id of [7,11,22]) for (const hand of [-1,1]) {
    const g=duel(id),p=player(g);
    if (hand<0) {
      crossover(g);
      step(g,{},.77);
    }
    const drive={x:.43,y:.72,sprint:true};
    step(g,drive,.34);
    assert.ok(crossover(g,'legs'));
    const {gather,duration}=g.cross;
    step(g,drive,gather+.48*duration);
    const {left,right}=p.motion;
    assert.ok(left.contact && right.contact);
    near(g.ball.z,radius);
    const c=Math.cos(p.angle),s=Math.sin(p.angle);
    for (const foot of [left,right]) {
      const x=foot.x-g.ball.x,y=foot.y-g.ball.y;
      const side=foot===left ? -1 : 1;
      assert.ok(side*(x*c-y*s)>.21);
      assert.ok(-side*hand*(x*s+y*c)>.12);
    }
    step(g,drive,.04);
    near(p.motion.left.x,left.x);
    near(p.motion.right.y,right.y);
    until(g,g=>!g.cross,drive);
    assert.equal(p.hand,-hand);
  }
});

test('same-hand fakes mirror, the hesitation slows a sprint and a snatch makes space',()=>{
  for (const id of [7,11,22]) for (const left of [false,true]) {
    const g=duel(id);
    if (left) {
      crossover(g);
      step(g,{},.77);
    }
    const p=player(g),hand=left ? -1 : 1;
    assert.equal(p.hand,hand);
    const x=p.x;
    assert.ok(crossover(g,'inout'));
    until(g,g=>!g.cross);
    assert.equal(p.hand,hand);
    assert.ok((p.x-x)*hand>.28);
    assert.ok(animate(rig,g).every(Number.isFinite));
  }
  const g=duel(),runner={x:-1,sprint:true};
  step(g,runner,.51);
  const p=player(g);
  assert.ok(-p.vx>5);
  crossover(g,'hesi');
  step(g,runner,.25);
  assert.ok(-p.vx<2);
  step(g,runner,.53);
  assert.ok(-p.vx>4.5);
  const retreat=duel(),still=duel();
  crossover(retreat,'snatch');
  for (const s of [retreat,still]) step(s,{},.49);
  assert.ok(retreat.range>still.range+.73);
  assert.ok(retreat.coverage<still.coverage-.21);
});

test('a double takes two bounces, one extra tap only, and can be shot out of',()=>{
  const g=duel();
  assert.ok(crossover(g));
  assert.equal(crossover(g),false);
  step(g,{},.089);
  assert.ok(crossover(g,'double'));
  assert.equal(crossover(g,'double'),false);
  step(g,{},.36);
  assert.equal(player(g).hand,-1);
  assert.ok(g.cross.second);
  const stop=structuredClone(g);
  assert.ok(shoot(stop,true));
  assert.equal(stop.cross,null);
  assert.equal(player(stop).hand,-1);
  step(g,{},.32);
  assert.equal(g.crosses,2);
  assert.equal(g.bounces,2);
  assert.equal(player(g).hand,1);
  assert.equal(g.cross,null);
});

test('buffer one move on a rising bounce and let a pass take priority',()=>{
  const g=createGame('strong',{mode:'3x3'});
  assert.equal(crossover(g,'unknown'),false);
  assert.ok(crossover(g,'hesi'));
  assert.equal(canHandle(g,'wrap'),false);
  until(g,g=>player(g).progress>=.51);
  assert.ok(canHandle(g,'wrap'));
  assert.ok(crossover(g,'wrap'));
  assert.equal(crossover(g,'inout'),false);
  const outlet=structuredClone(g);
  assert.ok(pass(outlet,11));
  until(outlet,g=>g.phase==='live');
  assert.equal(outlet.owner,11);
  assert.equal(outlet.cross,null);
  until(g,g=>g.cross?.move==='wrap');
  until(g,g=>!g.cross);
  assert.equal(player(g).hand,-1);
});

test('a wrap finishes behind the hips before the pass, jumper or dunk',()=>{
  for (const type of ['pass','shot','dunk']) {
    const g=createGame('strong',{mode:'3x3',finisher:type==='dunk' ? 7 : null});
    assert.ok(crossover(g,'wrap'));
    step(g,{},g.cross.gather+.32*g.cross.duration);
    assert.ok(local(g).y<-.34);
    if (type==='pass') {
      assert.ok(pass(g,11));
      assert.ok(incoming(g));
      assert.ok(shoot(g,true));
    } else if (type==='shot') {
      assert.ok(shoot(g,true));
      step(g,{},.15);
      near(g.meter,.15/.8);
    } else assert.ok(dunk(g,'Tomahawk'));
    assert.equal(pass(g,22),false);
    assert.equal(g.cross.after.type,type);
    until(g,g=>g.phase==='gather');
    if (type==='pass') {
      assert.equal(g.owner,11);
      near(g.meter,0);
    }
    if (type==='shot') {
      step(g,{},.496-g.meter*.8);
      assert.ok(shoot(g,false));
      until(g,g=>g.phase==='shot');
      assert.equal(g.timing,'Green');
    }
    if (type==='dunk') {
      assert.equal(g.dunk,'Tomahawk');
      assert.equal(player(g).finishHand,-1);
    }
  }
});

test('a quick release during a wrap is not lost and cannot turn into a held jumper',()=>{
  const g=duel();
  crossover(g,'wrap');
  shoot(g,true);
  step(g,{},.051);
  shoot(g,false);
  assert.ok(g.released);
  until(g,g=>g.phase==='shot');
  assert.equal(g.timing,'Early');
  assert.equal(g.flight.made,false);
});

function guardMiss(opponent,shots) {
  const g=duel(7,opponent);
  g.match.stats[opponent].shots=shots;
  shoot(g,true);
  step(g,{},.496);
  shoot(g,false);
  until(g,g=>g.owner===opponent);
  until(g,g=>g.phase==='gather',{guard:true});
  assert.equal(crossover(g,'inout'),false);
  shoot(g,true);
  until(g,g=>g.phase==='shot',{guard:true});
  shoot(g,false);
  assert.equal(g.flight.made,false);
  return g;
}

test('boxing out Bell can win inside position, a board and a mandatory clear',()=>{
  const g=guardMiss(15,5);
  const chase=structuredClone(g);
  until(chase,g=>g.phase==='live',{guard:true});
  assert.equal(chase.owner,15);
  let sealed=0;
  while (g.phase==='shot' && g.flight.elapsed-g.flight.duration<.35) {
    const p=g.players[0],x=p.x,y=p.y;
    step(g,{guard:true,box:true});
    assert.ok(Math.hypot(p.x-x,p.y-y)<.09);
    if (p.seal>.25) {
      sealed++;
      assert.ok(p.boxing && !p.jump);
      const q=g.players[1],a=p.motion.heading;
      assert.ok((p.x-q.x)*Math.sin(a)+(p.y-q.y)*Math.cos(a)>0);
      assert.ok(Math.hypot(p.x-q.x,p.y-q.y)>1);
    }
  }
  assert.ok(sealed>18);
  until(g,g=>g.phase==='live');
  assert.equal(g.owner,7);
  assert.equal(g.match.stats[7].boards,1);
  assert.equal(g.match.stats[15].boards,0);
  assert.equal(g.match.clear,true);
  assert.equal(shoot(g,true),false);
  assert.ok(g.players.every(p=>!p.boxing && !p.seal));
});

test('holding Box out without position cannot take a rebound away from the shooter',()=>{
  const g=guardMiss(4,3);
  until(g,g=>g.phase==='live',{box:true,guard:true});
  assert.equal(g.owner,4);
  assert.equal(g.match.stats[4].boards,1);
  assert.equal(g.match.stats[7].boards,0);
  assert.equal(g.match.clear,false);
});

test('the computer reads pressure before choosing a protected switch or retreat',()=>{
  const g=duel(),p=g.players[1];
  g.owner=p.id;
  g.match.stats[p.id].shots=2;
  const h=g.players[0];
  Object.assign(p,{x:0,y:-6,hand:1});
  Object.assign(h,{x:.18,y:-4.98});
  g.time=1;
  g.range=4.34;
  g.match.attack={start:0,pull:3.8,side:-1};
  assert.equal(attack(g,p,rim).cross,'snatch');
  g.match.attack={start:0,pull:0,side:-1};
  assert.equal(attack(g,p,rim).cross,'wrap');
  g.match.attack={start:0,pull:0,side:1};
  assert.equal(attack(g,p,rim).cross,'double');
  h.y=-4.14;
  g.match.attack={start:0,pull:3.8,side:1};
  assert.equal(attack(g,p,rim).cross,'hesi');
  g.match.attack={start:0,pull:3.8,side:-1};
  assert.equal(attack(g,p,rim).cross,'legs');
});

test('the two guards in 21 peel away from a rebounder between them',()=>{
  for (const dir of [-1,1]) {
    const g=createGame('strong',{mode:'21'});
    g.match.clear=true;
    for (const [id,x,y] of [[7,-.79,-2.63],[4,-.17,-3.65],[15,-1.73,-3.41]]) {
      Object.assign(g.players.find(q=>q.id===id),{x:x*dir,y});
    }
    step(g,{y:-1,sprint:true},.28);
    assert.ok(dir*g.players.find(q=>q.id===4).vx>0);
    assert.ok(dir*g.players.find(q=>q.id===15).vx<0);
    until(g,g=>!g.match.clear,{y:-1,sprint:true},1.95);
    assert.equal(g.owner,7);
    assert.equal(g.shotValue,2);
  }
});

test('3×3 returns every miss to the shooter in the same unlimited session',()=>{
  const g=createGame('strong',{mode:'3x3'});
  const {players,ball,practice,chart}=g;
  for (let i=0;i<18;i++) {
    if (i%3===0) {
      pass(g,g.owner===7 ? 11 : g.owner===11 ? 22 : 7);
      until(g,g=>g.phase==='live');
    }
    const owner=g.owner;
    assert.ok(crossover(g,handles[i%handles.length]));
    step(g,{y:1,sprint:true},.267);
    assert.ok(shoot(g,true));
    step(g,{},.298);
    shoot(g,false);
    until(g,g=>g.phase==='shot');
    assert.equal(g.flight.made,false);
    until(g,g=>g.phase==='live',{box:true});
    assert.equal(g.owner,owner);
    assert.equal(g.clock,null);
    assert.equal(g.players,players);
    assert.equal(g.ball,ball);
    assert.equal(g.practice,practice);
    assert.equal(g.chart,chart);
    assert.equal(g.practice.shots,i+1);
    assert.equal(g.practice.made,0);
  }
});
