import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, step, shoot, dunk, crossover, targets, warmup } from '../public/game.mjs';
import { flare, tide, stoppedAtRim } from '../public/pickup.mjs';
import { readDuel, writeDuel, route, link } from '../public/navigation.mjs';
import { canDunk, rim } from '../public/dunk.mjs';
import { animate } from '../public/animation.mjs';
import { duelTake, twentyOneTake } from '../art/pickup.mjs';

const rig=JSON.parse(readFileSync(new URL('../public/rig.json',import.meta.url)));
const game=(blue,red,trait='strong')=>createGame(trait,{mode:'1x1',duel:[blue,red]});
const sprint={y:1,sprint:true};
function until(g,ok,input={}) {
  for (let i=0;i<960;i++) {
    if (ok(g)) return;
    step(g,input);
  }
  assert.fail('Unexpected '+g.phase+' with #'+g.owner+' at '+g.time);
}

test('matchup links round-trip over HTTP and inside an offline fragment',()=>{
  for (const home of ['https://example.org/next-read/','file:///Next%20Read.html?doc=demo']) {
    const url=route(home);
    url.searchParams.set('mode','1x1');
    for (const id of tide) for (const opp of flare) {
      writeDuel(url,[id,opp]);
      const restored=route(link(url,home));
      assert.deepEqual(readDuel(restored) ?? [7,4],[id,opp]);
      if (id===7 && opp===4) assert.ok(!restored.searchParams.has('player'));
    }
    writeDuel(url,null);
    assert.ok(!url.searchParams.has('player') && !url.searchParams.has('opponent'));
  }
  for (const suffix of ['mode=21&player=7&opponent=4','mode=1x1&player=32&opponent=7',
      'mode=1x1&player=7&opponent=7','mode=1x1&player=7','mode=3x3&finisher=22']) {
    assert.equal(readDuel(new URL('https://example.org/?'+suffix)),undefined);
  }
});

test('duel selection cannot duplicate players, cross teams or change other modes',()=>{
  for (const duel of [null,[7],[4,7],[7,7],[11,22],[22,32,4],[11,999],['7','4']]) {
    assert.throws(()=>createGame('strong',{mode:'1x1',duel}),RangeError);
  }
  for (const mode of ['3x3','21','play',undefined]) {
    assert.throws(()=>createGame('strong',{mode,duel:[11,32]}),RangeError);
  }
  const choice=[11,32];
  const g=createGame('strong',{mode:'1x1',duel:choice});
  choice[0]=22;
  assert.deepEqual(g.match.ids,[11,32]);
  assert.deepEqual(createGame('strong',{mode:'21'}).match.ids,[7,4,15]);
  assert.deepEqual(createGame('strong',{mode:'3x3'}).players.map(p=>p.id),[7,11,22,4,15,32]);
});

test('nine matchups preserve control and kit on an exchange, on both ends of a crossover and on defense',()=>{
  for (const human of tide) for (const opponent of flare) {
    const g=game(human,opponent);
    assert.deepEqual(g.players.map(p=>p.id),[human,opponent]);
    assert.equal(g.match.human,human);
    assert.equal(g.owner,human);
    assert.deepEqual(targets(g),[]);
    warmup(g,.14);
    assert.ok(crossover(g));
    // Push into the new hand, turn upcourt, then curl toward the rim.
    // A straight line out of the jab lets a squared defender recover.
    step(g,{...sprint,x:-1},.4);
    step(g,sprint,.42);
    until(g,canDunk,{...sprint,x:.36});
    assert.ok(dunk(g,'Windmill'));
    assert.equal(g.players[0].finishHand,-1);
    until(g,g=>g.owner===opponent);
    assert.equal(g.match.stats[human].points,1);
    assert.deepEqual(g.players.map(p=>p.club),['offense','defense']);
    assert.deepEqual(g.players.map(p=>p.team),['defense','offense']);
    assert.ok(g.players.every(p=>!p.gold));
    assert.equal(crossover(g),false);
    assert.equal(dunk(g,'Tomahawk'),false);
    until(g,g=>g.phase==='gather',{guard:true});
    assert.ok(shoot(g,true));
    assert.equal(g.match.hands,true);
    assert.ok(animate(rig,g).every(Number.isFinite));
    until(g,g=>g.phase==='shot',{guard:true});
    shoot(g,false);
    until(g,g=>g.phase==='live',{guard:true});
    assert.equal(g.match.stats[opponent].shots,1);
    assert.equal(g.match.human,human);
    assert.equal(g.clock,null);
    assert.ok(animate(rig,g).every(Number.isFinite));
  }
});

