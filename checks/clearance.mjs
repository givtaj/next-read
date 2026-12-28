// Optional close-up regression. Apply the shipped vertex weights in Node so
// the check can see the surface of a finger, sleeve or shoe between joints.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { animate, expression } from '../public/animation.mjs';
import { createGame, step, warmup, crossover, handles, pass, shoot, callPlay, dunk } from '../public/game.mjs';
import { moveTake } from '../public/moves.mjs';
import { dunkTake } from '../art/dunks.mjs';
import { duelTake, twentyOneTake } from '../art/pickup.mjs';
import { tide, flare } from '../public/pickup.mjs';
import { canDunk, rimResponse } from '../public/dunk.mjs';
import { radius } from '../public/ball.mjs';
import { stance } from '../public/motion.mjs';
import { finishingTake } from '../art/finishing.mjs';
import { footworkTake } from '../art/footwork.mjs';
import { defenseTake } from '../art/defense.mjs';
import { teamworkTake } from '../art/teamwork.mjs';

const read=name=>readFileSync(new URL('../public/'+name,import.meta.url));
const rig=JSON.parse(read('rig.json'));
const mesh=gunzipSync(read('sunset.bin.gz'));
const count=mesh.readUInt32LE(4);
const start=mesh.byteOffset+16;
const bind=new Float32Array(mesh.buffer,start,count*9);
const attributes=new Uint8Array(mesh.buffer,start,count*36);
const morph=new Int8Array(mesh.buffer,start,count*36);
const indices=new Uint32Array(mesh.buffer,start+36*count,mesh.readUInt32LE(8));

// Split triangles into smaller groups only where two players get close.
// At each frame both boxes come from the actual deformed vertices.
// Disjoint triangle bounds prove the two meshes cannot intersect.
const positions=new Float32Array(count*3);
function surface(faces) {
  const vertices=new Set();
  for (const i of faces) {
    vertices.add(indices[i]);
    vertices.add(indices[i+1]);
    vertices.add(indices[i+2]);
  }
  return {faces,vertices:Uint32Array.from(vertices)};
}

function bounds(node) {
  if (node.frame===frame) return node;
  let x=Infinity,y=Infinity,z=Infinity,X=-Infinity,Y=-Infinity,Z=-Infinity;
  for (const i of node.vertices) {
    const u=positions[i*3],v=positions[i*3+1],w=positions[i*3+2];
    x=Math.min(u,x); y=Math.min(v,y); z=Math.min(w,z);
    X=Math.max(u,X); Y=Math.max(v,Y); Z=Math.max(w,Z);
  }
  return Object.assign(node,{x,y,z,X,Y,Z,frame});
}

function halves(node) {
  if (node.halves) return node.halves;
  const {faces}=node;
  let axis=0;
  if (node.Y-node.y>node.X-node.x) axis=1;
  if (node.Z-node.z>Math.max(node.X-node.x,node.Y-node.y)) axis=2;
  const center=i=>positions[3*indices[i]+axis]+positions[3*indices[i+1]+axis]+positions[3*indices[i+2]+axis];
  faces.sort((a,b)=>center(a)-center(b));
  const mid=faces.length>>1;
  node.halves=[surface(faces.slice(0,mid)),surface(faces.slice(mid))];
  return node.halves;
}

// Within one player, nearby triangles on curved surfaces often have
// overlapping boxes. Use the separating axes of the two faces and of
// each pair of edges before reporting a hand inside a jersey or shorts.
const point=i=>Array.from(positions.subarray(3*indices[i],3*indices[i]+3));
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const edges=t=>t.map((v,i)=>v.map((x,k)=>x-t[(i+1)%3][k]));
function intersects(i,j) {
  const x=[point(i),point(i+1),point(i+2)],y=[point(j),point(j+1),point(j+2)];
  const a=edges(x),b=edges(y);
  const separates=axis=>{
    const project=p=>p[0]*axis[0]+p[1]*axis[1]+p[2]*axis[2];
    const u=x.map(project),v=y.map(project);
    return Math.max(...u)<Math.min(...v) || Math.max(...v)<Math.min(...u);
  };
  if (separates(cross(a[0],a[1])) || separates(cross(b[0],b[1]))) return false;
  for (const u of a) for (const v of b) if (separates(cross(u,v))) return false;
  return true;
}

function overlap(left,right,self=false) {
  const a=bounds(left),b=bounds(right);
  const pad=self ? 0 : .002;
  if (a.x>b.X+pad || b.x>a.X+pad || a.y>b.Y+pad || b.y>a.Y+pad ||
      a.z>b.Z+pad || b.z>a.Z+pad) return false;
  if (a.faces.length<b.faces.length) return overlap(b,a,self);
  if (a.faces.length===1) {
    const pair=[a.faces[0],b.faces[0]];
    return !self || intersects(...pair) ? pair : false;
  }
  const [first,second]=halves(a);
  return overlap(first,b,self) || overlap(second,b,self);
}

// Group triangles by the dominant joint of their vertices. Check
// non-adjacent parts only, excluding seams like the wrist and hand.
function sections(id,base,faces) {
  const parts={};
  const names={};
  for (const [key,index] of Object.entries(rig.players[id])) {
    if (!Number.isInteger(index)) continue;
    const side=key.at(-1);
    names[index]=/^(forearm|twist)/.test(key) ? 'forearm'+side :
      /^(thigh|calf)/.test(key) ? 'leg'+side :
      /^(arm|shoe)/.test(key) ? key :
      /^(clavicle|body|pelvis)/.test(key) ? 'torso' :
      /^(head|neck)/.test(key) ? 'head' : 'hand'+side;
  }
  const label=i=>names[base+attributes[indices[i]*36+20]];
  for (const i of faces) {
    const a=label(i),b=label(i+1),c=label(i+2);
    const group=a===c || a===b ? a : b;
    (parts[group] ??= []).push(i);
  }
  return Object.fromEntries(Object.entries(parts).map(([name,group])=>[name,surface(group)]));
}

