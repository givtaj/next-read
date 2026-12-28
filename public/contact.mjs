// Court-space clearance for live possessions and continuous practice.
import { ankleAnchor, scaleOf } from './motion.mjs';

const {cos,sin,hypot,min,max,abs} = Math;
const clamp=t=>max(0,min(1,t));
const ease=t=>{ t=clamp(t); return t*t*(3-2*t); };

// Anticipate one shuffle. Protect the lane between the inside shoulder
// and the next bounce while letting a trailing guard get alongside.
export function liveSide(g,h) {
  return h.hand*(g.cross && !g.cross.same ? 1-2*ease((h.progress+.074)/.54) : 1);
}

// Take one retreating step before chasing down a drive.
// Turn off the lead foot and run for the outside hip. Commit to one side
// until the dribbler brakes or reverses so the guard cannot cut through him.
export function recover(g,p,h) {
  const x=p.x-h.x,y=p.y-h.y;
  const speed=hypot(h.vx,h.vy);
  const nx=h.vx/(speed||1),ny=h.vy/(speed||1);
  let move=p.pursuit;
  if (move && (move.id!==h.id || speed<1.6 || g.time-move.start>.91 ||
      nx*move.x+ny*move.y<.27)) move=p.pursuit=null;
  if (!move) {
    const front=x*nx+y*ny;
    if (speed<3.96 || front<.18 || front>1.92 || hypot(x,y)>2.17) return false;
    const edge=x*ny-y*nx;
    const side=abs(edge)>.37 ? Math.sign(edge) : -h.hand;
    move=p.pursuit={id:h.id,x:nx,y:ny,side,start:g.time};
  }
  const age=g.time-move.start;
  const step=ease(age/.293),trail=ease((age-.166)/.298);
  const side=move.side;
  const width=side*(1.027+(side*h.hand>0 ? .309 : 0)-.16*trail);
  const across=x*ny-y*nx;
  const along=x*nx+y*ny;
  const lateral=max(-3.52,min(3.52,(width-across)*6.12));
  const chase=min(5.43,max(0,speed-1.32-.97*step+trail*1.78+(along+.54)*-1.52*trail));
  const pace=max(1,hypot(lateral,chase)/(4.358+1.157*trail));
  const ax=(nx*chase+ny*lateral)/pace,ay=(ny*chase-nx*lateral)/pace;
  return {x:ax,y:ay};
}

// Read the shooting shoulder once on the plant. A trailing closeout
// reaches later and travels less vertically than a squared-up contest.
// A player under the glass keeps his feet down and shows both hands.
export function challenge(p,h,hoop) {
  const x=p.x-h.x, y=p.y-h.y;
  const toward=(x*(hoop.x-h.x)+y*(hoop.y-h.y))/max(.35,hypot(h.x-hoop.x,h.y-hoop.y));
  const trailing=ease((.22-toward)/1.21);
  const a=h.form.angle;
  const dx=h.form.bx-p.x+.346*h.finishHand*cos(a)+.342*sin(a);
  const dy=h.form.by-p.y-.346*h.finishHand*sin(a)+.342*cos(a);
  const side=dx*cos(p.angle)-dy*sin(p.angle);
  const delay=.034*ease((hypot(x,y)-.86)/.84)+.077*trailing;
  // A low helper inside the restricted area shows both hands straight
  // up. The chaser contests over the near shoulder from a step behind.
  const vertical=h.form.inside && p.defense?.role==='help' && hypot(p.x-hoop.x,p.y-hoop.y)<1.64;
  return {hand:abs(side)>.055 ? Math.sign(side) : -h.finishHand,
    delay, lift:1-.342*trailing,vertical,trailing};
}

export function contestRoom(p,hoop) {
  if (p.challenge.vertical) return 0;
  // Include the remaining slide while braking for takeoff.
  const x=p.x+p.vx*.052,y=p.y+p.vy*.052;
  const board=max(abs(x)-1.39,-1.69-y);
  return min(ease((board+.09)/.367),ease((hypot(x-hoop.x,y-hoop.y)-.54)/.591));
}

