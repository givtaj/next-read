// Movement away from the ball in untimed practice. Read one snapshot of
// the floor per step. Only one player can use the lane at a time.
const {abs,atan2,cos,exp,hypot,max,min,sign,sin}=Math;
const clamp=t=>min(1,max(0,t));
const ease=t=>{ t=clamp(t); return t*t*(3-2*t); };
const mix=(a,b,t)=>a+(b-a)*t;
const angle=(p,q)=>atan2(q.x-p.x,q.y-p.y);
const turn=t=>atan2(sin(t),cos(t));
const dist=(p,q)=>hypot(q.x-p.x,q.y-p.y);
const pace=p=>hypot(p.vx,p.vy);
const at=(g,id)=>g.players.find(p=>p.id===id);
const rim={x:0,y:-1.66};
const pick=play=>play?.role==='approach' || play?.role==='screen';

function reset(g,h) {
  const [left,right]=g.players.filter(p=>p.team==='offense' && p!==h).sort((a,b)=>a.x-b.x);
  g.spacing={owner:h.id,left:left.id,right:right.id,held:0,drive:0,side:0,ready:g.time};
  g.play=null;
  return g.spacing;
}

// Face the basket on the wing. Against the back line the handler
// needs a way around the pick without first stepping out of bounds.
function screenAngle(h) {
  return angle(h,rim)*ease((h.y+11.66)/1.56);
}

function point(h,side,width,depth) {
  const a=screenAngle(h),s=sin(a),c=cos(a);
  return {x:h.x+s*depth+c*side*width,y:h.y+c*depth-s*side*width};
}

function screenSpot(h,side) {
  const skew=side*sin(angle(h,rim)-screenAngle(h));
  return point(h,side,1.22+max(0,skew)*1.57,1.63);
}

function screen(g,h,space,called) {
  const {left,right}=space;
  const preferred=abs(h.x)>2.58 ? -sign(h.x) : h.hand;
  const a=screenAngle(h);
  let best,score=Infinity;
  for (const id of [left,right]) {
    const p=at(g,id);
    for (const side of [-1,1]) {
      const spot=screenSpot(h,side);
      if (abs(spot.x)>6.6 || spot.y>-.98 || spot.y< -11.58) continue;
      const across=(p.x-h.x)*cos(a)-(p.y-h.y)*sin(a);
      const depth=(p.x-h.x)*sin(a)+(p.y-h.y)*cos(a);
      const exit=point(h,side,3.17,.239);
      // A screen against the sideline leaves no lane outside it.
      // Account for the handler's exit and the screener's approach.
      const rail=max(0,abs(exit.x)-6.83,exit.y+.82,-11.553-exit.y);
      const cross=across*side<.145 && depth<2.64;
      const cost=dist(p,spot)+max(0,-side*across)*1.12+(side===preferred ? 0 : 1.94)
        +rail*9.3+(cross ? 2.73 : 0)
        -(id===22 ? .77 : 0);
      if (cost<score) {
        best={id,role:'approach',side,spot,angle:a,start:g.time,called,detour:cross};
        score=cost;
      }
    }
  }
  g.play=best;
  space.held=0;
  space.ready=g.time+5.4;
  return !!best;
}

function cut(g,h,p,kind) {
  const roll=kind==='roll' || kind==='slip';
  const side=roll && abs(h.x)>1.24 ? -sign(h.x) : abs(p.x)>1.16 ? sign(p.x) : abs(h.x)>1.33 ? -sign(h.x) :
    p.id===g.spacing.left ? -1 : 1;
  const wing=p.y>-5.06 && abs(p.x)>3.14;
  // The wing shows a step toward the pass, then dives behind the
  // defender. A high cutter goes around the defender's outside hip.
  const jab=kind==='backdoor' && pace(p)<2.78;
  const show=angle(p,h);
  g.play={id:p.id,role:kind,side,start:g.time,wing:wing && !roll,
    plant:jab ? {x:p.x+.284*sin(show),y:p.y-.38+.27*cos(show)} : null};
  g.spacing.held=0;
  g.spacing.ready=g.time+4.38;
}

