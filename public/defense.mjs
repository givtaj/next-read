// Read the floor once per step before anyone moves. Each defender
// keeps his own reaction time and footwork through the recovery.
import { controlled, controls, handsUp } from './pickup.mjs';
import { recover } from './contact.mjs';

const {abs,atan2,cos,exp,hypot,max,min,sign,sin} = Math;
const clamp=t=>max(0,min(1,t));
const ease=t=>{ t=clamp(t); return t*t*(3-2*t); };
const mix=(a,b,t)=>a+(b-a)*t;
const angle=(p,q)=>atan2(q.x-p.x,q.y-p.y);
const turn=t=>atan2(sin(t),cos(t));
const distance=(p,q)=>hypot(q.x-p.x,q.y-p.y);
const tendencies={
  7:  {read:.081,commit:.82,   slide:4.15, sprint:5.74},
  11: {read:.083,commit:.89,   slide:4.08, sprint:5.71},
  22: {read:.089,commit:.79,   slide:4.01, sprint:5.62},
  4:  {read:.072,commit:1,     slide:4.22, sprint:5.82},
  15: {read:.087,commit:.82,   slide:4.03, sprint:5.63},
  32: {read:.101,commit:.67,   slide:3.76, sprint:5.38},
};

// Get a foot on the floor on the side of the jab. Wait for the ball
// to come back up and the outside knee to load before committing. A
// guard sitting back or already moving away can stay with the second move.
function readJab(g,p,h,style) {
  const cross=g.cross;
  if (g.phase!=='live' || !cross) return;
  const age=g.time-cross.start;
  if (age<style.read || age>style.read+.032 || p.readAt===cross.start) return;
  p.readAt=cross.start;
  const x=p.x-h.x,y=p.y-h.y,d=hypot(x,y);
  const c=cos(cross.angle),s=sin(cross.angle);
  const front=x*s+y*c;
  if (d>=2.53 || front<.34 || cos(p.motion.heading-angle(p,h))<.32) return;
  const reverse=cross.move==='inout';
  const side=reverse ? -h.hand : h.hand, ax=side*c, ay=-side*s;
  const across=x*ax+y*ay;
  const lean=(h.vx+p.vx)*ax+(h.vy+p.vy)*ay;
  const ball=(g.ball.x-h.x)*ax+(g.ball.y-h.y)*ay;
  const show=reverse ? .78*ease((ball+.6)/.364) : cross.move==='hesi' ? .34 :
    ease((ball+.019)/.38)*(.59+.41*clamp((h.motion.show ?? h.motion.loadLeg)*side));
  const balance=.58+.42*ease((lean+1.6)/4.3);
  const leverage=ease((front-.34)/.73)*ease((2.53-d)/.86)*ease((1.13-abs(across))/.66);
  const repeat=.44+.56*ease((g.time-(p.lastBite ?? -4)-.52)/1.07);
  const power=leverage*balance*show*style.commit*repeat;
  if (power<.08) return;
  p.pursuit=null;
  p.lastBite=g.time;
  p.fake={id:h.id,start:g.time,power,ax,ay,side:sign(ax*cos(p.motion.heading)-ay*sin(p.motion.heading)),
    // A heavier defender commits less distance but takes an extra
    // beat to get his weight back onto the recovery foot.
    x:p.x,y:p.y,s,c,depth:front,stop:.142+.126*power+.144*(1-style.commit)};
}

// Move the first foot to the old hand, brake on that foot, then open
// a path to the handler's hip. A pass or a shot cancels the second step.
function counter(g,p,h,plan,style) {
  const f=p.fake;
  if (!f) return false;
  const age=g.time-f.start;
  if (h.id!==f.id || age>f.stop+.235 || g.phase!=='live') {
    p.fake=null;
    return false;
  }
  if (age>f.stop) return false;
  const step=ease(age/.081);
  const shift=step*(.114+.681*f.power);
  const retreat=clamp((h.x-f.x)*f.s+(h.y-f.y)*f.c+f.depth);
  const depth=retreat-.136*f.power*step;
  const look=atan2(-f.s+f.ax*.29*f.power,-f.c+f.ay*.29*f.power);
  plan.face+=turn(look-plan.face)*ease((f.stop+.06-age)/.173)*step;
  Object.assign(plan,{role:'bite',x:f.x+f.ax*shift+f.s*depth,y:f.y+f.ay*shift+f.c*depth,
    pace:style.slide,accel:18.9});
  return true;
}

