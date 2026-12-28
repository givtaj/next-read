// Skill-based arcade play and continuous practice. The fixed-position EV comparison
// is a different exercise. Nothing in this simulation samples its probabilities.
import { possession } from './possession.mjs';
import { createChart, recordAttempt } from './practice.mjs';
import { createMatch, controlled, controls, handsUp, beyondArc, checkBall, takeBall, scoreAttempt, stoppedAtRim } from './pickup.mjs';
import { attack, chaseMiss } from './pickup-ai.mjs';
import { footwork, stance, scaleOf } from './motion.mjs';
import { liveSide, separate, clearSteps, challenge, contestRoom, shadeLane, boxOut } from './contact.mjs';
import { readFloor, guardBall } from './defense.mjs';
import { readOffense, leadPass, highPass, turnCorner } from './offense.mjs';
export { callPlay } from './offense.mjs';
import { gravity, radius, hand, place, spin, dribble, pickup, collect,
  limitTravel, prepareCross, switchHands } from './ball.mjs';

import { finishes, rim as hoop, canDunk, prepareDunk, jumpDunk, dunkBall, dunkFlight } from './dunk.mjs';

const glass = -1.237-radius;
// Ball-centre limits at the padded edges and top of the backboard.
const pad = {front:-1.302-radius, back:-1.109+radius, side:.96+radius, top:4.067+radius};
const chargeSeconds = .8;
const passWindup = .189;
const releaseTime = .485;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const mix = (a, b, t) => a + (b - a) * t;
const ease = t => { t=clamp(t,0,1); return t*t*(3-2*t); };
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const bearing = (a, b) => Math.atan2(b.x - a.x, b.y - a.y);
const assignment = { 4: 7, 15: 22, 32: 11 };
// Give the ball handler room to size up the on-ball defender and see both
// outlets in free play. Timed attempts always use the solver's exact setup.
const arc = {7:[-.65,-8.89],11:[-5.67,-3.3],22:[5.53,-3.92],
  4:[-.06,-7.03],15:[3.99,-3.33],32:[-3.98,-2.62]};
// Optional close start for practice. The two other attackers retain
// their normal wing spacing and their defenders follow the assignment.
const block = {7:[-.78,-3.69],4:[.658,-3.324]};
const firstStepDelay = {11:1.55,22:2.1,15:1.4,32:3.1};
const paintPower = { strong: 1.25, weak: .55, uncertain: .9 };
const player = (g, id = g.owner) => g.players.find(p => p.id === id);

export function createGame(trait = 'strong', { mode, practice = mode==='3x3', finisher = null, duel, bots } = {}) {
  if (!Object.hasOwn(paintPower, trait)) throw new RangeError('Unknown rim protection');
  if (duel!==undefined && mode!=='1x1') throw new RangeError('Lineups are for 1×1');
  const match=mode && mode!=='play' && mode!=='3x3' ? createMatch(mode,duel,bots) : null;
  if (bots!==undefined && !match) throw new RangeError('Friend rooms require a pickup game');
  if (match && practice) throw new RangeError('Choose practice or a match');
  if (finisher!==null && (!practice || ![7,11,22].includes(finisher))) {
    throw new RangeError('Choose an offensive player for 3×3 dunk practice');
  }
  const game = {
    chart: practice ? createChart() : null,
    practice: practice ? { shots:0, made:0 } : null,
    match, finisher, trait, time:0, passes:0, bounces:0, crosses:0,
  };
  startPossession(game,match?.ids[0] ?? finisher ?? 7);
  return game;
}

function startPossession(game,owner) {
  const {practice,match,finisher}=game;
  const {players,clock}=possession(game.trait);
  Object.assign(game,{
    players:match ? players.filter(p=>match.ids.includes(p.id)) : players,
    owner, dunk:null, rimAt:undefined, clock:practice || match ? null : clock, phase:'live',
    ball:{spin:0}, flight:null, board:null, meter:0, timing:'', points:0,
    result:'', detail:'', dribble:0, pound:null, lastPass:-10, lastCatch:null,
    cross:null, handleVelocity:null, layup:false, released:false,
  });
  const guard=Number(Object.keys(assignment).find(id=>assignment[id]===owner));
  for (const p of game.players) {
    const slot=p.id===owner ? 7 : p.id===7 ? owner :
      p.id===guard ? 4 : p.id===4 ? guard : p.id;
    const start=finisher ? block[slot] ?? arc[slot] : arc[slot];
    const [x,y] = practice ? start : [(p.x-400)/50,(22-p.y)/50];
    if (match) p.club=p.team;
    Object.assign(p, {
      x, y, vx: 0, vy: 0,
      stride: 0, jump: 0, action: 'idle', progress: 0, hand: 1, nextCross: 0,
    });
  }
  if (match) checkBall(game,owner);
  const handler = player(game);
  for (const p of game.players) p.angle = bearing(p, p === handler ? hoop : handler);
  handler.action = 'dribble';
  place(game.ball, hand(handler, .44, .36, 1.02));
  for (const p of game.players) p.motion = stance(p,game);
  shotWindow(game);
}

export function targets(g) {
  return g.players.filter(p => p.team === 'offense' && p.id !== g.owner)
    .sort((a, b) => a.x - b.x).map(p => p.id);
}

// Roughly 100–240 ms of good timing. Closing down a shooter shrinks the
// window, but never changes its center. The arc and corners match art/court.py.
function shotWindow(g) {
  const p = player(g);
  g.range = distance(p, hoop);
  const deep=beyondArc(p,g.range);
  g.shotValue = (deep ? 3 : 2) - (g.match ? 1 : 0);
  if (g.match?.clear && deep && g.phase==='live') g.match.clear=false;
  g.coverage = 0;
  for (const d of g.players) {
    if (d.team !== 'defense') continue;
    const front = Math.cos(bearing(p, d) - bearing(p, hoop));
    const pressure = clamp((2.35-distance(p, d))/1.55, 0, 1) * (.78+.22*front);
    const help = d.id === 32 && g.range < 4.5;
    // The board's comparison switch never changes the pickup matchup.
    const power = help ? paintPower[g.match ? 'strong' : g.trait] : 1;
    // A closeout that reaches the shooter late in the gather has less time
    // to get a hand up by the normal release, even at the same final distance.
    const delay = g.phase==='gather' ? (d.contestAt ?? g.time)-g.start : 0;
    const contest = 1-.56*clamp((delay-.16)/.22,0,1);
    g.coverage = Math.max(g.coverage, Math.min(1, pressure*power*contest));
  }
  const rangeBonus = g.match && p.id===11 && deep ? .019 : 0;
  const halfWidth = clamp(.165 - g.range*.008 - g.coverage*.068 + rangeBonus, .06, .15);
  g.sweet = [.62 - halfWidth, .62 + halfWidth];
}

// A second tap can queue exactly one return cross, never a repeating chain.
export const handles=['cross','double','hesi','inout','snatch','wrap','legs'];

// Once the bounce is on the way up, one follow-up can be called early.
// A shot or pass always takes priority. There is no queue across possessions.
export function canHandle(g,move,id=g.match?.human) {
  if (g.phase!=='live' || !handles.includes(move) ||
      g.match && (g.owner!==id || !controlled(g.match,id) || g.match.free)) return false;
  const p=player(g), c=g.cross;
  if (!c) return g.time>=p.nextCross;
  if (c.again || c.next || c.after) return false;
  if (move==='double') return c.move==='cross';
  return p.progress>=.48 && c.move!==move;
}

export function crossover(g,move='cross',id=g.match?.human) {
  if (!canHandle(g,move,id)) return false;
  if (!g.cross) return crossBall(g,move);
  if (move==='double') g.cross.again=true;
  else g.cross.next=move;
  return true;
}

function crossBall(g,move='cross',second=false,linked=second) {
  const p = player(g);
  if (g.phase!=='live' || g.cross || !second && g.time<p.nextCross) return false;
  const angle = bearing(p,hoop);
  p.catchEntry = p.action==='catch' ? p.progress : null;
  const same=move==='inout' || move==='hesi';
  const plan=prepareCross(g,p,linked);
  if (move==='double') plan.duration=second ? .344 : .334;
  if (move==='hesi') {
    // Let the rising bounce hang high outside the hip before punching it down.
    plan.top.height=Math.max(plan.top.height,1.116);
    plan.gather+=.154;
    plan.start+=.154;
    plan.duration=.453;
  }
  if (move==='wrap') {
    // A longer first touch gets the ball outside the hip before the
    // driving hand pushes behind both heels to the receiving hand.
    Object.assign(plan.top,{width:.621,lead:.019,height:.946});
    plan.start+=.133;
    plan.gather+=.133;
    plan.duration=.516;
  }
  if (move==='legs') {
    // The back foot takes the brake, the other foot steps forward,
    // then the ball goes under the lead thigh. Allow a full-speed
    // runner time to get his weight over both shoes.
    Object.assign(plan.top,{width:.573,lead:.474,height:.893});
    plan.gather=Math.max(plan.gather,.187+.023*Math.hypot(p.vx,p.vy));
    plan.start=g.time+plan.gather;
    plan.duration=.461;
  }
  if (move==='inout') plan.duration=.394;
  if (move==='snatch') plan.duration=.423;
  g.cross = {angle,...plan,move,same,again:move==='double' && !second,second,linked};
  p.move=move;
  p.moveAt=g.time;
  p.moveStart=plan.start;
  p.progress = 0;
  p.action = 'cross';
  p.nextCross = move==='cross' ? g.time+.66 : plan.start+plan.duration+(same ? .065 : .105);
  return true;
}

function finishCross(g, p) {
  if (!g.cross.same && p.progress>=.48) {
    p.hand *= -1;
    g.crosses++;
  }
  g.cross = null;
  g.pound = null;
  g.dribble = 0;
  p.move = null;
  p.progress = 0;
  p.action = 'dribble';
}

function windup(g, phase, action) {
  const p = player(g);
  if (!g.cross) p.catchEntry = p.action==='catch' ? p.progress : null;
  p.crossEntry = g.cross ? {hand:p.hand, progress:p.progress,move:g.cross.move} : null;
  g.from = pickup(g,p);
  p.pickupDelay=g.from.fall;
  if (g.cross) finishCross(g,p);
  g.pound = null;
  g.phase = phase;
  g.start = g.time;
  p.action = action;
  p.progress = 0;
}

// Either finish is an explicit choice. A tap outside the paint cannot
// commit a jumper, change the dribble hand or interrupt a pass.
export function dunk(g, style, id=g.match?.human) {
  if (g.match && (g.owner!==id || !controlled(g.match,id))) return false;
  return startDunk(g,style);
}

