// Poses are built in athlete space (+Y forward, Z up). The bind matrices take
// the neutral Blender vertices into the individual bone frames.
import { createGame } from './game.mjs';
import { ankleAnchor } from './motion.mjs';
import { rim } from './dunk.mjs';

const X = [1, 0, 0], Y = [0, 1, 0];
const { sin, cos, sqrt, atan2, asin, hypot, max, min, abs } = Math;
const clamp = (n, low = 0, high = 1) => max(low, min(n, high));
// Individual resting poses keep weight over one leg and vary the way the
// ball is carried. The same contact geometry is used on court and here.
const portraits = {
  7: {ball:[.405,.305,1.245], under:true, yaw:-.182, chin:.06, look:.192,
    shift:-.051, stance:.218, left:[-.337,.13,.98], wrist:[.25,.42,-1]},
  11:{ball:[.398,.318,1.407], under:true, yaw:.045, chin:.088, look:-.176,
    shift:.049, stance:.186, left:[-.183,.052,1.108], wrist:[.24,.39,-.96]},
  22:{ball:[.389,.116,1.128], under:false, yaw:-.214, chin:-.026, look:.245,
    shift:.058, stance:.253, left:[-.232,.104,.978], wrist:[.22,.19,-1]},
  4: {ball:[.416,.266,1.307], under:true, yaw:.114, chin:.037, look:.089,
    shift:.042, stance:.214, left:[-.167,.103,1.102], wrist:[.49,.22,-.92]},
  15:{ball:[.39,.14,1.255], under:false, yaw:-.132, chin:.035, look:-.205,
    shift:.072, stance:.226, left:[-.271,.11,.986], wrist:[.29,.21,-.86]},
  32:{ball:[.396,.329,1.19], under:true, yaw:-.227, chin:.109, look:.136,
    shift:-.028, stance:.281, left:[-.254,.051,1.18], wrist:[.4,.51,-1]},
};

export function portraitBall(player,scale,time=0) {
  const {ball,under} = portraits[player.id];
  const phase = time*(1.71+player.id*.014)+player.id;
  const x = ball[0]+sin(phase*.61)*.006;
  const y = ball[1]+cos(phase)*.011;
  const z = ball[2]+sin(phase)*.008+(under ? .009*sin(phase*.47) : 0);
  const c = cos(player.angle), s = sin(player.angle);
  return {
    x: player.x + scale*(c*x+s*y),
    y: player.y + scale*(c*y-s*x),
    z: scale*z,
    spin: player.id*.57 + .095*cos(phase*.56),
  };
}

const mix = (a, b, t) => a + (b - a) * t;
const ease = (lo, hi, t) => {
  const x = clamp((t - lo) / (hi - lo));
  return x*x*(3 - 2*x);
};
const add = (a, b, t = 1) => [a[0]+t*b[0], a[1]+t*b[1], a[2]+t*b[2]];
const delta = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
const blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
function unit(v) {
  const length = hypot(...v);
  return length > 1e-6 ? [v[0]/length, v[1]/length, v[2]/length] : X;
}

// Local axes after a clockwise turn and a forward lean.
function basis(turn, lean, roll = 0) {
  const c = cos(turn), s = sin(turn), u = cos(lean), v = sin(lean);
  const right = [c,-s,0], up = [s*v,c*v,u];
  if (!roll) return [right,[s*u,c*u,-v],up];
  const a = cos(roll), b = sin(roll);
  return [[a*c-b*up[0], -a*s-b*up[1], -b*u], [s*u,c*u,-v],
    [a*up[0]+b*c, a*up[1]-b*s, a*u]];
}

function segment(a,b,across) {
  const axis = delta(b, a);
  const front = unit(cross(axis,across));
  return [unit(cross(front, axis)), front, axis];
}

// Two-link IK. Project a bend hint into the plane perpendicular to the reach
// direction so knees always lead and elbows stay behind the hands.
function bend(root, tip, length, lower, hint) {
  const line = delta(tip, root);
  const d = max(.001, hypot(...line));
  const axis = unit(line);
  const along = (d*d + length*length - lower*lower) / (2*d);
  const height = sqrt(max(.00009, length*length - along*along));
  const outward = unit(add(hint, axis, -dot(hint, axis)));
  return add(add(root, axis, along), outward, height);
}

// Compose world placement × posed local frame × inverse bind. Each input bind
// frame is row-major affine, the output is a column-major WebGL mat4.
function writer(rig, palette, origin, angle, scale) {
  const c = scale*cos(angle), s = scale*sin(angle);
  return (bone, position, [right, forward, up]) => {
    const m = rig.bind[bone];
    for (let j = 0; j < 4; ++j) {
      const i = 16*bone + 4*j;
      const t = j === 3 ? 1 : 0;
      const x = right[0]*m[j] + forward[0]*m[j+4] + up[0]*m[j+8] + t*position[0];
      const y = right[1]*m[j] + forward[1]*m[j+4] + up[1]*m[j+8] + t*position[1];
      const z = right[2]*m[j] + forward[2]*m[j+4] + up[2]*m[j+8] + t*position[2];
      palette[i] = c*x + s*y + t*origin[0];
      palette[i+1] = -s*x + c*y + t*origin[1];
      palette[i+2] = scale*z + t*origin[2];
      palette[i+3] = t;
    }
  };
}

// Height of the lowest outsole section, from heel counter to toe. Rolling
// about the front edge leaves the ball of the foot fixed on the court.
function ankleHeight(pitch) {
  const c=cos(pitch),s=sin(pitch);
  return max(.10*c-.048*s,.096*c-.075*s,.089*c-.087*s,
             .10*c+.148*s,.097*c+.179*s,.091*c+.205*s,.083*c+.218*s);
}

function footTarget(p,bones,side,angle,rise) {
  if (p.action==='portrait') {
    const {stance,shift} = p.profile;
    return {ankle:[side*stance,side*shift*2.16,.101],
      yaw:side*(side*shift<0 ? .337 : .128),pitch:0,contact:true};
  }
  const f = side<0 ? p.motion.left : p.motion.right;
  const c=cos(angle),s=sin(angle);
  const dunk=p.action==='dunk';
  if (dunk) rise=ease(0,.162,p.motion.air)*(1-ease(p.airtime-.191,p.airtime,p.motion.air));
  const layup=p.action==='layup' || dunk && p.form.long;
  const jumper=p.action==='shoot';
  const lead = layup || dunk ? p.finishHand===side : side===1;
  const flight=clamp(p.motion.air/(p.spring?.duration || p.airtime || .554));
  const sweep=ease(.135,.848,flight);
  const releaseTime=dunk ? p.form.release : .485;
  const drive = f.driving ? ease(max(dunk ? 0 : p.layupAt,(p.form.lift-.083)*.6/releaseTime),
    p.form.lift*.6/releaseTime+.029,p.progress)*(dunk ? 1-ease(.24,.65,flight) : 1) : 0;
  // A layup leaves one foot and carries the same-side knee through the
  // gather. The ankle trails the knee on the rise, then unfolds to land.
  const attack=layup ? p.form.attack : 0;
  const recover=ease(.465,.945,flight);
  const kneeLift = layup && lead ? (((dunk ? .19 : .331)+.168*attack)*drive*(1-rise)+rise)*(1-.87*recover) : 0;
  const release = p.spring ? .37 : jumper ? mix(lead ? .56 : .849,lead ? .138 : .29,sweep) : lead ? .33 : .69;
  const toe=layup ? mix(lead ? .477 : .849+.194*attack,lead ? .138 : .264,recover) : release;
  const flare=dunk && !layup ? sin(Math.PI*flight)*rise : 0;
  const pitch = mix(mix(f.pitch,.692,drive),toe+.412*flare,rise);
  const yaw = mix(atan2(sin(f.yaw-angle),cos(f.yaw-angle)),side*.1-(jumper ? p.form.side*.134 : 0),rise);
  const anchor=ankleAnchor(p,f,side,pitch,rise);
  const x=anchor.x-p.x,y=anchor.y-p.y;
  const across=(x*c-y*s)/bones.scale;
  const forward=(x*s+y*c)/bones.scale;
  const drift = jumper ? p.form.side*mix(-.097,.157,sweep) : 0;
  const tuck = jumper ? mix(-.147,.126+.065*p.form.drive,sweep)+(lead ? .079 : -.071) :
    layup ? mix(lead ? .079 : -.193-.143*attack,lead ? .064 : -.053,recover) :
    lead ? .092 : -.217;
  const heel=layup && !lead ? (.067+.084*attack)*sin(Math.PI*flight)*rise : 0;
  const ankle = [
    mix(across,side*(p.team==='defense' ? .241 : .157)+drift,rise)+side*.083*flare,
    mix(forward,tuck,rise)+.357*kneeLift-.208*drive*(1-rise),
    .001+ankleHeight(pitch)+f.lift*(1-rise)-rise*(lead ? .053 : .087)+.348*kneeLift+heel,
  ];
  // Tuck both heels behind a two-foot takeoff. On the long stride,
  // lift the near knee and leave the takeoff leg extended in its wake.
  if (dunk) {
    ankle[1]-=flare*(lead ? .392 : .312);
    ankle[2]+=flare*(lead ? .239 : .286);
    if (layup && lead) ankle[2]+=.085*kneeLift;
  }
  // Begin loading the next shoe as the heel comes in to land.
  const landing=!f.contact && p.motion.handle ? ease(.079,.006,f.duration-f.age) : 0;
  return {ankle,yaw,pitch,contact:f.contact,age:f.age+(f.carry ?? 0),landing,rise};
}


