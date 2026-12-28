import test from 'node:test';
import assert from 'node:assert/strict';
import { possession } from '../public/possession.mjs';
import { createGame, step, shoot, pass, targets, crossover, warmup } from '../public/game.mjs';

const near = (x, y) => assert.ok(Math.abs(x-y) < 1e-8, x + ' differs from ' + y);
const byId = (g, id) => g.players.find(p => p.id === id);
const wait = (g, seconds) => step(g, {}, seconds);

function release(g, seconds) {
  assert.ok(shoot(g, true));
  wait(g, seconds);
  assert.ok(shoot(g, false));
}

test('live game starts from the original geometry and handles each roster independently', () => {
  const g = createGame('weak');
  const start = possession('weak');
  assert.equal(g.clock, start.clock);
  assert.equal(g.owner, 7);
  assert.deepEqual(targets(g), [11, 22]);
  assert.equal(g.shotValue, 2);
  for (const p of start.players) {
    near(byId(g, p.id).x, (p.x-400)/50);
    near(byId(g, p.id).y, (22-p.y)/50);
  }
  step(g, {y:1}, .48);
  assert.deepEqual(possession('weak'), start);
  assert.throws(() => createGame('unknown'), RangeError);
});

test('moving, sprinting, live dribble, bounded court and reacting defenders', () => {
  const g = createGame(), fast = createGame();
  step(g, {y:1}, .4);
  step(fast, {y:1, sprint:true}, .4);
  assert.ok(byId(fast,7).y > byId(g,7).y);
  assert.ok(byId(g,7).stride > 0);
  assert.ok(byId(g,32).x > -1.14);
  assert.ok(g.ball.z >= .121 && g.ball.z < 1.02);
  for (const [x,y] of [[1,-1],[-1,0],[0,1]]) {
    for (let i=0; i<100; i++) {
      step(g, {x,y,sprint:true}, 1/60);
      for (const p of g.players) {
        assert.ok(Math.abs(p.x)<7.56 && p.y<0 && p.y>-12.2);
        for (const q of g.players) {
          if (q !== p) assert.ok(Math.hypot(p.x-q.x,p.y-q.y) > .71);
        }
      }
    }
  }
  near(g.clock, 1);
});

test('3×3 practice keeps running while idle, moving, crossing and passing', () => {
  const g = createGame('strong',{practice:true});
  const roster = g.players;
  assert.equal(g.clock,null);
  wait(g,15);
  assert.equal(g.phase,'live');
  assert.equal(g.players.length,6);
  step(g,{x:-1,y:-1},.74);
  assert.ok(crossover(g));
  step(g,{x:-1},.67);
  assert.ok(pass(g,11));
  wait(g,7.4);
  assert.equal(g.owner,11);
  assert.equal(g.phase,'live');
  assert.equal(g.clock,null);
  assert.equal(g.players,roster);
  assert.deepEqual(g.practice,{shots:0,made:0});
  assert.equal(g.timing,'');
});

test('continuous practice rebounds makes and misses to the moving shooter', () => {
  const g=createGame('weak',{practice:true});
  const roster=g.players;
  for(let i=0;i<12;i++) {
    if(i%3===0) {
      assert.ok(pass(g,targets(g)[i%2]));
      wait(g,1.4);
    }
    const id=g.owner;
    const shooter=byId(g,id);
    const x=shooter.x, y=shooter.y;
    release(g,i%2 ? .5 : .25);
    const input={x:x>0 ? -1 : 1, y:y<-6 ? 1 : -1};
    let returned=false;
    for(let j=0;j<600&&g.phase!=='live';j++) {
      step(g,input);
      returned ||= g.phase==='return';
      assert.equal(g.owner,id);
      assert.ok(g.ball.z>=.121);
      assert.notEqual(g.phase,'over');
    }
    assert.ok(returned);
    assert.ok(Math.hypot(x-shooter.x,y-shooter.y)>.75);
    assert.equal(g.phase,'live');
    assert.equal(g.timing,'');
    assert.equal(g.result,'');
    assert.equal(g.board,null);
    assert.equal(g.flight,null);
    assert.equal(g.players,roster);
    assert.equal(g.practice.shots,i+1);
    assert.equal(g.practice.made,Math.floor((i+1)/2));
    wait(g,.23);
  }
  assert.equal(g.passes,4);
  assert.equal(g.clock,null);
  assert.equal(createGame().clock,6.4);
});

