import { canDunk } from './dunk.mjs';
import { createGame, step, shoot, dunk, pass, crossover, canHandle, targets, warmup, incoming, callPlay } from './game.mjs';
import { possession } from './possession.mjs';
import { drawMap } from './map.mjs';
import { createAudio } from './audio.mjs';
import { setupGuide } from './move-guide.mjs';
import { setupFriends } from './room-ui.mjs';
import { inviteFrom } from './room-link.mjs';
import { setupLineup } from './lineup.mjs';
import { initialMode, isLive, route, navigate, readDuel, writeDuel } from './navigation.mjs';
import { games } from './pickup.mjs';
import { defending, setupMatch, matchHud, matchMenu } from './pickup-ui.mjs';
import { practiceRuns, showChart } from './practice.mjs';
import { recordPossession, courtside } from './replay.mjs';
import { setupRoster } from './roster.mjs';
import { follow, cameraView, project } from './camera.mjs';

const byId = id => document.getElementById(id);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const arena = byId('arena');
const menu = byId('game-menu');
const world = byId('game-world');
const shot = byId('shoot');
const shotLabel = shot.querySelector('strong');
const shotHelp = shot.querySelector('small');
const cross = byId('cross');
const handles = byId('handles');
const boxButton = byId('box-out');
const moveKeys = new Map([...handles.children].map(button=>['Key'+button.getAttribute('aria-keyshortcuts'),button.dataset.move]));
const handleNames={legs:'Between the legs',cross:'Crossover',double:'Double cross',hesi:'Hesitation',inout:'In-and-out',snatch:'Snatch-back',wrap:'Behind the back'};

function updateHandles(game,active) {
  const available=active && !defending(game) && !game.match?.free;
  const move=game.cross;
  const current=move ? move.again ? 'double' : move.move : '';
  if (arena.dataset.move!==current) arena.dataset.move=current;
  const queued=move?.next ?? '';
  if (arena.dataset.queued!==queued) arena.dataset.queued=queued;
  if (handles.hidden===available) handles.hidden=!available;
  if (available) {
    const again=move?.move==='cross' && !move.again && !queued;
    const disabled=!canHandle(game,again ? 'double' : 'cross');
    if (cross.disabled!==disabled) cross.disabled=disabled;
    cross.classList.toggle('again',again);
    cross.classList.toggle('queued',queued==='cross');
    if (cross.getAttribute('aria-label')!=='Crossover') cross.setAttribute('aria-label','Crossover');
    const hint=again ? 'Cross back (X)' : 'Crossover (X) · Tap twice for a double';
    if (hint!==cross.title) cross.title=hint;
    showText(cross.querySelector('span'),again ? 'Again' : 'Cross');
    for (const button of handles.children) {
      const kind=button.dataset.move;
      const disabled=!canHandle(game,kind);
      if (button.disabled!==disabled) button.disabled=disabled;
      button.classList.toggle('handling',current===kind);
      button.classList.toggle('queued',queued===kind);
    }
  } else cross.classList.remove('again','queued');
  const loose=game.phase==='shot' && !game.flight.loading && !game.flight.made;
  const p=getPlayer(game,game.match?.human ?? game.owner);
  const showing=(game.match || game.practice) && loose && game.flight.elapsed-game.flight.duration<=.53;
  const box=showing ? p.seal>.25 ? 'sealed' : p.boxing ? 'boxing' : 'open' : '';
  if (arena.dataset.box!==box) {
    arena.dataset.box=box;
    boxButton.hidden=!showing;
    showText(boxButton.querySelector('strong'),box==='sealed' ? 'Sealed' : 'Box out');
    showText(boxButton.querySelector('small'),box==='sealed' ? 'Release' : 'Hold');
  }
}

const calls = byId('team-calls');
const dunkStart = byId('quick-dunks');
const lineup = byId('dunk-lineup');
const windmill = byId('windmill');
const tomahawk = byId('tomahawk');
const screenCall = byId('screen');
const cutCall = byId('cut');
const stick = byId('stick');
const dishes = [...arena.querySelectorAll('.dish')];
const clockLine = arena.querySelector('.clock-line');
const meter = byId('charge');
let meterSide=1;
const zone = meter.querySelector('.green-zone');
const marker = meter.querySelector('i');
const timing = byId('timing');
const score = arena.querySelector('.game-score');
const guide = byId('game-guide');
const { score: startScore, clock: duration } = possession('strong');
const getPlayer = (g, id=g.owner) => g.players.find(p => p.id === id);
const clockText = seconds => (Math.ceil(seconds*10)/10).toFixed(1);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const audio = createAudio();
const showText = (node,value) => {
  if (node.textContent!==value) node.textContent=value;
};

function updateCalls(game,active) {
  const play=game.play;
  const pick=play?.role==='approach' || play?.role==='screen';
  const role=play?.set ? 'screen' : play?.role==='screen' ? 'approach' : play?.role ?? '';
  const teammate=String(play?.id ?? '');
  if (arena.dataset.play!==role) arena.dataset.play=role;
  if (arena.dataset.mate!==teammate) arena.dataset.mate=teammate;
  const finish=canDunk(game);
  calls.hidden=!active || !game.practice && !finish;
  if (calls.hidden) return;
  if (calls.classList.contains('dunks')!==finish) {
    calls.classList.toggle('dunks',finish);
    calls.setAttribute('aria-label',finish ? 'Choose a dunk' : 'Call a teammate');
    screenCall.hidden=cutCall.hidden=finish;
    windmill.hidden=tomahawk.hidden=!finish;
  }
  if (finish) return;
  const label=play ? 'Clear' : 'Screen';
  const cut=pick ? play.set ? 'Roll' : 'Slip' : 'Cut';
  screenCall.disabled=!play && game.range<3.9;
  cutCall.disabled=play ? !pick : game.range<2.86;
  if (screenCall.getAttribute('aria-pressed')!==String(!!play)) {
    screenCall.setAttribute('aria-pressed',String(!!play));
    screenCall.title=play ? 'Clear the play (Z)' : 'Call a screen (Z)';
  }
  showText(screenCall.lastElementChild,label);
  if (cutCall.lastElementChild.textContent!==cut) {
    showText(cutCall.lastElementChild,cut);
    cutCall.title=(pick ? play.set ? 'Roll to the rim' : 'Slip the screen' : 'Call a cut')+' (B)';
  }
  cutCall.classList.toggle('call-ready',pick);
}

