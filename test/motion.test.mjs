import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, step, crossover, shoot, pass, warmup, dunk } from '../public/game.mjs';
import { finishingTake } from '../art/finishing.mjs';
import { defenseTake } from '../art/defense.mjs';
import { moveTake, chapters } from '../public/moves.mjs';
import { teamworkTake } from '../art/teamwork.mjs';
import { animate } from '../public/animation.mjs';
import { cameraView, project, follow } from '../public/camera.mjs';
import { scaleOf } from '../public/motion.mjs';

const rig = JSON.parse(readFileSync(new URL('../public/rig.json', import.meta.url)));
const point = p => [p.x,p.y,p.z];
const distance = (a,b) => Math.hypot(...a.map((x,i)=>x-b[i]));

// Invert each orthogonal bind frame. Check where a joint actually lands in
// the rendered geometry, including the scale of the individual athlete.
const rest = rig.bind.map(m=>m && [0,1,2].map(i=>[0,4,8].reduce((a,j)=>
  a-m[j+3]*m[i+j]/(m[j]*m[j]+m[j+1]*m[j+1]+m[j+2]*m[j+2]),0)));
function world(palette,id) {
  const b = rig.players[id];
  return key => {
    const index = b[key];
    const [x,y,z] = rest[index];
    return [0,1,2].map(i=>{
      const k = index*16+i;
      return palette[k]*x+palette[k+4]*y+palette[k+8]*z+palette[k+12];
    });
  };
}

function touches(g,side) {
  const at = world(animate(rig,g),g.owner);
  const ball = point(g.ball);
  // Knuckle centre sits just outside the leather, with room for skin.
  const gap = distance(at('middle1'+side),ball)-.121;
  assert.ok(gap>=.003 && gap<.028, 'finger clearance '+gap);
  assert.ok(distance(at('hand'+side),ball)>.136);
}

test('a queued counter catches lower, loads the support foot and keeps one bounce per move',()=>{
  const drive={x:-.55,y:1,sprint:true};
  for (const [first,next] of [['cross','double'],['cross','inout'],['hesi','snatch'],
    ['legs','cross'],['inout','cross'],['wrap','inout'],['cross','legs']]) {
    const g=createGame('strong',{mode:'3x3'});
    const p=g.players[0];
    step(g,drive,.324);
    assert.ok(crossover(g,first));
    step(g,drive,g.cross.gather+.54*g.cross.duration);
    const single=structuredClone(g);
    const start=g.cross;
    assert.ok(crossover(g,next));
    for (let i=0;i<60 && g.cross===start;i++) {
      step(g,drive);
      step(single,drive);
    }
    assert.equal(single.cross,null);
    assert.equal(g.cross?.move,next);
    assert.equal(g.bounces,single.bounces);
    const catchAt=world(animate(rig,g),p.id);
    const normal=world(animate(rig,single),p.id);
    // Compare the same input up to the rising bounce. A snatch also
    // has to arrest the drive before the retreat dribble starts.
    assert.ok(g.ball.z<single.ball.z-.026);
    assert.ok(catchAt('pelvis')[2]<normal('pelvis')[2]-.018);
    if (next==='snatch') assert.ok(p.vy<single.players[0].vy-1);
    if (next!=='legs') assert.equal(g.cross.gather,0);

    let presses=0,previous=catchAt;
    for (let i=0;i<110 && g.cross;i++) {
      step(g,drive);
      const at=world(animate(rig,g),p.id);
      for (const key of ['handL','handR','shoeL','shoeR','head']) {
        assert.ok(distance(at(key),previous(key))<.15,first+' to '+next+' jumped at '+key);
      }
      const {loadLeg,left,right}=p.motion;
      if (Math.abs(loadLeg)>.56) {
        const shoe=loadLeg<0 ? left : right;
        // The first sample of a swing still has the old planted pose.
        assert.ok(shoe.contact || shoe.age===0);
        assert.equal(shoe.lift,0,'pushing off thin air');
        presses++;
      }
      previous=at;
    }
    assert.ok(presses>=2);
    assert.equal(g.cross,null);
    assert.equal(g.bounces,single.bounces+1);
    assert.equal(g.clock,null);
  }
});