test('a late three can catch the backboard and still come back to the shooter', () => {
  const g=createGame('strong',{practice:true});
  release(g,.74);
  let glass=false;
  for(let n=0;n<600 && g.phase!=='live';n++) {
    step(g);
    if (g.flight?.glass) {
      glass=true;
      assert.ok(g.ball.y<=-1.228-.121 && g.flight.vy<0);
    }
  }
  assert.ok(glass);
  assert.deepEqual(g.practice,{made:0,shots:1});
  assert.equal(g.phase,'live');
  assert.equal(g.owner,7);
});

test('chasing a finish under the net allows an immediate putback without a pass', () => {
  const g=createGame('strong',{practice:true});
  const p=byId(g,7);
  const follow=()=>step(g,{x:-p.x,y:-1.72-p.y,sprint:true});
  for(let n=0;n<250 && g.range>.34;n++) follow();
  assert.ok(g.range<.4);
  release(g,.08);
  for(let n=0;n<240 && g.phase!=='return';n++) follow();
  assert.equal(g.phase,'return');
  assert.equal(g.board.id,g.owner);
  assert.ok(shoot(g,true));
  for(let n=0;n<50 && g.phase!=='gather';n++) follow();
  assert.equal(g.phase,'gather');
  assert.ok(shoot(g,false));
  for(let n=0;n<600 && g.phase!=='live';n++) step(g);
  assert.equal(g.phase,'live');
  assert.deepEqual(g.practice,{made:2,shots:2});
  assert.equal(g.owner,7);
  assert.equal(g.passes,0);
});

test('a stopped ball stays reachable behind the backboard and along the baseline', () => {
  const start=createGame('strong',{practice:true});
  release(start,.21);
  wait(start,1.51);
  assert.equal(start.result,'Off the rim');
  // Isolate the last bounce. Cover both an open baseline and the shooter
  // standing between the rebounder and a loose ball behind the hoop.
  for (const [x,y] of [[-4.56,-1.2],[-.86,-.98],[0,-1.11],[.55,-.98],[3.58,-1.3]]) {
    for (const block of [false,true]) {
      const g=structuredClone(start);
      Object.assign(g.flight,{vx:0,vy:0,vz:0,elapsed:g.flight.duration+1.85});
      Object.assign(g.ball,{x,y,z:.121});
      const p=byId(g,g.owner);
      if (block) Object.assign(p,{x,y:Math.min(y-.145,-1.69)});
      for (let n=0;n<360 && g.phase!=='live';n++) {
        step(g,block ? {x:x-p.x,y:y-p.y} : {});
      }
      assert.equal(g.phase,'live');
      assert.equal(g.owner,7);
      assert.equal(g.clock,null);
      assert.deepEqual(g.practice,{made:0,shots:1});
    }
  }
});

test('a long practice run keeps the same ball, control and roster across changes of direction', () => {
  const g=createGame('strong',{practice:true});
  const {ball,players}=g;
  const shooters=new Set();
  for(let shot=0;shot<30;shot++) {
    const dir=shot*2.39;
    const input={x:Math.cos(dir),y:Math.sin(dir),sprint:shot%2===0};
    step(g,input,.67);
    if (shot%3===0) crossover(g);
    step(g,input,.47);
    if (shot%2===0) {
      assert.ok(pass(g,[11,22,7][(shot/2)%3]));
      wait(g,1.3);
    }
    const owner=g.owner;
    shooters.add(owner);
    release(g,[.5,.19,.72][shot%3]);
    step(g,input,4.7);
    assert.equal(g.phase,'live');
    assert.equal(g.owner,owner);
    assert.equal(g.practice.shots,shot+1);
    assert.equal(g.clock,null);
    assert.equal(g.board,null);
    assert.equal(g.players,players);
    assert.equal(g.ball,ball);
    assert.ok(Math.abs(Math.hypot(...ball.rotation)-1)<1e-8);
    for (const p of players) assert.ok(Number.isFinite(p.x+p.y+p.angle+p.jump));
  }
  assert.equal(shooters.size,3);
  assert.ok(g.time>180);
});