// A shot, pass or finish can start as soon as the ball clears the body.
const protectedSwitch=g=>g.cross?.move==='wrap' || g.cross?.move==='legs';

function startDunk(g,style) {
  if (!finishes.includes(style) || !canDunk(g,g.owner) || g.cross?.after) return false;
  if (protectedSwitch(g) || g.cross?.move==='inout') {
    g.cross.after={type:'dunk',style};
    return true;
  }
  windup(g,'gather','dunk');
  prepareDunk(g,player(g),style);
  return true;
}

export function pass(g, targetId) {
  if (g.phase !== 'live' || !targets(g).includes(targetId) || g.cross?.after) return false;
  if (protectedSwitch(g)) {
    g.cross.after={type:'pass',targetId};
    return true;
  }
  windup(g, 'pass', 'pass');
  g.receiver = targetId;
  const p = player(g), turn = bearing(p,player(g,targetId))-p.angle;
  // A low pickup has farther to travel before the two-hand push.
  // Let the turn overlap the gather instead of making both costs additive.
  const floor=g.from.fall ? radius : g.from.z;
  const run=ease(Math.hypot(p.vx,p.vy)/4.32);
  const recover=passWindup+(.034+.09*run)*ease((1.06-floor)/.91);
  g.windup=g.from.fall+Math.max(recover,Math.abs(Math.atan2(Math.sin(turn),Math.cos(turn)))/11);
  // The baseline leaves little room for a guard and a pass to cross.
  // Pivot outside the pressure and push from the free shoulder.
  if (g.practice && highPass(g,p,player(g,targetId))) {
    p.overhead=true;
    g.windup+=.123;
  } else if (g.practice && g.play?.id===targetId && p.y> -1.42) {
    const guard=g.players.find(q=>assignment[q.id]===p.id);
    const line=bearing(p,player(g,targetId));
    const gap=distance(p,guard);
    const square=Math.cos(bearing(p,guard)-line);
    const baseline=ease((p.y+.103*p.vy+1.42)/.76);
    const tight=ease((2.29-gap)/.734)*ease((square-.54)/.378);
    p.sling=-Math.sign(Math.sin(line))*tight*baseline*ease((Math.abs(Math.sin(line))-.425)/.33);
    g.windup+=.068*Math.abs(p.sling);
  }
  return true;
}

// Accept a finish as soon as the pass is called, even while the passer
// is picking up the dribble. Releasing before the catch cancels it.
// The shot meter starts only when the receiver has possession.
export function incoming(g) {
  return !!g.practice && (g.cross?.after?.type==='pass' || g.phase==='pass' || g.phase==='return' && !!g.flight);
}

export function shoot(g, down, id=g.match?.human) {
  if (g.match) {
    if (g.phase==='over' || !controlled(g.match,id)) return false;
    if (g.owner!==id) {
      if (g.match.free) return false;
      if (down && g.phase!=='live' && g.phase!=='gather') return false;
      if (g.match.seats) g.match.raised[id]=down;
      else g.match.hands=down;
      return true;
    }
    if (g.match.clear) return false;
  }
  return shootBall(g,down);
}

function shootBall(g,down) {
  if (incoming(g)) {
    g.shootOnCatch = down;
    return true;
  }
  // Charge immediately and hold the release until the catch.
  if (g.phase==='live' && protectedSwitch(g)) {
    const plan=g.cross.after;
    if (down && !plan) {
      g.cross.after={type:'shot',pressed:g.time};
      g.meter=0;
      g.released=false;
      return true;
    }
    if (!down && plan?.type==='shot') {
      g.released=true;
      return true;
    }
    return false;
  }
  if (down && g.phase === 'live') {
    windup(g, 'gather', 'shoot');
    g.chargeStart=g.start;
    g.layup = false;
    // Choose the available finish at the start of the gather. A player's
    // momentum can carry him back across the line before the button comes up.
    g.atRim = g.range<=1.65;
    const p = player(g);
    p.finishHand = g.atRim ? p.hand : 1;
    // Keep some of the drive through a finish. A pull-up brakes much harder.
    const angle = bearing(p,hoop);
    const drive = p.vx*Math.sin(angle)+p.vy*Math.cos(angle);
    const carry = g.atRim ? Math.min(1.29,Math.max(0,g.range-.65)*1.38) : 0;
    const run = carry*clamp(drive/3.6,0,1);
    const side=p.vx*Math.cos(angle)-p.vy*Math.sin(angle);
    const speed=clamp(Math.hypot(p.vx,p.vy)/6.65,0,1);
    const lift=.192+.024*speed+.248*g.from.fall;
    // Gather towards open court on the short baseline. A modest fade
    // opens the shooting lane beside the backboard.
    const arrival=Math.min(baseline(p.x),p.y+.127*Math.max(0,p.vy));
    const fade=ease((arrival+1.618)/.84)*ease((4.64-Math.abs(p.x+.124*p.vx))/2.58);
    const stopFade=1.29+.172*Math.max(0,p.vy);
    const x=.058*p.vx+run*Math.sin(angle);
    // Round a baseline drive back into the lane. The last plant sends
    // the player along the court side of the glass, keeping the shooting
    // shoulder outside and leaving a clear line of sight to the rim.
    const wrap=(g.practice || g.match) && g.atRim ?
      ease((Math.abs(p.x)-.39)/.73)*ease((-Math.sign(p.x)*p.vx-.74)/2.47) : 0;
    const drift=.058*p.vy+run*Math.cos(angle)-stopFade*fade;
    const arc=Math.max(-2.866,(-2.522-p.y-.073*p.vy)/.412);
    const y=mix(drift,Math.min(arc,drift),wrap);
    g.takeoff={x,y,lift};
    p.airtime=0;
    // Choose the gather feet from the entry velocity. Off a pass the feet
    // turn to the rim together. A pull-up steps inside, then squares up.
    const stop=Math.min(lift,Math.hypot(p.vx-x,p.vy-y)/33);
    const bx=p.x+x*lift+(p.vx-x)*stop*.5, by=p.y+y*lift+(p.vy-y)*stop*.5;
    // Anticipate where the shoulder will be when the ball clears the
    // underside of the board. Turn a baseline finish out around the pad.
    const endX=bx+x*(releaseTime-lift);
    const launchY=wrap ? Math.min(by,baseline(bx)) : by;
    const endY=Math.min(baseline(endX),launchY+y*(releaseTime-lift));
    p.openAngle=null;
    // A hard pull-up can start outside tap range and still land under
    // the basket. Use the same clearance without changing shot selection.
    const inside=g.atRim || Math.hypot(endX,endY-hoop.y)<1.86;
    if (inside) clearBoard(p,endX,endY);
    const face=finishAngle(p,bearing({x:bx,y:launchY},hoop));
    const low=g.from.fall ? 1 : ease((.855-g.from.z)/.61);
    // A low pickup, particularly from the off hand, needs more time to
    // clear the lead knee. Let the lift overlap the end of that gather.
    const pocket=.156+1.12*g.from.fall+low*(p.hand===p.finishHand ? .031 : .054);
    // A drive from the lane gets a longer last stride and a high extension.
    // From directly under the rim keep the release outside the net.
    const attack=g.atRim ? ease((drive+.46)/4.78)*ease((g.range-.43)/.94) : 0;
    p.form={inside,range:g.range,attack,speed,side:side/6.65,drive:drive/6.65,lift,pocket,
      first:g.atRim ? p.finishHand : side<-.9 ? 1 : -1,
      angle:face,bx,by:launchY};
    g.released = false;
    return true;
  }
  if (!down && g.phase === 'gather' && !g.released) {
    g.released = true;
    g.layup = g.atRim && g.meter < .32;
    if (g.layup) {
      const p=player(g);
      p.action='layup';
      p.layupAt=p.progress;
    }
    if (g.meter >= .25 && !g.layup && g.time-g.start>=.2-1e-9) launch(g);
    return true;
  }
  return false;
}

function steer(p, vx, vy, dt, acceleration=25) {
  const dx = vx-p.vx, dy = vy-p.vy;
  const change = Math.hypot(dx,dy);
  const limit = Math.min(1, acceleration*dt / (change || 1));
  // The intent is available before the old velocity is gone. Give the
  // recovering shoe time to get out in front of the centre of mass.
  const braking = change>1 ? -(p.vx*dx+p.vy*dy)/change : 0;
  p.brake = braking>1.8 && change>2.15 ?
    {x:-dx/change,y:-dy/change,speed:braking,stop:Math.min(braking,change)/acceleration} : null;
  p.vx += dx*limit;
  p.vy += dy*limit;
  p.x += p.vx*dt;
  p.y += p.vy*dt;
  p.stride += Math.hypot(p.vx, p.vy)*dt*2.24;
}

function chase(p, x, y, speed, dt, acceleration) {
  const dx = x-p.x, dy = y-p.y;
  const k = Math.min(5, speed / (Math.hypot(dx,dy) || 1));
  steer(p, dx*k, dy*k, dt, acceleration);
}

// The timed read keeps the original two outlets. In continuous practice
// the two teammates have already read the same snapshot of the defense.
function space(g, p, handler, dt) {
  if (g.practice) {
    const r=p.route;
    if (r.role==='screen') steer(p,0,0,dt);
    else slide(g,p,handler,r.x,r.y,r.pace,dt,r.cut ? 21 : 22.6);
    return;
  }
  if (p.id === 7) {
    const cut = g.time-g.lastPass < 1.3;
    chase(p, cut ? 1.15 : (handler.x < 0 ? 2 : -2), cut ? -2.7 : -8.8, 4.7, dt);
  } else if (p.id === 11) {
    chase(p, -6.79, handler.x < -4 ? -6.3 : -2.16, 3.3, dt);
  } else {
    chase(p, handler.x > 3 ? 6.75 : 5.3, handler.x > 3 ? -2.45 : -8.9, 3.6, dt);
  }
}

