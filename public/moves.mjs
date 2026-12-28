// A continuous, reproducible possession for the move guide and Blender.
// It only uses the same inputs as a game against Bell. No prerecorded poses.
import { createGame, step, shoot, crossover, dunk } from './game.mjs';
import { canDunk } from './dunk.mjs';
import { follow } from './camera.mjs';

export const chapters=[
  ['hesi','Hesitation','U','Hesi','Pause at the hip. Call the next move on the way up.'],
  ['legs','Between the legs','Y','Legs','Plant one foot ahead. Switch hands under that thigh.'],
  ['inout','In-and-out','I','In-out','Fake the switch. Push off with the same hand.'],
  ['wrap','Behind the back','L','Wrap','Send it behind your hips to protect the ball.'],
  ['snatch','Snatch-back','O','Snatch','Pull back across your body to make room for a shot.'],
  ['guard','Stay in front','X','Guard','Hold to track the ball. Contest as Bell gathers.'],
  ['box','Box out','B','Box out','Get inside. Hold to seal, then release to chase.'],
  ['clear','Clear the arc','Shift + S','Stick ↓','After a defensive rebound, get beyond the arc.'],
  ['double','Double crossover','X  X','Cross ×2','Tap twice. Sprint right as the ball comes back.'],
  ['windmill','Windmill','J','Windmill','Turn up the lane and tap Windmill when the path opens.'],
];

const mix=(a,b,t)=>a+(b-a)*t;
function ease(t) {
  t=Math.min(1,Math.max(0,t));
  return t*t*(3-2*t);
}

// Keep the shoes visible on the split step, then swing behind the player
// to see the ball clear his back. The normal follow shot covers long runs.
function track(g,camera,part,aspect) {
  const p=g.players[0];
  const wide=follow(g,camera.wide,1/120,aspect,false);
  const x=camera.x=mix(camera.x ?? p.x,p.x,.112);
  const y=camera.y=mix(camera.y ?? p.y,p.y,.112);
  const close=(angle,d,z,aim,width,height)=>{
    const eye=[aim[0]+d*Math.sin(angle),aim[1]-d*Math.cos(angle),z];
    const focus=Math.hypot(d,z-aim[2]);
    return {eye,aim,size:Math.max(width,height*aspect)/(2*focus),focus};
  };
  if (part<=2) {
    return close(2.194-.331*ease((g.time-1.11)/.915),4.193,1.076,[x,y+.297,.765],3.08,3.33);
  }
  if (part===3 || part===4 && g.phase!=='shot') {
    const lift=g.phase==='gather' ? ease((g.time-g.start)/.51) : 0;
    return close(-.55+.47*ease((g.time-2.16)/1.44),3.85+.52*lift,.965+.85*lift,
      [x,y+.24,.707+.58*lift],3.57,3.54+.785*lift);
  }
  if (part===6 && (g.phase==='return' || g.flight.elapsed-g.flight.duration>-.21)) {
    return close(.225,5.02,1.54,[.52,-2.36,1.55],4.14,5.127);
  }
  if (part===7) {
    return close(1.05,6.42,1.99,[x,y+.06,.813],3.74,4.47);
  }
  if (part===8 && g.cross) {
    return close(-.42,3.94,1.05,[x,y+.34,.77],3.52,3.61);
  }
  if (part===8) {
    // At the second catch cut to the oncoming drive. Track both hips
    // as the runner gets his shoulder past the defender.
    const q=g.players[1];
    const turn=ease((p.y+7.82)/4.3);
    return close(2.46+.414*turn,4.14,1.08,
      [mix(p.x,q.x,.365),mix(p.y,q.y,.305)+.164,.65],3.54,3.54);
  }
  if (part===9) {
    return close(1.34+.42*ease((g.time-g.start)/1.48),5.47,1.54,[.31,-2.53,1.48],4.86,5.078);
  }
  const {eye,forward,span}=wide;
  const focus=Math.hypot(eye[0]-x,eye[1]-y,eye[2]-1.46);
  return {eye,aim:eye.map((v,k)=>v+focus*forward[k]),size:span[0],focus};
}

export function* moveTake(aspect=1.6) {
  const g=createGame('strong',{mode:'1x1',duel:[7,15]});
  const cole=g.players[0],camera={wide:{}};
  let chapter=0,previous=-1,tick=0;
  function* run(end,input={}) {
    for (let i=0;typeof end==='number' ? i<end : !end();i++) {
      if (i>=640) throw Error('Incomplete move guide at '+chapters[chapter][1]);
      // Keep chapter marks on ticks shared by both 60 and 120 Hz.
      const mark=chapter!==previous && tick%2===0 ? 'Moves · '+chapters[chapter][1] : undefined;
      if (mark) previous=chapter;
      yield {game:g,view:track(g,camera,chapter,aspect),chapter,mark};
      step(g,input);
      tick++;
    }
  }
  yield* run(49);
  for (let i=0;i<5;i++) {
    const name=chapters[i][0];
    if (!crossover(g,name)) throw Error('Missed input '+name);
    yield* run(()=>g.cross.move===name);
    chapter=i;
    yield* run(()=>cole.progress>.54);
  }
  yield* run(()=>!g.cross);
  shoot(g,true);
  yield* run(60);
  shoot(g,false);
  yield* run(()=>g.owner===15);

  chapter=5;
  yield* run(()=>g.phase==='gather',{guard:true});
  shoot(g,true);
  yield* run(()=>g.phase==='shot',{guard:true});
  shoot(g,false);
  chapter=6;
  yield* run(()=>g.flight.elapsed>=g.flight.duration+.44,{box:true});
  yield* run(()=>g.phase==='live');
  if (g.owner!==7 || !g.match.clear) throw Error('No defensive rebound');
  chapter=7;
  yield* run(()=>!g.match.clear,{sprint:true,y:-1});
  yield* run(39);

  chapter=8;
  crossover(g);
  yield* run(18);
  crossover(g,'double');
  yield* run(84,{x:1,y:1,sprint:true});
  yield* run(48,{y:1,sprint:true});
  yield* run(()=>canDunk(g),{x:-1,y:1,sprint:true});
  if (!dunk(g,'Windmill')) throw Error('Lost the lane');
  chapter=9;
  yield* run(()=>g.owner===15);
  if (g.match.stats[7].points!==3) throw Error('Lost a basket');
}
