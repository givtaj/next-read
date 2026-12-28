// A single 3x3 practice run. Use the same calls, movement and queued
// finishes available during play. The camera alone is choreographed.
import { createGame, step, crossover, shoot, pass, callPlay } from '../public/game.mjs';

export function* teamworkTake() {
  const g=createGame('strong',{practice:true});
  const marks={0:'Come set a pick',136:'Plant both feet',244:'Use the screen',
    340:'Roll to the rim',436:'Lead the roller',510:'Soft finish',616:'Bring it out',
    790:'Backdoor cut',914:'Thread the pass',970:'Catch in stride',1066:'Bank it in',
    1170:'Keep playing',1234:'Set up the drive',1450:'Lift and drift',1578:'Find the corner',
    1666:'Feet set',1754:'Corner three',1900:'Ball back',1990:'Ready again'};
  for (let i=0;i<2112;i++) {
    if (i===0) callPlay(g,'screen');
    if (i===838) callPlay(g,'cut');
    if (i===393) pass(g,22);
    if (i===875) pass(g,7);
    if (i===1549) pass(g,11);
    if (i===435 || i===955 || i===1640) shoot(g,true);
    if (i===458 || i===1002 || i===1740) shoot(g,false);
    if (i===1341 || i===1442) crossover(g);
    yield {game:g,view:teamView(g,i),mark:marks[i]};
    const input=i>=228 && i<273 ? {x:1,sprint:true} :
      i>=273 && i<383 ? {y:1,sprint:true} :
      i>=663 && i<779 ? {x:-.27,y:-1,sprint:true} :
      i>=1297 && i<1404 ? {x:.08,y:-1,sprint:true} :
      i>=1426 && i<1442 ? {x:-1,y:.3} :
      i>=1442 && i<1591 ? {x:.34,y:1,sprint:true} : {};
    step(g,input);
  }
  if (g.practice.made!==3 || g.passes!==3 || g.crosses!==2 || g.phase!=='live') {
    throw Error('Incomplete teamwork sequence');
  }
}

function ease(a,b,i) {
  const t=Math.max(0,Math.min(1,(i-a)/(b-a)));
  return t*t*(3-2*t);
}

function track(eye,aim,height) {
  const d=Math.hypot(...eye.map((v,k)=>v-aim[k]));
  return {eye,aim,size:.8*height/d,focus:d};
}

function teamView(g,i) {
  const [cole,lin,ellis]=g.players, b=g.ball;
  const follow=(p,dx,dy,z,aim,height,x=0,y=0)=>
    track([p.x+dx,p.y+dy,z],[p.x+x,p.y+y,aim],height);
  if (i<136) {
    const t=ease(0,156,i);
    return follow(ellis,.61-1.11*t,-4.58,.87+.27*t,1.015,2.52+.58*t,-.28-.27*t);
  }
  if (i<244) {
    const t=ease(120,274,i);
    return track([5.108-.844*t,-10.433-.772*t,.749+.353*t],[.311,-7.168,1.016],2.722+.139*t);
  }
  if (i<340) {
    const t=ease(233,352,i);
    return track([3.068+1.863*t,-11.823+.382*t,2.152+.49*t],
      [.333+1.366*t,-8.011+.327*t,1.006-.068*Math.sin(t*Math.PI)],4.037-.284*t);
  }
  if (i<436) {
    const t=ease(324,443,i);
    return track([4.76-4.569*t,-11.11+1.447*t,4.114+.877*t],
      [1.587-.652*t,ellis.y+.422,1.084],3.957+.150*t);
  }
  if (i<510) {
    const t=ease(420,519,i),up=ease(452,509,i);
    return follow(ellis,3.492+.598*t,2.783-1.154*t,1.375-.438*t,
      1.078+.616*up,2.784+.87*up,.352,.092);
  }
  if (i<616) {
    const t=ease(504,622,i);
    return track([-3.8-.39*t,-3.76-1.5*t,3.54-1.6*t],[.276*b.x,-1.868,3.117-.426*t],2.192+.887*t);
  }
  if (i<790) {
    const t=ease(601,794,i),step=ease(623,749,i);
    return follow(ellis,-4.178+1.809*step,-3.843-1.621*step,1.164+.812*t,
      1.077,3.43+.335*t,.438,-.127);
  }
  if (i<914) {
    const t=ease(789,932,i);
    return follow(cole,.71-2.53*t,-4.732,.975+.439*t,1.021,2.58+.397*t,-.351-.209*t,.049);
  }
  if (i<970) {
    const t=ease(903,980,i);
    return track([6.56,-10.433+1.817*t,4.154+.376*t],[1.042+.24*t,-4.571+1.127*t,1.361],6.539-1.776*t);
  }
  if (i<1066) {
    const t=ease(965,1066,i),up=ease(1001,1059,i);
    return follow(cole,-.103+2.768*t,-4.932+.819*t,1.188-.362*t,
      1.15+.565*up,3.081+.728*up,-.329-.185*t,.224);
  }
  if (i<1170) {
    const t=ease(1063,1173,i);
    return track([4.78+.38*t,-3.16-1.55*t,3.561-1.628*t],[.373*b.x,-1.72,3.116-.791*t],2.26+1.08*t);
  }
  if (i<1234) {
    const t=ease(1170,1263,i);
    return track([4.95+.19*t,-1.45+.84*t,1.243-.27*t],[.273,-2.689,1.079],2.977+.12*t);
  }
  if (i<1450) {
    const t=ease(1230,1450,i);
    return follow(cole,4.519+.063*t,1.696-1.019*t,1.011+.571*t,1.009,3.351-.52*t,-.442,.166+.419*t);
  }
  if (i<1578) {
    const t=ease(1446,1583,i);
    return track([.6-1.56*t,-14.5+1.51*t,8.48-1.38*t],[0,-4.4+.84*t,1.07],9.317+.175*t);
  }
  if (i<1666) {
    const t=ease(1587,1688,i);
    return track([2.495-5.199*t,-8.812+.69*t,3.543-1.916*t],
      [1.012-5.748*t,-2.421+.71*t,1.216],4.121-.63*t);
  }
  if (i<1754) {
    const t=ease(1659,1780,i),up=ease(1690,1750,i);
    return follow(lin,2.018-2.087*t,-4.506,1.283-.32*t,1.083+.644*up,2.628+1.211*up,.592+.555*t);
  }
  if (i<1900) {
    const t=ease(1752,1905,i);
    return track([-4.81+.573*t,-8.193+1.514*t,2.043+1.083*t],
      [-3.398+3.356*t,-1.663,2.84+.495*t-.609*ease(1870,1907,i)],4.856-2.388*t);
  }
  if (i<1990) {
    const t=ease(1890,2007,i);
    return track([-4.3-2.788*t,-7.471+.643*t,2.661-.751*t],[-.144-4.696*t,-1.73,1.294],3.896-.127*t);
  }
  const t=ease(1985,2112,i);
  return follow(lin,-.176+1.721*t,-4.787-.316*t,1.428-.57*t,1.028,3.368-.84*t,.438+.21*t);
}
