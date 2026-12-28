import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, dunk, crossover, pass, shoot, callPlay, incoming } from '../public/game.mjs';
import { canDunk, finishes, rim, rimResponse } from '../public/dunk.mjs';
import { gravity, radius } from '../public/ball.mjs';
import { recordPossession, courtside } from '../public/replay.mjs';
import { follow, project } from '../public/camera.mjs';
import { practiceRuns } from '../public/practice.mjs';

const player=g=>g.players.find(p=>p.id===g.owner);
const close=(a,b,limit=1e-8)=>assert.ok(Math.abs(a-b)<limit,a+' vs '+b);
const practice=finisher=>createGame('strong',{practice:true,finisher});

function until(g,condition,input={},limit=540) {
  for (let i=0;i<limit && !condition() && g.phase!=='over';i++) step(g,input);
  assert.ok(condition(),g.phase+' at '+g.time);
}

test('dunk input is deliberate, in range, and cannot steal a live shot or pass',()=>{
  const arc=practice(null);
  assert.deepEqual(finishes,['Windmill','Tomahawk']);
  assert.throws(()=>practice(32),RangeError);
  assert.throws(()=>createGame('strong',{finisher:7}),RangeError);
  for (const id of [7,11,22]) {
    const g=practice(id);
    assert.equal(g.owner,id);
    assert.equal(g.players.length,6);
    assert.equal(g.clock,null);
    assert.ok(canDunk(g));
    const saved=structuredClone(g);
    assert.equal(dunk(g,'other'),false);
    assert.deepEqual(g,saved);
    assert.ok(pass(g,id===7 ? 22 : 7));
    assert.ok(!canDunk(g));
    assert.ok(!dunk(g,'Windmill'));
  }
  assert.ok(crossover(arc));
  const saved=structuredClone(arc);
  assert.ok(!dunk(arc,'Tomahawk'));
  assert.deepEqual(arc,saved);
  const g=practice(7),p=player(g);
  p.y=rim.y+.1;
  assert.ok(!canDunk(g));
  p.y=rim.y-.1;
  g.range=2.451;
  assert.ok(!canDunk(g));
  g.range=2.45;
  assert.ok(canDunk(g));
  g.range=1.5;
  assert.ok(shoot(g,true));
  assert.ok(!dunk(g,'Windmill'));
  assert.ok(shoot(g,false));
  assert.equal(g.layup,true);
});

test('both hands clear the front lip, jump on gravity and score on descent',()=>{
  for (const id of [7,11,22]) for (const style of finishes) for (const hand of [-1,1]) {
    const g=practice(id),p=player(g);
    if (hand<0) {
      assert.ok(crossover(g));
      step(g,{},.468);
    }
    const session=g.practice,ball=g.ball;
    assert.ok(dunk(g,style));
    assert.equal(p.finishHand,hand);
    assert.equal(p.action,'dunk');
    assert.ok(!dunk(g,style));
    assert.ok(!shoot(g,true));
    assert.ok(!shoot(g,false));
    assert.ok(!pass(g,id===22 ? 7 : 22));
    assert.ok(!callPlay(g,'cut'));
    let height=0,release=false,peak=0,land=false;
    const f=p.form;
    while (!g.result && g.time-g.start<2) {
      const was=g.phase;
      step(g);
      assert.equal(g.clock,null);
      assert.equal(p.action,'dunk');
      const t=g.time-g.start-f.lift;
      if (t>0) close(p.jump,.5*gravity*t*(p.airtime-t));
      const declining=ball.z<height;
      height=ball.z;
      peak=Math.max(peak,ball.z);
      const radial=Math.hypot(ball.x,ball.y-rim.y);
      assert.ok(Math.hypot(radial-.233,ball.z-rim.z)>.018+radius,'ball through iron');
      if (was==='gather' && g.phase==='shot') {
        release=true;
        close(ball.x,rim.x);
        close(ball.y,rim.y);
        assert.ok(declining && ball.z>rim.z+radius);
        assert.equal(g.points,0);
        assert.equal(g.flight.elapsed,0);
        assert.deepEqual(g.flight.spot,{x:f.bx,y:f.by,value:2});
      }
      if (!g.result) assert.equal(g.practice.shots,0);
    }
    assert.ok(release && peak>3.32);
    assert.equal(g.points,2);
    assert.equal(g.timing,style);
    assert.deepEqual(g.chart.recent,[{x:f.bx,y:f.by,value:2,made:true,timing:style}]);
    assert.ok(ball.z<=rim.z && g.flight.vz< -3);
    assert.ok(p.jump>.72);
    assert.equal(g.chart.threes,0);
    for(let i=0;i<460 && g.phase!=='live';i++) {
      step(g);
      if (!p.jump) land=true;
      if (g.phase==='return') assert.ok(land);
    }
    assert.equal(g.phase,'live');
    assert.ok(land);
    assert.equal(g.owner,id);
    assert.equal(g.players.find(q=>q.id===id),p);
    assert.equal(g.ball,ball);
    assert.equal(g.practice,session);
    assert.deepEqual(g.practice,{shots:1,made:1});
    assert.ok(!g.dunk && !g.timing && !g.result && !g.board);
  }
});