// During a kick-out or a return, shade the receiver's outside shoulder.
// Read a moving target a step ahead. Preserve the runner's speed along
// the lane while leaving space for the ball to pass at head height.
export function shadeLane(p,from,to,g) {
  if (p===from || p===to || from===to) return;
  const dx=g.lead ? g.lead.x-from.x : to.x-from.x+.114*to.vx;
  const dy=g.lead ? g.lead.y-from.y : to.y-from.y+.114*to.vy;
  const d=hypot(dx,dy);
  if (d<1.46) return;
  const nx=dy/d,ny=-dx/d,x=p.x-from.x,y=p.y-from.y;
  const depth=y*nx-x*ny;
  if (depth<.44 || depth>d-.22) return;
  const side=x*nx+y*ny;
  const across=p.vx*nx+p.vy*ny;
  if (abs(side)>.84 && abs(side+across*.146)>.84) return;
  // A passer coming off a sprint still travels while braking. Choose
  // the shoulder relative to the release point, even when both players
  // are running across the lane at the same speed.
  const brake=g.phase==='pass' ? min(.136,hypot(from.vx,from.vy)/50) : 0;
  const drift=brake*(from.vx*nx+from.vy*ny)*(1-depth/d);
  const aim=side+.128*across-drift;
  const high=p.y-ny*(side-drift);
  let dir=high+abs(ny)*.824>-.45 ? -Math.sign(ny) :
    high-abs(ny)*.824<-11.78 ? Math.sign(ny) : Math.sign(aim)||1;
  // Two defenders arriving together must not both try to clear to
  // the same shoulder. If a teammate occupies the near lane, take
  // the other side while the ball is still in the passer's hands.
  if (!g.flight && abs(aim)<.46 && abs(side)<.52 && across*side<.185) {
    for (const q of g.players) {
      if (q===p || q===from || q===to) continue;
      const dx=q.x-p.x,dy=q.y-p.y;
      const lateral=dx*nx+dy*ny;
      if (abs(lateral)>1.58 || abs(dy*nx-dx*ny)>.96 || abs(lateral)<.29) continue;
      const other=-Math.sign(lateral);
      const y=high+ny*other*.77;
      if (y<-.51 && y>-11.72) dir=other;
    }
  }
  // A corner passer can pivot into the lane faster than a defender
  // can reverse a step. Keep a way out on the court side of the pass.
  const baseline=g.lead && from.y>-.98 && depth<2.71 && abs(ny)>.58;
  if (baseline && (side*ny<.42 || high+abs(ny)*.71>-.48)) dir=-Math.sign(ny);
  const plan=g.phase==='pass' && p.defense;
  let vx=p.vx,vy=p.vy;
  // A recovering player can close out parallel to a pass. Using just
  // his old velocity here carries him past the cutter in the wrong direction.
  if (plan && !plan.velocity) {
    const x=plan.x-p.x,y=plan.y-p.y;
    const k=min(5,plan.pace/(hypot(x,y)||1))*ease((abs(side)-.29)/.48);
    vx=k*x;
    vy=k*y;
  }
  const change=max(-3.85,min(3.85,(dir*.792-side)*8.6))-(vx*nx+vy*ny);
  // Plant hard when a sprint toward the baseline would carry the
  // defender across the release point of a pass out of the corner.
  const brakeNow=depth<2.76 && dir*across<0 && (baseline || high+abs(ny)*.824>-.45);
  return {x:vx+change*nx,y:vy+change*ny,brake:brakeNow ? 34 : 25};
}

