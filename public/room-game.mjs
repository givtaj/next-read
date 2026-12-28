// Both ends replay the same small, ordered inputs. The room owns time,
// the ball and points. Clients can predict a press but never send a pose.
import { createGame, step, shoot, crossover, dunk, handles } from './game.mjs';
import { finishes } from './dunk.mjs';

export const protocol='next-read-1';
export const hz=120;
export const modes=[
  {mode:'1x1',label:'1×1',detail:'You and a friend · First to 11'},
  {mode:'21',label:'21 + 1 bot',detail:'You, a friend and Bell · First to exactly 21'},
  {mode:'21',label:'21 + 2 bots',detail:'You, a friend, Bell and Ellis · First to exactly 21'},
];
const actions=new Set(['','shoot','release','contest','lower','neutral',...handles,...finishes]);

export function validControl(c) {
  return Array.isArray(c) && c.length===5 && Number.isSafeInteger(c[0]) && c[0]>=1 && c[0]<=2147483647 &&
    Number.isInteger(c[1]) && Math.abs(c[1])<=127 && Number.isInteger(c[2]) && Math.abs(c[2])<=127 &&
    Number.isInteger(c[3]) && c[3]>=0 && c[3]<8 && actions.has(c[4]);
}

export function controlsFor(input) {
  const axis=v=>Math.round(127*Math.max(-1,Math.min(1,v||0)));
  return [axis(input.x),axis(input.y),(input.sprint?1:0)|(input.guard?2:0)|(input.box?4:0)];
}

export function newCourt(bots) {
  if (!Number.isInteger(bots) || !modes[bots]) throw new RangeError('Choose a game');
  return {game:createGame('strong',{mode:modes[bots].mode,bots}),frame:0,input:{},seen:{}};
}

// Seat assignment comes from the socket. Split shoot and contest so even
// a late packet from the last possession cannot take a shot on a rebound.
export function applyControl(court,id,command) {
  const {game:g,seen,input}=court;
  if (!g.match.seats.includes(id) || g.phase==='over') return false;
  const [seq,x,y,flags,act]=command;
  // Sequence zero is reserved for a server-side release after a lost
  // key-up. It must not consume the next real input on this socket.
  if (seq===0 && act!=='neutral' || seq!==0 && seq<=(seen[id]??0)) return false;
  if (seq!==0) seen[id]=seq;
  input[id]={x:x/127,y:y/127,sprint:!!(flags&1),guard:!!(flags&2),box:!!(flags&4)};
  if (act==='neutral') {
    input[id]={};
    shoot(g,false,id);
  } else if (id===g.owner) {
    if (act==='shoot' || act==='release') shoot(g,act==='shoot',id);
    else if (handles.includes(act)) crossover(g,act,id);
    else if (finishes.includes(act)) dunk(g,act,id);
  } else if (act==='contest' || act==='lower') shoot(g,act==='contest',id);
  return true;
}

export function advanceCourt(court,to) {
  if (to<=court.frame) return;
  while (court.frame<to) {
    step(court.game,court.input);
    court.frame++;
  }
}

export function freezeCourt(court) {
  court.input={};
  court.game.match.raised={};
  const {game:g}=court;
  if (g.match.seats.includes(g.owner) && !g.dunk && (g.phase==='gather' || g.cross?.after?.type==='shot')) {
    shoot(g,false,g.owner);
  }
}

// Rebuild from the most recent checkpoint, then replay any local controls
// still in flight. A bounded lead gives immediate feedback on both devices
// and stops the court if packets stop arriving. No growing replay history.
export function prediction(id) {
  let confirmed,view,arrival,lead=0,serial=0;
  let pending=[];
  function target(now) {
    const ticks=Math.round((now-arrival+lead)*hz/1000);
    return confirmed.frame+Math.max(0,Math.min(36,ticks));
  }
  function reconcile(now) {
    view=structuredClone(confirmed);
    view.game.match.human=id;
    const end=target(now);
    pending=pending.filter(p=>p.cmd[0]>(confirmed.seen[id]??0));
    for (const p of pending) {
      advanceCourt(view,Math.min(p.frame,end));
      applyControl(view,id,p.cmd);
    }
    advanceCourt(view,end);
  }
  function sample(now) {
    if (!view) return;
    advanceCourt(view,target(now));
    return view.game;
  }
  return {
    sample,
    reset(snapshot,now) {
      pending=[];
      serial=snapshot.seen[id]??0;
      confirmed=snapshot;
      arrival=now;
      lead=0;
      reconcile(now);
      return view.game;
    },
    // A control's expected arrival at the server is one round trip from
    // the point at which the last update was sent.
    update(packet,now,rtt) {
      if (!confirmed || packet.frame<confirmed.frame) return;
      if (packet.court) confirmed=packet.court;
      else {
        for (const [at,jersey,cmd] of packet.events) {
          advanceCourt(confirmed,at);
          applyControl(confirmed,jersey,cmd);
        }
        advanceCourt(confirmed,packet.frame);
      }
      arrival=now;
      lead=Math.min(155,Math.max(0,rtt));
      if (packet.court || packet.events.length || view.frame>target(now)+4) reconcile(now);
    },
    input(axes,act,now) {
      if (!view || pending.length>=64) return;
      sample(now);
      const cmd=[++serial,...axes,act];
      pending.push({frame:view.frame,cmd});
      applyControl(view,id,cmd);
      return cmd;
    },
  };
}
