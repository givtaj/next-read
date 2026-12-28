// The ball lives in court space. The hand drives it down, the free part of
// each bounce carries its own horizontal velocity, then the wrist receives it.
import { scaleOf } from './motion.mjs';
import { bounceRoom } from './contact.mjs';

export const gravity = 9.81;
export const radius = .121;
const crossSeconds = .4;
const clamp = (x,lo=0,hi=1) => Math.min(hi,Math.max(lo,x));
const mix = (a,b,t) => a+(b-a)*t;
const ease = t => { t=clamp(t); return t*t*(3-2*t); };

export function hand(p, x, y, z) {
  const c = Math.cos(p.angle), s = Math.sin(p.angle), scale=scaleOf[p.id];
  return { x: p.x + scale*(c*x+s*y), y: p.y + scale*(-s*x+c*y), z: p.jump + scale*z };
}

export function place(ball, from, to = from, t = 0) {
  ball.x = mix(from.x, to.x, t);
  ball.y = mix(from.y, to.y, t);
  ball.z = mix(from.z, to.z, t);
}

// Integrate a ball-space quaternion in world coordinates. Positive rotation
// about the shooter's right axis gives backspin along the actual shot line.
// Always replace the array so recorded frames cannot pick up a later spin.
export function spin(ball,heading,radians) {
  const [x,y,z,w]=ball.rotation ?? [0,0,0,1];
  const half = radians*.5;
  const a = Math.sin(half)*Math.cos(heading);
  const b = -Math.sin(half)*Math.sin(heading);
  const c = Math.cos(half);
  ball.rotation = [c*x+a*w+b*z,c*y+b*w-a*z,c*z+a*y-b*x,c*w-a*x-b*y];
}

// Each player has a different natural pocket and pace. A sprint pushes the
// bounce ahead. Lateral steps and changes of direction keep it low and wide.
const rhythm = {
  7:  {rate:1.68, height:1.02, width:.44, lead:.36},
  4:  {rate:1.79, height:.984, width:.425, lead:.373},
  15: {rate:1.62, height:1.05, width:.452, lead:.355},
  32: {rate:1.49, height:1.066, width:.47, lead:.341},
  11: {rate:1.76, height:.985, width:.42, lead:.392},
  22: {rate:1.57, height:1.069, width:.465, lead:.347},
};

function handling(p,beat,side=p.hand) {
  const {driftX,driftY,show=0,push}=p.motion;
  const s=Math.sin(p.angle), c=Math.cos(p.angle);
  const drive=clamp((driftX*s+driftY*c)/6.65);
  const lateral=clamp(Math.abs(driftX*c-driftY*s)/4.3);
  const speed=clamp(Math.hypot(driftX,driftY)/6.65);
  const cut=Math.max(Math.abs(show),push*.72);
  const style=rhythm[p.id];
  const tight=p.tight ?? 0;
  // Protect an outside dribble as the near shoulder passes a defender.
  // If the ball is on that defender's side, take a shorter bounce.
  const hip=(p.motion.shield ?? 0)*side;
  const shield=Math.max(0,-hip),crowd=Math.max(0,hip);
  // Pairs of low pounds followed by a higher hesitation while sizing up.
  // This is a deterministic accent so replays don't need an extra clock.
  const rest=1-speed;
  const accent=rest*[0,-.074,.039,-.026,-.112,.031][beat%6];
  return {
    height:style.height+accent-.046*drive-.12*lateral-.125*cut-.093*tight-.055*shield-.039*crowd,
    width:style.width-.053*drive+.05*lateral+.065*cut+.31*accent+.043*tight+.046*shield-.034*crowd,
    lead:style.lead+.176*drive-.036*lateral-.023*cut-.36*accent-.123*tight+.038*shield-.057*crowd,
    rate:style.rate+.53*speed+.19*lateral+.33*cut-1.42*accent+.095*tight,
    drive,cut,speed,lateral,tight,
  };
}