function room(g,h,q,d) {
  const scale=(scaleOf[h.id]+scaleOf[q.id])*.5;
  if (h.id!==g.owner) {
    // Keep an outlet passer's elbows clear while a cutter goes past.
    if (g.phase==='return' && (g.board.id===h.id || g.board.id===q.id)) {
      const t=g.time-g.board.start;
      return scale*(1.12+.223*ease((t-.108)/.18)*ease((.724-t)/.152));
    }
    // A teammate collecting a carom below the knee needs space on
    // either side of his stance as he leans down between his legs.
    if (g.phase==='shot' && g.result && (g.board.id===h.id || g.board.id===q.id)) {
      // Start boxing out at shoulder height to clear the fingers of
      // a teammate who has to pull out of the same rebound.
      return (1.12+.186*ease((1.927-g.ball.z)/.9))*scale;
    }
    // A vertical helper and a jumping chaser can bring both bent
    // elbows through the same gap as they raise their hands.
    if (h.challenge && q.challenge && (h.challenge.vertical || q.challenge.vertical)) {
      const t=g.time-Math.max(h.contestAt,q.contestAt);
      return scale*(1.12+.102*ease((.646-t)/.214));
    }
    // The screener has planted both feet and tucked both elbows.
    // Let the defender squeeze past without moving the screen.
    if (h.route?.planted || q.route?.planted) return .963*scale;
    // A cutter facing a side-on defender brings the fingers of the
    // receiving hand past the defender's elbow.
    if (h.team!==q.team) {
      const mate=h.team==='offense' ? h : q;
      const front=abs((h.x-q.x)*sin(mate.motion.heading)+(h.y-q.y)*cos(mate.motion.heading))/d;
      const square=abs(sin(h.motion.heading-q.motion.heading));
      return scale*(1.12+.071*ease((front-.673)/.192)*ease((square-.54)/.282));
    }
    return 1.12*scale;
  }
  const c=cos(h.angle),s=sin(h.angle),x=q.x-h.x,y=q.y-h.y;
  const front=(x*s+y*c)/d, side=(x*c-y*s)/d;
  if (g.phase==='live') {
    if (g.cross?.move==='wrap' && front<.12) return scale*(1.12+.293*ease((.12-front)/.67));
    const hand=liveSide(g,h)*side;
    const lane=front+.57*hand;
    const width=q.route?.planted ? 1.042 : q.team==='offense' ? 1.16 : .935;
    // During a switch the off arm still sweeps past the old hip.
    // Keep room for both hands until the ball clears that shoulder.
    const sweep=g.cross ? .122*ease((abs(side)-.46)/.48)*ease((.73-h.progress)/.26) : 0;
    // A ball handler pivoting across the lane sweeps the off arm
    // wider than a runner driving forward shoulder to shoulder.
    const forward=h.vx*s+h.vy*c;
    const elbow=.126*ease((.042-hand)/.927)*ease((front+.33)/.707)*ease((3.26-forward)/2.12);
    // Side by side at a sprint, two bent elbows can occupy the same
    // space even with the ball protected on the outside shoulder.
    const parallel=ease((cos(q.motion.heading-h.angle)-.922)/.063);
    const pinched=ease((min(q.motion.leftArm ?? 0,q.motion.rightArm ?? 0)-.46)/.35);
    const stride=.087*pinched*parallel*ease((abs(side)-.888)/.079)*ease((forward-2.98)/1.21)*
      ease((q.vx*s+q.vy*c-2.19)/1.86);
    // When cutting in opposite directions, both players' elbows
    // swing toward the same hip even with the off hand tucked.
    const facing=ease((-.572-cos(q.motion.heading-h.angle))/.311);
    const brush=.129*facing*ease((abs(side)-.79)/.188);
    return scale*(width+max(sweep,elbow,stride,brush,.353*ease((lane+.414)/1.39)));
  }
  if (h.action==='dunk') {
    // The dunker's shooting arm sweeps past the defender before the
    // elbow reaches shoulder level. Shade that hip through the plant.
    const lane=side*h.finishHand;
    const wheel=h.form.long ? 0 : ease((lane-.27)/.603)*ease((.524-h.progress)/.12);
    return scale*(1.205+.137*ease((front+.44)/.91)+.237*wheel);
  }
  // Once the ball is loose the shooter can chase it at full speed.
  // Allow for a reaching rebounder or a teammate crossing his path.
  if (g.phase==='return' || g.board?.held) return (g.board.id===q.id ? 1.396 : 1.19)*scale;
  if (g.phase==='shot' && g.result) return (g.board.id===q.id ? 1.146 : 1.118)*scale;
  if (g.phase==='pass') return scale*(q.id===g.receiver ? 1.382 : 1.139+.267*ease((front+.08)/.95));
  // A cutter can catch a shooter who has landed and started
  // following the shot. Leave room for his first running stride.
  if (g.phase==='shot' && !g.flight?.loading && q.team==='offense') return 1.12*scale;
  // Give an extended elbow time to fold as a defender comes down.
  // This includes the first step to collect a miss below the glass.
  if (q.challenge && g.phase==='shot' && !g.flight?.loading && !g.result) {
    const t=g.time-q.contestAt-q.challenge.delay;
    return scale*(1.09+.223*ease((1.092-t)/.29));
  }
  const protect=g.phase==='gather' || g.flight?.loading;
  const lane=front+side*(protect ? .53*h.finishHand : 0);
  // Protect the gather on a fast takeoff before the ball clears
  // the defender's elbows. The extra room fades as the arm extends.
  const tuck=protect ? .076*h.form.speed*ease((.396-h.progress)/.139) : 0;
  return scale*max(protect ? 1.091 : .982,.982+(.19+tuck)*ease((lane+.31)/1.18));
}

