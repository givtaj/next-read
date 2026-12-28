// Foot contacts live in court coordinates. Replace these small records on a
// simulation step so a recorded replay can safely retain the previous poses.
const {abs, atan2, cos, sin, hypot, min, max, PI, exp} = Math;
const clamp = (x,lo=0,hi=1) => max(lo,min(hi,x));
const mix = (a,b,t) => a+(b-a)*t;
const delta = a=>atan2(sin(a),cos(a));
const ease = t => { t=clamp(t); return t*t*(3-2*t); };
export const scaleOf = {7:1,11:1.01,22:1.045,4:.994,15:1.045,32:1.09};
const sideOf = p => p.id===4 || p.id===22 ? 1 : -1;
const guard = p => p.team==='defense';
const shooting = p => p.action==='shoot' || p.action==='layup' || p.action==='dunk' || p.action==='contest';
const handling = p => p.action==='dribble' || p.action==='cross';
const pivotSpeed = m => m.handle ? ease((abs(m.turn)-3)/4.3) : 0;

// Plan a step in the direction the hips are going. Backpedalling uses shorter
// steps. Shuffles keep the feet on their own side of the centre line.
function placement(p,m,side,horizon=0) {
  const scale = scaleOf[p.id];
  const a = m.heading+clamp(m.turn*horizon,-.96,.96), s = sin(a), c = cos(a);
  if (m.split) {
    // Leave the floor between the shoes open. Forecast only the
    // distance remaining under the crossover's braking acceleration.
    const ahead=side!==p.hand;
    const brake=min(horizon,hypot(p.vx,p.vy)/25)*.5;
    const wide=side*(ahead ? .368 : .336)*scale;
    const along=(ahead ? .254 : -.34)*scale;
    return {x:p.x+wide*c+along*s+p.vx*brake, y:p.y-wide*s+along*c+p.vy*brake,
      yaw:a+side*(ahead ? .256 : .382)};
  }
  const vx = p.vx*c-p.vy*s, vy = p.vy*c+p.vx*s;
  const speed = hypot(vx,vy);
  const run = ease(speed/3.3);
  const lateral = ease((abs(vx)-.43*abs(vy))/2.2);
  const lead = side===sideOf(p);
  // Return both shoes toward the stance they will carry out of the landing.
  const loaded = shooting(p) && !(p.action==='dunk' && p.progress>.776) && (p.action!=='contest' || p.progress<.43 || m.air || p.jump>0);
  const low = handling(p);
  const defensive = guard(p);
  const guardWidth = p.id===4 ? .322 : .367;
  let width = mix(defensive ? guardWidth : low ? .307 : .25,
    mix(defensive ? .162 : .119,defensive ? .32 : .299,lateral),run);
  const stagger = defensive ? (p.id===4 ? .206 : .098) : low ? .196 : .095;
  let plant = (lead ? stagger : -stagger)*(1-run)-.067;
  let open = mix(defensive ? .34 : lead ? .128 : .296,.072,run);
  if (m.brace) {
    const weight=m.brace*(1-run);
    width=mix(width,.327,weight);
    plant=mix(plant,-.061+side*.029,weight);
    open=mix(open,.229,weight);
  }
  if (m.seal) {
    // The leg nearest the runner steps back. Keep the opposite
    // toe open toward the ball for the first step out of the seal.
    const near=side*m.feel;
    width=mix(width,.399+.024*m.lock,m.seal);
    plant=mix(plant,-.064-.103*near,m.seal);
    open=mix(open,.373+.081*near,m.seal);
  }
  if (loaded) {
    width = defensive ? .255 : .178;
    plant = side*(defensive ? -.043 : .066)-.034;
    open = defensive ? .16 : .043;
    if (!defensive && !m.air && p.form && p.progress<.35) {
      const {bx,by,angle,speed}=p.form;
      const face=m.heading+delta(angle-m.heading);
      // The outside knee drives off the longer penultimate step.
      // Set the opposite shoe ahead of the hips to turn speed into lift.
      const stride=p.form.attack*(side===p.form.first ? -.107 : .147);
      const dx=side*(width+.029*speed)*scale, dy=(plant+stride)*scale;
      let x=bx+dx*cos(face)+dy*sin(face),y=by-dx*sin(face)+dy*cos(face);
      if (p.action==='dunk' && side===p.form.first) {
        // The first step catches the hips part way into a longer gather.
        // Planting this foot at the final mark reaches past the ankle.
        const along=clamp(.346/hypot(bx-p.form.x,by-p.form.y));
        // A baseline approach may turn almost sideways. Keep this
        // foot out of the landing lane reserved for the opposite shoe.
        const lateral=side*((p.form.x-bx)*cos(face)-(p.form.y-by)*sin(face));
        const widen=side*max(0,-lateral*along-abs(dx));
        x+=along*(p.form.x-bx)+widen*cos(face);
        y+=along*(p.form.y-by)-widen*sin(face);
      }
      return {x,y,yaw:face+open*side};
    }
  }
  const time = loaded ? min(.052,horizon) : horizon;
  const along = loaded ? 0 : (.5*m.period-.019*run);
  const accel=loaded ? 0 : .285*time*time;
  const x = side*clamp(width+side*vx*along,.126,.511)*scale+vx*time+accel*(m.ax*c-m.ay*s);
  // Shorten the stride around a tight corner so the inside foot
  // can keep up with the turning hips.
  const stride=m.handle ? .305-.168*pivotSpeed(m) : .372;
  const y = plant*scale + vy*time + clamp(vy*along,-.24,stride)+accel*(m.ax*s+m.ay*c);
  const steer = clamp(atan2(vx,abs(vy)+.4),-.32,.32)*run;
  const cut = m.cut;
  if (cut?.side===side && !loaded && cut.age<cut.strike+.035) {
    // The braking leg lands outside the old line of travel. Predict the
    // remaining slide into the plant, shortening the step as speed drops.
    const across = cut.x*c-cut.y*s, forward = cut.x*s+cut.y*c;
    const wide = cut.jab ? .342+.093*cut.power : .215+.189*abs(across);
    // A plant out of a second dribble is often already travelling
    // toward the new hand. Catch that stride underneath the shoulder,
    // a little ahead of the hips, so there is time to push through it.
    const runOut=m.handle ? clamp(vx*side*.068,-.196,.062) : 0;
    const leadIn=m.handle ? clamp(vy*.063,-.149,.264) : 0;
    const out = side*(wide+runOut)*scale+vx*horizon*(m.handle ? .956 : .75);
    const front = clamp(.28*forward+leadIn-.046,-.37,.336)*scale+vy*horizon*(m.handle ? .956 : .75);
    return {x:p.x+out*c+front*s,y:p.y-out*s+front*c,yaw:a+side*(.14+.26*abs(across))};
  }
  return {x:p.x+x*c+y*s, y:p.y-x*s+y*c, yaw:a+open*side+steer};
}

