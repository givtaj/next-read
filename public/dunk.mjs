// One approach in court coordinates. The gather can start on either foot,
// during a crossover, off a catch or on the way up from a low bounce.
import { scaleOf } from './motion.mjs';
import { gravity, hand, place, collect, spin } from './ball.mjs';

const { sin, cos, atan2, hypot, min, max, abs, sqrt } = Math;
const clamp = (x,lo=0,hi=1) => max(lo,min(hi,x));
const ease = t => { t=clamp(t); return t*t*(3-2*t); };
const mix = (a,b,t) => a+(b-a)*t;
const delta = a=>atan2(sin(a),cos(a));

export const finishes = ['Windmill','Tomahawk'];
export const rim = { x:0, y:-1.66, z:3.05 };

export function canDunk(g, id=g.match?.human ?? g.owner) {
  if (g.phase!=='live' || g.range>2.45) return false;
  if (g.match && (id!==g.owner || g.match.clear || g.match.free)) return false;
  const p=g.players.find(q=>q.id===g.owner);
  // From behind the backboard the normal baseline finish is still available.
  if (p.y>rim.y) return false;
  if (!g.match) return true;
  // Pickup defenders can take away the dunk by getting their body
  // into the path before the plant. A trailing guard cannot cancel it.
  const d=max(.1,g.range),nx=-p.x/d,ny=(rim.y-p.y)/d;
  return !g.players.some(q=>{
    if (q===p) return false;
    const dx=q.x-p.x,dy=q.y-p.y;
    const along=dx*nx+dy*ny;
    return along>.32 && along<d+.31 && abs(dx*ny-dy*nx)<.76;
  });
}

// Cubic with specified endpoint velocities. Match the launch stride on
// both sides of takeoff and preserve incoming velocity into the first step.
function travel(a,u,b,v,time,span) {
  const t=clamp(time/span);
  return mix(a,b,ease(t))+span*t*(1-t)*(u*(1-t)-v*t);
}

export function prepareDunk(g,p,style) {
  const side=p.hand, scale=scaleOf[p.id];
  const long=style==='Tomahawk';
  const speed=clamp(hypot(p.vx,p.vy)/6.65);
  const angle=side*clamp(side*atan2(-p.x,rim.y-p.y)-.221,-1.06,.762);
  const c=cos(angle), s=sin(angle);
  const drive=clamp((s*p.vx+c*p.vy)/5.5);
  const attack=ease((g.range-.41)/1.98);
  // The shoulder, not the middle of the chest, passes the cylinder.
  // Match the jump to standing reach on each of the three skeletons.
  const peak=sqrt(2*(1.055-2.11*(scale-1)+(long ? 0 : .017))/gravity);
  const strike=peak+.044;
  const across=.29*scale, depth=.604*scale;
  const cx=-side*across*c-depth*s, cy=rim.y+side*across*s-depth*c;
  // A one-foot finish carries more of the approach through the air.
  const forward=(.14+attack*(long ? 1.53 : 1.08)+.332*drive);
  const lateral=side*(.21+.334*attack);
  const vx=s*forward-c*lateral, vy=c*forward+s*lateral;
  const bx=cx-vx*strike, by=cy-vy*strike;
  const step=hypot(bx-p.x,by-p.y);
  const lift=max((long ? .225 : .283)+.037*speed, .214+g.from.fall,
    .08+step/(3.31+1.79*drive), .134+abs(delta(angle-p.angle))/9.8);
  const release=lift+strike;
  const turn=abs(delta(angle-p.angle));
  const set=max(lift-.086,g.from.fall+.146);
  // The brief pull on the front iron checks forward momentum. Land
  // beside the falling ball, leaving an open path for the next rebound.
  const out=side*(.434+.149*attack);
  const dx=-c*out-s*.617, dy=min(-1.77,rim.y+s*out-c*.617);
  p.finishHand=side;
  p.airtime=2*peak;
  p.form={style,inside:true,long,attack,speed,drive,side:0,angle,bx,by,lift,
    first:side,release,set,peak,cx,cy,dx,dy,vx,vy,
    x:p.x,y:p.y,ux:p.vx,uy:p.vy,start:p.angle,
    pivot:min(lift,max(.135,turn/7.42)), scale};
  g.takeoff={x:vx,y:vy,lift};
  g.atRim=true;
  g.layup=false;
  g.dunk=style;
  g.released=true;
  g.meter=0;
}

