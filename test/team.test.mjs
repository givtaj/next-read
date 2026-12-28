import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, warmup, pass, targets, shoot, incoming, crossover, callPlay } from '../public/game.mjs';
import { teamworkTake } from '../art/teamwork.mjs';

const practice=()=>createGame('strong',{practice:true});
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const rim=p=>Math.hypot(p.x,p.y+1.66);
const pace=p=>Math.hypot(p.vx,p.vy);
function until(g,condition,limit=360) {
  for (let i=0;i<limit && !condition();i++) step(g);
  assert.ok(condition(),`Still waiting in ${g.phase} / ${g.play?.role} at ${g.time}`);
}

test('size up for one automatic pick, wave it off or call again, all without losing the dribble',()=>{
  const g=practice(),[cole]=g.players;
  warmup(g,2);
  assert.ok(!g.play);
  step(g,{},.82);
  assert.ok(!g.play);
  step(g,{},.18);
  assert.equal(g.play.role,'approach');
  assert.equal(g.play.id,22);
  assert.equal(g.play.called,false);
  assert.ok(callPlay(g,'screen'));
  step(g,{},5.8);
  assert.equal(g.play,null);
  assert.equal(g.owner,cole.id);
  assert.equal(g.phase,'live');
  const bounces=g.bounces;
  assert.ok(callPlay(g,'screen'));
  assert.ok(g.play.called);
  until(g,()=>g.play?.set);
  until(g,()=>g.play?.role==='slip');
  assert.ok(g.bounces>bounces+2);
  until(g,()=>!g.play);
  step(g,{},6);
  assert.equal(g.play,null);
  assert.equal(g.clock,null);
  assert.deepEqual(g.practice,{shots:0,made:0});
});

test('both feet must plant to screen, then the guard chases over while the big shows and the roller separates',()=>{
  const g=practice(),[cole,,ellis,wynn,bell]=g.players;
  assert.ok(callPlay(g,'screen'));
  until(g,()=>g.play?.set);
  assert.equal(ellis.route.role,'screen');
  assert.ok(ellis.motion.left.contact && ellis.motion.right.contact);
  assert.ok(ellis.motion.brace>.92);
  const mark={x:ellis.x,y:ellis.y};
  let cover=0;
  function check() {
    if (ellis.route.planted) {
      assert.ok(dist(mark,ellis)<.001 && pace(ellis)<.001);
      if (wynn.defense.role==='navigate' && bell.defense.role==='show') cover++;
    }
  }
  step(g,{},.17,check);
  step(g,{x:1,sprint:true},.375,check);
  step(g,{y:1,sprint:true},1,check);
  assert.ok(cover>36);
  assert.equal(g.play.role,'roll');
  assert.ok(cole.y>wynn.y+1.26);
  assert.ok(ellis.y>mark.y+1.15 && pace(ellis)>4.12);
  assert.ok(ellis.motion.offer>.64);
  assert.ok(pass(g,ellis.id));
  step(g);
  assert.ok(g.lead.y>ellis.y+1,'throw ahead of the roll');
  assert.ok(incoming(g) && shoot(g,true));
  assert.ok(!callPlay(g,'screen'));
  until(g,()=>g.phase==='gather');
  assert.equal(g.owner,22);
  assert.ok(pace(ellis)>2.7 && g.range<=1.65 && g.atRim);
  assert.equal(ellis.route,null);
  assert.equal(g.play,null);
});

test('a screen can slip early, roll on command, pop for a three or be rejected',()=>{
  const slip=practice();
  callPlay(slip,'screen');
  step(slip,{},.7);
  assert.ok(callPlay(slip,'cut'));
  assert.equal(slip.play.role,'slip');
  until(slip,()=>slip.play?.seal);
  assert.ok(!slip.players[2].route.planted);
  const roll=practice();
  callPlay(roll,'screen');
  until(roll,()=>roll.play?.set);
  assert.ok(callPlay(roll,'cut'));
  assert.equal(roll.play.role,'roll');
  assert.equal(roll.play.id,22);
  const pop=practice();
  assert.ok(crossover(pop));
  step(pop,{},53/120);
  callPlay(pop,'screen');
  assert.equal(pop.play.id,11);
  until(pop,()=>pop.play?.set);
  until(pop,()=>pop.play?.role==='pop');
  step(pop,{},.9);
  const lin=pop.players[1];
  assert.ok(rim(lin)>7.2 && lin.motion.offer>.93);
  assert.ok(pass(pop,11));
  until(pop,()=>pop.phase==='live');
  assert.equal(pop.shotValue,3);
  const reject=practice();
  callPlay(reject,'screen');
  until(reject,()=>reject.play?.set);
  step(reject,{x:-1,y:1,sprint:true},.77);
  assert.ok(reject.players[0].x< -2.94 && reject.players[0].y> -7.3);
  assert.ok(!reject.play?.set);
});