function checkLimbs(id) {
  const {parts}=surfaces.get(id);
  const test=(a,b)=>assert.ok(!overlap(parts[a],parts[b],true),
    `frame ${frame}, #${id} intersects ${a} with ${b}`);
  for (const side of ['L','R']) {
    const other=side==='L' ? 'R' : 'L';
    for (const arm of ['forearm'+side,'hand'+side]) {
      for (const part of ['torso','head','legL','legR','arm'+other,'forearm'+other]) test(arm,part);
    }
    test('shoe'+side,'leg'+other);
  }
  test('handL','handR');
  test('shoeL','shoeR');
}

const surfaces=new Map();
for (const {player,base,first,count} of rig.draws) {
  if (!player) continue;
  const root=surface(Array.from({length:count/3},(_,i)=>first+3*i));
  surfaces.set(player,{base,...root,parts:sections(player,base,root.faces)});
}
assert.equal(surfaces.size,6);

function measure(p,g,palette) {
  const {base,vertices}=surfaces.get(p.id);
  const face=expression(p,g.time);
  const [flex,swing]=rimResponse(g);
  let nearest=Infinity,at=-1;
  for (const index of vertices) {
    const i=36*index,j=9*index;
    const weight=face[morph[i+35]===1 ? 0 : 1]/8000;
    const u=bind[j]+morph[i+32]*weight;
    const v=bind[j+1]+morph[i+33]*weight;
    const w=bind[j+2]+morph[i+34]*weight;
    let x=0,y=0,z=0;
    for (let k=0;k<4;k++) {
      const b=16*(base+attributes[i+20+k]);
      const a=attributes[i+24+k]/255;
      if (!a) continue;
      x+=a*(u*palette[b]+v*palette[b+4]+w*palette[b+8]+palette[b+12]);
      y+=a*(u*palette[b+1]+v*palette[b+5]+w*palette[b+9]+palette[b+13]);
      z+=a*(u*palette[b+2]+v*palette[b+6]+w*palette[b+10]+palette[b+14]);
    }
    positions[3*index]=x;
    positions[3*index+1]=y;
    positions[3*index+2]=z;
    const d=(x-g.ball.x)**2+(y-g.ball.y)**2+(z-g.ball.z)**2;
    if (d<nearest) {
      nearest=d;
      at=base+attributes[i+20];
    }
    if (z<2.635) continue;
    // Flex pivots at the mounting plate. Compare in the hoop's frame
    // and follow the moving bottom of the net after the strike.
    const height=z+flex*Math.min(1,Math.max(0,(-1.42-y)*2.1));
    const radial=Math.hypot(x,y+1.66);
    assert.ok(Math.hypot(radial-.233,height-3.05)>.018,'hand inside rim');
    if (height<3.04) {
      const loose=Math.min(1,Math.max(0,(3.018-height)*2.52));
      const net=Math.hypot(x,y+1.66-swing*loose*loose);
      assert.ok(net>.14+.09*Math.max(0,(height-2.807)/.237),'hand inside net');
    }
    if (z>2.842 && Math.abs(x)<.96) assert.ok(y< -1.302 || y> -1.109,'hand inside board');
  }
  return {gap:Math.sqrt(nearest)-radius,bone:at};
}