// The ankle rocks forward over a planted toe. When changing direction,
// the recovering foot stays on its own side of the hips. Use the same
// anchor for contact checks and for the skeleton.
export function ankleAnchor(p,f,side,pitch=f.pitch,rise=0) {
  const scale=scaleOf[p.id];
  const roll=max(0,.179*(1-cos(pitch))+.097*sin(pitch))*(1-rise)*scale;
  let x=f.x+roll*sin(f.yaw),y=f.y+roll*cos(f.yaw);
  if (!f.contact) {
    const s=sin(p.motion.heading),c=cos(p.motion.heading);
    const width=side*((x-p.x)*c-(y-p.y)*s)/scale;
    const lateral=abs(p.vx*c-p.vy*s);
    const inner=.107+.039*ease((lateral-1.2)/2.6);
    const shift=side*(clamp(width,inner,.55)-width)*scale*ease((f.age+(f.carry ?? 0))/.049);
    x+=shift*c;
    y-=shift*s;
  }
  return {x,y};
}

function plant(goal) {
  return {...goal, lift:0, pitch:0, contact:true, age:0};
}

export function stance(p,game) {
  const m = {heading:p.angle, turn:0, vx:p.vx, vy:p.vy, ax:0, ay:0, driftX:p.vx, driftY:p.vy, period:.31,
    next:0, lead:sideOf(p), count:0, air:0, landed:1, load:false, phase:0, counter:0,
    glance:0, tilt:0, pressure:0, track:0, look:0, cut:null, loadLeg:0, push:0};
  m.left = plant(placement(p,m,-1));
  m.right = plant(placement(p,m,1));
  attention(p,m,game,1);
  return m;
}

// Keep eyes on the play even when the feet turn away to recover. Track the
// last direction across ±π, so a ball moving behind a player cannot snap
// his head from one shoulder to the other.
function attention(p,m,g,dt) {
  const dx = g.ball.x-p.x, dy = g.ball.y-p.y;
  const range = hypot(dx,dy);
  const handler = g.owner===p.id;
  const aiming=handler && (g.phase==='gather' || g.flight?.loading);
  const goal = handler && (g.phase==='live' || aiming);
  let line = goal ? atan2(-p.x,-1.66-p.y) : atan2(dx,dy);
  let gaze = aiming ? -.248 : goal ? -.1 : atan2(1.69*scaleOf[p.id]+p.jump-g.ball.z,max(1.9,range))*.7;
  if (p.defense && !g.board) {
    // Stay on the hips through a low dribble. Away from the ball,
    // check the cutter over the shoulder and then pick up the pass.
    const {role,check}=p.defense;
    if (g.phase==='live') {
      const h=g.players.find(q=>q.id===g.owner);
      line+=.78*delta(atan2(h.x-p.x,h.y-p.y)-line);
      gaze=mix(gaze,.108,.73);
      if (check && (role==='deny' || role==='split')) {
        const scan=ease((sin(g.time*3.86+p.id)-.55)/.43);
        line+=clamp(check,-1.58,1.58)*scan;
      }
    }
  }
  const angle = delta(line-m.heading);
  const target = abs(angle)>2.7 && abs(m.glance)>.5 ? Math.sign(m.glance)*.99 : clamp(angle,-.99,.99);
  m.glance += clamp((target-m.glance)*(1-exp(-dt*12)),-7*dt,7*dt);
  m.tilt = mix(m.tilt,clamp(gaze,-.51,.19),1-exp(-dt*11));
  m.pressure = mix(m.pressure,ease((3.93-range)/2.62),1-exp(-dt*9));
  m.track = mix(m.track,clamp(dx*cos(m.heading)-dy*sin(m.heading),-.9,.9),1-exp(-dt*7));
  m.look = mix(m.look,clamp((g.ball.z-.8)/.85,-.8,1),1-exp(-dt*10));
}