// A beaten guard drops a step and opens a hip alongside the drive.
// Aim outside the live hand, and yield a little earlier on a switch.
// Anticipate one shuffle. The same acceleration limit still applies.
function slide(g,p,h,x,y,pace,dt,accel) {
  if (g.phase!=='live' || distance(p,h)>3.15) return chase(p,x,y,pace,dt,accel);
  const c=Math.cos(h.angle),s=Math.sin(h.angle);
  const side=liveSide(g,h);
  const forward=g.cross ? .551 : .485;
  const dx=p.x-h.x-.293*side*c-forward*s,dy=p.y-h.y+.293*side*s-forward*c;
  const d=Math.hypot(dx,dy) || .01;
  const close=(dx*(h.vx-p.vx)+dy*(h.vy-p.vy))/d;
  const gap=d-.147*Math.max(0,close);
  // A cutter needs a wider berth than a defender. Clear his trailing
  // foot before crossing the path of a low bounce.
  const buffer=p.team==='offense' ? .314 : 0;
  const risk=ease((1.233+buffer-gap)/.417);
  if (!risk) return chase(p,x,y,pace,dt,accel);
  const k=Math.min(5,pace/(Math.hypot(x-p.x,y-p.y)||1));
  let vx=k*(x-p.x),vy=k*(y-p.y);
  // Carry momentum on the tangent as the ball passes the near knee.
  const force=(dx*(h.vx-vx)+dy*(h.vy-vy))/d;
  const turn=risk*clamp(force+(.948+buffer-d)*9,0,9.3);
  vx+=turn*dx/d;
  vy+=turn*dy/d;
  const limit=Math.max(1,Math.hypot(vx,vy)/5.53);
  steer(p,vx/limit,vy/limit,dt,accel);
}

function defend(g, p, handler, dt) {
  // Plant for a contest. A jumping defender cannot keep sliding sideways
  // toward a shooter who has already changed direction.
  if (p.contestAt!==undefined) {
    steer(p,0,0,dt);
    return;
  }
  const {x,y,velocity,pace,accel}=p.defense;
  if (velocity) steer(p,velocity.x,velocity.y,dt,accel);
  else slide(g,p,handler,x,y,pace,dt,accel);
}

// Keep the initial choice of a regular or reverse finish. As a late hold
// carries the shooter farther, open the outside shoulder a little more.
function clearBoard(p,x,y) {
  if (y<=-2.134) return;
  const bound=Math.acos(clamp((-1.471-y)/(.64*scaleOf[p.id]),-1,1));
  const reverse=p.openAngle?.reverse ?? (x*p.finishHand>1.16);
  const limit=reverse ? -bound-.807 : bound-.766;
  if (!p.openAngle || (reverse ? limit<p.openAngle.limit : limit>p.openAngle.limit)) {
    p.openAngle={reverse,limit};
  }
}

function finishAngle(p,angle) {
  if (!p.openAngle) return angle;
  const {limit,reverse}=p.openAngle;
  const side=p.finishHand;
  return side*(reverse ? Math.min(limit,side*angle) : Math.max(limit,side*angle));
}

// From each low block the end line runs diagonally toward the pad.
const cornerSlope=1.24/.65;
function baseline(x) {
  return -.45-1.24*clamp((1.6-Math.abs(x))/.65,0,1);
}

function contain(p,g) {
  const x = clamp(p.x,-7.12,7.12);
  if (x !== p.x) p.vx = 0;
  p.x = x;
  // A cutter can become the handler on the very next step. Stay in
  // front of the pad before the catch too, so no feet have to teleport
  // to a new boundary when possession changes. Let the active rebounder
  // retrieve a loose ball behind the hoop, easing back on the return.
  const collecting=g.phase==='shot' && g.result && p.id===g.board?.id;
  const front=p.id===g.owner || !collecting && (g.match || g.practice && p.team==='offense');
  // Along the angled run-out beside the glass, remove only the inward
  // component of a cut. Clamping depth alone can carry a sprinting player
  // a full stride sideways without either foot ever taking that step.
  if ((g.practice || g.match) && front && Math.abs(x)>.95 && Math.abs(x)<1.6) {
    const over=p.y-baseline(x)-(p.runout ?? 0);
    if (over>0) {
      const slope=Math.sign(x)*cornerSlope;
      const weight=1/(1+slope*slope);
      p.x+=slope*over*weight;
      p.y-=over*weight;
      // Blend into the flat edge at the end of the slope. A grazing
      // step there should keep its momentum across the lane.
      const into=Math.max(0,p.vy-slope*p.vx)*weight*ease((p.y+1.69)/.243);
      p.vx+=slope*into;
      p.vy-=into;
    }
  }
  const bound = front ? Math.min(-.45,baseline(p.x)+(p.runout ?? 0)) : -.45;
  const y = clamp(p.y,-11.78,bound);
  // Only cancel motion into the boundary. The corner projection can
  // put the foot a fraction past the line while it is already heading
  // back onto the court. Keep that inward step through the next solve.
  if ((y-p.y)*p.vy<0) p.vy = 0;
  p.y = y;
}

// A box out must be earned on the floor. Turn away from the nearest
// challenger, get the hips between him and the carom and brace on both
// feet. Releasing the hold lets the player break for the loose ball.
function sealRebound(g,p,user,dt) {
  const f=g.flight;
  const wasBoxing=p.boxing;
  p.boxing=false;
  p.seal=0;
  if (g.phase!=='shot' || !f.miss || f.loading || f.elapsed<.19 || p.jump ||
      p.id===g.owner && f.elapsed<.49 || p.challenge && g.time-p.contestAt<p.challenge.delay+.8) return;
  const late=f.elapsed-f.duration;
  const human=g.practice ? p.id===g.owner : controlled(g.match,p.id);
  if (human ? !user.box : g.practice) return;
  // Never tether a player to an old landing spot after a long ricochet.
  if (late>.53) return;
  const spot=g.board.spot;
  const gap=distance(p,spot);
  let rival, best=Infinity;
  for (const q of g.players) {
    if (q===p || g.practice && q.team===p.team) continue;
    const cost=distance(p,q)+.5*distance(spot,q);
    if (cost<best) { best=cost; rival=q; }
  }
  if (!rival) return;
  const reach=distance(p,rival) || .01;
  const inside=distance(rival,spot)-gap;
  // A CPU already in a sprint keeps chasing the miss. Only a settled
  // player with an early read has time to reverse pivot into a seal.
  if (!human && (Math.hypot(p.vx,p.vy)>1.28 || late>-.17 ||
      reach>1.91 || gap>1.52 || inside<.47)) return;
  const nx=(p.x-rival.x)/reach, ny=(p.y-rival.y)/reach;
  // Cut off the lane with short lateral steps. No contact bonus from
  // behind or while running. The opponent is still free to go around.
  const behind=nx*Math.sin(p.motion.heading)+ny*Math.cos(p.motion.heading);
  if (!human && behind<.55) return;
  const planted=1-ease((Math.hypot(p.vx,p.vy)-.49)/2.51);
  const line=ease((inside-.08)/.64)*ease((1.91-reach)/.744);
  const base=p.motion.left.contact || p.motion.right.contact;
  p.seal=base ? planted*line*ease((behind-.38)/.51) : 0;
  // Find the runner over one shoulder. Keep that side through the
  // reverse pivot, even when he is directly behind the hips.
  if (!wasBoxing || p.boxMark!==rival.id) {
    p.boxMark=rival.id;
    p.boxSide=Math.sign(ny*Math.sin(p.motion.heading)-nx*Math.cos(p.motion.heading)) || p.hand;
  }
  if (p.seal>.32) p.sealAt=g.time;
  p.boxing=true;
  p.breakAt=g.time;
  const hold=ease((2.84-reach)/1.2)*ease((inside+.23)/.99);
  const facing=hold>.35 ? Math.atan2(nx,ny) : bearing(p,spot);
  const side=human ? clamp((user.x || 0)*ny-(user.y || 0)*nx,-1,1) : 0;
  const x=spot.x-.49*nx+.51*side*ny, y=spot.y-.49*ny-.51*side*nx;
  const pace=mix(5.43,2.14,ease((1.79-gap)/1.14)*hold);
  chase(p,x,y,pace,dt,24);
  return facing;
}

function pursueBall(g,p,user,dt) {
  const f=g.flight;
  const planted=p.challenge && g.time-p.contestAt<p.challenge.delay+.75;
  if (g.phase!=='shot' || f.made || planted || p.jump || f.elapsed<.19) {
    steer(p,0,0,dt);
    return;
  }
  const human=controlled(g.match,p.id);
  const moving=!!(user.x || user.y);
  const auto=!human || !moving && (user.guard || g.time-p.breakAt<.79 || distance(p,g.board.spot)<1.36);
  const {x=0,y=0,sprint}=auto ? chaseMiss(g,p) : user;
  const speed=(sprint ? 6.18 : 4.65)/Math.max(1,Math.hypot(x,y));
  steer(p,x*speed,y*speed,dt,21);
}

