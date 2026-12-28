// The same two exchanges can be stepped interactively or inspected
// frame by frame in Blender. Inputs below are at the game's 120 Hz.
import { createGame, step, shoot, crossover, dunk, warmup } from '../public/game.mjs';
import { canDunk } from '../public/dunk.mjs';
import { follow } from '../public/camera.mjs';

function sequence(game) {
  const pivot={};
  let tick=0, nextMark;
  function* run(input,done,label) {
    if (label) nextMark=label;
    for (let i=0;typeof done==='function' ? !done() : i<done;i++) {
      if (i>=960) throw Error('Stopped in '+label+' at '+game.time);
      const {eye,forward,span}=follow(game,pivot,1/120,1.6,false);
      const p=game.players.find(p=>p.id===game.owner);
      const focus=Math.hypot(p.x-eye[0],p.y-eye[1],1.45+p.jump-eye[2]);
      const aim=eye.map((v,k)=>v+focus*forward[k]);
      // The export samples alternate ticks. Keep the marker on an
      // exported frame, even when the gather begins on an odd tick.
      const mark=tick++%2 ? undefined : nextMark;
      if (mark) nextMark=undefined;
      yield {game,view:{eye,aim,size:span[0],focus},mark};
      step(game,input);
    }
  }
  return run;
}

export function* duelTake() {
  const g=createGame('strong',{mode:'1x1',duel:[22,32]});
  const run=sequence(g);
  warmup(g,.7);
  crossover(g);
  yield* run({x:-1,y:1,sprint:true},48,'Ellis vs Vale');
  yield* run({y:1,sprint:true},50,'Left lane');
  yield* run({x:1,y:1,sprint:true},()=>canDunk(g));
  if (!dunk(g,'Windmill')) throw Error('No lane for Ellis');
  yield* run({},()=>g.owner===32,'Left-hand windmill');
  yield* run({guard:true},()=>g.phase==='gather','Guard Vale');
  if (g.dunk!=='Tomahawk') throw Error('Vale missed the drive');
  shoot(g,true);
  yield* run({guard:true},()=>g.phase==='shot','Vale answers');
  shoot(g,false);
  yield* run({},()=>g.owner===22);
  if (g.match.stats[22].points!==1 || g.match.stats[32].points!==1) {
    throw Error('Incomplete duel take');
  }
}

export function* twentyOneTake() {
  const g=createGame('strong',{mode:'21'});
  const run=sequence(g);
  for (const [title,hold] of [['Game of 21',60],['At the line',60],['Live miss',30]]) {
    if (!shoot(g,true)) throw Error('No shot in '+title);
    yield* run({},hold,title);
    shoot(g,false);
    if (hold===60) yield* run({},()=>g.phase==='live');
  }
  yield* run({guard:true},()=>g.phase==='live','Chase the rebound');
  if (g.owner===7 || !g.match.clear) throw Error('Expected a defensive board');
  yield* run({guard:true},()=>!g.match.clear,'Clear the arc');
  yield* run({guard:true},()=>g.phase==='gather');
  shoot(g,true);
  yield* run({guard:true},()=>g.phase==='shot','Hands up');
  shoot(g,false);
  yield* run({guard:true},()=>g.phase==='live');
  if (g.match.stats[7].points!==3 || !g.match.stats[7].freeMade) {
    throw Error('Incomplete free throw take');
  }
}
