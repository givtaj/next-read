import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { animate } from '../public/animation.mjs';
import { follow, project } from '../public/camera.mjs';
import { separate } from '../public/contact.mjs';
import { createGame, step, shoot, dunk, crossover, warmup, targets, pass, callPlay } from '../public/game.mjs';
import { canDunk, rimResponse } from '../public/dunk.mjs';
import { beyondArc } from '../public/pickup.mjs';

const newGame=()=>createGame('strong',{mode:'1x1'});
const timeStep=1/60;
const live=g=>g.phase==='live';
const at=(g,id)=>g.players.find(p=>p.id===id);
const rig=JSON.parse(readFileSync(new URL('../public/rig.json',import.meta.url)));
function until(g,ok,input={},timeout=6) {
  const end=g.time+timeout;
  while (!ok(g) && g.phase!=='over' && g.time<end) step(g,input,timeStep);
  assert.ok(ok(g),'Stopped at '+g.time+' in '+g.phase+' with #'+g.owner);
}

function release(g,seconds=.496) {
  assert.equal(shoot(g,true),true);
  step(g,{},seconds);
  assert.equal(shoot(g,false),true);
  until(g,g=>g.phase==='shot');
}

function cpuBall() {
  const g=newGame();
  release(g);
  until(g,live);
  assert.equal(g.owner,4);
  return g;
}

test('1×1 starts with only Cole and Wynn and keeps individual controls and stats',()=>{
  const g=newGame(), other=newGame();
  assert.equal(g.clock,null);
  assert.equal(g.practice,null);
  assert.equal(g.chart,null);
  assert.deepEqual(g.players.map(p=>p.id),[7,4]);
  assert.deepEqual(targets(g),[]);
  assert.equal(pass(g,4),false);
  assert.equal(callPlay(g,'screen'),false);
  assert.equal(callPlay(g,'cut'),false);
  warmup(g,2);
  assert.ok(crossover(g));
  step(g,{x:-1,y:1,sprint:true},.6);
  assert.equal(g.crosses,1);
  assert.equal(at(g,7).hand,-1);
  assert.equal(at(other,7).hand,1);
  assert.equal(other.match.stats[7].shots,0);
  assert.throws(()=>createGame('strong',{mode:'1x1',practice:true}),RangeError);
});

test('a runner has to slide around a planted player on either side of the ball',()=>{
  for (const id of [7,4]) {
    const g=newGame();
    const runner=at(g,id), planted=at(g,id===7 ? 4 : 7);
    runner.x=planted.x;
    runner.y=planted.y+(id===7 ? -.96 : .96);
    runner.vy=id===7 ? 6 : -6;
    runner.vx=2.3;
    const start=planted.y;
    separate(g,1/120);
    assert.ok(Math.abs(start-planted.y)<.001);
    assert.ok(Math.abs(runner.vy)<.1);
    assert.equal(runner.vx,2.3);
  }
});

test('one inside, two beyond the arc, even at the corners, scored once on arrival',()=>{
  const g=newGame();
  assert.equal(beyondArc({x:6.48,y:-2},6.5),false);
  assert.equal(beyondArc({x:-6.49,y:-2},6.5),true);
  assert.equal(beyondArc({x:0,y:-8.66},7),false);
  assert.equal(g.shotValue,2);
  release(g);
  assert.equal(g.match.stats[7].points,0);
  until(g,g=>!!g.result);
  assert.deepEqual(g.match.stats[7],{points:2,shots:1,made:1,boards:0});
  assert.equal(g.owner,7);
  assert.equal(shoot(g,true),false);
  until(g,live);
  assert.equal(g.match.stats[7].points,2);
  assert.equal(g.owner,4);
  assert.equal(g.match.clear,false);
  assert.equal(at(g,4).team,'offense');
  assert.equal(at(g,7).team,'defense');
  assert.equal(at(g,7).club,'offense');
  assert.deepEqual(targets(g),[]);
  const inside=newGame();
  step(inside,{y:1,x:-.6,sprint:true},.56);
  assert.equal(inside.shotValue,1);
  release(inside);
  until(inside,g=>!!g.result);
  assert.equal(inside.match.stats[7].points,1);
});