function advance(p,m,foot,side,dt) {
  if (foot.contact) {
    // Roll onto the planted toe before leaving the floor. Anchor x and y stay fixed.
    const s = sin(m.heading), c = cos(m.heading);
    const rear = ((p.x-foot.x)*s+(p.y-foot.y)*c)*Math.sign(p.vx*s+p.vy*c);
    const toe = ease((rear-.15)/.351)*ease((p.vx*s+p.vy*c)/2.8);
    return {...foot,age:foot.age+dt,pitch:toe*.61};
  }
  const age = foot.age+dt;
  const u = min(1,age/foot.duration);
  const planned = placement(p,m,side,max(0,foot.duration-age));
  const retarget = min(1,dt*34)*(1-ease((u-.57)/.35));
  const goal = {
    x:mix(foot.goal.x,planned.x,retarget),
    y:mix(foot.goal.y,planned.y,retarget),
    yaw:foot.goal.yaw+delta(planned.yaw-foot.goal.yaw)*retarget,
  };
  // As the receiver squares up, place the recovering foot outside the
  // midline even if the body turned after we committed to this step.
  const s = sin(m.heading), c = cos(m.heading);
  const width = side*((goal.x-p.x)*c-(goal.y-p.y)*s);
  // The receiving hip will move past the inside foot during a slide. Give
  // the shoe room to land under that hip instead of trailing a full stride.
  const remaining=max(0,foot.duration-age);
  const travel=min(0,(p.vx*c-p.vy*s)*side*remaining);
  // Land far enough outside the hip to take weight on a hard turn.
  // Otherwise the freshly planted foot has to lift again immediately.
  const forward=(goal.x-p.x)*s+(goal.y-p.y)*c;
  const closing=(p.vx*c-p.vy*s+m.turn*forward)*side;
  // Keep the landing target from the contest. Applying a full shuffle
  // correction on the last frame of the gather snaps the foot sideways.
  const shuffling=(m.slide!==undefined || m.handle || m.pivot) && !m.load && !foot.contestStep;
  const brace=shuffling ? clamp(.084*closing+.018,0,.248)*ease((u-.35)/.48) : 0;
  const spread = side*max(0,(.126+.036*ease(abs(m.turn)/7)+brace)*scaleOf[p.id]+travel-width);
  goal.x += spread*c;
  goal.y -= spread*s;
  if (shuffling) {
    // When the hips turn during a step the old goal can be too far
    // ahead to land on a bent knee. Reel it back before touchdown.
    const fromHip=max(0,width+spread*side-.107);
    const reach=Math.sqrt(max(.042,.514**2-fromHip**2))-.113;
    const run=max(0,p.vx*s+p.vy*c);
    const adjust=ease((u-.53)/.391)*max(0,forward-run*remaining-reach);
    goal.x-=adjust*s;
    goal.y-=adjust*c;
  }
  goal.yaw=m.heading+clamp(delta(goal.yaw-m.heading),-.87,.87);
  // On a tight reversal the former pivot can still point across
  // the new line of travel. Turn the landing shoe out before the
  // heel strikes so the two toe boxes have room to pass.
  const other=side<0 ? m.right : m.left;
  const angle=side*delta(other.yaw-goal.yaw);
  if (angle>.49 && angle<2.1) {
    const near=hypot(goal.x-other.x,goal.y-other.y)/scaleOf[p.id];
    const narrow=ease((.419-near)/.141)*ease((u-.41)/.48);
    goal.yaw+=side*min(.136,dt*6.28)*narrow*ease((angle-.49)/.279);
  }
  if ((m.load || m.post?.w>.08 || m.lock>.24) && other.contact && angle>.48) {
    // A turning gather or a stop behind a rebounder can bring the
    // toes together. Land outside the toe box of the planted shoe.
    const facing=other.yaw-side*angle*.5;
    const nx=side*cos(facing),ny=-side*sin(facing);
    const gap=(goal.x-other.x)*nx+(goal.y-other.y)*ny;
    const width=scaleOf[p.id]*(.167+.336*sin(angle*.5));
    const extra=clamp(width-gap,0,dt*3.71)*ease((u-.38)/.3);
    goal.x+=extra*nx;
    goal.y+=extra*ny;
  }
  if (u>=1) return plant(goal);
  const wave = sin(PI*u);
  const arc = wave*wave;
  const start = foot.start;
  // Bring the heel through sooner on a sprint. A long step otherwise
  // has to cover most of its ground in the middle of the swing.
  const roll=m.handle && !m.split ? foot.roll : 0;
  const t=ease(u)+roll*u*u*(1-u)*(1-u)*(1-2*u);
  return {...foot,age,goal,
    x:mix(start.x,goal.x,t),y:mix(start.y,goal.y,t),
    // Both headings are unwrapped. Re-selecting a shortest arc here can
    // reverse an ankle mid-step when the receiver turns through 180°.
    yaw:mix(start.yaw,goal.yaw,t),
    pitch:start.pitch*(1-t) + arc*(.19+foot.recovery*(1.21-1.6*u)*(m.handle ? .78 : 1)) - .13*wave*u,
    lift:start.lift*(1-t)+wave*foot.height};
}

function swing(p,m,foot,side,urgent) {
  const speed = hypot(p.vx,p.vy);
  const forward = p.vx*sin(m.heading)+p.vy*cos(m.heading);
  const run = ease(speed/4.6);
  const recovery = ease((forward-.45)/4);
  const planting = m.cut?.side===side && m.cut.age<m.cut.strike && m.cut.strike-m.cut.age<.162;
  const shuffle = ease((abs(p.vx*cos(m.heading)-p.vy*sin(m.heading))-.92)/2.54);
  const burst = ease((hypot(m.ax,m.ay)-3)/7)*(1-ease((speed-1)/2.19));
  const checking=(m.post?.w>.08 || m.lock>.24) && !planting;
  const contain = m.slide>.38 && !m.load;
  let duration = planting ? max(.064,m.cut.strike-m.cut.age) : urgent ? .126 :
    min(m.period*(.72+.305*run+.31*recovery),.191+.056*recovery-.032*shuffle-.024*burst);
  if (contain && !planting) duration=min(duration,.149-.026*shuffle-.027*m.brake);
  // Short, low steps as the runner checks his stride against a seal.
  if (checking || m.pivot) duration=min(duration,.106);
  if (m.handle && !planting) {
    // At full stride give the recovering knee time to fold. Short
    // lateral cuts need a much quicker return under the free hip.
    duration=max(duration,.135+.063*recovery);
    duration=min(duration,.162+.084*recovery);
    if (m.quickStep && m.cut && m.cut.side!==side) {
      // The free leg steps across sooner when another plant is due.
      const sideways=side*((p.vx+.066*m.ax)*cos(m.heading)-(p.vy+.066*m.ay)*sin(m.heading));
      const cut=ease((sideways-1.6)/2.46);
      duration=min(duration,.143+.079*recovery*(1-.83*cut));
    }
  }
  // When the support shoe is already behind the hip, land the
  // next step sooner. Otherwise two full strides can swing together.
  const support=side<0 ? m.right : m.left;
  let stride=1;
  if ((m.handle || m.slide!==undefined) && support.contact && !m.load && !planting && speed>1.3) {
    const x=support.x-p.x,y=support.y-p.y,c=cos(m.heading),s=sin(m.heading);
    const fore=(x*p.vx+y*p.vy)/speed;
    const across=-side*(p.vx*c-p.vy*s+m.turn*(x*s+y*c));
    const width=-side*(x*c-y*s);
    const time=min((fore+.46)/speed,(width-.113)/max(.01,across)-.029);
    const flight=.026+.052*ease((speed-2.23)/2.3);
    const shorter=min(duration,max(.126+(m.handle ? .078*recovery : 0),time+flight));
    stride=shorter/duration;
    duration=shorter;
  }
  const goal = placement(p,m,side,duration);
  const distance = hypot(goal.x-foot.x,goal.y-foot.y);
  const pivot=pivotSpeed(m);
  const height = mix(.028,planting ? .057 : .127-.057*pivot,recovery)*clamp(distance/.54,.45,1.2)*
    (checking ? .34 : contain ? .73 : stride);
  const {x,y,yaw,pitch,lift}=foot;
  // Redirecting a shoe that is already in the air must preserve
  // its clearance from the planted foot across the new trajectory.
  const carry=foot.contact ? 0 : foot.age+(foot.carry ?? 0);
  // A hard turn can become a straight sprint within one step. Start
  // swinging the heel forward before the torso finishes the pivot.
  const roll=max(1.52*recovery,4*pivot*run);
  return {x,y,yaw,pitch,lift,start:{x,y,yaw,pitch,lift},goal,age:0,carry,contact:false,roll,
    duration,recovery,height,contestStep:m.load};
}