// In a pivot both ankles can be wide enough while the toe boxes still
// meet. Turn the recovering shoe out and widen the swing, preserving
// every planted contact and the height of both soles.
function clearShoes([left,right]) {
  // Takeoff can preserve the last two floor anchors until the
  // landing steps. Free both toes once the soles have left the floor.
  const a=left.contact ? ease(0,.094,left.rise) : ease(0,.041,left.age);
  const b=right.contact ? ease(0,.094,right.rise) : ease(0,.041,right.age);
  if (!a && !b) return;
  const dx=right.ankle[0]-left.ankle[0],dy=right.ankle[1]-left.ankle[1];
  if (dx*dx+dy*dy>.31) return;
  const face=clamp(.5*(left.yaw+right.yaw),-.8,.8);
  const c=cos(face),s=sin(face);
  const toe=sin(left.yaw-face)-sin(right.yaw-face);
  const along=abs(dx*s+dy*c);
  const width=.167+max(.162*toe,-.043*toe);
  const room=max(0,width-dx*c+dy*s)*(1-ease(.167,.362,along));
  const move=min(.149,room)/max(a+b,.71);
  left.ankle[0]-=a*move*c;
  left.ankle[1]+=a*move*s;
  right.ankle[0]+=b*move*c;
  right.ankle[1]-=b*move*s;
  left.yaw-=a*move*1.41;
  right.yaw+=b*move*1.41;
}

// Preserve the hip, shoe and both bone lengths when a cut brings the
// dribble beside a bent knee. The joint can turn about the hip-ankle
// axis, so guide it just outside the path of the live ball.
function clearKnee(hip,knee,ankle,ball,scale) {
  if (!ball || ball[2]>1.03 || abs(knee[0]-ball[0])>.69 || abs(knee[1]-ball[1])>.69) return knee;
  const lower=ball[2]<knee[2],root=lower ? ankle : hip;
  const limb=delta(knee,root);
  const t=clamp(dot(delta(ball,root),limb)/dot(limb,limb));
  const away=delta(add(root,limb,t),ball);
  const overlap=.126/scale+(lower ? .063+.013*t : .113-.028*t)-hypot(...away);
  if (overlap<=0) return knee;
  const axis=unit(delta(ankle,hip));
  const center=add(hip,axis,dot(delta(knee,hip),axis));
  const radial=delta(knee,center), tangent=cross(axis,radial);
  const change=dot(away,tangent)*t;
  const angle=clamp(overlap*.206*change/(change*change+.000027),-.302,.302);
  return add(add(center,radial,cos(angle)),tangent,sin(angle));
}

// A swinging toe can still cross the bounce after the heel rolls up.
// Use the pitched shoe here, leaving a planted pivot exactly in place.
function clearToe(ankle,axes,ball,scale) {
  if (!ball || ball[2]>.53 || abs(ball[0]-ankle[0])>.46 || abs(ball[1]-ankle[1])>.46) return;
  const sole=add(ankle,axes[2],-.038);
  const forward=clamp(dot(delta(ball,sole),axes[1]),-.042,.165);
  const away=delta(add(sole,axes[1],forward),ball);
  const clearance=.13/scale+.077;
  const gap=hypot(...away);
  if (gap>=clearance) return;
  // Shorten the stride if the ball is directly above the laces. Press
  // the pitched heel back down first, within the spare toe clearance.
  const sink=min(max(0,ankle[2]-ankleHeight(atan2(-axes[1][2],axes[2][2]))),clearance-gap);
  ankle[2]-=sink*clamp(-away[2]/(gap||1));
  const x=away[0]-.044*axes[1][0],y=away[1]-.044*axes[1][1];
  const adjust=min(.106,(clearance-gap)*1.12)/(hypot(x,y)||1);
  ankle[0]+=x*adjust;
  ankle[1]+=y*adjust;
}

function leg(write,bones,side,hip,step,pose) {
  const {ankle,yaw,pitch} = step;
  const suffix = side<0 ? 'L' : 'R';
  const foot = [...ankle], shoe=basis(yaw,pitch);
  if (!step.contact) clearToe(foot,shoe,pose.ball,bones.scale);
  const load = max(0,side*(pose.motion?.loadLeg ?? 0));
  const open = .17+.14*(pose.defending ?? 0)+.285*(pose.motion?.hipOpen ?? 0);
  const turn = clamp(yaw,-.92,.92)*.55+side*(open*(1-pose.speed*.72)-.121*load);
  const hint=[sin(turn),cos(turn),.035];
  let bent = bend(hip,foot,...bones.legLength,hint);
  // A low bounce can clear the laces but still meet the shin as it
  // rises. Shorten the recovery without moving a planted pivot.
  const ball=pose.ball;
  if (!step.contact && ball && ball[2]<.67) {
    const shin=delta(bent,foot);
    const u=clamp(dot(delta(ball,foot),shin)/dot(shin,shin));
    const gap=delta(ball,add(foot,shin,u));
    const front=ease(-.04,.104,gap[1])*(1-ease(.522,.67,ball[2]));
    const pull=front*clamp((.143/bones.scale+.08-hypot(...gap))*1.94,0,.15);
    if (pull) {
      foot[1]-=pull;
      bent=bend(hip,foot,...bones.legLength,hint);
    }
  }
  const knee = clearKnee(hip,bent,foot,pose.ball,bones.scale);
  const right = [cos(turn),-sin(turn),0];
  const axis = [cos(yaw),-sin(yaw),0];
  write(bones['thigh'+suffix],hip,segment(hip,knee,right));
  write(bones['calf'+suffix],knee,segment(knee,foot,unit(blend(right,axis,.34))));
  write(bones['shoe'+suffix],foot,shoe);
  return {hip,knee};
}

// Weight transfer over the support leg is solved before the two knee arcs.
// A quick change of direction can leave a swinging foot beyond the leg's
// reach. Let the knee pull it in instead of stretching the femur.
function balance(pelvis,hips,feet,bones,slide) {
  const reach = bones.legLength[0]+bones.legLength[1]-.006;
  // A sliding defender keeps the weight over the support shoe while
  // the other leg reaches across. Let go of that support gradually.
  if (slide) {
    for (let i=0;i<2;i++) {
      const foot=feet[i];
      const support=foot.contact ? 1 : max(foot.landing,1-ease(0,.067,foot.age));
      if (!support) continue;
      const hip=add(pelvis,hips[0],i===0 ? -.107 : .107);
      const line=delta(foot.ankle,hip);
      const d=hypot(line[0],line[1]);
      const load=ease(.436,.735,d)*support;
      const shift=load*.119*ease(.08,.57,slide)/(d||1);
      pelvis[0]+=line[0]*shift;
      pelvis[1]+=line[1]*shift;
    }
  }
  for(let i=0;i<2;i++) {
    const {ankle} = feet[i];
    const hip = add(pelvis,hips[0],i===0 ? -.107 : .107);
    const line = delta(hip,ankle);
    const d = hypot(line[0],line[1]);
    const vertical = sqrt(max(.01,reach*reach-d*d));
    if (line[2]>vertical) {
      const room = max(0,pelvis[2]-.763+.058*(slide||0));
      const recovery=feet[i].contact ? 0 : ease(0,.068,feet[i].age);
      const dip = min(room,line[2]-vertical,.131-.099*recovery);
      pelvis[2] -= dip;
      const limit = sqrt(max(.01,reach*reach-(line[2]-dip)**2));
      if (limit<d && !feet[i].contact) {
        const stretch=mix(1,limit/d,ease(0,.036,feet[i].age));
        ankle[0]=hip[0]-line[0]*stretch;
        ankle[1]=hip[1]-line[1]*stretch;
      }
    }
  }
}

// A target combines a wrist, long finger direction, back of the hand and
// elbow pole. A relaxed hand is still curved at the knuckles.
function reach(wrist,fingers,normal,elbow,open=.14,curl=.29,grip=0,fold=0) {
  return {wrist,fingers,normal,elbow,open,curl,grip,fold};
}

function toward(a,b,t) {
  if (t<=0) return a;
  if (t>=1) return b;
  const normal=blend(a.normal,b.normal,t);
  const fingers=blend(a.fingers,b.fingers,t);
  const elbow=blend(a.elbow,b.elbow,t);
  // When both poses touch the ball, roll around its surface. A straight
  // interpolation of the wrist would cut a chord through the basketball.
  if (a.center && b.center) return palmOn(blend(a.center,b.center,t),a.scale,normal,fingers,elbow);
  return reach(blend(a.wrist,b.wrist,t),fingers,
    normal,elbow,mix(a.open,b.open,t),
    mix(a.curl,b.curl,t),mix(a.grip,b.grip,t),mix(a.fold,b.fold,t));
}

// Solve the wrist from the ball. The back of the hand points out from the
// centre and the knuckle row sits tangent to the cover. The ball has a fixed
// radius even on athletes with different arm lengths and hand sizes.
function palmOn(ball,scale,dorsal,direction,elbow) {
  const normal = unit(dorsal);
  const forward = unit(add(direction,normal,-dot(direction,normal)));
  const knuckles = add(ball,normal,.121/scale+.0229);
  const target = reach(add(knuckles,forward,-.093),forward,normal,elbow,.7,.045,1);
  target.center = ball;
  target.scale = scale;
  return target;
}

function crowded(side,pose) {
  return (side<0 ? pose.motion.leftArm : pose.motion.rightArm) ?? 0;
}

// Turn the near elbow in at the hip. The guard keeps a low hand on the
// bounce and the other hand up in the passing lane. The dribbler keeps
// his forearm between his man and the ball, pumping through the gap.
function guardedArm(side,pose) {
  const {height,guard,pump,speed,motion,beat,lead}=pose;
  const swing=side*pump*speed;
  if (!guard) {
    const box=motion.box ?? 0;
    return reach([side*(.291+.018*swing),.313-.098*swing-.058*box,height+.322-.107*swing+.057*box],
      [-side*.577,.749-.363*box,.164-.28*swing+.679*box],[side*.71,-.32,.743],[side*.34,-.88,-1],.21,.28+.113*speed);
  }
  const shade=ease(-.56,.54,side*(motion.track+.261*lead));
  const high=1-shade*(1-.45*motion.look);
  // When running shoulder to shoulder, turn the near palm up
  // so the fingertips clear the dribbler's shielding forearm.
  const tuck=ease(.66,1,crowded(side,pose));
  const vertical=mix(high,1,tuck);
  // When both elbows come inside, draw the fingers toward the chest
  // to clear the other player's turning shoulder.
  const tight=ease(.85,1,min(motion.leftArm ?? 0,motion.rightArm ?? 0));
  const ahead=.203-.035*swing+.021*beat-.056*tight;
  return reach([side*(.262-.021*high),ahead+.032*high,height+.133+.284*high-.06*swing+.048*beat+.042*tuck],
    [-side*(.12+.128*high),.272+.119*shade-.078*tight-.125*tuck,-.76+1.725*vertical],[side*.389,-.989,.197-.618*shade],
    [side*.273,-.915,-1],.516,.127);
}