let frame=0,deepest=0,playerPairs=0;
const shooters=new Set(),handlers=new Set();
const releases=[];
function inspect(g,receiving=false) {
  const palette=animate(rig,g);
  if (g.practice || g.match) {
    assert.equal(g.clock,null);
    assert.notEqual(g.phase,'over');
  } else assert.ok(g.clock>=0);
  handlers.add(g.owner);
  const release=g.phase==='shot' && !g.flight.loading && g.flight.elapsed===0;
  for (const p of g.players) {
    const {gap,bone}=measure(p,g,palette);
    checkLimbs(p.id);
    deepest=Math.min(deepest,gap);
    // A millimetre allows a little compression of the fingertips.
    assert.ok(gap>=-.001,`frame ${frame}, #${p.id} ${p.action}, ball gap ${gap}`);
    if (p.action==='dunk' && g.phase==='gather' && g.time-g.start>=p.form.set) {
      assert.ok(gap<.009,`lost grip during ${g.dunk}, frame ${frame}`);
      const radial=Math.hypot(g.ball.x,g.ball.y+1.66);
      assert.ok(Math.hypot(radial-.233,g.ball.z-3.05)>.018+radius,'ball inside rim');
    }
    if (receiving && p.id===g.owner) {
      const key=Object.keys(rig.players[p.id]).find(k=>rig.players[p.id][k]===bone);
      assert.equal(key,'hand'+(p.hand>0 ? 'R' : 'L'),'wrong hand, frame '+frame);
      assert.ok(gap<.003,'lost ball on the switch, frame '+frame);
    }
    if (p.spring && g.phase==='return' && g.board.id===p.id && g.board.start===g.time) {
      assert.ok(gap<.018,'high rebound out of reach, frame '+frame);
      const key=Object.keys(rig.players[p.id]).find(k=>rig.players[p.id][k]===bone);
      assert.match(key,/^(hand|thumb|index|middle|ring|pinky)/);
    }
    if (release && p.id===g.owner) {
      const key=Object.keys(rig.players[p.id]).find(k=>rig.players[p.id][k]===bone);
      assert.equal(p.action,g.dunk ? 'dunk' : g.layup ? 'layup' : 'shoot');
      assert.ok(gap<.009,`release out of reach, frame ${frame}`);
      assert.match(key,/^(hand|thumb|index|middle|ring|pinky)/);
      assert.ok(key.endsWith(p.finishHand>0 ? 'R' : 'L'));
      shooters.add(p.id);
      releases.push([p.id,p.finishHand,key,+gap.toFixed(5)]);
    }
  }
  for (const [i,p] of g.players.entries()) {
    assert.ok(bounds(surfaces.get(p.id)).z>=0,`frame ${frame}, #${p.id} below court`);
    for (const q of g.players.slice(i+1)) {
      const pair=overlap(surfaces.get(p.id),surfaces.get(q.id));
      assert.ok(!pair,`frame ${frame}, #${p.id} and #${q.id} have overlapping triangle bounds ${pair}`);
      playerPairs++;
    }
  }
  frame++;
}
function sampleMatch(mode,kind,duel) {
  const g=createGame('strong',{mode,duel});
  const run=(input,seconds)=>step(g,input,seconds,inspect);
  const until=(ok,input={})=>{
    for (let i=0;i<960;i++) {
      if (ok()) return;
      run(input,1/120);
    }
    assert.fail('Stalled during '+mode+' '+kind+' at '+g.time);
  };
  return {g,run,until};
}

// Check each side of a one-on-one game with the actual skinned meshes.
// Vary the starting point in Wynn's rotation so we see both a missed
// jumper and a layup against a planted defender.
function oneOnOne() {
  for (const kind of ['drive','stop','clear','cross','miss','contest']) {
    const {g,run,until}=sampleMatch('1x1',kind);
    if (kind==='stop') g.match.stats[4].shots=5;
    if (kind==='contest') g.match.stats[4].shots=3;
    if (kind==='cross') {
      run({x:1,y:1},.188);
      assert.ok(crossover(g));
      run({x:-1,y:1,sprint:true},.4);
    }
    const finish=kind==='drive' || kind==='cross';
    if (finish) until(()=>g.range<1.6,{y:1,sprint:true});
    if (kind==='clear') run({x:1},.425);
    assert.ok(shoot(g,true));
    run({},finish || kind==='miss' ? .075 : .496);
    assert.ok(shoot(g,false));
    until(()=>g.phase==='live');
    if (finish) continue;
    if (kind==='miss' && g.match.clear) until(()=>!g.match.clear);
    assert.equal(g.owner,4);
    const guard=kind!=='clear';
    until(()=>g.phase==='gather',{guard});
    assert.ok(shoot(g,true));
    until(()=>g.phase==='shot',{guard});
    shoot(g,false);
    until(()=>g.phase==='live',{guard});
    if (g.owner===7 && g.match.clear) {
      until(()=>!g.match.clear,{y:-1,sprint:true});
      run({},.6);
    }
  }
}

// A layup, a trip to the line from both sides of the lane and a longer
// three-way fight for the ball where each player takes a shot.
function twentyOne() {
  const guard={guard:true};
  for (const [kind,count] of [['drive',1],['early',4],['late',3],['miss',8]]) {
    const {g,run,until}=sampleMatch('21',kind);
    for (let i=0;i<count;i++) {
      const human=g.owner===7;
      if (g.match.clear) until(()=>!g.match.clear,human ? {y:-1,sprint:true} : guard);
      if (human) {
        if (kind==='drive') until(()=>g.range<=1.6,{y:1,sprint:true});
        assert.ok(shoot(g,true));
        const quick=kind==='drive' || kind==='miss' || kind==='early' && i===1;
        run({},quick ? .06 : kind==='late' && i===1 ? .76 : .496);
        assert.ok(shoot(g,false));
      } else {
        until(()=>g.phase==='gather',guard);
        if (!g.match.free) assert.ok(shoot(g,true));
      }
      until(()=>g.phase==='shot',guard);
      if (!human) shoot(g,false);
      until(()=>g.phase==='live',guard);
    }
  }
}

// Test the landings around live defenders, including both opponents.
function pickupDunks() {
  for (const mode of ['1x1','21']) {
    for (const style of ['Windmill','Tomahawk']) {
      const {g,run,until}=sampleMatch(mode,style);
      until(()=>canDunk(g),{y:1,sprint:true});
      assert.ok(dunk(g,style));
      until(()=>g.phase==='live');
      assert.equal(g.match.stats[7].points,1);
      if (mode==='1x1') {
        // Let Wynn answer, then try the same lane and the crossover
        // against his adjustment on the next check.
        until(()=>g.phase==='live' && g.owner===7);
        if (style==='Windmill') {
          until(()=>g.range<1.6,{y:1,sprint:true});
          assert.ok(!canDunk(g));
          assert.ok(shoot(g,true));
          run({},.06);
          assert.ok(shoot(g,false));
          until(()=>g.phase==='shot');
          assert.equal(g.timing,'Contested');
        } else {
          assert.ok(crossover(g));
          until(()=>canDunk(g),{y:1,sprint:true});
          assert.ok(dunk(g,'Windmill'));
        }
        until(()=>g.phase==='live');
      }
    }
    const {g,run,until}=sampleMatch(mode,'guard a dunk');
    const id=mode==='1x1' ? 4 : 15;
    g.match.stats[id].shots=id===4 ? 6 : 1;
    assert.ok(shoot(g,true));
    run({},(id===4 ? 60 : 7)/120);
    assert.ok(shoot(g,false));
    const guard={guard:true};
    until(()=>g.phase==='live' && !g.match.clear,guard);
    assert.equal(g.owner,id);
    until(()=>g.phase==='gather',guard);
    assert.equal(g.dunk,id===4 ? 'Tomahawk' : 'Windmill');
    until(()=>g.phase==='live',guard);
    assert.equal(g.match.stats[id].points,1);
  }
}