test('a practice catch-and-shoot can be prepared or cancelled on either incoming pass', () => {
  const g=createGame('strong',{practice:true});
  for (const [phase,choose] of [['pass',true],['return',false],['pass',false],['return',true]]) {
    if (phase==='pass') {
      assert.ok(pass(g,targets(g)[0]));
    } else {
      if (g.phase==='live') assert.ok(shoot(g,true));
      wait(g,.49);
      assert.ok(shoot(g,false));
    }
    for(let i=0;i<600 && !(g.phase===phase && g.flight);i++) step(g);
    assert.equal(g.phase,phase);
    assert.ok(g.flight);
    const id=phase==='pass' ? g.receiver : g.owner;
    assert.ok(shoot(g,true));
    const meter = g.meter;
    if (!choose) assert.ok(shoot(g,false));
    const remaining=g.flight.duration-g.flight.elapsed;
    wait(g,remaining-.02);
    assert.equal(g.phase,phase);
    assert.equal(g.meter,meter);
    wait(g,.035);
    assert.equal(g.owner,id);
    assert.equal(g.phase,choose ? 'gather' : 'live');
    assert.ok(g.meter<.02);
    assert.ok(!g.shootOnCatch);
  }
});

test('pass travels on a finite arc, transfers control, and allows a second pass', () => {
  const g = createGame();
  assert.equal(pass(g, 7), false);
  assert.equal(pass(g, 32), false);
  assert.ok(pass(g, 11));
  wait(g, .4);
  assert.equal(g.phase, 'pass');
  assert.equal(g.owner, 7);
  assert.equal(pass(g, 22), false);
  assert.equal(shoot(g, true), false);
  assert.ok(g.ball.x < 0 && g.ball.x > -6 && g.ball.z > 1.5);
  wait(g, .4);
  assert.equal(g.owner, 11);
  assert.equal(g.phase, 'live');
  assert.equal(g.shotValue, 3);
  assert.deepEqual(targets(g), [7,22]);
  assert.equal(g.coverage, 0);
  const x = byId(g,11).x;
  step(g, {x:1}, .45);
  assert.ok(byId(g,11).x > x);
  assert.ok(g.coverage > 0);
  assert.ok(pass(g,22));
  wait(g,1.2);
  assert.equal(g.owner,22);
  assert.equal(g.passes,2);
});

test('shot release at the center of the meter arcs into the hoop, then bounces', () => {
  const g = createGame();
  assert.ok(pass(g, 11));
  wait(g,.8);
  release(g, .5);
  assert.equal(g.phase, 'shot');
  assert.equal(g.timing, 'Green');
  const { duration } = g.flight;
  wait(g, duration/2);
  assert.ok(g.ball.z > 3.8);
  assert.equal(g.points, 0);
  wait(g, duration/2 + .002);
  assert.equal(g.points, 3);
  assert.ok(Math.abs(g.ball.x) < .02 && Math.abs(g.ball.y+1.66) < .02);
  assert.ok(g.ball.z < 3.05);
  wait(g,.85);
  assert.ok(g.ball.z > .121);
  wait(g,.3);
  assert.equal(g.phase, 'over');
  const end = structuredClone(g);
  assert.equal(shoot(g,true), false);
  assert.equal(pass(g,22), false);
  wait(g,.3);
  assert.deepEqual(g, end);
});

test('drive inside for a tap layup, pull back for three, or take an open two', () => {
  const layup = createGame();
  step(layup, {y:1}, .55);
  assert.ok(layup.range < 1.65);
  release(layup, .07);
  wait(layup, 3);
  assert.equal(layup.timing, 'Layup');
  assert.equal(layup.points, 2);
  const pullUp = createGame();
  step(pullUp, {y:-1}, 1);
  release(pullUp, .5);
  wait(pullUp, 3);
  assert.equal(pullUp.points, 3);
  const floater = createGame();
  release(floater, .5);
  wait(floater, 3);
  assert.equal(floater.points, 2);
});

