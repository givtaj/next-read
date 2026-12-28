// Opponents only send movement, crossover and shot inputs. The same
// acceleration, contact, gather and shot meter apply to every player.
const {abs,hypot,min,max,sign}=Math;
const dist=(a,b)=>hypot(a.x-b.x,a.y-b.y);

function toward(p,x,y,sprint=false) {
  const scale=max(.82,hypot(x-p.x,y-p.y));
  return {x:(x-p.x)/scale,y:(y-p.y)/scale,sprint};
}

function sizeUp(g,p,guard) {
  const i=g.match.stats[p.id].shots;
  // Read the defender's lead foot. When squared up, alternate shoulders
  // and mix in a pull-up or a jab before the change of pace.
  const skew=guard.x-p.x;
  const bell=p.id===15;
  const side=abs(p.x)>4 ? -sign(p.x) : abs(skew)>.74 ? -sign(skew) :
    (bell ? 1 : -1)*[1,-1,1,-1,-1,1][i%6];
  const pull=(p.id===32 ? [0,2.6,0,0,3.3,0] : bell ? [4.1,0,7,2.7,0,4.7] : [0,7,3.8,0,5.2,7])[i%6];
  return {side, start:g.time, cross:false, pull};
}

// Small, reproducible errors in the opponent's release. Long shots are
// harder. Getting a hand up on the gather makes the shooter hurry or hang.
function release(g,p) {
  // After two failed putbacks, go up for a short jumper instead of
  // repeatedly tapping the same layup into a planted pair of defenders.
  if (g.match.putbacks>=2) return {release:g.meter>=.59};
  if (g.atRim) return {release:g.meter>=.12};
  const stats=g.match.stats[p.id];
  if (g.match.free) {
    const beat=((stats.freeShots+1)*.618034+p.id*.093)%1;
    const error=(stats.freeShots%2 ? -1 : 1)*(.032+.134*beat);
    return {release:g.meter>=.62+error};
  }
  const attempt=stats.shots;
  const beat=((attempt+1)*.618034+p.id*.37)%1;
  const rushed=g.players.some(q=>q!==p && q.contestAt!==undefined && g.time-q.contestAt>.05);
  const error=.019+.084*beat+.024*min(1,g.range/7)+(rushed ? .082 : 0)*g.coverage;
  return {release:g.meter>=.62+(attempt%2 ? -1 : 1)*error};
}

// Choose a gap once instead of oscillating between defenders under the
// hoop. Re-evaluate the route if another runner closes that gap.
function clearPath(g,p,hoop) {
  const m=g.match;
  let route=m.escape;
  if (!route || (g.time-route.start>.4 && route.remaining-dist(route,p)<.36)) {
    let best=Infinity;
    for (const a of [-1.38,-1.06,-.73,-.37,0,.37,.73,1.06,1.38]) {
      const x=6.98*Math.sin(a),y=hoop.y-7.94*Math.cos(a);
      const d=hypot(x-p.x,y-p.y),nx=(x-p.x)/d,ny=(y-p.y)/d;
      let cost=d+.24*abs(a);
      for (const q of g.players) {
        if (q===p) continue;
        const dx=q.x-p.x,dy=q.y-p.y;
        const along=dx*nx+dy*ny;
        if (along<0 || along>d) continue;
        cost+=max(0,1.68-abs(dx*ny-dy*nx))*max(0,4.2-along);
      }
      if (cost<best) {
        best=cost;
        route=m.escape={x,y,start:g.time,remaining:d};
      }
    }
  } else if (g.time-route.start>.4) {
    route.start=g.time;
    route.remaining=dist(p,route);
  }
  return toward(p,route.x,route.y,true);
}

