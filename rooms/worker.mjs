import { Session, reject } from './session.mjs';
import { protocol } from '../public/room-game.mjs';

// The invite is an opaque room ID in the page fragment. Ticket and room
// travel in the WebSocket handshake, outside ordinary request URLs.
export function handshake(header) {
  const tokens=header?.split(',').map(s=>s.trim());
  if (tokens?.length!==3 || tokens[0]!==protocol || !/^[a-f0-9]{32}$/.test(tokens[2])) return;
  if (/^create-[012]$/.test(tokens[1])) return {key:tokens[2],bots:Number(tokens[1].at(-1))};
  if (/^join-[a-f0-9]{64}$/.test(tokens[1])) return {key:tokens[2],room:tokens[1].slice(5)};
}
function reply(status) {
  return new Response(null,{status,headers:{'Cache-Control':'no-store'}});
}
function upgrade(accept) {
  const [client,server]=Object.values(new WebSocketPair());
  server.accept();
  accept(server);
  return new Response(null,{status:101,webSocket:client,headers:{'Sec-WebSocket-Protocol':protocol}});
}
function deny(reason) {
  return upgrade(s=>reject(s,reason));
}

export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    if (request.method!=='GET' || url.search) return reply(404);
    if (url.pathname==='/health') return Response.json({protocol},{headers:{'Cache-Control':'no-store'}});
    if (url.pathname!=='/court') return reply(404);
    const origin=request.headers.get('Origin');
    const local=env.LOCAL==='1' && ['localhost','127.0.0.1'].includes(url.hostname) &&
      /^http:\/\/(127\.0\.0\.1|localhost):\d{1,5}$/.test(origin);
    if (!local && (origin!=='https://givtaj.github.io' || url.protocol!=='https:')) return reply(403);
    if (request.headers.get('Upgrade')?.toLowerCase()!=='websocket') return reply(426);
    const info=handshake(request.headers.get('Sec-WebSocket-Protocol'));
    if (!info) return reply(400);
    const key=request.headers.get('CF-Connecting-IP') || 'local';
    if (!local && !(await env.CONNECTIONS.limit({key})).success) return deny('limit');
    if (!local && !info.room && !(await env.CREATIONS.limit({key:'new'})).success) return deny('limit');
    let id;
    try {
      id=info.room ? env.COURTS.idFromString(info.room) : env.COURTS.newUniqueId();
    } catch {return deny('expired');}
    return env.COURTS.get(id).fetch(request);
  },
};

export class Court {
  constructor(ctx) {
    this.room=ctx.id.toString();
  }
  schedule() {
    clearTimeout(this.timer);
    const {phase}=this.session;
    if (phase==='ended') return;
    const delay=phase==='playing' ? 40 : phase==='countdown' ? 80 : 1000;
    this.timer=setTimeout(()=>{
      this.session.tick(Date.now());
      this.schedule();
    },delay);
  }
  fetch(request) {
    const info=handshake(request.headers.get('Sec-WebSocket-Protocol'));
    if (!info || info.room && info.room!==this.room) return reply(400);
    if (!info.room && !this.session) this.session=new Session(this.room,info.bots,Date.now());
    if (!this.session || this.session.phase==='ended') return deny('expired');
    return upgrade(socket=>{
      const session=this.session;
      session.connect(socket,info.key,Date.now());
      if (!session.seats.some(s=>s.socket===socket)) return;
      const lost=()=>session.disconnect(socket,Date.now());
      socket.addEventListener('close',lost);
      socket.addEventListener('error',lost);
      socket.addEventListener('message',event=>{
        const before=session.phase;
        session.message(socket,event.data,Date.now());
        if (before!==session.phase) this.schedule();
      });
      this.schedule();
    });
  }
}