test('a layup stays available if momentum carries the shooter away during the tap', () => {
  const g=createGame('strong',{practice:true});
  const p=byId(g,7);
  Object.assign(p,{x:1.55,y:-2,vx:4.2,vy:0});
  step(g,{x:1});
  assert.ok(g.range<1.65);
  shoot(g,true);
  wait(g,.115);
  assert.ok(g.range>1.65);
  shoot(g,false);
  wait(g,.36);
  assert.equal(g.timing,'Layup');
});

test('bad timing misses on either side, with automatic release at full meter', () => {
  for (const isEarly of [true,false]) {
    const g = createGame();
    if (isEarly) release(g,.25);
    else {
      shoot(g,true);
      wait(g,.81);
    }
    assert.equal(g.phase,'shot');
    assert.equal(g.timing,isEarly ? 'Early' : 'Late');
    wait(g,3);
    assert.equal(g.result,'Off the rim');
    assert.equal(g.points,0);
    assert.ok(Math.hypot(g.ball.x,g.ball.y+1.66) > .4);
  }
});

test('clock includes pass and gather, but a timely release beats the buzzer', () => {
  for (const action of [() => {}, g => shoot(g,true), g => pass(g,11)]) {
    const g = createGame();
    wait(g,6.1);
    action(g);
    wait(g,.3);
    assert.equal(g.result,'Shot clock violation');
    assert.equal(g.points,0);
    assert.equal(g.clock,0);
  }
  const g = createGame();
  wait(g,5.88);
  release(g,.5);
  wait(g,2.9);
  near(g.clock,.02);
  assert.equal(g.points,2);
});

test('stronger helping narrows the shot window, with no change in movement', () => {
  const attempts = ['strong','uncertain','weak'].map(trait => {
    const g = createGame(trait);
    wait(g,.21);
    shoot(g,true);
    wait(g,.5);
    return g;
  });
  const [strong,neutral,weak] = attempts;
  assert.ok(strong.sweet[0] > neutral.sweet[0] && neutral.sweet[0] > weak.sweet[0]);
  assert.deepEqual(strong.ball,weak.ball);
  for (const g of attempts) near((g.sweet[0]+g.sweet[1])/2,.62);
});

test('a crossover gathers a low bounce, switches hands and can be reversed', () => {
  const g=createGame(), cole=byId(g,7);
  warmup(g,.5/1.68);
  near(g.ball.z,.121);
  assert.ok(crossover(g));
  assert.equal(crossover(g),false);
  wait(g,g.cross.gather);
  near(g.ball.z,1.02);
  wait(g,.4*.48);
  near(g.ball.z,.121);
  wait(g,.4*.52);
  assert.equal(cole.hand,-1);
  assert.equal(g.cross,null);
  assert.equal(g.ball.x<cole.x,true);
  assert.equal(crossover(g),false);
  wait(g,.17);
  assert.ok(crossover(g));
  wait(g,.56);
  assert.equal(cole.hand,1);
  assert.equal(g.crosses,2);
  assert.ok(g.ball.x>cole.x);
});

test('a feint against nearby help creates room for a left cut but costs clock', () => {
  const cross=createGame();
  step(cross,{y:1},.32);
  const straight=structuredClone(cross);
  assert.ok(crossover(cross));
  for (const g of [cross,straight]) step(g,{x:-1},.55);
  near(cross.clock,straight.clock);
  assert.ok(byId(cross,32).x>byId(straight,32).x+.5);
  assert.ok(cross.coverage<straight.coverage);
  assert.ok(cross.sweet[0]<straight.sweet[0]);
  for (const g of [cross,straight]) release(g,.5);
  assert.ok(cross.coverage+.3<straight.coverage);
  assert.ok(cross.sweet[0]<straight.sweet[0]);
  const vale=byId(straight,32);
  assert.ok(vale.jump>0 && Math.hypot(vale.vx,vale.vy)<1e-8);
  const distant=createGame();
  crossover(distant);
  wait(distant,.21);
  assert.ok(!byId(distant,32).fake);
  const late=createGame();
  wait(late,6.21);
  crossover(late);
  wait(late,.2);
  assert.equal(late.result,'Shot clock violation');
  assert.equal(crossover(late),false);
});

