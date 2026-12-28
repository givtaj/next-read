// Play entire friend games with independent gamepads, every bot count,
// varied release and contest timings. No network, server or browser needed.
import assert from 'node:assert/strict';
import { newCourt, advanceCourt, applyControl } from '../public/room-game.mjs';
import { canDunk, finishes } from '../public/dunk.mjs';
import { handles } from '../public/game.mjs';
import { handsUp } from '../public/pickup.mjs';

const rounds=Number(process.argv[2]??2),seed=Number(process.argv[3]??20261228);
assert(Number.isSafeInteger(rounds) && rounds>0 && Number.isSafeInteger(seed));
let state=seed;
const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
for (const bots of [0,1,2]) {
  const report={bots,rounds,seed,shots:0,boards:0,freeThrows:0,crosses:0,dunks:0,
    seconds:0,possessions:{},wins:{}};
  for (let i=0;i<rounds;i++) {
    const court=newCourt(bots);
    const g=court.game,m=g.match;
    let last='',since,release,drive,side,change;
    const describe=()=>JSON.stringify({seed,bots,i,frame:court.frame,owner:g.owner,
      phase:g.phase,clear:m.clear,free:m.free,stats:m.stats,ball:g.ball,
      feet:g.players.map(({id,x,y,action})=>({id,x,y,action}))});
    while (g.phase!=='over') {
      const key=[g.owner,g.phase,g.result,m.checks,m.clear].join('/');
      if (key!==last) {
        since=g.time;
        last=key;
        if (g.phase==='live') {
          if (!m.clear) report.possessions[g.owner]=(report.possessions[g.owner]??0)+1;
          release=random()<.65 ? .62 : random()<.45 ? .112 : .89;
          drive=m.free ? 0 : random()<.35 ? .13 : .4+1.57*random();
          side=Math.round(99*(random()-.5));
          change=0;
        }
        if (g.phase==='shot' && g.dunk && !g.result) report.dunks++;
      }
      const age=g.time-since;
      if (age>10 || g.time>640 || !Number.isFinite(g.range+g.ball.x+g.ball.y+g.ball.z) ||
          g.players.some(p=>!Number.isFinite(p.x+p.y+p.vx+p.vy))) throw Error(describe());
      for (const id of m.seats) {
        const owner=id===g.owner;
        let x=0,y=0,flags=2,act='';
        if (g.phase==='shot' && !g.flight.made) {
          if ((i+id)%4 && g.flight.elapsed-g.flight.duration<.13+.14*(i%4)) flags|=4;
        } else if (owner && (g.cross?.after || g.phase==='gather')) {
          if (!g.released && !g.dunk && g.meter>=release) act='release';
        } else if (owner && g.phase==='live') {
          if (m.clear) {
            y=-127; flags=1;
            if (age>1.3) x=g.players.find(p=>p.id===id).x>0 ? 96 : -96;
          } else if (canDunk(g,id) && age<drive) {
            act=finishes[i%2];
          } else if (age<drive || m.stats[id].points===20 && g.shotValue===2 && age<2.1) {
            flags=1; x=side; y=127;
            if ((!change || g.cross) && random()<.125) {
              act=handles[Math.floor(random()*handles.length)];
              change++;
            }
          } else act='shoot';
        } else if (!owner && !m.free && g.phase==='gather' && !handsUp(m,id) && (i+id)%3) {
          act='contest';
        }
        assert(applyControl(court,id,[(court.seen[id]??0)+1,x,y,flags,act]));
      }
      advanceCourt(court,court.frame+4);
    }
    const stats=Object.values(m.stats);
    assert.equal(stats.filter(s=>s.points>=m.target).length,1);
    assert(m.stats[m.winner].points>=m.target);
    if (bots) assert.equal(m.stats[m.winner].points,21);
    const rebound=stats.reduce((n,s)=>n+s.boards,0);
    const missed=stats.reduce((n,s)=>n+s.shots-s.made+(s.freeShots??0)-(s.freeMade??0),0);
    assert.equal(rebound,missed,describe());
    report.wins[m.winner]=(report.wins[m.winner]??0)+1;
    report.boards+=rebound;
    report.seconds+=g.time;
    report.crosses+=g.crosses;
    for (const p of stats) {
      report.shots+=p.shots;
      report.freeThrows+=p.freeShots??0;
    }
  }
  console.log('PASS',JSON.stringify(report));
}
