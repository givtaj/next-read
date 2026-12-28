import { games, handsUp } from './pickup.mjs';

// Scores, jersey colours and the control ring stay with the same players
// when the ball changes hands.
const get=id=>document.getElementById(id);
const arena=get('arena');
const score=get('match-score');
const shot=get('shoot'), cross=get('cross');
const timing=get('timing');
const set=(el,text)=>{ if (el.textContent!==text) el.textContent=text; };
const surname=(g,id)=>g.players.find(p=>p.id===id).name.split(' ').at(-1);
const name=(g,id)=>id===g.match.human ? 'You' : g.match.seats?.includes(id) ? 'Friend' : surname(g,id);
const cell=(tag,text)=>{
  const el=document.createElement(tag);
  el.textContent=text;
  return el;
};

export const defending=g=>g?.match && g.owner!==g.match.human;

export function setupMatch(game) {
  const m=game.match;
  score.hidden=!m;
  get('match-panel').hidden=!m;
  get('pickup-keys').hidden=get('pickup-touch').hidden=!m;
  arena.toggleAttribute('data-pickup',!!m);
  arena.toggleAttribute('data-four',m?.ids.length===4);
  arena.classList.remove('checking');
  if (!m) {
    for (const key of ['role','clear','guard','free']) delete arena.dataset[key];
    set(cross.querySelector('span'),'Cross');
    cross.setAttribute('aria-label','Crossover');
    cross.title='Crossover (X)';
    shot.disabled=false;
    return;
  }
  const title=cell('span','');
  const exact=m.mode==='21';
  title.className='match-title';
  title.append(cell('strong',games[m.mode]),cell('small',exact ? 'Exact to win' : 'First to '+m.target));
  score.replaceChildren(title);
  for (const id of m.ids) {
    const row=cell('span','');
    row.dataset.player=id;
    row.toggleAttribute('data-human',id===m.human);
    row.append(cell('span',name(game,id)),cell('b','0'));
    score.append(row);
  }
  get('free-heading').hidden=!exact;
  get('match-rules').textContent=exact ?
    'Hit 21 exactly. Go over and fall to 15. Score 1 inside the arc or 2 beyond it. A make earns up to three free throws worth 1 each. Make all three to keep the ball. Every miss is live.' :
    'First to 11. Score 1 inside the arc and 2 beyond it. The other player gets the ball after a make.';
}

export function matchMenu(game,done) {
  const m=game.match, you=m.winner===m.human;
  set(get('play-summary'),'Sunset Park · '+(m.mode==='21' ? 'Game of 21' : games[m.mode]));
  set(get('play-result'),done ? you ? 'You win' : name(game,m.winner)+' wins' : 'Paused');
  set(get('play-detail'),done ? 'Final score · '+m.ids.map(id=>m.stats[id].points).join(' – ') :
    'You’re '+surname(game,m.human)+', #'+m.human+(m.seats?.[1]===m.human ? ' in red' : ' in blue')+'. The mint ring stays with you on both sides of the ball.');
  set(get('replay'),done ? 'Rematch' : 'Restart');
  const body=get('match-panel').querySelector('tbody');
  body.replaceChildren();
  for (const id of m.ids) {
    const {made,shots,boards,points,freeMade,freeShots}=m.stats[id];
    const row=document.createElement('tr');
    row.dataset.player=id;
    row.append(cell('th',name(game,id)+' #'+id),cell('td',made+' / '+shots));
    if (m.mode==='21') row.append(cell('td',freeMade+' / '+freeShots));
    row.append(cell('td',boards),cell('td',points));
    body.append(row);
  }
}