test('the driver shields with his inside shoulder while the beaten guard tucks his arm',()=>{
  const g=createGame('strong',{mode:'3x3'});
  const [runner,,,guard]=g.players;
  let lead=0,trail=0;
  step(g,{y:1,sprint:true},1.34,()=>{
    if (runner.motion.shield>-.94) return;
    const palette=animate(rig,g);
    const p=world(palette,runner.id),q=world(palette,guard.id);
    assert.ok(g.ball.x-runner.x>.37,'ball exposed on the inside');
    assert.ok(distance(p('handL'),p('armL'))<.41,'extended forearm on a drive');
    if (guard.y>runner.y+.1 && p('armL')[2]+.03<p('armR')[2]) lead++;
    if (guard.y<runner.y && guard.motion.chase>.73) {
      assert.ok(distance(q('handR'),q('armR'))<.4,'guard reaches through the runner');
      trail++;
    }
  });
  assert.ok(lead>12 && trail>10,'expected a shoulder lead followed by a pursuit run');
});

test('a two-hand rebound off a planted seal can go straight into another practice shot',()=>{
  for (const [id,x] of [[7,0],[11,.38],[22,-.38]]) {
    const g=createGame('strong',{mode:'3x3'});
    const {players,practice,ball}=g;
    const p=players.find(q=>q.id===id);
    if (g.owner!==id) {
      assert.ok(pass(g,id));
      for (let i=0;i<360 && g.phase!=='live';i++) step(g);
    }
    assert.ok(crossover(g,'inout'));
    step(g,{x,y:1,sprint:true},.6);
    assert.ok(shoot(g,true));
    step(g,{},.287);
    assert.ok(shoot(g,false));

    let braced=false,caught=false;
    for (let i=0;i<480 && g.phase!=='gather';i++) {
      step(g,{box:true});
      const {left,right}=p.motion;
      if (p.seal>.4 && left.contact && right.contact &&
          Math.hypot(left.x-right.x,left.y-right.y)>.58) braced=true;
      if (g.phase==='return' && !caught) {
        assert.ok(braced && p.jump>.08);
        assert.equal(g.board.id,id);
        const at=world(animate(rig,g),id);
        assert.ok(ball.z>at('head')[2]+.3);
        for (const side of ['L','R']) {
          const gap=distance(at('middle1'+side),point(ball));
          assert.ok(gap>.121 && gap<.17,'fingers lost the high catch');
          assert.ok(at('shoe'+side)[2]>.14);
        }
        caught=true;
        assert.ok(shoot(g,true));
      }
      assert.equal(g.clock,null);
      assert.equal(g.players,players);
      assert.equal(g.ball,ball);
      assert.equal(g.practice,practice);
    }
    assert.ok(caught);
    assert.equal(g.phase,'gather');
    assert.equal(p.jump,0);
    assert.ok(!p.spring && !p.boxing && !p.sealAt);
    assert.equal(g.owner,id);
    assert.equal(practice.shots,1);
    step(g,{},.496);
    assert.ok(shoot(g,false));
    for (let i=0;i<780 && g.phase!=='live';i++) step(g);
    assert.equal(g.phase,'live');
    assert.equal(g.owner,id);
    assert.equal(practice.shots,2);
    assert.equal(g.clock,null);
  }
});

test('the trailing player plants and braces as the rebound lane closes',()=>{
  let inside=0,touches=0,previous;
  const support=new Set();
  for (const {game:g,chapter} of moveTake()) {
    if (chapters[chapter][0]!=='box') continue;
    const [rebounder,runner]=g.players;
    const m=runner.motion;
    const at=world(animate(rig,g),runner.id);
    // Bell turns left into the lane. His near hand comes up, stays
    // short of Cole's ribs, then comes down as Cole breaks away.
    const hand=at('middle1L');
    if (previous) assert.ok(distance(hand,previous)<.14,'abrupt brace or release');
    previous=hand;
    if (rebounder.seal>.78) {
      inside++;
      assert.ok(m.left.contact || m.right.contact,'floating during a box out');
      if (m.left.contact) support.add('left');
      if (m.right.contact) support.add('right');
      const gap=Math.hypot(hand[0]-rebounder.x,hand[1]-rebounder.y);
      if (gap<.4) {
        assert.ok(gap>.23 && hand[2]>1 && hand[2]<1.4);
        touches++;
      }
    }
  }
  assert.ok(inside>=12 && touches>=8);
  assert.equal(support.size,2);
});