// Two independent gamepads plus up to two bots. Follow the actual poses
// from a change of hand through the shot, rebound, clear and next attack.
if (process.argv[2]==='rooms') {
  for (const bots of [0,1,2]) {
    const g=createGame('strong',{mode:bots ? '21' : '1x1',bots});
    const m=g.match;
    for (let turn=0;turn<14 && !m.winner;turn++) {
      const who=g.owner;
      const human=m.seats.includes(who);
      const mark=()=>Object.fromEntries(m.seats.filter(id=>id!==g.owner).map(id=>[id,{guard:true}]));
      const run=(seconds,pad={})=>step(g,{...mark(),[who]:pad},seconds,s=>{
        if (s.phase!=='over') inspect(s);
      });
      const until=(test,pad)=>{
        for (let t=0;t<1200;t++) {
          if (test()) return;
          run(1/120,pad);
        }
        assert.fail('Stalled at '+g.time+' with '+bots+' bots, turn '+turn);
      };
      if (human) {
        if (m.clear) until(()=>!m.clear,{y:-1,sprint:true});
        if (!m.free && turn%3!==0) {
          assert.ok(crossover(g,turn%2 ? 'legs' : 'cross',who));
          run(.87,{x:turn%2 ? -.43 : .39,y:1,sprint:true});
        }
        assert.ok(shoot(g,true,who));
        run(turn%3===0 ? .49 : .12);
        assert.ok(shoot(g,false,who));
      } else until(()=>g.phase==='gather');
      if (!m.free) for (const id of m.seats) if (id!==who) shoot(g,true,id);
      until(()=>g.phase==='shot');
      for (const id of m.seats) if (id!==who) shoot(g,false,id);
      const defend=Object.fromEntries(m.seats.map(id=>[id,{box:true}]));
      if (!g.flight.made) step(g,defend,.47,inspect);
      until(()=>g.phase==='live' || g.phase==='over');
    }
    console.log('Checked',bots,'bots through frame',frame,'shooters',[...shooters]);
  }
  assert.ok([7,4,15,22].every(id=>shooters.has(id)));
  console.log('PASS',{frames:frame,playerPairs,deepest,shots:releases.length});
  process.exit(0);
}

// Try every hand change against a live defender with all six rigs.
// Follow the movement into a pull-up or a box out and the loose ball.
// Follow each pair of dribbles through the first steps of the drive.
// Change the approach, the starting hand, and how much traffic is in
// the lane. The second input goes in on the first rising bounce.
if (process.argv[2]==='chains') {
  const moves=['cross','double','hesi','inout','wrap','snatch','legs'];
  assert.deepEqual(new Set(moves),new Set(handles));
  let sequences=0,catches=0,plants=0,unsupported=0;
  const entries=[
    {wait:.08},
    {wait:.24,x:.36,y:1},
    {wait:.347,x:-.33,y:.75,left:true},
    {wait:.43,x:1,y:.3},
    {wait:.207,x:.5,y:.65,left:true,team:true},
    {wait:.679,x:-.2,y:.72,left:true},
    {wait:.516,x:-.5,y:.78,team:true},
  ];
  for (const [k,{x,y,wait,left,team}] of entries.entries()) {
    for (const [a,first] of moves.entries()) for (const [b,next] of moves.entries()) {
      if (first===next || next==='double' && first!=='cross') continue;
      const duel=[tide[(a+b+k)%3],flare[(b+k)%3]];
      const g=createGame('strong',team ? {mode:'3x3'} : {mode:'1x1',duel});
      const p=g.players[0];
      if (left) {
        assert.ok(crossover(g));
        step(g,{},.7);
      }
      step(g,x ? {x,y,sprint:true} : {},wait);
      assert.ok(crossover(g,first));
      let queued=false,linked=false,drive=0;
      for (let i=0;i<364 && drive<37;i++) {
        if (!queued && p.progress>.5) queued=crossover(g,next);
        const side=p.hand*(p.move==='inout' ? 1 : -1);
        const across=g.cross ? Math.abs(x || 0)*side : -.29*Math.sign(p.x);
        const before=g.cross;
        step(g,g.cross && !x ? {} : {x:across,y:1,sprint:true});
        const caught=before!==g.cross;
        if (caught) catches++;
        inspect(g,caught);
        if (!g.cross) drive++;
        if (g.cross?.linked && g.cross.move===next) linked=true;
        const {left,right,loadLeg}=p.motion;
        if (g.cross && Math.abs(loadLeg)>.45) {
          plants++;
          const shoe=loadLeg<0 ? left : right;
          if (!shoe.contact && (shoe.age>0 || shoe.lift>0)) unsupported++;
        }
      }
      assert.ok(queued && linked && drive===37,first+' to '+next);
      sequences++;
    }
    console.log('Checked approach',k+1,'through frame',frame);
  }
  assert.equal(sequences,259);
  assert.equal(catches,560);
  assert.ok(plants>1000);
  assert.equal(unsupported,0,'pushing off an airborne shoe');
  console.log('PASS',{frames:frame,playerPairs,deepest,sequences,catches,plants,unsupported});
  process.exit(0);
}

