// The control axes always stay court-relative. Keep the player and the rim
// inside the same shot, even when playing from a corner on a narrow phone.
const {sin,cos,hypot,min,max,exp,atan2,atan,tan,abs} = Math;
const clamp = (x,lo=0,hi=1) => max(lo,min(hi,x));
const mix = (a,b,t) => a+(b-a)*t;
const getPlayer = (g,id=g.owner) => g.players.find(p=>p.id===id);

// Raise the lens gradually when a player cuts across the camera lane.
function traffic(g,handler,ex,ey,lead=0,origin=handler) {
  const dx = ex-origin.x, dy = ey-origin.y;
  const length = hypot(dx,dy);
  let obstacle = 0;
  for (const p of g.players) {
    if (p===handler) continue;
    const x = p.x-origin.x+lead*((p.vx ?? 0)-(origin.vx ?? 0));
    const y = p.y-origin.y+lead*((p.vy ?? 0)-(origin.vy ?? 0));
    const along = (x*dx+y*dy)/length;
    const offset = abs(x*dy-y*dx)/length;
    const between = clamp((along-.2)/.73)*clamp((length-along)/1.4);
    obstacle=max(obstacle,between*clamp((1.42-offset)/.986));
  }
  return obstacle;
}

export function follow(g,pivot,dt,aspect,high) {
  const handler = getPlayer(g);
  let x = handler.x, y = handler.y;
  if (g.match) {
    // Keep the defender in frame even when the ball handler turns the
    // corner. A check at the top is a cut, a rebound is a continuous pan.
    const xs=g.players.map(p=>p.x);
    // The closest player occupies more of a phone's width. Weight
    // his side of the court accordingly when the third player is deep.
    const center=(min(...xs)+max(...xs))*.5;
    const middle=g.match.mode==='21' ? mix(center,x,.25*clamp((abs(x-center)-.5)/1.2)*
      clamp((min(...g.players.filter(p=>p!==handler).map(p=>p.y))-handler.y)/1.76)) : center;
    x=mix(x,middle,clamp((abs(x-middle)-.47)*.76));
    y=min(...g.players.map(p=>p.y));
    if (pivot.check!==g.match.checks) {
      Object.assign(pivot,{x,y,shot:0,crowd:0,room:0,need:0,lastFit:0,check:g.match.checks});
    }
  }
  if (g.phase==='pass' && g.flight) {
    const receiver = getPlayer(g,g.receiver);
    const t = clamp(g.flight.elapsed/g.flight.duration*1.14);
    x = mix(x,receiver.x,t);
    y = mix(y,receiver.y,t);
  }
  const inFlight = !g.dunk && (g.practice || g.match ? g.phase==='shot' && !g.result : g.phase==='shot' || g.timing!=='');
  // A narrow viewport needs to keep up with a fast cross-court pass.
  const pan = g.practice && g.phase==='pass' ? 7*clamp(1.16-aspect) : 0;
  const track = 1-exp(-dt*(13+pan));
  pivot.x = mix(pivot.x,x,track);
  pivot.y = mix(pivot.y,y,track);
  pivot.shot = mix(pivot.shot,Number(inFlight),1-exp(-dt*5.2));
  if (high) {
    return cameraView({eye:[0,-15.3,11.1],aim:[0,-5.7,.7],size:max(.73,aspect*.535)},aspect);
  }
  const lift = pivot.shot;
  const phone = clamp((1.18-aspect)/.67);
  // Move closer for a finish, then rise over the trailing guard before
  // he crosses the camera line. Keep the same side of the court in view.
  const paint=g.practice || g.match ? clamp((pivot.y+5.73)/2.86)*clamp((5.15-abs(pivot.x))/2.79)*(1-phone*.63) : 0;
  const wing = clamp(abs(pivot.x)/6.7);
  const close = clamp((pivot.y+5)/3);
  const ex = clamp(pivot.x*1.28+1.23,-8.55,8.55);
  const partner=g.play && (g.phase==='live' || g.phase==='pass') ? getPlayer(g,g.play.id) : null;
  let ey=pivot.y-4.09-wing*.47-close*.837-lift*.68+phone*.18+paint*.973;
  // A guard cutting after a pass to the wing starts behind the
  // follow camera. Ease back to see him approach the ball and
  // return to the normal height as he gets to the rim.
  const wide=partner ? clamp((abs(handler.x-partner.x)-4.96)/2.43) : 0;
  const behind=partner ? clamp(4.04+1.24*wide*phone+ey-partner.y,0,6.37) : 0;
  const retreat=pivot.retreat ?? 0;
  pivot.retreat=mix(retreat,behind,1-exp(-dt*(behind>retreat ? 5.94 : 2.71)));
  ey-=pivot.retreat;
  const crowd=traffic(g,handler,ex,ey);
  const ahead=max(crowd,paint ? traffic(g,handler,ex,ey,.168*min(1,paint*4))*.927 : 0);
  const speed=ahead>(pivot.crowd ?? 0) ? 4.55+1.25*paint : 4.55;
  pivot.crowd=mix(pivot.crowd ?? 0,ahead,1-exp(-dt*speed));
  const ez = 2.164+wing*1.18+close*1.23+lift*.47+pivot.crowd*(1.52+paint*.931)-.269*paint+.428*pivot.retreat;
  const near = atan2(pivot.x-ex,pivot.y-ey);
  const far = atan2(-ex,-1.66-ey);
  // Feed the active two-man game into the follow shot. Share room
  // with the cutter on a phone, then ease back behind the new owner.
  // Never spin the camera around for a teammate trailing the play.
  if (partner && pivot.mate!==partner.id) pivot.pair=0;
  pivot.mate=partner?.id;
  let yaw=mix(near,far,.51+lift*.08);
  if (g.practice && (partner || pivot.pair>.0001)) {
    const look=partner ? atan2(partner.x-ex,partner.y-ey) : yaw;
    const visible=partner ? clamp((partner.y-ey-.74)/2.37) : 0;
    const offset=clamp(look-yaw,-.946,.946);
    const center=(min(near,far,yaw+offset)+max(near,far,yaw+offset))*.5;
    const excess=max(0,abs(offset)-atan(.641*max(.38,aspect*.535)));
    const limit=.29+.122*wide*phone;
    const shift=clamp(center-yaw,-limit,limit)*clamp(excess/.227)*visible;
    const alpha=1-exp(-dt*9.17);
    pivot.pan=mix(pivot.pan ?? 0,shift,1-exp(-dt*13.8));
    pivot.look=mix(pivot.look ?? 0,pivot.pan,alpha);
    pivot.pair=mix(pivot.pair ?? 0,visible,1-exp(-dt*6.86));
    yaw+=pivot.look;
  } else pivot.pair=pivot.look=pivot.pan=0;
  const dx=sin(yaw),dy=cos(yaw);
  const span = max(.353+wing*.049,(.51+.037*close+.071*lift-.031*paint)*aspect,
    1.409*tan(.5*abs(near-far)));
  const footing = atan2(-ez,(pivot.x-ex)*dx+(pivot.y-ey)*dy);
  const basket = atan2(3.12+lift*1.59-ez,-ex*dx+(-1.66-ey)*dy);
  const low = footing+atan((.564-phone*.253)*span/aspect);
  const top = basket-atan((.488-phone*.259)*span/aspect);
  const pitch = mix(low,top,.405+.35*lift)-(.019+.023*lift)*paint;
  const tilt = g.practice || g.match ? min(pitch-.052*phone,footing+atan((.688-phone*.17)*span/aspect)) : pitch;
  let lens = cameraView({eye:[ex,ey,ez],aim:[ex+dx,ey+dy,ez+tan(tilt)],size:span},aspect);
  if (g.dunk) lens=trackDunk(lens,g,handler,pivot,aspect);
  else delete pivot.side;
  if ((g.practice || g.match || g.dunk) && g.ball) fitBall(lens,g,pivot,dt,aspect,handler,partner);
  return lens;
}