test('a live miss is recovered, not returned to the shooter or counted twice',()=>{
  const g=newGame();
  release(g,.04);
  until(g,live);
  assert.equal(g.owner,4);
  assert.equal(g.match.clear,true);
  assert.equal(g.match.stats[4].boards,1);
  assert.equal(g.match.checks,1);
  assert.equal(g.match.stats[7].shots,1);
  assert.equal(g.match.stats[7].points,0);
  assert.equal(crossover(g),false);
  assert.equal(pass(g,7),false);
  until(g,g=>!g.match.clear);
  assert.equal(g.shotValue,2);
  assert.equal(g.phase,'live');
  until(g,g=>g.phase==='shot');
  assert.equal(g.owner,4);
  assert.ok(at(g,4).form);
  assert.ok(g.players.every(p=>Number.isFinite(p.x+p.y+p.angle)));
});

test('beating the defender to your own miss gives an immediate putback',()=>{
  const g=newGame();
  step(g,{y:1,sprint:true},.58);
  release(g,.055);
  until(g,live,{guard:true});
  assert.equal(g.owner,7);
  assert.equal(g.match.stats[7].boards,1);
  assert.equal(g.match.clear,false);
  assert.equal(g.shotValue,1);
  release(g);
  until(g,g=>!!g.result);
  assert.deepEqual(g.match.stats[7],{points:1,shots:2,made:1,boards:1});
  assert.equal(g.match.checks,1);
});

test('Wynn has his own live shot, can score and can be defended without moving him directly',()=>{
  const g=cpuBall();
  const cpu=at(g,4), you=at(g,7);
  const x=you.x;
  step(g,{x:-1},.2);
  assert.ok(you.x<x);
  assert.equal(cpu.x,-.65);
  assert.equal(crossover(g),false);
  assert.ok(shoot(g,true));
  assert.equal(g.phase,'live');
  assert.ok(g.match.hands);
  assert.ok(shoot(g,false));
  assert.ok(!g.match.hands);
  until(g,g=>g.phase==='gather');
  assert.ok(shoot(g,false));
  assert.equal(g.released,false);
  until(g,g=>!!g.result);
  assert.ok(g.match.stats[4].points>0);
  until(g,live);
  assert.equal(g.owner,7);
  assert.equal(g.match.checks,3);
  assert.deepEqual(g.players.map(p=>p.team),['offense','defense']);
});

test('a close contest affects the opponent and a defensive board must be cleared',()=>{
  const g=newGame();
  // Force a pull-up on the next check. Use the same input up to the
  // gather, then compare hands up against leaving the shooter alone.
  g.match.stats[4].shots=5;
  release(g);
  until(g,live);
  until(g,g=>g.phase==='gather',{guard:true});
  const guarded=structuredClone(g);
  assert.ok(shoot(guarded,true));
  until(guarded,g=>g.phase==='shot',{guard:true});
  assert.ok(at(guarded,7).challenge);
  assert.equal(guarded.flight.made,false);
  until(g,g=>g.phase==='shot',{guard:true});
  assert.equal(at(g,7).challenge,undefined);
  assert.equal(g.flight.made,true);
  assert.notEqual(guarded.meter,g.meter);
  until(guarded,live,{guard:true});
  assert.equal(guarded.owner,7);
  assert.equal(guarded.match.stats[7].boards,1);
  assert.equal(guarded.match.clear,true);
  assert.equal(shoot(guarded,true),false);
  until(guarded,g=>!g.match.clear,{y:-1,sprint:true});
  assert.equal(guarded.shotValue,2);
  assert.ok(shoot(guarded,true));
});

