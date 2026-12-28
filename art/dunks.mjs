// Follow one real practice run through a screen, the roll to the
// basket, a left-hand windmill and a final drive along the baseline.
import { createGame, step, dunk, crossover, pass, callPlay } from '../public/game.mjs';
import { follow } from '../public/camera.mjs';

export function* dunkTake() {
  const g=createGame('strong',{practice:true});
  const pivot={x:g.players[0].x,y:g.players[0].y,shot:0};
  const marks={0:'Free the roller',228:'Split the coverage',392:'Pocket pass',
    448:'Catch and climb',534:'Ellis · Tomahawk',714:'Under the rim',
    834:'Switch to the left',964:'Two-foot plant',1062:'Lin · Windmill',
    1302:'Skip to the right',1544:'Long stride',1640:'Cole · Tomahawk',1852:'Play on'};
  for (let i=0;i<1920;i++) {
    if (i===0) callPlay(g,'screen');
    if (i===393) pass(g,22);
    if (i===748) pass(g,11);
    if (i===835) crossover(g);
    if (i===1303) pass(g,7);
    if (i===447 || i===1544) dunk(g,'Tomahawk');
    if (i===964) dunk(g,'Windmill');
    const p=g.players.find(q=>q.id===g.owner);
    // Match the playable tracking camera and focus at the shooter's
    // chest. The camera travels continuously through all three scores.
    const {eye,forward,span}=follow(g,pivot,1/120,1.6,false);
    const focus=Math.hypot(p.x-eye[0],p.y-eye[1],1.45+p.jump-eye[2]);
    const aim=eye.map((v,k)=>v+focus*forward[k]);
    yield {game:g,view:{eye,aim,size:span[0],focus},mark:marks[i]};
    const drive=g.phase==='live' && (i>=835 && i<964 || i>=1303 && i<1544);
    const input=i>=228 && i<273 ? {x:1,sprint:true} :
      i>=273 && i<383 ? {y:1,sprint:true} :
      drive ? {x:-p.x,y:-1.84-p.y,sprint:true} : {};
    step(g,input);
  }
  if (g.practice.made!==3 || g.passes!==3 || g.crosses!==1 || g.phase!=='live') {
    throw Error('Incomplete dunk take');
  }
}