// A jab draws the near hand low and across. On the recovery run the
// guard pumps his arms. A low helper shows his palms. Close out with
// one hand high before the feet settle, keeping the inside elbow free.
function defendHand(side,pose,base) {
  const {motion:m,height,lead,beat}=pose;
  if (m.slide===undefined) return base;
  const near=crowded(side,pose),open=side*m.open;
  const deny=reach([side*(.497+.104*open),.244-.105*open,height+.256+.159*open+.048*beat],
    [side,.358,.078+.27*open],[side*.31,-.87,.29],[side*.47,-.913,-1],.54,.088);
  let arm=toward(base,deny,.82*abs(open));
  const low=side*m.bite>0;
  const pull=reach(low ? [side*.532,.456,height+.087] : [side*.587,.156,height+.426],
    low ? [side*.657,.562,-.48] : [side,.178,.49],
    [side*.255,-.942,.212],[side*.59,-.81,-1],.73,.049);
  arm=toward(arm,pull,clamp(1.48*abs(m.bite)));
  const leadHand=ease(-.56,.52,side*(m.track+lead*.36));
  const highSide=side*m.highHand;
  // Keep the other hand below the pass while running to the catch.
  const tuck=m.high*max(0,-highSide);
  const trail=reach([side*.334,.192,height+.163+.124*beat],
    [-side*.35,.69,-.334],[side,-.41,.28],[side*.61,-1,-.66],.36,.166);
  arm=toward(arm,trail,.89*tuck);
  const reachUp=m.high*mix(.617+.383*leadHand,highSide>0 ? 1 : 0,abs(highSide));
  const close=reach([side*(.42-.141*leadHand-.093*near),.311-.103*near,height+.843+.201*leadHand+.037*beat],
    [side*.21,.19,1],[side*.07,-1,.21],[side*.48,-.74,-.86],.857,.032);
  return toward(arm,close,reachUp);
}

function teammateHand(side,pose,base) {
  const {motion:m,height,beat,speed,pump}=pose;
  if (m.offer>.001) {
    // Show one open palm outside the defender. The other hand keeps
    // running until the normal two-hand catch takes over.
    const high=ease(-.39,.68,side*m.reachSide);
    const reachOut=.35+.097*high-.061*speed;
    const target=reach([side*reachOut,.386+.048*beat-.045*pump*side,
      height+.341+.424*high+.043*beat-.041*speed],
      [side*.18,.43-.31*high,.443+.557*high],[side*.31,-.96,.14],
      [side*.54,-.84,-1],.71+.12*high,.074);
    base=toward(base,target,m.offer*mix(.51-.286*speed,1,high));
  }
  base=toward(base,guardedArm(side,pose),crowded(side,pose));
  if (m.brace>.001) {
    // Keep both elbows inside the shoulders and fold the forearms
    // one above the other. The pick never pushes off on a defender.
    const fold=reach([side*.145,.276+.009*beat,height+.266+side*.113],
      [-side,.15,-.119],[side*.166,1,.057],[side*.21,-.74,-1],.156,.22);
    return toward(base,fold,m.brace);
  }
  return base;
}

function freeHand(side,pose) {
  const {height,speed,pump,guard,lead,rock,motion,forward,across,beat} = pose;
  const leading = side===lead;
  const run = -side*pump;
  const swing = ease(.045,.75,abs(forward))*speed;
  const ready = (leading ? .064 : -.046)+.048*side*rock+.028*beat;
  const waiting = reach([side*(.357+.042*rock),.31+.087*beat,height+.164+ready],
    [-side*.5,.92,.16+ready*3],[side,-.11,.38],[side*.61,-1,-.62],.39,.18);
  const running = reach([side*(.312-.061*run),.244+.326*run,
    height+.254+.25*run+.043*side*beat],[-side*.36,.8,.42+run*.76],
    [side,-.15,.237],[side*.32,-1,-.36],.045,.52);
  if (!guard) return teammateHand(side,pose,toward(waiting,running,swing));
  const short=guardedArm(side,pose), contact=crowded(side,pose);
  // One hand shadows the dribble and one blocks the passing lane. Help
  // defenders can relax and check their own player between closeouts.
  const hot = motion.pressure, shade = side*motion.track;
  const ballSide = ease(-.78,.65,shade+.19*lead*side);
  const swipe = ballSide*hot*(.46+.33*beat+.21*rock);
  const reachOut = .148*hot+.09*ballSide+.044*beat;
  const lift = (.115+.088*rock+.076*beat)*(1-hot)+.094*hot;
  const low = height+.147+lift+.071*side*beat+.09*hot*motion.look;
  const high = height+.53+.145*rock+.124*hot*motion.look;
  const cover = (leading ? .51 : .16)*(1-.78*swipe);
  const spread = .521+.178*hot+.041*beat-.184*swipe-.093*cover;
  const defender = reach([side*spread+.07*across,.154+reachOut+.262*swipe,
    mix(low,high,cover)-.086*swipe],
    [side*(.82-.55*swipe),.37+.53*swipe,.07+cover-.336*swipe+.16*rock],
    [side*.52,-.86,.288],[side*.74,-.72,-1],.62+.1*rock,.062);
  const active=defendHand(side,pose,toward(defender,running,swing*.9));
  const coverHand=max(0,side*(motion.highHand ?? 0));
  const arm=toward(active,short,contact*(1-(.38+.58*coverHand)*(motion.high ?? 0))*
    (1-.42*max(0,(motion.bite ?? 0)*side)));
  const chase=max(0,side*(motion.chase ?? 0));
  if (!chase) return arm;
  // Match the inside arm to the recovery stride, elbow first on
  // the backswing. Fold the fingers as the runner gets by.
  const check=reach([side*(.244-.018*run),.237+.137*run,height+.222+.125*run],
    [-side*.35,.87,.372+.52*run],[-side*.87,-.33,.27],[side*.461,-1,-.77],.309,.344);
  return toward(arm,check,chase);
}

function handle(side,pose,ball,scale) {
  const {hand,crossing,crossProgress:t,rock,height,speed,forward,pump,stroke} = pose;
  const pushing = hand===side;
  const active = !crossing || pose.sameHand ? Number(pushing) :
    pushing ? 1-ease(.34,.716,t) : ease(.113,.521,t);
  const cut = crossing ? ease(.0,.37,t)*(1-ease(.52,.964,t)) : 0;
  const run = ease(.1,.94,forward)*speed;
  const tight=pose.tight;
  const swing = -side*pump*(1-.69*tight);
  const waist=stroke?.top ?? 1.02;
  const u=clamp(stroke?.u ?? 0);
  const down=stroke?.down ?? true;
  const snap=down ? ease(.18,.67,u) : ease(.59,1,u);
  const brace=Math.abs(pose.motion.loadLeg);
  // The other arm guards the ball. A drive shortens the guard into a pump.
  const outside = reach(
    [side*(.379-.057*run-.059*cut+.083*brace+.083*tight),.441+.048*rock+.06*speed-.264*run+.308*swing+.078*tight,
      height+.303+.054*rock+.083*cut+.205*swing+.069*snap-.028*brace],
    [-side*.63,.81,-.081+.3*run+.58*swing-.34*snap],[side*.81,-.27,.64],
    [side*.8,-1,-.53],.36-.245*run,.17+.28*run);
  let shield=toward(outside,guardedArm(side,pose),.886*crowded(side,pose));
  const protect=max(0,side*pose.shield);
  if (protect) {
    // Stay compact on the inside. The wrist leads the shoulder,
    // the elbow stays bent and the hand opens as the hips get by.
    const tuck=reach([side*.327,.391+.079*swing,height+.327+.089*swing],
      [-side*.404,.89,.169+.34*swing],[-side*.937,-.131,.219],[side*.52,-.884,-1],.419,.192,0,.68);
    shield=toward(shield,tuck,protect);
  }
  if (pose.sameHand && !pushing) {
    // When the fake takes the ribs toward the off hand, carry that
    // forearm in front of the chest. Let the fingers point up the lane.
    const show=reach([side*.356,.444,height+.319+.042*rock],
      [-side*.35,.82,.328],[side*.79,-.29,.336],[side*.62,-.51,-1],.509,.132);
    shield=toward(shield,show,ease(.016,.197,t)*(1-ease(.308,.742,t)));
  }
  // A guard trailing the outside hip can catch a pumping elbow.
  // Keep the forearm forward if the other shoulder is crowded too.
  shield.fold=max(shield.fold,.63*run*ease(.58,.912,crowded(side,pose))*(1-ease(.25,.68,crowded(-side,pose))));
  if (!active) return shield;
  // Brush the outside seam, roll the wrist over the ball and let the
  // fingertips follow it down. On the way up the palm opens in advance.
  const roll=(down ? ease(0,.419,u) : 0);
  // Roll the inside edge of the palm behind the hip, then open the
  // receiving wrist on the far side instead of reaching through the body.
  const wrap=pushing ? pose.takeBack : pose.wrap || pose.legs ? 1-ease(.637,.953,t) : 0;
  let behind;
  if (wrap) {
    const sweep=ease(-.05,.34,-ball[1]);
    // Start rolling the wrist during the gather. The outgoing palm
    // stays on that panel as a rising dribble turns into the push.
    const catchAt=palmOn(ball,scale,[side*.612,pushing ? .539 : -.115,1],
      [-side*.63,pushing ? -.7 : .79,-.157],[side*.79,-.8,-.4]);
    const low=reach([side*(.562+.044*sweep),-.191-.151*sweep,height+.113],
      [-side*.29,-.73,-.692],[side*.401,-.71,.644],[side,-1,-.29],.719,.071);
    const trail=max(ease(.276,.728,u),ease(.202,.394,waist-ball[2]));
    // The catching hand circles its own hip before the ball gets there.
    // Reaching for the other side's panel too early pulled the forearm
    // through the torso and flipped the wrist as the ball left the hand.
    behind=toward(catchAt,low,trail);
    if (!pushing) {
      const ready=reach([side*(.557+.064*sweep),-.047-.191*sweep,height+.136],
        [-side*.29,-.61,-.729],[side*.488,-.747,.516],[side,-1,-.38],.794,.061);
      behind=toward(behind,ready,1-ease(.456,.733,t));
    }
  }
  const push=palmOn(ball,scale,[side*(.266+.41*cut-.106*roll),-.215-.355*run+.548*roll,1],
    [-side*(.296+.774*cut),1,.09],[side*(.69-.35*roll),-1,-.285]);
  const trail=down ? ease(.336,.688,u) : ease(.383,.729,u);
  const free=Math.max(trail,ease(.205,.479,waist-ball[2]));
  const recoil=down ? ease(.621,1,u) : ease(.241,.997,u);
  const follow=reach(
    [side*(.492-.263*cut+.042*brace-.052*recoil),
      .336+.216*run+.146*cut+.065*snap-.082*recoil-.121*tight,
      max(height-.039+.048*run+.189*recoil-.038*cut,ball[2]+.192+.097*snap)],
    [-side*(.234+.68*cut),.828-.30*snap,-.348-.692*snap+.315*recoil],
    [side*.324,.35+.44*snap,.947],[side*.41,-1,-.27],.69-.18*snap,.071+.14*snap);
  const normal=toward(push,follow,free);
  return toward(shield,behind ? toward(normal,behind,wrap) : normal,active);
}