if (process.argv[2]==='handles') {
  let seals=0;
  for (const {game} of moveTake()) inspect(game);
  for (const id of tide) for (const opponent of flare) {
    for (const move of ['hesi','inout','snatch','double','wrap','legs']) {
      const {g,run}=sampleMatch('1x1',move,[id,opponent]);
      console.log('Checking',id,opponent,move,frame);
      if (opponent===15) {
        assert.ok(crossover(g));
        run({},.72);
      } else run({x:.38,y:.92},.177);
      assert.ok(crossover(g,move));
      run({x:move==='snatch' ? -.42 : .46,y:.51},.84);
      assert.ok(shoot(g,true));
      run({},.495);
      assert.ok(shoot(g,false));
      run({},.59);
    }
    const {g,run,until}=sampleMatch('1x1','box',[id,opponent]);
    console.log('Checking',id,opponent,'rebound',frame);
    g.match.stats[opponent].shots=opponent===4 ? 1 : opponent===15 ? 5 : 4;
    assert.ok(shoot(g,true));
    run({},.496);
    assert.ok(shoot(g,false));
    until(()=>g.owner===opponent);
    until(()=>g.phase==='gather',{guard:true});
    assert.ok(shoot(g,true));
    until(()=>g.phase==='shot',{guard:true});
    shoot(g,false);
    assert.equal(g.flight.made,false);
    for (let i=0;i<630 && g.phase!=='live';i++) {
      const box=g.phase==='shot' && g.flight.elapsed<g.flight.duration+.35;
      run({box,guard:true},1/120);
      if (g.players[0].seal>.25) seals++;
    }
    assert.equal(g.phase,'live');
  }
  // Lin reaches inside position from a right-hand drive. Bell brakes
  // on the baseline and has to land outside the turning pivot shoe.
  {
    const g=createGame('strong',{mode:'1x1',duel:[11,15]});
    const drive={x:.1674,y:1,sprint:true}, guard={guard:true};
    step(g,drive,4/120);
    assert.ok(crossover(g,'hesi'));
    step(g,drive,136/120);
    assert.ok(shoot(g,true));
    step(g,guard,.5);
    shoot(g,false);
    for (let i=0;i<190 && g.owner===11;i++) step(g,guard,1/60);
    assert.equal(g.owner,15);
    for (let i=0;i<300 && g.phase!=='gather';i++) step(g,guard,1/60);
    assert.ok(shoot(g,true));
    for (let i=0;i<60 && g.phase!=='shot';i++) step(g,guard,1/60);
    assert.equal(g.flight.made,false);
    step(g,{guard:true,box:true},1.37,inspect);
    assert.ok(g.players[1].motion.post?.w>.7);
  }
  // Crash the boards with each shooter in continuous practice. Check
  // the near hand of all three defenders and the return to live play.
  const braced=new Set();
  for (const [id,x] of [[7,0],[11,.38],[22,-.38]]) {
    const g=createGame('strong',{mode:'3x3'});
    if (g.owner!==id) {
      assert.ok(pass(g,id));
      for (let i=0;i<360 && g.phase!=='live';i++) step(g);
    }
    assert.equal(g.owner,id);
    assert.ok(crossover(g,'inout'));
    step(g,{x,y:1,sprint:true},.6);
    assert.ok(shoot(g,true));
    step(g,{},.287);
    assert.ok(shoot(g,false));
    for (let i=0;i<690 && g.phase!=='live';i++) {
      step(g,{box:true},1/120,inspect);
      for (const p of g.players) if (p.motion.post?.w>.7) braced.add(p.id);
    }
    assert.equal(g.phase,'live');
    assert.equal(g.owner,id);
  }
  assert.deepEqual(braced,new Set(flare));
  // Call a finish while the ball is behind the heels or between the legs.
  // Include the actual gather, so a correct landing can't hide clipping
  // on the way back into a shot, an outlet pass or a dunk.
  for (const move of ['legs','wrap']) for (const kind of ['shot','pass','dunk']) {
    for (const progress of [.09,.29,.45,.53,.73,.89]) {
      const g=createGame('strong',{mode:'3x3',finisher:kind==='dunk' ? 7 : null});
      if (kind!=='dunk') step(g,{x:.18,y:.99},.22);
      assert.ok(crossover(g,move));
      step(g,{x:.17,y:.42},g.cross.gather+progress*g.cross.duration,inspect);
      if (kind==='shot') assert.ok(shoot(g,true));
      if (kind==='pass') assert.ok(pass(g,11));
      if (kind==='dunk') assert.ok(dunk(g,'Tomahawk'));
      for (let i=0;i<96 && g.cross;i++) step(g,{},1/120,inspect);
      assert.equal(g.cross,null);
      assert.equal(g.phase,kind==='pass' ? 'pass' : 'gather');
      step(g,{},kind==='dunk' ? .53 : .35,inspect);
    }
  }
  for (const [a,b] of [['hesi','wrap'],['wrap','inout'],['legs','wrap'],['inout','legs'],['snatch','cross'],['inout','snatch']]) {
    const {g,run,until}=sampleMatch('1x1',a+' to '+b);
    assert.ok(crossover(g,a));
    until(()=>g.players[0].progress>.54,{y:.49});
    assert.ok(crossover(g,b));
    until(()=>!g.cross,{y:.33});
    run({},.24);
  }
  assert.ok(seals>0,'Need contact on a box out');
  console.log('PASS',{frames:frame,playerPairs,deepest,seals,braced:[...braced]});
  process.exit(0);
}

