import { createGame } from './game.mjs';
import { tide, flare } from './pickup.mjs';
import { portraitBall } from './animation.mjs';
import { cameraView } from './camera.mjs';

const get=id=>document.getElementById(id);
const styles={
  7:['Quick guard','Use Cole’s quick first step to turn the corner.'],
  11:['Sharpshooter','Lin has a wider green zone beyond the arc.'],
  22:['Finisher','Ellis can reach around a late contest.'],
  4:['Ball pressure','Wynn closes fast after you hit a two.'],
  15:['Two-way wing','Close the gap before Bell pulls up.'],
  32:['Rim protector','Vale guards the rim. Draw him out with a jumper.'],
};

// Pose copies of the six game rigs once, without changing a live match.
// The overhead version uses the jersey numbers without requiring WebGL.
export function portraits(viewer,players,prefix='card-') {
  if (!viewer.available()) return;
  for (const p of players) {
    const canvas=get(prefix+p.id);
    if (!canvas.hidden) continue;
    const ctx=canvas.getContext('2d');
    if (!ctx) continue;
    const home=tide.includes(p.id);
    const scale=viewer.playerScale(p.id);
    const player={...p,x:home ? 2.55 : -2.35,y:-5.75,action:'portrait',
      angle:Math.PI+(home ? -.24 : .24)};
    const {x,y}=player;
    const depth=1.56*scale;
    // Keep the eyes in the upper third, accounting for the tilt in each pose.
    const center=x+({7:.057,11:0,22:-.052,4:-.036,15:-.048,32:-.052})[p.id]*scale;
    const eye=[center,y-depth,1.63*scale], aim=[center,y,1.642*scale];
    const lens=cameraView({eye,aim,size:.181},canvas.width/canvas.height);
    lens.focus=depth;
    // All six players have their eyes open at this point in the blink cycle.
    const time=.2;
    const ball=portraitBall(player,scale,time);
    if (!viewer.render(lens,{players:[player],ball,time},canvas.width,canvas.height)) return;
    ctx.drawImage(get('park'),0,0);
    canvas.hidden=false;
  }
}

export function setupLineup(viewer,onChoose) {
  const panel=get('duel-picker');
  const ids=[...tide,...flare];
  const cards=[];
  let players,pair;
  function select(index) {
    const id=ids[index];
    const home=tide.includes(id);
    pair[home ? 0 : 1]=id;
    for (const [i,card] of cards.entries()) card.setAttribute('aria-pressed',String(pair.includes(ids[i])));
    get(home ? 'tide-tip' : 'flare-tip').textContent=styles[id][1];
  }
  function prepare() {
    players=createGame('strong',{practice:true}).players;
    for (const [i,id] of ids.entries()) {
      const {name}=players.find(p=>p.id===id);
      const [first,last]=name.split(' ');
      const card=document.createElement('button');
      card.dataset.pick=id;
      card.className='duel-card';
      card.setAttribute('aria-keyshortcuts',i+1);
      card.setAttribute('aria-label',name+', number '+id+', '+styles[id][0]);
      card.innerHTML='<canvas aria-hidden="true" width="360" height="510" hidden></canvas>'+
        '<span class="duel-number"></span><kbd></kbd><span class="duel-name"><span></span><b></b><em></em></span>'+
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>';
      card.querySelector('canvas').id='card-'+id;
      card.querySelector('kbd').textContent=i+1;
      card.querySelector('.duel-number').textContent=id;
      card.querySelector('.duel-name span').textContent=first;
      card.querySelector('b').textContent=last;
      card.querySelector('em').textContent=styles[id][0];
      card.onclick=()=>select(i);
      cards.push(card);
      get(tide.includes(id) ? 'tide-choices' : 'flare-choices').append(card);
    }
  }
  function show(current) {
    if (!players) prepare();
    pair=[...current];
    select(ids.indexOf(pair[0]));
    select(ids.indexOf(pair[1]));
    panel.showModal();
    panel.scrollTop=0;
    get('duel-start').focus({preventScroll:true});
    portraits(viewer,players);
  }
  get('duel-close').onclick=()=>panel.close();
  get('duel-start').onclick=()=>{
    panel.close();
    onChoose(pair);
  };
  panel.onkeydown=e=>{
    if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
    if (/^Digit[1-6]$/.test(e.code)) {
      select(Number(e.code.at(-1))-1);
      get('duel-start').focus({preventScroll:true});
    } else if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) {
      const focused=cards.indexOf(e.target);
      const i=focused<0 ? ids.indexOf(pair[0]) : focused;
      const delta=e.key==='ArrowLeft' ? -1 : e.key==='ArrowRight' ? 1 : 3;
      const row=i-i%3;
      const j=delta===3 ? (i+3)%ids.length : row+(i%3+delta+3)%3;
      cards[j].focus();
      select(j);
    } else if (e.key==='Enter' && cards.includes(e.target) && e.target.getAttribute('aria-pressed')==='true') {
      e.preventDefault();
      get('duel-start').click();
      return;
    } else return;
    e.preventDefault();
  };
  return {show, get open() { return panel.open; }};
}