function contain(g,p,h,hoop,plan,style) {
  readJab(g,p,h,style);
  if (counter(g,p,h,plan,style)) return;
  const speed=hypot(h.vx,h.vy);
  const dx=p.x-h.x,dy=p.y-h.y;
  const lead=(h.vx*dx+h.vy*dy)/(speed||1);
  const gap=hypot(dx,dy);
  const a=angle(h,hoop),s=sin(a),c=cos(a);
  const inward=h.vx*s+h.vy*c;
  // Off a putback, get back to the basket side around the shooter.
  // Leave the middle open for a dribbler going back out to the arc.
  const behind=dx*s+dy*c;
  if (g.phase==='live' && inward<-.32 && behind<.25 && gap<2.8) {
    const side=sign(dx*c-dy*s)||-h.hand;
    const depth=max(0,behind+.367);
    Object.assign(plan,{role:'recover',pace:style.sprint,accel:23,
      x:h.x+depth*s+1.41*c*side,y:h.y+depth*c-1.41*s*side});
    p.pursuit=null;
    return;
  }
  // After conceding a finish in 1×1, stay square on a straight drive
  // and stop retreating at the paint. A fake or a step to the side
  // still turns the defender's hips and opens a path past him.
  const anchor=p.id===32 && g.match?.mode==='1x1';
  const protect=(anchor && g.match.lastBasket!=='arc' || g.match?.lastBasket==='rim') && h.id===g.match.human &&
    !g.match.clear && behind>.62 && abs(dx*c-dy*s)<.86 && !g.cross;
  if (protect) {
    p.pursuit=null;
    plan.protect=true;
  }
  const chase=g.phase==='live' && !protect && inward>-.32 && recover(g,p,h);
  if (chase) {
    Object.assign(plan,{role:lead>.55 ? 'drop' : 'pursuit',velocity:chase,accel:21});
    return;
  }
  const recovering=p.fake || (speed>2.54 && lead<.28) || gap>2.5;
  const depth=protect ? min(anchor ? 2.62 : 2.05,max(.86,distance(h,hoop)-3.21)) : min(.82*distance(h,hoop),1.55);
  // Missed on the first step? Run for the hip and turn square again
  // when level. The guard has to cover the distance he gave away.
  const trail=gap>1 && lead<.34 && speed>2.83 && inward>1.82;
  // If the dribbler turns upcourt after a wide cross, keep running
  // toward the basket. Chasing the previous hip position makes the
  // guard take a step away from the hoop just as the drive starts.
  const along=trail ? mix(-.34,min(1.217,depth),ease((behind+.09)/1.07)) : depth;
  const side=trail ? (sign(dx*c-dy*s)||-h.hand)*.978 : 0;
  Object.assign(plan,{role:recovering ? 'recover' : 'contain',
    x:h.x+along*s+side*c+h.vx*.085,y:h.y+along*c-side*s+h.vy*.085,
    pace:recovering ? style.sprint : 3.8,accel:recovering ? 20.7 : 25});
}