test('interrupted crossovers flow into a pass or shot with the receiving hand', () => {
  for (const elapsed of [.08,.32]) {
    for (const kick of [true,false]) {
      const g=createGame();
      crossover(g);
      wait(g,elapsed);
      assert.ok(kick ? pass(g,11) : shoot(g,true));
      assert.equal(crossover(g),false);
      assert.equal(g.cross,null);
      assert.equal(byId(g,7).hand,elapsed<.192 ? 1 : -1);
      assert.equal(byId(g,7).crossEntry.hand,1);
      if (kick) {
        wait(g,.91);
        assert.equal(g.owner,11);
        assert.ok(crossover(g));
        wait(g,.6);
        assert.equal(byId(g,11).hand,-1);
      } else {
        wait(g,.5);
        shoot(g,false);
        wait(g,3);
        assert.equal(g.points,2);
      }
    }
  }
});

test('a released dribble holds its launch line and gravity through a turn', () => {
  const g=createGame('strong',{practice:true});
  const p=byId(g,7);
  warmup(g,.14);
  const angle=p.angle;
  let velocity;
  for (let n=0;n<10;n++) {
    const {x,y,z}=g.ball;
    step(g,{x:-1,y:-.5,sprint:true});
    const v=[g.ball.x-x,g.ball.y-y,g.ball.z-z].map(d=>120*d);
    if (velocity) {
      near(v[0],velocity[0]);
      near(v[1],velocity[1]);
      near(v[2],velocity[2]-9.81/120);
    }
    velocity=v;
  }
  assert.ok(Math.abs(p.angle-angle)>.07);
  assert.equal(g.bounces,0);
  step(g,{},.09);
  assert.equal(g.bounces,1);
});

test('a sprint leads the dribble and a lateral slide keeps it below the hip', () => {
  function stroke(input) {
    const g=createGame('strong',{practice:true});
    const p=byId(g,7);
    const heights=[],depths=[],times=[];
    for (let i=0;i<195;i++) {
      const prev=p.progress, bounces=g.bounces;
      step(g,input);
      if (p.progress<prev) heights.push(g.ball.z);
      if (g.bounces!==bounces) {
        const forward=(g.ball.x-p.x)*Math.sin(p.angle)+(g.ball.y-p.y)*Math.cos(p.angle);
        depths.push(forward);
        times.push(g.time);
        assert.ok(g.ball.z>=.121 && g.ball.z<.17);
      }
    }
    return {heights,depths,times};
  }
  const stand=stroke({}),slide=stroke({x:1}),run=stroke({x:-1,y:.3,sprint:true});
  assert.ok(stand.heights[1]>stand.heights[0]+.08);
  assert.ok(slide.heights[1]<stand.heights[1]-.1);
  assert.ok(run.depths[1]>stand.depths[1]+.21);
  assert.ok(run.times[2]<stand.times[2]-.16);
});

test('a shot, pass or crossover finishes the descending dribble without an input delay', () => {
  for (const action of ['shoot','pass','cross']) {
    const g=createGame('strong',{practice:true});
    warmup(g,.182);
    const before={...g.ball};
    if (action==='cross') assert.ok(crossover(g));
    else if (action==='pass') assert.ok(pass(g,11));
    else assert.ok(shoot(g,true));
    assert.deepEqual(g.ball,before);
    step(g,{},.033);
    assert.ok(g.ball.z<before.z);
    if (action==='shoot') near(g.meter,.033/.8);
    let floor=g.ball.z;
    for (let i=0;i<21;i++) {
      step(g);
      floor=Math.min(floor,g.ball.z);
    }
    assert.ok(floor>=.121 && floor<.17);
    assert.equal(g.bounces,1);
    assert.ok(g.ball.z>.55);
    if (action==='shoot') {
      step(g,{},.288);
      shoot(g,false);
      assert.equal(g.timing,'Green');
    }
    step(g,{},3.93);
    assert.equal(g.phase,'live');
    assert.equal(g.clock,null);
    assert.equal(g.practice.shots,action==='shoot' ? 1 : 0);
  }
});