test('move guide stays in frame and eases through the wrist roll, hesitation and rebound',()=>{
  const keys=['handL','handR','head','forearmL','forearmR','calfL','calfR','shoeL','shoeR'];
  for (const [w,h] of [[1280,720],[320,568]]) {
    let count=0,last,previous,stats,sawSeal=false,sawClear=false;
    const marks=[];
    for (const {game:g,view,mark} of moveTake(w/h)) {
      if (mark) {
        assert.equal(count%2,0);
        marks.push(mark);
      }
      const [x,y]=project(cameraView(view,w/h),g.ball,g.ball.z,w,h);
      assert.ok(x>w*.075 && x<w*.925 && y>h*.053 && y<h*(w<h ? .68 : .79),
        'Obscured guide ball at '+count);
      if (w>h) {
        const at=world(animate(rig,g),7);
        // The check at the top after a make starts a new possession.
        if (previous && last===g.players) for (const key of keys) {
          const limit=key==='head' ? .106 : key.startsWith('shoe') ? .15 : .142;
          assert.ok(distance(at(key),previous(key))<limit,key+' jumped at '+count);
        }
        previous=at;
        last=g.players;
      }
      sawSeal ||= g.players[0].seal>.25;
      sawClear ||= g.match.clear;
      stats=g.match.stats[7];
      count++;
    }
    assert.deepEqual(marks,chapters.map(([,name])=>'Moves · '+name));
    assert.ok(sawSeal && sawClear && count>1500);
    assert.deepEqual(stats,{points:3,made:2,shots:2,boards:1});
  }
});

test('keep the ball in the palm through both dunk paths and step into the landing',()=>{
  const keys=['shoeL','shoeR','calfL','calfR','forearmL','forearmR','handL','handR','head'];
  for (const id of [7,11,22]) for (const style of ['Windmill','Tomahawk']) {
    for (const side of ['L','R']) {
      const g=createGame('strong',{practice:true,finisher:id});
      const p=g.players.find(q=>q.id===id);
      warmup(g,.289);
      if (side==='L') {
        crossover(g);
        step(g,{},.452);
      }
      let previous=world(animate(rig,g),id);
      assert.ok(dunk(g,style));
      let wide=0,behind=0,reach=0,samples=0;
      for (let i=0;i<240 && p.action==='dunk';i++) {
        step(g);
        const at=world(animate(rig,g),id);
        for (const key of keys) {
          assert.ok(distance(at(key),previous(key))<.14,`#${id} ${style} ${key} snapped at ${i}`);
        }
        previous=at;
        if (g.phase==='gather' && g.time-g.start>=p.form.set) {
          touches(g,side);
          const x=g.ball.x-p.x,y=g.ball.y-p.y;
          const c=Math.cos(p.angle),s=Math.sin(p.angle);
          wide=Math.max(wide,Math.abs(c*x-s*y));
          behind=Math.min(behind,s*x+c*y);
          samples++;
        }
        if (g.phase==='shot' && g.flight.elapsed===0) {
          touches(g,side);
          reach=at('calf'+side)[2]-at('shoe'+side)[2];
        }
      }
      assert.equal(p.action,'idle');
      assert.ok(samples>55 && reach>0);
      if (style==='Windmill') assert.ok(wide>.9 && reach<.24);
      else assert.ok(behind<-.34 && reach>.39);
    }
  }
});

test('an open shoulder camera clears pursuing defenders on a left-hand takeoff',()=>{
  for (const id of [7,11,22]) for (const style of ['Windmill','Tomahawk']) {
    const g=createGame('strong',{practice:true,finisher:id});
    const p=g.players.find(q=>q.id===id);
    warmup(g,.3);
    crossover(g);
    step(g,{},.51);
    const pivot={x:p.x,y:p.y,shot:0};
    assert.ok(dunk(g,style));
    let seen=false;
    for (let i=0;i<240 && p.action==='dunk';i++) {
      step(g);
      const lens=follow(g,pivot,1/120,1.77,false);
      const palette=animate(rig,g);
      for (const guard of g.players.filter(q=>q.team==='defense')) {
        const at=world(palette,guard.id);
        for (const key of ['head','handL','handR','forearmL','forearmR']) {
          assert.ok(distance(at(key),lens.eye)>.41,'lens too close to #'+guard.id+' '+key);
        }
      }
      if (g.phase==='shot' && g.flight.elapsed===0) {
        const [rim]=project(lens,{x:0,y:-1.66},3.05,1,1);
        const [head]=project(lens,p,p.jump+1.79,1,1);
        assert.ok(head-rim>.055,'face behind net');
        seen=true;
      }
    }
    assert.ok(seen);
  }
});