// The wrist rolls under the ball at the top of the windmill. For a
// tomahawk the elbow bends and the hand cocks back behind the crown.
// After release the wrist follows the iron, independent of the ball.
function dunkHand(side,pose,ball,scale,grasp) {
  const {u,after,basket,long}=pose.dunk;
  const elbow=[side*.87,.52,-.64];
  if (side!==pose.finishHand) {
    const near=crowded(side,pose);
    const open=reach([side*(.583-.213*near),.167-.185*u,pose.height+.416-.318*u],
      [side*.83,.143,-.63],[side*.54,-.58,.673],[side,-.61,-1],.46,.164);
    const balance=reach([side*.369,.264,pose.height+.181],
      [side*.46,.71,-.581],[side*.94,-.29,.34],elbow,.37,.233);
    return toward(toward(grasp,open,ease(long ? .09 : -.081,long ? .446 : .264,u)),
      balance,ease(-.075,.174,after));
  }
  const arc=long ? .124 : Math.PI*(1-ease(.098,.835,u));
  const axis=[side*sin(arc),0,cos(arc)];
  const curl=mix(-1.003,.865,ease(.747,1,u));
  const fingers=add(axis.map(x=>x*cos(curl)),Y,sin(curl));
  const normal=add(axis.map(x=>x*sin(curl)),Y,-cos(curl));
  const center=after<=0 ? ball : add(basket,[0,0,.137/scale]);
  const carry=palmOn(center,scale,normal,fingers,elbow);
  const close=toward(grasp,carry,ease(long ? .23 : .132,long ? .638 : .434,u));
  if (after<=0) return close;
  // Brush the top of the tube with the pads of the fingers. Pull the
  // whole hand back past the rim before folding the elbow on landing.
  const touch=reach(add(basket,[0,-.331,.092],1/scale),
    [0,.961,-.275],[0,.275,.961],elbow,.46,.217);
  const away=reach([side*.598,.009,pose.height+1.233],
    [side*.637,.492,.61],[side*.227,-.82,.43],elbow,.48,.129);
  const swing=reach([side*.559,.16,pose.height+.473],
    [side*.46,.44,-.715],[side*.783,.051,.592],[side*.903,-.69,-1],.18,.32);
  return toward(toward(toward(close,touch,ease(0,.068,after)),away,ease(.083,.175,after)),
    swing,ease(.155,.361,after));
}

function control(side,pose,ball,scale) {
  const {action,progress:t,height} = pose;
  const tossing = action==='pass';
  const catching = action==='catch';
  const collecting = action==='rebound';
  const layup = action==='layup';
  const guide = side!==pose.finishHand;
  const load = ease(.132,.411,t);
  const leave = ease(.47,.6,t);
  const source = catching && t<.55 ? pose.receiveAt : collecting ?
    [clamp(ball[0],-.396,.396),min(ball[1],.642),clamp(ball[2],.11,pose.spring ? 2.176 : 2.079)] : ball;
  if (collecting) {
    // When the carom falls behind one shoulder, bring the opposite
    // arm up in front of the face rather than reaching through it.
    const across=ease(.141,.346,-side*source[0]);
    const high=ease(1.38,1.77,source[2]);
    const above=pose.spring ? ease(1.838,2.093,source[2]) : 0;
    // Open the far hand in front of the face until the near hand
    // has brought a high catch around the shoulder.
    const wait=across*high*(1-ease(.091,.39,ball[1]));
    source[0]*=1-.63*wait;
    source[1]=max(source[1],mix(.229+.251*max(across,high),.086,above));
    source[2]=max(source[2],.109+.301*ease(.643,1,ball[1]));
  }
  const low = collecting ? ease(0,.66,1.08-ball[2]) : 0;
  // Stay on the outside panel until the ball has cleared the hip.
  // Turning the palm under a low pickup carries the forearm across it.
  const rollUnder=ease(height+.08,height+.485,source[2]);
  const sideGrip = palmOn(source,scale,[side,-.23,-.098+.44*low],[-side*.145,1-.75*low,.34-low],
    [side*.54,-.613,-1]);
  if (pose.dunk) return dunkHand(side,pose,ball,scale,sideGrip);
  if (collecting || catching) {
    if (collecting && pose.spring) {
      // Cup the sides above the forehead with the fingers pointing
      // up, then roll the wrists over as the ball comes to the chest.
      const cup=palmOn(source,scale,[side,-.146,-.247],[-side*.147,.226,1],[side*.82,.06,-1]);
      return toward(sideGrip,cup,ease(1.774,2.081,source[2]));
    }
    if (catching) {
      // The guide hand opens out of a running catch as the chest
      // turns up court. Keep the elbow ahead of the jersey.
      const far=ease(.174,.379,-side*source[0])*(1-ease(.247,.446,source[1]));
      sideGrip.wrist[1]+=.137*far;
    }
    return sideGrip;
  }
  if (tossing) {
    const push = palmOn(source,scale,[side,-.27-.62*leave,.04],
      [side*.14,.96,.17],[side*.61,-.77,-1]);
    const high=reach([side*.184,.552,height+1.01],
      [side*.19,.891,-.284],[side*.51,-.47,.73],[side*.532,-.67,-1],.6,.178);
    const release = pose.overhead ? high : reach([side*.206+.159*pose.sling,.745-.207*pose.feed,height+.542-.065*pose.feed],[side*.29,.924,-.37],
      [side,-.47,.76],[side*.6,-.62,-1],.58,.15);
    return toward(push,release,ease(.583,.663,t));
  }
  if (guide) {
    const separate = layup ?
      reach([side*.381,.304-.203*leave,height+.425-.071*leave],[side*.76,.49,.11],
        [side,-.65,.42],[side,-.46,-1],.44,.15) :
      reach([side*.128,.322,height+(pose.inside ? .747 : .916)],[side*.21,.418,.946],
        [side,-.38,.039],[side*.48,.17,-1],.66,.054);
    // The guide hand peels away just before the shooting elbow straightens.
    const open=toward(sideGrip,separate,layup ? ease(.267,.476,t) : ease(.435,.574,t));
    const drop=reach([side*.307,.397,height+.435],[side*.36,.84,.165],
      [side,-.28,.376],[side*.72,-.66,-1],.43,.163);
    return toward(open,drop,ease(.602,.792,t));
  }
  if (layup) {
    const [x,y,z]=pose.releaseAt ?? [side*.312,.483,2.18];
    const under = palmOn(t<=.6 ? source : pose.releaseAt,
      scale,[side*.184,-.24,-1],[-side*.23,1,.38],
      [side*.56,-1,-.25]);
    const finish = reach([x+side*.01,y+.018,height+z-1.024],[-side*.076,.63,.94],
      [side*.19,.77,-.44],[side*.43,-1,-.63],.61,.12);
    return toward(toward(sideGrip,under,ease(.15,.38,t)*rollUnder),finish,ease(.6,.713,t));
  }
  // Wrist cocked below the ball at the set point, then flexed over a high
  // elbow. Express the follow-through as a roll, avoiding a palm flip.
  const extend=ease(.422,.60,t);
  const snap=ease(.606,.753,t);
  const relax=ease(.769,.922,t);
  const theta=mix(-1.073+.269*extend,2.286-.255*relax,snap);
  const fingers = [0,sin(theta),cos(theta)];
  const dorsal = [0,-cos(theta),sin(theta)];
  const pole = [side*(.21-.142*extend),.366,-1];
  const set = palmOn(source,scale,dorsal,fingers,pole);
  const offset=pose.releaseAt ?? [side*.161,.372,2.292];
  const lastTouch = palmOn(t<=.6 ? source : offset,
    scale,[0,-.68,-.733],[0,-.733,.68],pole);
  const release=reach([offset[0]+side*.008,offset[1]-.017+.092*relax,height+offset[2]-1.127-.094*relax],
    fingers,dorsal,pole,.29,.232+.094*relax);
  if (t<=.6) return toward(toward(sideGrip,set,load*rollUnder),lastTouch,ease(.586,.6,t));
  // Rotate through the full arc. A linear blend of the two end directions
  // would reverse the fingers halfway through a nearly 180 degree snap.
  const roll=ease(.6,.675,t);
  const target=toward(lastTouch,release,roll);
  target.fingers=fingers;
  target.normal=dorsal;
  return target;
}