function move(g, input, dt, user) {
  const handler = player(g);
  const target = g.phase === 'pass' ? player(g, g.receiver) : handler;
  if (g.practice) readOffense(g,handler,assignment,dt);
  if (g.practice && g.phase==='pass') g.lead=leadPass(g,handler,target);
  if (!g.board) {
    if (g.match) guardBall(g,handler,hoop,user);
    else readFloor(g,handler,target,hoop,assignment,dt);
  }
  const source=g.phase==='pass' ? handler : g.phase==='return' ? player(g,g.board.id) : null;
  for (const p of g.players) {
    if (g.practice && p.team==='offense') p.runout=Math.max(0,p.y-baseline(p.x)-2.36*dt);
    const shade=source && shadeLane(p,source,target,g);
    const movingAfterShot = (g.practice || g.match) && g.board && (g.phase!=='shot' || g.flight.elapsed>.36);
    if (p===handler && p.action==='dunk') {
      jumpDunk(p,g.time-g.start,dt);
      continue;
    }
    const runner=g.match ? controls(g.match,user,p.id) : user;
    const seal=g.board && (g.match || g.practice) ? sealRebound(g,p,runner,dt) : undefined;
    if (seal!==undefined) {
      // The box-out step is already steered. Rotate and settle below.
    } else if (p.spring) {
      // Carry takeoff momentum through the catch. Steering resumes
      // when the feet touch down.
      steer(p,p.vx,p.vy,dt);
    } else if (g.board?.held) {
      steer(p,0,0,dt);
    } else if (p===handler && g.phase!=='live' && !movingAfterShot) {
      if (p.jump>0) steer(p,p.vx,p.vy,dt);
      else if ((g.phase==='gather' || g.phase==='shot') && g.time-g.start<g.takeoff.lift+dt) {
        steer(p,g.takeoff.x,g.takeoff.y,dt,33);
      } else steer(p,0,0,dt);
    } else if (g.match && g.board) {
      pursueBall(g,p,runner,dt);
    } else if (g.match?.free) {
      // Keep every player behind the line or outside the lane until release.
      steer(p,0,0,dt);
    } else if (p===handler) {
      drive(g, p, input, dt);
    } else if (shade) {
      steer(p,shade.x,shade.y,dt,shade.brake);
    } else if (g.board) {
      const board = g.board;
      // A tap can queue a rebound before the ball leaves the hand.
      // Hold the vertical contest through release. Otherwise the low
      // helper shuffles under the shooter with both hands still up.
      const plant=p.challenge?.vertical ? .542 : .22;
      if (p.challenge && g.time-p.contestAt<p.challenge.delay+plant) {
        steer(p,0,0,dt);
      } else if (p.id===board.id && g.phase==='shot' && !p.jump) {
        // Meet a miss where it will come down, not directly under the rim.
        // After the first bounce lead the loose ball by a short running step.
        const f=g.flight;
        const tracking=g.result && f.elapsed-f.duration>(f.made ? .422 : .786);
        const spot = tracking ? {x:g.ball.x+.239*f.vx,y:g.ball.y+.239*f.vy} : board.spot;
        // Approach from the rebounder's own side. If the shooter stays
        // under the hoop, collect on the outside of his body.
        const from = distance(spot,handler)<1.16 ? bearing(handler,spot) :
          !tracking && board.side!==undefined ? board.side : bearing(spot,p);
        const angle = Math.abs(spot.x)<1.46 && spot.y>-1.9 && Math.cos(from)>-.26 ?
          (Math.sin(from)>0 ? 1 : -1)*1.97 : from;
        const stepBack=tracking ? .327+.105*ease(g.ball.z/.81) : .432;
        chase(p,spot.x+stepBack*Math.sin(angle),spot.y+stepBack*Math.cos(angle),5.65,dt);
      } else if (p.id===board.id || p.jump || g.flight?.elapsed<.3) {
        steer(p,0,0,dt);
      } else if (p.team==='offense') {
        space(g,p,handler,dt);
      } else {
        // Clear the rebounder's path before picking up assignments again.
        const mark = player(g,assignment[p.id]);
        chase(p,mark.x*.72,Math.min(-3.48,mark.y+.91),2.65,dt);
      }
    } else if (p===target && (p.route?.cut || p.route?.receive)) {
      space(g,p,handler,dt);
    } else if (g.phase === 'shot' || p === target) {
      steer(p, 0, 0, dt);
    } else if (p.team === 'offense') {
      space(g, p, handler, dt);
    } else {
      defend(g, p, target, dt);
    }
    let focus = p === handler ? (target === p ? hoop : target) : (p === target ? handler : target);
    if (p.id===g.board?.id && p!==handler) focus = g.phase==='shot' ? g.ball : handler;
    if (g.match && g.phase==='shot' && !g.flight.loading && (p!==handler || movingAfterShot)) focus=g.ball;
    if (p===handler && g.phase==='return' && g.board.id!==p.id) focus = player(g,g.board.id);
    let angle = p.defense && !g.board ? p.defense.face :
      p.route && !g.board && p!==target ? p.route.face : bearing(p,focus);
    if (g.lead) {
      // Present a shoulder to the pass without running backwards.
      if (p===handler) angle=bearing(p,g.lead);
      else if (p===target) {
        const run=ease(Math.hypot(p.vx,p.vy)/3.83);
        const turn=.719*run*Math.sin(Math.atan2(p.vx,p.vy)-angle);
        const {open=0,cover=0}=p.route;
        angle+=mix(turn,open*.651,cover);
      }
    }
    if (p===handler && p.sling) {
      angle+=.492*p.sling*(1-ease((p.progress-.53)/.331));
    }
    if (p===handler && p.form?.inside && (p.action==='layup' || p.action==='shoot')) {
      // Open the shooting shoulder so the ball can rise alongside the rim.
      angle+=p.finishHand*.378*ease((1.32-distance(p,hoop))/.68)*ease(p.progress/.264);
      if (g.phase==='gather' && p.progress>.455 && p.vy>0) {
        const x=p.x+.149*p.vx;
        clearBoard(p,x,Math.min(baseline(x),p.y+.149*p.vy));
      }
      angle=finishAngle(p,angle);
    }
    if (seal!==undefined) angle=seal;
    if (p.spring) angle=p.spring.angle;
    if (p === handler && g.cross) {
      angle = g.cross.angle;
    } else if (p === handler && g.phase === 'live') {
      // Stay square while retreating. Open the hips into a sprint and hold
      // the old heading through a hard stop, even as velocity crosses zero.
      const speed = Math.hypot(p.vx,p.vy);
      const direction = Math.atan2(p.vx,p.vy);
      const faceUp = angle+.62*Math.sin(direction-angle)*ease(speed/2.5);
      const running = input.sprint ? ease((speed-.68)/2.8) : 0;
      angle = faceUp+running*Math.atan2(Math.sin(direction-faceUp),Math.cos(direction-faceUp));
      if (p.brake && input.sprint) angle=p.angle;
    }
    const delta = angle-p.angle;
    const securing = g.phase==='return' && p.id===g.board.id && g.time-g.board.start<.107;
    const finishing = p===handler && p.form?.inside && p.jump>0;
    const arc = Math.atan2(Math.sin(delta),Math.cos(delta));
    // Keep a reverse finish turning through takeoff when a low pickup
    // delayed the pivot. Settle the shoulders as they reach the shot line.
    const swivel=clamp(Math.abs(arc)*5.12,2.67,6.43);
    const turn = securing ? 1.65 : finishing ? swivel :
      g.phase === 'pass' || g.phase === 'gather' ? 12 : 9.2;
    const pickup = p===handler && (g.phase==='pass' || g.phase==='gather') && g.from.fall;
    if (p===handler && g.phase==='live') {
      // Ramp angular velocity, including when a new input reverses a pivot.
      const desired=clamp(arc*(g.cross ? 24 : 14),-turn,turn);
      p.yawRate=mix(p.yawRate ?? 0,desired,1-Math.exp(-dt*30));
      const fall=g.cross?.from.fall ?? 0;
      const control=fall ? ease((g.time-g.cross.start+g.cross.gather-fall+.026)/.094) : 1;
      p.angle+=p.yawRate*dt*(.24+.76*control);
    } else {
      p.yawRate=0;
      const control=pickup ? ease((g.time-g.start-pickup+.037)/.103) : 1;
      const rate=turn*(.19+.81*control);
      p.angle+=clamp(arc,-rate*dt,rate*dt);
    }
    if (p.id !== g.owner) {
      p.action = 'idle';
      p.progress = 0;
      p.jump = 0;
    }
    contain(p,g);
  }
  // Resolve contacts again after the first pass has moved bodies against
  // the sidelines or into the second defender.
  for (let j=0;j<2;j++) {
    separate(g,dt);
    if (g.phase==='shot' && g.result && !g.board.held) boxOut(g,dt);
    for (const p of g.players) contain(p,g);
  }
}

function drive(g,p,input,dt) {
  const {x = 0, y = 0} = input;
  const speed = input.sprint ? 6.65 : 4.65;
  const scale = speed/Math.max(1, Math.hypot(x,y));
  let vx=x*scale, vy=y*scale;
  if (g.cross) {
    const { angle, start, duration } = g.cross;
    const t = clamp((g.time-start)/duration,0,1);
    // The jab loads the outside foot. In-and-out sells a switch to
    // the middle then attacks the original hand. A snatch plants the
    // lead foot and drags the next bounce back into shooting space.
    const {move,second}=g.cross;
    const c=Math.cos(angle), s=Math.sin(angle);
    const across=(vx*c-vy*s)*p.hand;
    const load=-Math.min(0,across)*.637*(1-ease((t-.155)/.236));
    const burst=Math.sin(Math.PI*clamp((t-.208)/.792,0,1));
    let cut=load+1.22*(1-ease((t-.107)/.125))-5.8*burst;
    let carry=.74, forward=0;
    if (move==='double') cut=second ? .45-6.44*burst : 1-5.22*burst;
    if (move==='inout') cut=-1.98*(1-ease((t-.103)/.164))+5.72*burst;
    if (move==='wrap') {
      cut=1.6*(1-ease(t/.223))-4.96*burst;
      forward=1.43*burst;
      carry=.51;
    }
    if (move==='legs') {
      const exit=ease((t-.496)/.354);
      cut=-4.95*exit;
      carry=.04+.86*exit;
      forward=1.09*exit;
    }
    if (move==='snatch') {
      cut=1.38*(1-ease(t/.245))-3.98*burst;
      forward=1.83*(1-ease(t/.195))-5.56*burst;
      carry=.28;
    }
    if (move==='hesi') {
      const go=ease((t-.075)/.39);
      cut=.47+1.53*burst;
      forward=1.24*burst;
      carry=.093+.907*go;
    }
    const push=p.hand*cut;
    vx = carry*vx + push*c + forward*s;
    // A stationary change of hands below the hoop should keep the
    // player facing the basket. Shorten the automatic step toward the
    // baseline as the space runs out. Keep the stick's input intact.
    const slide=-push*s+forward*c;
    const room=slide>0 && (g.practice || g.match) ?
      mix(ease((hoop.y-.085-p.y)/.97),1,ease((x*x+y*y)/.21)) : 1;
    vy = carry*vy + slide*room;
    // A buffered counter needs room to turn. Brake only the momentum
    // going into the next plant. A straight drive keeps its speed.
    const counter=g.cross.again ? 'double' : g.cross.next;
    if (counter && !g.cross.after) {
      const side=p.hand*(g.cross.same ? 1 : -1)*(counter==='inout' ? -1 : 1);
      const weight=p.motion.link ?? 0;
      const drag=side*Math.max(0,side*(vx*c-vy*s))*.57*weight;
      const stop=counter==='snatch' || counter==='legs' || counter==='hesi' ?
        Math.max(0,vx*s+vy*c)*.43*weight : 0;
      vx-=drag*c+stop*s;
      vy+=drag*s-stop*c;
    }
    const limit = Math.max(1, Math.hypot(vx,vy)/6.65);
    vx /= limit;
    vy /= limit;
  }
  if (g.play?.set) {
    const turn=turnCorner(g,p,vx,vy);
    if (turn) { vx=turn.x; vy=turn.y; }
  }
  // A baseline sprint needs a step to round the padded area. Ease off
  // the velocity into the slope over the available braking distance.
  // Already heading in front of the glass? Leave the cut alone.
  const width=Math.abs(p.x), run=Math.abs(vx);
  if ((g.practice || g.match) && g.phase==='live' && width>.95 && width<3.56 &&
      p.y>-1.69 && vx*p.x<0 && vy>-.09*run) {
    const length=Math.hypot(cornerSlope,1);
    const gap=((width-.95)*cornerSlope-1.69-p.y)/length;
    const limit=Math.sqrt(2*13.47*Math.max(0,gap-.017));
    const enter=ease((3.56-width)/1.21)*ease(run/2.63)*ease(1+vy/(run*.09))*ease((p.y+1.69)/.122);
    const brake=ease((p.y+1.69)/.475);
    const across=Math.max(0,cornerSlope*run/length-limit)*brake/length;
    const bend=Math.min(3.43,(p.y+1.744)*run/Math.max(.26,width-1.06));
    vx-=Math.sign(vx)*cornerSlope*across*enter;
    vy=mix(vy,Math.min(vy,-across,-bend),enter);
  }
  const speedNow = Math.hypot(p.vx,p.vy);
  const opposition = (speedNow*speedNow-p.vx*vx-p.vy*vy)/Math.max(1,speedNow);
  // A hard cut loads the plant and pushes off it. Preserve the same top
  // speed, with a shorter second step than when starting from a standstill.
  // Cole gets to full speed first. Bigger wings and the center take
  // longer to get going. All can still run out a rebound at full speed.
  const firstStep = g.match?.mode==='1x1' ? firstStepDelay[p.id] ?? 0 : 0;
  const effort = 15.5+5.5*ease(opposition/3)+3.6*p.motion.push-firstStep*(1-ease(speedNow/5));
  steer(p,vx,vy,dt,(g.practice || g.match) && !g.cross ? effort : 25);
}

