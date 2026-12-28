// One uninterrupted 3x3 run, with a drive from the top and one from each
// wing. Record ordinary inputs at 120 Hz for half-speed playback at 60 fps.
import { createGame, step, shoot, crossover, pass } from '../public/game.mjs';

export function* finishingTake() {
  const g=createGame('strong',{practice:true});
  const marks={0:'Attack the gap',116:'Off one foot',212:'Use the glass',
    320:'Find the wing',464:'Switch hands',628:'Turn the corner',712:'Follow the shot',
    900:'Swing it',1008:'Right baseline',1146:'Reach high',1240:'Soft touch',1348:'Back in play'};
  for (let i=0;i<1464;i++) {
    if (i===376) pass(g,11);
    if (i===501) crossover(g);
    if (i===903) pass(g,22);
    if (i===133 || i===622 || i===1138) shoot(g,true);
    if (i===143 || i===632 || i===1148) shoot(g,false);
    const p=g.players.find(q=>q.id===g.owner);
    yield {game:g,view:finishView(g,p,i),mark:marks[i]};
    const drive=i>=479 && i<622 || i>=1013 && i<1138;
    const input=i<133 ? {y:1,sprint:true} :
      drive ? {x:.14*Math.sign(p.x)-p.x,y:-1.84-p.y,sprint:true} :
      i>=1387 ? {x:-.29,y:-.88} : {};
    step(g,input);
  }
  if (g.practice.made!==3 || g.passes!==2 || g.crosses!==1 || g.phase!=='live') {
    throw Error('Incomplete finishing take');
  }
}

const ease=(start,end,i)=>{
  const t=Math.max(0,Math.min(1,(i-start)/(end-start)));
  return t*t*(3-2*t);
};

function track(eye,aim,height) {
  const d=Math.hypot(...eye.map((v,k)=>v-aim[k]));
  return {eye,aim,size:.8*height/d,focus:d};
}

function finishView(g,owner,i) {
  // Start each wing shot with the arrival of the pass.
  const p=i>=464 && i<628 ? g.players[1] : i>=1008 && i<1146 ? g.players[2] : owner;
  const b=g.ball;
  const follow=(angle,d,z,height,tilt,offset=0)=>{
    const x=p.x+offset*Math.cos(angle),y=p.y-offset*Math.sin(angle);
    return track([x+d*Math.sin(angle),y+d*Math.cos(angle),z+tilt],[x,y,z],height);
  };
  // Keep the closing defender in the shot until the drive clears
  // his outside hip, then follow the ball handler into the lane.
  const closeout=(defender,angle,t)=>{
    const turn=ease(.214,.914,t);
    const weight=.424*(1-turn);
    const x=p.x+(defender.x-p.x)*weight,y=p.y+(defender.y-p.y)*weight;
    const d=4.264-.328*turn,z=1.083-.11*turn;
    return track([x+d*Math.sin(angle),y+d*Math.cos(angle),z-.31],[x,y,z],3.008-.414*turn);
  };
  if (i<116) {
    const t=ease(0,116,i);
    return follow(.94+.165*t,4.875,1.049-.03*t,2.964-.412*t,-.274,-.525+.341*t);
  }
  if (i<212) {
    const t=ease(116,214,i),lift=ease(145,207,i);
    return follow(2.53+.31*t,4.5,.967+1.013*lift,2.336+1.527*lift,-.382-.703*lift,-.22);
  }
  if (i<320) {
    const t=ease(212,320,i),drop=ease(270,320,i);
    return track([3.3+.26*t,-4.275-.46*t,3.985-1.585*t],
      [p.x*.15+b.x*.52,-1.725+.21*(b.y+1.66),3.156+.56*(b.z-3.1)-1.007*drop],2.08+.766*drop);
  }
  if (i<464) {
    const t=ease(371,493,i),pass=ease(413,486,i);
    return track([-2.473-1.761*t,-7.739,4.435],[.034-6.46*pass,-2.353-.66*pass,1.063],4.63+.905*t);
  }
  if (i<628) {
    const t=ease(464,640,i);
    return closeout(g.players[5],.562+.654*t,t);
  }
  if (i<712) {
    const t=ease(628,710,i),lift=ease(635,699,i);
    return follow(-1.009-.041*t,3.78,1.041+1.186*lift,2.456+1.385*lift,-.204-.628*t,-.043);
  }
  if (i<900) {
    const t=ease(712,852,i),drop=ease(748,817,i);
    return track([3.46-.133*t,-4.731+1.078*t,3.542-1.966*t],
      [.57*b.x,-1.66+.48*(b.y+1.66)-.646*drop,3.061+.476*(b.z-3.07)-1.239*drop],2.204+.807*drop);
  }
  if (i<1008) {
    const t=ease(900,1005,i),pass=ease(924,992,i);
    return track([.32+4.18*t,-8.824,5.75],[.56+5.73*pass,-3.59+.69*pass,1.166],4.58+.542*t);
  }
  if (i<1146) {
    const t=ease(1008,1146,i);
    return closeout(g.players[4],-.483-.632*t,t);
  }
  if (i<1240) {
    const t=ease(1146,1240,i),lift=ease(1151,1211,i);
    return follow(1.14+.446*t,4.048,1.05+1.282*lift,2.582+1.308*lift,-.567-.241*t,-.132);
  }
  if (i<1348) {
    const t=ease(1240,1348,i),drop=ease(1260,1320,i);
    return track([2.678+1.537*t,-4.28-1.116*t,3.847-1.94*t],
      [.64*b.x,-1.66+.479*(b.y+1.66),3.05+.47*(b.z-3.05)-1.147*drop],2.082+1.03*t);
  }
  const t=ease(1348,1464,i);
  return follow(-1.431-.387*t,3.675,1.09-.098*t,2.811-.529*t,-.186-.106*t,.016);
}