function clear(g) {
  g.play=null;
  g.spacing.held=0;
  g.spacing.ready=g.time+2.35;
}

// A call takes effect during a live dribble, including a crossover.
// Passes and shots retain priority throughout the route.
export function callPlay(g,kind) {
  if (!g.practice || g.phase!=='live' || !['screen','cut'].includes(kind)) return false;
  const h=at(g,g.owner);
  const space=g.spacing?.owner===h.id ? g.spacing : reset(g,h);
  if (kind==='screen') {
    if (g.play) {
      space.give=true;
      // Give a wave-off room. Re-offer a pick after a change of spot.
      space.used={x:h.x,y:h.y};
      clear(g);
      return true;
    }
    return g.range>=3.9 && screen(g,h,space,true);
  }
  if (pick(g.play)) {
    cut(g,h,at(g,g.play.id),g.play.set ? 'roll' : 'slip');
  } else {
    if (g.play || g.range<2.86) return false;
    const weak=abs(h.x)>1.49 ? -sign(h.x) : h.hand;
    const p=at(g,weak<0 ? space.left : space.right);
    cut(g,h,p,'backdoor');
  }
  return true;
}

function readDrive(g,h,s,dt) {
  const a=angle(h,rim);
  const speed=h.vx*sin(a)+h.vy*cos(a);
  const run=ease((speed-1.42)/3.08)*ease((7.74-g.range)/1.9);
  const threat=max(run,ease((4.59-g.range)/2.31));
  s.drive=mix(s.drive,threat,1-exp(-dt*(threat>s.drive ? 12 : 4)));
  const x=h.x+.264*h.vx;
  if (abs(x)>1.54 || !s.side) s.side=sign(x)||h.hand;
  if (s.drive<.075) s.side=0;
  if (g.play || g.phase!=='live') return;
  const moving=pace(h);
  const age=g.time-g.lastPass;
  if (age<.41 && g.passer && g.range>4.96 && abs(h.x)>3.25 && age>.094 &&
      !s.give && !g.cross && moving<2.54) {
    // Give and go from above the break. On a baseline kick-out,
    // the passer is already inside and needs to clear the lane.
    s.give=true;
    const p=at(g,g.passer);
    if (p.y< -5.38 && dist(p,h)>3.53 && abs(p.x)<4.34) {
      cut(g,h,p,'give');
      return;
    }
  }
  if (g.time<s.ready || g.cross) { s.held=0; return; }
  // Dribbling at a closely guarded wing is a backdoor signal.
  // Leave the far corner open when help commits to a straight drive.
  if (moving>2.6 && g.range>4.38) {
    for (const id of [s.left,s.right]) {
      const p=at(g,id),d=dist(p,h);
      const toward=((p.x-h.x)*h.vx+(p.y-h.y)*h.vy)/d;
      // A hard dribble at the wing calls for a head start. Read the
      // approach of both players before the receiver lifts into the drive.
      const close=toward-((p.x-h.x)*p.vx+(p.y-h.y)*p.vy)/d;
      const rush=ease((abs(h.x+.64*h.vx)-2.51)/1.44)*ease((close-3.19)/3.76);
      if (d<4.64+2.67*rush && d>2.71 && abs(p.x)>4 && toward>.79*moving && abs(h.vx)>1.92) {
        cut(g,h,p,'backdoor');
        if (rush>.23) g.play.plant=null;
        return;
      }
    }
  }
  if (s.drive>.39 && g.range>4.43 && g.range<6.87 && speed>2.2 && abs(h.x)>2.78) {
    const weak=at(g,s.side>0 ? s.left : s.right);
    if (weak.y< -4.11 && dist(h,weak)>4.69) {
      cut(g,h,weak,'dive');
      return;
    }
  }
  // After a size-up, offer a screen. Wait for a new read rather than
  // cycling through the same play while the user is standing still.
  if (s.used && hypot(h.x-s.used.x,h.y-s.used.y)>2.49) s.used=null;
  const wait=!s.used && g.range>5.46 && h.y< -4.36 && moving<2.08;
  s.held=wait ? s.held+dt : 0;
  if (s.held>.943) screen(g,h,s,false);
}