test('dribble, two-handed catch, gather and high release meet the actual ball', () => {
  for (const id of [7,11,22]) {
    const g=createGame('strong',{practice:true});
    if (id!==7) {
      pass(g,id);
      for (let n=0;n<150 && g.phase!=='live';n++) step(g);
      assert.equal(g.owner,id);
      touches(g,'L');
      touches(g,'R');
      step(g,{},.21);
    }
    touches(g,'R');
    shoot(g,true);
    for(let i=0;i<10;i++) {
      step(g,{},.05);
      touches(g,'R');
    }
    const before = point(g.ball);
    shoot(g,false);
    assert.deepEqual(point(g.ball),before);
    touches(g,'R');
    const hand = world(animate(rig,g),id)('middle1R');
    step(g,{},.083);
    const after = world(animate(rig,g),id)('middle1R');
    assert.ok(distance(hand,after)<.18);
    assert.ok(distance(after,point(g.ball))>.38);
  }
});

test('early tap finishes the gather and a left-side drive keeps the left hand and knee up', () => {
  for (const layup of [true,false]) {
    const g=createGame();
    if (layup) {
      step(g,{y:1},.53);
      crossover(g);
      step(g,{x:.65,y:1},.6);
      assert.equal(g.players[0].hand,-1);
      assert.ok(g.range<1.65);
    }
    shoot(g,true);
    step(g,{},.065);
    shoot(g,false);
    let apex=0;
    for (let i=0;i<90;i++) {
      const was = point(g.ball);
      step(g);
      assert.ok(distance(was,point(g.ball))<.122);
      apex = Math.max(apex,g.players[0].jump);
      if (g.flight && !g.flight.loading) break;
    }
    assert.equal(g.phase,'shot');
    assert.equal(g.timing,layup?'Layup':'Early');
    assert.ok(apex>.32);
    touches(g,layup?'L':'R');
    if (layup) {
      const at = world(animate(rig,g),7);
      assert.ok(at('calfL')[2]>at('calfR')[2]+.12);
    }
    step(g,{},.32);
    assert.equal(g.players[0].jump,0);
  }
});

test('cuts, sprint stops and defensive slides plant shoes and preserve limb length', () => {
  const g = createGame('strong',{practice:true});
  let contacts=0,steps=0;
  for (const input of [{x:-1,y:-1,sprint:true},{x:1,y:1,sprint:true},{x:-1},{x:1},{}]) {
    for(let frame=0;frame<88;frame++) {
      const prev=g.players.map(p=>p.motion);
      step(g,input);
      const palette=animate(rig,g);
      for (const [i,p] of g.players.entries()) {
        const b=rig.players[p.id], at=world(palette,p.id);
        const m=p.motion;
        assert.equal(scaleOf[p.id],b.scale);
        const left=at('shoeL'),right=at('shoeR');
        assert.ok((right[0]-left[0])*Math.cos(m.heading)-(right[1]-left[1])*Math.sin(m.heading)>.12);
        for (const side of ['L','R']) {
          const key=side==='L'?'left':'right';
          if (prev[i][key].contact && m[key].contact) {
            assert.equal(m[key].x,prev[i][key].x);
            assert.equal(m[key].y,prev[i][key].y);
            if (m[key].pitch===0) {
              const ankle=at('shoe'+side);
              assert.ok(Math.hypot(ankle[0]-m[key].x,ankle[1]-m[key].y)<.00001);
              assert.ok(Math.abs(ankle[2]-.101*b.scale)<.00001);
              contacts++;
            }
          } else if (m[key].contact) steps++;
          for (const [a,c,length] of [
            ['arm','forearm',b.armLength[0]],['forearm','hand',b.armLength[1]],
            ['thigh','calf',b.legLength[0]],['calf','shoe',b.legLength[1]],
          ]) {
            assert.ok(Math.abs(distance(at(a+side),at(c+side))-length*b.scale)<.003);
          }
        }
      }
    }
  }
  assert.ok(contacts>1000);
  assert.ok(steps>24);
});