test('Wynn guards the last make without changing the controls or the scoring rules',()=>{
  const opened=newGame(), press=cpuBall();
  until(press,g=>live(g) && g.owner===7);
  assert.ok(press.coverage>opened.coverage);
  assert.ok(press.sweet[0]>opened.sweet[0]);
  assert.equal(press.shotValue,2);
  const straight={y:1,sprint:true};
  until(opened,canDunk,straight);
  assert.ok(dunk(opened,'Tomahawk'));
  until(opened,g=>live(g) && g.owner===4);
  until(opened,g=>live(g) && g.owner===7);
  const counter=structuredClone(opened);
  // Repeat the same drive or change hands against the same defender.
  until(opened,g=>g.range<1.6 || canDunk(g),straight);
  assert.ok(!canDunk(opened));
  release(opened,.06);
  assert.equal(opened.timing,'Contested');
  assert.ok(!opened.flight.made);
  assert.ok(crossover(counter));
  until(counter,canDunk,straight);
  assert.ok(dunk(counter,'Windmill'));
  until(counter,g=>live(g));
  assert.equal(counter.match.stats[7].points,2);
  assert.equal(counter.owner,4);
});

test('first to eleven or more wins and both possible winners freeze the game',()=>{
  for (const id of [7,4]) {
    const g=id===7 ? newGame() : cpuBall();
    g.match.stats[id].points=10;
    if (id===7) release(g);
    until(g,g=>g.phase==='over');
    assert.equal(g.match.winner,id);
    assert.ok(g.match.stats[id].points>=11);
    const final=structuredClone(g);
    step(g,{x:1,y:1},3);
    assert.deepEqual(g,final);
    assert.equal(shoot(g,true),false);
  }
});

const twentyOne=()=>createGame('strong',{mode:'21'});

test('both pickup dunks score one point, then follow the rules of the current game',()=>{
  for (const mode of ['1x1','21']) for (const style of ['Windmill','Tomahawk']) {
    const g=createGame('strong',{mode});
    assert.equal(dunk(g,style),false);
    assert.throws(()=>createGame('strong',{mode,finisher:7}),RangeError);
    until(g,canDunk,{y:1,sprint:true});
    assert.deepEqual(rimResponse(g),[0,0]);
    assert.ok(dunk(g,style));
    assert.equal(g.phase,'gather');
    assert.equal(dunk(g,style),false);
    assert.equal(crossover(g),false);
    assert.equal(shoot(g,true),false);
    until(g,g=>g.phase==='shot');
    assert.equal(g.flight.spot.value,1);
    assert.equal(g.match.stats[7].points,0);
    until(g,g=>!!g.result);
    assert.equal(g.match.stats[7].points,1);
    assert.equal(g.detail,style+' dunk · One point');
    until(g,live);
    assert.equal(g.dunk,null);
    assert.equal(g.match.stats[7].shots,1);
    assert.equal(g.match.stats[7].made,1);
    assert.equal(g.owner,mode==='21' ? 7 : 4);
    assert.equal(g.match.free,mode==='21' ? 1 : 0);
    assert.equal(dunk(g,style),false);
  }
});

test('a pickup defender can close the dunk lane and a new rebounder cannot dunk before clearing',()=>{
  const g=newGame();
  until(g,canDunk,{y:1,sprint:true});
  const p=at(g,7),d=at(g,4);
  const distance=g.range;
  const nx=-p.x/distance,ny=(-1.66-p.y)/distance;
  d.x=p.x+nx*1.35;
  d.y=p.y+ny*1.35;
  assert.equal(dunk(g,'Tomahawk'),false);
  d.x=p.x-nx*1.35;
  d.y=p.y-ny*1.35;
  assert.ok(canDunk(g));
  g.match.clear=true;
  assert.equal(dunk(g,'Windmill'),false);
  assert.equal(g.phase,'live');
});

test('Wynn and Bell can finish their own drives and the human cannot trigger a dunk for them',()=>{
  for (const [mode,id,prior,style] of [['1x1',4,6,'Tomahawk'],['21',15,1,'Windmill']]) {
    const g=createGame('strong',{mode});
    g.match.stats[id].shots=prior;
    release(g,mode==='1x1' ? .5 : 7/120);
    const guard={guard:true};
    until(g,live,guard);
    assert.equal(g.owner,id);
    until(g,g=>g.phase==='gather' || canDunk(g,id),guard);
    assert.equal(canDunk(g),false);
    assert.equal(dunk(g,style),false);
    until(g,g=>g.phase==='gather',guard);
    assert.equal(g.dunk,style);
    until(g,g=>!!g.result,guard);
    assert.equal(g.match.stats[id].points,1);
    assert.equal(g.match.stats[id].shots,prior+1);
    assert.equal(g.match.stats[id].made,1);
    assert.equal(g.owner,id);
  }
});

