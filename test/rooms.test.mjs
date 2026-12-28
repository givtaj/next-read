import test from 'node:test';
import assert from 'node:assert/strict';
import { newCourt, advanceCourt, controlsFor, applyControl, prediction, validControl, protocol } from '../public/room-game.mjs';
import { createGame, step, shoot, crossover, dunk } from '../public/game.mjs';
import { inviteFrom, inviteURL } from '../public/room-link.mjs';
import { attack } from '../public/pickup-ai.mjs';
import { checkBall, handsUp, takeBall } from '../public/pickup.mjs';
import { Session, limits } from '../rooms/session.mjs';
import worker, { handshake } from '../rooms/worker.mjs';

const copy=value=>JSON.parse(JSON.stringify(value));
const pad=(n,act='',x=0,y=0,flags=0)=>[n,x,y,flags,act];
const feet=(g,id)=>g.players.find(p=>p.id===id);
const socket=()=>({
  log:[],
  send(t){this.log.push(t==='pong' ? t : JSON.parse(t));},
  close(code){this.code=code;},
  get last(){return this.log.at(-1);},
});
function courtPair(bots=0) {
  const match=new Session('private',bots,0);
  const a=socket(),b=socket();
  match.connect(a,'key-one',0);
  match.connect(b,'key-two',0);
  match.tick(limits.start);
  assert.equal(match.phase,'playing');
  return {a,b,match};
}
const say=(room,socket,type,now,cmd)=>room.message(socket,JSON.stringify([type,room.revision,cmd]),now);

test('invitations put only the room in the fragment and work under a hosted subdirectory',()=>{
  const base='https://givtaj.github.io/next-read/';
  const id='bc'.repeat(32);
  for (const bots of [0,1,2]) {
    const link=inviteURL(base+'?mode=1x1&opponent=15#previous',bots,id);
    assert.equal(link,base+'?view=friends&bots='+bots+'#room='+id);
    assert.deepEqual(inviteFrom(new URL(link)),{bots,id,malformed:false});
    assert.equal(inviteURL(link,bots),link.split('#')[0]);
    assert(!inviteFrom(new URL(link.replace('https://givtaj.github.io','file://'))));
  }
  assert(!inviteFrom(new URL(base+'?mode=3x3#room='+id)));
  assert(inviteFrom(new URL(base+'?view=friends#room=bogus')).malformed);
  assert.equal(inviteFrom(new URL(base+'?view=friends&bots=30')).bots,0);
});

test('bots change the shot after repeated blocked putbacks and reset on a new possession',()=>{
  const {game:g}=newCourt(2), hoop={x:0,y:-1.66};
  const bell=feet(g,15);
  takeBall(g,15,true);
  takeBall(g,15,true);
  assert.equal(g.match.putbacks,1);
  takeBall(g,15,true);
  assert.equal(g.match.putbacks,2);
  Object.assign(bell,{x:.18,y:-2.3});
  g.range=.66;
  const retreat=attack(g,bell,hoop);
  assert(retreat.y<0);
  g.time+=.67;
  assert(attack(g,bell,hoop).shoot);
  Object.assign(g,{phase:'gather',meter:.5});
  assert.equal(attack(g,bell,hoop).release,false);
  g.meter=.59;
  assert.equal(attack(g,bell,hoop).release,true);
  takeBall(g,22,true);
  assert.equal(g.match.putbacks,0);
  assert(g.match.clear);
});

test('room handshake checks the endpoint, protocol and seat ticket before routing',async()=>{
  const key='1'.repeat(32),room='c'.repeat(64);
  const valid=protocol+', create-2, '+key;
  assert.deepEqual(handshake(valid),{key,bots:2});
  assert.deepEqual(handshake(protocol+',join-'+room+','+key),{key,room});
  for (const header of [null,'','xxx,create-0,'+key,valid+',extra',valid+'1',valid.replace('-2','-8'),
    protocol+',join-xyz,'+key,protocol+',join-'+room+',abc']) assert.equal(handshake(header),undefined);
  const get=(path,headers={})=>worker.fetch(new Request('https://court.example'+path,{headers}),{});
  assert.equal((await get('/health')).status,200);
  assert.equal((await get('/court?room=x')).status,404);
  assert.equal((await get('/court',{Origin:'https://example.org'})).status,403);
  assert.equal((await get('/court',{Origin:'http://127.0.0.1:4173'})).status,403);
  assert.equal((await get('/court',{Origin:'https://givtaj.github.io'})).status,426);
  assert.equal((await get('/court',{Origin:'https://givtaj.github.io',Upgrade:'websocket'})).status,400);
});

