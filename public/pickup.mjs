// Individual half-court games share the live game's arc and ball physics.
// A jersey belongs to a player. Offense and defense change on every check
// or defensive rebound. The human always controls the same pair of feet.
export const games={'1x1':'1×1','21':'21'};

// IDs refer to the same six fictional players as the read board. Keep the
// two jerseys on opposite sides even when possession changes.
export const tide=[7,11,22], flare=[4,15,32];
export const validDuel=ids=>Array.isArray(ids) && ids.length===2 &&
  tide.includes(ids[0]) && flare.includes(ids[1]);

// Match controls use permanent jerseys. "human" is the local camera and
// HUD selection. Online the simulation consults the two seats instead.
export const controlled=(m,id)=>m.seats ? m.seats.includes(id) : id===m.human;
export const controls=(m,input,id)=>m.seats ? input[id] ?? {} : input;
export const handsUp=(m,id)=>m.seats ? !!m.raised[id] : m.hands;

export function createMatch(mode,duel,bots) {
  if (!Object.hasOwn(games,mode)) throw new RangeError('Unknown pickup game');
  const exact=mode==='21';
  if (duel!==undefined && (exact || !validDuel(duel))) throw new RangeError('Choose a Tide and a Flare player for 1×1');
  const shared=bots!==undefined;
  if (shared && (duel || !(exact ? bots===1 || bots===2 : bots===0))) {
    throw new RangeError('Choose a private duel or one or two bots in 21');
  }
  const ids=exact ? bots===2 ? [7,4,15,22] : [7,4,15] : duel ? [...duel] : [7,4];
  return {
    ...(shared ? {seats:ids.slice(0,2),raised:{}} : {}),
    mode, ids, human:ids[0], target:exact ? 21 : 11, checks:0, winner:null, next:null,
    stats:Object.fromEntries(ids.map(id=>[id,{
      points:0,made:0,shots:0,boards:0,...(exact ? {freeMade:0,freeShots:0} : {}),
    }])),
  };
}

export function beyondArc(p,range) {
  return Math.abs(p.x)>6.48 || (p.y< -4.3 && range>7);
}

export function takeBall(g,id,rebound=false) {
  const m=g.match;
  const changed=id!==g.owner;
  g.owner=id;
  for (const p of g.players) p.team=p.id===id ? 'offense' : 'defense';
  if (m.seats) m.raised={};
  else m.hands=false;
  // A blocked putback can come straight back to the same player.
  // Remember repeated misses until someone else controls the ball.
  m.putbacks=rebound && !changed ? (m.putbacks??0)+1 : 0;
  m.attack=null;
  m.escape=null;
  m.primary=null;
  m.free=0;
  m.clear=rebound && changed;
  if (rebound) m.stats[id].boards++;
}

// Restart at the top or line up outside the lane for a free throw.
// Alternate sides on successive trips so both defenders see both caroms.
export function checkBall(g,id) {
  const m=g.match, free=m.next?.free ?? 0;
  m.checks++;
  m.next=null;
  takeBall(g,id);
  m.free=free;
  const defenders=m.ids.filter(n=>n!==id);
  const flip=m.stats[id].made%2 ? -1 : 1;
  for (const p of g.players) {
    const handler=p.id===id;
    if (p.id===15 && m.mode==='21') p.gold=true;
    if (m.seats && p.id===22) p.violet=true;
    if (p.id===defenders[2]) {
      // The fourth player waits on the weak side, outside the lane.
      p.x=free ? -3.72*flip : -2.78;
      p.y=free ? -6.4 : -4.23;
    } else if (free) {
      p.x=handler ? 0 : (p.id===defenders[0] ? -2.91 : 2.91)*flip;
      p.y=handler ? -6.16 : -3.48;
    } else if (!handler && id===m.human && m.lastBasket==='arc') {
      // Take away some of the cushion after a two.
      p.x=-.24;
      p.y=p.id===32 ? -7.2 : -7.55;
    } else if (!handler && p.id===32) {
      // Vale backs up to the elbow, conceding a longer jump shot.
      p.x=-.19;
      p.y=-6.29;
    } else {
      const low=p.id===defenders[1];
      p.x=handler ? -.65 : low ? 2.78 : -.06;
      p.y=handler ? -8.97 : low ? -4.23 : -7.03;
    }
  }
}

export function scoreAttempt(g,made) {
  const m=g.match, id=g.owner, line=m.stats[id];
  const exact=m.mode==='21';
  if (m.free) line.freeShots++;
  else line.shots++;
  if (!made) return;
  if (m.free) line.freeMade++;
  else line.made++;
  line.points+=g.points;
  if (!exact && !m.seats && id===m.human) {
    m.lastBasket=g.points===2 ? 'arc' : g.dunk || g.layup ? 'rim' : null;
  }
  const bust=exact && line.points>m.target;
  if (bust) line.points=15;
  else if (line.points>=m.target) m.winner=id;

  // In 21 a make earns up to three consecutive one-point free throws.
  // Sink all three and keep the ball at the top. A miss is always live.
  const keep=exact && !bust;
  const free=keep && !m.winner && m.free<3 ? m.free+1 : 0;
  const next=m.ids[(m.ids.indexOf(id)+1)%m.ids.length];
  m.next={id:keep ? id : next,free,bust,at:g.time+(bust ? 1.55 : .96)};
}

// A hand in front of the shooting shoulder can spoil a quick layup.
// A trailing defender has to get back into the lane first.
export function stoppedAtRim(g,h,hoop) {
  const range=Math.max(.35,Math.hypot(hoop.x-h.x,hoop.y-h.y));
  return g.players.some(d=>{
    if (d===h || d.contestAt===undefined || g.time-d.contestAt<.075) return false;
    const dx=d.x-h.x,dy=d.y-h.y;
    const front=(dx*(hoop.x-h.x)+dy*(hoop.y-h.y))/range;
    // Ellis extends around a late shoulder. Vale can still meet the ball
    // with an earlier, longer reach. A square contest beats either finish.
    const extra=(d.id===32 ? .18 : 0)-(h.id===22 ? .13 : 0);
    const across=Math.abs(dx*(hoop.y-h.y)-dy*(hoop.x-h.x))/range;
    return front>.44 && Math.hypot(dx,dy)<1.61+extra && across<.97+extra;
  });
}
