import { protocol, controlsFor, prediction } from './room-game.mjs';

// A fragment keeps the invitation out of the static host's request and
// Referer. The personal ticket never appears in the shared URL.
const ticketKey=id=>'next-read/seat/'+id;
export function savedSeat(id) {
  try {return sessionStorage.getItem(ticketKey(id));} catch {return null;}
}
export function inviteURL(href,bots,id) {
  const url=new URL(href);
  url.search='?view=friends&bots='+bots;
  url.hash=id ? 'room='+id : '';
  return url.href;
}

export function inviteFrom(url) {
  if (url.protocol==='file:' || url.searchParams.get('view')!=='friends') return;
  const bots=Number(url.searchParams.get('bots')??0);
  const id=new URLSearchParams(url.hash.slice(1)).get('room');
  const malformed=id!==null && !/^[0-9a-f]{64}$/.test(id);
  return {bots:[0,1,2].includes(bots)?bots:0,id,malformed};
}

function endpoint() {
  if (location.hostname==='127.0.0.1' || location.hostname==='localhost') {
    return 'ws://'+location.hostname+':28841/court';
  }
  return 'wss://next-read-rooms.givtaj.workers.dev/court';
}

// No connection is opened at page load or during solo play. All callbacks
// belong to this particular socket, including during a reconnect.
export function connectRoom({id,bots},events) {
  const ticket=id && savedSeat(id) || crypto.randomUUID().replaceAll('-','');
  let socket,timer,retry,phase,revision,predict,lastPacket,pingAt,rtt=0;
  let previous='',previousAt=-Infinity,closed=false,retries=0,offlineAt;
  let player;
  function clear() {
    clearInterval(timer);
    clearTimeout(retry);
  }
  function forget() {
    try {if (id && savedSeat(id)===ticket) sessionStorage.removeItem(ticketKey(id));} catch {}
  }
  function finish(reason) {
    if (closed) return;
    closed=true;
    clear();
    if (reason!=='network') forget();
    socket?.close();
    if (reason) events.end(reason);
  }
  function send(text) {
    if (socket?.readyState!==WebSocket.OPEN || closed) return;
    if (socket.bufferedAmount>16384) { socket.close();return; }
    socket.send(text);
  }
  const action=(type,cmd)=>send(JSON.stringify([type,revision,cmd]));
  function ping() {
    pingAt=performance.now();
    send('ping');
  }
  function receive(text) {
    const now=performance.now();
    lastPacket=now;
    if (text==='pong') {
      const ms=now-pingAt;
      rtt=rtt ? .7*rtt+.3*ms : ms;
      events.latency(Math.round(rtt));
      return;
    }
    const msg=JSON.parse(text);
    if (msg.type==='end') return finish(msg.reason);
    if (msg.type==='welcome') {
      id=msg.room;
      bots=msg.bots;
      player=msg.id;
      predict=prediction(player);
      retries=0;
      offlineAt=undefined;
      try {sessionStorage.setItem(ticketKey(id),ticket);} catch {}
      events.welcome({id,bots,player});
      ping();
    } else if (msg.type==='state') {
      phase=msg.phase;
      revision=msg.revision;
      previous='';
      previousAt=-Infinity;
      const game=predict.reset(msg.court,now);
      events.state(phase,game,msg);
    } else if (msg.type==='tick' && msg.revision===revision) {
      predict.update(msg,now,rtt);
    } else if (msg.type==='votes') events.votes(msg.votes);
  }
  function dial() {
    if (closed) return;
    let ws;
    try {
      ws=new WebSocket(endpoint(),[protocol,id?'join-'+id:'create-'+bots,ticket]);
    } catch {return finish('network');}
    socket=ws;
    lastPacket=performance.now();
    timer=setInterval(()=>{
      if (performance.now()-lastPacket>8000) ws.close();
      else if (ws.readyState===WebSocket.OPEN) ping();
    },2000);
    ws.onmessage=e=>{if (!closed && socket===ws) receive(e.data);};
    ws.onclose=()=>{
      if (closed || socket!==ws) return;
      clear();
      const now=performance.now();
      offlineAt??=now;
      if ((!id || !player) && retries>=1 || now-offlineAt>60000) return finish('network');
      if (!id) return finish('network');
      phase='reconnecting';
      events.lost();
      retry=setTimeout(dial,Math.min(4500,400*2**retries++));
    };
  }
  function input(axes,act='',now=performance.now(),contesting=false) {
    if (phase!=='playing' || closed) return;
    const values=controlsFor(axes);
    const key=values.join('/');
    const unchanged=key===previous;
    // A stationary defender can keep a hand up for the entire possession.
    // Renew that held input before the server releases abandoned controls.
    const resting=key==='0/0/0' && !contesting;
    if (!act && (now-previousAt<34 || unchanged && (resting || now-previousAt<440))) return;
    const cmd=predict.input(values,act,now);
    if (!cmd) return;
    previous=key;
    previousAt=now;
    action('input',cmd);
  }
  dial();
  return {
    input, action,
    sample:now=>predict?.sample(now),
    get live(){return !closed && phase==='playing';},
    leave() {send('leave');finish();},
  };
}