test('21 has three independent players and keeps the original team jerseys intact',()=>{
  const g=twentyOne();
  assert.equal(g.clock,null);
  assert.equal(g.match.target,21);
  assert.deepEqual(g.players.map(p=>p.id),[7,4,15]);
  assert.deepEqual(g.players.filter(p=>p.gold).map(p=>p.id),[15]);
  assert.ok(!at(createGame('strong',{practice:true}),15).gold);
  assert.equal(pass(g,15),false);
  assert.equal(callPlay(g,'cut'),false);
  assert.deepEqual(targets(g),[]);
  step(g,{},.32);
  assert.equal(g.match.primary,4);
  assert.ok(at(g,15).y>at(g,4).y+1);
  assert.notEqual(g.match.stats[15],g.match.stats[4]);
  assert.notEqual(g.match.stats[7],twentyOne().match.stats[7]);
});

test('21 awards three separate free throws and returns a clean sweep to the shooter',()=>{
  const g=twentyOne();
  release(g);
  until(g,live);
  const positions=()=>g.players.map(p=>[p.x,p.y]);
  const start=positions();
  assert.ok(at(g,7).y< -5.78);
  assert.ok(g.players.slice(1).every(p=>Math.abs(p.x)>2.4));
  for (let n=1;n<=3;n++) {
    assert.equal(g.owner,7);
    assert.equal(g.match.free,n);
    assert.equal(g.shotValue,1);
    assert.equal(g.coverage,0);
    assert.equal(crossover(g),false);
    step(g,{x:1,y:1,sprint:true},.6);
    assert.deepEqual(positions(),start);
    release(g);
    assert.equal(at(g,7).jump,0);
    assert.ok(g.players.every(p=>!p.challenge));
    until(g,live);
    assert.equal(g.match.stats[7].points,2+n);
  }
  assert.deepEqual(g.match.stats[7],{points:5,shots:1,made:1,boards:0,freeMade:3,freeShots:3});
  assert.equal(g.owner,7);
  assert.equal(g.match.free,0);
  assert.equal(g.shotValue,2);
  assert.ok(crossover(g));
});

test('either opponent can win a live free-throw rebound, clear it and take a real shot',()=>{
  for (const [seconds,id] of [[.06,4],[.76,15]]) {
    const g=twentyOne();
    release(g);
    until(g,live);
    release(g,seconds);
    until(g,live,{guard:true});
    assert.equal(g.owner,id);
    assert.equal(g.match.free,0);
    assert.equal(g.match.stats[id].boards,1);
    assert.equal(g.match.clear,true);
    assert.deepEqual(g.match.stats[7],{points:2,made:1,shots:1,boards:0,freeMade:0,freeShots:1});
    assert.equal(g.players.filter(p=>p.team==='offense').length,1);
    assert.equal(at(g,id).team,'offense');
    until(g,g=>!g.match.clear,{guard:true});
    assert.equal(g.shotValue,2);
    until(g,g=>g.phase==='gather',{guard:true});
    assert.equal(g.owner,id);
    assert.ok(at(g,id).form);
    assert.equal(crossover(g),false);
    assert.deepEqual(targets(g),[]);
    until(g,g=>!!g.result);
    assert.equal(g.match.stats[id].shots,1);
    assert.equal(g.match.stats[7].shots,1);
  }
});

test('at 20 each opponent clears a rebound, steps back inside and can finish the game',()=>{
  for (const [seconds,id] of [[.06,4],[.76,15]]) {
    const g=twentyOne();
    g.match.stats[id].points=20;
    release(g);
    until(g,live);
    release(g,seconds);
    until(g,live,{guard:true});
    assert.equal(g.owner,id);
    assert.ok(g.match.clear);
    until(g,g=>!g.match.clear,{guard:true});
    assert.equal(g.shotValue,2);
    until(g,g=>g.phase==='shot');
    assert.equal(g.shotValue,1);
    until(g,g=>g.phase==='over');
    assert.equal(g.match.winner,id);
    assert.equal(g.match.stats[id].points,21);
    assert.equal(g.match.next.free,0);
    assert.equal(g.match.stats[7].points,2);
  }
});