test('a backdoor jab draws the denial, beats it baseline, seals briefly and clears the lane',()=>{
  const g=practice(),[,lin,ellis,,bell]=g.players;
  const start=ellis.y;
  assert.ok(callPlay(g,'cut'));
  step(g,{},.14);
  assert.equal(ellis.route.role,'jab');
  assert.ok(ellis.y<start-.12 && rim(ellis)>rim(bell)+1);
  step(g,{},.86);
  assert.equal(ellis.route.role,'backdoor');
  assert.ok(rim(ellis)<rim(bell)-1 && ellis.motion.offer>.86);
  assert.ok(lin.x< -6.4 && !lin.route.cut);
  until(g,()=>g.play?.seal);
  step(g,{},.5);
  assert.equal(ellis.route.role,'seal');
  assert.ok(rim(ellis)<1.5);
  step(g,{},1.65);
  assert.equal(g.play,null);
  assert.ok(rim(ellis)>4.1);
  assert.equal(g.owner,7);
});

test('passing to a wing gives the original handler a return cut, driving at the wing sends it backdoor',()=>{
  const g=practice();
  assert.ok(pass(g,11));
  until(g,()=>g.play?.role==='give');
  assert.equal(g.play.id,7);
  assert.equal(g.owner,11);
  until(g,()=>g.play?.seal);
  assert.ok(rim(g.players[0])<1.6);
  for (const x of [-1,1]) {
    const d=practice(),wing=d.players[x<0 ? 1 : 2];
    let start;
    step(d,{x,y:1,sprint:true},1.24,()=>{
      if (d.play?.role==='backdoor') start ??= dist(wing,d.players[0]);
    });
    assert.ok(start>3.5);
    assert.equal(d.play.id,wing.id);
    assert.equal(wing.route.role,'backdoor');
    assert.ok(wing.y> -2.48 && pace(wing)>3);
  }
});

test('a straight drive lifts one outlet behind the ball and opens up a corner three against help',()=>{
  const g=practice(),[cole,lin,ellis,,bell]=g.players;
  step(g,{y:1,sprint:true},1.12);
  assert.equal(g.help.id,bell.id);
  assert.equal(lin.route.role,'lift');
  assert.equal(ellis.route.role,'drift');
  assert.ok(lin.y<cole.y-1 && ellis.y> -1.72);
  assert.ok(ellis.x>6.48 && dist(ellis,bell)>4.3 && ellis.motion.offer>.8);
  assert.deepEqual(targets(g),[11,22]);
  assert.ok(pass(g,22));
  assert.ok(!g.flight && incoming(g));
  assert.ok(shoot(g,true) && shoot(g,false));
  until(g,()=>g.phase!=='pass');
  assert.equal(g.phase,'live');
  assert.equal(g.shotValue,3);
  assert.equal(g.owner,22);
  assert.equal(g.practice.shots,0);
});

test('either hand can draw help and find a moving outlet for three without calling a play',()=>{
  for (const trait of ['weak','strong','uncertain']) {
    for (const cross of [false,true]) {
      for (let lane=-5;lane<=5;lane++) {
        const g=createGame(trait,{practice:true});
        warmup(g,.2);
        if (cross) {
          assert.ok(crossover(g));
          step(g,{},.418);
        }
        // Cole starts just left of centre. Step across before a right-side drive.
        if (lane>0) step(g,{x:1,sprint:true},.28);
        const wings=g.players.slice(1,3),guards=g.players.slice(3);
        const space=p=>Math.min(...guards.map(q=>dist(p,q)));
        // Throw at the first open signal, while the wing is still moving.
        let outlet;
        for (let i=0;i<144 && !outlet;i++) {
          step(g,{x:lane*.07,y:1,sprint:true});
          outlet=wings.find(p=>p.motion.offer>.54 && space(p)>2.58 && p.id!==g.play?.id);
        }
        assert.ok(outlet,'No kick-out on '+trait+' drive '+lane+' with cross '+cross);
        assert.equal(outlet.id,lane>0 ? 11 : 22);
        assert.equal(outlet.route.role,'drift');
        assert.ok(pace(outlet)>1);
        const other=wings.find(p=>p!==outlet);
        assert.ok(['lift','backdoor'].includes(other.route.role));
        assert.ok(pass(g,outlet.id));
        until(g,()=>g.phase==='live');
        assert.equal(g.owner,outlet.id);
        assert.equal(g.shotValue,3);
        assert.ok(space(outlet)>1.5);
        assert.equal(g.clock,null);
      }
    }
  }
});