// Exercise both uniforms in every duel. Follow each opening crossover
// through the dunk, check ball, defensive possession and rebound.
if (process.argv[2]==='duels') {
  for (const id of tide) for (const opponent of flare) {
    for (const style of ['Windmill','Tomahawk']) {
      const {g,run,until}=sampleMatch('1x1',style,[id,opponent]);
      // Bell starts with a pull-up. Sample his next attack as well so
      // both the jumper and a windmill release appear in the run.
      if (opponent===15 && style==='Tomahawk') g.match.stats[opponent].shots=1;
      assert.ok(crossover(g));
      until(()=>canDunk(g),{y:1,sprint:true});
      assert.ok(dunk(g,style));
      assert.equal(g.players[0].finishHand,-1);
      until(()=>g.owner===opponent);
      assert.equal(g.match.stats[id].points,1);
      const guard={guard:style==='Windmill'};
      until(()=>g.phase==='gather',guard);
      if (guard.guard) shoot(g,true);
      until(()=>g.phase==='shot',guard);
      shoot(g,false);
      until(()=>g.phase==='live',guard);
      if (g.owner===id && g.match.clear) until(()=>!g.match.clear,{y:-1,sprint:true});
      run({},.2);
    }
    // Change the entry angle and plant on the other side. A second
    // crossover on the check returns the ball to the right hand.
    for (const style of ['Windmill','Tomahawk']) {
      const {g,run,until}=sampleMatch('1x1',style,[id,opponent]);
      assert.ok(crossover(g));
      run({},.8);
      assert.ok(crossover(g));
      run({x:1,y:1,sprint:true},.4);
      run({y:1,sprint:true},61/120);
      until(()=>canDunk(g),{x:-.37,y:1,sprint:true});
      assert.ok(dunk(g,style));
      assert.equal(g.players[0].finishHand,1);
      until(()=>g.owner===opponent);
      assert.equal(g.match.stats[id].points,1);
    }
    console.log('Checked',id,opponent,frame);
  }
  assert.deepEqual(shooters,new Set([...tide,...flare]));
  assert.deepEqual(handlers,shooters);
  console.log('PASS', {frames:frame,playerPairs,deepest,releases});
  process.exit(0);
}

if (process.argv[2]==='pickup') {
  oneOnOne();
  twentyOne();
  pickupDunks();
  for (const take of [duelTake,twentyOneTake]) {
    for (const {game} of take()) inspect(game);
  }
  assert.deepEqual(shooters,new Set([7,4,15,22,32]));
  assert.deepEqual(handlers,shooters);
  console.log('PASS', {frames:frame,playerPairs,deepest,releases});
  process.exit(0);
}

for (const {game} of finishingTake()) inspect(game);
assert.deepEqual([...handlers],[7,11,22]);
assert.deepEqual(shooters,handlers);
assert.deepEqual(releases.map(([,side])=>side),[1,-1,1]);

for (const {game} of defenseTake()) inspect(game);
assert.deepEqual(releases.slice(3).map(([id,side])=>[id,side]),[[7,-1],[11,1]]);

// Timed crossover into a pull-up and a straight drive off a quick tap.
// Keep checking the ball and the two rebounders through the final frame.
for (const tap of [false,true]) {
  const g=createGame();
  const gather=tap ? 73 : 104;
  for (let i=0;i<580 && g.phase!=='over';i++) {
    if (!tap && i===40) crossover(g);
    if (i===gather) shoot(g,true);
    if (i===gather+(tap ? 9 : 60)) {
      shoot(g,false);
      if (!tap) inspect(g);
    }
    const input=i>=gather ? {} : tap ? {y:1,sprint:true} : i<40 ? {y:1} : {x:-1};
    step(g,input);
    inspect(g);
  }
  assert.equal(g.phase,'over');
}

assert.deepEqual(releases.slice(5).map(([id,side])=>[id,side]),[[7,1],[7,1]]);

// Two late caroms that put the shooter's hands beside a defender's
// lowering arm. On both misses the shooter reaches the loose ball first.
for (const right of [false,true]) {
  const g=createGame(),start=right ? 172 : 84;
  for (let i=0;i<600 && g.phase!=='over';i++) {
    if (i===10) crossover(g);
    if (i===start) shoot(g,true);
    if (i===start+(right ? 26 : 9)) shoot(g,false);
    const input=i>=10 && i<44 ? {x:right ? 1 : -1,y:.3,sprint:true} :
      {x:right ? .352 : 0,y:1,sprint:right};
    step(g,input);
    inspect(g);
  }
  assert.equal(g.phase,'over');
  assert.equal(g.points,0);
  assert.equal(g.board.id,g.owner);
  assert.ok(g.board.held);
}

for (const {game} of footworkTake()) inspect(game);