test('pass to a rolling finisher, pause in flight and keep practicing through the return',()=>{
  const g=practice(null);
  assert.ok(callPlay(g,'screen'));
  step(g,{},228/120);
  step(g,{x:1,sprint:true},45/120);
  step(g,{y:1,sprint:true},110/120);
  step(g,{},10/120);
  assert.ok(pass(g,22));
  until(g,()=>g.phase==='live');
  assert.equal(g.owner,22);
  assert.ok(dunk(g,'Tomahawk'));
  step(g,{},player(g).form.release-.068);
  const sessions=practiceRuns();
  const pivot={x:0,y:-4,shot:0};
  sessions.keep(g,pivot,false,true);
  const frozen=structuredClone(g);
  const other=createGame('weak');
  step(other,{},2.1);
  assert.deepEqual(sessions.take('strong').game,frozen);
  until(g,()=>incoming(g));
  assert.equal(g.practice.made,1);
  assert.ok(shoot(g,true));
  until(g,()=>g.phase==='gather');
  assert.ok(!g.dunk);
  assert.equal(g.meter,0);
  step(g,{},.496);
  assert.ok(shoot(g,false));
  until(g,()=>g.phase==='live');
  assert.deepEqual(g.practice,{shots:2,made:2});
  assert.equal(g.clock,null);
  assert.equal(g.chart.best,2);
  assert.deepEqual(g.chart.recent.map(s=>s.timing),['Tomahawk','Green']);
});

test('repeat dunks never stop or reset a 3×3 run, including uneven render frames',()=>{
  const g=practice(7),players=g.players,ball=g.ball;
  for(let n=0;n<45;n++) {
    assert.ok(dunk(g,finishes[n%2]),'attempt '+n);
    for(let i=0;i<256 && g.phase!=='live';i++) {
      step(g,{},[.016,.031,.009,.017,.007][i%5]);
      assert.equal(g.clock,null);
      assert.equal(g.owner,7);
      assert.notEqual(g.phase,'over');
    }
    assert.equal(g.phase,'live');
    assert.equal(g.players,players);
    assert.equal(g.ball,ball);
    assert.deepEqual(g.practice,{shots:n+1,made:n+1});
  }
  assert.equal(g.chart.recent.length,40);
  assert.equal(g.chart.best,45);
});

test('a change of hand after the rebound stays in front of the glass for the next dunk',()=>{
  for (const id of [7,11,22]) {
    const g=practice(id);
    for (let i=0;i<6;i++) {
      if (i) {
        assert.ok(crossover(g));
        step(g,{},.53);
      }
      // A low dribble can leave the crossover in its final frames.
      // Judge the hand chosen at the gather, including an early input.
      assert.ok(dunk(g,i%2 ? 'Windmill' : 'Tomahawk'));
      assert.equal(player(g).finishHand,i%2 ? -1 : 1);
      until(g,()=>g.phase==='live');
      step(g,{},.97);
    }
    assert.equal(g.crosses,5);
    assert.deepEqual(g.practice,{shots:6,made:6});
  }
});

test('the timed possession counts the gather and replays the release with rim motion',()=>{
  for (const late of [false,true]) {
    const g=createGame(), tape=recordPossession();
    until(g,()=>canDunk(g),{y:1,sprint:true});
    if (late) g.clock=.23;
    assert.ok(dunk(g,'Windmill'));
    tape.record(g);
    step(g,{},3,tape.record);
    assert.equal(g.phase,'over');
    if (late) {
      assert.equal(g.result,'Shot clock violation');
      assert.equal(g.clock,0);
      assert.equal(g.points,0);
      assert.deepEqual(rimResponse(g),[0,0]);
      continue;
    }
    assert.ok(g.clock>0);
    assert.equal(g.points,2);
    const progress=(g.rimAt+.05-tape.at(0).time)/tape.duration;
    const pose=tape.at(progress);
    assert.equal(pose.dunk,'Windmill');
    assert.equal(player(pose).action,'dunk');
    assert.ok(rimResponse(pose)[0]>.01);
    assert.deepEqual(rimResponse(tape.at(1)),[0,0]);
    assert.deepEqual(tape.at(progress),pose);
    const lens=courtside(pose,progress,1.77);
    assert.ok([...lens.eye,...lens.aim,lens.size].every(Number.isFinite));
  }
});

test('follow keeps both dunks in view and the fixed camera stays still',()=>{
  for (const style of finishes) {
    const g=practice(22),p=player(g);
    const views=[320/657,1366/768,812/375].map(aspect=>({aspect,pivot:{x:p.x,y:p.y,shot:0}}));
    const high=follow(g,{x:p.x,y:p.y,shot:0},0,1.6,true);
    if (style==='Tomahawk') {crossover(g);step(g,{},.45);}
    assert.ok(dunk(g,style));
    for(let i=0;i<185 && g.phase!=='live';i++) {
      step(g,{},1/60);
      assert.deepEqual(follow(g,{x:p.x,y:p.y,shot:0},1/60,1.6,true),high);
      for (const view of views) {
        const {pivot,aspect}=view;
        const lens=follow(g,pivot,1/60,aspect,false);
        for (const [q,z] of [[rim,rim.z],[p,p.jump],[p,p.jump+1.96],[g.ball,g.ball.z]]) {
          const [u,v]=project(lens,q,z,1,1);
          assert.ok(Math.min(u,1-u,v,1-v)>.052,'framing '+[u,v,aspect]);
        }
        if (view.prev) {
          assert.ok(Math.abs(lens.span[0]/view.prev.span[0]-1)<.083);
          assert.ok(Math.hypot(...lens.eye.map((x,k)=>x-view.prev.eye[k]))<.23);
        }
        view.prev=lens;
      }
    }
  }
});