// During a committed finish, ease down toward the open shoulder.
// Pick one side on the plant and keep it through landing, even if a
// defender runs between the lens and hoop. Never move the high camera.
function trackDunk(lens,g,p,pivot,aspect) {
  const smooth=t=>{ t=clamp(t); return t*t*(3-2*t); };
  const time=g.time-g.start;
  const {release,angle,cy,cx}=p.form;
  const after=time-release;
  const t=smooth(time/(release-.041))*(1-smooth((after-.118)/.666));
  if (!t) return lens;
  if (pivot.side===undefined) {
    const target=clamp(1.113*p.finishHand-angle*.84,-1.345,1.345);
    const strike={x:cx,y:cy};
    let cost=Infinity;
    for (const a of [1.124,.785,1.32,-1.111,-.802,-1.348,.424,-.412]) {
      const ex=cx+3.46*sin(a),ey=cy-3.46*cos(a);
      const block=traffic(g,p,ex,ey,.17,strike);
      // Avoid looking directly down the extended arm. Leave space
      // between the player's face and the net on either approach.
      const reach=-cx*cos(a)+(-1.66-cy)*sin(a);
      const overlap=clamp((.55-abs(reach))/.41);
      const loss=.84*abs(a-target)+1.85*block+.177*abs(a-.28)+2.36*overlap;
      if (loss<cost) {cost=loss; pivot.side=a;}
    }
  }
  const a=pivot.side;
  const ex=pivot.x+3.46*sin(a),ey=pivot.y-3.46*cos(a);
  const x=mix(lens.eye[0],ex,t),y=mix(lens.eye[1],ey,t);
  const z=mix(lens.eye[2],2.171+.61*pivot.crowd,t);
  const [dx,dy,dz]=lens.forward;
  const aim=[mix(lens.eye[0]+3.68*dx,pivot.x*.73,t),
    mix(lens.eye[1]+3.68*dy,mix(pivot.y,-1.66,.287),t),
    mix(lens.eye[2]+3.68*dz,1.635+.467*p.jump,t)];
  const size=mix(lens.span[0],max(.452,.457*aspect),t);
  return cameraView({eye:[x,y,z],aim,size},aspect);
}