// In individual games there's no weak-side assignment. The human can
// slide manually or ask to track the ball handler by holding Guard.
export function guardBall(g,h,hoop,inputs) {
  const m=g.match;
  if (m.free) return;
  // Everyone in 21 plays for their own rebound. The nearer defender
  // pressures the dribble and the other hunts the carom from the lane.
  // Switch only when beaten to avoid two guards trading places every step.
  if (m.mode==='21') {
    const guards=g.players.filter(p=>p!==h);
    const cost=p=>distance(p,h)-(p.id===m.primary ? .86 : 0)-(controlled(m,p.id) && controls(m,inputs,p.id).guard ? 1 : 0);
    m.primary=guards.reduce((a,b)=>cost(a)<cost(b) ? a : b).id;
  }
  for (const p of g.players) {
    if (p===h) continue;
    const plan=p.defense={role:'contain',face:angle(p,h),pace:3.8,accel:23};
    const human=controlled(m,p.id), input=controls(m,inputs,p.id);
    const {x=0,y=0}=input;
    if (human && (!input.guard || Math.hypot(x,y)>.1)) {
      p.fake=p.pursuit=null;
      const speed=(handsUp(m,p.id) ? 3.42 : input.sprint ? 6.65 : 4.65)/max(1,hypot(x,y));
      plan.velocity={x:x*speed,y:y*speed};
    } else if (m.primary && m.clear && distance(h,hoop)<3.86) {
      // Give a rebounder a path out of the paint, then meet him on
      // the way back in. Manual movement always overrides tracking.
      p.fake=p.pursuit=null;
      // Keep the side each defender is already on. Assigning the
      // left block by role can make them swap places across the
      // dribbler's path when all three land under the basket.
      const side=sign(p.x-h.x) || (p.id===m.primary ? -1 : 1);
      plan.x=side*max(2.05,side*h.x+1.64);
      plan.y=-1.93;
    } else if (m.primary && p.id!==m.primary && !human) {
      p.fake=p.pursuit=null;
      const d=distance(h,hoop);
      const angleIn=angle(h,hoop);
      const s=sin(angleIn),c=cos(angleIn);
      const depth=min(d*.5,2.15);
      const width=1.13+1.04*ease((d-1.6)/4.3);
      const wing=sign((p.x-hoop.x)*c-(p.y-hoop.y)*s) || 1;
      plan.x=hoop.x-s*depth+wing*c*width;
      plan.y=min(-1.32,hoop.y-c*depth-wing*s*width);
      plan.pace=4.4;
    } else {
      contain(g,p,h,hoop,plan,tendencies[p.id]);
    }
    if (human && handsUp(m,p.id)) {
      plan.role='closeout';
      plan.hand=sign(h.x-p.x)||1;
      plan.pace=min(3.42,plan.pace);
    }
  }
}

// Pick one low defender and keep that assignment through the gather.
// Starting on the weak side matters, as does having a shorter run to
// the rim. The other wing can now split the two unguarded passing lanes.
function rotate(g,h,hoop,guards,onBall,dt) {
  const d=distance(h,hoop);
  const nx=(hoop.x-h.x)/(d||1),ny=(hoop.y-h.y)/(d||1);
  const speed=h.vx*nx+h.vy*ny;
  const front=(onBall.x-h.x)*nx+(onBall.y-h.y)*ny;
  const exposed=ease((1.36-front)/1.25);
  const threat=max(ease((4.32-d)/2.1),
    ease((7.01-d)/2.35)*ease((speed-1.42)/3.21)*(.53+.47*exposed));
  let help=g.help;
  if (help && (h.id!==help.owner || (d>5 && threat<.018 && help.amount<.04))) help=g.help=null;
  if (!help && threat>.018) {
    const weak=-sign(h.x+.17*h.vx) || -1;
    let low,cost=Infinity;
    for (const q of guards) {
      if (q===onBall) continue;
      const score=distance(q,hoop)-.87*sign(q.x)*weak-(q.id===32 ? .51 : 0);
      if (score<cost) {cost=score;low=q;}
    }
    help=g.help={id:low.id,owner:h.id,side:sign(low.x)||weak,amount:0};
  }
  if (help && g.phase!=='gather') {
    help.amount=mix(help.amount,threat,1-exp(-dt*(threat>help.amount ? 15 : 6)));
  }
  return help;
}

function offBall(p,mark,h,hoop,plan,style,help) {
  const k=min(.84,1.78/(distance(mark,hoop)||1));
  const x=mix(mark.x,hoop.x,k)+mark.vx*.085,y=mix(mark.y,hoop.y,k)+mark.vy*.085;
  // Open the stance between ball and man, with a foot in the passing lane.
  let away=turn(angle(p,mark)-plan.face);
  if (abs(away)>2.7 && p.openSide) away=p.openSide*abs(away);
  if (abs(away)>1) p.openSide=sign(away);
  plan.check=away;
  plan.face+=max(-1.07,min(1.07,.412*away));
  const low=p.id===help?.id;
  const weight=help?.amount ?? 0;
  const tx=low ? 1.03*help.side : x*.67;
  const ty=low ? -2.44 : min(-2.54,y-.19);
  plan.x=mix(x,tx,weight);
  plan.y=mix(y,ty,weight);
  if (weight>.07) {
    plan.role=low ? weight>.46 ? 'help' : 'show' : 'split';
    plan.face+=turn(angle(p,h)-plan.face)*weight*(low ? .9 : .31);
    plan.pace=low ? style.sprint : 4.12;
    plan.accel=low ? 19.8 : 18.5;
  }
}