function transform(axes, v) {
  return [0,1,2].map(i => v[0]*axes[0][i]+v[1]*axes[1][i]+v[2]*axes[2][i]);
}
function rotate(a,b) { return b.map(v=>transform(a,v)); }

function spine(write,bones,pelvis,hips,chest,head) {
  const pivot = add(pelvis,transform(chest,bones.neckRoot));
  const across = unit(blend(chest[0], head[0], .37));
  const front = unit(blend(chest[1], head[1], .37));
  const up = unit(cross(across,front));
  const neck = [across,cross(up,across),up];
  const base = add(pivot,transform(neck,delta(bones.skull,bones.neckRoot)));
  write(bones.pelvis,pelvis,hips);
  write(bones.body,pelvis,chest);
  write(bones.neck,pivot,neck);
  write(bones.head,base,head);
  return base;
}

const digits = ['thumb','index','middle','ring','pinky'];
function articulate(write,bones,suffix,wrist,palm,curl,spread,grip) {
  const side = suffix==='R' ? 1 : -1;
  write(bones['hand'+suffix],wrist,palm);
  for (let d=0; d<5; d++) {
    const points = bones['digits'+suffix][d];
    let axes=palm, origin=add(wrist,transform(palm,points[0]));
    for (let k=0;k<3;k++) {
      const thumb = d===0;
      const fan = thumb ? -side*(.14-.082*grip-.13*spread) :
        side*(d-2.36)*(.103*spread-.092*curl);
      const bend = thumb ? .18*curl-.197*grip :
        [.43,.76,.35][k]*curl*(.74+d*.095) + [.08,.17,.1][k]*grip - .15*spread;
      axes = rotate(axes,basis(k===0 ? fan : 0,bend,thumb ? side*(.06*grip-.15*curl) : 0));
      write(bones[digits[d]+k+suffix],origin,axes);
      if (k<2) origin = add(origin,transform(axes,delta(points[k+1],points[k])));
    }
  }
}


// Roll the palm over the sphere on the way into or out of a grip. A
// linear blend of two legal poses can put the wrist inside the leather,
// especially while the arm is at full reach on the final low bounce.
function rollOnBall(wrist,shoulder,reach,fingers,normal,ball,scale,peel) {
  const edge=.121/scale+.0229+peel, contact=hypot(edge,.093);
  const from=delta(wrist,ball);
  const distance=hypot(...from);
  if (distance>=.389) return {wrist,fingers,normal};
  if (distance<contact) {
    wrist=add(ball,unit(from),contact);
    const line=delta(wrist,shoulder);
    if (hypot(...line)>reach) {
      // The wrist belongs on both spheres. Slide along the ball instead
      // of shortening the arm through it at the end of a long reach.
      const offset=delta(ball,shoulder),axis=unit(offset);
      const d=max(.001,hypot(...offset));
      const along=clamp((d*d+reach*reach-contact*contact)/(2*d),0,reach);
      const tangent=unit(add(line,axis,-dot(line,axis)));
      wrist=add(add(shoulder,axis,along),tangent,sqrt(max(0,reach*reach-along*along)));
    }
  }
  const inwards=unit(delta(ball,wrist));
  const f=unit(fingers);
  const along=dot(inwards,f);
  const grip=(1-ease(contact+.046,.386,distance))*ease(-.4,.267,along);
  const guide=unit(add(f,inwards,-along));
  const tilt=clamp(.093/contact+max(0,distance-contact)*.973);
  const up=sqrt(1-tilt*tilt);
  fingers=blend(f,add(guide.map(x=>up*x),inwards,tilt),grip);
  normal=blend(normal,add(guide.map(x=>tilt*x),inwards,-up),grip);
  return {wrist,fingers,normal};
}

// A trailing hand can brush the shorts, especially when the near knee
// rises during a low slide. Swing around that thigh in the player's own
// frame. Keep a hand that is actually carrying the ball on the leather.
function clearPalm(pose,side,wrist,fingers,grip) {
  const {axes,pelvis,leg}=pose;
  if (grip>=1 || wrist[2]>pelvis[2]+(pose.guard ? 1.263 : .79) || abs(wrist[0])>.684) return wrist;
  const forward=unit(fingers);
  const thigh=delta(leg.knee,leg.hip);
  let move=0;
  for (const t of [.038,.144]) {
    const at=add(wrist,forward,t);
    const local=delta(at,pelvis);
    const x=side*dot(local,axes[0]),y=dot(local,axes[1]),z=dot(local,axes[2]);
    // The thumb lies further in than the row of knuckles.
    // A defender pumping a bent arm up past the shoulder needs the
    // width of the deltoid as well as the rib cage under the thumb.
    const cap=pose.guard && pose.action==='idle' ? .031*ease(.236,.398,z) : 0;
    const rib=(.332+cap-x)*ease(.264,.093,abs(y))*ease(-.135,.045,z)*(1-ease(.505,.68,z));
    const u=clamp(dot(delta(at,leg.hip),thigh)/dot(thigh,thigh));
    const from=delta(at,add(leg.hip,thigh,u));
    const knee=(.21-.039*u-side*from[0])*ease(.219,.079,hypot(from[1],from[2]));
    move=max(move,rib,knee);
  }
  const free=ease(.08,.255,side*wrist[0])*(1-grip);
  wrist=add(wrist,[side,0,.33],min(.167,move)*free);
  // On a cross-body pickup the second hand travels over the near
  // knee and out in front of the ribs before joining the live hand.
  if (pose.guard) {
    // When the head and shoulder dip together, open the outside
    // elbow so the rising thumb passes beside the cheek.
    const head=pose.skull;
    const dx=side*(wrist[0]-head[0]);
    const dy=abs(wrist[1]-head[1]);
    const dz=wrist[2]-head[2];
    const rising=ease(-.313,-.057,dz)*(1-ease(.097,.284,dz));
    const near=(1-ease(.114,.32,dy))*rising*(1-ease(.31,.914,grip));
    wrist[0]+=side*near*max(0,.279-dx)*ease(-.137,.083,dx);
    // When stooping across the body the trailing hand comes forward
    // of the ribs before following the low hand down to the rebound.
    if (pose.action==='rebound') {
      const along=ease(.411,.145,side*wrist[0])*(1-ease(.34,.84,grip));
      wrist[1]+=along*max(0,.35-wrist[1]);
    }
    return wrist;
  }
  const inside=1-ease(.069,.567,abs(wrist[0]));
  // The receiving hand is already in front of the knee as the ball
  // rises. Lower it along that path rather than waiting for full grip.
  const receiving=pose.crossing && side===(pose.sameHand ? pose.hand : -pose.hand);
  const t=pose.crossProgress;
  const receive=receiving ? ease(.449,.714,t)*(1-ease(.74,.956,t)) : 0;
  const lift=inside*(1-ease(.343,.529,wrist[1]))*(1-ease(.23,1,grip))*(1-.71*receive);
  if (pose.action==='pass') {
    // Let the ball come up past the knee before the second hand
    // reaches down across the body.
    const tuck=ease(.02,.282,-side*pose.ball[0])*(1-ease(.487,.882,pose.ball[2]));
    wrist[2]+=tuck*max(0,leg.knee[2]+.216-wrist[2]);
  }
  // The screen folds one hand below the other, above the knees.
  const brace=max(pose.motion?.brace ?? 0,(pose.motion?.box ?? 0)*crowded(side,pose));
  wrist[2]+=lift*max(0,pelvis[2]+.281-.136*brace-wrist[2]);
  wrist[1]+=lift*max(0,.391-.097*brace-wrist[1]);
  return wrist;
}

// The elbow follows the rib cage while the wrist crosses the body.
// Use the turning chest frame, so the guide forearm comes in front of
// the jersey even when the shoulders are still turned on a running shot.
function armPole(pose,side,wrist,hint,compact) {
  const {axes,pelvis}=pose;
  const local=delta(wrist,pelvis);
  const x=side*dot(local,axes[0]),y=dot(local,axes[1]),z=dot(local,axes[2]);
  const low=1-ease(.246,.459,z);
  const near=(1-ease(.284,.477+.143*low,x))*(1-ease(.291,.506,y))*
    (1-ease(.483,.71,z))*ease(-.281,-.07,z);
  const across=1-ease(.041,.277,x);
  const open=transform(axes,[side*1.138,mix(-.51,1.63,across),-1]);
  let elbow=blend(hint,open,near);
  // Both runners lower the inside elbow toward the ribs, keeping
  // the hands free. Carry that bend through the catch and first push.
  if (pose.guard) {
    const t=pose.progress;
    const free=pose.action==='idle' ? 1 : pose.action==='contest' ?
      1-ease(.01,.26,t)*(1-ease(.79,1,t)) : pose.action==='rebound' ? 1-ease(0,.16,t) : 0;
    compact=.59*free*ease(.77,.998,crowded(side,pose));
  }
  if (compact) elbow=blend(elbow,[side*.416,-.172,-1],compact);
  // Two helpers coming down together tuck their near elbows
  // under the returning hands as the shoulders rotate back.
  if (pose.action==='contest') {
    const t=pose.progress;
    const land=ease(.57,.777,t)*(1-ease(.85,.984,t))*ease(.73,.974,crowded(side,pose));
    elbow=blend(elbow,[side*0.17,0.889,-1],0.746*land);
  }
  // Fold the high elbow down the rib cage when a guard squeezes
  // past the top forearm of a set screen.
  if (side>0 && pose.motion?.brace) {
    const tight=ease(.63,.98,pose.motion.brace)*ease(.31,.96,crowded(side,pose));
    elbow=blend(elbow,transform(axes,[.62,-.42,-1]),tight);
  }
  // Reach around a bent knee on a low rebound.
  const scoop=pose.action==='rebound' ? 1-ease(.762,1.168,wrist[2]) : 0;
  // A low carom that comes back toward the rebounder as he pulls
  // away needs a shorter stroke than a ball still travelling past him.
  const inside=1-ease(.534,.817,pose.ball[1]);
  const fold=inside*(1-ease(.682,.956,pose.progress))*(1-ease(.05,.219,pose.leg.knee[1]-.136));
  return blend(elbow,[side*1.11,1.33-2.29*fold,.12-.827*fold],scoop);
}