// Mark one support foot per change of direction. A crossover announces the
// feint early. Other cuts use the part of the old velocity that must stop.
function plantForCut(p,m,g,dt) {
  const cross = p.id===g.owner && g.cross;
  const intent = p.brake;
  const fresh = cross && cross.start!==m.crossAt;
  // Stay low through a queued change of hands. Load the next side
  // during the return dribble, including a late tap on the way up.
  const next=cross && !cross.after && (cross.again ? 'double' : cross.next);
  // A long windup or a queued counter needs a quick recovery
  // step. A split has its own two-foot sequence.
  m.quickStep=!!(cross && cross.move!=='legs' && (cross.linked || next || cross.gather>.13));
  const target=next ? ease((p.progress-.53)/.391) : 0;
  const sideIn=next ? p.hand*(cross.same ? 1 : -1)*(next==='inout' ? -1 : 1) : 0;
  const gather=1-exp(-dt*(next ? 32 : 14));
  m.link=mix(m.link ?? 0,target,gather);
  m.nextLeg=mix(m.nextLeg ?? 0,target*sideIn,gather);
  const jab=p.fake && p.fake.start!==m.biteAt && !m.load && !p.jump;
  if (m.cut) {
    const age = m.cut.age+dt;
    m.cut = age<m.cut.strike+.274 ? {...m.cut,age} : null;
  }
  if (jab) {
    // The jab pulls the near foot out. Brake over that shoe while the
    // other leg gathers underneath, then push back across the lane.
    const f=p.fake;
    m.biteAt=f.start;
    m.cut={x:f.ax,y:f.ay,side:f.side,age:0,strike:f.stop-.043,
      power:.39+.61*f.power,jab:true};
  } else if (fresh || (!cross && !m.cut && intent && !m.load && !p.jump)) {
    if (fresh) m.crossAt = cross.start;
    const leg=fresh && cross.move==='inout' ? -p.hand : p.hand;
    const brace=fresh && cross.move==='snatch' ? .965 : 0;
    const x = fresh ? cos(cross.angle)*leg*(1-brace)+sin(cross.angle)*brace : intent.x;
    const y = fresh ? -sin(cross.angle)*leg*(1-brace)+cos(cross.angle)*brace : intent.y;
    const across = x*cos(m.heading)-y*sin(m.heading);
    const side = fresh ? leg : abs(across)>.27 ? Math.sign(across) :
      !m.left.contact ? -1 : !m.right.contact ? 1 : m.lead;
    // A trailing leg at full speed needs a longer penultimate step.
    // Time the brake to the actual reach, before the bounce bottoms out.
    const foot=side<0 ? m.left : m.right;
    const speed=hypot(p.vx,p.vy);
    const behind=((p.x-foot.x)*p.vx+(p.y-foot.y)*p.vy)/max(1,speed);
    const reach=.091+.054*ease((behind+.018)/.483)*ease(speed/4.86);
    const show = fresh ? cross.start-g.time+(cross.move==='legs' ? .19 : .091) : clamp(intent.stop-.095,.079,.208);
    const strike=m.handle ? max(reach,show) : show;
    m.cut = {x,y,side,age:0,strike,show,power:fresh ? (cross.move==='hesi' ? .63 : 1) : clamp((intent.speed-.95)/3.45,.32,1)};
  }
  const cut = m.cut;
  const t = cut ? cut.age-cut.strike : 1;
  // The head and ball sell the direction before the leg takes the
  // weight. The guard sees this cue even on a long step into a stop.
  const cue=cut ? cut.age-(cut.show ?? cut.strike) : 1;
  const show=ease((cue+.091)/.129)*(1-ease((cue-.048)/.147));
  let press=m.handle ? ease((t+.063)/.093)*(1-ease((t-.037)/.103)) : show;
  if (m.handle && cut && press) {
    // Drop into the knee as the shoe arrives. Unload the leg as
    // the ankle reaches the end of its push, even on an early lift.
    const foot=cut.side===1 ? m.right : m.left;
    if (!foot.contact) press*=.71*ease((foot.age-foot.duration+.052)/.052);
    else {
      const along=(p.vx*(p.x-foot.x)+p.vy*(p.y-foot.y))/max(1,hypot(p.vx,p.vy));
      press*=1-ease((along-.347)/.329);
    }
  }
  const power = cut && !m.load && !p.jump ? cut.power : 0;
  const side=power*(cut?.side ?? 0);
  m.show=mix(m.show ?? 0,show*side,1-exp(-dt*37));
  m.loadLeg=mix(m.loadLeg,press*side,1-exp(-dt*37));
  m.push=ease(cue/.077)*(1-ease((cue-.091)/.173))*power;
}

// A short retreat with the pushing foot, then a step toward the
// basket with the receiving foot. Leave the plants in world space
// through the low part of the dribble and drive off the back foot.
function splitSteps(p,m,age,dt) {
  m.split=true;
  for (const side of [-1,1]) {
    const key=side<0 ? 'left' : 'right';
    const front=p.hand!==side;
    let foot=m[key];
    // A hard stop can arrive with both feet in flight. Finish the
    // step nearest the floor before directing it into the split.
    const start=front ? -.049 : -.186;
    const other=side<0 ? m.right : m.left;
    if (age>=start && age-dt<start && !foot.contact && !other.contact &&
        foot.duration-foot.age<.061) {
      foot={...foot,reset:true};
    } else if (age>=start && age-dt<start || foot.contact && foot.reset) {
      foot=swing(p,m,foot,side,true);
      foot.duration=front ? .149 : .136;
      foot.height=front ? .073 : .043;
      m.count++;
    }
    m[key]=advance(p,m,foot,side,dt);
    if (foot.reset && m[key].contact) m[key].reset=true;
  }
  m.lead=p.hand;
  m.next=0;
}