// Drive and kick spacing. The near wing lifts behind the drive and
// the far wing drifts toward the baseline, keeping a diagonal outlet.
// A pass across the lane should have a target above the help defender.
function outlet(g,h,p,s,defender) {
  const side=p.id===s.left ? -1 : 1;
  const x=side*(h.x+.234*h.vx);
  const close=ease((x-1.42)/2.45);
  const lift=side===s.side ? s.drive : 0;
  const drift=side===-s.side ? s.drive : 0;
  const base=ease((h.y+7.86)/2.23);
  const help=g.help?.id===defender.id && g.help.owner===h.id ? g.help.amount : 0;
  const high=close*ease((x-1.44)/1.41);
  // Fill the slot vacated by a wing handler. Follow the three-point
  // line on the way up. A straight line would run through the drive.
  const behind=high*ease((h.y-p.y+2.49)/1.91);
  let theta=.105+.177*base+.324*lift-(.267+.075*help)*drift;
  if (g.play && g.play.id!==p.id && !pick(g.play)) {
    theta=mix(theta,h.y> -5.34 ? .404 : .077,.46*(1-drift));
  }
  theta=mix(theta,1.411-.19*lift,behind);
  const gap=dist(p,defender);
  // If the defender stays between ball and corner, slide up behind
  // the outlet instead of asking the passer to throw through him.
  const dx=h.x-p.x,dy=h.y-p.y;
  const lane=abs((defender.x-p.x)*dy-(defender.y-p.y)*dx)/(hypot(dx,dy)||1);
  const deny=ease((1.064-lane)/.841)*ease((3.01-gap)/1.56);
  theta+=.209*deny*lift*(1-behind);
  const u=max(p.x*side-.794,min(6.59+.214*drift,7.08*cos(theta)));
  let v=-1.66-7.08*sin(theta);
  if (close>0 && behind<.96 && p.x*side>4.29) {
    v=mix(v,min(v,h.y-1.75),close*(1-behind));
  }
  const pace=3.64+1.17*max(lift,drift,close);
  const role=high>.43 || lift>.2 ? 'lift' : drift>.2 ? 'drift' : 'space';
  const open=ease((gap-1.66)/1.47);
  return {role,x:side*u,y:v,pace,face:angle(p,h),signal:max(lift*.63,drift)*(.37+.63*open)};
}