// Steer a low forearm around the loaded knee. Rotate the bend
// about the reach line so the wrist stays on the ball.
function clearElbow(elbow,shoulder,wrist,point,radius) {
  if (min(wrist[2],elbow[2])>point[2]+radius || max(wrist[2],elbow[2])<point[2]-radius) return elbow;
  const arm=delta(wrist,elbow);
  const along=clamp(dot(delta(point,elbow),arm)/dot(arm,arm));
  const away=delta(add(elbow,arm,along),point);
  const gap=hypot(...away);
  const room=radius-.021*along-gap;
  if (room<=0) return elbow;
  const axis=unit(delta(wrist,shoulder));
  const center=add(shoulder,axis,dot(delta(elbow,shoulder),axis));
  const radial=delta(elbow,center),tangent=cross(axis,radial);
  const change=dot(away,tangent)*(1-along);
  const angle=clamp(room*gap*change/(change*change+.000004),-.48,.48);
  return add(add(center,radial,cos(angle)),tangent,sin(angle));
}

function arm(write,bones,side,shoulder,pose,ball) {
  const {action,progress:t,guard,lead,trailer,height,rock} = pose;
  const suffix = side<0 ? 'L' : 'R';
  const scale = bones.scale;
  let target;
  if (action==='portrait') {
    const {left,wrist,under} = pose.profile;
    if (side>0) {
      target = under ? palmOn(ball,scale,[.26,-.32,-1],[-.26,1,.12],[.36,-1,-.28]) :
        palmOn(ball,scale,[.97,.29,-.39],[-.67,1,.21],[.41,-1,-.72]);
    } else {
      target = reach(add(left,[.008,.012,.008],rock),wrist,
        [-.94,.26,.12],[-.67,-1,-.21],.13,.37+.062*rock);
    }
  } else {
    target = freeHand(side,pose);
    if (pose.defending!==Number(guard) && action!=='portrait') {
      const other=freeHand(side,{...pose,guard:!guard});
      target=toward(target,other,guard ? 1-pose.defending : pose.defending);
    }
    const post=pose.motion.post;
    if (post && side===post.side) {
      // Keep fingers up and the elbow bent. Retract the hand as the
      // opponent gets to the ball or steps out of the way.
      const palm=reach([side*max(.152,side*post.x),post.y,post.z],
        [side*.154,.158,.951],[-post.x,-post.y,.15],[side*.73,-.69,-.93],.717,.075);
      target=toward(target,palm,post.w);
    }
    if (pose.seal) {
      // Feel the lane behind the hips without swinging an elbow through
      // the runner. Leave the hands open to turn and high-point the ball.
      const narrow=crowded(side,pose);
      const near=side*pose.motion.feel;
      const back=.5*near+.5;
      const feel=pose.motion.lock*back*(1-narrow);
      const brace=reach([side*(.619-.245*narrow-.074*feel),.143+.21*narrow-.262*feel,
        height+.282+.058*rock+.113*(1-back)-.054*feel],
        [side*.73,.61-.842*feel,.291+.249*(1-back)],[side*.79,-.56,.12],[side*.77,-1,-.38],.86,.067);
      target=toward(target,brace,pose.seal);
    }
    if (action==='contest') {
      const leading = side===pose.blockHand || pose.vertical;
      const delay = (trailer ? .053 : 0)+(leading ? 0 : .075);
      const near=crowded(side,pose);
      const up=pose.vertical;
      const block = reach(up ? [side*.291,.192-.084*near,height+1.21] :
        leading ? [side*.211,.358-.211*near,height+1.207] :
        [side*(.611-.346*near),.207,height+.897-.142*near],
        leading ? [-side*.14,.29,1] : [side*(1-.879*near),.37,.45+.453*near],
        [side*.28,-1,.1],[side*.76,-1,-.36],.94,0);
      target = toward(target,block,ease(delay,.337+delay,t)*(1-ease(.6,.993,t)));
    } else {
      const receiving = action==='catch';
      const passing = action==='pass';
      const shooting = action==='shoot' || action==='layup' || action==='dunk';
      const taking = receiving || action==='rebound';
      const dribbling = action==='dribble' || action==='cross';
      let ready = dribbling || (passing || shooting) && !guard && t<=.489 ? 1 :
        receiving ? ease(.59,1,t) : 0;
      const pickup = pose.pickup;
      if (pickup!=null) ready *= mix(ease(.59,1,pickup),1,ease(.0,.234,pose.catchAge));
      if (ready>0) target = toward(target,handle(side,pose,ball,scale),ready);
      if (pickup!=null && pose.catchAge<.24) {
        const hold = (1-ease(.71,1,pickup))*(1-ease(.0,.24,pose.catchAge));
        target = toward(target,control(side,{...pose,action:'catch',progress:pickup},ball,scale),hold);
      }
      if (taking || passing || shooting) {
        const guide=side!==pose.finishHand;
        const delay=(pose.pickupDelay ?? 0)*(passing ? 2 : 1.24);
        // The guide arm can be trailing a sprint stride when a pass
        // starts. Bring it around the ribs as the dribbling hand lifts.
        const trail=passing && side!==pose.hand && !guard && !pose.crossing && pickup==null;
        const secure=pose.dunk ? ease(-.27,-.015,pose.dunk.u) :
          ease(delay,delay+(trail ? .39 : passing ? .227 : guide ? .193 : .157),t);
        if (trail) {
          const gather=reach([side*.416,.34,height+.339],[-side*.489,.89,.147],
            [side*.94,-.36,.41],[side*.911,-.441,-.46],.708,.11);
          target=toward(target,gather,ease(0,.21,t)*(1-ease(.34,.58,t)));
        }
        const lower=pose.dunk ? ease(.251,.431,pose.dunk.after) : shooting ? (guide ? ease(.692,.876,t) :
          action==='layup' ? ease(.716,.957,t) : ease(.831,1,t)) : ease(.748,1,t);
        const grip = receiving ? ease(.0,.44,t)*(1-ease(.71,1,t)) :
          taking ? t : secure*(1-lower);
        let active = control(side,pose,ball,scale);
        if (action==='layup' && pose.runner<1) {
          active=toward(control(side,{...pose,action:'shoot'},ball,scale),active,pose.runner);
        }
        // On a running pass the guide hand waits in front of the
        // chest until the live hand has carried the ball across.
        const across=passing ? ease(.283,.596,-ball[0]*side)*
          (1-ease(.299,.567,ball[1]))*(1-ease(height,height+.388,ball[2])) : 0;
        target=toward(target,active,grip*(1-.63*across));
        // When a pass interrupts the crossover, wait on opposite
        // panels for the rising bounce. Keep the thumbs apart.
        if (passing && pose.crossing) {
          const gather=ease(.072,.203,t)*(1-ease(.249,.367,t));
          const gap=side*(target.wrist[0]-ball[0]);
          target.wrist[0]+=side*gather*max(0,.134-gap)*ease(.419,.219,abs(gap));
        }
      }
    }
  }
  let {wrist,fingers,normal,elbow:elbowHint,open,curl,grip}=target;
  if (pose.pelvis) wrist=clearPalm(pose,side,wrist,fingers,grip);
  // A reaching arm carries the clavicle with it. Relative wrist roll is
  // distributed down the radius and ulna, keeping the wrist cross section.
  const [a,b] = bones.armLength;
  const len = hypot(...delta(wrist,shoulder));
  const shrug = ease(height+.54,height+1.06,wrist[2]);
  const protract = ease(.46,.79,len);
  const direction = unit(delta(wrist,shoulder));
  // The scapula follows a one-handed extension beyond the set point.
  const lengthen=pose.dunk && side===pose.finishHand ?
    ease(.441,.785,pose.dunk.u)*(1-ease(.076,.29,pose.dunk.after)) : action==='layup' && side===pose.finishHand ?
    pose.runner*ease(.481,.602,t)*(1-ease(.644,.854,t))*pose.attack : 0;
  shoulder = add(add(shoulder,direction,.047*protract+.046*lengthen),pose.axes[2],.057*shrug);
  if (pose.dunk && side===pose.finishHand && grip) {
    // At the edge of a one-hand sweep let the shoulder blade advance
    // the final centimetres, instead of dropping the ball out of reach.
    const extra=clamp(len-.047*protract-.046*lengthen-a-b+.012,0,.027);
    shoulder=add(shoulder,direction,extra*grip);
  }
  const clavicle = add(shoulder,pose.axes[0],-side*(bones.shoulder-.024));
  write(bones['clavicle'+suffix],add(clavicle,pose.axes[2],.029),pose.axes);
  // A low stance brings the shoulder close to a high return dribble.
  // Keep the forearm behind that panel when the hand is outside the ribs.
  const outside=ease(.339,.535,side*wrist[0])*(1-ease(.04,.375,wrist[2]-shoulder[2]));
  const high=ease(-.508,-.066,wrist[2]-shoulder[2]);
  const overheadCatch=pose.spring && action==='rebound' ? ease(1.785,2.039,ball[2]) : 0;
  const clearance=mix(-.39,action==='rebound' ? .128 : .189,high)-.282*outside-.209*overheadCatch;
  // Time the release of the shoulder to the sweep, so a change of
  // wrist angle cannot throw the hand from behind the hip to the chest.
  const trail=pose.crossProgress;
  const backswing=pose.wrap || pose.legs ? pose.hand!==side ?
    ease(.084,.412,trail)*(1-ease(.646,.916,trail)) : pose.takeBack*(1-ease(.392,.781,trail)) :
    pose.dunk && side===pose.finishHand ?
    ease(.11,.386,pose.dunk.u)*(1-ease(.198,.346,pose.dunk.after)) : 0;
  wrist[1] = max(wrist[1],shoulder[1]+clearance-.595*backswing);
  const line = delta(wrist,shoulder);
  if (hypot(...line)>a+b-.004) wrist=add(shoulder,unit(line),a+b-.004);
  if (pose.ball && action!=='portrait') {
    // Open both thumbs on the follow-through, including a short
    // return pass where the ball is still between the hands.
    const peel=action==='pass' ? (pose.overhead ? .027 : .016)*ease(.6,.623,t) :
      action==='rebound' ? .006*ease(1.71,2.033,pose.ball[2]) : action==='idle' ? .012 : 0;
    ({wrist,fingers,normal}=rollOnBall(wrist,shoulder,a+b-.004,fingers,normal,pose.ball,scale,peel));
    // Keep the thumb open around the seam until the ball has cleared
    // the palm, including the final frame of a two-handed pass.
    const gap=hypot(...delta(wrist,pose.ball));
    grip=max(grip,1-ease(.185,.273,gap));
  }
  // Keep the outside of the elbow clear of the rib cage. As the wrist
  // rises through shoulder height the elbow comes forward under it. A
  // stationary rear-facing pole can reverse an entire arm near the face.
  const overhead = ease(-.27,.175,wrist[2]-shoulder[2]);
  elbowHint[1] = max(elbowHint[1],mix(-1.06,.23,overhead));
  if (backswing && pose.dunk) {
    // At full extension the elbow travels outside and above the lip.
    // Driving it forward like a jump shot would bisect the net.
    const drive=ease(.73,.942,pose.dunk.u);
    const pole=pose.dunk.long ? [side*.879,1,-.38] : [side*.309,-1,.263];
    elbowHint=blend(elbowHint,blend(pole,[side*.581,-.971,.487],drive),backswing);
  }
  if (pose.pelvis) elbowHint=armPole(pose,side,wrist,elbowHint,target.fold);
  if (pose.dunk && !pose.dunk.long && side===pose.finishHand) {
    const sweep=ease(-.04,.213,pose.dunk.u)*(1-ease(.609,.754,pose.dunk.u));
    elbowHint=blend(elbowHint,[side*.354,-1,.089],sweep);
  }
  const bent = bend(shoulder,wrist,a,b,elbowHint);
  let elbow = pose.leg ? clearElbow(bent,shoulder,wrist,pose.leg.knee,.153) : bent;
  if (pose.wrap || pose.legs || action==='rebound' || action==='idle' && pose.ball) {
    elbow=clearElbow(elbow,shoulder,wrist,pose.ball,.126/scale+(action==='rebound' ? .054 : .069));
  }
  const spread = unit(cross(fingers,normal)), forward = unit(fingers);
  const upper = delta(elbow,shoulder), lower = delta(wrist,elbow);
  const hinge = unit(cross(upper,lower)), out = unit(cross(lower,hinge));
  const roll = atan2(dot(spread,out),dot(spread,hinge)) - bones['restRoll'+suffix];
  const twist = atan2(sin(roll),cos(roll))*.82;
  const radial = add([cos(twist)*hinge[0],cos(twist)*hinge[1],cos(twist)*hinge[2]],out,sin(twist));
  write(bones['arm'+suffix], shoulder, [hinge,unit(cross(upper,hinge)),upper]);
  write(bones['forearm'+suffix], elbow, [hinge,out,lower]);
  write(bones['twist'+suffix], elbow, [radial,unit(cross(lower,radial)),lower]);
  articulate(write,bones,suffix,wrist,[spread,forward,cross(spread,forward)],curl,open,grip);
}