// One-two into a pull-up. A normal running step could still be swinging
// at takeoff. Shorten both recoveries to the actual time left on the floor,
// then keep the contact points fixed as the heels rise.
function gatherSteps(p,m,g,dt) {
  const {first,lift,speed}=p.form;
  const elapsed=g.time-g.start;
  m.cut=null;
  for (const side of [-1,1]) {
    const key=side<0 ? 'left' : 'right';
    const foot=m[key];
    const leading=side===first;
    const dunk=p.action==='dunk';
    const land=leading ? (dunk ? .491*lift : .077+.032*speed) : lift-.039;
    const delay=leading ? 0 : dunk ? .298*lift*(1-.63*speed) : .055*(1-speed);
    if (foot.driving) continue;
    if (foot.shot!==g.start && elapsed>=delay) {
      const goal=placement(p,m,side);
      const gap=hypot(goal.x-foot.x,goal.y-foot.y);
      if (foot.contact && gap<.069 && abs(delta(goal.yaw-foot.yaw))<.39) {
        m[key]={...foot,shot:g.start};
        continue;
      }
      const step=swing(p,m,foot,side,true);
      // A receiver braking at speed can be a full stride away
      // from the gather. Share the extra travel over the dip.
      const duration=max(.046,land-elapsed,min(.1*gap,lift-.027-elapsed));
      m[key]={...step,shot:g.start,duration,
        recovery:.18*speed,height:.025+.03*speed};
      m.count++;
      continue;
    }
    if (foot.shot!==g.start) continue;
    const next=advance(p,m,foot,side,dt);
    if (next.contact) {
      const roll=ease((elapsed-lift+.051)/.051);
      next.pitch=roll*.263;
      if ((p.action==='layup' || p.action==='dunk' && p.form.long) && side===p.finishHand && elapsed>lift-.083) {
        next.contact=false;
        next.driving=true;
      }
    }
    m[key]={...next,shot:g.start};
  }
}

function urgency(p,m,foot,side) {
  if (!foot.contact) return -1;
  const a=m.heading, s=sin(a), c=cos(a);
  const dx = foot.x-p.x, dy=foot.y-p.y;
  const w = (dx*c-dy*s)*side;
  const fore = dx*s+dy*c;
  // Begin the drop step while the old foot still has room to lift.
  // A fast hip turn can carry a planted foot over the centre line
  // before the next shuffle, even when the ankle is close to the hip.
  if (m.slide!==undefined || m.handle || m.pivot) {
    const across=(p.vx*c-p.vy*s+m.turn*fore)*side;
    const retreat=(p.vx*s+p.vy*c-m.turn*w*side);
    if (m.handle) {
      // Carry the foot past mid-stance before it leaves the court.
      // A runner can roll through a longer step than a sliding guard.
      const distance=hypot(w-.107*scaleOf[p.id],fore+.097);
      if (w<.092 || distance>.583*scaleOf[p.id]) return 5+distance;
      // Send the recovering leg before the braking foot rolls off.
      if (m.quickStep && m.cut && m.cut.side!==side &&
          m.cut.age>=m.cut.strike-.024 && across>1.92 &&
          foot.age>.024 && w<.137+across*.101) return 3+distance;
      if (foot.age<.049) return 0;
      const ahead=w-.029*across;
      const extended=hypot(ahead-.107*scaleOf[p.id],fore+.091-.026*retreat);
      if (ahead<.13 || extended>.535*scaleOf[p.id]) return 3+distance;
      if (foot.age<.078) return 0;
    } else {
      const imminent=w-.045*across;
      const reach=hypot(imminent-.107*scaleOf[p.id],fore-.039*retreat+.106);
      if (!m.load && foot.age<.054 && w>.109 && reach<.602 && imminent>.042) return 0;
      if (imminent<.096 || reach>.546) return 4+max(.172-imminent,reach-.5);
      if (!m.load && foot.age<.066) return 0;
      // Transfer weight as soon as the lead shoe lands on an
      // accelerating run. The old plant rolls through onto its toe.
      if (!m.load && foot.age>.101 && (side<0 ? m.right : m.left).contact &&
          fore<-.25 && retreat>2.65) return 2.8;
    }
  }
  if (m.lock>.43 && w>.222 && w<.504 && abs(fore)<.285 && abs(m.turn)<2.33 &&
      hypot(p.vx,p.vy)<1.07) return 0;
  const offset = w-.107*scaleOf[p.id];
  const stretch = hypot(offset,fore+.062)/scaleOf[p.id];
  const goal = placement(p,m,side);
  const distance = hypot(foot.x-goal.x,foot.y-goal.y);
  // A narrow stride behind the running hip is still a valid support.
  // Lifting too early here leaves both feet hanging through the next step.
  const inside = .126-.054*ease((p.vx*s+p.vy*c-1.6)/1.83);
  if (stretch>.462 || w<inside || abs(goal.yaw-foot.yaw)>1.02) return 2+stretch;
  // A low helper goes straight up through the shoulders. Once the
  // feet are under the hips, let the head follow the ball without
  // shuffling both feet each time the line to the ball changes.
  if (p.action==='contest' && p.challenge?.vertical && p.progress<.655 &&
      w>.144*scaleOf[p.id] && stretch<.381) return 0;
  if (p.route?.role==='screen' && distance>.066) return 2+distance;
  if (m.load) return distance>.067 || abs(delta(goal.yaw-foot.yaw))>.32 ? 3+distance : 0;
  const speed = hypot(p.vx,p.vy);
  const radius = speed>.99 ? .17 : .148;
  const need = max(distance/radius,abs(delta(goal.yaw-foot.yaw))/.64);
  return need>1 ? need*.145 : 0;
}