function pocket(p,h,side=p.hand) {
  return hand(p,side*h.width,h.lead,h.height);
}

// During contact the hand adds acceleration. After separation only gravity
// acts vertically until the ball hits the court. Reverse the calculation on
// the way up, allowing the palm a little longer to absorb the return.
function height(top,u,time,contact) {
  const free = .5*gravity*time*time;
  const press = (top-radius-free)/(2*contact-contact*contact);
  return top-free*u*u-press*(u*u-Math.max(0,u-contact)**2);
}

function impact(g,cross=false) {
  g.bounces++;
  g.floorCross=cross;
}

// Keep a released bounce on its launch line. A new direction, a collision
// or a sudden stop can put the hand out of reach. Correct only the excess
// over the available reach, closing that allowance when the palm returns.
function travel(g,p,plan,goal,destination,dt,down,u,period,reachLimit) {
  const ball=g.ball;
  const release=.32;
  if (down && u<=release) {
    place(ball,goal);
    return;
  }
  const key=down ? 'out' : 'in';
  if (plan.leg!==key) {
    // Aim the outgoing push once, then aim the rebound from the actual
    // floor contact. Preserve part of the incoming horizontal impulse.
    const time=period*(down ? 1-u : u)+dt;
    const lead=down ? .061 : .036;
    const vx=p.vx+lead*p.motion.ax+(destination.x-p.vx*dt-ball.x)/time;
    const vy=p.vy+lead*p.motion.ay+(destination.y-p.vy*dt-ball.y)/time;
    plan.vx=down ? vx : mix(vx,plan.vx ?? vx,.215);
    plan.vy=down ? vy : mix(vy,plan.vy ?? vy,.215);
    if (down) {
      const floor={x:ball.x+vx*time,y:ball.y+vy*time,z:radius};
      bounceRoom(g,p,floor,time);
      plan.vx=(floor.x-ball.x)/time;
      plan.vy=(floor.y-ball.y)/time;
    }
    plan.leg=key;
  }
  const dx=ball.x+plan.vx*dt-goal.x, dy=ball.y+plan.vy*dt-goal.y;
  const off=Math.hypot(dx,dy);
  const reach=reachLimit*(down ? 1 : ease((u-.24)/.76));
  const allow=off>0 ? Math.min(1,reach/off) : 1;
  ball.x=goal.x+dx*allow;
  ball.y=goal.y+dy*allow;
  ball.z=goal.z;
  bounceRoom(g,p,ball);
}

export function dribble(g,p,dt) {
  const time=g.time-(g.lastCatch ?? g.lastPass);
  if (time<.192) {
    p.action='catch';
    const t=time/.192;
    p.progress=.55+.45*t;
    const h=handling(p,0);
    place(g.ball,hand(p,0,.5,1.36),pocket(p,h),ease(t));
    g.ball.y-=.037*Math.cos(p.angle)*Math.sin(Math.PI*t);
    g.ball.x-=.037*Math.sin(p.angle)*Math.sin(Math.PI*t);
    return;
  }
  const beat=Math.floor(g.dribble);
  const h=handling(p,beat);
  const plan=g.pound ??= {top:g.ball.z,rate:h.rate};
  const prev=g.dribble-beat;
  // A push commits to a tempo until the bounce, then the rebound can come
  // back shorter when the player has changed direction.
  if (prev<.145) plan.rate=mix(plan.rate,h.rate,1-Math.exp(-dt*32));
  g.dribble+=dt*plan.rate;
  const phase=g.dribble%1;
  if (prev<.5 && phase>=.5) {
    impact(g);
    const next=handling(p,beat+1);
    plan.rate=(plan.rate+next.rate)*.5;
    plan.top=next.height*scaleOf[p.id];
  } else if (phase<prev) {
    plan.leg=null;
    plan.rate=handling(p,beat+1).rate;
  }
  p.action='dribble';
  p.progress=phase;
  const down=phase<.5;
  const u=(down ? phase : 1-phase)*2;
  const touch=down ? .32 : .387;
  const timeToFloor=.5/plan.rate;
  const edge=handling(p,Math.floor(g.dribble)+(down ? 0 : 1));
  const push=(.215+.128*edge.drive+.126*edge.lateral+.079*edge.cut)*(1-.426*edge.tight);
  const width=.124+.041*edge.cut+.071*edge.tight;
  const throwDistance=(u<touch ? u*u/(2*touch) : u-.5*touch)/(1-.5*touch);
  const goal=hand(p,p.hand*(edge.width+width*throwDistance),
    edge.lead+push*throwDistance,0);
  goal.z=height(plan.top,u,timeToFloor,touch);
  const target=down ? hand(p,p.hand*(edge.width+width),edge.lead+push,0) : pocket(p,edge);
  travel(g,p,plan,goal,target,dt,down,u,timeToFloor,.145-.058*edge.tight);
  const axis=p.angle+p.hand*(.29-.22*h.drive);
  const omega=-(3.25+5.9*h.speed+1.6*h.cut)*(down ? 1.15 : .79);
  p.stroke={down,u,top:plan.top/scaleOf[p.id],axis,omega};
  spin(g.ball,axis,dt*omega);
}