const tags={approach:'Pick',screen:'Set',roll:'Roll',slip:'Slip',pop:'Pop',
  give:'Go',dive:'Cut',backdoor:'Cut'};

// Prefer a label above the teammate. If that would cover the handler,
// the hoop or another control, try the nearest free edge of each box.
function labelSpace(x,y,w,top,bottom,avoid) {
  const left=clamp(x,53,w-53), high=clamp(y-21,top,bottom);
  const xs=[left],ys=[high];
  for (const [cx,cy,dx,dy] of avoid) {
    // A defender or a teammate can be outside the camera frustum.
    // Only try edges that leave room for the entire pass target.
    if (cx-dx>=53 && cx-dx<=w-53) xs.push(cx-dx);
    if (cx+dx>=53 && cx+dx<=w-53) xs.push(cx+dx);
    if (cy-dy>=top && cy-dy<=bottom) ys.push(cy-dy);
    if (cy+dy>=top && cy+dy<=bottom) ys.push(cy+dy);
  }
  let best=Infinity,spot;
  for (const u of xs) for (const v of ys) {
    let cost=(u-left)**2+(v-high)**2+(v>high ? 438 : 0);
    // An arrow for an off-camera teammate should stay on that edge.
    if ((x<22 || x>w-22) && u!==left) cost+=1e5;
    if (cost>=best) continue;
    for (const [cx,cy,dx,dy,penalty] of avoid) {
      if (Math.abs(cx-u)<dx-.01 && Math.abs(cy-v)<dy-.01) cost+=penalty ?? 1e6;
    }
    if (!cost) return [u,v];
    if (cost<best) { best=cost; spot=[u,v]; }
  }
  return spot;
}

function updateHud(game, locate, w, h, ready, guard) {
  const p = getPlayer(game);
  const active = game.phase === 'live' && !game.cross?.after;
  const gathering = (game.phase === 'gather' || game.cross?.after?.type==='shot') && !game.dunk && !defending(game);
  const finish=game.dunk ?? '';
  if (arena.dataset.dunk!==finish) arena.dataset.dunk=finish;
  const hand=p.hand>0 ? 'right' : 'left';
  if (arena.dataset.owner!==String(game.owner)) arena.dataset.owner=game.owner;
  if (arena.dataset.phase!==game.phase) arena.dataset.phase=game.phase;
  if (arena.dataset.hand!==hand) arena.dataset.hand=hand;
  updateCalls(game,active);
  updateHandles(game,active);
  if (game.match) {
    matchHud(game,ready,guard);
  } else if (game.practice) {
    const {made,shots} = game.practice;
    const counter=byId('made');
    const tally=made+' / '+shots;
    if (counter.textContent!==tally) {
      byId('run-score').toggleAttribute('data-long',shots>=100);
      counter.textContent=tally;
      byId('run-score').setAttribute('aria-label','View shot chart, '+made+' makes in '+shots+' shots');
    }
  } else {
    showText(byId('seconds'),clockText(game.clock));
    showText(byId('home'),String(startScore[0]+game.points));
    showText(byId('away'),String(startScore[1]));
    clockLine.style.transform = 'scaleX('+game.clock/duration+')';
    score.classList.toggle('urgent',game.clock<2);
  }
  const close=active || game.cross?.after?.type==='shot' && game.meter<.32 ? game.range<=1.65 : gathering && game.atRim && game.meter<.32;
  if (!game.match) {
    cross.hidden = !active;
    shot.classList.toggle('winding',gathering || !!game.shootOnCatch);
    shot.hidden = !active && !gathering && !incoming(game);
    showText(shotLabel,close ? 'Layup' : 'Shoot');
    const release=close && gathering && !game.released && game.practice;
    showText(shotHelp,release ? 'Release' : close ? 'Tap' : 'Hold');
    guide.hidden = !active || (game.practice && !ready);
  }
  byId('pass-options').hidden = !active || !!game.match;
  if (active && !game.match) {
    const surname = p.name.split(' ').at(-1);
    if (!guide.hidden) showText(byId('tip'),ready ? (game.finisher ? 'Choose a player and dunk' : game.practice ? 'No clock · Move to start' : 'Move to start') :
      '#'+p.id+' '+surname+'  ·  '+(game.cross ? handleNames[arena.dataset.move] : game.range<=1.65 ? 'Tap for a layup' :
       game.coverage>.65 ? 'Tight defense' : game.coverage>.28 ? 'Contested' : 'Open'));
    const [px,py] = locate(p,1.97);
    const [,feet] = locate(p,0);
    const [rx,ry] = locate({x:0,y:-1.66},3.1);
    const safeTop = h<=500 ? 82 : 90;
    const safeBottom = w<=560 && h>500 ? h*.70-29 : Math.max(136,h-145);
    const avoid = [
      [px, (py+feet)/2, clamp(.28*(feet-py),28,98)+44, Math.abs(feet-py)/2+29],
      [rx, ry, w<=560 ? 56 : 71, 48],
    ];
    if (ready) {
      // The shortcuts move into the top bar on landscape phones. Leave
      // room for the entire row, including alternate labels after a switch.
      for (const box of [byId('ready-tools'), guide]) {
        const {left,top,width,height} = box.getBoundingClientRect();
        if (width) avoid.push([left+width/2,top+height/2,width/2+49,height/2+24,1e8]);
      }
    }
    // Reserve the entire thumb area even when a dunk or a call appears
    // mid-stride. A teammate's label must not steal a touch from a move.
    const short=h<=500;
    const touch=w<=940 || short;
    avoid.push([w,h,touch ? 276 : 301,short ? 224 : 278,1e8]);
    if (game.practice) {
      // Keep tags above the head, including defenders passing behind
      // the cutter. Offscreen players still get their edge buttons.
      for (const q of game.players) {
        if (q===p) continue;
        const [cx,cy]=locate(q,1.82+q.jump);
        if (cx< -20 || cx>w+20 || cy<0 || cy>h) continue;
        const [,floor]=locate(q,0);
        const size=clamp(.127*Math.abs(floor-cy),9,38);
        avoid.push([cx,cy-5,42+size,26+size,q.team==='offense' ? 6e4 : 7e3]);
      }
      const [x,y]=locate(game.ball,game.ball.z);
      avoid.push([x,y,68,42,1e5]);
    }
    // Place the called player first. Preserve the left/right keys
    // and button identities even when a cutter switches sides.
    const options=targets(game);
    const order=game.play?.id===options[1] ? [1,0] : [0,1];
    for (const i of order) {
      const id=options[i];
      const mate = getPlayer(game,id);
      const button = dishes[i];
      const name = mate.name.split(' ').at(-1);
      const [x,y] = locate(mate,2.13);
      const label=game.play?.id===id ? mate.route?.role==='seal' ? 'Seal' : tags[arena.dataset.play] : null;
      if (label && label!==button.dataset.call) button.dataset.call=label;
      if (!label && button.dataset.call) delete button.dataset.call;
      button.classList.toggle('available',!!game.practice && !label && mate.motion.offer>.54 &&
        game.players.every(q=>q.team!=='defense' || Math.hypot(mate.x-q.x,mate.y-q.y)>2.58));
      const [left,top]=labelSpace(x,y,w,safeTop+(label ? 16 : 0),safeBottom,avoid);
      avoid.push([left,top,102,game.play ? 61 : 46,1e8]);
      button.style.transform = 'translate(-50%, -50%) translate('+left+'px,'+top+'px)';
      showText(button.lastElementChild,(x<22 ? '‹ ' : '')+name+(x>w-22 ? ' ›' : ''));
      if (button.dataset.target!==String(id)) {
        button.dataset.target=id;
        button.setAttribute('aria-label','Pass to '+name);
      }
    }
  }
  // A tap at the rim is a finish. Holding through the tap window turns
  // the attempt into a timed jumper and brings the meter into view.
  const startingMeter=meter.hidden;
  meter.hidden = !gathering || game.released || close;
  if (!meter.hidden) {
    const [x,y] = locate(p,1.44);
    const gap=Math.min(96,w*.18);
    // Keep the meter on the same side for the whole shot, even if a
    // defender crosses the shooter's line during the gather.
    if (startingMeter) {
      meterSide=1;
      if (game.match) {
        const guards=game.players.filter(q=>q!==p).map(q=>locate(q,1.44));
        const space=u=>Math.min(u-28,w-u-28,...guards.map(([a,b])=>Math.hypot(u-a,y-b)));
        if (space(x-gap)>space(x+gap)) meterSide=-1;
      }
    }
    meter.style.left = clamp(x+meterSide*gap,28,w-28)+'px';
    meter.style.top = clamp(y,h*.31,h*.68)+'px';
    zone.style.bottom = game.sweet[0]*100+'%';
    zone.style.height = (game.sweet[1]-game.sweet[0])*100+'%';
    marker.style.bottom = 'calc('+game.meter*100+'% - 2px)';
  }
  if (game.match) return;
  timing.hidden = !game.timing || !!game.practice;
  if (game.timing && !game.practice) {
    showText(timing,game.timing === 'Green' ? 'Perfect release' : game.timing);
    timing.classList.toggle('on-time',!!game.dunk || ['Green','Layup'].includes(game.timing));
  }
}

