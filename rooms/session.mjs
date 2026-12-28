import { newCourt, advanceCourt, freezeCourt, applyControl, validControl, hz } from '../public/room-game.mjs';

// A connection can claim one of two seats. Neither ID, elapsed time nor
// score comes from a gamepad message. All state is temporary and per room.
export const limits={
  invite:15*60_000, empty:75_000, idle:5*60_000, life:2*60*60_000,
  heartbeat:15_000, hold:1600, start:3000, messages:64, bytes:160,
};
const send=(s,data)=>{try {s.send(data);} catch {/* close or heartbeat handles the disconnect */}};
function close(s,code) {
  try { s.close(code,''); } catch {/* already closed */}
}
export function reject(socket,reason) {
  send(socket,JSON.stringify({type:'end',reason}));
  close(socket,4000);
}

export class Session {
  constructor(room,bots,now) {
    this.room=room;
    this.bots=bots;
    this.court=newCourt(bots);
    this.created=this.lastAction=now;
    this.seats=[];
    this.phase='waiting';
    this.revision=0;
    this.votes=new Set();
    this.events=[];
  }
  broadcast(packet) {
    const data=JSON.stringify(packet);
    for (const seat of this.seats) if (seat.socket) send(seat.socket,data);
  }
  transition(phase,now) {
    if (this.phase==='ended') return;
    this.phase=phase;
    this.since=this.lastStep=this.lastFull=now;
    this.revision++;
    this.fraction=0;
    this.events=[];
    if (phase!=='playing') freezeCourt(this.court);
    this.broadcast({type:'state',phase,revision:this.revision,court:this.court,
      votes:[...this.votes],pausedBy:this.pausedBy});
  }
  stop(reason) {
    this.phase='ended';
    for (const seat of this.seats) {
      if (seat.socket) reject(seat.socket,reason);
      seat.socket=null;
    }
  }
  connect(socket,key,now) {
    this.check(now);
    if (this.phase==='ended') return reject(socket,'expired');
    let seat=this.seats.find(s=>s.key===key);
    if (!seat) {
      if (this.seats.length>=2) return reject(socket,'full');
      if (this.seats.length && !this.seats[0].socket) return reject(socket,'absent');
      seat={key,id:this.court.game.match.seats[this.seats.length]};
      this.seats.push(seat);
    }
    // A refresh may reach another edge before the old close event arrives.
    // Replace only the matching ticket and invalidate the old connection.
    const old=seat.socket;
    Object.assign(seat,{socket,last:now,control:now,quota:limits.messages});
    if (old) reject(old,'replaced');
    send(socket,JSON.stringify({type:'welcome',room:this.room,id:seat.id,bots:this.bots}));
    if (this.seats.length===1) this.transition('waiting',now);
    else if (!this.seats.every(s=>s.socket)) this.transition('missing',now);
    else {
      this.lastAction=now;
      const resume=this.resume??this.phase;
      this.resume=null;
      this.transition(['paused','over'].includes(resume) ? resume : 'countdown',now);
    }
  }
  disconnect(socket,now) {
    const seat=this.seats.find(s=>s.socket===socket);
    if (!seat || this.phase==='ended') return;
    seat.socket=null;
    seat.left=now;
    if (this.phase!=='missing') {
      this.resume=this.phase;
      this.transition('missing',now);
    }
  }
  check(now) {
    if (this.phase==='ended') return;
    const age=now-this.created;
    if (age>=limits.life || this.seats.length<2 && age>=limits.invite) return this.stop('expired');
    for (const seat of this.seats) {
      if (seat.socket && now-seat.last>limits.heartbeat) {
        const s=seat.socket;
        this.disconnect(s,now);
        close(s,4001);
      }
      if (!seat.socket && now-seat.left>=limits.empty) return this.stop('left');
    }
    if (this.seats.length===2 && now-this.lastAction>=limits.idle) this.stop('idle');
  }
  advance(now) {
    if (this.phase!=='playing') return;
    const dt=Math.max(0,Math.min(150,now-this.lastStep));
    this.lastStep=now;
    const time=this.fraction+dt*hz;
    const ticks=Math.floor(time/1000);
    this.fraction=time-ticks*1000;
    advanceCourt(this.court,this.court.frame+ticks);
    if (this.court.game.phase==='over') this.transition('over',now);
  }
  message(socket,text,now) {
    const seat=this.seats.find(s=>s.socket===socket);
    if (!seat || this.phase==='ended') return;
    seat.quota=Math.min(limits.messages,seat.quota+Math.max(0,now-seat.last)*limits.messages/1000)-1;
    seat.last=now;
    if (seat.quota<0 || typeof text!=='string' || text.length>limits.bytes) return this.stop('limit');
    if (text==='ping') return send(socket,'pong');
    if (text==='leave') return this.stop('left');
    let msg;
    try {msg=JSON.parse(text);} catch {return;}
    if (!Array.isArray(msg) || msg[1]!==this.revision) return;
    const [type,,cmd]=msg;
    if (type==='rematch' && this.phase==='over' && !this.votes.has(seat.id)) {
      this.lastAction=now;
      this.votes.add(seat.id);
      if (this.votes.size===2) {
        this.votes.clear();
        this.court=newCourt(this.bots);
        this.transition('countdown',now);
      } else this.broadcast({type:'votes',votes:[...this.votes]});
    } else if (type==='resume' && this.phase==='paused') {
      this.pausedBy=null;
      this.lastAction=now;
      this.transition('countdown',now);
    } else if (this.phase==='playing') {
      this.advance(now);
      if (this.phase!=='playing') return;
      if (type==='pause') {
        this.pausedBy=seat.id;
        this.lastAction=now;
        this.transition('paused',now);
      } else if (type==='input' && validControl(cmd) && applyControl(this.court,seat.id,cmd)) {
        this.lastAction=seat.control=now;
        this.events.push([this.court.frame,seat.id,cmd]);
      }
    }
  }
  tick(now) {
    this.check(now);
    if (this.phase==='countdown' && now-this.since>=limits.start) this.transition('playing',now);
    if (this.phase!=='playing') return;
    this.advance(now);
    if (this.phase!=='playing') return;
    const {game,input,frame}=this.court;
    // A lost key-up or suspended tab must not make a player run forever.
    for (const s of this.seats) {
      const axes=input[s.id];
      if (now-s.control>limits.hold && (game.match.raised[s.id] ||
          axes && (axes.x || axes.y || axes.guard || axes.box))) {
        const idle=[0,0,0,0,'neutral'];
        applyControl(this.court,s.id,idle);
        this.events.push([frame,s.id,idle]);
      }
    }
    // Send small ordered deltas between checkpoints. A full pose on each
    // check, basket or rebound also corrects cross-engine rounding errors.
    const stamp=[game.match.checks,game.owner,game.phase,game.result].join('/');
    const full=stamp!==this.stamp || now-this.lastFull>=500;
    if (full) this.lastFull=now;
    this.stamp=stamp;
    this.broadcast({type:'tick',frame,revision:this.revision,
      ...(full ? {court:this.court} : {events:this.events})});
    this.events=[];
  }
}