// Scan the next fraction of a stride. A runner slips his free arm past
// the defender's ribs. The defender folds the near elbow before contact.
function shoulders(p,m,g,dt) {
  let left=0,right=0,inside=0,post,shield=0,chase=0;
  const c=cos(m.heading),s=sin(m.heading);
  for (const q of g.players) {
    if (p===q) continue;
    const x=q.x-p.x,y=q.y-p.y;
    if (abs(x)>2.43 || abs(y)>2.43) continue;
    const vx=q.vx-p.vx,vy=q.vy-p.vy;
    const closest=clamp(-(x*vx+y*vy)/(vx*vx+vy*vy+.001),0,.093);
    const dx=x+vx*closest,dy=y+vy*closest,d=hypot(dx,dy)||.01;
    // Leave space for the dribbler's off hand on a switch and for a
    // second defender turning to cover the same side of the drive.
    const reach=guard(p) && (g.cross || g.phase==='pass' || g.phase==='return');
    const space=g.board && !p.jump ? 2.118 : reach ? 1.98 : 1.723;
    const tight=ease((space-d)/.572);
    if (!tight) continue;
    const across=(dx*c-dy*s)/d,front=(dx*s+dy*c)/d;
    left=max(left,tight*ease((.805*front-.77*across+.084)/.632));
    right=max(right,tight*ease((.805*front+.77*across+.084)/.632));
    // When the lane closes, absorb the stop with the near palm instead
    // of continuing the running swing through the rebounder's back.
    if (q.seal && !p.boxing && !p.jump && p.action==='idle') {
      const dist=hypot(x,y) || .01;
      const back=(x*sin(q.motion.heading)+y*cos(q.motion.heading))/dist;
      const face=(x*s+y*c)/dist;
      const amount=ease((1.83-dist)/.64)*ease((back-.75)/.22)*
        ease((face-.21)/.39)*ease(q.seal/.49);
      if (amount>(post?.amount ?? 0)) {
        // A low offensive rebounder sits farther back over the
        // heels. Keep the inside thumb clear when he absorbs contact.
        const depth=mix(.105,.046,q.motion.defending ?? 0);
        const pad=.346+.085*ease((face-.805)/.16)+depth*(q.motion.lock ?? 0);
        const gap=(dist-pad*scaleOf[q.id])/scaleOf[p.id];
        post={amount, x:gap*(x*c-y*s)/dist, y:gap*face, z:1.074*scaleOf[q.id]/scaleOf[p.id]};
      }
    }
    // Drop the inside shoulder on the stride past a defender. Come
    // back upright as soon as the guard falls behind the near hip.
    if (p.id===g.owner && g.phase==='live' && (guard(q) || q.route?.planted)) {
      const run=ease((p.vx*s+p.vy*c-2.86)/2.86);
      const drive=tight*run*ease((front+.432)/.689)*clamp(across*2.35,-1,1);
      if (abs(drive)>abs(inside)) inside=drive;
      if (guard(q)) {
        // Once the dribbler has a shoulder past the defender, hold
        // the inside arm in the lane until the hip gets by as well.
        // Another defender in front should not reverse that arm.
        const level=ease((.93-abs(front-.075))/.597);
        const angle=clamp(across*1.67,-1,1);
        const ride=angle*level*ease((1.84-d)/.649)*run;
        if (abs(ride)>abs(shield)) shield=ride;
      }
    }
    if (guard(p) && q.id===g.owner && g.phase==='live' && !p.jump) {
      // The guard's near hand stays compact on a parallel recovery run.
      const speed=ease((p.vx*s+p.vy*c-1.29)/2.69);
      const closing=ease((q.vx*s+q.vy*c-1.75)/2.41);
      chase=clamp(across*1.58,-1,1)*tight*speed*closing*ease((front+.7)/.63);
    }
  }
  const flex=(v=0,next)=>mix(v,next,1-exp(-dt*(next>v ? 34 : 13)));
  m.inside=mix(m.inside ?? 0,inside,1-exp(-dt*16));
  m.shield=mix(m.shield ?? 0,shield,1-exp(-dt*(shield ? 19 : 12)));
  m.chase=mix(m.chase ?? 0,chase,1-exp(-dt*16));
  const last=m.post;
  if (post || last) {
    const target=post ?? last;
    const w=flex(last?.w,post?.amount ?? 0);
    const side=last && last.w>.12 ? last.side : Math.sign(target.x) || 1;
    m.post=w<.002 ? undefined : {...target,w,side};
  }
  m.leftArm=flex(m.leftArm,left);
  m.rightArm=flex(m.rightArm,right);
}

// Keep the stance active between the decision, the first step and
// contact. These weights continue through changes of possession so
// hands and shoulders can finish their recovery on the next play.
function defensiveStance(p,m,g,dt) {
  const role=g.board ? '' : p.defense?.role;
  const front=role==='navigate' || role==='contain' || role==='bite' || role==='closeout';
  const low=role==='help' || role==='show';
  const open=role==='deny' || role==='split';
  const active=p.action==='idle' && !p.jump;
  const f=p.fake;
  const since=f ? g.time-f.start : 1;
  const reaction=f ? f.power*f.side*ease(since/.124)*ease((f.stop+.128-since)/.161) : 0;
  const speed=hypot(p.vx,p.vy);
  const slide=active && (front || low || role==='recover') ? 1-ease((speed-2.67)/1.44) : 0;
  const high=role==='closeout' ? .46+.54*ease((m.pressure+.23)/.77) :
    low ? .27+.7*m.pressure : 0;
  const close=role==='closeout' && (active || p.action==='contest');
  const follow=(v=0,next,hz)=>mix(v,next,1-exp(-dt*hz));
  m.bite=follow(m.bite,active ? reaction : 0,28);
  m.slide=follow(m.slide,slide,19);
  // The feet can open up as soon as the receiver drives. Let the
  // raised arm follow a beat later as the defender turns to slide.
  m.brake=follow(m.brake,active || close ? high : 0,15);
  m.high=max(m.brake,follow(m.high,m.brake,11.3));
  m.highHand=follow(m.highHand,close ? p.defense.hand : 0,close ? 22 : 6.4);
  m.open=follow(m.open,open && active ? clamp(p.defense.check,-1,1) : 0,11);
  m.trail=follow(m.trail,role==='navigate' || role==='pursuit' || role==='recover' ? 1 : 0,13);
}

// A pick has a run-in, a two-foot stop, then a pivot into the lane.
// Transfer the weight before closing the arms so the contact reads
// even in a wide view. The open hand stays away from the defender.
function teammateStance(p,m,g,dt) {
  const r=p.route;
  const live=r && (g.phase==='live' || g.phase==='pass' && p.id===g.receiver);
  const approach=live && (r.role==='approach' || r.role==='screen');
  const brace=approach ? r.brace : 0;
  const signal=live && !approach && !p.jump ? r.signal || 0 : 0;
  const diving=live && r.cut ? 1 : 0;
  const easeTo=(v=0,next,hz)=>mix(v,next,1-exp(-dt*hz));
  m.brace=easeTo(m.brace,brace,brace ? 16 : 12);
  m.offer=easeTo(m.offer,signal,signal ? 13 : 17);
  m.reachSide=easeTo(m.reachSide,r?.hand ?? 0,12);
  m.dive=easeTo(m.dive,diving,11);
  // A shooter lets a teammate or defender secure the practice
  // rebound. Draw the near hand in before the rebounder reaches.
  const box=g.board && g.board.id!==p.id && !p.jump ? 1 : 0;
  m.box=easeTo(m.box,box,13);
  // Release the inside foot first when the screener opens to roll.
  if (r?.planted) {
    m.lead=r.exit;
    m.next=0;
    m.cut=null;
  }
}

