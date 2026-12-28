import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, shoot, pass } from '../public/game.mjs';
import { createChart, chartLimit, recordAttempt, practiceRuns } from '../public/practice.mjs';

const practice = (trait='strong') => createGame(trait,{practice:true});

test('spots describe the release even as the shooter moves for the rebound', () => {
  const g=practice();
  const shooter=g.players.find(p=>p.id===7);
  assert.ok(shoot(g,true));
  step(g,{},.496);
  assert.ok(shoot(g,false));
  const {x,y}=shooter;
  assert.equal(g.phase,'shot');
  assert.equal(g.shotValue,3);
  assert.equal(g.chart.recent.length,0);
  assert.equal(g.practice.shots,0);
  step(g,{x:1,y:1,sprint:true},4.5);
  assert.equal(g.phase,'live');
  assert.ok(Math.hypot(shooter.x-x,shooter.y-y)>1);
  assert.deepEqual(g.chart,{
    recent:[{x,y,value:3,made:true,timing:'Green'}],
    streak:1,best:1,threes:1,madeThrees:1,
  });
  assert.deepEqual(g.practice,{made:1,shots:1});
  assert.ok(shoot(g,true));
  step(g,{},.25);
  assert.ok(shoot(g,false));
  const miss={x:shooter.x,y:shooter.y,value:g.shotValue,made:false,timing:'Early'};
  step(g,{},5);
  assert.deepEqual(g.chart.recent.at(-1),miss);
  assert.equal(g.chart.streak,0);
  assert.equal(g.chart.best,1);
  assert.equal(g.chart.threes,1+Number(miss.value===3));
  assert.equal(g.chart.madeThrees,1);
  assert.deepEqual(g.practice,{made:1,shots:2});
});

test('only the chart rolls over after 40 shots, including a streak longer than the chart', () => {
  const c=createChart();
  const spot={x:0,y:-4,value:2};
  for (let n=1;n<=10000;n++) {
    spot.x=(n%81)/10;
    spot.value=n%2===0 ? 3 : 2;
    const made=n<=80 || n%10!==0;
    recordAttempt(c,spot,made,made ? 'Green' : 'Late');
    assert.equal(c.recent.length,Math.min(n,chartLimit));
  }
  spot.x=0;
  assert.equal(chartLimit,40);
  assert.equal(c.recent[0].x,(9961%81)/10);
  assert.equal(c.recent.at(-1).x,(10000%81)/10);
  assert.equal(c.threes,5000);
  assert.equal(c.madeThrees,4008);
  assert.equal(c.best,89);
  assert.equal(c.streak,0);
  assert.deepEqual(createChart(),{recent:[],streak:0,best:0,threes:0,madeThrees:0});
});

test('one suspended run per matchup keeps the same pass, camera and roster', () => {
  const saves=practiceRuns(), g=practice(), other=practice('weak');
  assert.ok(pass(g,11));
  step(g,{},.23);
  assert.equal(g.phase,'pass');
  const pivot={x:1,y:-4,shot:0};
  const {ball,players,time}=g;
  saves.keep(g,pivot,true,false);
  saves.keep(other,{x:2,y:-6,shot:1},false,true);
  const challenge=createGame('strong');
  assert.equal(challenge.practice,null);
  assert.equal(challenge.chart,null);
  step(challenge,{},7);
  assert.equal(challenge.phase,'over');
  saves.keep(challenge,pivot,false,true);
  assert.ok(saves.has('strong'));
  assert.ok(saves.has('weak'));
  assert.equal(saves.take('uncertain'),undefined);
  const saved=saves.take('strong');
  assert.equal(saved.game,g);
  assert.equal(saved.pivot,pivot);
  assert.ok(saved.high);
  assert.ok(!saved.clean);
  assert.equal(saved.game.time,time);
  assert.equal(saved.game.players,players);
  assert.equal(saved.game.ball,ball);
  assert.equal(saved.game.phase,'pass');
  assert.ok(!saves.has('strong'));
  assert.equal(saves.take('strong'),undefined);
  step(saved.game,{},1);
  assert.equal(g.owner,11);
  assert.equal(g.clock,null);
  assert.equal(g.phase,'live');
  assert.equal(saves.take('weak').game,other);
  assert.deepEqual(g.practice,{made:0,shots:0});
});