// Once a downward push has left the hand, let it meet the floor before a
// pass, shot or crossover. Start the meter on input even on a low pickup.
export function pickup(g,p) {
  const {x,y,z}=g.ball;
  const scale=scaleOf[p.id];
  const c=Math.cos(p.angle),s=Math.sin(p.angle);
  const local=[((x-p.x)*c-(y-p.y)*s)/scale,((x-p.x)*s+(y-p.y)*c)/scale,z/scale];
  const low=p.action==='dribble' || p.action==='cross';
  const v=low ? g.handleVelocity : null;
  const speed=v ? Math.max(.1,-v.z) : 0;
  const drop=Math.max(0,z-radius);
  const fall=v && p.stroke?.down && p.stroke.u>.326 ?
    Math.min(.114,2*drop/(Math.sqrt(speed*speed+2*gravity*drop)+speed)) : 0;
  const vx=p.vx+clamp((v ? v.x : p.vx)-p.vx,-2.16,2.16);
  const vy=p.vy+clamp((v ? v.y : p.vy)-p.vy,-2.16,2.16);
  const floor={x:x+vx*fall,y:y+vy*fall,z:radius};
  if (fall) bounceRoom(g,p,floor,fall);
  return {x,y,z,local,floor,fall,v,stroke:low ? p.stroke : null};
}

// A turn can put a shoe under a bounce or a knee beside the pickup.
// Spread a large lateral correction over the following steps while
// preserving the vertical arc and exact time of contact with the floor.
export function limitTravel(ball,x,y,limit,weight=1) {
  const dx=ball.x-x,dy=ball.y-y;
  const length=Math.hypot(dx,dy);
  if (length>limit) {
    const shift=(length-limit)*weight/length;
    ball.x-=dx*shift;
    ball.y-=dy*shift;
  }
}

export function collect(g,p,from,to,age,span) {
  const {x,y}=g.ball;
  gather(g,p,from,to,age,span);
  if (p.action==='cross') return;
  const dt=age-(from.lastGather ?? 0);
  from.lastGather=age;
  // Ease out near the pocket so the hands meet the ball on time.
  limitTravel(g.ball,x,y,15*dt,ease(4*(span-age)/(span-from.fall)));
}