test('close finishes bank or go straight in without rising through the hoop', () => {
  for (const [range,left,hold] of [[.155,false,.08],[1.584,true,.08],[1.325,false,.496]]) {
    const g=createGame('strong',{practice:true}),p=byId(g,7);
    if (left) crossover(g);
    for(let n=0;n<250 && g.range>range;n++) step(g,{x:-p.x,y:-1.72-p.y,sprint:true});
    release(g,hold);
    for(let n=0;n<80 && (!g.flight || g.flight.loading);n++) step(g);
    const f=g.flight;
    assert.equal(g.timing,hold<.1 ? 'Layup' : 'Green');
    assert.equal(p.finishHand,left ? -1 : 1);
    assert.equal(!!f.bankAt,range>1);
    let touch=false;
    for(let n=0;n<140 && !g.result;n++) {
      const before=g.ball.y;
      step(g);
      const {x,y,z}=g.ball;
      // Measure to the rim tube, including ball radius.
      assert.ok(Math.hypot(Math.hypot(x,y+1.66)-.233,z-3.05)>.139);
      assert.ok(y<=-1.237-.121);
      if (f.glass && !touch) {
        assert.ok(y>-1.38 && z>3.5);
        touch=true;
      } else if (touch) assert.ok(y<=before);
    }
    assert.equal(touch,!!f.bankAt);
    assert.deepEqual(g.practice,{shots:1,made:1});
    for(let n=0;n<430 && g.phase!=='live';n++) step(g);
    assert.equal(g.phase,'live');
    assert.equal(g.clock,null);
    assert.equal(g.owner,p.id);
  }
});

test('a running pickup carries the bounce and spin into the gather', () => {
  for (const action of ['shoot','pass','cross']) {
    const g=createGame('strong',{practice:true});
    const input={x:.92,y:.37,sprint:true};
    step(g,input,.36-1/120);
    const start={...g.ball};
    step(g,input);
    const before={...g.ball};
    assert.ok(before.z>start.z && before.z<.6);
    if (action==='cross') crossover(g);
    if (action==='shoot') shoot(g,true);
    if (action==='pass') pass(g,11);
    step(g,input);
    for(const axis of ['x','y','z']) {
      const incoming=before[axis]-start[axis],outgoing=g.ball[axis]-before[axis];
      assert.ok(Math.abs(incoming-outgoing)<.016,action+' '+axis);
    }
    assert.notDeepEqual(g.ball.rotation,before.rotation);
    near(Math.hypot(...g.ball.rotation),1);
  }
});

test('a late pull-up that carries inside tap range clears the rim before the miss', () => {
  for (const switchHands of [false,true]) {
    const g=createGame('strong',{practice:true}),p=byId(g,7);
    if (switchHands) crossover(g);
    for(let i=0;i<250 && g.range>1.8;i++) step(g,{x:-p.x,y:-1.72-p.y,sprint:true});
    assert.ok(g.range>1.65);
    release(g,.77);
    assert.ok(g.range<1.65);
    assert.equal(g.timing,'Late');
    assert.equal(g.layup,false);
    let above=false;
    for(let n=0;n<200 && !g.result;n++) {
      step(g);
      const {x,y,z}=g.ball;
      if (z>3.32) above=true;
      if (!g.result) assert.ok(Math.hypot(Math.hypot(x,y+1.66)-.233,z-3.05)>.139);
    }
    assert.ok(above);
    assert.equal(g.result,'Off the rim');
    for(let i=0;i<510 && g.phase!=='live';i++) step(g);
    assert.equal(g.phase,'live');
    assert.deepEqual(g.practice,{made:0,shots:1});
  }
});