function handleBall(g,dt) {
  const p=player(g);
  // Protect the live hand when a defender closes. Keep the bounce
  // outside the near knee and pull it back toward the hip.
  {
    const s=Math.sin(p.angle), c=Math.cos(p.angle);
    const side=liveSide(g,p);
    let room=2;
    for (const q of g.players) {
      if (q===p) continue;
      const x=q.x-p.x+.09*(q.vx-p.vx),y=q.y-p.y+.09*(q.vy-p.vy);
      room=Math.min(room,Math.hypot(x*c-y*s-.37*side,x*s+y*c-.604));
    }
    const tight=ease((1.13-room)/.51);
    p.tight=mix(p.tight ?? 0,tight,1-Math.exp(-dt*17));
  }
  const {x,y,z}=g.ball;
  const after=g.cross?.after;
  if (after?.type==='shot' && !g.released) g.meter=clamp((g.time-after.pressed)/chargeSeconds,0,1);
  if (!g.cross) dribble(g,p,dt);
  else if (switchHands(g,p,dt)) {
    const {again,next}=g.cross;
    finishCross(g,p);
    if (!after && again) crossBall(g,'double',true);
    else if (!after && next) {
      p.nextCross=g.time;
      crossBall(g,next,false,true);
    }
  }
  // A cut can bring a new shoe into an already committed bounce.
  // Limit the horizontal correction, preserving the vertical trajectory.
  limitTravel(g.ball,x,y,13.46*dt);
  // Keep the actual release velocity, including the last step of a turn.
  g.handleVelocity={x:(g.ball.x-x)/dt,y:(g.ball.y-y)/dt,z:(g.ball.z-z)/dt};
  if (!after || g.cross) return;
  if (after.type==='pass') pass(g,after.targetId);
  else if (after.type==='dunk') startDunk(g,after.style);
  else {
    const released=g.released;
    shootBall(g,true);
    g.chargeStart=after.pressed;
    if (released) shootBall(g,false);
  }
}

// Warm up in place until the first input, with no defensive or clock advance.
export function warmup(g, dt) {
  while (dt>1e-9) {
    const slice=Math.min(1/120,dt);
    g.time+=slice;
    handleBall(g,slice);
    dt-=slice;
  }
}

function gatherBall(g, p, release) {
  const t = p.progress;
  const age=g.time-g.start;
  if (p.action==='pass') {
    const chest = hand(p,.045,p.overhead ? .504 : .441,1.315);
    const set=g.windup-(p.overhead ? .192 : .081);
    if (age<set) collect(g,p,g.from,chest,age,set);
    else if (p.overhead) {
      // Raise the ball in front of the face and extend over the top.
      const u=ease((age-set)/.192);
      place(g.ball,chest,release,u);
      const dip=.048*Math.sin(u*Math.PI);
      g.ball.x-=Math.sin(p.angle)*dip;
      g.ball.y-=Math.cos(p.angle)*dip;
    } else place(g.ball,chest,release,clamp((age-set)/.081,0,1)**1.5);
    return;
  }
  const {pocket:set,speed}=p.form;
  const side=p.finishHand;
  // When a low bounce delays the gather into takeoff, meet it higher
  // on the way up so the ball clears the rising thigh.
  const belt=1.037+.034*speed+.103*ease((set-.193)/.115);
  // A low gather off the opposite hand travels in front of the ribs
  // before the shooting elbow tucks under the ball.
  const depth=.432+.077*(p.hand!==side ? 1 : .47*speed);
  const pocket=hand(p,side*.196,depth,belt);
  if (t<set) return collect(g,p,g.from,pocket,age,set*releaseTime/.6);
  // Bring the ball up the shooting side as the knees extend. Slow at the
  // brow, then accelerate out and up, leaving room for the wrist to roll.
  const u=(t-set)/(.6-set);
  const high=p.id===22 ? .652 : p.id===11 ? .547 : .609;
  const level=p.id===22 ? 1.992 : p.id===11 ? 1.875 : 1.932;
  const rise=clamp(u/high,0,1);
  const extend=clamp((u-high)/(1-high),0,1);
  const up=ease(rise)+.138*rise*rise*(rise-1);
  const out=extend*(.218+.782*extend);
  const [across,forward,above]=p.releaseAt;
  const setX=.118+.58*(side*across-.161);
  const x=mix(.196,setX,ease(rise))+(side*across-setX)*out;
  const y=mix(depth,.311,ease(rise))+(forward-.311)*out;
  const z=mix(belt,level,up)+(above-level)*out;
  // Roll the seams over the fingers during extension, accelerating into
  // the flight's backspin. Holding a late release holds the ball still.
  const turn=.325*ease(rise)+.78*extend*extend;
  spin(g.ball,p.angle,turn-(g.from.turn ?? 0));
  g.from.turn=turn;
  place(g.ball,hand(p,side*x,y,z));
  if (g.layup) {
    // Keep two hands on the ball through the pickup. Go up the outside
    // of the shoulder, then open the elbow and roll off the fingertips.
    const reach=p.form.attack;
    const arc=Math.sin(Math.PI*u);
    const scoop=hand(p,mix(side*.196,across,u)+side*(.091-.047*reach)*arc,
      mix(depth,forward,u)-(.051+.044*reach)*arc,mix(belt,above,u*(.71+.29*u)+.062*reach*arc));
    place(g.ball,g.ball,scoop,ease((t-p.layupAt)/.187));
  }
  if (t>=.6) place(g.ball,release);
}

function flight(from, to, duration) {
  return { from:{...from}, to, duration, elapsed:0 };
}

function parabola(ball, f) {
  const t = f.elapsed/f.duration;
  place(ball, f.from, f.to, t);
  ball.z += .5*gravity*f.elapsed*(f.duration-f.elapsed);
  if (f.bankAt) {
    if (t<f.bankAt) ball.y=mix(f.from.y,glass,t/f.bankAt);
    else {
      ball.y=mix(glass,f.to.y,(t-f.bankAt)/(1-f.bankAt));
      f.glass=true;
    }
  }
}

function catchPoint(g,p) {
  const to=hand(p,0,.5,1.36);
  if (g.lead) {
    to.x+=g.lead.x-p.x;
    to.y+=g.lead.y-p.y;
  }
  return to;
}

function movePass(g, dt) {
  const p = player(g), receiver = player(g, g.receiver);
  if (!g.flight) {
    p.progress = .6*clamp((g.time-g.start)/g.windup,0,1);
    // Size a handoff when the ball arrives at the chest. Two cutters
    // can close a full step between the command and this push.
    if (g.time-g.start>=g.windup-.081) {
      if (p.feed===undefined) {
        const closing=Math.hypot(receiver.x-p.x+.09*(receiver.vx-p.vx),
          receiver.y-p.y+.09*(receiver.vy-p.vy));
        p.feed=ease((1.95-Math.min(distance(p,receiver),closing))/.56);
      }
    }
    const release = p.overhead ? hand(p,.012,.439,2.095) :
      hand(p,.022+.159*(p.sling ?? 0),.729-.19*(p.feed ?? 0),1.43);
    gatherBall(g,p,release);
    if (p.progress >= .6) {
      g.flight = flight(release, catchPoint(g,receiver),
        p.overhead ? clamp(distance(p,receiver)/13+.053,.331,.89) :
          clamp(distance(p,receiver)/14,.16,.86));
    }
    return;
  }
  const f = g.flight;
  f.elapsed += dt;
  const remaining=Math.max(0,f.duration-f.elapsed);
  const aim=catchPoint(g,receiver);
  if (g.lead && remaining>dt) {
    const follow=Math.min(1,dt*2/remaining);
    // Take small corrections for contact early in the flight. Close
    // the last few centimetres into the hands at the actual catch.
    place(f.to,f.to,aim,follow);
  } else f.to=hand(receiver,0,.5,1.36);
  p.progress = clamp(.6+f.elapsed*2.3,.6,1);
  receiver.action = 'catch';
  receiver.stroke=null;
  receiver.tight=0;
  receiver.progress = .55*clamp(1-(f.duration-f.elapsed)/.2,0,1);
  parabola(g.ball,f);
  spin(g.ball,bearing(f.from,f.to),dt*6.7);
  if (f.elapsed >= f.duration) {
    place(g.ball,f.to);
    delete p.feed;
    delete p.sling;
    delete p.overhead;
    g.passer = g.owner;
    g.owner = receiver.id;
    if (g.practice) {
      g.play=g.lead=null;
      receiver.route=null;
    }
    g.passes++;
    g.lastPass = g.time;
    g.lastCatch = g.time;
    g.dribble = 0;
    g.phase = 'live';
    g.flight = null;
  }
}

function contest(g) {
  if (g.match?.free) return;
  for (const p of g.players) {
    if (p.team !== 'defense') continue;
    if (p.contestAt===undefined) {
      if (g.match && controlled(g.match,p.id) && !handsUp(g.match,p.id)) continue;
      const shooter=player(g);
      const gap = distance(p,shooter);
      if (gap>1.94 || g.phase==='shot') continue;
      if (g.dunk) {
        // A beaten defender can be close on the gather and still be
        // several strides from the finish. Keep chasing until a jump
        // can put a hand near the rim, including the last braking step.
        const {cx,cy}=shooter.form;
        if (Math.hypot(cx-p.x-.078*p.vx,cy-p.y-.078*p.vy)>2.03) continue;
      }
      p.contestAt = g.time;
      p.challenge=challenge(p,shooter,hoop);
      if (g.dunk) {
        // Read the plant. A late helper jumps straight away, while a
        // defender who arrived early waits to meet the rising arm.
        const lift=shooter.form.lift;
        p.challenge.delay+=Math.max(0,lift-.138-(g.time-g.start));
      }
      p.reach = clamp((2.4-gap)/1.2,.35,1);
    }
    // Closeouts begin on arrival, including for a helper arriving late.
    const elapsed = g.time-p.contestAt-(p.challenge?.delay ?? 0);
    if (elapsed<0 || elapsed>=.84) continue;
    p.action = 'contest';
    p.progress = clamp(elapsed/.84,0,1);
    if (p.challenge && elapsed<=.214) p.headroom=contestRoom(p,hoop);
    const lift=p.challenge ? p.challenge.lift*(p.headroom ?? 0) : 1;
    const duration=.556*Math.sqrt(p.reach)*lift;
    // Under the basket a vertical reach is more natural than a tiny hop.
    p.airtime=duration<.187 ? 0 : duration;
    p.jump=elevation(elapsed,.204,p.airtime);
  }
}