test('an immediate slip and pass reads the new lane before the next animation frame',()=>{
  const g=practice(),[cole,lin]=g.players;
  assert.ok(pass(g,lin.id));
  until(g,()=>g.phase==='live');
  assert.ok(callPlay(g,'screen'));
  step(g,{},1.5);
  assert.equal(g.play.id,cole.id);
  assert.equal(g.play.role,'screen');
  assert.ok(callPlay(g,'cut'));
  assert.equal(g.play.role,'slip');
  assert.ok(pass(g,cole.id));
  assert.ok(lin.overhead);
  step(g);
  assert.ok(dist(cole,g.lead)>2);
  assert.ok(shoot(g,true));
  until(g,()=>g.phase==='gather');
  assert.equal(g.owner,cole.id);
  assert.ok(g.atRim && g.range<=1.65);
  assert.ok(shoot(g,false));
  until(g,()=>g.phase==='live');
  assert.equal(g.clock,null);
  assert.equal(g.practice.shots,1);
});

test('a low crossover can flow straight into a pass or pull-up without snapping the ball sideways',()=>{
  for (const id of [11,22,null]) {
    const g=practice();
    assert.ok(crossover(g));
    step(g,id ? {y:-1,sprint:true} : {x:-1,sprint:true},(id ? 79 : 61)/120);
    assert.ok(id ? pass(g,id) : shoot(g,true));
    const bounces=g.bounces;
    const dropping=g.from.fall>0;
    let last={...g.ball};
    const check=()=>{
      const travel=Math.hypot(g.ball.x-last.x,g.ball.y-last.y,g.ball.z-last.z);
      assert.ok(travel<.19,`pickup moved ${travel} m in one step`);
      last={...g.ball};
    };
    for (let i=0;i<80 && (id ? !g.flight : g.phase==='gather');i++) {
      if (!id && i===41) assert.ok(shoot(g,false));
      step(g,{},1/120,check);
    }
    assert.equal(g.bounces,bounces+Number(dropping));
    if (id) {
      until(g,()=>g.phase==='live');
      assert.equal(g.owner,id);
    } else assert.equal(g.phase,'shot');
  }
});

test('screen, cut and queued catch inputs never interrupt the timed possession',()=>{
  const g=createGame();
  const before=structuredClone(g);
  assert.ok(!callPlay(g,'screen') && !callPlay(g,'cut'));
  assert.deepEqual(g,before);
  assert.ok(pass(g,11));
  assert.ok(!incoming(g) && !shoot(g,true));
  until(g,()=>g.phase==='live');
  assert.equal(g.owner,11);
  assert.ok(g.clock<before.clock);
  assert.ok(!g.spacing && !g.play);
});

test('one continuous six-player run links a roll, a back cut and a drive-and-kick across three rebounds',()=>{
  let session,ball,people,last;
  const shots=[],marks=new Set();
  for (const {game:g,mark} of teamworkTake()) {
    session ??= g.practice;
    ball ??= g.ball;
    people ??= [...g.players];
    assert.equal(g.practice,session);
    assert.equal(g.ball,ball);
    assert.equal(g.clock,null);
    assert.notEqual(g.phase,'over');
    assert.ok(g.players.length===6 && g.players.every((p,i)=>people[i]===p));
    assert.ok(g.players.filter(p=>p.route?.cut).length<=1);
    if (mark) marks.add(mark);
    if (g.phase==='gather' && last?.phase!=='gather') {
      const p=g.players.find(q=>q.id===g.owner);
      shots.push([g.owner,g.shotValue,g.atRim,pace(p)>2.7]);
    }
    last={phase:g.phase,passes:g.passes,crosses:g.crosses};
  }
  assert.deepEqual(shots,[[22,2,true,true],[7,2,true,true],[11,3,false,false]]);
  assert.deepEqual(session,{shots:3,made:3});
  assert.deepEqual(last,{phase:'live',passes:3,crosses:2});
  assert.equal(marks.size,19);
});