// Turn into the runner, plant and absorb the closing step. Opening
// the arms is tied to actual proximity. A player still sprinting for a
// long carom should be driving the arms until the last couple of steps.
function boxStance(p,m,g,dt) {
  const rival=p.boxing && g.players.find(q=>q.id===p.boxMark);
  const speed=hypot(p.vx,p.vy);
  const near=rival ? ease((2.61-hypot(p.x-rival.x,p.y-rival.y))/1.08) : 0;
  const set=rival ? max(p.seal,.68*near)*(1-ease((speed-1.42)/3.12)) : 0;
  const old=m.lock ?? 0;
  const weight=rival ? p.seal*near : 0;
  const smooth=(v,t,rate)=>mix(v ?? 0,t,1-exp(-dt*rate));
  m.seal=smooth(m.seal,set,set ? 18 : 15);
  m.feel=smooth(m.feel,rival ? p.boxSide : 0,rival ? 16 : 9);
  m.lock=smooth(old,weight,weight>old ? 26 : 14);
  // A brief compression on contact, then a firm base. On release the
  // player transfers his weight forward before bringing both hands up.
  m.impact=clamp((m.impact ?? 0)*exp(-dt*12)+max(0,m.lock-old));
  const release=p.sealAt!==undefined && g.time-p.sealAt<.207;
  m.break=smooth(m.break,!rival && release ? 1 : 0,18);
  // A planted foot must be free to turn before the other hip
  // passes it, including as the rebounder leaves the box out.
  m.pivot=!!rival || m.seal>.05 || release;
}

