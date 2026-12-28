import { chapters, moveTake } from './moves.mjs';
import { cameraView } from './camera.mjs';

const get=id=>document.getElementById(id);
const set=(el,text)=>{ if (el.textContent!==text) el.textContent=text; };

// Only the optional guide owns this short recording. Practice has no
// history buffer. Discard these poses when returning to the live game.
function record(aspect) {
  const starts=[],frames=[];
  // Keep the 120 Hz steps for smooth half-speed playback at 60 fps.
  for (const {game:g,view,chapter} of moveTake(aspect)) {
    if (starts[chapter]===undefined) starts.push(frames.length);
    // Keep the same motion records as the timed challenge replay.
    // Copy the ball and flight because their positions change in place.
    const {time,phase,dunk,owner,rimAt,passes,lastCatch,points,result,bounces,floorCross}=g;
    const pose={
      time,phase,dunk,owner,rimAt,passes,lastCatch,points,result,bounces,floorCross,
      ball:{...g.ball},players:g.players.map(p=>({...p})),
      flight:g.flight ? {...g.flight} : null,
      match:{human:g.match.human,clear:g.match.clear},
    };
    frames.push({pose,view,chapter});
  }
  return {starts,frames,aspect};
}

function instruction(i,g,touch) {
  const [id,,key,button,hint]=chapters[i];
  if (id==='snatch' && g.phase!=='live') return [touch?'Shoot':'Space','Hold to gather. Release in the green zone.'];
  if (id==='guard' && g.phase==='gather') return [touch?'Contest':'Space','Get close and raise a hand as he brings the ball up.'];
  if (id==='box' && g.players[0].seal>.25) return [touch?'Box out':'B','Sealed. Let go to chase the ball.'];
  if (id==='box' && g.result && !g.players[0].boxing) return [touch?'Release':'Release B','Your player jumps for a close rebound. Chase long misses.'];
  if (id==='double' && Math.abs(g.players[0].motion.shield)>.35) {
    return [touch?'Stick ↑':'Shift + W','Get your shoulder past Bell. Keep the ball outside.'];
  }
  return [touch ? id==='box' ? 'Hold' : id==='windmill' ? 'Tap' : button : key,hint];
}

export function setupGuide(draw,audio,exit,select) {
  const guide=get('move-guide'),list=get('move-list'),bar=get('move-scrub');
  const next=get('move-next'),previous=get('move-prev'),toggle=get('move-toggle');
  const speed=get('move-speed'),back=get('leave-moves'),rail=get('move-sections');
  const touch=matchMedia('(pointer:coarse)');
  const sections=chapters.map(([,name],index)=>{
    list.add(new Option(name,String(index)));
    return rail.appendChild(document.createElement('i'));
  });
  const scene={};
  let film,raf,position=0,last=0,playing=false,rate=.5,chapter=-1;

  function setPlay(on) {
    playing=on;
    guide.dataset.playing=String(on);
    toggle.ariaLabel=on ? 'Pause guide' : position>=film.frames.length-1 ? 'Replay guide' : 'Play guide';
    toggle.title=toggle.ariaLabel+' (P)';
    if (!on) audio.stop();
  }

  function paint() {
    const w=guide.clientWidth,h=guide.clientHeight;
    if (!w || !h) return;
    if (!film || film.aspect!==w/h) {
      film=record(w/h);
      bar.max=film.frames.length-1;
      for (const [i,el] of sections.entries()) {
        el.style.flex=(film.starts[i+1] ?? film.frames.length)-film.starts[i];
      }
    }
    const index=Math.min(film.frames.length-1,Math.round(position));
    const {pose,view,chapter:i}=film.frames[index];
    if (chapter!==i) {
      chapter=i;
      guide.dataset.chapter=chapters[i][0];
      set(get('move-number'),String(i+1).padStart(2,'0')+' / '+chapters.length);
      set(get('move-name'),chapters[i][1]);
      list.value=i;
      previous.disabled=i===0;
      next.disabled=i===chapters.length-1;
    }
    const [command,note]=instruction(i,pose,touch.matches);
    set(get('move-command'),command);
    set(get('move-note'),note);
    bar.value=index;
    bar.setAttribute('aria-valuetext',chapters[i][1]+', '+Math.floor(index/120)+' seconds');
    for (const [k,el] of sections.entries()) {
      const start=film.starts[k],end=film.starts[k+1] ?? film.frames.length-1;
      const amount=k<i ? 100 : k>i ? 0 : (index-start)*100/(end-start);
      el.style.setProperty('--progress',amount+'%');
    }
    const lens=cameraView(view,w/h);
    lens.clean=true;
    draw(pose,lens,w,h);
    if (playing) audio.update(Object.assign(scene,pose));
  }

  function animate(now) {
    if (!playing || guide.hidden) return;
    position=Math.min(film.frames.length-1,position+Math.max(0,Math.min(120,now-last))*.12*rate);
    last=now;
    paint();
    if (position>=film.frames.length-1) setPlay(false);
    else raf=requestAnimationFrame(animate);
  }
  function seek(frame,play) {
    cancelAnimationFrame(raf);
    audio.stop();
    position=frame;
    setPlay(play);
    paint();
    last=performance.now();
    if (play) raf=requestAnimationFrame(animate);
  }
  function jump(index) {
    if (film.starts[index]===undefined) return;
    audio.unlock();
    select(chapters[index][0]);
    seek(film.starts[index],true);
  }
  function togglePlay() {
    audio.unlock();
    seek(position>=film.frames.length-1 ? 0 : position,!playing);
  }
  previous.onclick=()=>jump(chapter-1);
  next.onclick=()=>jump(chapter+1);
  list.onchange=()=>jump(Number(list.value));
  toggle.onclick=togglePlay;
  back.onclick=exit;
  speed.onclick=()=>{
    rate=rate===.5 ? 1 : rate===1 ? .25 : .5;
    set(speed,rate+'×');
    speed.ariaLabel='Playback speed '+rate+'×';
    if (!playing) togglePlay();
  };
  bar.oninput=()=>seek(Number(bar.value),false);
  new ResizeObserver(()=>{ if (!guide.hidden && !playing) paint(); }).observe(guide);
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden && !guide.hidden && playing) seek(position,false);
  });
  return {
    open(practice,autoplay,start) {
      guide.hidden=false;
      set(back,practice ? 'Back to practice' : 'Back to game');
      position=0;
      chapter=-1;
      paint();
      const i=chapters.findIndex(([id])=>id===start);
      select(chapters[i]?.[0]);
      seek(film?.starts[i] ?? 0,autoplay);
      toggle.focus({preventScroll:true});
    },
    close() {
      cancelAnimationFrame(raf);
      guide.hidden=true;
      film=null;
      for (const key of Object.keys(scene)) delete scene[key];
      audio.stop();
    },
    key(e) {
      if (e.key==='Escape') {
        e.preventDefault();
        if (!e.repeat) exit();
        return;
      }
      if (e.target===list && e.code!=='KeyP') return;
      if (e.target===bar && e.code.startsWith('Arrow')) return;
      if (e.code==='KeyP' || e.code==='Space' && (e.target===toggle || !e.target.closest('button'))) {
        e.preventDefault();
        if (!e.repeat) togglePlay();
      } else if (e.key==='ArrowRight' || e.key==='ArrowLeft') {
        e.preventDefault();
        jump(chapter+(e.key==='ArrowRight' ? 1 : -1));
      } else if (!e.repeat) {
        const index=chapters.findIndex(([, ,key])=>e.code==='Key'+key);
        if (index!==-1) jump(index);
      }
    },
  };
}
