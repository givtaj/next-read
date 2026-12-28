// Sample the shipped game, including animation, facial movement and ball spin.
// Only used by Blender's optional editable scene export.
import { readFileSync } from 'node:fs';
import { animate, expression, openingPose } from '../public/animation.mjs';
import { createGame, step, shoot, crossover, pass, targets } from '../public/game.mjs';
import { recordPossession, courtside } from '../public/replay.mjs';
import { footworkTake } from './footwork.mjs';
import { finishingTake } from './finishing.mjs';
import { defenseTake } from './defense.mjs';
import { teamworkTake } from './teamwork.mjs';
import { dunkTake } from './dunks.mjs';
import { duelTake, twentyOneTake } from './pickup.mjs';
import { moveTake } from '../public/moves.mjs';
import { rimResponse } from '../public/dunk.mjs';

const rig = JSON.parse(readFileSync(new URL('../public/rig.json',import.meta.url)));
const fps = 30;
const frames = [];
const markers = {};
function capture(g,frame,view) {
  const anchors = {};
  for (const p of g.players) {
    anchors[p.id] = [p.x,p.y,p.jump,p.motion.heading,...expression(p,g.time).slice(0,2)];
  }
  const palette = frame===0 ? openingPose(rig) : animate(rig,g);
  const basket=[...rimResponse(g),g.ball.x,g.ball.y,g.ball.z];
  const gold=g.players.find(p=>p.gold)?.id;
  frames.push({anchors,view,basket,gold,matrices:Array.from(palette,n=>Math.round(n*1e6)/1e6)});
}

const timed = createGame();
const tape = recordPossession();
tape.record(timed);
for (let frame=0;timed.phase!=='over' && frame<160;frame++) {
  if (frame===10) crossover(timed);
  if (frame===26) shoot(timed,true);
  if (frame===41) shoot(timed,false);
  step(timed,frame<10 ? {y:1} : frame<26 ? {x:-1} : {},1/fps,tape.record);
}
markers.drive = 1;
const last = Math.round(tape.duration*fps);
for (let frame=0;frame<=last;frame++) {
  const progress = frame/last;
  const g = tape.at(progress);
  const lens = courtside(g,progress,1.6);
  capture(g,frame,lens);
}
markers.practice = frames.length+1;
const practice = createGame('strong',{practice:true});
for (let frame=0;frame<=fps*6;frame++) {
  if (frame===9) crossover(practice);
  if (frame===30) pass(practice,targets(practice)[0]);
  if (frame===61) shoot(practice,true);
  if (frame===76) shoot(practice,false);
  if (frame===159) crossover(practice);
  capture(practice,frames.length,null);
  const input = frame<9 ? {y:1} : frame<28 ? {x:-1,y:.3} :
    frame>92 && frame<121 ? {x:.44,y:-.74} : frame>=159 ? {x:1} : {};
  step(practice,input,1/fps);
}
if (!practice.practice.made || practice.phase!=='live') throw Error('Incomplete practice take');

// Each close-up sequence follows a continuous run at half speed. Keep
// cuts on exact sampled frames so the camera stays aligned with the ball.
markers.moves=[];
for (const take of [footworkTake,finishingTake,defenseTake,teamworkTake,dunkTake,duelTake,twentyOneTake,moveTake]) {
  let tick=0;
  for (const {game,view,mark} of take()) {
    if (tick++%2) continue;
    if (mark) {
      // Blender looks up timeline markers by name across all takes.
      if (markers.moves.some(([,label])=>mark===label)) throw Error('Duplicate camera marker '+mark);
      markers.moves.push([frames.length+1,mark]);
    }
    capture(game,frames.length,view);
  }
}
process.stdout.write(JSON.stringify({fps,markers,frames}));