test('a catch can go directly into a jumper, pass or crossover without a pose jump', () => {
  for (const delay of [0,.063,.133,.182]) {
    for (const action of [g=>shoot(g,true),g=>pass(g,22),crossover]) {
      const g = createGame('strong',{practice:true});
      pass(g,11);
      for (let i=0;i<150 && g.phase!=='live';i++) step(g);
      step(g,{},delay);
      const caught = animate(rig,g);
      assert.ok(action(g));
      assert.deepEqual(animate(rig,g),caught);
    }
  }
});

test('the rebounder catches with both hands and keeps the ball in front through the pivot', () => {
  for(const time of [.21,.496,.74]) {
    const g=createGame('strong',{practice:true});
    shoot(g,true);
    step(g,{},time);
    shoot(g,false);
    for(let i=0;i<600 && g.phase!=='return';i++) step(g);
    assert.equal(g.phase,'return');
    const p=g.players.find(q=>q.id===g.board.id);
    assert.notEqual(p.id,g.owner);
    for(let i=0;i<30;i++) {
      const at=world(animate(rig,g),p.id);
      const ball=point(g.ball);
      for(const key of ['middle1L','middle1R']) {
        assert.ok(Math.abs(distance(at(key),ball)-.136)<.018);
      }
      const depth=(g.ball.x-p.x)*Math.sin(p.angle)+(g.ball.y-p.y)*Math.cos(p.angle);
      assert.ok(depth>.23);
      step(g);
    }
  }
});

test('the rebounder can pivot through a return without reversing a shoe in one frame', () => {
  const g = createGame('weak',{practice:true});
  pass(g,11);
  step(g,{},.9);
  shoot(g,true);
  step(g,{},.275);
  shoot(g,false);
  let collect = false;
  for(let i=0;i<600 && g.phase!=='live';i++){
    const prev = g.players.map(p=>p.motion);
    step(g,{x:1});
    collect ||= g.phase==='return';
    for (const [j,p] of g.players.entries()) {
      if (p.motion.air || prev[j].air) continue;
      for(const foot of ['left','right']) {
        const shift = p.motion[foot].yaw-prev[j][foot].yaw;
        assert.ok(Math.abs(shift)<.51);
      }
    }
  }
  assert.ok(collect);
  assert.equal(g.phase,'live');
});

test('a receiver can redirect a fresh catch through a crossover in a single frame', () => {
  for (const delay of [0,.025,.056,.091]) {
    const g=createGame('strong',{practice:true});
    pass(g,11);
    for(let i=0;i<180 && g.phase!=='live';i++) step(g);
    assert.ok(crossover(g));
    step(g,{},delay);
    const before = animate(rig,g);
    assert.ok(pass(g,7));
    const after = animate(rig,g);
    const at = world(before,11), next = world(after,11);
    for (const key of ['handL','handR','forearmL','forearmR','head','body']) {
      assert.ok(distance(at(key),next(key))<.001,key+' jumped while redirecting');
    }
  }
});

test('a player receiving a pass from behind can turn into a shot without crossing his feet', () => {
  const g=createGame('strong',{practice:true});
  // Start one player high and the other facing away from the rim for the catch.
  g.players[0].x=0;
  g.players[0].y=-10.4;
  g.players[2].x=.3;
  g.players[2].y=-4;
  assert.ok(pass(g,22));
  for (let i=0;i<200 && g.phase!=='live';i++) step(g);
  assert.equal(g.owner,22);
  step(g,{x:.045,y:1,sprint:true},.09);
  assert.ok(shoot(g,true));
  let last;
  for(let f=0;f<56;f++){
    step(g);
    const p=g.players[2], m=p.motion;
    const at=world(animate(rig,g),22);
    const left=at('shoeL'), right=at('shoeR');
    const across=(right[0]-left[0])*Math.cos(m.heading)-(right[1]-left[1])*Math.sin(m.heading);
    assert.ok(across>.14);
    if(last) assert.ok(distance(last,left)<.16);
    last=left;
  }
});