function portrait(write,bones,time,id,ball) {
  const profile = portraits[id];
  const {yaw,chin,look,shift} = profile;
  const rock = sin((1.71+id*.014)*time + id);
  const adjust = sin(.885*time+id*2.35);
  const height = 1.002-.221*abs(shift)+rock*.004;
  const pelvis = [shift+.011*adjust,-.028,height];
  const axes = basis(yaw+.019*rock,.06+.017*rock,-shift*.96+.013*adjust);
  const hips = basis(-yaw*.22,.012,-shift*.72);
  const feet = [-1,1].map(s=>footTarget({action:'portrait',profile},bones,s));
  balance(pelvis,hips,feet,bones);
  const glance = .068*sin(.85*time+id)+.052*Math.tanh(3.2*sin(1.09*time+1.6*id));
  const head = basis(look+glance,chin+.023*rock+.021*adjust,shift*.59+.014*sin(1.33*time+id));
  spine(write,bones,pelvis,hips,axes,head);
  const pose = {action:'portrait',progress:0,pump:0,speed:0,guard:false,
    stance:0,axes,lead:-1,height:pelvis[2],rock,profile};
  for (const side of [-1,1]) {
    const hip = add(pelvis,hips[0],.107*side);
    const shoulder = add(add(pelvis,axes[2],.524),axes[0],bones.shoulder*side);
    leg(write,bones,side,hip,feet[side<0 ? 0 : 1],pose);
    arm(write,bones,side,shoulder,pose,ball);
  }
}

