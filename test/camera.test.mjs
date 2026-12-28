import test from 'node:test';
import assert from 'node:assert/strict';
import { follow, photoAngle, photoView, project } from '../public/camera.mjs';
import { createGame, shoot, step, pass, warmup, callPlay } from '../public/game.mjs';
import { teamworkTake } from '../art/teamwork.mjs';
import { finishingTake } from '../art/finishing.mjs';

test('the follow camera frames the rim and full player on both sidelines and at the baseline', () => {
  for (const [w,h] of [[320,657],[390,844],[844,390],[1366,800],[1920,1080]]) {
    for(let x=-7.1;x<7.12;x+=.5) {
      for(let y=-11.78;y<(Math.abs(x)<1.6 ? -1.69 : -.45);y+=.46) {
        const p = {id:7,x,y};
        const g = {players:[p],owner:p.id,phase:'live',practice:true};
        const camera = follow(g,{x,y,shot:0},1/60,w/h,false);
        const foot = project(camera,p,0,1,1);
        const head = project(camera,p,1.99,1,1);
        const rim = project(camera,{x:0,y:-1.66},3.05,1,1);
        for (const [u,v] of [foot,head,rim]) {
          assert.ok(u>.094 && u<.906);
          assert.ok(v>.094 && v<.885);
        }
        assert.ok(head[1]<foot[1] && rim[1]<head[1]);
      }
    }
  }
});

test('the practice camera keeps the ball, feet and rim in view on both baseline drives', () => {
  const views=[390/844,844/390,1366/768].map(aspect=>({aspect}));
  let frame=0;
  for (const {game:g} of finishingTake()) {
    if (frame++%2) continue;
    const p=g.players.find(q=>q.id===g.owner);
    for (const view of views) {
      view.pivot??={x:p.x,y:p.y,shot:0};
      const camera=follow(g,view.pivot,1/60,view.aspect,false);
      const [x,y]=project(camera,g.ball,g.ball.z,1,1);
      const [u,v]=project(camera,{x:0,y:-1.66},3.05,1,1);
      assert.ok(x>.09 && x<.91 && y>.09 && y<.91,'ball left the frame');
      assert.ok(u>.09 && u<.91 && v>.09 && v<.91,'rim left the frame');
      if (g.phase!=='pass') {
        const [left,feet]=project(camera,p,0,1,1);
        assert.ok(left>.09 && left<.91 && feet<.89,'landing out of view');
      }
    }
  }
});

test('the practice camera can see a wide bounce on a hard retreat', () => {
  const g=createGame('strong',{practice:true}),p=g.players[0];
  const pivot={x:p.x,y:p.y,shot:0};
  const aspect=390/844;
  let widened=false;
  for (let i=0;i<38;i++) {
    step(g,{x:-.78,y:-.54,sprint:true},1/60);
    const lens=follow(g,pivot,1/60,aspect,false);
    const [u,v]=project(lens,g.ball,g.ball.z,1,1);
    assert.ok(u>.05 && u<.95 && v>.05 && v<.95);
    widened ||= pivot.room>.01;
  }
  assert.ok(widened);
});

test('courtside photos frame all six players without changing the shot', () => {
  const game=createGame('strong',{practice:true});
  shoot(game,true);
  step(game,{},.477);
  const snapshot=structuredClone(game);
  assert.ok(game.players.some(p=>p.jump>0));
  for (const p of game.players) {
    const angle=photoAngle(game,p);
    for (const aspect of [320/657,1366/768,844/390]) {
      const lens=photoView(p,aspect,angle,-.105,0);
      assert.ok(lens.focus>1);
      const [x,low]=project(lens,p,p.jump,1,1);
      const [,high]=project(lens,p,p.jump+1.97,1,1);
      assert.ok(Math.abs(x-.5)<1e-10 && high>.008 && low<1 && low>high);
      const wide=photoView(p,aspect,angle,-.105,0,game.players);
      const [framed]=project(wide,p,p.jump+1.12,1,1);
      assert.ok(framed>.34 && framed<.66);
      if (aspect<1) assert.deepEqual(wide,lens);
    }
  }
  assert.deepEqual(game,snapshot);
});

test('the photo orbit stays inside the fence at the baseline and sidelines', () => {
  const p={x:7.12,y:-.45,jump:0};
  for (let turn=0;turn<6.28;turn+=.07) {
    const {eye:[x,y,z]}=photoView(p,16/9,turn,-.35,-.42);
    assert.ok(x<8.531 && y<1.261 && z>=.18);
    assert.ok(Math.abs((x-p.x)*Math.cos(turn)-(y-p.y)*Math.sin(turn))<1e-10);
  }
});