test('a reversal plants the outside shoe before the hips change direction', () => {
  for (const side of [-1,1]) {
    const g=createGame('strong',{practice:true});
    const p=g.players[0];
    step(g,{x:side},.61);
    const pelvis=()=>world(animate(rig,g),7)('pelvis');
    const before=pelvis();
    const support=side<0 ? 'left' : 'right';
    let anchor,contacts=0,turned=false;
    for (let i=0;i<40;i++) {
      step(g,{x:-side});
      const foot=p.motion[support];
      if (foot.contact && p.motion.loadLeg*side>.58) {
        anchor??=foot;
        assert.equal(foot.x,anchor.x);
        assert.equal(foot.y,anchor.y);
        contacts++;
      }
      if (p.vx*side<=0) {
        assert.ok(contacts>=6 && foot.contact);
        assert.ok(pelvis()[2]<before[2]-.04);
        turned=true;
        break;
      }
    }
    assert.ok(turned);
  }
});

test('a running pull-up plants both feet, releases the guide hand and holds the wrist', () => {
  for (const side of [-1,1]) {
    const g=createGame('strong',{practice:true});
    const p=g.players[0];
    step(g,{x:.92*side,y:.37,sprint:true},.83);
    shoot(g,true);
    let single=false,both=false;
    for(let i=0;i<42 && !p.jump;i++) {
      step(g);
      if (p.jump) break;
      const {left,right}=p.motion;
      if (left.contact!==right.contact) single=true;
      if (single && left.contact && right.contact) both=true;
    }
    assert.ok(single && both && p.jump>0);
    step(g,{},.496-(g.time-g.start));
    shoot(g,false);
    assert.equal(g.timing,'Green');
    const release=world(animate(rig,g),7);
    assert.ok(distance(release('middle1R'),point(g.ball))<.163);
    assert.ok(distance(release('middle1L'),point(g.ball))>.254);
    step(g,{},.238);
    const hold=world(animate(rig,g),7);
    assert.ok(hold('handR')[2]>hold('handL')[2]+.57);
    assert.ok(hold('middle1R')[2]<hold('handR')[2]-.063);
    assert.ok(hold('forearmR')[2]>hold('armR')[2]);
  }
});

test('the finishing knee rises while the opposite foot is still planted', () => {
  for (const left of [false,true]) {
    const g=createGame();
    const p=g.players[0];
    step(g,{y:1},.53);
    if (left) {
      crossover(g);
      step(g,{x:.65,y:1},.6);
    }
    shoot(g,true);
    step(g,{},.08);
    shoot(g,false);
    assert.ok(g.layup);
    step(g,{},g.takeoff.lift-.087);
    const at=world(animate(rig,g),7);
    const finish=left ? 'L' : 'R', plant=left ? 'R' : 'L';
    assert.equal(p.jump,0);
    assert.ok(p.motion[left?'right':'left'].contact);
    assert.ok(!p.motion[left?'left':'right'].contact);
    assert.ok(at('shoe'+finish)[2]>at('shoe'+plant)[2]+.133);
    for (let i=0;i<60 && (!g.flight || g.flight.loading);i++) step(g);
    assert.equal(g.timing,'Layup');
    touches(g,finish);
  }
});

test('on a protected crossover the ball clears the closing guard’s knees and feet', () => {
  const g=createGame('strong',{practice:true}),p=g.players[0];
  const guard=g.players.find(q=>q.id===4);
  step(g,{},54/120);
  step(g,{x:.81,y:.35},56/120);
  assert.ok(crossover(g));
  let tight=0;
  for(let n=0;n<88;n++) {
    step(g,{x:-1,y:.226,sprint:true});
    tight=Math.max(tight,p.tight);
    const at=world(animate(rig,g),guard.id),ball=point(g.ball);
    for(const side of ['L','R']) {
      const knee=at('calf'+side);
      for(const joint of ['thigh','shoe']) {
        const end=at(joint+side);
        const line=end.map((x,i)=>x-knee[i]);
        const dot=line.reduce((sum,x,i)=>sum+x*(ball[i]-knee[i]),0);
        const t=Math.max(0,Math.min(1,dot/distance(knee,end)**2));
        const nearest=knee.map((x,i)=>x+t*line[i]);
        assert.ok(distance(ball,nearest)>.121+(joint==='shoe' ? .075 : .103));
      }
    }
  }
  assert.ok(tight>.5);
  assert.equal(p.hand,-1);
  assert.equal(g.owner,p.id);
  assert.equal(g.phase,'live');
});