test('an opponent at the line controls his own release and a miss can go back to Cole',()=>{
  const g=twentyOne();
  g.match.stats[7].points=20;
  release(g);
  until(g,live);
  until(g,g=>g.match.free===1,{guard:true});
  assert.equal(g.owner,4);
  const pos=g.players.map(p=>[p.x,p.y]);
  assert.equal(shoot(g,true),false);
  until(g,g=>g.phase==='gather',{x:1,y:1,sprint:true,guard:true});
  assert.deepEqual(g.players.map(p=>[p.x,p.y]),pos);
  assert.equal(shoot(g,false),false);
  until(g,g=>g.phase==='shot');
  assert.ok(g.players.every(p=>p.contestAt===undefined && !p.jump));
  until(g,live,{guard:true});
  assert.equal(g.match.stats[4].freeShots,1);
  assert.equal(g.match.stats[4].freeMade,0);
  assert.equal(g.owner,7);
  assert.equal(g.match.clear,true);
  assert.equal(g.match.free,0);
  assert.equal(shoot(g,true),false);
  until(g,g=>!g.match.clear,{y:-1,sprint:true});
  assert.ok(shoot(g,true));
});

test('21 ends immediately on an exact field goal or free throw, and a bust hands off at 15',()=>{
  for (const start of [18,19,20]) {
    const g=twentyOne();
    g.match.stats[7].points=start;
    release(g);
    if (start===20) {
      until(g,g=>!!g.result);
      assert.equal(g.match.next.bust,true);
      assert.equal(g.match.stats[7].points,15);
      assert.equal(g.match.winner,null);
      until(g,live);
      assert.equal(g.owner,4);
      assert.equal(g.match.free,0);
      assert.equal(g.match.clear,false);
    } else {
      if (start===18) {
        until(g,live);
        assert.equal(g.match.free,1);
        release(g);
      }
      until(g,g=>g.phase==='over');
      assert.equal(g.match.winner,7);
      assert.equal(g.match.next.free,0);
      assert.equal(g.match.stats[7].points,21);
      assert.equal(g.match.stats[7].freeMade,19-start);
    }
  }
});

test('a complete 21 game rewards stepping inside at twenty and stops on the last point',()=>{
  const g=twentyOne();
  for (let i=0;i<16;i++) {
    release(g);
    until(g,live);
  }
  assert.equal(g.match.stats[7].points,20);
  assert.equal(g.shotValue,2);
  step(g,{x:-.55,y:1,sprint:true},.47);
  assert.equal(g.shotValue,1);
  release(g);
  until(g,g=>g.phase==='over');
  assert.equal(g.match.winner,7);
  assert.deepEqual(g.match.stats[7],{points:21,made:5,shots:5,boards:0,freeMade:12,freeShots:12});
  const last=g.time;
  step(g,{x:1},2);
  assert.equal(g.time,last);
});

for (const mode of ['1x1','21']) test(mode+' camera frames every jersey, the ball and the hoop across a check, chase and clear',()=>{
  const g=createGame('strong',{mode});
  const lenses=[320/657,390/844,1366/768,812/375].map(aspect=>({aspect,pivot:{}}));
  release(g,.1);
  let snaps=0;
  for (let i=0;i<510;i++) {
    step(g,{guard:true},timeStep);
    if (g.owner===7 && g.match.clear) break;
    for (const {aspect,pivot} of lenses) {
      const cam=follow(g,pivot,timeStep,aspect,false);
      for (const [spot,z] of [[g.ball,g.ball.z],[{x:0,y:-1.66},3.05],
        ...g.players.flatMap(p=>[[p,0],[p,1.98+p.jump]])]) {
        const [x,y]=project(cam,spot,z,1,1);
        assert.ok(x>.02 && x<.98 && y>.02 && y<.98,[g.time,aspect,x,y].join(' '));
      }
    }
    if (i%24===0) {
      assert.ok(animate(rig,g).every(Number.isFinite));
      snaps++;
    }
  }
  assert.ok(snaps>6);
});