// Jump to the passing lane on a wing's first step up the floor. A
// guard who commits to the denial has to turn and chase a backdoor cut.
// Drop coverage and a big already helping in the paint stay home.
function denyPass(g,p,mark,h,plan,style,help) {
  const play=g.play;
  if (play?.id!==mark.id || play.role!=='backdoor' || !play.wing) return;
  const age=g.time-play.start-style.read;
  if (age<0) return;
  const low=help?.id===p.id ? help.amount : 0;
  if (p.denial?.start!==play.start) {
    const d=distance(mark,p);
    const reach=distance(mark,h);
    const close=((mark.x-h.x)*h.vx+(mark.y-h.y)*h.vy)/(reach||1);
    const show=play.plant ? 1 : ease((close-1.49)/3.08);
    const bite=ease((3.212-d)/1.07)*show*style.commit;
    p.denial={start:play.start,x:mark.x-.84*play.side,y:mark.y-1.53,bite};
  }
  const {x,y,bite}=p.denial;
  const length=play.plant ? .317 : .169;
  const watch=ease(age/.127)*(1-ease((age-length)/.329))*bite*(1-low);
  plan.x=mix(plan.x,x,watch);
  plan.y=mix(plan.y,y,watch);
  plan.face+=turn(angle(p,mark)-plan.face)*watch*.61;
  plan.pace=mix(plan.pace,style.slide,watch);

  // Once beaten, sprint back on the exposed hip. A late defender
  // has to play from behind until he can step across the cutter.
  const behind=play.side*(p.x-mark.x);
  const trail=ease((behind+.2)/.917)*(1-watch)*(1-low);
  plan.x=mix(plan.x,mark.x+1.042*play.side+.127*mark.vx,trail);
  plan.y=mix(plan.y,mark.y-.717+.144*mark.vy,trail);
  plan.pace=mix(plan.pace,style.sprint,trail);
}

// The timed read starts inside the arc. Keep Wynn on Cole's right hip
// and Vale in the lane so kicking to Lin still punishes the same help.
function matchup(g,p,h,mark,hoop,plan,style) {
  const collapse=h.id!==11 && distance(h,hoop)<5.25;
  const help=collapse && p.id===32;
  const trail=collapse && p.id===4 && h.id===7;
  if (trail) {
    const a=angle(h,hoop);
    Object.assign(plan,{role:'pursuit',x:h.x+cos(a)-.45*sin(a),y:h.y-sin(a)-.45*cos(a),pace:4.85});
    return;
  }
  if (help || h===mark) {
    readJab(g,p,h,style);
    if (counter(g,p,h,plan,style)) return;
    const chase=g.phase==='live' && recover(g,p,h);
    if (chase) {
      Object.assign(plan,{role:'drop',velocity:chase});
      return;
    }
  } else p.fake=p.pursuit=null;
  const target=help ? h : mark;
  const k=min(.8,(help ? 1.14 : .94)/(distance(target,hoop)||1));
  Object.assign(plan,{
    role:help ? 'help' : h===mark ? 'contain' : 'deny',
    x:mix(target.x,hoop.x,k)+target.vx*.12,y:mix(target.y,hoop.y,k)+target.vy*.12,
    check:turn(angle(p,mark)-plan.face),pace:p.id===32 ? 4.45 : 4.85,accel:25
  });
}


// A defender caught below a cutter on the way up to a pick must
// circle his outside shoulder to rejoin the play. A direct chase
// pins him in the gap between the dribbler and the screener.
function trailPick(g,p,mark,plan) {
  const play=g.play;
  if (play?.id!==mark.id || (play.role!=='approach' && play.role!=='screen') || g.time-play.start<.107) return;
  const nx=sin(play.angle),ny=cos(play.angle),sx=play.side*ny,sy=-play.side*nx;
  const depth=(p.x-mark.x)*nx+(p.y-mark.y)*ny;
  if (depth>=.72 || distance(p,mark)>2.58 || distance(mark,play.spot)>3.33) return;
  const width=(p.x-mark.x)*sx+(p.y-mark.y)*sy;
  const low=ease((.72-depth)/.854)*ease((width+1.62)/.63);
  const ahead=ease((width+.39)/1.62);
  plan.x=mix(plan.x,mark.x+sx*1.531+nx*(ahead*1.83-.437),low);
  plan.y=mix(plan.y,mark.y+sy*1.531+ny*(ahead*1.83-.437),low);
  plan.pace=mix(plan.pace,5.23,low);
}