test('a held jumper leaves the hand before landing, even at automatic release', () => {
  for (const id of [7,11,22]) {
    const g=createGame('strong',{practice:true});
    if (id!==7) {
      pass(g,id);
      for (let n=0;n<160 && g.phase!=='live';n++) step(g);
      step(g,{},.21);
    }
    const p=g.players.find(q=>q.id===id);
    assert.ok(shoot(g,true));
    step(g,{},.5);
    const top=p.jump;
    touches(g,'R');
    step(g,{},.3);
    assert.equal(g.phase,'shot');
    assert.equal(g.timing,'Late');
    assert.ok(top>p.jump && p.jump>.08);
    assert.ok(!g.flight.loading);
    touches(g,'R');
    step(g,{},.085);
    assert.equal(p.jump,0);
    const tip=world(animate(rig,g),id)('middle1R');
    assert.ok(distance(tip,point(g.ball))>.4);
    step(g,{},3.6);
    assert.deepEqual(g.practice,{shots:1,made:0});
    assert.equal(g.phase,'live');
  }
});

test('three continuous drives clear the defense and finish off the opposite foot', () => {
  const previous=new Map(),finishes=[],guards=new Set();
  let practice;
  for (const {game:g} of finishingTake()) {
    practice??=g.practice;
    assert.equal(g.practice,practice);
    assert.equal(g.clock,null);
    assert.notEqual(g.phase,'over');
    const palette=animate(rig,g), ball=point(g.ball);
    const p=g.players.find(q=>q.id===g.owner);
    for (const q of g.players) {
      const joint=world(palette,q.id);
      for (const side of ['L','R']) {
        const shoe=joint('shoe'+side),key=q.id+side;
        if (previous.has(key)) assert.ok(distance(shoe,previous.get(key))<.178,key+' shoe snapped');
        previous.set(key,shoe);
        if (q.team==='defense' && q.id!==g.board?.id) {
          for (const name of ['middle2','forearm','calf','shoe']) {
            assert.ok(distance(joint(name+side),ball)>.215,q.id+' reached through the ball');
          }
        }
      }
      if (q.action==='contest' && q.progress>.32) {
        if (q.headroom<.1) {
          assert.equal(q.jump,0);
          guards.add('grounded');
        } else if (q.jump>.18) guards.add('jumped');
      }
    }
    if (g.phase!=='shot' || g.flight.loading || g.flight.elapsed!==0) continue;
    assert.equal(p.action,'layup');
    const at=world(palette,p.id);
    const lead=p.finishHand===1 ? 'R' : 'L',other=lead==='R' ? 'L' : 'R';
    const hoop=Math.atan2(-p.x,-1.66-p.y);
    assert.ok(Math.cos(hoop-p.motion.heading)>.82,'facing away from the finish');
    assert.ok(Math.cos(hoop-p.motion.heading-p.motion.glance)>.94,'lost sight of the rim');
    assert.ok(at('calf'+lead)[2]>at('calf'+other)[2]+.3);
    assert.ok(at('hand'+lead)[2]>at('hand'+other)[2]+.66);
    assert.ok(p.jump>.32 && g.ball.z>2.6);
    touches(g,lead);
    finishes.push([p.id,lead]);
  }
  assert.deepEqual(finishes,[[7,'R'],[11,'L'],[22,'R']]);
  assert.equal(guards.size,2);
  assert.deepEqual(practice,{made:3,shots:3});
});

test('the low helper shows both hands and the closeout keeps one high into the shot', () => {
  let vertical=0,closing=0,highest=0,base;
  for (const {game:g} of defenseTake()) {
    const [,,,wynn,bell,vale]=g.players;
    if (wynn.jump>.25 && bell.challenge?.vertical) {
      const at=world(animate(rig,g),bell.id);
      if (Math.min(at('handR')[2],at('handL')[2])>2.05) {
        const feet=[at('shoeL'),at('shoeR')];
        base ??= feet;
        assert.ok(bell.motion.left.contact && bell.motion.right.contact);
        assert.ok(feet.every((shoe,i)=>distance(shoe,base[i])<.003),'sliding during vertical contest');
        vertical++;
      }
    }
    if (vale.defense?.role!=='closeout' || g.owner!==11) continue;
    const at=world(animate(rig,g),vale.id);
    const wrist=at('handL')[2];
    if (g.phase==='live' || g.phase==='gather') {
      assert.ok(wrist>1.9 && wrist>at('handR')[2]+.3);
      closing++;
    }
    if (vale.jump>0) highest=Math.max(highest,wrist);
  }
  assert.ok(vertical>=8 && closing>60 && highest>2.45,JSON.stringify({vertical,closing,highest}));
});