// Trapped near the left baseline, Lin sends a pass to the opposite
// wing as Vale brakes from a full sprint. Check the first shoulder
// in the passing lane as well as the catch on the other side.
{
  const g=createGame('strong',{practice:true});
  const [cole,lin,ellis,,,vale]=g.players;
  g.owner=lin.id;
  cole.action='idle';
  Object.assign(lin,{action:'dribble',x:-7,y:-.48,vx:-2.73,vy:6.06,angle:-.45});
  Object.assign(ellis,{x:6.8,y:-3.16,angle:-1.38});
  Object.assign(vale,{x:-5.2,y:-1.18,vx:-2.49,vy:4.77,angle:-1.2});
  Object.assign(g.ball,{x:-6.91,y:.24,z:.83});
  for (const p of g.players) p.motion=stance(p,g);
  vale.motion.heading=-.47;
  pass(g,ellis.id);
  for (let i=0;i<200 && g.phase==='pass';i++) {
    step(g);
    inspect(g);
  }
  assert.equal(g.owner,ellis.id);
}

// Run the baseline shoulder to shoulder from the right wing. As Ellis
// switches hands, Bell needs to bring his fingertips above the guard arm.
{
  const g=createGame('strong',{practice:true});
  pass(g,22);
  for (let i=0;i<200 && g.phase==='pass';i++) step(g);
  assert.equal(g.owner,22);
  const ellis=g.players.find(p=>p.id===22);
  for (let i=0;i<160;i++) {
    if (i===23) crossover(g);
    const wide=.771*Math.max(0,1-(i-58)/66);
    step(g,{x:.22+wide-ellis.x,y:-1.894-ellis.y,sprint:true});
    inspect(g);
  }
  assert.equal(g.crosses,1);
}

// Short changes of direction at the rim. Repeat the same sequences that
// put a helping defender's fingers next to a shoulder or a teammate's hand.
function* cuts(id,seed) {
  let state=seed;
  const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/2**32);
  const g=createGame('strong',{practice:true});
  if (id!==7) pass(g,id);
  for (let i=0;i<200 && g.phase==='pass';i++) step(g);
  assert.equal(g.owner,id);
  const p=g.players.find(q=>q.id===id);
  let move,next=0,turn=42;
  for (let i=0;i<500;i++) {
    if (i===turn) {
      crossover(g);
      turn+=Math.floor(43+110*random());
    }
    if (i===next) {
      const angle=Math.atan2(-p.x,-2.16-p.y)+(random()-.5)*(i>110 ? 4.7 : 1.35);
      move={x:Math.sin(angle),y:Math.cos(angle),sprint:random()>.25};
      next+=Math.floor(14+58*random());
    }
    step(g,move);
    yield g;
  }
}

for (const index of [613,260,236,2081,1727,1990,1700,1805,3343,3452,3387,3393,3405,9641,9795,11138]) {
  const id=[7,11,22][index%3];
  for (const game of cuts(id,index*176237+4376)) inspect(game);
}

// A keyboard sequence at game speed. Integer frame lengths split the
// last physics step at a different point in each stride. Check those
// partial steps too, including a catch immediately followed by a shot.
function playAtCadence(milliseconds) {
  const g=createGame('strong',{practice:true});
  const session=g.practice;
  let frameIndex=0;
  function play(frames,input={}) {
    for (let j=0;j<frames;j++) {
      const dt=milliseconds[frameIndex++%milliseconds.length]/1000;
      step(g,input,dt,inspect);
    }
  }
  function catchBall(id) {
    for (let k=0;k<350 && g.phase!=='live';k++) play(1);
    assert.equal(g.phase,'live');
    assert.equal(g.owner,id);
    assert.equal(g.practice,session);
  }
  function attempt(hold) {
    const shooter=g.owner;
    assert.ok(shoot(g,true));
    play(hold);
    assert.ok(shoot(g,false));
    catchBall(shooter);
  }

  warmup(g,.35);
  play(15,{x:1,y:1});
  assert.ok(crossover(g));
  play(22,{x:-1,y:1,sprint:true});
  play(20,{y:1,sprint:true});
  for (let i=0;i<110 && g.range>1.65;i++) play(1,{x:i<28 ? 1 : 0,y:1,sprint:true});
  assert.ok(g.range<=1.65);
  attempt(5);

  play(12);
  play(58,{y:-1,sprint:true});
  play(27);
  play(45,{y:1,sprint:true});
  assert.ok(pass(g,11));
  catchBall(11);
  play(7);
  attempt(30);

  play(12);
  play(12,{x:1,y:-1});
  assert.ok(crossover(g));
  play(32,{x:1,y:1,sprint:true});
  for (let i=0;i<82 && g.range>1.65;i++) play(1,{x:1,sprint:true});
  assert.ok(g.range<=1.65);
  attempt(6);
  play(22);
  assert.deepEqual(session,{shots:3,made:3});
  assert.equal(g.crosses,2);
  assert.equal(g.passes,1);
}

for (const times of [[17,17,16],[16,16,16,16,16,20],[1000/60]]) playAtCadence(times);

// Screens, cuts and a corner three on the uninterrupted practice clock.
for (const {game} of teamworkTake()) inspect(game);