function gather(g,p,from,to,age,span) {
  const {fall,stroke}=from;
  const u=clamp((age-fall)/(span-fall));
  // Keep the outgoing wrist in the same part of its stroke when a new
  // input arrives. A redirection can happen on either half of the bounce.
  if (stroke) {
    const down=fall ? age<fall : stroke.down;
    const phase=age<fall ? mix(stroke.u,1,age/fall) : (fall ? 1 : stroke.u)*(1-u);
    // The seams keep turning through the bounce. The fingers brake
    // that spin progressively until the ball reaches the pocket.
    const omega=stroke.omega*(1-u*u);
    const turn=stroke.omega*(age-(span-fall)*u**3/3);
    spin(g.ball,stroke.axis,turn-(from.roll ?? 0));
    from.roll=turn;
    p.stroke={...stroke,down,u:phase,omega};
  }
  if (fall && age<fall) {
    const t=age/fall;
    place(g.ball,from,from.floor,t);
    g.ball.z+=.5*gravity*age*(fall-age);
    bounceRoom(g,p,g.ball);
    return;
  }
  if (fall && !from.bounced) {
    impact(g);
    from.bounced=true;
  }
  const start=fall ? from.floor : from;
  const body=hand(p,...from.local);
  const follow=fall ? .39*ease(u) : ease(u);
  // A rising ball keeps its momentum into the gather. Ease that velocity
  // out as the fingers close on it, even when the player is still turning.
  const forward=(age-fall)*(1-u)**2;
  const vx=fall ? p.vx : clamp(from.v?.x ?? 0,-12,12);
  const vy=fall ? p.vy : clamp(from.v?.y ?? 0,-12,12);
  const x=mix(start.x,body.x,follow)+forward*vx;
  const y=mix(start.y,body.y,follow)+forward*vy;
  // Match the upward velocity and come to rest at the pocket. Limit
  // the tangent so a close catch cannot overshoot the player's hands.
  const rise=fall ? .81*(-from.v.z+gravity*fall) : from.v?.z ?? 0;
  const vz=clamp(rise,0,Math.max(0,2.7*(to.z-start.z)/(span-fall)));
  const t=ease(u);
  place(g.ball,{x,y,z:start.z},to,t);
  g.ball.z+=vz*forward;
  if (p.action==='pass' || p.action==='shoot' || p.action==='layup' || p.action==='dunk') {
    // When the shooter pivots during a low pickup, bring the ball
    // around the lead knee. A straight line can cross the player's hips.
    const s=Math.sin(p.angle),c=Math.cos(p.angle);
    const dx=g.ball.x-p.x,dy=g.ball.y-p.y;
    const across=dx*c-dy*s,depth=dx*s+dy*c;
    const hip=.494+.1*ease((1.13-g.ball.z)/.49);
    // Keep a high pickup ahead of the shoulder as the trunk drops
    // into the two-step plant, especially just after switching hands.
    const tuck=p.action==='dunk' ? .138*ease((g.ball.z-.706)/.316) : 0;
    const room=hip*ease((.56+tuck-Math.abs(across))/.34);
    const turn=ease(t/.214)*ease((1-t)/.152);
    const carry=Math.max(0,room-depth)*turn;
    // On a hard pivot the knee swings under the bounce before the
    // chest is square. Lift around it, then draw both hands inside.
    const lift=p.action==='pass' ? .171*ease((.61-depth)/.482)*ease((1.09-g.ball.z)/.334) :
      .061*ease((.746-g.ball.z)/.236)*p.form.speed*ease((age-fall)/.042);
    const wrap=lift*clamp(across/.268,-1,1)*(p.action==='pass' ? turn : 1);
    g.ball.x+=s*carry+c*wrap;
    g.ball.y+=c*carry-s*wrap;
  }
  bounceRoom(g,p,g.ball);
}

export function prepareCross(g,p,linked=false) {
  const from=pickup(g,p);
  const top=handling(p,0);
  // A second consecutive pound stays below the hip on the switch.
  if (from.fall) top.height=Math.min(top.height,.779);
  const low=from.fall ? radius : from.z;
  const held=from.stroke?.down && !from.fall && from.z>radius+.001;
  const lift=held ? 0 : clamp((top.height*scaleOf[p.id]-low)*.174,0,.159);
  // A queued move starts at the last catch. Do not lift the ball back
  // to the normal dribble pocket just to start another push.
  const gather=linked ? 0 : from.fall+(lift>.022 ? lift : 0);
  return {from,top,gather,start:g.time+gather,duration:from.fall ? .35 : crossSeconds};
}