// A fresh contact is the pivot. On a stop or reversal take a short recovery
// step with the other foot instead of dragging the entire stance to a new yaw.
export function footwork(p,dt,g) {
  const prev = p.motion;
  const speed = hypot(p.vx,p.vy);
  const m = {...prev, next:prev.next-dt, vx:p.vx, vy:p.vy, load:shooting(p)&&p.progress<.45};
  // The arms carry momentum through a stop, including sideline contact.
  m.driftX = mix(prev.driftX,p.vx,1-exp(-dt*17));
  m.driftY = mix(prev.driftY,p.vy,1-exp(-dt*17));
  const blend = 1-exp(-dt*12);
  m.ax = mix(prev.ax,clamp((p.vx-prev.vx)/dt,-26,26),blend);
  m.ay = mix(prev.ay,clamp((p.vy-prev.vy)/dt,-26,26),blend);
  m.split=false;
  m.handle=handling(p);
  m.hipOpen=mix(prev.hipOpen ?? 0,p.move==='legs' && p.progress<.6 ? 1 : 0,1-exp(-dt*17));
  // The rebound changes possession immediately. The shoulders and
  // knees still need a fraction of a second to come out of the stance.
  const defending=Number(guard(p));
  const stance=prev.defending ?? defending;
  m.defending=stance+clamp(defending-stance,-dt*7,dt*7);
  const receive = (g.phase==='return' && p.id===g.owner) || (g.phase==='pass' && p.id===g.receiver)
    || p.action==='rebound';
  const recovering=p.action==='contest' && p.progress>.47 && !p.jump;
  const chase = !receive && (p.action==='idle' || recovering || (p.progress>=1 && !handling(p))) && speed>1;
  boxStance(p,m,g,dt);
  let facing = p.angle;
  if (chase && !p.boxing) {
    const run = ease((speed-(guard(p) ? 3.03 : 1.5))/1.85);
    const offset=delta(atan2(p.vx,p.vy)-p.angle);
    const handler=g.players.find(q=>q.id===g.owner);
    if (guard(p) && g.phase==='live' && hypot(handler.x-p.x,handler.y-p.y)<3.2) {
      // Open the hips to drop-step without turning the back to the ball
      // on a hard retreat. A beaten defender turns into a pursuit run.
      const chase=ease((cos(offset)+.613)/.95);
      facing+=run*mix(.754*sin(offset),offset,chase);
    } else if (p.route?.role==='pop') {
      // Short retreating steps keep the shooter open to the ball.
      facing+=.713*run*sin(offset);
    } else {
      // Open the chest toward a possible pass while running the route.
      const check=p.route && !g.board ? .349*(m.dive ?? 0)+.216*(m.offer ?? 0) : 0;
      facing+=run*(offset-check*sin(offset));
    }
  }
  const maxTurn = (handling(p) ? 10 : m.load || receive || p.action==='pass' || p.action==='catch' ? 12 : 7.8)*dt;
  let turn=clamp(delta(facing-prev.heading),-maxTurn,maxTurn);
  if ((p.defense || p.route && !p.route.planted) && !g.board && p.action==='idle') {
    // Drop the hips before reversing a turn. A runner transitioning
    // to a slide should not twist back to square in a single step.
    const rate=prev.yawSpeed ?? prev.turn;
    const goal=clamp(delta(facing-prev.heading)*22,-7.8,7.8);
    turn=dt*(rate+clamp(goal-rate,-94*dt,94*dt));
    m.yawSpeed=turn/dt;
  } else m.yawSpeed=undefined;
  m.heading = prev.heading+turn;
  m.turn = mix(prev.turn,(m.heading-prev.heading)/dt,1-exp(-dt*29));
  shoulders(p,m,g,dt);
  plantForCut(p,m,g,dt);
  if (guard(p) || g.match && m.slide!==undefined) defensiveStance(p,m,g,dt);
  else if (g.practice) teammateStance(p,m,g,dt);
  // When someone else collects the loose ball, lower the reaching hands
  // from their last position instead of tracking the new player's hands.
  if (p.action==='rebound') {
    const dx=g.ball.x-p.x, dy=g.ball.y-p.y, c=cos(m.heading), s=sin(m.heading);
    // When the shooter goes for his own miss, the second pair of hands
    // needs time to come down. Avoid snapping the arms back into a stance.
    const last=prev.rebound;
    m.rebound = last && last.grip-p.progress>dt/.225 && guard(p) ?
      {...last,grip:last.grip-dt/.225,lowering:true} :
      {grip:p.progress,local:[dx*c-dy*s,dx*s+dy*c,g.ball.z-p.jump].map(v=>v/scaleOf[p.id])};
  } else if (prev.rebound) {
    const grip=prev.rebound.grip-dt/.217;
    m.rebound = grip>0 && p.action==='idle' ? {...prev.rebound,grip} : null;
  }
  attention(p,m,g,dt);
  const lateral = abs(p.vx*cos(m.heading)-p.vy*sin(m.heading));
  // Follow the opposite knee, including when a slide cuts a stride short.
  // The heel is behind the knee during recovery, so lead it by the lift.
  const stride=(m.right.x-m.left.x)*sin(m.heading)+(m.right.y-m.left.y)*cos(m.heading)
    + 2.3*(m.right.lift-m.left.lift);
  const swingTarget=clamp(stride*1.76,-1,1);
  m.counter=mix(m.counter,swingTarget,1-exp(-dt*38));
  m.period = clamp(.332-.021*speed-.022*lateral,.148,.332);
  if (m.slide) m.period*=1-m.slide*(.139+.138*m.brake);
  const landing = prev.air>0;
  if (p.jump>0) {
    // Let feet come back under the landing hips during descent. These targets
    // are used on both sides of touchdown so there is no one-frame foot reset.
    m.air = prev.air+dt;
    if (p.action==='contest' || p.action==='dunk' || p.spring) {
      // Keep the last shuffle visible through a short jump. Both shoes
      // come back under the landing hips continuously, even when the
      // player barely left the ground and never reached full extension.
      if (!landing) m.departure={left:prev.left,right:prev.right};
      const flight=ease(m.air/(p.spring?.duration || p.airtime || .556));
      for (const side of [-1,1]) {
        const key=side<0 ? 'left' : 'right';
        const from=m.departure[key],to=placement(p,m,side);
        m[key]={...from,x:mix(from.x,to.x,flight),y:mix(from.y,to.y,flight),
          yaw:from.yaw+delta(to.yaw-from.yaw)*flight,
          lift:from.lift*(1-flight),pitch:from.pitch*(1-flight)};
      }
    } else if (landing && p.jump<prev.altitude) {
      m.left = plant(placement(p,m,-1));
      m.right = plant(placement(p,m,1));
    }
    m.altitude=p.jump;
    m.next = .066;
    return m;
  }
  if (landing) {
    m.left = plant(placement(p,m,-1));
    m.right = plant(placement(p,m,1));
    m.air = 0;
    m.departure=null;
    m.landed = 0;
    return m;
  }
  m.landed = min(1,prev.landed+dt);
  if (m.load && p.id===g.owner && p.form) {
    gatherSteps(p,m,g,dt);
    return m;
  }
  if (p.move==='legs' && g.time>=g.cross.start-.186 && p.progress<.628) {
    splitSteps(p,m,g.time-g.cross.start,dt);
    return m;
  }
  m.left = advance(p,m,prev.left,-1,dt);
  m.right = advance(p,m,prev.right,1,dt);
  if (p.route?.planted) return m;
  const cut = m.cut;
  if (cut && !m.load && !cut.set && cut.strike-cut.age<=.149) {
    const side=cut.side, key=side<0 ? 'left' : 'right';
    const foot=m[key];
    const other=side<0 ? m.right : m.left;
    const goal=placement(p,m,side,max(0,cut.strike-cut.age));
    // Never restart both swing clocks in the air. Let the forward
    // shoe land on its current beat and load that earlier contact.
    const remaining=foot.contact ? 0 : foot.duration-foot.age;
    const coming=m.handle && !foot.contact && !other.contact && remaining<cut.strike-cut.age;
    const arriving=coming || !foot.contact && abs(remaining-cut.strike+cut.age)<.039;
    // Take the last step into the plant before asking the same
    // foot to push again. Keep a good pivot if it is already there.
    const reach=hypot(foot.x-goal.x,foot.y-goal.y);
    const short=m.handle && foot.contact && !other.contact && other.duration-other.age>.048 && reach<.718;
    if (!short || cut.strike-cut.age<.087) {
      if (!arriving && (!foot.contact || reach>(m.handle ? .186 : .107))) {
        m[key]=swing(p,m,foot,side,true);
        m.count++;
      }
      m.lead=-side;
      const strike=coming ? cut.age+remaining : cut.strike;
      m.next=max(0,strike-cut.age);
      m.cut={...cut,strike,set:true};
    }
  }
  const left = urgency(p,m,m.left,-1), right = urgency(p,m,m.right,1);
  const urgent = max(left,right)>2;
  const pushing = speed>.65 && hypot(prev.vx,prev.vy)<=.65;
  if (pushing) {
    const across = p.vx*cos(m.heading)-p.vy*sin(m.heading);
    const ahead = p.vx*sin(m.heading)+p.vy*cos(m.heading);
    m.lead = abs(across)>abs(ahead)*.59 ? Math.sign(across) : sideOf(p)*Math.sign(ahead);
    m.next = 0;
  }
  if ((m.next<=0 && (max(left,right)>0 || pushing)) || urgent) {
    const foot = m.lead<0 ? m.left : m.right;
    let side = m.lead;
    if (urgent || speed<.68) side = left>right ? -1 : 1;
    else if (!foot.contact) return m;
    if (!urgent && cut?.side===side && cut.age<cut.strike+.119) return m;
    const key = side<0 ? 'left' : 'right';
    const other = side<0 ? m.right : m.left;
    if (m.handle && m[key].age<.046 && !urgent && !pushing) return m;
    // A hard turn into a catch-and-shoot can require a short hop to
    // square both feet. Keeping one pinned here crosses the legs.
    const checking=m.post?.w>.08;
    const grounded=checking || m.seal>.39 || p.route?.role==='screen' || m.slide>.37 && !m.load || p.action==='contest' && p.challenge?.vertical;
    const support=cut && cut.side===side && (cut.jab && cut.age<cut.strike+.079 ||
      m.handle && cut.age<cut.strike+.109 && cut.age>cut.strike-.124);
    const escape=checking && hypot(m[key].x-p.x,m[key].y-p.y)>.56;
    const atLimit=escape || max(left,right)>4 && (m.slide!==undefined || m.handle || m.pivot);
    // Keep the outside foot down through a box-out turn until
    // the inside one can land wide enough to bear the weight.
    const across=(other.x-p.x)*cos(m.heading)-(other.y-p.y)*sin(m.heading);
    const planted=other.contact && (!checking || -side*across>.179);
    const flight=other.contact ? 0 : other.duration-other.age;
    const airborne=m.handle ? speed>2.6 && flight<.024+.041*ease((speed-2.6)/2.8) :
      !grounded && (speed>2.42 || urgent);
    const supported = atLimit || !support && (planted || airborne);
    if (m[key].contact && supported) {
      m[key] = swing(p,m,m[key],side,m.load || (urgent && speed<2.1));
      m.lead = -side;
      m.next = m.load ? .049 : m.period;
      m.count++;
    }
  }
  // Keep the rise and fall of the hips in time with shortened steps.
  const targetPhase = atan2(sin(m.phase),cos(m.phase));
  const cycle = (m.lead<0 ? 0 : PI) + PI*(1-clamp(m.next/m.period));
  m.phase += (PI*dt/m.period+delta(cycle-targetPhase)*dt*7)*ease(speed/1.3);
  return m;
}
