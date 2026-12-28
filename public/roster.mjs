import { portraitBall } from './animation.mjs';
import { cameraView, photoAngle, photoView } from './camera.mjs';

const byId = id => document.getElementById(id);
const clamp = (x,lo,hi) => Math.min(hi,Math.max(lo,x));
const pad = n => String(n).padStart(2,'0');

// Portraits pose a copy. Photos orbit a frozen game. Neither mode edits
// the court, advances time or changes who controls the ball.
export function setupRoster({viewer, onExit, choosePlayer}) {
  const stage = byId('roster');
  const closeButton = byId('back-to-game');
  const save = byId('save-photo');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let players, index, model, spin, tilt, zoom, drag, frame, last;
  let photo=null, canStart=false;
  const atRim=byId('roster-dunk');
  atRim.onclick=()=>{
    if (!canStart || atRim.hidden) return;
    const id=players[index].id;
    exit();
    choosePlayer(id);
  };

  function draw(now) {
    if (stage.hidden) return;
    const w=stage.clientWidth, h=stage.clientHeight;
    if (!w || !h) return;
    const aspect=w/h, compact=aspect<.94;
    if (photo) {
      const lens=photoView(players[index],aspect,spin,tilt,zoom,players);
      const ratio=Math.min(2.6,Math.sqrt(2950000/(w*h)));
      if (!viewer.render(lens,photo,Math.round(w*ratio),Math.round(h*ratio))) exit();
      return;
    }
    const player=model.players[0];
    player.angle = Math.PI+spin;
    const scale=viewer.playerScale(player.id);
    model.time = reduce.matches ? 0 : now/1000;
    model.ball = portraitBall(player,scale,model.time);
    const z=(1.19+.48*zoom)*scale;
    const size = Math.max(.29, aspect*.313);
    const distance = ((compact ? 3.08 : 3.15) - zoom*2.01)*scale;
    const x = player.x - (compact ? 0 : .275*distance*size);
    const center = z-(compact ? .22*(1-zoom) : 0);
    const eye = [x,player.y-distance,center+distance*tilt];
    const aim = [x,player.y,center];
    const lens = cameraView({eye,aim,size},aspect);
    lens.focus = Math.hypot(distance,eye[2]-z);
    const ratio = Math.min(2,Math.sqrt(2190000/(w*h)));
    if (!viewer.render(lens,model,Math.round(w*ratio),Math.round(h*ratio))) return exit();
  }
  function loop(now) {
    if (stage.hidden) return;
    if (now-last>=31 && !reduce.matches) {
      last=now;
      draw(now);
    }
    if (!stage.hidden) frame=requestAnimationFrame(loop);
  }
  function select(step) {
    index = (index+step+players.length)%players.length;
    const p = players[index];
    model = photo ? null : {
      players:[{...p,x:2.55,y:-5.75,vx:0,vy:0,jump:0,stride:0,
        action:'portrait',progress:0,hand:1}],
    };
    const offense = (p.club ?? p.team)==='offense';
    atRim.hidden=!canStart || !offense;
    const [first,lastName] = p.name.split(' ');
    stage.classList.toggle('defense',!offense);
    stage.classList.toggle('gold',!!p.gold);
    byId('team-name').textContent = offense ? 'Tide' : p.gold ? 'Flare · Gold' : 'Flare';
    byId('player-number').textContent = '#'+p.id;
    byId('first-name').textContent = first;
    byId('last-name').textContent = lastName;
    byId('position').textContent = p.role;
    byId('player-index').textContent = photo ? '#'+p.id+' '+lastName : pad(index+1)+' / '+pad(players.length);
    spin = photo ? photoAngle(photo,p) : -.28;
    tilt = photo ? -.105 : -.01;
    draw(performance.now());
  }
  function changeZoom(delta) {
    zoom = clamp(zoom+delta,-.42,1);
    byId('zoom-in').disabled = zoom>=1;
    byId('zoom-out').disabled = zoom<=-.42;
    draw(performance.now());
  }
  function exit() {
    if (stage.hidden) return;
    cancelAnimationFrame(frame);
    stage.hidden=true;
    drag=null;
    photo=null;
    onExit();
  }
  function open(game,freeze=false,pick=false) {
    canStart=pick && !freeze;
    photo = freeze ? game : null;
    players = game.players;
    index = players.findIndex(p=>p.id===game.owner);
    stage.classList.toggle('photo',freeze);
    stage.setAttribute('aria-label',freeze ? 'Courtside photo' : 'Player view');
    save.hidden=!freeze;
    stage.hidden=false;
    zoom=freeze ? 0 : .16;
    last=performance.now();
    closeButton.focus({preventScroll:true});
    byId('zoom-in').disabled=byId('zoom-out').disabled=false;
    select(0);
    if (!stage.hidden && !photo) frame=requestAnimationFrame(loop);
  }
  save.onclick=()=>{
    // Capture immediately after drawing, before WebGL clears its back buffer.
    draw(performance.now());
    if (!photo) return;
    const id=players[index].id;
    const label=byId('save-label'), started=performance.now();
    save.disabled=true;
    // Chrome can defer its PNG encoder for seconds on a completely idle
    // page. Give it frames while saving without re-rendering the court.
    function saving(now) {
      if (now-started>150) label.textContent='Saving'+'.'.repeat(1+Math.floor((now-started)/340)%3);
      status=requestAnimationFrame(saving);
    }
    let status=requestAnimationFrame(saving);
    byId('park').toBlob(blob=>{
      cancelAnimationFrame(status);
      save.disabled=false;
      label.textContent=blob ? 'Save photo' : 'Retry save';
      if (!blob) return;
      const link=document.createElement('a');
      link.href=URL.createObjectURL(blob);
      link.download='sunset-park-'+id+'.png';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    });
  };
  byId('prev-player').onclick=()=>select(-1);
  byId('next-player').onclick=()=>select(1);
  byId('zoom-in').onclick=()=>changeZoom(.28);
  byId('zoom-out').onclick=()=>changeZoom(-.28);
  closeButton.onclick=exit;
  stage.onpointerdown=e=>{
    if (e.target.closest('button') || !e.isPrimary || e.button!==0) return;
    stage.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,id:e.pointerId};
  };
  stage.onpointermove=e=>{
    if (drag?.id!==e.pointerId) return;
    spin-=(e.clientX-drag.x)*6/stage.clientWidth;
    tilt=clamp(tilt+(e.clientY-drag.y)/stage.clientHeight,-.35,.49);
    drag.x=e.clientX;
    drag.y=e.clientY;
    draw(performance.now());
  };
  stage.onlostpointercapture=()=>{ drag=null; };
  stage.addEventListener('wheel',e=>{
    if (e.ctrlKey) return;
    e.preventDefault();
    changeZoom(-e.deltaY*.0025);
  },{passive:false});
  new ResizeObserver(()=>draw(performance.now())).observe(stage);
  function key(e) {
    if (e.code===(photo ? 'KeyF' : 'KeyV') && !e.repeat) return exit();
    if (e.key==='ArrowRight' || e.key==='ArrowLeft') select(e.key==='ArrowRight'?1:-1);
    else if (['+','=','-','ArrowUp','ArrowDown'].includes(e.key)) {
      changeZoom(e.key==='-' || e.key==='ArrowDown' ? -.14 : .14);
    } else return;
    e.preventDefault();
  }
  return {open,exit,key};
}