function fitBall(lens,g,pivot,dt,aspect,handler,partner) {
  const ball=g.ball;
  // When a hard push, reversal or long rebound travels beyond the
  // normal frame, widen just enough for the entire ball to stay visible.
  // Hold that room over the next bounce and ease it back on the catch.
  const [ex,ey,ez]=lens.eye;
  const x=ball.x-ex,y=ball.y-ey,z=ball.z-ez;
  const dot=a=>x*a[0]+y*a[1]+z*a[2];
  const radius=.145; // Include 24 mm around the ball.
  const reach=max(abs(dot(lens.right))+radius,(abs(dot(lens.up))+radius)*aspect);
  const ballFit=reach/(.842*max(1,dot(lens.forward)));
  const span=lens.span[0];
  const extent=(p,z,margin)=>{
    const x=p.x-ex,y=p.y-ey;
    const depth=a=>x*a[0]+y*a[1]+(z-ez)*a[2];
    return max(abs(depth(lens.right)),abs(depth(lens.up))*aspect)/
      (margin*max(1,depth(lens.forward)));
  };
  // A return pass can bring the new owner into the foreground
  // before his feet enter the shot. Ease out just before the catch.
  const catchUp=g.phase==='pass' && g.flight ?
    1-clamp((g.flight.duration-g.flight.elapsed)/0.186)**1.135 : 0;
  const feet=g.phase==='pass' && g.flight ? extent(getPlayer(g,g.receiver),0,.756)*catchUp :
    extent(handler,handler.action==='dunk' ? handler.jump : 0,.756);
  const hoop=extent({x:0,y:-1.66},3.05,.789);
  const phone=clamp((1.12-aspect)/.63);
  const duo=partner ? min(span*(1.809+.324*phone),
    max(extent(partner,0,.803-.136*phone),extent(partner,2,.847-.153*phone))) : 0;
  const extra=max(0,duo-span)*(pivot.pair ?? 0);
  // A teammate can change direction suddenly. Cap the rate of the
  // resulting zoom while retaining enough room for the live ball.
  const heldPair=pivot.extra ?? 0;
  pivot.extra=mix(heldPair,extra,1-exp(-dt*14));
  const team=span+pivot.extra;
  let need=max(ballFit,feet,hoop,team)-span;
  if (g.match) {
    for (const p of g.players) {
      need=max(need,extent(p,0,.79)-span,extent(p,2+p.jump,.82)-span);
    }
  }
  const rate=dt>0 ? max(0,(need-(pivot.need ?? need))/dt) : 0;
  pivot.need=need;
  const held=pivot.room ?? 0;
  // Start widening while a hard dribble is still inside the frame.
  // Measure the motion on screen so a camera pan cancels out.
  const width=(abs(dot(lens.right))+radius)/(.842*max(1,dot(lens.forward)));
  const approach=dt>0 ? (width-(pivot.lastFit ?? width))/dt : 0;
  pivot.lastFit=width;
  const dribble=g.phase==='live' ? width-span+0.105*clamp(approach,0,4.64*span) : 0;
  const ahead=max(dribble,need+0.122*min(3.21*span,rate));
  const open=mix(held,ahead,1-exp(-dt*9.41));
  pivot.room=max(need,open,held*exp(-dt*2.5));
  lens.span=[span+pivot.room,(span+pivot.room)/aspect];
}