function releasePoint(g,p) {
  const open=p.form.inside ? ease((1.23-distance(p,hoop))/.68) : 0;
  if (g.layup) {
    const extend=p.form.attack;
    const x=p.finishHand*mix(.303-.039*extend,.448,open);
    const y=mix(.498-.08*extend,.429-.024*extend,open);
    p.releaseAt=[x,y,2.178+.139*extend-.041*open*extend];
  } else {
    // When the player hangs on past the apex, reach forward as the
    // elbow softens. Do not reach into the glass from under the hoop.
    const late=ease((g.time-g.start-.535)/.247);
    const x=mix(.161,.437,open)+.021*late;
    p.releaseAt=[p.finishHand*x,.372+.096*late*(1-open),2.292-.066*open-.073*late];
  }
  // Cradle a tight reverse closer to the shoulder until the hand has
  // room to extend in front of the bottom corner of the backboard.
  const at=hand(p,...p.releaseAt);
  const front=at.y-pad.front+.025, side=pad.side+.261-Math.abs(at.x);
  if (Math.abs(p.x)>.92 && front>0 && side>0) {
    const c=Math.cos(p.angle),s=Math.sin(p.angle);
    const reach=.164*ease((Math.abs(p.x)-.92)/.232);
    const dx=Math.sign(at.x)*Math.min(reach,side)*ease((front-.041)/.134);
    const dy=-Math.min(reach,front)*ease(side/.142);
    const scale=scaleOf[p.id];
    const [across,forward,height]=p.releaseAt;
    p.releaseAt=[across+(c*dx-s*dy)/scale,forward+(s*dx+c*dy)/scale,
      height-.359*Math.hypot(dx,dy)];
    return hand(p,...p.releaseAt);
  }
  return at;
}

function elevation(elapsed,takeoff,duration) {
  const t = clamp(elapsed-takeoff,0,duration);
  return .5*gravity*t*(duration-t);
}

function jump(g,p) {
  if (g.match?.free) return 0;
  const age=g.time-g.start, lift=g.takeoff.lift;
  if (age<=lift) return 0;
  // Commit to one launch speed on takeoff. Quick taps use a short hop.
  // A held jumper has enough lift to release even on a very late hold.
  if (!p.airtime) {
    const hop=g.layup ? Math.min(.554+.043*p.form.attack,.803-lift) : .554;
    p.airtime=g.released ? hop : chargeSeconds+.044-lift;
  }
  return elevation(age,lift,p.airtime);
}

function shotDuration(from,to) {
  const drop = .937*distance(from,to)+to.z-from.z;
  return Math.max(.578,Math.sqrt(2*drop/gravity));
}

// Decide the trajectory from the final hand position, after the gather.
function setArc(g,p,f) {
  const {from,to}=f;
  f.duration=shotDuration(from,to);
  if (from.y>pad.front) {
    // When the sightline crosses the glass, loft over both the near
    // corner and the front. Between these points the arc is concave.
    const side=Math.sign(from.x);
    const edge=Math.abs(from.x)>pad.side ?
      (Math.abs(from.x)-pad.side)/(Math.abs(from.x)-side*to.x) : 0;
    const enter=Math.max(edge,(from.y-pad.back)/(from.y-to.y));
    const leave=(from.y-pad.front)/(from.y-to.y);
    if (enter<leave) {
      for (const t of [enter,leave]) {
        const lift=clamp(t,.156,.918);
        const rise=pad.top-mix(from.z,to.z,lift);
        f.duration=Math.max(f.duration,Math.sqrt(2*rise/(gravity*lift*(1-lift))));
      }
    }
  }
  if (!p.form.inside) return;
  // Only bank if the approach and drop both clear the rim. Reversing
  // the normal velocity preserves the horizontal and vertical components.
  const depth=glass-from.y;
  const at=depth/(depth+(glass-to.y)/.728);
  if (g.atRim && p.form.range>.43 && f.made && depth>.122 && at<.818 && Math.abs(from.x*(1-at))<.754) {
    const rise=3.568-mix(from.z,to.z,at);
    const duration=Math.sqrt(2*rise/(gravity*at*(1-at)));
    if (duration<.954) {
      const path={...f,duration,bankAt:at};
      const point={};
      let clear=true;
      for (let i=1;i<48;i++) {
        path.elapsed=i*duration/48;
        parabola(point,path);
        if (Math.hypot(distance(hoop,point)-.233,point.z-hoop.z)<radius+.029) {
          clear=false;
          break;
        }
      }
      if (clear) {
        f.bankAt=at;
        f.duration=duration;
        return;
      }
    }
  }
  // Clear the near edge on the way up, including on shots meant to
  // come down on the lip. Solve the minimum loft along the launch line.
  let duration=Math.max(.768,f.duration);
  for (let i=1;i<48;i++) {
    const t=i/48;
    const d=Math.hypot(mix(from.x,to.x,t),mix(from.y,to.y,t)-hoop.y)-.233;
    const clearance=(radius+.026)**2-d*d;
    if (clearance<=0) continue;
    const rise=hoop.z+Math.sqrt(clearance)-mix(from.z,to.z,t);
    if (rise>0) duration=Math.max(duration,Math.sqrt(2*rise/(gravity*t*(1-t))));
  }
  f.duration=duration;
}

// Estimate the first available rebound at shoulder height. A long miss can
// hit the glass before coming down. Use the same board for both prediction
// and contact so the rebounder does not run through the baseline.
function carom(angle,side,end) {
  const vx=2.25*side*Math.sin(angle)+.58;
  const vy=2.25*side*Math.cos(angle);
  const touch=vy>0 ? (glass-end.y)/vy : Infinity;
  const bank=touch<.545 && Math.abs(end.x+touch*vx)<.975;
  const reboundVy=bank ? -.77*vy : Math.min(.52,vy);
  const spot={x:end.x+.754*vx,y:bank ? glass+(.754-touch)*reboundVy : end.y+.754*reboundVy};
  return {vx,vy:bank ? vy : reboundVy,bank,spot};
}

function launch(g) {
  const p = player(g);
  const [low, high] = g.sweet;
  const early = g.meter < low;
  const denied = g.match && g.layup && stoppedAtRim(g,p,hoop);
  const made = g.layup ? !denied : !early && g.meter <= high;
  g.timing = denied ? 'Contested' : g.layup ? 'Layup' : made ? 'Green' : early ? 'Early' : 'Late';
  const loading = p.progress<.6;
  const release = releasePoint(g,p);
  if (!loading) place(g.ball, release);
  // Misses strike the near or far lip before caroming toward the floor.
  const side = early ? -1 : 1;
  // From a deep baseline angle the side of the rim is the exposed lip.
  const line=release.y>pad.front ? Math.sign(-release.x)*Math.PI/2 : p.angle;
  const end = made ? hoop : {
    x: hoop.x + .23*side*Math.sin(line),
    y: hoop.y + .23*side*Math.cos(line),
    z: hoop.z+radius+.018,
  };
  // Select flight time from a descending entry slope, with a higher arc
  // on longer shots. The same gravity also drives the rebound and jumps.
  g.flight = flight(release,end,shotDuration(release,end));
  const miss=made ? null : carom(line,side,end);
  Object.assign(g.flight, { made, miss, loading });
  // Freeze the location where the timing and shot value were decided.
  // The shooter may already be chasing the rebound when the shot falls.
  if (g.practice) g.flight.spot = { x: p.x, y: p.y, value: g.shotValue };
  if (!loading) setArc(g,p,g.flight);
  g.phase = 'shot';
  assignRebound(g,p,made,miss,end);
}

function assignRebound(g,p,made,miss,end) {
  // Read the carom while the shot is in the air so the rebound can start
  // before contact. Keep control of the shooter for the next repetition.
  const spot = made ? hoop : miss.spot;
  const cost = q => distance(q,spot)+(q.contestAt!==undefined ? .68 : 0);
  const nearest = g.players.filter(q=>q!==p).sort((a,b)=>cost(a)-cost(b))[0];
  g.board = {id:nearest.id,spot};
  if (miss) {
    // Meet a carom from beside its path, with room for it to descend
    // between the hands. Keep that side through the first bounce.
    const a=bearing(end,spot);
    const side=(nearest.x-spot.x)*Math.cos(a)-(nearest.y-spot.y)*Math.sin(a);
    g.board.side=a+Math.sign(side||1)*Math.PI/2;
  }
}

function gather(g) {
  const p = player(g), elapsed = g.time-g.start;
  if (p.action==='dunk') {
    dunkBall(g,p);
    contest(g);
    if (elapsed>=p.form.release) {
      g.timing=g.dunk;
      g.flight=dunkFlight(g,p);
      g.rimAt=g.time+g.flight.duration;
      g.phase='shot';
      assignRebound(g,p,true,null,hoop);
    }
    return;
  }
  const charge=g.time-g.chargeStart;
  if (!g.released) g.meter = charge>=chargeSeconds-1e-9 ? 1 : charge/chargeSeconds;
  p.jump = jump(g,p);
  p.progress = .6*clamp(elapsed/releaseTime,0,1);
  gatherBall(g,p,releasePoint(g,p));
  contest(g);
  if ((g.meter === 1 || g.released) && elapsed >= (g.layup ? .34 : .2)) launch(g);
}