function approach(g,h,p,play,defender,dt) {
  const {side}=play;
  const age=g.time-play.start;
  const spot=play.spot;
  const d=dist(spot,p);
  if (play.role==='approach') {
    // Follow a walking handler until the final two steps. The spot
    // and angle then stay fixed for the duration of the pick.
    if (d>1.17 && age<1.6) {
      const next=screenSpot(h,side);
      const adjust=1-exp(-dt*5);
      spot.x=mix(spot.x,next.x,adjust);
      spot.y=mix(spot.y,next.y,adjust);
      play.angle+=turn(screenAngle(h)-play.angle)*adjust;
    }
    const missed=g.range<3.41 || dist(h,spot)>3.74 || spot.y>-.62 || abs(spot.x)>6.91;
    if (missed || age>2.95) {
      clear(g);
      return;
    }
    if (play.detour) {
      // If the screener starts on the wrong side, curl around the
      // defense instead of squeezing between the ball and the guard.
      const dx=p.x-h.x,dy=p.y-h.y;
      const deep=dx*sin(play.angle)+dy*cos(play.angle);
      const wide=side*(dx*cos(play.angle)-dy*sin(play.angle));
      if (wide>.79 || age>1.82) play.detour=false;
      else {
        const width=mix(-1.72,1.56,ease((deep-1.87)/.97));
        const via=point(h,side,width,3.376);
        return {role:'approach',...via,face:angle(p,via),pace:5.54,brace:0};
      }
    }
    const face=play.angle-side*1.682;
    // When a defender occupies the mark, come to rest a shoe's
    // width outside his hip instead of continuing to push into him.
    const arrived=d<.248 || age>1.27 && d<.436 && pace(p)<.363;
    if (arrived && pace(p)<.77 && abs(turn(face-p.motion.heading))<.32) {
      play.role='screen';
      play.anchor={x:p.x,y:p.y};
      play.arrive=g.time;
      g.spacing.used={x:h.x,y:h.y};
    } else {
      return {role:'approach',...spot,face,pace:5.54,brace:ease((1.31-d)/.876)};
    }
  }

  const a=play.angle,dx=h.x-p.x,dy=h.y-p.y;
  const along=dx*sin(a)+dy*cos(a),across=(dx*cos(a)-dy*sin(a))*side;
  const set=play.set;
  // The drive can arrive before both feet are down. A player who has
  // lost his spot slips to space instead of screening on the move.
  if (!set && dist(p,play.anchor)>.218 && pace(p)>1.24) {
    if (g.range>3.32) cut(g,h,p,'slip');
    else clear(g);
    return;
  }
  const {left,right,heading}=p.motion;
  const stance=(right.x-left.x)*cos(heading)-(right.y-left.y)*sin(heading);
  const stopped=pace(p)<.078 && left.contact && right.contact && stance>.509 && p.motion.brace>.92;
  if (!set && stopped && g.time-play.arrive>.086) play.set=g.time;
  if (set && across>-.69 && dist(h,p)<3.15 && dist(defender,p)<2.06) play.engaged ??= g.time;
  const through=set && (along>-.13 && across>.25 || play.engaged && g.time-play.engaged>.748);
  const away=dist(h,p)>3.47 || along>.73 && across<0;
  if (set && g.time-set>.248 && (through || away || g.time-set>1.93) || !set && g.time-play.arrive>.71) {
    if (through && g.range>3.32 && (p.id!==11 || across<.82)) cut(g,h,p,'roll');
    else if (!away && g.range>4.22 && p.id!==11) cut(g,h,p,'slip');
    else {
      // Pop into the slot behind the drive and get both feet outside
      // the arc. Fix that spot once so the shooter can square up.
      const outside=sign(p.x-h.x)||play.side;
      const slot=atan2(p.x,rim.y-p.y)+.253*outside;
      const arc=max(-1.492,min(1.492,slot));
      const spot={x:max(-6.793,min(6.793,7.416*sin(arc))),y:rim.y-7.416*cos(arc)};
      g.play={id:p.id,role:'pop',spot,start:g.time};
    }
    return;
  }
  return {role:'screen',...play.anchor,pace:0,face:a-side*1.682,brace:1,exit:side,planted:!!play.set};
}