export function cameraView({eye,aim,size}, aspect) {
  const [dx,dy,dz] = aim.map((value,i) => value-eye[i]);
  const d = Math.hypot(dx,dy,dz), flat = Math.hypot(dx,dy);
  const forward = [dx/d,dy/d,dz/d];
  const right = [dy/flat,-dx/flat,0];
  const up = [-dx*dz/(flat*d),-dy*dz/(flat*d),flat/d];
  return { eye, forward, right, up, span:[size,size/aspect] };
}

// Choose an open three-quarter angle for a paused photo. Stay on the court
// side of the fence and clear the hoop support, even along the baseline.
export function photoAngle(game,p) {
  const hand = p.action==='cross' && p.progress>.46 ? -p.hand : p.hand;
  const forward = p.motion.heading;
  let best, cost=Infinity;
  for (const turn of [.69,-.69,1.05,-1.05,1.36,-1.36,.32,-.32,1.92,-1.92,2.4,-2.4]) {
    const angle=forward+turn*hand;
    const x=p.x+3.16*sin(angle), y=p.y+3.16*cos(angle);
    const fence = 3*max(0,abs(x)-8.46,y-.96);
    const post = 4*clamp(1.05-hypot(x,y-.35));
    const score=fence+post+2.7*traffic(game,p,x,y)+abs(turn-.69)*.24;
    if(score<cost) { best=angle; cost=score; }
  }
  return best;
}

export function photoView(p,aspect,angle,tilt,zoom,players=[]) {
  const tall=p.action==='contest' || p.action==='layup' || p.action==='shoot' || p.action==='dunk';
  const height=(tall ? 2.45 : 1.93)+p.jump;
  const range=3.16-.62*zoom;
  const z=height*.5+.52*zoom+.37*p.jump-(tall ? 0 : .045);
  const c=cos(angle),s=sin(angle);
  // Leave room for the defender in a landscape action shot. A close-up
  // or portrait orientation always centres the player you picked.
  let shift=0, closest=3.3;
  for (const q of players) {
    if (q.team===p.team) continue;
    const x=q.x-p.x,y=q.y-p.y,d=hypot(x,y);
    if (d>=closest) continue;
    closest=d;
    shift=clamp(.39*(x*c-y*s),-.45,.45)*clamp((3.3-d)/1.14);
  }
  shift*=clamp((aspect-1.11)*2)*clamp(1-zoom*1.72);
  const aim=[p.x+shift*c,p.y-shift*s,z];
  // Pull the orbit in before the padded post crosses the lens. Test
  // the line to the subject as well as the camera's final position.
  const clearance=(y,length)=>{
    const along=clamp((y-aim[1])*c-aim[0]*s,0,length);
    return hypot(aim[0]+s*along,aim[1]+c*along-y);
  };
  const baseline=.48+.78*clamp((clearance(.98,range)-.58)/.71);
  const reach=min(range,(8.53-Math.sign(s)*aim[0])/abs(s),c>0 ? (baseline-aim[1])/c : range);
  // On a steep upward drag stay below the glass and hanging net.
  const ceiling=2.46+1.6*max(0,clearance(-.94,reach)-1.31);
  const eye=[aim[0]+s*reach,aim[1]+c*reach,clamp(z+tilt*reach,.18,ceiling)];
  const distance=hypot(reach,eye[2]-z);
  const size=max(.823,aspect*height*.591)*(1-.638*zoom)/distance;
  const lens=cameraView({eye,aim,size},aspect);
  lens.focus=distance;
  return lens;
}

export function project(camera, point, z, width, height) {
  const v = [point.x,point.y,z].map((x,i) => x-camera.eye[i]);
  const dot = axis => axis[0]*v[0]+axis[1]*v[1]+axis[2]*v[2];
  const depth = dot(camera.forward);
  const x = dot(camera.right)/Math.max(.01,depth)/camera.span[0];
  const y = dot(camera.up)/Math.max(.01,depth)/camera.span[1];
  return [(1+x)*width/2, (1-y)*height/2];
}
