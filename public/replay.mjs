// Only retain poses from this attempt. Sampling the simulation steps lets the
// half-speed view keep up even on a display that rendered the play at 60 Hz.
export function recordPossession() {
  const frames = [];
  let sideline;
  function record(g) {
    if (frames.length && g.time-frames.at(-1).time<1/180 && g.phase!=='over') return;
    // Shoot the sequence from the open side of the first cut. Choosing it
    // once for the whole replay avoids a camera flip during the crossover.
    if (g.cross && !sideline) {
      const handler = g.players.find(p=>p.id===g.owner);
      sideline = Math.cos(g.cross.angle)*handler.hand>0 ? -1 : 1;
    }
    frames.push({
      time: g.time, owner: g.owner, ball: { ...g.ball },
      players: g.players.map(p => ({ ...p })),
      passTo: g.phase==='pass' ? g.receiver : null,
      travel: g.flight ? g.flight.elapsed/g.flight.duration : 0,
      shot: !!g.timing, dunk: g.dunk, rimAt: g.rimAt,
    });
  }
  function at(progress) {
    const time = frames[0].time+progress*(frames.at(-1).time-frames[0].time);
    let low = 0, high = frames.length-1;
    while (low<high) {
      const mid = (low+high)>>1;
      if (frames[mid].time<time) low = mid+1;
      else high = mid;
    }
    return {...frames[low],sideline:sideline ?? 1};
  }
  return {
    record, at,
    get duration() { return frames.length ? frames.at(-1).time-frames[0].time : 0; },
  };
}

// Courtside tracking shot, then a cut to the rim for the last part of the arc.
export function courtside(g, progress, aspect) {
  const handler = g.players.find(p => p.id===g.owner);
  const receiver = g.players.find(p => p.id===g.passTo);
  const t = Math.min(1,g.travel);
  const ease = t*t*(3-2*t);
  const x = handler.x+(receiver ? (receiver.x-handler.x)*ease : 0);
  const y = handler.y+(receiver ? (receiver.y-handler.y)*ease : 0);
  if (g.dunk) {
    // Stay beside the takeoff through the landing. The ball passes
    // through the net too quickly for a second cut on the shot.
    const side=handler.finishHand;
    const rise=Math.min(1,handler.progress/.54);
    const lift=rise*rise*(3-2*rise);
    const eye=[x+side*3.93,y-1.29,1.42+lift*.656];
    const aim=[x*.716,y*.73-1.66*.27,1.51+handler.jump*.637];
    return {eye,aim,size:Math.max(.437,aspect*.485)};
  }
  const gathering = handler.action==='shoot' || handler.action==='layup';
  const lift = g.shot ? 1 : gathering ? Math.min(1,handler.progress/.6) : 0;
  const z = .96+handler.jump*.77+.62*lift+(g.shot ? .65*Math.max(0,g.ball.z-2.65) : 0);
  const pan = progress*1.13;
  const wider = (receiver ? 1.1*Math.sin(t*Math.PI) : 0) + .7*lift;
  const radius = 3.17+wider;
  if (g.shot && t>.48) {
    const side = handler.x > 0 ? -1 : 1;
    const eye = [side*(3.46-.6*ease),-4.1-.46*progress,3.54+.77*progress];
    const track = Math.max(0,Math.min(.74, 1.2-t));
    const aim = [g.ball.x*track, -1.66+(g.ball.y+1.66)*track, 3.05+(g.ball.z-3.05)*.61];
    return { eye, aim, size: Math.max(.54,aspect*.414) };
  }
  // Swing in along the far sideline before the lens reaches the fence.
  const side=g.sideline ?? 1;
  const angle = Math.min(.53-pan, .59-.48*Math.max(side*x-3.1,0));
  const eye = [x+side*radius*Math.cos(angle),y+radius*Math.sin(angle),.95+.58*progress];
  return { eye, aim:[x,y,z], size: Math.max(.49,aspect*.424) };
}