// Put the cutter on the outside of a defender's hip. A roll or a
// backdoor cut finishes on the side opposite the incoming drive.
function dive(g,h,p,play) {
  const {side,wing,start,plant,role}=play;
  const age=g.time-start;
  if (role==='pop') {
    if (g.phase!=='pass' && (age>1.72 || g.range<3.48)) { clear(g); return; }
    return {role,...play.spot,pace:4.48,face:angle(p,h),signal:1,receive:true};
  }
  if (plant && age<.163) return {role:'jab',...plant,pace:2.44,face:angle(p,h)};
  const d=dist(p,rim);
  const same=sign(h.x)===side && h.x*side>1.34;
  const crowd=dist(h,p)<2.85 && g.range<4.38 && same;
  if (g.phase!=='pass' && (g.range<2.88 || crowd || age>2.87 || play.seal && g.time-play.seal>.714)) {
    clear(g);
    return;
  }
  if (d<1.46) play.seal ??= g.time;
  const dive=role==='roll' || role==='slip';
  const around=ease((d-1.66)/2.82);
  const target={x:side*(.91+(wing ? 0 : dive ? .365 : 1.44)*around),
    y:-2.29+(wing ? 1.12*around : 0)};
  if (role==='backdoor' && wing) {
    // First win the baseline, then turn the corner behind the defender.
    target.x+=side*3.18*ease((d-4.05)/2.69);
    target.y+=.239*around;
  }
  const face=angle(p,h);
  const signal=ease((age-.14)/.214)*ease((6.03-d)/2.05);
  return {...target,role:play.seal ? 'seal' : role,pace:p.id===7 ? 5.94 : 5.59,
    face,signal,cut:true};
}

// A diagonal input often points directly at a planted teammate. Keep
// the requested pace but bend that first stride around the near hip.
// Straight drives can reject the pick. Releasing the stick, crossing
// back or turning away gives the handler full control immediately.
export function turnCorner(g,h,vx,vy) {
  const play=g.play;
  const speed=hypot(vx,vy);
  if (!play?.set || g.phase!=='live') return;
  if (g.cross || !speed) { delete play.use; return; }
  const p=at(g,play.id);
  const x=p.x-h.x,y=p.y-h.y,d=hypot(x,y);
  const {side}=play;
  const across=side*(vx*cos(play.angle)-vy*sin(play.angle))/speed;
  if (across>.49) play.use=g.time;
  if (across<-.24) { delete play.use; return; }
  if (across<=.347 && (play.use===undefined || g.time-play.use>.395)) return;
  const ahead=(x*vx+y*vy)/(d*speed);
  if (d>=2.89 || ahead<=0) return;
  const s=min(1,1.432/d),c=Math.sqrt(1-s*s);
  const turn=side*(vx*y-vy*x)/(d*speed);
  const need=.937*ease((s-turn)/.345)*ease((2.89-d)/.941)*ease(ahead/.32);
  const run=speed*(.88+.12*abs(turn))/d;
  return {x:mix(vx,run*(x*c+side*y*s),need),y:mix(vy,run*(y*c-side*x*s),need)};
}

// If the defender beats the cut to the passing lane, show the back
// shoulder. Shorten the stride and step toward the open side of the
// pass before turning up the floor again.
function meetPass(p,h,mark,r,dt) {
  const b=angle(p,h),a=angle(p,mark);
  const reach=ease((1.986-dist(p,mark))/.676);
  const line=ease((cos(a-b)-.431)/.347);
  const block=ease((cos(a-angle(p,r))+.14)/.831);
  const last=p.route;
  const near=sin(b-a);
  const side=abs(near)>.167 ? sign(near) : last?.open || sign(sin(b-angle(p,r)))||1;
  const sweep=last?.open ?? side;
  r.open=abs(near)>.243 ? mix(sweep,side,1-exp(-dt*21)) : sweep;
  const pressure=reach*line;
  r.cover=mix(last?.cover ?? 0,pressure,1-exp(-dt*(pressure>(last?.cover ?? 0) ? 24 : 9)));
  const weight=r.cover*block;
  const toward=b+.693*r.open;
  const length=min(1.59,dist(p,h)*.176);
  r.x=mix(r.x,p.x+length*sin(toward),weight*.849);
  r.y=mix(r.y,p.y+length*cos(toward),weight*.849);
  r.pace*=1-.626*weight;
}