test('players cannot move a bot, steal the other seat or submit a score or clock',()=>{
  assert.deepEqual(controlsFor({x:2,y:-1,guard:true,box:true}),[127,-127,6]);
  const {match,a,b}=courtPair(2),c=match.court;
  assert.deepEqual(c.game.match.ids,[7,4,15,22]);
  const stranger=socket();
  match.connect(stranger,'wrong-seat',3100);
  assert.equal(stranger.last.reason,'full');
  assert.equal(stranger.code,4000);
  assert(!JSON.stringify(b.log).includes('key-one'));
  for (const bad of [null,{},[],[1,2],pad(0),pad(1,'score'),pad(1,'',128),pad(1,'',0,Infinity),
    pad(1,'',0,.1),pad(1,'',0,0,8),[...pad(1),15]]) assert.equal(validControl(bad),false);
  assert(!applyControl(c,15,pad(1,'shoot')));
  assert(!shoot(c.game,true,15));
  assert(!crossover(c.game,'cross',4));
  assert(!dunk(c.game,'Windmill',4));
  say(match,b,'input',3100,pad(1,'shoot',-127));
  say(match,a,'input',3100,pad(1,'cross',127));
  say(match,a,'input',3100,pad(1,'shoot',-127));
  say(match,a,'score',3100,90);
  say(match,b,'input',3100,pad(2,'contest',-127));
  match.tick(3225);
  assert.equal(c.game.match.stats[7].points,0);
  assert.equal(c.game.phase,'live');
  assert.equal(c.game.cross.move,'cross');
  assert.equal(c.input[7].x,1);
  assert.equal(c.input[4].x,-1);
  assert(feet(c.game,4).vx<0);
  assert(handsUp(c.game.match,4));
  assert(!handsUp(c.game.match,7));
  assert.equal(c.game.clock,null);
});

test('the visitor takes the next possession, including their own shot meter and free throws',()=>{
  for (const bots of [0,1,2]) {
    const court=newCourt(bots);
    const g=court.game,m=g.match;
    const attempt=id=>{
      assert(shoot(g,true,id));
      advanceCourt(court,court.frame+60);
      assert(shoot(g,false,id));
      for (let i=0;i<720 && (g.phase!=='live' || g.owner===id && !m.free);i++) advanceCourt(court,court.frame+1);
    };
    if (bots) {
      // A missed jumper is live and a defensive board must be cleared.
      checkBall(g,4);
      m.clear=true;
      assert(!shoot(g,true,4));
      step(g,{4:{y:-1,sprint:true}});
      assert(!m.clear);
    } else {
      attempt(7);
      assert.equal(m.stats[7].points,2);
      assert.equal(g.owner,4);
    }
    assert.equal(g.owner,4);
    assert(!crossover(g,'cross',7));
    assert(!g.cross);
    assert(crossover(g,'hesi',4));
    advanceCourt(court,court.frame+120);
    attempt(4);
    assert.equal(m.stats[4].points,2);
    assert.equal(g.owner,bots?4:7);
    if (bots) {
      assert.equal(m.free,1);
      assert(!crossover(g,'cross',4));
      assert(!shoot(g,true,7));
      attempt(4);
      assert.equal(m.stats[4].freeMade,1);
      assert.equal(m.stats[4].points,3);
    }
  }
});

test('a prediction immediately responds and reconciles unacknowledged input on both clients',()=>{
  const {match,a}=courtPair(2);
  const v=prediction(4),h=prediction(7);
  const setup=copy(match.court);
  h.reset(copy(setup),3000);
  v.reset(copy(setup),3000);
  const home=h.input([76,0,1],'cross',3015);
  const away=v.input([-127,0,0],'contest',3028);
  assert.equal(h.sample(3029).cross.move,'cross');
  assert(handsUp(v.sample(3029).match,4));
  const process=(t,rtt)=>{
    match.tick(t);
    const packet=copy(a.last);
    for (const p of [h,v]) p.update(copy(packet),t+rtt/2,rtt);
  };
  say(match,a,'input',3030,home);
  process(3040,30);
  assert(handsUp(v.sample(3055).match,4));
  say(match,match.seats[1].socket,'input',3058,away);
  for (let i=1;i<=38;i++) process(3040+i*40,38);
  process(4600,0);
  const left=h.sample(4600),right=v.sample(4600);
  assert.equal(left.match.human,7);
  assert.equal(right.match.human,4);
  right.match.human=7;
  assert.deepEqual(copy(left),copy(right));
  assert.deepEqual(copy(left),copy(match.court.game));
  const stalled=left.time;
  h.sample(15000);
  assert(left.time-stalled<.31);
});