export function switchHands(g,p,dt) {
  const {from,top,gather,start,duration,same,move}=g.cross;
  if (g.time<start-1e-9) {
    const age=g.time-start+gather;
    collect(g,p,from,pocket(p,top),age,gather);
    if (age>from.fall) {
      // Let the last bounce come up outside the turning knee before
      // jabbing across. Meet the original pocket on the next push.
      const u=(age-from.fall)/(gather-from.fall);
      const turn=ease((Math.hypot(p.vx,p.vy)-1.5)/2.66);
      // After a low catch the thigh is still coming forward as the
      // split begins. Keep the ball just outside it through the stop.
      const split=g.cross.linked && move==='legs' ? .032*ease((.962-from.z)/.291) : 0;
      const space=(.101*turn+split)*p.hand*Math.sin(Math.PI*u)**2;
      g.ball.x+=space*Math.cos(p.angle);
      g.ball.y-=space*Math.sin(p.angle);
    }
    return;
  }
  const previous=p.progress;
  const phase=clamp((g.time-start)/duration);
  // Treat an exact impact as the beginning of the return trip, even
  // if subdividing the input frame rounded the time a fraction down.
  const t=p.progress=Math.abs(phase-.48)<1e-10 ? .48 : phase;
  if (previous<.48 && t>=.48) impact(g,!same);
  const down=t<.48;
  const u=down ? t/.48 : (1-t)/.52;
  const side=down || same ? p.hand : -p.hand;
  const finish=handling(p,0,side);
  const link=p.motion.link ?? 0;
  // A low catch after a wrap travels around the outside of the
  // receiving thigh before the next change of direction.
  const room=move==='wrap' || move==='legs' ? .054*link : 0;
  const edge=down ? gather ? [side*top.width,top.lead,top.height] : from.local :
    [side*(finish.width+room),finish.lead,finish.height-.059-.093*link];
  // Sell the jab outside the knee, pound diagonally past both toes, then
  // let the receiving arm soften and bring the ball back to the hip.
  const blend=down ? u*(.24+.76*u) : u*(1.45-.45*u);
  const wave=Math.sin(Math.PI*u);
  const inward=move==='inout';
  // A low in-and-out feints across the knee, then the wrist sends the
  // ball back outside. The snatch reaches across the lead foot earlier.
  const wrap=move==='wrap',legs=move==='legs';
  const floor=p.hand*(legs ? .017 : wrap ? -.048 : inward ? .276 : same ? .488 : move==='snatch' ? -.171 : -.077);
  const sweep=side*(legs ? (down ? .023 : .321) : wrap ? (down ? .193 : .319) : inward && down ? -.272 : .067)*wave;
  const x=mix(edge[0],floor,blend)+sweep;
  const depth=legs ? .019 : wrap ? -.743 : (move==='hesi' ? .619 : inward ? .783 : .739)+.09*finish.drive-.11*finish.tight;
  // Angle a between-the-legs bounce in front of the trailing knee,
  // then recover behind the lead knee and outside the thigh.
  const y=mix(edge[1],depth,u)+(legs ? (down ? .108 : -.344) : wrap ? -.086 : .121)*wave;
  const period=duration*(down ? .48 : .52);
  const goal=hand(p,x,y,0);
  goal.z=height(edge[2]*scaleOf[p.id],u,period,.331);
  const target=down ? hand(p,floor,depth,0) : pocket(p,finish,side);
  travel(g,p,g.cross,goal,target,dt,down,u,period,legs ? .021 : wrap ? .052 : .094);
  p.stroke={down,u,top:edge[2],axis:p.angle-p.hand*(same ? .42 : 1.25),omega:move==='snatch' ? -12 : -9.4};
  spin(g.ball,p.stroke.axis,dt*p.stroke.omega);
  return t>=1-1e-8;
}