function resolve(g, f) {
  g.points = f.made ? g.shotValue : 0;
  if (g.practice) {
    g.practice.shots++;
    g.practice.made += Number(f.made);
    recordAttempt(g.chart, f.spot, f.made, g.timing);
  }
  g.result = f.made ? (g.points === 3 ? 'Three-pointer' : 'Two points') : 'Off the rim';
  if (g.match) {
    scoreAttempt(g,f.made);
    if (g.points===1) g.result='One point';
  }
  const space = g.coverage > .66 ? 'Tightly contested' : g.coverage > .28 ? 'Contested' : 'Open';
  g.detail = g.dunk ? g.dunk+' dunk · '+g.result : g.layup ? 'You got to the rim for a layup.' :
    space+' · '+(f.made ? 'On time' : g.timing === 'Early' ? 'Released too early' : 'Released too late');
  f.vx = f.made ? .05 : f.miss.vx;
  f.vy = f.made ? -.07 : f.miss.vy;
  f.vz = f.made ? (f.to.z-f.from.z)/f.duration-.5*gravity*f.duration : 1.9;
}

function moveShot(g, dt) {
  const p = player(g), f = g.flight;
  // An early tap commits the timing decision immediately. Finish extending
  // the legs and shooting arm before letting go of the ball.
  if (f.loading) {
    p.jump = jump(g,p);
    p.progress = .6*clamp((g.time-g.start)/releaseTime,0,1);
    f.from = releasePoint(g,p);
    gatherBall(g,p,f.from);
    f.loading = p.progress<.6;
    if (!f.loading) setArc(g,p,f);
    contest(g);
    return;
  }
  const before = f.elapsed;
  f.elapsed += dt;
  if (g.board.held) {
    holdRebound(g);
    if (f.elapsed-f.duration>=1.1) g.phase='over';
    return;
  }
  if (!g.dunk) {
    p.progress = clamp(.6+f.elapsed*.78,.6,1);
    p.jump = jump(g,p);
    if (p.progress>=1) p.action='idle';
  }
  contest(g);
  // Backspin follows the launch line even on a reverse or bank.
  f.heading ??= f.bankAt ? Math.atan2((f.to.x-f.from.x)*f.bankAt,glass-f.from.y) : bearing(f.from,f.to);
  spin(g.ball,f.heading,dt*(g.dunk ? -4.67 : g.layup ? 6.6 : 12.45));
  if (f.elapsed < f.duration) {
    parabola(g.ball,f);
    if (!g.match && !g.dunk && f.made && f.duration-f.elapsed<.093) reachForBall(g,f,dt);
    return;
  }
  if (before < f.duration) {
    place(g.ball,f.to);
    resolve(g,f);
    dt = f.elapsed-f.duration;
  }
  g.ball.x += f.vx*dt;
  g.ball.y += f.vy*dt;
  if (f.miss?.bank && g.ball.y>=glass && f.vy>0) {
    g.ball.y=glass-.77*(g.ball.y-glass);
    f.vy*=-.77;
    f.glass=true;
  }
  g.ball.z += f.vz*dt-gravity*dt*dt/2;
  f.vz -= gravity*dt;
  if (g.ball.z < radius) {
    g.ball.z = radius;
    f.vz *= -.61;
    f.vx *= .8;
    f.vy *= .8;
  }
  if (g.match) {
    if (!f.made) liveRebound(g,f);
    return;
  }
  // A dunk travels back past the shooter's knees before the landing.
  // Meet the first bounce on the rise to avoid reaching
  // through a loaded leg as the ball passes the floor.
  if (!g.dunk || f.elapsed-f.duration>.56) rebound(g,f,dt);
  if (!g.practice && f.elapsed-f.duration>=1.1) g.phase='over';
}

function catchRange(p,ball) {
  const x=ball.x-p.x,y=ball.y-p.y;
  const front=x*Math.sin(p.angle)+y*Math.cos(p.angle);
  const reach=ease((front-.36)/.238)*ease((ball.z-.27)/.49);
  return .576+.124*reach;
}

// The shooter can follow the ball off the glass. Read the descent before
// raising either pair of hands, so only one player goes up for a close catch.
function reachForBall(g,f,dt) {
  const helper=player(g,g.board.id), shooter=player(g);
  const approach = f.elapsed-f.duration+(f.made ? .093 : -.46);
  const ready=ease(approach/.18);
  const gap=distance(shooter,g.ball);
  const range=catchRange(shooter,g.ball);
  const near=ease((range-gap)/.043);
  g.board.follow=Math.min(ready*near,(g.board.follow ?? 0)+dt/.16);
  if (g.board.follow && (shooter.action==='idle' || shooter.action==='rebound')) {
    shooter.action='rebound';
    shooter.progress=g.board.follow;
  }
  // Let a late contest come down before reaching for the carom.
  // Switching poses early snaps a raised forearm back to the ribs.
  if (helper.jump>0 || helper.action==='contest' && helper.progress<.974) return;
  // A cutter can cover another stride before the ball drops to chest
  // height. Give him first claim and time for the helper to lower both
  // forearms without colliding above the shooter's shoulders.
  const lead=.183*ease((g.ball.z-1.54)/.84);
  const ahead=Math.hypot(shooter.x-g.ball.x+lead*(shooter.vx-(f.vx ?? 0)),
    shooter.y-g.ball.y+lead*(shooter.vy-(f.vy ?? 0)));
  const offer=ease((range+.19-Math.min(gap,ahead))/.183)*ease((g.ball.z-1.42)/.51);
  // Yield a low carom as the shooter bends down to secure it.
  const low=ease((1.36-g.ball.z)/.69)*ease((range+.221-gap)/.157)*ease((1.159-approach)/.28);
  const forward=(g.ball.x-helper.x)*Math.sin(helper.angle)+(g.ball.y-helper.y)*Math.cos(helper.angle);
  // A rebounder turning under the ball needs to square his chest
  // before extending both hands across the bounce.
  const across=(g.ball.x-helper.x)*Math.cos(helper.angle)-(g.ball.y-helper.y)*Math.sin(helper.angle);
  const square=1-ease((Math.abs(across)-.196)/.328)*ease((.587-forward)/.312);
  const reach=ready*ease((1.84-distance(helper,g.ball))/1.12)*ease((forward+.165)/.387)*square*
    (1-Math.max(near,offer,low));
  const grip=g.board.grip=Math.min(reach,(g.board.grip ?? 0)+dt/.161);
  if (grip>0) {
    helper.action='rebound';
    helper.progress=grip;
  }
}

function keepOnCourt(ball,f) {
  // Keep the rebound on the half court, including a long miss off the side.
  if (ball.y>-.98 && f.vy>0) f.vy *= -.62;
  if (Math.abs(ball.x)>7.19 && ball.x*f.vx>0) f.vx *= -.66;
}

function secure(g,p,f) {
  const ball=g.ball;
  g.board.id=p.id;
  const chest = hand(p,0,.5,1.36);
  const time=ball.z<=chest.z || f.vz>=0 ? .232 : clamp((ball.z-chest.z)/-f.vz,.166,.232);
  const path=flight(ball,chest,time);
  // Meet a low carom next to the knee. Save the approach relative
  // to the hips, which may still be turning as the player runs on.
  const offset=bearing(p,ball)-p.motion.heading;
  path.pickup={angle:Math.atan2(Math.sin(offset),Math.cos(offset)),gap:distance(p,ball)};
  beginReturn(g,path);
  p.action='rebound';
  p.progress=g.board.follow ?? 0;
}

// After a real seal, read the descending carom. A settled player can
// spring off the floor to meet a high rebound. Keep the normal pursuit
// for a long miss and let the existing race decide who wins the ball.
function reboundJump(g,p) {
  const b=g.ball,f=g.flight;
  if (!p.spring) {
    if (p.sealAt===undefined || g.time-p.sealAt>.318 || p.boxing || p.jump ||
        g.phase!=='shot' || !g.result || !f.miss || f.vz>=-1.6 || b.z<2.66 || b.z>3.076 ||
        !p.motion.left.contact && !p.motion.right.contact || Math.hypot(p.vx,p.vy)>1.51) return;
    const time=(Math.sqrt(f.vz*f.vz+2*gravity*(b.z-2.31))+f.vz)/gravity;
    const x=b.x+(f.vx-p.vx)*time-p.x, y=b.y+(f.vy-p.vy)*time-p.y;
    const reach=Math.hypot(x,y);
    const spot={x:b.x+f.vx*time,y:b.y+f.vy*time};
    // Only jump for a catch we can square up to. A ball behind
    // the shoulder needs a pivot on the ground, not a blind leap.
    const facing=x*Math.sin(p.motion.heading)+y*Math.cos(p.motion.heading);
    if (facing<-.015 || reach>.618 || distance(p,b)>.803 || g.players.some(q=>
      q!==p && distance(q,spot)<reach+.184)) return;
    const angle=reach>.112 ? Math.atan2(x,y) : p.angle;
    p.spring={start:g.time,duration:clamp(time+.19,.284,.381),angle};
  }
  const {start,duration}=p.spring;
  const age=g.time-start;
  if (age>=duration || !g.board) {
    p.jump=0;
    delete p.spring;
    return;
  }
  p.jump=elevation(age,0,duration);
  if (g.phase==='shot' || g.board.id===p.id) {
    const reach=ease(age/(duration*.438));
    p.progress=Math.max(p.action==='rebound' ? p.progress : 0,reach);
    p.action='rebound';
  }
}

// Full reach depends on both elevation and the amount the player has
// to extend forward. Leave a late jumper time to get his hands up.
function catchHeight(g,p,standing) {
  if (!p.spring) return standing;
  const {start,duration}=p.spring;
  const rise=elevation(g.time,start,duration);
  const reach=2.139*scaleOf[p.id]+rise-.173*ease((distance(p,g.ball)-.341)/.33);
  return g.time-start<duration*.405 ? 0 : Math.min(standing,reach);
}

function liveRebound(g,f) {
  const ball=g.ball,elapsed=f.elapsed-f.duration;
  keepOnCourt(ball,f);
  // A player who got to the spot first can secure the ball before a
  // runner arrives at the same distance. Never award it out of reach.
  const cost=p=>distance(p,ball)+.245*ease(Math.hypot(p.vx,p.vy)/4);
  const reach=elapsed>1.17 ? .84 : .714;
  const near=g.players.filter(p=>(!p.jump || p.spring) && distance(p,ball)<(ball.z>2.31 ? .96 : reach))
    .sort((a,b)=>cost(a)-cost(b))[0];
  if (!near) return;
  if (g.board.id!==near.id) {
    g.board.id=near.id;
    g.board.follow=0;
  }
  const gap=distance(near,ball);
  if (ball.z<2.8 && gap<.96 && f.vz<0) {
    near.action='rebound';
    near.progress=g.board.follow=ease((2.8-ball.z)/1.16)*ease((.96-gap)/.41);
  }
  if (ball.z>catchHeight(g,near,2.31) || (f.vz>0 && elapsed<.83)) return;
  takeBall(g,near.id,true);
  secure(g,near,f);
}