// Make space for a loose ball as it drops, even when the shooter or
// another cutter arrives at the rebounder's original mark. Step alongside
// a moving carom and face it instead of running underneath its flight.
export function boxOut(g,dt) {
  const b=g.ball,f=g.flight;
  for (const q of g.players) {
    // On a dead ball the shooter also has to step clear of the net.
    if (q.jump>0 || (q.id===g.owner && !(g.match && f.made))) continue;
    const dx=q.x-b.x,dy=q.y-b.y,d=hypot(dx,dy);
    const low=ease((1.02-b.z)/.61)*ease((1.32-(f.elapsed-f.duration))/.302);
    // A long miss can cross the back shoulder of a player in pursuit.
    // Leave room for his elbow until he turns to see the ball again.
    const blind=ease((.248+dx*sin(q.angle)+dy*cos(q.angle))/.293);
    // A long carom over the back shoulder can still pass over the
    // outside shoe as the player turns. Step around it until square.
    const side=abs(dx*cos(q.motion.heading)-dy*sin(q.motion.heading))/(d||1);
    const around=ease((side-.572)/.338)*ease((2.29-b.z)/.52);
    const space=q.id===g.board.id ? max(.435*scaleOf[q.id]+.119*low+.14*blind,
      .759*scaleOf[q.id]*around) : .684;
    if (d>=space) continue;
    const nx=d ? dx/d : -sin(q.angle),ny=d ? dy/d : -cos(q.angle);
    // A rebound still above the rim leaves time to adjust the
    // next step. Avoid a sudden lateral push as the shot drops in.
    const push=min(space-d,3.54*dt*ease((3.087-b.z)/.52));
    q.x+=nx*push;
    q.y+=ny*push;
    const closing=min(0,(q.vx-f.vx)*nx+(q.vy-f.vy)*ny);
    q.vx-=nx*closing;
    q.vy-=ny*closing;
  }
}

const planting=p=>p.route?.role==='screen' && hypot(p.vx,p.vy)<.283;

// The wide base only protects the space behind planted hips.
function sealAgainst(p,nx,ny) {
  if (!p.seal) return 0;
  const front=nx*sin(p.motion.heading)+ny*cos(p.motion.heading);
  return p.seal*ease((front-.43)/.48);
}

// Resolve closing velocity along the contact normal only. The runner
// keeps the tangential component of his drive. A stationary shooter or
// airborne finisher has priority over a player chasing the rebound.
export function separate(g,dt) {
  const {players}=g;
  for (let i=0;i<players.length;i++) {
    for (let j=i+1;j<players.length;j++) {
      const h=players[j].id===g.owner ? players[j] : players[i];
      const q=h===players[i] ? players[j] : players[i];
      const x=h.x-q.x,y=h.y-q.y,d=hypot(x,y);
      if (d>=1.61) continue;
      const nx=d ? x/d : 1, ny=d ? y/d : 0;
      const seal=sealAgainst(h,nx,ny)-sealAgainst(q,-nx,-ny);
      // A settled box out is back-to-chest. Let the trailing player
      // close the last step until his hands reach the braced shoulder.
      // Keep the normal running clearance when someone turns the corner.
      let space=room(g,h,q,d||1);
      if (seal) {
        const trail=seal>0 ? q : h;
        const facing=(sin(trail.motion.heading)*nx+cos(trail.motion.heading)*ny)*Math.sign(seal);
        space-=.237*abs(seal)*ease((facing-.55)/.4);
      }
      if (d>=space) continue;
      const holder=h.id===g.owner;
      // A runner turning the baseline corner needs a way back onto
      // the court. Let the defender yield on that side of the drive.
      const rail=holder && g.phase==='live' && q.y<h.y ?
        ease((h.y+2.4)/.986)*ease((3.86-abs(h.x))/1.76) : 0;
      // Let a defender brush a screener, but not carry him along
      // the baseline from behind. Finish the last step before
      // locking the pick. The ball handler can still dislodge it.
      let share=h.action==='dunk' ? 0 : h.route?.planted ? 0 : q.route?.planted ? 1 :
        !holder && planting(h) ? 0 : !holder && planting(q) ? 1 :
        h.route?.role==='approach' && q.team==='defense' ? .277 :
        holder ? h.jump>0 ? .02 : g.phase==='live' ? .37-.336*rail : .115 : .5;
      // The old shooter has no right of way on a live miss. A runner
      // meeting a planted defender must go around, not carry him to the rim.
      if (g.match && !h.jump && !q.jump && (g.phase==='live' || g.flight?.miss && !g.flight.loading)) {
        const into=max(0,-h.vx*nx-h.vy*ny),back=max(0,q.vx*nx+q.vy*ny);
        share=(.06+into)/(.12+into+back);
      }
      share+=(Number(seal<0)-share)*.96*abs(seal);
      const push=min(space-d,max(.813-d,dt*2.82));
      const closing=min(0,(h.vx-q.vx)*nx+(h.vy-q.vy)*ny);
      h.x+=nx*push*share;
      h.y+=ny*push*share;
      q.x-=nx*push*(1-share);
      q.y-=ny*push*(1-share);
      h.vx-=nx*closing*share;
      h.vy-=ny*closing*share;
      q.vx+=nx*closing*(1-share);
      q.vy+=ny*closing*(1-share);
    }
  }
}