// Chase over a set pick. See a sliver of daylight first, get the
// inside shoulder around the screener, then accelerate on the far hip.
// The second defender shows briefly and keeps sight of the roller.
function navigate(g,h,guards,onBall,assignment) {
  const play=g.play;
  if (play?.role!=='screen' || !play.set || g.phase!=='live') return;
  const p=g.players.find(q=>q.id===play.id);
  if (!p.route?.planted) return;
  const {side}=play;
  const nx=sin(play.angle),ny=cos(play.angle);
  const sx=side*ny,sy=-side*nx;
  const x=h.x-p.x,y=h.y-p.y;
  const across=x*sx+y*sy, along=x*nx+y*ny;
  if (across<-.86 || along>1.08 || hypot(x,y)>3.22) return;
  const q=onBall;
  const gap=distance(q,p);
  if (gap<1.96 && (q.x-p.x)*sx+(q.y-p.y)*sy<.85) {
    const around=ease((across+.63)/1.92);
    const line=around*1.76-.61;
    Object.assign(q.defense,{role:'navigate',velocity:null,pace:4.71,accel:23.1,
      x:p.x+sx*line-1.11*nx,y:p.y+sy*line-1.11*ny});
    q.pursuit=null;
  }
  const cover=guards.find(d=>assignment[d.id]===p.id);
  const show=ease((across+.82)/1.36);
  const plan=cover.defense;
  plan.x=mix(plan.x,p.x+nx*1.64+sx*1.29,show);
  plan.y=mix(plan.y,p.y+ny*1.64+sy*1.29,show);
  plan.face+=turn(angle(cover,h)-plan.face)*show;
  plan.role='show';
  plan.pace=4.72;
}

// Do not close to the receiver on the button press. Read the flight,
// run the long part of a closeout, then brake into short high-hand steps.
export function readFloor(g,handler,receiver,hoop,assignment,dt) {
  const guards=g.players.filter(p=>p.team==='defense');
  const pass=g.phase==='pass' && g.flight && g.flight.elapsed>.064;
  const h=pass ? receiver : handler;
  const onBall=guards.find(p=>assignment[p.id]===h.id);
  const help=g.practice && rotate(g,h,hoop,guards,onBall,dt);
  for (const p of guards) {
    const style=tendencies[p.id];
    const plan=p.defense={role:'deny',face:angle(p,h),pace:3.8,accel:21};
    const mark=g.players.find(q=>q.id===assignment[p.id]);
    if (p!==onBall) p.closeUntil=0;
    if (!g.practice) {
      matchup(g,p,h,mark,hoop,plan,style);
      if (p!==onBall) continue;
    } else if (p!==onBall) {
      p.fake=p.pursuit=null;
      offBall(p,mark,h,hoop,plan,style,help);
      denyPass(g,p,mark,h,plan,style,help);
      trailPick(g,p,mark,plan);
      continue;
    } else contain(g,p,h,hoop,plan,style);
    if (pass) {
      // Close with the hand nearest the catch. Keep that hand up if
      // the receiver goes straight into his shot.
      if (p.closePass!==g.start) {
        p.closePass=g.start;
        const line=angle(p,h);
        const shoulder=cos(angle(h,hoop)-line);
        p.closeHand=sign(shoulder)||1;
      }
      p.closeUntil=g.time+.386;
    }
    // Stay high as a quick catch-and-shoot goes into the contest.
    // The contest pose takes over once the shot reaches the set point.
    if (p.closeUntil>g.start && g.phase==='gather') p.closeUntil=g.time+.13;
    if (g.time<p.closeUntil && !plan.velocity && !p.fake) {
      plan.role='closeout';
      plan.hand=p.challenge?.hand ?? p.closeHand;
      plan.pace=style.sprint;
      plan.accel=20.8;
    }
  }
  if (g.practice) navigate(g,h,guards,onBall,assignment);
}