test('the closeout hand comes down over the first stride when either wing drives', () => {
  const recoveries=[];
  let raised,drop;
  for (const {game:g} of finishingTake()) {
    if (g.phase!=='live' || g.owner===7) continue;
    const guard=g.players.find(p=>p.id===(g.owner===11 ? 32 : 15));
    if (guard.defense?.role==='closeout') {
      const side=guard.defense.hand>0 ? 'R' : 'L';
      const wrist=world(animate(rig,g),guard.id)('hand'+side);
      raised={wrist,side};
    } else if (raised) {
      drop={...raised,previous:raised.wrist,steps:0};
      raised=null;
    }
    if (!drop) continue;
    const wrist=world(animate(rig,g),guard.id)('hand'+drop.side);
    assert.ok(distance(drop.previous,wrist)<.102,'wrist snapped down at the end of a closeout');
    drop.previous=wrist;
    if (++drop.steps===18) {
      assert.ok(drop.wrist[2]>1.85 && wrist[2]<drop.wrist[2]-.38);
      recoveries.push(guard.id);
      drop=null;
    }
  }
  assert.deepEqual(recoveries,[32,15]);
});

test('both wing shots frame the closeout from fingertips to shoes and clear the post', () => {
  const views=new Set();
  let defender;
  for (const {game:g,view,mark} of finishingTake()) {
    if (mark) defender=mark==='Switch hands' ? 32 : mark==='Right baseline' ? 15 : null;
    if (!defender) continue;
    views.add(defender);
    const camera=cameraView(view,1.6);
    const at=world(animate(rig,g),defender);
    for (const [x,y,z] of [point(g.ball),at('middle2L'),at('middle2R'),at('shoeL'),at('shoeR')]) {
      const [u,v]=project(camera,{x,y},z,1,1);
      assert.ok(Math.min(u,1-u,v,1-v)>.05,'closeout cropped');
    }
    // The padded support is centred just behind the baseline.
    const [x,y]=view.eye,[dx,dy]=camera.forward;
    const t=Math.max(0,Math.min(view.focus,((.98-y)*dy-x*dx)/(dx*dx+dy*dy)));
    assert.ok(Math.hypot(x+t*dx,y+t*dy-.98)>.5,'closeout hidden by post');
  }
  assert.deepEqual([...views],[32,15]);
});

test('a set pick holds both shoes and folds the arms before opening up for the pass',()=>{
  let feet,stopped=0,turned=false,asked=false,catches=0;
  let previous;
  for (const {game:g} of teamworkTake()) {
    const ellis=g.players[2];
    if (ellis.route?.planted) {
      const at=world(animate(rig,g),22);
      feet ??= [at('shoeL'),at('shoeR')];
      assert.ok(distance(...feet)>.54);
      assert.ok(distance(feet[0],at('shoeL'))<.0005 && distance(feet[1],at('shoeR'))<.0005);
      assert.ok(at('handR')[2]-at('handL')[2]>.14);
      for (const side of ['L','R']) {
        const [x,y]=at('hand'+side);
        assert.ok(Math.hypot(x-ellis.x,y-ellis.y)<.42);
      }
      stopped++;
    }
    if (g.play?.role==='roll' && g.phase==='live') {
      const m=ellis.motion;
      if (m.left.contact && !m.right.contact && m.brace>.3) turned=true;
      if (m.offer>.9) {
        const at=world(animate(rig,g),22);
        if (at('handL')[2]>1.56 && at('handR')[2]<1.4 && m.dive>.9) asked=true;
      }
    }
    if (g.phase==='gather' && previous==='pass') {
      touches(g,'L');
      touches(g,'R');
      catches++;
    }
    previous=g.phase;
  }
  assert.ok(stopped>100 && turned && asked);
  assert.equal(catches,3);
});
