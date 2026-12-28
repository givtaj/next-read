import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { animate, portraitBall } from '../public/animation.mjs';
import { createGame, crossover, pass, shoot, step, warmup } from '../public/game.mjs';
import { recordPossession, courtside } from '../public/replay.mjs';

const rig = JSON.parse(readFileSync(new URL('../public/rig.json', import.meta.url)));

test('the shipped Blender mesh, skin weights and animated joint palette agree', () => {
  const data = gunzipSync(readFileSync(new URL('../public/sunset.bin.gz', import.meta.url)));
  assert.equal(data.subarray(0,4).toString(),'NR02');
  const count = data.readUInt32LE(4), total = data.readUInt32LE(8);
  assert.equal(rig.version,2);
  assert.equal(data.readUInt32LE(12),rig.bind.length);
  assert.equal(data.byteLength,16+36*count+4*total);
  const indices = new Uint32Array(data.buffer,data.byteOffset+16+36*count,total);
  const seen = new Set(), actors = new Set();
  let end = 0;
  for (const draw of rig.draws) {
    const {first,count:length,player,base,joints} = draw;
    assert.equal(first,end);
    assert.ok(length>0 && length%3===0);
    assert.ok(joints<64 && base+joints<rig.bind.length);
    end += length;
    let blended = false, skin = false, blink = false;
    const bones=rig.players[player];
    const soles = new Map();
    if (bones) for (const id of [bones.shoeL,bones.shoeR]) soles.set(id,Infinity);
    const visited = new Set();
    for(let i=first;i<end;i++) {
      const index = indices[i];
      if (visited.has(index)) continue;
      visited.add(index);
      assert.ok(index<count);
      const offset = 16+36*index;
      if (bones) {
        const x=data.readFloatLE(offset), y=data.readFloatLE(offset+4), z=data.readFloatLE(offset+8);
        assert.ok(x*x+y*y+z*z<2.25**2);
        const id=base+data[offset+20];
        if (soles.has(id)) {
          const m=rig.bind[id];
          const height=m[8]*x+m[9]*y+m[10]*z+m[11];
          soles.set(id,Math.min(soles.get(id),height));
        }
      }
      let sum = 0;
      for(let j=0;j<4;j++) {
        const joint = data[offset+20+j], weight = data[offset+24+j];
        if (!weight) continue;
        assert.ok(joint<=joints && (joint>0 || player===null));
        seen.add(base+joint);
        sum += weight;
      }
      assert.equal(sum,255);
      blended ||= data[offset+24]<255;
      skin ||= data[offset+19]===3;
      blink ||= data[offset+35]===1;
    }
    if (player) {
      for (const sole of soles.values()) assert.ok(Math.abs(sole+.10)<.0001);
      assert.ok(blended && skin && blink);
      assert.ok(rig.players[player]);
      actors.add(player);
    }
  }
  assert.equal(end,total);
  assert.equal(actors.size,6);
  assert.equal(seen.size,rig.bind.length);
});

test('dribbling before the first input leaves the clock and defense alone', () => {
  const g=createGame();
  const defense=structuredClone(g.players.filter(p=>p.team==='defense'));
  const z=g.ball.z;
  warmup(g,30.125);
  assert.equal(g.clock,6.4);
  assert.notEqual(g.ball.z,z);
  assert.deepEqual(g.players.filter(p=>p.team==='defense'),defense);
});

test('all six portraits turn with the ball held in the same hand', () => {
  for (const p of createGame().players) {
    const bones=rig.players[p.id];
    for (const angle of [0,Math.PI/2,Math.PI]) {
      const pose={...p,action:'portrait',angle};
      const ball=portraitBall(pose,bones.scale);
      const palette=animate(rig,{players:[pose],time:1,ball});
      assert.ok(palette.every(Number.isFinite));
      const right=(ball.x-p.x)*Math.cos(angle)-(ball.y-p.y)*Math.sin(angle);
      assert.ok(right>.39 && right<.46);
      assert.equal(palette[bones.handR*16+15],1);
      assert.equal(palette[bones.head*16+15],1);
    }
  }
});

test('passing and shooting from a crossover preserve the pose at the transition', () => {
  for (const delay of [.04,.18,.27,.39]) {
    for (const kick of [true,false]) {
      const g=createGame();
      crossover(g);
      step(g,{x:-1},delay);
      const from=animate(rig,g);
      if (kick) pass(g,11);
      else shoot(g,true);
      const to=animate(rig,g);
      for (let i=0;i<from.length;i++) assert.ok(Math.abs(from[i]-to[i])<1e-5);
    }
  }
});

test('the replay stays on the receiving side of the first crossover', () => {
  const g=createGame(), tape=recordPossession();
  tape.record(g);
  step(g,{y:1},.32,tape.record);
  crossover(g);
  step(g,{x:-1},.55,tape.record);
  for (const t of [0,.5,1]) {
    const pose=tape.at(t);
    const camera=courtside(pose,t,1.66);
    assert.ok(camera.eye[0]<pose.players.find(p=>p.id===7).x);
  }
  assert.equal(tape.at(0).players[0].hand,1);
  assert.equal(tape.at(1).players[0].hand,-1);
});

test('a scrubbed replay keeps the original poses, layup or three, and final score', () => {
  for (const kick of [true,false]) {
    const g=createGame(), tape=recordPossession();
    tape.record(g);
    const start=structuredClone(g.players);
    step(g,{y:1},.53,tape.record);
    if (kick) {
      pass(g,11);
      step(g,{},.88,tape.record);
    }
    shoot(g,true);
    step(g,{},kick ? .5 : .08,tape.record);
    shoot(g,false);
    step(g,{},3,tape.record);
    const end=structuredClone(g);
    assert.equal(g.points,kick ? 3 : 2);
    assert.equal(tape.at(1).owner,kick ? 11 : 7);
    assert.deepEqual(tape.at(0).players,start);
    assert.deepEqual(tape.at(1).ball,g.ball);
    let finish=false;
    for (let i=0;i<=120;i++) {
      const pose=tape.at(i/120);
      finish ||= pose.players.some(p=>p.action===(kick ? 'shoot' : 'layup') && p.jump>0);
      const {eye,aim,size}=courtside(pose,i/120,1.6);
      assert.ok([...eye,...aim,size].every(Number.isFinite));
      const matrices=animate(rig,pose);
      assert.ok(matrices.every(Number.isFinite));
      for (let bone=1;bone<rig.bind.length;bone++) assert.equal(matrices[bone*16+15],1);
    }
    assert.ok(finish);
    assert.deepEqual(g,end);
  }
});
