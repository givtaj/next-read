// A continuous half-speed study of a pull-up, the return pass and a finish
// off glass. The only player inputs are the ones available on the live court.
import { createGame, step, shoot, crossover } from '../public/game.mjs';

const ease=(start,end,i)=>{
  const t=Math.max(0,Math.min(1,(i-start)/(end-start)));
  return t*t*(3-2*t);
};

function track(eye,aim,height) {
  const d=Math.hypot(...eye.map((v,k)=>v-aim[k]));
  return {eye,aim,size:.8*height/d,focus:d};
}

function courtside(g,i) {
  const p=g.players[0], b=g.ball;
  const follow=(angle,d,z,height,tilt,offset=0)=>{
    const x=p.x+offset*Math.cos(angle),y=p.y-offset*Math.sin(angle);
    return track([x+d*Math.sin(angle),y+d*Math.cos(angle),z+tilt],[x,y,z],height);
  };
  if (i<76) {
    const t=ease(0,41,i);
    return follow(1.11-.366*ease(0,81,i),3.54,1.182-.242*t,1.62+.763*t,-.267,.101);
  }
  if (i<252) {
    const t=ease(76,220,i),plant=ease(176,243,i);
    const angle=-.993-.341*ease(88,137,i)+.793*ease(137,206,i)-.23*plant;
    return follow(angle,4.46,.997,2.352+.26*t,-.018-.249*plant,-.186-.175*plant);
  }
  if (i<366) {
    const t=ease(252,355,i),lift=ease(240,302,i);
    const arc=ease(293,374,i);
    return follow(1.967+.171*t,4.46,.985+.45*lift+1.617*arc,2.56+.592*lift+.299*arc,
      -.11-.451*t,-.236-.612*arc);
  }
  if (i<482) {
    const t=ease(333,518,i);
    return track([3.57-.67*t,-5.7+1.14*t,3.846-.78*t],
      [b.x*.53,-1.66+.529*(b.y+1.66),3.037+.68*(b.z-3.05)-.618*ease(448,485,i)],2.965-.66*t);
  }
  if (i<602) {
    const t=ease(480,600,i);
    return track([4.32,-5.35-1.42*t,2.087-.815*t],
      [b.x,-3.2-5.73*t,1.338-.321*t],4.22-1.413*t);
  }
  if (i<708) {
    const t=ease(600,749,i);
    return follow(-1.782+.73*t,3.98,.939,2.354,-.144,-.128);
  }
  if (i<802) {
    const t=ease(689,813,i);
    return follow(-.592+.342*t,4.05,1.013+.217*t,3.082+.361*t,2.939-.974*t,-.257);
  }
  if (i<980) {
    const t=ease(796,981,i),lift=ease(814,888,i);
    return track([4.605-.816*t,-.789-2.329*t,1.081+1.931*t],
      [p.x*.72,-1.929,1.244+.451*lift+1.18*ease(875,918,i)],2.962+.833*lift-1.374*ease(876,936,i));
  }
  const t=ease(980,1100,i);
  return follow(.92-.171*t,3.546,1.576-.524*ease(980,1032,i),
    3.537-.903*t,.946-.788*t);
}

// One simulation step per frame at 60 fps, two per frame in Blender at 30.
export function* footworkTake() {
  const g=createGame('strong',{practice:true}),p=g.players[0];
  let bank=false;
  const marks={0:'Handle',76:'Change hands',252:'Pull-up',366:'At the rim',
    482:'Return pass',602:'Change of pace',708:'Beat the guard',802:'Off the glass',980:'Next rep'};
  for(let i=0;i<1104;i++) {
    if (i===110 || i===667) crossover(g);
    if (i===252 || i===817) shoot(g,true);
    if (i===312 || i===829) shoot(g,false);
    if (g.flight?.bankAt && g.flight.glass) bank=true;
    yield {game:g,view:courtside(g,i),mark:marks[i]};
    const input=i<54 ? {} : i<110 ? {x:.81,y:.35} : i<198 ? {x:-1,y:.226,sprint:true} :
      i<252 ? {x:.62,y:-.39} : i<405 ? {} : i<518 ? {x:.235,y:-.38} :
      i<604 ? {} : i<678 ? {x:-.86,y:.6,sprint:true} :
      i<817 ? {x:-p.x,y:-1.73-p.y,sprint:true} : i<1016 ? {} : {x:.85,y:-.72};
    step(g,input);
  }
  if (!bank || g.practice.made!==2 || g.crosses!==2 || g.phase!=='live') throw Error('Incomplete footwork take');
}