function guide(game,role,ready) {
  const m=game.match;
  const defend=defending(game);
  const chasing=role==='rebound';
  const owner=name(game,game.owner);
  const pts=game.shotValue;
  let cue;
  if (ready) cue=m.mode==='21' ? 'You’re #7 · Hit 21 exactly' :
    'You’re '+surname(game,m.human)+' #'+m.human+' · Move to start';
  else if (role==='check') {
    if (m.winner) cue='Game';
    else if (m.next.free) cue='Next · Free throw '+m.next.free+' of 3';
    else cue=m.next.id===m.human ? 'Your ball next' : name(game,m.next.id)+'’s ball next';
  }
  else if (chasing) cue=arena.dataset.box==='sealed' ? 'Sealed · Release to chase' :
    arena.dataset.box==='boxing' ? 'Get inside · Keep them behind you' : 'Rebound · Chase the miss';
  else if (role==='free') cue=(defend ? owner+' · ' : '')+'Free throw '+m.free+' of 3'+
    (defend ? '' : ' · Release on green');
  else if (game.dunk) cue=game.dunk+' dunk';
  else if (m.clear) cue=defend ? owner+' is clearing' : '↓  Clear past the arc';
  else if (defend) cue=game.phase==='gather' ? handsUp(m,m.human) ? 'Hands up' : 'Contest now' : 'Guard '+owner;
  else if (m.stats[m.human].points===20 && pts===2) cue='You need 1 · Step inside the arc';
  else if (game.phase==='gather') cue=game.atRim && game.meter<.32 ? 'Release for a layup' : 'Release on green';
  else if (game.players.some(p=>p.id!==game.owner && p.defense?.protect)) cue=name(game,game.players.find(p=>p.id!==game.owner && p.defense?.protect).id)+' is set · Cross or pull up';
  else if (m.lastBasket==='arc' && pts===2 && game.coverage>.39 && !game.cross) cue=surname(game,m.ids[1])+' is up tight · Try a drive';
  else cue=game.range<=1.65 ? 'Tap for a layup' : 'Your ball · '+pts+(pts===1 ? ' point' : ' points');
  set(get('tip'),cue);
  get('game-guide').hidden=role==='flight' || game.phase==='over';
  const hints=ready || role==='defense' && !m.clear || chasing;
  get('pickup-keys').hidden=get('pickup-touch').hidden=!hints;
  if (!hints) return;
  const moveKey=get('move-key'), shotKey=get('shot-key');
  set(moveKey.lastChild,chasing ? ' Hold to chase' : defend ? ' Hold to guard' : ' Cross');
  shotKey.hidden=chasing;
  get('box-key').hidden=!chasing || !arena.dataset.box;
  set(shotKey.lastChild,defend ? ' Hold to contest' : ' Release on green');
  set(get('pickup-touch'),chasing ? arena.dataset.box ? 'Hold Box out · Release to chase' : 'Move to the ball or hold Chase' : defend ?
    'Hold Guard to follow · Hold Contest to challenge' : 'Drag to move · Hold Shoot and release on green');
}

export function matchHud(game,ready,guard) {
  const m=game.match, defend=defending(game);
  const live=game.phase==='live' && !game.cross?.after;
  const gathering=game.phase==='gather' && !game.dunk || game.cross?.after?.type==='shot';
  const chasing=game.phase==='shot' && !game.flight.made && !game.flight.loading;
  const role=m.next ? 'check' : chasing ? 'rebound' : game.phase==='shot' ? 'flight' :
    m.free ? 'free' : defend ? 'defense' : 'offense';
  if (arena.dataset.role!==role) arena.dataset.role=role;
  if (arena.dataset.free!==String(m.free)) arena.dataset.free=String(m.free);
  if (arena.dataset.clear!==String(m.clear)) arena.dataset.clear=String(m.clear);
  const tracking=String(guard && (role==='defense' || chasing));
  if (arena.dataset.guard!==tracking) arena.dataset.guard=tracking;
  arena.classList.toggle('checking',!!m.next && !m.winner && m.next.at-game.time<.14);
  for (const row of score.children) {
    const id=Number(row.dataset.player);
    if (!id) continue;
    row.classList.toggle('on-ball',game.owner===id && !chasing);
    set(row.lastChild,String(m.stats[id].points));
  }
  const move=chasing ? 'Chase' : defend ? 'Guard' : cross.classList.contains('again') ? 'Again' : 'Cross';
  cross.hidden=role==='free' || !live && !chasing && !(gathering && defend);
  if (defend || chasing) cross.disabled=false;
  if (cross.lastElementChild.textContent!==move) {
    set(cross.lastElementChild,move);
    const label=move==='Cross' || move==='Again' ? 'Crossover' : 'Hold to '+move.toLowerCase();
    cross.setAttribute('aria-label',label);
    cross.title=label+' (X)';
  }
  shot.hidden=!live && !gathering || defend && !!m.free;
  shot.disabled=!defend && m.clear;
  const close=live ? game.range<=1.65 : game.atRim && game.meter<.32;
  set(shot.querySelector('strong'),defend ? 'Contest' : m.clear ? 'Clear' : close ? 'Layup' : 'Shoot');
  set(shot.querySelector('small'),defend ? handsUp(m,m.human) ? 'Up' : 'Hold' : m.clear ? '↓' :
    close ? gathering && !game.released ? 'Release' : 'Tap' : 'Hold');
  shot.classList.toggle('winding',defend ? handsUp(m,m.human) : gathering);
  guide(game,role,ready);
  timing.hidden=game.phase!=='shot' || !game.timing || !!m.winner;
  if (timing.hidden) return;
  const made=game.flight.made;
  const feedback=defend ? (made ? '' : 'Miss') : game.timing==='Green' ? 'Perfect release' : game.timing;
  const line=m.next?.bust ? 'Bust · Back to 15' : game.points ? name(game,game.owner)+' +'+game.points : feedback;
  timing.hidden=!line;
  timing.classList.toggle('on-time',defend ? !made || m.next?.bust : made && !m.next?.bust);
  set(timing,line);
}
