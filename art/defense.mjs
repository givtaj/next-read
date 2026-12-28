// A continuous run, with the camera following the defender on each play.
// The first drive is a left-handed layup. On the second, the weak-side
// help leaves the corner open and has to close out on the kick-out.
import { createGame, step, shoot, crossover, pass } from '../public/game.mjs';

export function* defenseTake() {
  const g=createGame('strong',{practice:true});
  const marks={0:'Square up',70:'Jab and plant',156:'Pursuit',232:'Low help',336:'Contest',
    414:'Get back',564:'Recover to the ball',702:'Help and rotate',824:'Close out',
    958:'Watch the flight',1056:'Secure the board',1158:'Outlet',1232:'Slide with the ball'};
  for (let i=0;i<1368;i++) {
    if (i===80 || i===1260) crossover(g);
    if (i===260 || i===878) shoot(g,true);
    if (i===270 || i===938) shoot(g,false);
    if (i===777) pass(g,11);
    const p=g.players.find(q=>q.id===g.owner);
    yield {game:g,view:defenseView(g,i),mark:marks[i]};
    const run={x:-p.x,y:-1.84-p.y,sprint:true};
    const input=i<46 ? {} : i<80 ? {x:.49,y:.4} :
      i<136 ? {x:-1,y:.3,sprint:true} : i<260 ? run :
      i<465 ? {} : i<599 ? {x:.08,y:-1,sprint:true} :
      i<667 ? {} : i<777 ? {x:.08,y:1,sprint:true} :
      i<1233 ? {} : i<1260 ? {x:.26,y:-.74} : i<1321 ? {x:.35,y:1} : {};
    step(g,input);
  }
  if (g.practice.made!==2 || g.passes!==1 || g.crosses!==2 || g.phase!=='live') {
    throw Error('Incomplete defensive sequence');
  }
}

const ease=(a,b,i)=>{
  const t=Math.max(0,Math.min(1,(i-a)/(b-a)));
  return t*t*(3-2*t);
};

function track(eye,aim,height) {
  const d=Math.hypot(...eye.map((v,k)=>v-aim[k]));
  return {eye,aim,size:.8*height/d,focus:d};
}

function defenseView(g,i) {
  const [cole,lin,,wynn,bell,vale]=g.players;
  const ball=g.ball;
  const pair=(p,q,weight,angle,d,z,height,tilt)=>{
    const x=p.x+(q.x-p.x)*weight,y=p.y+(q.y-p.y)*weight;
    return track([x+d*Math.sin(angle),y+d*Math.cos(angle),z+tilt],[x,y,z],height);
  };
  if (i<70) {
    const t=ease(0,95,i);
    return pair(wynn,cole,.284,2.529-.26*t,4.82,.978,2.791-.198*t,-.241);
  }
  if (i<156) {
    const t=ease(70,165,i);
    return pair(wynn,cole,.49,1.24+.689*t,5.109,.978,2.462+.241*t,-.317);
  }
  if (i<232) {
    const t=ease(156,234,i);
    return pair(wynn,cole,.572,-.478+.652*t,5.119,1.045,2.819+.373*t,-.118+.242*t);
  }
  if (i<336) {
    const t=ease(232,337,i),lift=ease(265,327,i);
    return pair(cole,bell,.271,-2.59-.468*t,6.115,1.406+.224*lift,4.138+.203*lift,.917+.395*lift);
  }
  if (i<414) {
    const t=ease(336,418,i);
    return track([-3.824,-4.37-.27*t,3.826-1.11*t],[.43*ball.x,-1.86,3.089-.289*t],2.652+.243*t);
  }
  if (i<564) {
    const t=ease(414,564,i);
    return pair(cole,wynn,.31,-2.62+.53*t,6.538,1.478-.492*t,4.775-.84*t,1.805+.193*t);
  }
  if (i<702) {
    const t=ease(564,712,i);
    return pair(wynn,cole,.491,-2.022-.527*t,6.142,.956,3.429-.616*t,.25-.638*t);
  }
  if (i<824) {
    const t=ease(703,825,i);
    return track([-2.65+.68*t,-12.52+.863*t,7.511-.782*t],
      [-.561-.327*t,-4.568+1.306*t,1.02],9.364-.728*t);
  }
  if (i<958) {
    const t=ease(824,952,i),lift=ease(884,954,i);
    return pair(vale,lin,.48+.047*t,-2.325-.42*t,6.737,1.155+.572*lift,
      3.893-.076*t,-.17-.463*t);
  }
  if (i<1056) {
    const t=ease(958,1063,i);
    return track([-6.51+3.12*t,-9.648,4.127+.846*t],
      [-3.15+2.626*t,-2.174,2.482+.752*t],7.119-2.019*t);
  }
  if (i<1158) {
    const t=ease(1056,1140,i);
    return track([3.72,-4.711,1.242+.944*(1-t)],
      [ball.x*.58,-1.98,2.854-1.724*ease(1061,1118,i)],3.477-.39*t);
  }
  if (i<1232) {
    const t=ease(1158,1232,i);
    return track([-.87-2.4*t,-8.916,4.116-1.277*t],[-2.08-3.486*t,-2.34-.689*t,1.147],5.238-1.774*t);
  }
  const t=ease(1232,1374,i);
  return pair(vale,lin,.5,.096+.64*t,4.618,.976,2.997-.114*t,-.249);
}