export function attack(g,p,hoop) {
  if (g.phase==='gather') return g.dunk ? {} : release(g,p);
  if (g.phase!=='live') return {};
  const m=g.match;
  if (m.free) {
    m.attack ??= {start:g.time};
    return {shoot:g.time-m.attack.start>.57};
  }
  if (m.clear) {
    if (m.mode==='21') return clearPath(g,p,hoop);
    // Stay on the near side of traffic and get both feet outside.
    const side=sign(p.x)||p.hand;
    return toward(p,side*min(5.3,abs(p.x)+1.4),-9.78,true);
  }
  const guard=g.players.filter(q=>q!==p).sort((a,b)=>dist(p,a)-dist(p,b))[0];
  const plan=m.attack ??= sizeUp(g,p,guard);
  const age=g.time-plan.start;
  const gap=dist(guard,p);
  const {side,pull}=plan;
  if (m.putbacks>=2) {
    if (age<.53 && g.range<2.35) {
      return toward(p,(sign(p.x)||side)*2.65,-3.84);
    }
    return {shoot:true};
  }
  if (age<.41) return {};
  const attempt=m.stats[p.id].shots;
  const power=p.id===32;
  const slam=power ? attempt%2===0 : attempt>0 && attempt%3===(p.id===15 ? 1 : 0);
  if (g.range<2.17 && !g.cross && slam) {
    return {shoot:true,dunk:p.id===15 ? 'Windmill' : 'Tomahawk'};
  }
  // At twenty, a deep make would send the shooter back to fifteen.
  const needOne=m.stats[p.id].points===20 && g.shotValue===2;
  if (g.range<=1.56 || age>3.74 && !needOne) return {shoot:true};
  if (!needOne && age>.84 && !g.cross &&
      ((pull && g.range<=pull+.48 && (gap>1.45 || age>1.52)) ||
        (gap>2.75 && g.range<(power ? 3.4 : 7.68)))) return {shoot:true};
  if (age<.88) return {x:side*.31,y:.05};
  const nx=(hoop.x-p.x)/g.range,ny=(hoop.y-p.y)/g.range;
  const front=nx*(guard.x-p.x)+ny*(guard.y-p.y);
  const across=ny*(guard.x-p.x)-nx*(guard.y-p.y);
  if (!plan.cross && front>.45 && gap<2.34 && g.range>3.4 && g.time>=p.nextCross) {
    // Read the feet on a second trip. A guard crowding the pull-up gets
    // a retreat. Attack a leaning defender's outside hip with the same
    // hand, or protect the switch behind the back against a high press.
    const counter=attempt>0 && !slam && !needOne;
    let move;
    if (counter && gap<1.53 && pull && g.range<pull+1.42) move='snatch';
    else if (p.hand!==side) {
      if (counter && front<1.32) move='wrap';
      else if (counter && !power && abs(across)<.42) move='legs';
      else move='cross';
    } else if (counter && across*side<-.23) move='inout';
    else if (counter && gap>1.76 && !power) move='hesi';
    else if (counter && gap<1.61 && (!pull || pull>5 && pull<6.5) && !power) move='double';
    if (move) {
      plan.cross=true;
      return {cross:move,x:side*.5,y:.36};
    }
  }
  // Get a shoulder beyond the defender, then bend back to the hoop.
  const evade=front>.14 && abs(across)<1.12 && gap<2.49 && g.range>2.55;
  const bend=evade ? side*min(.89,g.range*.23) : 0;
  return {x:nx+ny*bend,y:ny-nx*bend,sprint:age>1.05};
}

// Send runners to different sides of a carom. As soon as the ball bounces
// off the floor, leave the prediction behind and follow the actual bounce.
export function chaseMiss(g,p) {
  const f=g.flight, {spot}=g.board;
  const tracking=f.elapsed-f.duration>.77;
  const x=tracking ? g.ball.x+.17*f.vx : spot.x-.1*(spot.x-f.to.x);
  const y=tracking ? g.ball.y+.17*f.vy : spot.y-.1*(spot.y-f.to.y);
  const dx=p.x-x,dy=p.y-y, d=hypot(dx,dy)||1;
  const space=tracking ? .3 : .43;
  const run=toward(p,x+space*dx/d,y+space*dy/d,true);
  for (const q of g.players) {
    if (p===q) continue;
    const along=(q.x-p.x)*run.x+(q.y-p.y)*run.y;
    const side=(q.x-p.x)*run.y-(q.y-p.y)*run.x;
    if (along<0 || along>min(2.42,d-.28) || abs(side)>1.24) continue;
    const turn=(sign(side)||p.hand)*min(1.7,(1.31-abs(side))*1.6);
    return {x:run.x-turn*run.y,y:run.y+turn*run.x,sprint:true};
  }
  return run;
}