test('pause and disconnect freeze time, reserve a seat and reject inputs from an old socket',()=>{
  const {a,b,match}=courtPair();
  const prior=match.revision;
  say(match,a,'input',3080,pad(1,'shoot'));
  match.tick(3160);
  match.disconnect(b,3170);
  assert.equal(match.phase,'missing');
  const at=copy(match.court);
  say(match,a,'input',3200,pad(2,'shoot'));
  match.tick(5100);
  assert.deepEqual(copy(match.court),at);
  const third=socket();
  match.connect(third,'new',5200);
  assert.equal(third.last.reason,'full');
  const visitor=socket();
  match.connect(visitor,'key-two',5340);
  assert.equal(visitor.log[0].id,4);
  assert.equal(visitor.last.phase,'countdown');
  match.tick(8350);
  match.message(a,JSON.stringify(['input',prior,pad(2,'cross')]),8360);
  say(match,b,'input',8360,pad(1,'contest'));
  assert.equal(match.court.seen[7],1);
  assert.equal(match.court.seen[4],undefined);
  say(match,visitor,'pause',8380);
  assert.equal(a.last.phase,'paused');
  const t=match.court.frame;
  match.tick(12400);
  assert.equal(match.court.frame,t);
  const refreshed=socket();
  match.connect(refreshed,'key-two',12500);
  assert.equal(visitor.last.reason,'replaced');
  match.disconnect(visitor,12520);
  assert.equal(match.phase,'paused');
  say(match,refreshed,'resume',12550);
  match.tick(15550);
  assert.equal(match.phase,'playing');
  match.message(a,'leave',15560);
  assert.equal(refreshed.last.reason,'left');
  assert.equal(match.phase,'ended');
});

test('a rematch needs both votes and starts a fresh game under the same invite',()=>{
  const {a,b,match}=courtPair(1);
  say(match,a,'rematch',3100);
  assert.equal(match.phase,'playing');
  match.court.game.match.winner=7;
  match.court.game.match.stats[7].points=21;
  match.court.game.phase='over';
  match.tick(3100);
  assert.equal(a.last.phase,'over');
  say(match,a,'rematch',3200);
  say(match,a,'rematch',3300);
  assert.deepEqual(b.last.votes,[7]);
  assert.equal(match.phase,'over');
  say(match,b,'rematch',3400);
  assert.equal(match.phase,'countdown');
  assert.equal(match.court.game.match.stats[7].points,0);
  assert.equal(match.court.game.match.winner,null);
  assert.equal(match.seats[1].socket,b);
});

test('lost controls, idle rooms, unclaimed invitations and message floods are bounded',()=>{
  const {match,a,b}=courtPair();
  say(match,b,'input',3010,pad(1,'contest',127));
  match.tick(5000);
  assert.deepEqual(match.court.input[4],{});
  assert(!handsUp(match.court.game.match,4));
  say(match,b,'input',5010,pad(2,'contest',-127));
  assert.equal(match.court.input[4].x,-1);
  match.tick(5000+limits.heartbeat);
  assert.equal(match.phase,'missing');
  match.tick(5000+limits.heartbeat+limits.empty);
  assert.equal(match.phase,'ended');
  const lonely=new Session('alone',1,0);
  lonely.connect(socket(),'lonely',0);
  lonely.tick(limits.invite);
  assert.equal(lonely.phase,'ended');
  const other=courtPair();
  other.match.tick(limits.start+limits.idle);
  assert.equal(other.match.phase,'ended');
  const fast=courtPair();
  for (let i=0;i<=limits.messages;i++) fast.match.message(fast.a,'ping',3070);
  assert.equal(fast.b.last.reason,'limit');
  const big=courtPair();
  big.match.message(big.a,'a'.repeat(161),3070);
  assert.equal(big.b.last.reason,'limit');
  assert.equal(a.code,4001);
});

test('shared controls are opt-in and cannot change practice or a solo game',()=>{
  assert.throws(()=>createGame('strong',{mode:'3x3',bots:0}));
  assert.throws(()=>createGame('strong',{mode:'1x1',bots:1}));
  assert.throws(()=>createGame('strong',{mode:'21',bots:0}));
  assert.throws(()=>createGame('strong',{mode:'21',bots:3}));
  const practice=createGame('strong',{practice:true}), solo=createGame('strong',{mode:'21'});
  assert.equal(practice.match,null);
  assert.equal(solo.match.seats,undefined);
  step(practice,{x:1},.3);
  assert.equal(practice.clock,null);
  assert.equal(practice.phase,'live');
});