test('the opening matchup changes acceleration, deep shooting, defensive depth and a glancing contest',()=>{
  const [cole,lin,ellis]=tide.map(id=>game(id,4));
  assert.ok(lin.sweet[0]<cole.sweet[0]);
  assert.equal(ellis.sweet[0],cole.sweet[0]);
  for (const g of [cole,lin,ellis]) step(g,sprint,.125);
  assert.ok(cole.players[0].vy>lin.players[0].vy && lin.players[0].vy>ellis.players[0].vy);
  assert.ok(game(7,32).players[1].y>game(7,4).players[1].y+.5);
  for (const g of [cole,ellis]) {
    const [h,d]=g.players;
    Object.assign(h,{x:0,y:-3});
    Object.assign(d,{x:.92,y:-2.2,contestAt:0});
    assert.equal(stoppedAtRim(g,h,rim),g===cole);
    d.x=0;
    assert.ok(stoppedAtRim(g,h,rim));
  }
});

test('Vale reads the live matchup independently of the read board switch',()=>{
  const states=['strong','weak','uncertain'].map(trait=>{
    const g=game(11,32,trait);
    step(g,sprint,1.215);
    assert.ok(g.range<4.5);
    assert.ok(!canDunk(g));
    assert.ok(g.coverage>.2);
    return [g.sweet,g.coverage,g.players.map(p=>[p.x,p.y])];
  });
  assert.deepEqual(states[0],states[1]);
  assert.deepEqual(states[0],states[2]);
});

test('all six jerseys can win a duel and cannot score again after the whistle',()=>{
  for (const human of tide) for (const opponent of flare) {
    for (const winner of [human,opponent]) {
      const g=game(human,opponent);
      g.match.stats[winner].points=10;
      shoot(g,true);
      step(g,{},.496);
      shoot(g,false);
      until(g,g=>g.phase==='over');
      assert.equal(g.match.winner,winner);
      const final=structuredClone(g.match);
      step(g,sprint,5);
      assert.equal(shoot(g,true),false);
      assert.deepEqual(g.match,final);
    }
  }
});

test('pickup animation uses the active lineup, both dunkers, a live board and a defensive clear',()=>{
  const markers=new Map();
  for (const [take,ids] of [[duelTake,[22,32]],[twentyOneTake,[7,4,15]]]) {
    let i=0;
    for (const {game:g,view,mark} of take()) {
      if (i++%2) {
        assert.equal(mark,undefined);
        continue;
      }
      assert.deepEqual(g.players.map(p=>p.id),ids);
      assert.ok(g.players.every(p=>!!p.gold===(p.id===15)));
      assert.ok([...view.eye,...view.aim,view.size,view.focus].every(Number.isFinite));
      if (!mark) continue;
      assert.ok(!markers.has(mark));
      markers.set(mark,[g.owner,g.dunk,g.match.free,g.match.clear]);
    }
  }
  assert.deepEqual(markers.get('Left-hand windmill'),[22,'Windmill',0,false]);
  assert.deepEqual(markers.get('Vale answers'),[32,'Tomahawk',0,false]);
  assert.deepEqual(markers.get('At the line'),[7,null,1,false]);
  assert.deepEqual(markers.get('Clear the arc'),[4,null,0,true]);
  assert.deepEqual(markers.get('Hands up'),[4,null,0,false]);
});