function rebound(g,f,dt) {
  const elapsed = f.elapsed-f.duration, ball = g.ball;
  keepOnCourt(ball,f);
  // When the shooter stays under the net or follows his miss, let the
  // ball drop directly into his hands for the next finish.
  const shooter = player(g);
  const selfReach=Math.max(elapsed>1.06 ? .658 : 0,catchRange(shooter,ball));
  const loose=elapsed>.29 && (ball.z>.31 || Math.abs(f.vz)<.84);
  // A leaping shooter closes both hands at full extension. Let the
  // ball come within that reach before starting the tuck to the chest.
  const catchAt=catchHeight(g,shooter,2.46);
  if (ball.z<=catchAt && (f.vz<0 || loose) && distance(shooter,ball)<selfReach) {
    secure(g,shooter,f);
    return;
  }
  let helper = player(g,g.board.id);
  let gap = distance(helper,ball);
  // A cutter can box out the first rebounder. Let the closest free player
  // take a loose bounce instead of pulling it through several bodies.
  if (elapsed>.61 && gap>.77) {
    for (const q of g.players) {
      if (q.id===g.owner || q.jump || distance(q,ball)>.7*gap) continue;
      helper=q;
      gap=distance(q,ball);
      g.board.id=q.id;
      g.board.grip=0;
    }
  }
  reachForBall(g,f,dt);
  const c=Math.cos(helper.angle), s=Math.sin(helper.angle);
  const x=ball.x-helper.x, y=ball.y-helper.y;
  const across=x*c-y*s, forward=x*s+y*c;
  const late=ease((elapsed-1.04)/.439);
  // Catch a long bounce at arm's length once aligned behind it.
  const extend=ease((elapsed-.99)/.13)*ease((ball.z-.52)/.439)*ease((.184-Math.abs(across))/.106);
  const reach=.571+.209*late+.164*extend*(1-late);
  // When the carom is at ankle height, step closer before collecting it.
  // A clean catch beside the hip can be taken below the knee. A late
  // arrival must get closer before reaching down between the shoes.
  const low=.599+.261*ease((gap-.461)/.114);
  if (helper.jump || ball.z>1.825 || gap>Math.min(reach,.435+.193*late+ball.z*.331) || g.board.grip<.985 ||
      forward<.257-.16*late || Math.abs(across)>.135+.47*late || ball.z<low*(1-late)) return;
  const scale=scaleOf[helper.id];
  g.board.gripAt=[across/scale,forward/scale,ball.z/scale];
  beginReturn(g,null);
  helper.action='rebound';
  helper.progress=g.board.grip;
}

function gatherOwnRebound(g,p,f) {
  const ball=g.ball;
  // Meet an overhead rebound before lowering it to the chest. Let the
  // hands carry the ball forward as the player runs under the net.
  const u=f.elapsed/f.duration;
  const early=ease((f.from.z-1.6)/.59);
  // On a running pickup the hands also have to get in front of the
  // next stride. Accelerate the low carom as both hands close on it.
  const carry=u+(1-u)*ease((u-.24)/.545);
  const overHead=p.spring ? ease((.522-f.pickup.gap)/.332) : 0;
  const grip=mix(carry,ease(u/(.565-.257*overHead)),early);
  ball.x=mix(f.from.x,f.to.x,grip);
  ball.y=mix(f.from.y,f.to.y,grip);
  const low=ease((1.91-f.from.z)/.44);
  if (low) {
    // Carry the ball around the moving thigh, then bring it to the
    // chest. The high catch above is still free to fall from the rim.
    const scale=scaleOf[p.id];
    const flex=ease((1.2-ball.z)/.48);
    const reach=mix(f.pickup.gap,(.5+.146*flex)*scale,ease(u/.312));
    const angle=p.motion.heading+f.pickup.angle*(1-ease(u/.81));
    const side=angle-p.angle;
    const aim=p.angle+Math.atan2(Math.sin(side),Math.cos(side))*(1-ease((u-.61)/.39));
    ball.x=mix(ball.x,p.x+reach*Math.sin(aim),low);
    ball.y=mix(ball.y,p.y+reach*Math.cos(aim),low);
  }
}

// The timed play ends on the original schedule. A player who gets to
// the rebound can still tuck it to his chest through the end of the replay.
function holdRebound(g) {
  const {id,held,gripAt,grip,follow}=g.board;
  const p=player(g,id);
  const t=g.time-held.start;
  p.action='rebound';
  const f=held.path;
  if (f) {
    f.elapsed=Math.min(t,f.duration);
    f.to=hand(p,0,.5,1.36);
    p.progress=mix(follow ?? 0,1,ease(t/(.61*f.duration)));
    parabola(g.ball,f);
    gatherOwnRebound(g,p,f);
  } else {
    p.progress=mix(grip,1,ease(t/.255));
    place(g.ball,hand(p,...gripAt),hand(p,0,.43,1.38),ease(t/.255));
  }
}

function beginReturn(g,path) {
  if (!g.practice && !g.match) {
    g.board.held={start:g.time,path};
    return;
  }
  g.help=null;
  g.board.start=g.time;
  g.phase = 'return';
  g.flight = path;
  for (const q of g.players) {
    delete q.boxing;
    delete q.boxMark;
    delete q.boxSide;
    delete q.sealAt;
    delete q.seal;
    delete q.breakAt;
    delete q.contestAt;
    delete q.challenge;
    delete q.headroom;
    delete q.defense;
    delete q.fake;
    delete q.pursuit;
    delete q.closeUntil;
    delete q.closeHand;
    delete q.feed;
    q.catchEntry=q.crossEntry=null;
    q.stroke=null;
    q.jump = q.progress = 0;
    q.action = 'idle';
  }
}

function feedShooter(g,dt) {
  const p = player(g), feeder = player(g,g.board.id), ball = g.ball;
  const age = g.time-g.board.start;
  const chest = hand(feeder,0,.43,1.38);
  if (!g.flight && age<.255) {
    feeder.action='rebound';
    const t = ease(age/.255);
    feeder.progress=mix(g.board.grip,1,t);
    // Secure the ball to the rebounder's chest as he pivots to pass.
    // Interpolate in body space so a turn never pulls it through his back.
    place(ball,hand(feeder,...g.board.gripAt),chest,t);
    return;
  }
  if (feeder!==p) {
    feeder.action='pass';
    feeder.progress=Math.min(1,.6+(g.flight?.elapsed ?? 0)*2.7);
  }
  if (!g.flight) {
    // With only a step between players the return is a short push.
    // Commit at the chest so a moving target cannot change the windup.
    const closing=Math.max(0,((p.x-feeder.x)*(feeder.vx-p.vx)+(p.y-feeder.y)*(feeder.vy-p.vy))/
      Math.max(.1,distance(feeder,p)));
    feeder.feed ??= ease((1.964-distance(feeder,p)+.232*closing)/.476);
    const release = hand(feeder,0,.69-.16*feeder.feed,1.5-.054*feeder.feed);
    const t = clamp((age-.255)/.172,0,1);
    feeder.progress = .25+.35*t;
    place(ball,chest,release,t*t);
    if (t===1) g.flight = flight(release,hand(p,0,.5,1.36),clamp(distance(feeder,p)/13,.19,.89));
    return;
  }
  const f = g.flight;
  f.elapsed = Math.min(f.duration,f.elapsed+dt);
  f.to = hand(p,0,.5,1.36);
  if (p===feeder && f.elapsed<f.duration) {
    p.action='rebound';
    p.progress=mix(g.board.follow ?? 0,1,ease(f.elapsed/(.61*f.duration)));
  } else {
    p.action='catch';
    p.progress=.55*clamp(1-(f.duration-f.elapsed)/Math.min(.23,f.duration),0,1);
  }
  parabola(ball,f);
  if (p===feeder) {
    gatherOwnRebound(g,p,f);
  } else {
    // A shooter cutting back towards the feeder may arrive ahead of the
    // pass. Keep the delivery in front while both players are moving.
    const c=Math.cos(p.angle),s=Math.sin(p.angle);
    const x=ball.x-p.x,y=ball.y-p.y;
    const reach=scaleOf[p.id]*.494;
    const depth=x*s+y*c;
    const correction=Math.max(0,reach-depth)*ease((reach+.21-Math.hypot(x,y))/.21);
    ball.x+=s*correction;
    ball.y+=c*correction;
  }
  spin(ball,bearing(f.from,f.to),dt*6.7);
  if (f.elapsed>=f.duration) {
    delete feeder.feed;
    Object.assign(g,{lastCatch:g.time,flight:null,board:null,phase:'live',meter:0,
      dribble:0,points:0,timing:'',result:'',detail:'',layup:false,dunk:null});
    shotWindow(g);
  }
}

function tick(g, input, dt) {
  g.time += dt;
  if (g.match?.next && g.time>=g.match.next.at) {
    if (g.match.winner) g.phase='over';
    else startPossession(g,g.match.next.id);
    return;
  }
  if (g.clock!==null && g.phase !== 'shot') {
    g.clock -= dt;
    if (g.clock <= 1e-9) {
      g.clock = 0;
      g.phase = 'over';
      g.result = 'Shot clock violation';
      g.detail = 'Get your shot off before the clock runs out.';
      return;
    }
  }
  let handlerInput=g.match ? controls(g.match,input,g.owner) : input;
  if (g.match && !controlled(g.match,g.owner)) {
    handlerInput=attack(g,player(g),hoop);
    if (handlerInput.cross) crossBall(g,handlerInput.cross);
    if (handlerInput.shoot && !(handlerInput.dunk && startDunk(g,handlerInput.dunk))) shootBall(g,true);
    if (handlerInput.release) shootBall(g,false);
  }
  move(g,handlerInput,dt,input);
  if (g.phase==='return') {
    feedShooter(g,dt);
    return;
  }
  if (g.phase === 'live') handleBall(g,dt);
  if (g.phase === 'pass') movePass(g,dt);
  if (g.phase !== 'shot') shotWindow(g);
  if (g.phase === 'gather') gather(g);
  else if (g.phase === 'shot') moveShot(g,dt);
}

// Clamp simulation steps so a slow frame cannot tunnel through a defender.
export function step(g, input = {}, dt = 1/120, onStep) {
  while (dt > 1e-9 && g.phase !== 'over') {
    const slice = Math.min(1/120, dt);
    tick(g,input,slice);
    for (const p of g.players) {
      if (p.spring || p.sealAt!==undefined) reboundJump(g,p);
      p.motion = footwork(p,slice,g);
    }
    clearSteps(g);
    if (g.shootOnCatch && g.phase==='live' && !g.cross?.after) {
      g.shootOnCatch = false;
      shoot(g,true);
    }
    onStep?.(g);
    dt -= slice;
  }
}