function athlete(rig, palette, { ball, time = 0 }, player) {
  const { x, y, jump, motion } = player;
  const recovery = (player.action==='idle' || motion.rebound?.lowering) && motion.rebound;
  const action = recovery ? 'rebound' : player.action;
  const t = recovery ? recovery.grip : player.progress;
  const { driftX:vx, driftY:vy } = motion;
  const angle = action==='portrait' ? player.angle : motion.heading;
  const bones = rig.players[player.id];
  const scale = bones.scale;
  const write = writer(rig,palette,[x,y,jump ?? 0],angle,scale);
  const c = cos(angle), s = sin(angle);
  const stride = motion.phase;
  const across = (c*vx-s*vy)/5;
  const forward = (s*vx+c*vy)/5;
  const accel = clamp((c*motion.ax-s*motion.ay)/24,-1,1);
  const thrust = clamp((s*motion.ax+c*motion.ay)/24,-1,1);
  const actualBall = [((ball.x-x)*c-(ball.y-y)*s)/scale,
    ((ball.x-x)*s+(ball.y-y)*c)/scale,(ball.z-jump)/scale];
  const localBall=recovery ? recovery.local : actualBall;
  if (action==='portrait') return portrait(write,bones,time,player.id,localBall);
  const shooting = action === 'shoot' || action === 'layup' || action==='dunk';
  let dunk=null;
  if (action==='dunk') {
    const {release,set,long,lift}=player.form;
    const after=t<=.6 ? (t/.6-1)*release : (t-.6)/.4*(lift+player.airtime-release);
    const basket=[(-x*c-(rim.y-y)*s)/scale,(-x*s+(rim.y-y)*c)/scale,(rim.z-jump)/scale];
    dunk={after,u:min(1,1+after/(release-set)),basket,long};
  }
  const runner = action==='layup' ? ease(player.layupAt,player.layupAt+.124,t) : 0;
  const guard = player.team === 'defense';
  const defending=motion.defending ?? Number(guard);
  const hand = player.hand === -1 ? -1 : 1;
  const crossing = action === 'cross';
  const dribbling = crossing || action === 'dribble';
  const throwing = shooting || action==='pass';
  const entry = throwing ? player.crossEntry : null;
  const pickup = (throwing || crossing) ? player.catchEntry : null;
  const catchAge = t+(entry?.progress ?? 0);
  const settling = pickup!=null ? (1-ease(.55,1,pickup))*(1-ease(.0,.235,catchAge)) : 0;
  const stance = dribbling ? 1-settling : throwing && !guard ? 1-ease(.722,1,t)-settling :
    action==='catch' ? ease(.55,1,t) : 0;
  const trailer = player.id === 4;
  const lead = trailer || player.id === 22 ? 1 : -1;
  const rise = ease(0,player.spring ? .13 : .237,jump);
  const speed = clamp(hypot(vx,vy)/3.4) * (1-rise);
  const pump = speed*motion.counter*clamp(abs(forward)*1.25,0,1);
  const set = shooting ? player.form.lift*.6/(dunk ? player.form.release : .485) : 0;
  const dip = shooting ? ease(0,set*.59,t)*(1-ease(set*.59,set*1.04,t)) :
    action==='contest' ? ease(0,.128,t)*(1-ease(.128,.25,t)) : 0;
  const extension = shooting ? ease(.602*set,set*1.103,t)*(1-ease(.703,.921,t)) :
    action==='contest' ? ease(.139,.294,t)*(1-ease(.70,.927,t)) : 0;
  const high=action==='pass' && player.overhead ? ease(.181,.531,t)*(1-ease(.656,.966,t)) : 0;
  const stand = max(rise,extension,.878*high);
  const absorb = ease(0,.084,motion.landed)*(1-ease(.084,.287,motion.landed));
  const rock = sin(time*(2.76 + .07*(player.id%5)) + player.id);
  const carry = throwing && !guard ? (1-ease(0,.35,t))*(1-settling) : stance;
  const tight = carry*(player.tight ?? 0);
  const bounce = carry*clamp((localBall[2]*scale-.57)/.45,-1,1);
  // Keep the exact pose where a pass or shot cut a crossover short. Blend
  // the shoulders back to square as the hands close around the ball.
  const crossProgress = crossing ? t : entry?.progress ?? 0;
  const originHand = entry?.hand ?? hand;
  const influence = crossing ? 1 : entry ? 1-ease(0,.27,t) : 0;
  const move=entry?.move ?? player.move;
  const sameHand=move==='hesi' || move==='inout';
  const takeBack=move==='wrap' ? ease(max(player.moveAt,player.moveStart-.194),player.moveStart,time) : 0;
  const hesitation=move==='hesi' ? influence*ease(0,.141,time-player.moveAt)*(1-ease(.03,.46,crossProgress)) : 0;
  // The head starts looking through the new lane ahead of the ball.
  // Let the ribs follow over a longer arc than the wrist transfer.
  const transfer = sameHand ? 0 : ease(.145,.912,crossProgress);
  const carrySide = mix(hand,originHand*(1 - 2*transfer),influence);
  const fake = influence*originHand*(move==='inout' ? -1 : move==='hesi' ? .25 : 1)*(ease(0,.222,crossProgress) -
    2*ease(.155,.827,crossProgress) + ease(.75,1,crossProgress));
  const stroke = player.stroke;
  // Shoulder compression trails the push, while the hips prepare to move
  // again before the ball has risen all the way back into the hand.
  const beat = stroke ? stroke.down ? stroke.u : 2-stroke.u : 0;
  const pound = carry*ease(.08,.774,beat)*(1-ease(.774,1.81,beat));
  const planted = (1-speed)*(1-stand);
  const support = motion.loadLeg*(1-stand);
  const link=(motion.link ?? 0)*carry;
  const nextLeg=(motion.nextLeg ?? 0)*carry;
  const brake = abs(support);
  const push = motion.push*(1-stand);
  const breathe = .008*rock+.014*bounce-.044*pound+.069*hesitation;
  const base = mix(mix(.915,.831,stance),trailer ? .841 : .815,defending);
  const running = .897+.029*sin(stride*2-.38)+.031*forward-.087*abs(across);
  const board = action==='rebound' ? t : 0;
  const scoop = board*ease(0,.62,1.187-localBall[2]);
  const crouch = board*ease(0,.506,.629-localBall[2]);
  const straighten = board*ease(1.095,1.53,localBall[2])*ease(0,.29,.581-localBall[1]);
  const load=shooting ? player.form.speed : 0;
  const inside=carry*(motion.inside ?? 0);
  const low=abs(inside);
  // Turn the near shoulder ahead of the chest and take the next
  // stride under it. A defender on the live side gets a tighter arm.
  const shield=carry*(motion.shield ?? 0);
  const edge=shield*(1-.58*ease(-.39,.5,carrySide*shield));
  const squeeze=abs(edge);
  const chase=(motion.chase ?? 0)*(1-stand);
  const sit=(motion.slide ?? 0)*(1-stand);
  const brace=(motion.brace ?? 0)*(1-stand);
  const check=(motion.dive ?? 0)*motion.glance*(1-stand);
  const lunge=(motion.bite ?? 0)*(1-stand);
  const look=(motion.trail ?? 0)*motion.glance*(1-stand);
  const seal=(motion.seal ?? 0)*(1-stand)*(1-board);
  const lock=(motion.lock ?? 0)*(1-stand)*(1-board);
  const braceSide=lock*(motion.feel ?? 0);
  const hit=(motion.impact ?? 0)*seal;
  const chaseBall=(motion.break ?? 0)*(1-board)*(1-stand);
  const stopped=(motion.post?.w ?? 0)*(1-board)*(1-stand);
  const height = mix(mix(base+breathe,running,speed),1.011,stand)-.076*link-seal*mix(.123,.046,defending)-.058*hit-.032*stopped-.046*chaseBall-.048*sit-.031*abs(lunge)-.084*brace
    - (.077+.049*load)*dip - .062*low - .036*squeeze - .035*abs(fake) - .081*brake - .042*tight - .088*absorb - .171*scoop - .09*crouch;
  const shift = -.034*braceSide+.053*nextLeg+.074*lunge+(lead*.029+.021*rock-.023*carrySide*bounce)*planted+.067*fake+.093*support
    +.038*carrySide*planted*pound+(shooting ? .05*player.form.first*dip : 0);
  const setback = mix(-.13-.023*defending-.024*brace,-.058,speed);
  const pelvis = [shift+sin(stride)*speed*.03-.031*accel-.037*inside+.034*edge,
    mix(setback,-.003,stand)-.025*link-.061*seal-.064*lock+.057*chaseBall-.026*thrust-.042*brake,height];
  const stretch=runner*ease(.265,.595,t)*(1-ease(.629,.882,t));
  const sway = shooting ? (.054+.052*load)*(1-runner) : 0;
  const lean = mix(.093*hit+.079*stopped+.088*chaseBall+.043*squeeze+.071*link+.049*brace-.154*hesitation+.089*abs(lunge)-.057*(motion.high ?? 0)+.23+.087*defending+.134*carry+.123*forward+.138*dip+
    .122*thrust+.136*low+.087*pound+.078*tight+.115*brake+.072*push+.103*absorb+.34*scoop+.439*crouch-.145*straighten,
    .035+.061*runner-.121*stretch-sway*ease(.315,.626,t),stand);
  const twist = .172*braceSide-.183*edge-.087*chase+.083*nextLeg+.237*check+.259*look-.262*lunge+.133*pump-.249*inside+planted*(1-brace)*mix(-lead*(.152+.041*rock),carrySide*(.277+.049*rock),carry)
    + .179*tight*carrySide - .128*carrySide*pound + .128*fake + .091*carrySide*carry*speed + .14*across - .113*support
    - (shooting ? player.finishHand*((.101+.103*runner+.142*stretch)*stand+.129*dip) : 0);
  const roll = .072*braceSide+.138*edge+.064*chase+.074*nextLeg+.145*lunge+planted*mix(carrySide*carry*(.094-.027*bounce),lead*.075,defending)
    + .036*pump+.178*inside+.084*carrySide*pound+.103*fake+.157*accel+.073*across-.101*support*push
    - (shooting ? player.finishHand*(.058+.042*runner+.09*stretch)*stand : 0);
  const wind=dunk ? ease(.132,.67,dunk.u)*(1-ease(.68,.982,dunk.u)) : 0;
  const slam=dunk ? ease(.713,.995,dunk.u)*(1-ease(.124,.359,dunk.after)) : 0;
  const spin=dunk ? player.finishHand*((dunk.long ? .397 : .538)*wind-.279*slam) : 0;
  const axes = basis(twist+spin,lean-.154*wind+.155*slam,
    roll+(dunk ? player.finishHand*(.037*wind-.113*slam) : 0));
  const hips = basis(twist*-.32-.054*pump+.139*support-.129*edge,lean*.14,-roll*.28+.058*speed*sin(stride));
  const feet = [-1,1].map(side=>footTarget(player,bones,side,angle,rise));
  clearShoes(feet);
  const supportLeg=motion.slide!==undefined || motion.handle;
  balance(pelvis,hips,feet,bones,supportLeg ? max(sit,.61*(1-stand)) : 0);
  const back = add(pelvis,axes[2],.524);
  const headTurn = motion.glance+.033*rock;
  const tilt = motion.tilt - stand*.125;
  const skull=spine(write,bones,pelvis,hips,axes,basis(headTurn,tilt));
  const pose = { axes, skull, pelvis, action, dunk, progress:t, pump, speed, guard, height:pelvis[2], lead, stance, trailer, rock,
    motion, seal, shield, spring:player.spring, defending, tight, forward, across, pickup, catchAge, stroke, runner, pickupDelay:player.pickupDelay,
    ball:actualBall, attack:player.form?.attack ?? 0,
    vertical:player.challenge?.vertical,inside:player.form?.inside, feed:player.feed ?? 0, overhead:player.overhead, sling:player.sling ?? 0, blockHand:player.challenge?.hand ?? lead,
    beat:sin(4.7*time+player.id*.71), finishHand:player.finishHand ?? 1, releaseAt:player.releaseAt,
    receiveAt:[.5*sin(player.angle-angle),.5*cos(player.angle-angle),1.36],
    hand:originHand, sameHand, takeBack, wrap:move==='wrap', legs:move==='legs', crossing:crossing || Boolean(entry), crossProgress };
  for (const side of [-1,1]) {
    const hip = add(pelvis, hips[0], .107*side);
    pose.leg=leg(write,bones,side,hip,feet[side<0 ? 0 : 1],pose);
    arm(write,bones,side,add(back,axes[0],bones.shoulder*side),pose,localBall);
  }
}

// A blink, small mouth opening and gaze offsets in eye UV space. All are
// functions of the sampled pose so scrubbing never advances a second clock.
export function expression(p,time) {
  const cycle = 3.18 + .19*(p.id%7);
  const t = (time + 1.79 + p.id*.467)%cycle;
  const blink = ease(.02,.086,t)*(1-ease(.089,.206,t));
  const effort = clamp(hypot(p.vx,p.vy)/5);
  const breath = (.5+.5*sin(time*2.15+p.id*1.1));
  const mouth = .06+.14*breath + effort*(.32+.34*breath);
  const portrait = p.action==='portrait';
  const saccade = Math.tanh(8*sin(1.09*time+1.6*p.id+.21));
  const glance = .018*saccade+.013*sin(time*1.64+p.id)+(portrait ? 0 : -.047*p.motion.glance);
  const vertical = portrait ? -.019+.014*sin(time*.93+p.id) : -.064*p.motion.tilt;
  return [blink,portrait ? .38*mouth : mouth,glance,vertical];
}

export function animate(rig, state) {
  const palette = new Float32Array(rig.bind.length*16);
  palette[0] = palette[5] = palette[10] = palette[15] = 1;
  for (const player of state.players) athlete(rig,palette,state,player);
  const {x,y,z,spin,rotation} = state.ball;
  let axes;
  if (rotation) {
    const [i,j,k,w]=rotation;
    axes = [[1-2*(j*j+k*k),2*(i*j+k*w),2*(i*k-j*w)],
      [2*(i*j-k*w),1-2*(i*i+k*k),2*(j*k+i*w)],
      [2*(i*k+j*w),2*(j*k-i*w),1-2*(i*i+j*j)]];
  } else axes=basis(0,spin);
  writer(rig,palette,[x,y,z],0,1)(rig.ball,[0,0,0],axes);
  return palette;
}

export function openingPose(rig) {
  const state = createGame();
  state.ball = {x:.9025,y:-4.5913,z:.933,spin:0};
  return animate(rig,state);
}
