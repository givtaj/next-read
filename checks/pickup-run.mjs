// Play every pairing and 21 until the final score using only normal inputs.
// Run from the repository root with node checks/pickup-run.mjs [rounds] [seed] [handles].
import assert from 'node:assert/strict';
import { createGame, step, shoot, crossover, dunk, handles } from '../public/game.mjs';
import { canDunk, finishes } from '../public/dunk.mjs';
import { tide, flare } from '../public/pickup.mjs';

const rounds=Number(process.argv[2] ?? 2), seed=Number(process.argv[3] ?? 62024);
assert.ok(Number.isSafeInteger(rounds) && rounds>0);
assert.ok(Number.isSafeInteger(seed) && seed>=0 && seed<=0xffffffff);
const extended=process.argv[4]==='handles';
assert.ok(!process.argv[4] || extended,'Use handles to mix in new moves and box outs');
const duels=tide.flatMap(id=>flare.map(opp=>[id,opp]));
const summary={rounds,seed,duels:0,twentyOne:0,shots:0,freeThrows:0,rebounds:0,dunks:0,
  crossovers:0,clears:0,contests:0,busts:0,seconds:0,longestPhase:0};

const tally=()=>Object.fromEntries(handles.map(key=>[key,0]));
if (extended) Object.assign(summary,{moves:tally(),cpu:tally(),chains:0,boxes:0,seals:0});

function play(duel,index,guard,contest) {
  const mode=duel ? '1x1' : '21';
  const g=createGame('strong',{mode,duel});
  const m=g.match;
  const start=(seed+index*1361+m.ids[0]*701+m.ids[1]*47+Number(guard)*3+Number(contest)*17)>>>0;
  let state=start;
  const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  let move,approach,release,style,switched,previous='',since=0,flight=null;
  let lastCross,boxed=false,sealed=false;
  const fail=reason=>{
    throw Error(JSON.stringify({reason,mode,duel,index,guard,contest,start,time:g.time,owner:g.owner,
      phase:g.phase,clear:m.clear,free:m.free,stats:m.stats,ball:g.ball,
      players:g.players.map(({id,x,y,action})=>({id,x,y,action}))}));
  };
  while (g.phase!=='over') {
    const human=g.owner===m.human;
    const key=[g.phase,g.owner,m.clear,g.timing,g.result].join('/');
    if (previous!==key) {
      previous=key;
      since=g.time;
      if (g.phase==='live') {
        switched=false;
        if (m.clear) summary.clears++;
        // Vary pull-up depth, release accuracy and direction of the drive.
        approach=m.free ? 0 : random()<.32 ? .08 : .38+1.66*random();
        release=random()<.62 ? .62 : random()<.5 ? .14 : .91;
        style=finishes[random()<.5 ? 0 : 1];
        move={x:.94*(random()-.5),y:1,sprint:true};
      }
    }
    const age=g.time-since;
    summary.longestPhase=Math.max(summary.longestPhase,age);
    if (age>9 || g.time>600) fail('No finish');
    if (!Number.isFinite(g.ball.x+g.ball.y+g.ball.z+g.range) || g.clock!==null) fail('Invalid court state');
    if (g.phase==='shot' && g.result && flight!==g.flight) {
      flight=g.flight;
      if (g.dunk) summary.dunks++;
      if (m.next?.bust) {
        assert.equal(mode,'21');
        assert.equal(m.stats[g.owner].points,15);
        assert.notEqual(m.next.id,g.owner);
        assert.equal(m.next.free,0);
        summary.busts++;
      }
    }
    let input={guard};
    if (extended && g.cross && lastCross!==g.cross) {
      lastCross=g.cross;
      if (!human) summary.cpu[g.cross.move]++;
    }
    if (extended && g.phase==='shot' && !g.flight.made) {
      input.box=(index+Number(guard)+Number(contest))%4!==0 &&
        g.flight.elapsed-g.flight.duration<.09+.13*(index%4);
      const p=g.players.find(q=>q.id===m.human);
      if (p.boxing && !boxed) { boxed=true; summary.boxes++; }
      if (p.seal>.25 && !sealed) { sealed=true; summary.seals++; }
    } else boxed=sealed=false;
    if (human && g.cross?.after) {
      if (g.cross.after.type==='shot' && !g.released && g.meter>=release) assert.ok(shoot(g,false));
    } else if (human && g.phase==='live') {
      if (m.clear) input={y:-1,sprint:true};
      else if (canDunk(g) && age<approach) assert.ok(dunk(g,style));
      // Occasionally shoot from deep at 20 to exercise a bust and the
      // resulting change of possession before playing on to exactly 21.
      else if (age<approach || index%2 && m.stats[m.human].points===20 && g.shotValue===2) {
        input=move;
        if (extended) {
          if ((!switched || g.cross) && random()<.074) {
            const move=handles[Math.floor(handles.length*random())];
            const follow=!!g.cross;
            if (crossover(g,move)) {
              if (follow) summary.chains++;
              summary.moves[move]++;
              switched=true;
            }
          }
        } else if (!switched && random()<.025) switched=crossover(g);
      } else assert.ok(shoot(g,true));
    } else if (human && g.phase==='gather' && !g.released && g.meter>=release) {
      assert.ok(shoot(g,false));
    } else if (!human && contest && g.phase==='gather' && !m.free && !m.hands) {
      if (shoot(g,true)) summary.contests++;
    }
    step(g,input,1/60);
  }
  assert.ok(m.ids.includes(m.winner));
  assert.equal(m.ids.filter(id=>m.stats[id].points>=m.target).length,1);
  if (!duel) assert.equal(m.stats[m.winner].points,21);
  const stats=Object.values(m.stats);
  const boards=stats.reduce((n,p)=>n+p.boards,0);
  // Every miss in a completed game has resolved to a single live rebound.
  const misses=stats.reduce((n,p)=>n+p.shots-p.made+(p.freeShots ?? 0)-(p.freeMade ?? 0),0);
  assert.equal(boards,misses);
  summary[duel ? 'duels' : 'twentyOne']++;
  summary.rebounds+=boards;
  summary.crossovers+=g.crosses;
  summary.seconds+=g.time;
  for (const p of stats) {
    summary.shots+=p.shots;
    summary.freeThrows+=p.freeShots ?? 0;
  }
}
for (let round=0;round<rounds;round++) {
  for (const guard of [true,false]) for (const contest of [true,false]) {
    for (const duel of [...duels,undefined]) play(duel,round,guard,contest);
  }
}
console.log('PASS',JSON.stringify(summary));