// The root travels ballistically until the dunk. The release arm then
// checks the stride for a fraction of a second as the legs swing past it.
export function jumpDunk(p,time,dt) {
  const f=p.form;
  const air=max(0,time-f.lift);
  const after=time-f.release;
  const span=p.airtime+f.lift-f.release;
  const x=p.x,y=p.y;
  if (time<f.lift) {
    p.x=travel(f.x,f.ux,f.bx,f.vx,time,f.lift);
    p.y=travel(f.y,f.uy,f.by,f.vy,time,f.lift);
  } else if (after<0) {
    p.x=f.cx+f.vx*after;
    p.y=f.cy+f.vy*after;
  } else {
    p.x=travel(f.cx,f.vx,f.dx,0,after,span);
    p.y=travel(f.cy,f.vy,f.dy,0,after,span);
  }
  p.vx=(p.x-x)/dt;
  p.vy=(p.y-y)/dt;
  p.angle=f.start+delta(f.angle-f.start)*ease(time/f.pivot);
  p.yawRate=0;
  p.jump=max(0,.5*gravity*air*(p.airtime-air));
  p.progress=after<=0 ? .6*time/f.release : .6+.4*clamp(after/span);
  if (air>=p.airtime) p.action='idle';
}

// Offset, forward reach and height in the shooter's local frame. Both
// moves reach the same point above the rim with different preparations.
// Sample the curves in simulation time so the same path drives a replay.
const wheel = [
  [0,.19,.477,1.18], [.18,.425,.399,.997], [.35,.738,.23,1.213],
  [.52,.931,-.034,1.643], [.67,.782,-.115,2.102], [.80,.403,.024,2.342],
];
const axe = [
  [0,.19,.477,1.18], [.18,.24,.498,1.409], [.35,.352,.437,1.737],
  [.52,.393,.07,2.14], [.67,.371,-.385,2.136], [.8,.306,-.164,2.326],
];

function sweep(path,t) {
  let i=1;
  while (i<path.length-1 && t>path[i][0]) i++;
  const a=path[i-1], b=path[i], prev=path[i-2] ?? a, next=path[i+1] ?? b;
  return [1,2,3].map(k=>travel(a[k],(b[k]-prev[k])/(b[0]-prev[0]),
    b[k],(next[k]-a[k])/(next[0]-a[0]),t-a[0],b[0]-a[0]));
}

export function dunkBall(g,p) {
  const f=p.form, time=g.time-g.start;
  const side=p.finishHand;
  if (time<f.set) {
    collect(g,p,g.from,hand(p,.19*side,.477,1.18),time,f.set);
    return;
  }
  const u=clamp((time-f.set)/(f.release-f.set));
  const [x,y,z]=sweep(f.long ? axe : wheel,u);
  const point=hand(p,x*side,y,z);
  // Clear the front iron before the downward stroke. At the last touch
  // the ball is centred over the basket and moving down at 3.25 m/s.
  const t=clamp((u-.756)/.244);
  const depth=ease(t*1.08);
  const high=travel(3.374,.31,3.187,-3.25,t*.244*(f.release-f.set),.244*(f.release-f.set));
  place(g.ball,point,rim,depth);
  g.ball.z=mix(point.z,high,ease(t*2.7));
  const turn=(f.long ? .67 : 1.92)*ease(u/.754)-1.19*ease(t);
  spin(g.ball,p.angle,turn-(g.from.turn ?? 0));
  g.from.turn=turn;
}

// Signed breakaway deflection and the lower net's follow-through.
// Both the depth buffer and the visible court sample the same event.
// Values are in metres and settle without a timer or retained animation.
export function rimResponse(g) {
  const age=g ? g.time-g.rimAt : NaN;
  if (!(age>=0 && age<.75)) return [0,0];
  const flex=.041*sin(32*age)*Math.exp(-14*age);
  const trail=max(0,age-.057);
  const swing=.104*sin(23*trail)*Math.exp(-7.3*trail);
  return [flex,swing];
}

export function dunkFlight(g,p) {
  const from={...g.ball};
  const duration=(sqrt(3.25**2+2*gravity*(from.z-rim.z))-3.25)/gravity;
  // Record the plant rather than the point suspended over the net.
  const spot={x:p.form.bx,y:p.form.by,value:g.match ? 1 : 2};
  return {from,to:rim,duration,elapsed:0,spot,made:true,loading:false,heading:p.angle};
}