test('sprinting down the baseline opens a shot around the board and keeps the rep live', () => {
  for (const [spot,hold,expected] of [[2.66,.496,'Green'],[3.541,.798,'Late'],[-2.81,.17,'Early']]) {
    const g=createGame('strong',{practice:true}),p=byId(g,7);
    for(let n=0;n<285 && Math.hypot(spot-p.x,-.45-p.y)>.13;n++) {
      step(g,{x:spot-p.x,y:-.45-p.y,sprint:true});
    }
    const start=p.y;
    assert.ok(start>-.64 && p.vy>2.9);
    release(g,hold);
    for(let n=0;n<80 && (!g.flight || g.flight.loading);n++) step(g);
    assert.equal(g.timing,expected);
    assert.ok(g.flight.from.y<start && g.flight.duration<1.6);
    let above=false;
    for(let n=0;n<200 && !g.result;n++) {
      step(g);
      // The glass is 1.88 m across. Include the ball and the lower pads.
      const {x,y,z}=g.ball;
      if (Math.abs(x)<1.081 && y>-1.422 && y<-.988) {
        assert.ok(z>4.18);
        above=true;
      }
    }
    assert.equal(above,spot>0);
    for(let n=0;n<510 && g.phase!=='live';n++) step(g);
    assert.equal(g.phase,'live');
    assert.equal(g.clock,null);
    assert.equal(g.owner,p.id);
    assert.deepEqual(g.practice,{made:Number(expected==='Green'),shots:1});
  }
});

test('a sprint beats the first defender without stopping the dribbler or crossing bodies', () => {
  const g=createGame('strong',{practice:true}),p=byId(g,7),guard=byId(g,4);
  const ball=g.ball,team=g.players;
  const start=guard.y-p.y;
  let turned=false,pressed=false,lead=0;
  for (let i=0;i<190 && g.range>1.62;i++) {
    const {x,y}=ball;
    step(g,{y:1,sprint:true});
    const gap=Math.hypot(p.x-guard.x,p.y-guard.y);
    assert.ok(gap>.9);
    assert.ok(Math.hypot(ball.x-x,ball.y-y)<.114);
    if (gap<1.17) {
      pressed ||= p.motion.inside<-.72 && p.motion.leftArm>.73;
      turned ||= guard.vy>3.9 && Math.cos(guard.motion.heading)>.49;
    }
    lead=Math.max(lead,Math.abs(guard.x-p.x));
  }
  assert.ok(start>1.6 && guard.y-p.y<.2);
  assert.ok(pressed && turned && lead>.8);
  assert.ok(g.range<=1.62 && p.vy>5.9);
  release(g,.083);
  let board=false;
  for (let i=0;i<390 && g.phase!=='live';i++) {
    step(g);
    if (g.phase==='return') {
      board=true;
      assert.equal(g.board.id,p.id);
      if (g.ball.z<1.93) {
        const reach=(ball.x-p.x)*Math.sin(p.angle)+(ball.y-p.y)*Math.cos(p.angle);
        assert.ok(reach>.39);
      }
    }
  }
  assert.ok(board);
  assert.equal(g.phase,'live');
  assert.equal(g.ball,ball);
  assert.equal(g.players,team);
  assert.equal(g.clock,null);
  assert.equal(g.owner,p.id);
  assert.deepEqual(g.practice,{made:1,shots:1});
});

test('a sprint along either end line rounds the pad without sticking or snapping into a turn', () => {
  for (const id of [11,22]) {
    const g=createGame('strong',{practice:true}),p=byId(g,id);
    const x=id===11 ? 1 : -1;
    pass(g,id);
    for (let n=0;n<200 && g.phase==='pass';n++) step(g);
    assert.equal(g.owner,id);
    let high=-10;
    for (let n=0;n<90 && g.range>1.65;n++) {
      if (id===11 && n===11) crossover(g);
      const {vx,vy}=p;
      step(g,{x,y:n<44 ? 1 : 0,sprint:true},1/60);
      high=Math.max(high,p.y);
      if (Math.abs(p.x)<2.33) {
        assert.ok(Math.hypot(p.vx,p.vy)>3.6,'stalled at the edge');
        assert.ok(Math.hypot(p.vx-vx,p.vy-vy)<.65,'abrupt velocity change');
      }
    }
    assert.ok(high>-.95 && g.range<=1.65 && p.vy<0);
    release(g,.083);
    assert.equal(p.finishHand,-x);
    wait(g,4);
    assert.equal(g.phase,'live');
    assert.equal(g.owner,id);
    assert.equal(g.clock,null);
    assert.deepEqual(g.practice,{made:1,shots:1});
  }
});