// Shorten a recovery step before a toe lands on somebody else's shoe.
// The outsole spans -87 mm to +218 mm in the ankle frame. Project both
// shoes onto the line between the hips, leaving room for the toe boxes.
const feet=['left','right'];
function moveShoe(p,key,at,x,y) {
  const foot=p.motion[key];
  const next={...foot,x:foot.x+x,y:foot.y+y};
  if (!foot.contact) {
    // The animation limits a reaching step at the hip. Apply the
    // correction to the visible toe, even when the goal was wider.
    const tip=ankleAnchor(p,next,key==='left' ? -1 : 1);
    next.x+=at.x+x-tip.x;
    next.y+=at.y+y-tip.y;
  }
  p.motion[key]=next;
}

function avoidStep(p,key,q,other) {
  const a=p.motion[key],b=q.motion[other];
  const moveA=!a.contact || !a.age, moveB=!b.contact || !b.age;
  if (!moveA && !moveB || abs(a.lift-b.lift)>.217) return;
  const u=ankleAnchor(p,a,key==='left' ? -1 : 1);
  const v=ankleAnchor(q,b,other==='left' ? -1 : 1);
  const x=u.x-v.x,y=u.y-v.y;
  if (x*x+y*y>.32) return;
  const length=hypot(p.x-q.x,p.y-q.y)||1;
  const nx=(p.x-q.x)/length,ny=(p.y-q.y)/length;
  const sa=scaleOf[p.id],sb=scaleOf[q.id];
  const ax=sin(a.yaw),ay=cos(a.yaw),bx=sin(b.yaw),by=cos(b.yaw);
  const dx=x+.065*(ax*sa-bx*sb),dy=y+.065*(ay*sa-by*sb);
  const lateral=abs(dx*ny-dy*nx);
  const width=.086*(sa+sb)+.121*(sa*abs(nx*ax+ny*ay)+sb*abs(nx*bx+ny*by));
  const overlap=width-(dx*nx+dy*ny);
  if (overlap<=0) return;
  const adjust=min(.407,overlap)*ease((.395-lateral)/.094);
  if (!adjust) return;
  const push=moveA && moveB ? .5 : 1;
  if (moveA) moveShoe(p,key,u,nx*push*adjust,ny*push*adjust);
  if (moveB) moveShoe(q,other,v,-nx*push*adjust,-ny*push*adjust);
}

// If the ball handler changes direction while a shoe is airborne, pull
// back the reaching step. This keeps the last half of the dribble free
// without asking the ball to dodge a defender at the floor.
function shorten(p,h,side,key) {
  const foot=p.motion[key];
  if (foot.contact && foot.age>0) return;
  const x=p.x-h.x,y=p.y-h.y,d=hypot(x,y)||1;
  if (d>1.853) return;
  const nx=x/d,ny=y/d;
  const front=nx*sin(h.angle)+ny*cos(h.angle);
  const reach=.66+.283*ease((front+.17)/.882);
  const at=ankleAnchor(p,foot,side);
  const depth=(at.x-h.x)*nx+(at.y-h.y)*ny;
  if (depth>=reach) return;
  const width=abs((at.x-h.x)*ny-(at.y-h.y)*nx);
  const move=min(.268,reach-depth)*ease((.865-width)/.387)*
    (foot.contact ? 1 : ease(foot.age/.072));
  if (move) p.motion[key]={...foot,x:foot.x+move*nx,y:foot.y+move*ny};
}

