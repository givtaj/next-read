import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, shoot, crossover, pass } from '../public/game.mjs';
import { defenseTake } from '../art/defense.mjs';
import { shadeLane } from '../public/contact.mjs';

const practice=()=>createGame('strong',{practice:true});
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

test('the first step reads the ball after the bounce, in either direction', () => {
  const reads=[];
  for (const [owner,match] of [[7,4],[22,15],[11,32]]) {
    const g=practice();
    const p=g.players.find(q=>q.id===match);
    if (owner!==7) {
      pass(g,owner);
      for (let k=0;k<200 && g.phase==='pass';k++) step(g);
    }
    assert.equal(g.owner,owner);
    step(g,{},20/120);
    const reactions=[];
    for (const side of [-1,1]) {
      assert.ok(crossover(g));
      const {start}=g.cross;
      if (owner===7 && side<0) assert.ok(start-g.time>.15,'low dribble must come up first');
      for (let i=0;i<103;i++) {
        step(g);
        if (g.time<start+.07) assert.ok(!p.fake,'guard moved on the input');
        if (p.fake && p.fake.start===g.time) {
          assert.equal(p.fake.side,side);
          assert.equal(p.defense.role,'bite');
          assert.ok(g.time-start<.12);
          reactions.push({delay:g.time-start,...p.fake});
        }
      }
      assert.equal(g.cross,null);
      assert.equal(p.fake,null);
    }
    assert.equal(reactions.length,2);
    assert.ok(reactions[1].power<.8*reactions[0].power,'repeating the fake should have less effect');
    reads.push(reactions[0]);
  }
  const [guard,wing,big]=reads;
  assert.ok(guard.delay<wing.delay && wing.delay<big.delay);
  assert.ok(guard.power>big.power && guard.stop<big.stop);
});

test('a defender still several steps away keeps closing through a crossover', () => {
  const g=practice(),[,,ellis,,bell]=g.players;
  step(g,{x:.08,y:1,sprint:true},1);
  pass(g,22);
  for (let i=0;i<200 && g.phase==='pass';i++) step(g);
  assert.equal(g.owner,22);
  const gap=dist(ellis,bell);
  assert.ok(gap>3.5);
  assert.ok(crossover(g));
  step(g,{},.68,()=>{
    assert.ok(!bell.fake);
    assert.ok(!g.help);
  });
  assert.equal(g.crosses,1);
  assert.ok(dist(ellis,bell)<gap-1.6);
});

test('the jab plants an outside foot, brakes, then opens the hips to chase', () => {
  let plant,pinned=0,braked=false,chased=false;
  for (const {game:g} of defenseTake()) {
    if (g.phase==='gather') break;
    const [cole,,,wynn]=g.players,m=wynn.motion;
    const foot=m.left;
    if (!plant && foot.contact && m.bite<-.5) {
      assert.ok(wynn.vx>1 && cole.vx< -3);
      assert.ok(foot.x>wynn.x+.25);
      plant=[foot.x,foot.y];
    }
    if (plant && foot.contact && Math.abs(foot.x-plant[0])<.01) {
      assert.deepEqual([foot.x,foot.y],plant);
      pinned++;
      if (wynn.vx<-.25) braked=true;
    }
    if (wynn.defense?.role==='pursuit' && wynn.y<cole.y) {
      assert.ok(braked);
      assert.ok(wynn.vy>3 && wynn.x>cole.x+.55);
      const look=Math.atan2(cole.x-wynn.x,cole.y-wynn.y);
      assert.ok(Math.cos(m.heading+m.glance-look)>.65);
      chased=true;
    }
  }
  assert.ok(pinned>=10 && chased);
});

test('one helper rotates while the other splits, then closes on the flight of the kick-out', () => {
  let first,second,close,brake,contest;
  let players;
  for (const {game:g} of defenseTake()) {
    const [cole,lin,,wynn,bell,vale]=g.players;
    players ??= g.players.slice();
    assert.ok(g.players.every((p,i)=>p===players[i]));
    assert.equal(g.clock,null);
    assert.notEqual(g.phase,'over');
    if (g.phase==='live' && g.range<2 && g.help?.amount>.65) {
      const help=g.players.find(p=>p.id===g.help.id);
      if (cole.x<-.8) {
        assert.equal(help,bell);
        assert.equal(vale.defense.role,'split');
        first=true;
      }
    }
    if (g.phase==='pass') {
      if (!g.flight || g.flight.elapsed<.06) {
        assert.equal(vale.defense.role,'help');
        assert.equal(bell.defense.role,'split');
        second=true;
      } else if (vale.defense.role==='closeout') {
        assert.ok(!g.help);
        assert.ok(dist(vale,lin)<5.9);
        if (vale.vx< -4.4) close=true;
      }
    }
    if (g.phase==='gather' && g.owner===11 && vale.contestAt) {
      assert.ok(close && vale.defense.role==='closeout');
      if (Math.hypot(vale.vx,vale.vy)<.2) brake=true;
    }
    if (wynn.jump>.22 && bell.challenge?.vertical) {
      assert.equal(bell.jump,0);
      assert.equal(bell.action,'contest');
      contest=true;
    }
  }
  assert.ok(first && second && close && brake && contest);
});

test('a late teammate cannot send a defender back across a return pass in flight', () => {
  const g=practice();
  const [,lin,,wynn,bell,vale]=g.players;
  Object.assign(bell,{x:1.45,y:-2.2});
  Object.assign(lin,{x:-2.71,y:-10.46,vx:2,vy:-4.7});
  Object.assign(vale,{x:-1.62,y:-9.31,vx:.87,vy:-1.56});
  g.phase='return';
  g.flight={elapsed:.51};
  const clear=shadeLane(vale,bell,lin,g);
  assert.ok(clear.x>0);
  // Wynn is a step behind Vale. Changing sides now would put Vale's
  // head between the ball and the receiver.
  Object.assign(wynn,{x:-.49,y:-8.91});
  assert.deepEqual(shadeLane(vale,bell,lin,g),clear);
});

test('the timed rebound stays secured through the replay without starting a practice return', () => {
  for (const tap of [false,true]) {
    const g=createGame();
    if (tap) step(g,{y:1,sprint:true},73/120);
    shoot(g,true);
    step(g,{},tap ? .075 : .5);
    shoot(g,false);
    step(g,{},4,()=>assert.notEqual(g.phase,'return'));
    assert.equal(g.phase,'over');
    assert.ok(g.board.held);
    const p=g.players.find(q=>q.id===g.board.id);
    assert.equal(p.action,'rebound');
    assert.ok(dist(p,g.ball)<.61 && g.ball.z>1.18);
    assert.ok(g.flight.elapsed-g.flight.duration<1.11);
  }
});