test('orbiting a finish keeps the entire sightline clear of the padded post, glass and net', () => {
  for (const [x,y] of [[0,-1.85],[1.83,-1.13],[-2.25,-.6],[0,-3.69],[.35,-4.31],[-.83,-2.16]]) {
    const p={team:'offense',x,y,jump:.51,action:'layup'};
    const q={team:'defense',x:x+.93,y:y-.61};
    for (const a of [390/844,16/9]) for (const zoom of [-.42,0,1]) {
      for (let i=0;i<120;i++) {
        const angle=i*Math.PI/60;
        const {eye,forward,focus}=photoView(p,a,angle,.49,zoom,[p,q]);
        assert.ok(focus>1);
        for (let t=0;t<=focus;t+=.043) {
          const u=eye[0]+t*forward[0],v=eye[1]+t*forward[1],h=eye[2]+t*forward[2];
          if (Math.abs(u)<.32) assert.ok(v<.62,'camera behind the padding');
          if (Math.abs(u)<1.07 && v>=-1.42 && v<=-1) assert.ok(h<2.77,'camera in backboard');
          if (Math.abs(u)<.16 && v>=-.8) assert.ok(h<2.53,'camera in support strut');
          if (Math.hypot(u,v+1.66)<.36) assert.ok(h<2.57,'camera in net');
        }
      }
    }
  }
});

test('the practice camera follows both sides of the pick, the return cut and the kick-out',()=>{
  const views=[320/657,390/844,844/390,1366/768].map(aspect=>({aspect}));
  const seen=new Set();
  let tick=0;
  for (const {game:g} of teamworkTake()) {
    if (tick++%2) continue;
    const owner=g.players.find(p=>p.id===g.owner);
    for (const view of views) {
      view.pivot ??= {x:owner.x,y:owner.y,shot:0};
      const camera=follow(g,view.pivot,1/60,view.aspect,false);
      function visible(p,z) {
        const [u,v]=project(camera,p,z,1,1);
        assert.ok(Math.min(u,1-u,v,1-v)>.09,`Out of frame at tick ${tick}, aspect ${view.aspect}`);
      }
      visible(g.ball,g.ball.z);
      visible({x:0,y:-1.66},3.05);
      if (g.phase!=='pass') visible(owner,0);
      if (g.play && g.time-g.play.start>.29) {
        const mate=g.players.find(p=>p.id===g.play.id);
        visible(mate,0);
        visible(mate,2);
        seen.add(g.play.role);
      }
    }
  }
  assert.deepEqual([...seen],['approach','screen','roll','backdoor']);
});

test('the phone camera eases back for a retreat dribble into a pick',()=>{
  const g=createGame('strong',{practice:true}),[cole]=g.players;
  warmup(g,.42);
  const pivot={x:cole.x,y:cole.y,shot:0};
  let previous,sawPick=false;
  for (let i=0;i<200;i++) {
    if (i===36) assert.ok(callPlay(g,'screen'));
    step(g,i<36 ? {x:-.4,y:-1,sprint:true} : {},1/60);
    const lens=follow(g,pivot,1/60,390/844,false);
    if (previous) assert.ok(Math.abs(lens.span[0]/previous-1)<.067);
    previous=lens.span[0];
    const [x,y]=project(lens,g.ball,g.ball.z,1,1);
    assert.ok(Math.min(x,y,1-x,1-y)>.08);
    if (g.play?.set) sawPick=true;
  }
  assert.ok(sawPick);
});

test('passing to a wing leaves room for the give-and-go behind the new owner',()=>{
  for (const id of [11,22]) {
    const g=createGame('strong',{practice:true}),cole=g.players[0];
    const pivot={x:cole.x,y:cole.y,shot:0};
    assert.ok(pass(g,id));
    let cut=0,previous;
    for (let i=0;i<151;i++) {
      step(g,{},1/60);
      const camera=follow(g,pivot,1/60,390/844,false);
      if (previous) assert.ok(Math.abs(camera.span[0]/previous-1)<.09);
      previous=camera.span[0];
      if (g.play?.role==='give' && g.time-g.play.start>.4) {
        cut++;
        for (const p of [cole,g.players.find(q=>q.id===id)]) {
          const [x,y]=project(camera,p,1,1,1);
          assert.ok(Math.min(x,y,1-x,1-y)>.08);
        }
      }
    }
    assert.ok(cut>45);
  }
});