// The receiving leg cannot stride into the bounce on a hard switch.
// Shorten that step before landing and drive out of it on the next beat.
function crossStep(p) {
  const key=(p.move==='inout' || p.move==='hesi' ? -p.hand : p.hand)>0 ? 'left' : 'right';
  const foot=p.motion[key];
  if (foot.contact && foot.age>0) return;
  const s=sin(p.angle),c=cos(p.angle);
  const x=foot.x-p.x,y=foot.y-p.y;
  const depth=x*s+y*c;
  const t=p.progress;
  const load=ease((t-.143)/.31)*ease((.897-t)/.221);
  const move=max(0,depth-.14)*load*(foot.contact ? 1 : ease(foot.age/.078));
  if (move) p.motion[key]={...foot,x:foot.x-move*s,y:foot.y-move*c};
}

export function clearSteps(g) {
  const {players}=g;
  if (g.phase==='live' || (g.phase==='gather' || g.phase==='pass') && g.ball.z<.81) {
    const h=players.find(p=>p.id===g.owner);
    if (g.cross && g.cross.move!=='wrap' && g.cross.move!=='legs') crossStep(h);
    for (const p of players) if (p!==h) {
      shorten(p,h,-1,'left');
      shorten(p,h,1,'right');
    }
  }
  for (let i=0;i<players.length;i++) {
    const p=players[i];
    for (let j=i+1;j<players.length;j++) {
      const q=players[j];
      if (p.jump>.12 || q.jump>.12 || hypot(p.x-q.x,p.y-q.y)>1.78) continue;
      for (const key of feet) for (const other of feet) avoidStep(p,key,q,other);
    }
  }
}

// Aim a low bounce just inside a closing shoe. A stride already in
// progress has a destination. A planted foot stays where it is.
export function bounceRoom(g,h,b,time=0) {
  if (b.z>.643) return;
  const height=ease((.643-b.z)/.31);
  const x=h.x+time*h.vx,y=h.y+time*h.vy;
  // A defender closing from the front can send a bounce back onto
  // the handler's shin. Leave the last adjustment to the player's own
  // foot, including during the low part of a moving pickup.
  for (let i=0;i<=g.players.length;i++) {
    const q=g.players[i] ?? h;
    if (i<g.players.length && q===h) continue;
    if (q.jump>.096 || abs(b.x-q.x)>1.21 || abs(b.y-q.y)>1.21) continue;
    const scale=scaleOf[q.id];
    for (const key of feet) {
      const f=q.motion[key];
      const t=time && f.goal ? ease(time/max(.025,f.duration-f.age)) : 0;
      const at=ankleAnchor(q,f,key==='left' ? -1 : 1);
      const fx=at.x+(t ? (f.goal.x-f.x)*t : 0),fy=at.y+(t ? (f.goal.y-f.y)*t : 0);
      const dx=b.x-fx,dy=b.y-fy;
      if (dx*dx+dy*dy>.298) continue;
      const yaw=t ? f.yaw+t*(f.goal.yaw-f.yaw) : f.yaw;
      const s=sin(yaw),c=cos(yaw);
      const sole=max(-.039,min(.172*scale,dx*s+dy*c));
      const ax=fx+s*sole,ay=fy+c*sole;
      const u=b.x-ax,v=b.y-ay,d=hypot(u,v);
      // Leave space for the shin over the ankle on a bent leg.
      const room=.128+.083*scale+(time ? .042 : 0)+(q===h ? 0 : .055*ease((b.z-.14)/.18));
      if (d>=room+.11) continue;
      const len=hypot(x-ax,y-ay)||1;
      const back=h.move==='wrap' && (b.x-x)*s+(b.y-y)*c<0 ||
        h.move==='legs' && h.progress>.01 && (key==='left')===(h.hand>0);
      const dir=back ? -1 : 1;
      const nx=q===h ? s*dir : (x-ax)/len,ny=q===h ? c*dir : (y-ay)/len;
      const along=u*nx+v*ny;
      const side=abs(u*ny-v*nx);
      // A consistent normal avoids flipping to the opposite side of the
      // shoe as two moving feet cross the new bounce point.
      const move=max(0,room-along)*height*ease((room+.101-side)/.146)*
        ease((room+.105-d)/.121);
      b.x+=nx*move;
      b.y+=ny*move;
    }
  }
}