// Lead a moving cutter to the catch. Estimate the run remaining after
// a gather, including the last two braking steps at the rim. Use the same
// lane for the passer's shoulders, the ball and the players in traffic.
export function leadPass(g,h,p) {
  // A pass can arrive on the same input frame as the call to slip.
  // Read the new lane before choosing the height of the pass.
  const call=g.play;
  const r=call?.id===p.id && !pick(call) && call.start===g.time ?
    dive(g,h,p,call) : p.route;
  if (!r?.cut && !r?.receive) return;
  const windup=g.flight ? 0 : max(0,g.windup-(g.time-g.start));
  const travel=g.flight ? g.flight.duration-g.flight.elapsed : min(.86,max(.16,dist(h,p)/14));
  const t=windup+travel;
  const dx=r.x-p.x,dy=r.y-p.y,d=hypot(dx,dy);
  if (d<.001 || t<=0) return {x:p.x,y:p.y};
  const u=min(.2,d/r.pace);
  const run=max(0,d/r.pace-u);
  const left=t<run ? d-r.pace*t : r.pace*u*exp(-5*(t-run));
  // A cutter can still be rounding a shoulder at the release. Preserve
  // the tangent for the first stride, then aim down the new line.
  const trail=min(t*.89,.113);
  const stride=(d-left)/d;
  const k=trail/t;
  return {x:p.x+dx*stride*(1-k)+p.vx*trail,
    y:p.y+dy*stride*(1-k)+p.vy*trail};
}

// A two-hand overhead pass clears a cutter or an on-ball defender
// crossing a chest-height release. Read the lane during the gather.
export function highPass(g,h,p) {
  const aim=leadPass(g,h,p) ?? p;
  const d=dist(h,aim),current=dist(h,p);
  if (max(d,current)<2.77 || d<.01) return false;
  const dx=(aim.x-h.x)/d,dy=(aim.y-h.y)/d;
  for (const q of g.players) {
    if (q===h || q===p) continue;
    const x=q.x-h.x,y=q.y-h.y;
    const along=x*dx+y*dy;
    if (along<.69 || along>min(2.46,max(current,d)-.86)) continue;
    const side=x*dy-y*dx;
    // The marker can pass through the lane between the first
    // look and the catch. Cover the whole turn, not just its end.
    const now=x*(p.y-h.y)-y*(p.x-h.x);
    const step=.143*((q.vx-h.vx*.57)*dy-(q.vy-h.vy*.57)*dx);
    if (now*side<0 && d<current || abs(side)<.479 || abs(side+step)<.594) return true;
  }
  return false;
}

export function readOffense(g,h,assignment,dt) {
  const space=g.spacing?.owner===h.id ? g.spacing : reset(g,h);
  const guard=g.players.find(q=>assignment[q.id]===h.id);
  if (g.phase==='live') readDrive(g,h,space,dt);
  else if (g.phase!=='pass' || g.play?.id!==g.receiver || pick(g.play)) {
    if (g.play) clear(g);
    space.held=0;
    space.drive*=exp(-dt*3);
    if (g.board) space.used=null;
  }
  h.route=null;
  for (const id of [space.left,space.right]) {
    const p=at(g,id);
    let route;
    if (id===g.play?.id && pick(g.play)) route=approach(g,h,p,g.play,guard,dt);
    if (!route && id===g.play?.id) route=dive(g,h,p,g.play);
    const marker=g.players.find(q=>assignment[q.id]===id);
    // Hold a moving outlet's destination until the pass arrives.
    // Dropping the drive read on release makes him reverse mid-stride.
    const receiving=g.phase==='pass' && p.id===g.receiver;
    const old=p.route;
    if (receiving && !route && old && (old.role==='lift' || old.role==='drift') &&
        (old.receive || pace(p)>1.24 && dist(p,old)>.539 && dist(p,old)<2.64)) {
      route={...old,receive:true,face:angle(p,h)};
    }
    const next=route || outlet(g,h,p,space,marker);
    const across=sin(angle(p,marker)-p.motion.heading);
    next.hand=abs(across)>.386 ? -sign(across) : p.route?.hand ?? (id===space.left ? -1 : 1);
    if (receiving && next.cut) meetPass(p,h,marker,next,dt);
    p.route=next;
  }
}