// Stress two tight situations with the same analog inputs as live play.
// The first pass interrupts a change of hands on a low bounce. On the
// second play a defender collects the ball right beside the shooter.
for (const cross of [true,false]) {
  const g=createGame('strong',{practice:true});
  const play=(steps,x=0,y=0)=>step(g,{x,y,sprint:true},steps/120,inspect);
  warmup(g,cross ? .65471 : .06338);
  if (cross) {
    crossover(g);
    play(93,.76548,-.56129);
    assert.ok(callPlay(g,'screen'));
    play(126);
    play(10,.96107,.80858);
    play(119,.19143,.99877);
    crossover(g);
    play(13,.19143,.99877);
  } else {
    play(6);
    assert.ok(callPlay(g,'screen'));
    play(268);
    play(60,.95202,-.57856);
    play(79,-.08574,.99598);
  }
  assert.ok(pass(g,22));
  assert.ok(shoot(g,true));
  for (let k=0;k<210 && g.phase==='pass';k++) play(1);
  assert.equal(g.phase,'gather');
  assert.equal(g.owner,22);
  play(cross ? 15 : 9);
  assert.ok(shoot(g,false));
  for (let k=0;k<650 && g.phase!=='live';k++) play(1);
  assert.equal(g.phase,'live');
  assert.equal(g.practice.shots,1);
}

// Abort a pick mid-approach and throw to Ellis. As he attacks the
// lane, Lin pivots from a sprint to a drift on the far side.
{
  const g=createGame('strong',{practice:true});
  const run=(steps,x,y)=>step(g,{x,y,sprint:true},steps/120,inspect);
  warmup(g,.565921);
  run(68,.203722,-1.017711);
  assert.ok(callPlay(g,'screen'));
  step(g,{},150/120,inspect);
  run(36,1.00181,.467943);
  run(1,.141723,.999993);
  assert.ok(crossover(g));
  run(61,.141723,.999993);
  assert.ok(pass(g,22));
  for (let k=0;k<210 && g.phase==='pass';k++) step(g,{},1/120,inspect);
  assert.equal(g.owner,22);
  const ellis=g.players[2];
  for (let i=0;i<96;i++) run(1,.259841-ellis.x,-1.84-ellis.y);
  assert.equal(g.players[1].route.role,'drift');
}

for (const role of ['slip','pop','backdoor']) {
  const g=createGame('strong',{practice:true});
  if (role==='pop') {
    crossover(g);
    step(g,{},53/120,inspect);
  }
  if (role==='backdoor') {
    step(g,{x:1,y:1,sprint:true},1.24,inspect);
  } else {
    assert.ok(callPlay(g,'screen'));
    step(g,{},.71,inspect);
    if (role==='slip') assert.ok(callPlay(g,'cut'));
    else step(g,{},3.48,inspect);
  }
  assert.equal(g.play.role,role);
  const target=g.play.id;
  assert.ok(pass(g,target));
  for (let k=0;k<210 && g.phase==='pass';k++) step(g,{},1/120,inspect);
  assert.equal(g.owner,target);
  step(g,{},.28,inspect);
}

// Turn the corner on the other shoulder. The guard has to squeeze
// past the higher of the screener's two folded forearms.
{
  const g=createGame('strong',{practice:true});
  const [,,ellis,wynn]=g.players;
  step(g,{x:1,sprint:true},1,inspect);
  step(g,{},.42,inspect);
  if (g.play) callPlay(g,'screen');
  assert.ok(callPlay(g,'screen'));
  assert.equal(g.play.id,22);
  assert.equal(g.play.side,-1);
  for (let i=0;i<380 && !g.play?.set;i++) step(g,{},1/120,inspect);
  assert.ok(g.play?.set);
  step(g,{},.21,inspect);
  let tight=0;
  function cross(g) {
    if (ellis.route.planted && Math.hypot(wynn.x-ellis.x,wynn.y-ellis.y)<1.06 &&
        ellis.motion.rightArm>.95) tight++;
    inspect(g);
  }
  step(g,{x:-1,y:-.32,sprint:true},.5,cross);
  step(g,{x:-.55,y:1,sprint:true},.74,cross);
  assert.ok(tight>14);
  assert.equal(g.play.role,'roll');
}

const firstDunk=releases.length;
for (const {game} of dunkTake()) inspect(game);
assert.deepEqual(releases.slice(firstDunk).map(([id,side])=>[id,side]),[[22,1],[11,-1],[7,1]]);

function throughLanding(g,style) {
  const count=releases.length;
  assert.ok(dunk(g,style));
  for (let i=0;i<450 && g.phase!=='live';i++) step(g,{},1/120,inspect);
  assert.equal(g.phase,'live');
  assert.equal(g.practice.made,1);
  assert.equal(releases.length,count+1);
}

// Check the twelve combinations available at the practice start.
for (const id of [7,11,22]) for (const style of ['Windmill','Tomahawk']) {
  for (const left of [false,true]) {
    const g=createGame('strong',{practice:true,finisher:id});
    warmup(g,.289);
    if (left) {
      assert.ok(crossover(g));
      step(g,{},.452,inspect);
    }
    throughLanding(g,style);
    assert.equal(releases.at(-1)[1],left ? -1 : 1);
  }
}

// Lin catches on the wing and plants across the baseline at speed.
// The first shoe must leave the opposite heel room to land on the turn.
{
  const g=createGame('weak',{practice:true});
  warmup(g,.3806616840418428);
  assert.ok(pass(g,11));
  for (let i=0;i<180 && g.phase==='pass';i++) step(g,{},1/120,inspect);
  const lin=g.players[1];
  for (let i=0;i<240 && g.range>=2.02;i++) {
    step(g,{x:-lin.x,y:-1.84-lin.y,sprint:true},1/120,inspect);
  }
  assert.ok(Math.hypot(lin.vx,lin.vy)>6 && g.range>1.96);
  throughLanding(g,'Windmill');
}

console.log('PASS', {frames:frame,playerPairs,deepest,releases});