export function setupPlay(viewer) {
  const boardTitle = 'Next Read · Read board';
  const sessions = practiceRuns();
  const matches = new Map();
  const gameLinks = document.querySelectorAll('[data-game]');
  function updateLinks(mode) {
    for (const button of gameLinks) {
      const key=button.dataset.game;
      const onBoard=!arena.contains(button);
      button.hidden=!onBoard && key===mode;
      const resume=matches.has(key);
      const quick=button.parentElement.id==='ready-tools';
      const text=(resume && !quick ? 'Resume ' : onBoard ? 'Play ' : '')+games[key];
      showText(button.querySelector('span') ?? button,text);
      if (quick) button.setAttribute('aria-label',(resume ? 'Resume ' : 'Play ')+
        (key==='21' ? 'Game of 21 with three players' : 'one-on-one'));
      button.toggleAttribute('data-resume',resume);
    }
  }
  const matchup = () => document.querySelector('input[name=trait]:checked').value;
  const panel = byId('run-panel');
  const playerButton = byId('open-roster');
  const updateBoardButton = () => {
    const resume = sessions.has(matchup());
    byId('open-run').querySelector('span').textContent = resume ? 'Resume 3×3' : '3×3 practice';
    byId('open-run').title = resume ? 'Continue your last run with this matchup' : 'Play without a shot clock';
  };
  document.querySelectorAll('input[name=trait]').forEach(input => input.addEventListener('change',updateBoardButton));
  byId('reset').addEventListener('click',updateBoardButton);

  function details(stats) {
    byId('stats-tab').setAttribute('aria-pressed',String(stats));
    byId('controls-tab').setAttribute('aria-pressed',String(!stats));
    byId('run-stats').hidden = !stats;
    byId('run-controls').hidden = stats;
  }
  byId('stats-tab').onclick = () => details(true);
  byId('controls-tab').onclick = () => details(false);

  let game, pivot, beforePause, frame, last, lastPaint, fallback, returnUrl;
  let tape, progress, running;
  let practice = false, opener, currentMode, guardPointer=null, boxPointer=null;
  let duel=readDuel(route());
  const cleanButton = byId('court-only');
  function courtOnly(on) {
    arena.classList.toggle('clean',on);
    cleanButton.setAttribute('aria-pressed',String(on));
    cleanButton.firstChild.textContent = on ? 'Show HUD ' : 'Hide HUD ';
    if (active()) arena.focus({preventScroll:true});
  }
  const playback = byId('playback'), scrub = byId('scrub'), freeze = byId('freeze');
  let high = reducedMotion.matches, held = null, joystick = null;
  let moveX = 0, moveY = 0;
  const keys = new Set();
  const active = () => arena.open && !byId('friends').open && menu.hidden && playback.hidden && byId('roster').hidden && byId('move-guide').hidden;
  const state = () => arena.dataset.state;
  const setState = s => {
    arena.dataset.state = s;
    playback.hidden = s!=='replay';
    if (s==='paused') byId('view-buttons').prepend(playerButton);
    else if (s==='ready' || s==='over') byId('ready-tools').prepend(playerButton);
    for (const el of [byId('run-score'), byId('match-score'), byId('pass-options'), arena.querySelector('.game-tools'), shot, cross, stick, calls, lineup, handles, boxButton]) {
      el.inert = s==='over' || s==='paused';
    }
  };

  function render(dt) {
    const w=world.clientWidth, h=world.clientHeight;
    if (!w || !h) return;
    const lens = follow(game,pivot,dt,w/h,high);
    lens.clean = arena.classList.contains('clean');
    const locate=drawCourt(game,lens,w,h);
    updateHud(game,locate,w,h,state()==='ready',guardPointer!==null || keys.has('KeyX'));
  }

  function drawCourt(game,lens,w,h) {
    const budget=state()==='moves' ? 2073600 : 1760000;
    const ratio = Math.min(2,Math.sqrt(budget/(w*h)));
    const live3D = viewer.render(lens,game,Math.round(w*ratio),Math.round(h*ratio));
    let locate;
    if (live3D) {
      if (fallback) fallback.hidden = true;
      locate = (p,z) => project(lens,p,z,w,h);
      if (!lens.clean && w>940) drawMap(byId('radar'),game);
    } else {
      if (!fallback) {
        fallback = document.createElement('canvas');
        fallback.style.background = '#0c2036';
        fallback.setAttribute('aria-label','Overhead court');
        world.append(fallback);
      }
      fallback.hidden = false;
      const width=Math.round(w*ratio),height=Math.round(h*ratio);
      if (fallback.width!==width) fallback.width=width;
      if (fallback.height!==height) fallback.height=height;
      locate = drawMap(fallback,game,{width:w,height:h});
    }
    const surface = live3D ? '3d' : 'map';
    if (arena.dataset.court!==surface) arena.dataset.court = surface;
    byId('radar').hidden = !live3D;
    byId('game-camera').hidden = !live3D;
    byId('open-roster').hidden = !live3D;
    return locate;
  }

  function review(now) {
    if (!arena.open || state()!=='replay') return;
    const w=world.clientWidth, h=world.clientHeight;
    if (running) progress = Math.min(1,progress+Math.max(0,now-last)/2000/tape.duration);
    last = Math.max(last,now);
    scrub.value = progress;
    const pose = tape.at(progress);
    const ratio = Math.min(2,Math.sqrt(1760000/(w*h)));
    const lens = cameraView(courtside(pose,progress,w/h),w/h);
    if (!viewer.render(lens,pose,Math.round(w*ratio),Math.round(h*ratio))) return finishReview();
    if (progress>=1) running = false;
    freeze.textContent = running ? 'Pause' : progress===1 ? 'Again' : 'Play';
    if (running) frame = requestAnimationFrame(review);
  }
  function finishReview() {
    cancelAnimationFrame(frame);
    setState('over');
    render(0);
    showMenu(true);
  }
  byId('watch').onclick = () => {
    setState('replay');
    menu.hidden = true;
    progress = 0;
    running = true;
    freeze.focus({preventScroll:true});
    last = performance.now();
    review(last);
  };
  freeze.onclick = () => {
    cancelAnimationFrame(frame);
    if (progress===1) progress = 0;
    running = !running;
    last = performance.now();
    review(last);
  };
  scrub.oninput = () => {
    cancelAnimationFrame(frame);
    running = false;
    progress = Number(scrub.value);
    review(performance.now());
  };
  byId('end-watch').onclick = finishReview;

  function clearInput() {
    if (!friends.active && (game?.shootOnCatch || game?.cross?.after?.type==='shot' || defending(game))) shoot(game,false);
    heldDefense=false;
    keys.clear();
    moveX = moveY = 0;
    joystick = held = guardPointer = boxPointer = null;
    stick.firstElementChild.style.transform = '';
  }
  function showMenu(done) {
    beforePause = state();
    setState(done ? 'over' : 'paused');
    clearInput();
    audio.stop();
    cancelAnimationFrame(frame);
    menu.hidden = false;
    menu.scrollTop = 0;
    panel.hidden = !practice;
    if (practice) {
      showChart(panel,game);
      details(game.practice.shots>0);
    }
    byId('resume').hidden = done;
    byId('next-duel').hidden = !done || currentMode!=='1x1';
    byId('open-moves').hidden = done;
    byId('photo-mode').hidden = (!practice && !game.match) || done || !viewer.available();
    byId('watch').hidden = !done || byId('game-camera').hidden || !tape?.duration;
    cleanButton.hidden = done || currentMode==='play';
    if (game.match) matchMenu(game,done);
    else {
      byId('replay').textContent = done ? 'Play again' : 'Restart';
      byId('play-summary').textContent = practice ? 'Sunset Park · 3×3 practice' : done ?
        (startScore[0]+game.points)+' – '+startScore[1]+'  ·  '+game.passes+' '+(game.passes===1?'pass':'passes') :
        'Sunset Park · '+clockText(game.clock)+'s left';
      byId('play-result').textContent = done ? game.result : 'Paused';
      byId('play-detail').textContent = practice ?
        (arena.classList.contains('clean') ? 'The shot meter stays on. Press H or tap the court to restore the controls.' :
          'Play as long as you like. Visit the read board or try the challenge and come back to this run.') :
        done ? game.detail : 'Hold Shoot and release in the green zone. Tap near the rim for a layup.';
    }
    byId(done ? 'replay' : 'resume').focus({preventScroll:true});
  }
  const down = (a,b) => Number(keys.has(a) || keys.has(b));
  function input() {
    return {
      x:moveX+down('KeyD','ArrowRight')-down('KeyA','ArrowLeft'),
      y:moveY+down('KeyW','ArrowUp')-down('KeyS','ArrowDown'),
      sprint:keys.has('ShiftLeft') || keys.has('ShiftRight') || Math.hypot(moveX,moveY)>.93,
      guard:guardPointer!==null || keys.has('KeyX'),
      box:boxPointer!==null || keys.has('KeyB'),
    };
  }
  function advance(now) {
    const elapsed = Math.max(0,(now-last)/1000);
    // On waking from device sleep skip the inactive wall time. A practice
    // player should never have to wait for minutes of missed steps.
    const dt = practice || game.match ? Math.min(elapsed,.25) : elapsed;
    last = Math.max(last,now);
    if (state()==='ready') {
      if (!reducedMotion.matches) warmup(game,dt);
      return;
    }
    if (state()!=='playing') return;
    if (friends.active) {
      const axes=input();
      friends.link.input(axes,'',now,held!==null && heldDefense);
      game=friends.link.sample(now);
    } else step(game,input(),dt,tape?.record);
    audio.update(game);
  }
  function loop(now) {
    if (!active()) return;
    // The lineup covers the court. Hold the bounce and skip the expensive
    // scene render while the player studies the two rosters.
    if (picker.open) {
      last=lastPaint=now;
      frame=requestAnimationFrame(loop);
      return;
    }
    advance(now);
    if (now-lastPaint>=(state()==='ready'?31:12) || game.phase==='over') {
      render(Math.max(0,(now-lastPaint)/1000));
      lastPaint = now;
    }
    if (game.phase==='over' && !friends.active) showMenu(true);
    else frame = requestAnimationFrame(loop);
  }
  function run(s) {
    cancelAnimationFrame(frame);
    setState(s);
    menu.hidden = true;
    last = lastPaint = performance.now();
    arena.focus({preventScroll:true});
    render(0);
    frame = requestAnimationFrame(loop);
  }
  function configureRun() {
    const one=currentMode==='1x1';
    byId('choose-duel').hidden=!one || friends.active;
    byId('next-duel').hidden=true;
    const close=game.finisher!=null;
    dunkStart.hidden=!practice;
    showText(dunkStart.querySelector('span'),close ? 'Arc' : 'Dunks');
    dunkStart.title=close ? 'Start at the three-point line' : 'Choose a finisher and start at the rim';
    lineup.hidden=!close;
    for (const button of lineup.children) {
      button.setAttribute('aria-pressed',String(Number(button.dataset.player)===game.finisher));
    }
    arena.dataset.mode = currentMode;
    arena.setAttribute('aria-label',games[currentMode] ?? (practice ? '3×3 practice' : 'Play possession'));
    setupMatch(game);
    updateLinks(currentMode);
    score.hidden = practice || !!game.match;
    byId('run-score').hidden = !practice;
    const label = practice ? '6.4s challenge' : sessions.has(matchup()) ? 'Resume 3×3' : '3×3 practice';
    byId('quick-run').querySelector('span').textContent = label;
    byId('change-run').textContent = label;
  }

  // A solo run stays in this tab while an invitation is open. It is
  // never stepped, sent to a room, or overwritten by the online score.
  let savedRun,heldDefense=false;
  function holdRoom() {
    cancelAnimationFrame(frame);
    audio.stop();
    clearInput();
    setState('friends');
    menu.hidden=true;
    byId('room-live').hidden=true;
  }
  const friends=setupFriends(viewer,{
    sound:()=>audio.unlock(),
    hold:holdRoom,
    court(next,live) {
      holdRoom();
      game=next;
      practice=false;
      tape=null;
      currentMode=game.match.mode;
      document.title='Next Read · Online '+games[currentMode];
      arena.dataset.online=game.match.human;
      const {x,y}=getPlayer(game);
      pivot={x,y,shot:0};
      configureRun();
      byId('leave-game').ariaLabel=byId('leave-game').title='Pause or leave game';
      if (live) {
        byId('room-live').hidden=false;
        run('playing');
      } else render(0);
    },
    restore() {
      holdRoom();
      const saved=savedRun;
      savedRun=null;
      delete arena.dataset.online;
      byId('leave-game').ariaLabel='Exit to the read board';
      byId('leave-game').title='Return to the read board';
      ({game,practice,currentMode,pivot,high,tape}=saved);
      document.title=saved.title;
      cameraLabel();
      configureRun();
      courtOnly(saved.clean);
      if (saved.state==='ready') run('ready');
      else {
        setState(saved.beforePause);
        render(0);
        showMenu(saved.state==='over');
      }
    },
  });
  function invite(request) {
    if (friends.active || !['ready','paused','over'].includes(state()) || location.protocol==='file:') return;
    savedRun={game,practice,currentMode,pivot,high,tape,beforePause,state:state(),
      clean:arena.classList.contains('clean'),title:document.title};
    holdRoom();
    courtOnly(false);
    friends.open(request,savedRun.state==='paused');
    // Portrait rendering borrows the court canvas. Put the solo view back.
    render(0);
  }
  byId('quick-friends').onclick=byId('invite-friend').onclick=()=>invite();

  function reset(inspect = false, saved = null, finisher = game?.finisher ?? null) {
    clearInput();
    audio.stop();
    // Unlimited sessions never retain a growing replay history.
    tape = currentMode==='play' ? recordPossession() : null;
    const one=currentMode==='1x1';
    game = saved?.game ?? createGame(matchup(),{mode:currentMode,finisher,duel:one ? duel : undefined});
    const url=route();
    const before=url.href;
    writeDuel(url,one ? game.match.ids : null);
    if (game.finisher!==null) url.searchParams.set('finisher',game.finisher);
    else url.searchParams.delete('finisher');
    if (url.href!==before) navigate(url);
    configureRun();
    const {x,y} = getPlayer(game);
    pivot = saved?.pivot ?? {x,y,shot:0};
    if (saved) {
      high = saved.high;
      cameraLabel();
      courtOnly(saved.clean);
      if (game.phase==='gather' && !game.dunk && !defending(game)) shoot(game,false);
      audio.unlock();
      return run('playing');
    }
    if (inspect && viewer.available()) {
      setState('ready');
      menu.hidden=true;
      byId('open-roster').hidden=false;
      showRoster();
    } else run('ready');
  }
  function begin() {
    audio.unlock();
    advance(performance.now());
    if (state()==='ready') {
      tape?.record(game);
      setState('playing');
      audio.update(game);
    }
  }
  function pause() {
    if (friends.active) {
      if (friends.link?.live) friends.link.action('pause');
      return;
    }
    if (state()==='paused') {
      audio.unlock();
      if (game.phase==='gather' && !game.dunk && !defending(game)) shoot(game,false);
      run(beforePause);
    } else if (active()) {
      // A pause can arrive between two paints. Freeze the court and HUD
      // at the same instant, including a catch or a score on this step.
      const now=performance.now();
      advance(now);
      render(Math.max(0,(now-lastPaint)/1000));
      showMenu(game.phase==='over');
    }
  }
  // Watching from Pause or a direct link never steps the live game.
  const lesson=setupGuide(drawCourt,audio,leaveGuide,chapter=>{
    // Keep an explicit chapter selection bookmarkable. Normal playback
    // and scrubbing should not keep changing the browser address.
    const url=route();
    url.searchParams.set('view','moves');
    if (chapter) url.searchParams.set('chapter',chapter);
    else url.searchParams.delete('chapter');
    navigate(url);
  });
  function openGuide(chapter) {
    if (!['ready','paused'].includes(state())) return;
    if (state()==='ready') beforePause='ready';
    cancelAnimationFrame(frame);
    audio.stop();
    setState('moves');
    byId('game-overlay').hidden=true;
    lesson.open(practice,!reducedMotion.matches,chapter);
  }
  function leaveGuide() {
    lesson.close();
    byId('game-overlay').hidden=false;
    const url=route();
    url.searchParams.delete('view');
    url.searchParams.delete('chapter');
    navigate(url);
    setState('paused');
    pause();
  }
  byId('open-moves').onclick=()=>openGuide();

  let rosterReturn;
  function rosterUrl(visible) {
    const url=route();
    if (visible) url.searchParams.set('view','players');
    else url.searchParams.delete('view');
    navigate(url);
  }
  function choosePlayer(id) {
    if (!practice || !active() || state()!=='ready') return;
    reset(false,null,id);
  }
  const picker=setupLineup(viewer,ids=>{
    duel=ids;
    courtOnly(false);
    reset();
  });
  function chooseDuel() {
    // Only at the check or final score. A player change always starts a
    // fresh match and cannot discard a live score from Pause.
    if (currentMode!=='1x1' || !['ready','over'].includes(state()) || picker.open) return;
    clearInput();
    picker.show(game.match.ids);
    render(0);
  }
  byId('choose-duel').onclick=byId('next-duel').onclick=chooseDuel;
  dunkStart.onclick=()=>choosePlayer(game.finisher ? null : game.owner);
  for (const button of lineup.children) button.onclick=()=>choosePlayer(Number(button.dataset.player));
  const roster = setupRoster({viewer,choosePlayer,onExit() {
    if (!arena.open) return;
    if (state()==='roster') rosterUrl(false);
    if (rosterReturn==='ready') return run('ready');
    setState('paused');
    if (rosterReturn==='playing') pause();
    else {
      render(0);
      menu.hidden=false;
      byId('resume').focus({preventScroll:true});
    }
  }});
  function showRoster(photo=false) {
    if ((photo && !practice && !game.match) || byId('open-roster').hidden || !viewer.available()) return;
    const livePhoto=photo && state()==='playing';
    if (state()==='playing') pause();
    if (!['ready','paused'].includes(state())) return;
    rosterReturn=livePhoto ? 'playing' : state();
    cancelAnimationFrame(frame);
    setState(photo ? 'photo' : 'roster');
    menu.hidden=true;
    if (!photo) rosterUrl(true);
    roster.open(game,photo,practice && rosterReturn==='ready');
  }
  byId('open-roster').onclick=()=>showRoster();
  byId('photo-mode').onclick=()=>showRoster(true);
  function dish(index) {
    if (!active() || game.match || game.phase!=='live') return;
    const target = Number(dishes[index].dataset.target);
    begin();
    pass(game,target);
  }
  function call(kind) {
    if (!active() || !practice || game.phase!=='live') return;
    begin();
    callPlay(game,kind);
  }
  function crossOver(move='cross') {
    if (!active() || defending(game) || game.phase!=='live' || game.match?.free) return;
    begin();
    const again=move==='cross' && game.cross?.move==='cross';
    if (friends.active) friends.link.input(input(),again ? 'double' : move);
    else crossover(game,again ? 'double' : move);
  }
  function finish(style) {
    if (!active() || !canDunk(game)) return;
    begin();
    if (friends.active) friends.link.input(input(),style);
    else dunk(game,style);
  }
  function wind(source) {
    if (!active() || held!==null) return;
    begin();
    if (friends.active) {
      if (!defending(game) && game.match.clear) return;
      held=source;
      heldDefense=defending(game);
      friends.link.input(input(),heldDefense?'contest':'shoot');
    } else if (shoot(game,true) || game.phase==='gather' && !game.dunk) held = source;
  }
  function release(source) {
    if (!active() || held!==source) return;
    advance(performance.now());
    if (friends.active) friends.link.input(input(),heldDefense?'lower':'release');
    else shoot(game,false);
    held = null;
  }

  function keepRun() {
    if (!game || (!practice && !game.match)) return;
    if (state()==='playing' || (state()==='paused' && beforePause==='playing')) {
      clearInput();
      const clean=arena.classList.contains('clean');
      if (game.match) matches.set(currentMode,{game,pivot,high,clean});
      else sessions.keep(game,pivot,high,clean);
    }
  }

  function startRun(mode, inspect = false, finisher = null) {
    keepRun();
    currentMode=mode;
    practice = mode==='3x3';
    document.title = 'Next Read · '+(games[mode] ?? (practice ? '3×3 practice' : '6.4s challenge'));
    courtOnly(false);
    const url = new URL(returnUrl);
    url.searchParams.set('mode',mode);
    navigate(url);
    const saved=practice ? sessions.take(matchup()) : matches.get(mode);
    matches.delete(mode);
    reset(inspect,saved,finisher);
  }
  async function enter(mode) {
    if (arena.open) return;
    // The native close event is queued. A fast return can arrive first.
    if (game) restoreBoard();
    // A board link can launch play before the background download has
    // finished. Offer the same path to the overhead court on a slow link.
    byId('opening').hidden = false;
    await viewer.initialized;
    if (arena.open) return;
    returnUrl = route();
    writeDuel(returnUrl,null);
    const request=inviteFrom(returnUrl);
    const view=returnUrl.searchParams.get('view');
    if (view==='friends') {
      returnUrl.searchParams.delete('view');
      returnUrl.searchParams.delete('bots');
      returnUrl.hash='';
    }
    const chapter=returnUrl.searchParams.get('chapter');
    returnUrl.searchParams.delete('chapter');
    const inspect=view==='players';
    const id=Number(returnUrl.searchParams.get('finisher'));
    returnUrl.searchParams.delete('finisher');
    if (inspect || view==='matchup' || view==='moves') returnUrl.searchParams.delete('view');
    if (initialMode(returnUrl)!=='practice') returnUrl.searchParams.set('mode','compare');
    opener = document.querySelector('main [data-game="'+mode+'"]') ?? byId(mode==='3x3' ? 'open-run' : 'launch');
    arena.showModal();
    viewer.enter();
    startRun(mode,inspect,mode==='3x3' && [7,11,22].includes(id) ? id : null);
    if (view==='matchup' && mode==='1x1') chooseDuel();
    if (view==='moves') openGuide(chapter);
    if (request) invite(request);
    byId('opening').hidden = true;
  }
  function restoreBoard() {
    if (!game || arena.open) return;
    cancelAnimationFrame(frame);
    roster.exit();
    if (state()==='moves') {
      lesson.close();
      byId('game-overlay').hidden=false;
      setState('paused');
    }
    keepRun();
    clearInput();
    game = null;
    updateBoardButton();
    updateLinks();
    audio.stop();
    viewer.leave();
    document.title=boardTitle;
    navigate(returnUrl);
    opener.focus({preventScroll:true});
  }
  arena.addEventListener('close',restoreBoard);
  function cancelView(e) {
    if (state()==='moves') { e.preventDefault(); leaveGuide(); }
    else if (active()) { e.preventDefault(); pause(); }
    else if (state()==='replay') { e.preventDefault(); finishReview(); }
    else if (state()==='roster' || state()==='photo') { e.preventDefault(); roster.exit(); }
  }
  arena.addEventListener('cancel',cancelView);
  byId('launch').onclick = () => enter('play');
  byId('open-run').onclick = () => enter('3x3');
  for (const button of gameLinks) {
    button.onclick=()=>arena.open ? startRun(button.dataset.game) : enter(button.dataset.game);
  }
  byId('quick-run').onclick = byId('change-run').onclick = () => startRun(practice ? 'play' : '3x3');
  for (const id of ['leave-game','back-to-board','quick-board']) byId(id).onclick = () => friends.active ? pause() : arena.close();
  byId('match-score').onclick = byId('pause-game').onclick = byId('resume').onclick = pause;
  byId('run-score').onclick = () => {
    if (!active() || !practice) return;
    pause();
    details(true);
  };
  cleanButton.onclick = () => {
    courtOnly(!arena.classList.contains('clean'));
    pause();
  };
  arena.addEventListener('pointerdown',() => {
    if (active() && arena.classList.contains('clean')) courtOnly(false);
  });
  byId('replay').onclick = () => reset();
  const camera = byId('game-camera');
  function cameraLabel() {
    camera.ariaLabel = high ? 'Follow camera' : 'High camera';
    camera.title = camera.ariaLabel+' (C)';
  }
  cameraLabel();
  camera.onclick = () => {
    high = !high;
    cameraLabel();
    render(0);
  };
  byId('sound').onclick = () => {
    const muted = byId('sound').classList.toggle('muted');
    byId('sound').ariaLabel = byId('sound').title = muted ? 'Enable sound' : 'Mute sound';
    audio.mute(muted);
    if (!muted) audio.unlock();
  };
  dishes.forEach((button,i) => {
    // The outlet can move underneath a fingertip before pointerup. Resolve
    // the pass on contact and still support keyboard and accessibility clicks.
    button.onpointerdown = e => {
      if (e.button!==0) return;
      e.preventDefault();
      dish(i);
    };
    button.onclick = e => { if (!e.detail) dish(i); };
  });
  // Use pointerdown so the takeoff is read while the lane is open,
  // even when a thumb is still holding the stick toward the basket.
  for (const button of [windmill,tomahawk]) {
    const style=button.lastElementChild.textContent;
    button.onpointerdown=e=>{
      if (e.button!==0) return;
      e.preventDefault();
      finish(style);
    };
    button.onclick=e=>{ if (!e.detail) finish(style); };
  }
  for (const button of handles.children) {
    button.onpointerdown=e=>{
      if (e.button!==0) return;
      e.preventDefault();
      crossOver(button.dataset.move);
    };
    button.onclick=e=>{ if (!e.detail) crossOver(button.dataset.move); };
  }
  boxButton.onpointerdown=e=>{
    if (e.button!==0 || !active() || boxPointer!==null) return;
    e.preventDefault();
    boxPointer=e.pointerId;
    boxButton.setPointerCapture(e.pointerId);
  };
  boxButton.onlostpointercapture=boxButton.onpointercancel=boxButton.onpointerup=e=>{
    if (boxPointer===e.pointerId) boxPointer=null;
  };
  cross.onpointerdown = e => {
    if (e.button!==0 || !active()) return;
    e.preventDefault();
    if (!defending(game) && game.phase==='live') return crossOver();
    if (!game.match) return;
    guardPointer=e.pointerId;
    cross.setPointerCapture(e.pointerId);
  };
  cross.onlostpointercapture=cross.onpointercancel=cross.onpointerup=e=>{
    if (guardPointer===e.pointerId) guardPointer=null;
  };
  cross.onclick = e => { if (!e.detail) crossOver(); };
  screenCall.onclick = () => call('screen');
  cutCall.onclick = () => call('cut');
  // Mouse/touch actions must leave Space available for the next shot.
  arena.addEventListener('click', e => {
    if (active() && e.detail && e.target.closest('button')) arena.focus({preventScroll:true});
  });

  const movement = ['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
  window.addEventListener('keydown',e => {
    if (!arena.open || picker.open || e.ctrlKey || e.altKey || e.metaKey) return;
    if (friends.active) {
      if (byId('friends').open) return friends.key(e);
      if (['KeyM','KeyV','KeyF','KeyR','KeyH'].includes(e.code)) return;
    }
    if (state()==='moves') return lesson.key(e);
    if (e.code==='KeyM' && !e.repeat) return chooseDuel();
    // Handle Escape before native dialog dismissal, including rapid
    // returns from the roster or a replay with no new pointer activity.
    if (e.key==='Escape') return e.repeat ? e.preventDefault() : cancelView(e);
    if (state()==='roster' || state()==='photo') return roster.key(e);
    if (e.code==='KeyF' && !e.repeat) return showRoster(true);
    if (e.code==='KeyV' && !e.repeat) return showRoster();
    if (e.code==='Space' && e.target!==shot && e.target.matches('button:focus-visible')) return;
    if (e.code==='KeyR' && !e.repeat) return reset();
    if (state()==='replay') {
      if (!e.repeat && e.code==='KeyP') freeze.click();
      return;
    }
    if (e.code==='KeyP' && !e.repeat) return pause();
    if (!active()) return;
    if ((practice || game.match) && e.code==='KeyH' && !e.repeat) {
      return courtOnly(!arena.classList.contains('clean'));
    }
    if (e.target===shot && e.code==='Enter') {
      e.preventDefault();
      if (!e.repeat) wind('enter');
      return;
    }
    if (movement.includes(e.code) || e.code==='Space') e.preventDefault();
    if (e.repeat) return;
    if (e.code==='KeyJ') finish('Windmill');
    if (e.code==='KeyK') finish('Tomahawk');
    if (game.finisher && /^Digit[123]$/.test(e.code)) {
      choosePlayer(Number(lineup.children[Number(e.code.at(-1))-1].dataset.player));
    }
    if (e.code==='KeyC') byId('game-camera').click();
    if (e.code==='KeyX') crossOver();
    if (moveKeys.has(e.code)) crossOver(moveKeys.get(e.code));
    if (e.code==='KeyZ') call('screen');
    if (e.code==='KeyB') call('cut');
    if (e.code==='KeyQ' || e.code==='KeyE') dish(e.code==='KeyQ'?0:1);
    if (e.code==='Space') wind('space');
    if (movement.includes(e.code)) begin();
    keys.add(e.code);
  });
  window.addEventListener('keyup',e => {
    if (!active()) return;
    if (e.code==='Space') release('space');
    if (e.code==='Enter') release('enter');
    if (keys.has(e.code)) advance(performance.now());
    keys.delete(e.code);
  });
  function loseFocus() {
    if (!active() || state()!=='playing') return;
    if (friends.active) {
      friends.link?.input({},'neutral');
      clearInput();
      return;
    }
    if (!practice) return pause();
    // Losing a key-up event must not keep the player running or bring up a menu.
    if (held!==null) release(held);
    clearInput();
  }
  window.addEventListener('blur',loseFocus);
  document.addEventListener('visibilitychange',() => {
    if (document.hidden) loseFocus();
    if (practice && active()) last = lastPaint = performance.now();
  });
  shot.onpointerdown = e => {
    if (e.button!==0) return;
    e.preventDefault();
    shot.setPointerCapture(e.pointerId);
    wind(e.pointerId);
  };
  shot.onlostpointercapture = e => release(e.pointerId);
  shot.onpointerup = e => release(e.pointerId);
  const drag = e => {
    if (joystick!==e.pointerId) return;
    const box = stick.getBoundingClientRect();
    const x=e.clientX-box.x-box.width/2, y=e.clientY-box.y-box.height/2;
    const r=box.width*.34, d=Math.max(r,Math.hypot(x,y));
    moveX=x/d;
    moveY=-y/d;
    stick.firstElementChild.style.transform = 'translate('+r*moveX+'px,'+(-r*moveY)+'px)';
    if (Math.hypot(moveX,moveY)>.1 && state()==='ready') begin();
  };
  stick.onpointerdown = e => {
    if (!active() || joystick!==null) return;
    joystick=e.pointerId;
    stick.setPointerCapture(joystick);
    drag(e);
  };
  stick.onpointermove = drag;
  stick.onlostpointercapture = e => {
    if (e.pointerId!==joystick) return;
    joystick=null;
    moveX=moveY=0;
    stick.firstElementChild.style.transform = '';
  };
  const mode = initialMode();
  if (isLive(mode)) enter(mode);
  else document.title = boardTitle;
}
