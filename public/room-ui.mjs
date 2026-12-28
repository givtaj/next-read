import { newCourt, modes } from './room-game.mjs';
import { connectRoom, inviteURL, savedSeat } from './room-link.mjs';
import { portraits } from './lineup.mjs';

const get=id=>document.getElementById(id);
const problems={
  full:['Game is full','Both seats have been claimed. Ask your friend for a new invite.'],
  expired:['Invite expired','This court is closed. Create a fresh link to play together.'],
  left:['Your friend left','The game has ended. Create a new invite for another run.'],
  absent:['Host disconnected','Wait for the host to return, then try the link again.'],
  idle:['Game ended','The court closed after five minutes without input.'],
  replaced:['Playing in another tab','This seat is now active in your other tab.'],
  limit:['Slow down a moment','Too many requests. Wait a minute before trying again.'],
  network:['Couldn’t connect','Check your internet connection and try again. Solo practice is still available.'],
};
const names={7:'Cole',4:'Wynn',15:'Bell',22:'Ellis'};
const shareNote='Send this link to one friend. Keep this tab open.';

export function setupFriends(viewer,hooks) {
  const panel=get('friends'),modesBar=get('room-choices'),cards=get('room-lineup');
  const main=get('room-main'),back=get('room-return'),close=get('room-close');
  const url=get('room-url'),copy=get('copy-invite'),share=get('share-invite'),note=get('copy-note');
  const online=location.protocol!=='file:';
  get('quick-friends').hidden=get('invite-friend').hidden=!online;
  const portraitsById=new Map();
  let selected,connection,me,phase,href,paused,clock,round;
  const replace=address=>history.replaceState(history.state,'',address);
  function paintPlayers(game,score=false) {
    const list=[];
    for (const id of game.match.ids) {
      const meHere=id===me;
      const title=meHere?'You':game.match.seats.includes(id)?'Friend':'Bot';
      if (!portraitsById.has(id)) {
        const card=document.createElement('div');
        card.dataset.player=id;
        card.innerHTML='<canvas aria-hidden="true" width="270" height="300" hidden></canvas>'+
          '<span aria-hidden="true"></span><small></small><strong></strong><b></b>';
        card.firstChild.id='room-card-'+id;
        card.querySelector('span').textContent=id;
        card.querySelector('strong').textContent=names[id];
        portraitsById.set(id,card);
      }
      const card=portraitsById.get(id);
      card.toggleAttribute('data-you',meHere);
      card.querySelector('small').textContent=title+' · #'+id;
      card.lastChild.hidden=!score;
      if (score) card.lastChild.textContent=game.match.stats[id].points;
      list.push(card);
    }
    cards.replaceChildren(...list);
    portraits(viewer,newCourt(selected.bots).game.players,'room-card-');
  }
  function display(next,title,description,label,act) {
    clearInterval(clock);
    phase=panel.dataset.phase=next;
    const choosing=next==='choose',waiting=next==='waiting';
    const inGame=['countdown','missing','paused','over'].includes(next);
    get('room-heading').textContent=title;
    get('room-description').textContent=description;
    get('room-rules').textContent=modes[selected.bots].detail;
    get('room-rules').hidden=next==='error' || next==='paused' || next==='over';
    get('room-invite').hidden=!waiting;
    modesBar.hidden=!choosing;
    cards.hidden=next==='error';
    if (!cards.hidden) paintPlayers(round??newCourt(selected.bots).game,inGame && next!=='countdown');
    main.hidden=!label;
    main.disabled=false;
    main.textContent=label||'';
    main.onclick=act;
    close.hidden=inGame;
    back.textContent=inGame?'Leave game':waiting?'Cancel invite':paused?'Back to pause':'Back to court';
    if (!panel.open) panel.showModal();
    panel.scrollTop=0;
    // Space anticipates a jump shot during the countdown. Don't let it
    // press Leave game while the controls are about to become active.
    (waiting ? copy : label ? main : get('room-heading')).focus({preventScroll:true});
  }
  function choose(bots) {
    selected={bots};
    round=null;
    me=7;
    replace(inviteURL(href,bots));
    for (const button of modesBar.children) button.setAttribute('aria-pressed',String(Number(button.dataset.bots)===bots));
    display('choose','Play a friend','Choose a matchup, then send one private link.','Create invite',join);
  }
  for (const b of modesBar.children) b.onclick=()=>{choose(Number(b.dataset.bots));b.focus({preventScroll:true});};
  function showError(reason) {
    hooks.hold();
    connection=null;
    const [title,detail]=problems[reason]??problems.network;
    const retry=reason==='network'||reason==='absent';
    display('error',title,detail,retry?'Try again':'New game',retry?join:()=>choose(selected.bots));
  }
  function votes(ids) {
    if (ids.includes(me)) {
      main.disabled=true;
      main.textContent='Rematch requested';
      get('room-description').textContent='Waiting for your friend to accept.';
    } else if (ids.length) main.textContent='Accept rematch';
  }
  function state(next,game,msg) {
    round=game;
    if (next==='playing') {
      clearInterval(clock);
      phase=panel.dataset.phase=next;
      panel.close();
      hooks.court(game,true);
      return;
    }
    hooks.court(game,false);
    const mine=me===7?'Cole · Blue #7':'Wynn · Red #4';
    if (next==='waiting') {
      copy.textContent='Copy link';
      share.hidden=!navigator.share;
      note.textContent='Invite expires in 15 minutes.';
      display(next,'Waiting for a friend',shareNote);
    } else if (next==='countdown') {
      display(next,'Starting in 3','You’re '+mine+'. Follow your mint ring.');
      const at=performance.now();
      clock=setInterval(()=>{
        const n=Math.max(1,3-Math.floor((performance.now()-at)/1000));
        get('room-heading').textContent='Starting in '+n;
      },120);
    } else if (next==='missing') {
      display(next,'Friend disconnected','Play is paused. Your friend has 75 seconds to reconnect.');
    } else if (next==='paused') {
      display(next,msg.pausedBy===me?'Game paused':'Friend paused',
        'Both players are paused. Resume when you’re ready.','Resume game',()=>connection.action('resume'));
    } else if (next==='over') {
      const winner=game.match.winner;
      display(next,winner===me?'You win':game.match.seats.includes(winner)?'Your friend wins':names[winner]+' wins',
        'Final score · Both players can request a rematch.','Rematch',()=>connection.action('rematch'));
      votes(msg.votes);
    }
  }
  function join() {
    hooks.sound();
    display('connecting','Connecting…','Opening your private court.');
    connection=connectRoom(selected,{
      state,votes,end:showError,
      welcome({id,bots,player}) {
        me=player;
        selected={id,bots};
        url.value=inviteURL(href,bots,id);
        replace(url.value);
      },
      lost() {
        hooks.hold();
        display('reconnecting','Reconnecting…','Hold on while we try to recover your seat.');
      },
      latency(ms) {
        get('net-delay').textContent=ms+' ms';
        get('room-live').toggleAttribute('data-slow',ms>=180);
      },
    });
  }
  function open(invite={},fromPause=false) {
    if (!online || href) return;
    href=location.href;
    paused=fromPause;
    selected={bots:0,...invite};
    me=selected.id?4:7;
    round=null;
    if (invite.malformed) return showError('expired');
    // Preserve the invite even if the guest reloads before choosing Join.
    if (selected.id) replace(inviteURL(href,selected.bots,selected.id));
    if (!selected.id) choose(selected.bots);
    else if (savedSeat(selected.id)) join();
    else display('guest','Join your friend','You’ll play as Wynn in red. Your friend is Cole in blue.','Join game',join);
  }
  function exit() {
    if (!href) return;
    clearInterval(clock);
    connection?.leave();
    connection=null;
    replace(href);
    href=null;
    panel.close();
    hooks.restore();
    round=null;
  }
  copy.onclick=async()=>{
    try {
      await navigator.clipboard.writeText(url.value);
      copy.textContent='Copied';
      note.textContent='Link copied. Send it to your friend.';
    } catch {
      url.focus();
      url.select();
      note.textContent='Link selected. Copy it using your browser.';
    }
  };
  url.onfocus=()=>url.select();
  share.onclick=async()=>{
    try {await navigator.share({title:'Next Read · Sunset Park',url:url.value});}
    catch (e) {if (e.name!=='AbortError') note.textContent='Use Copy link to send your invite.';}
  };
  back.onclick=close.onclick=exit;
  panel.oncancel=e=>{
    e.preventDefault();
    if (phase==='paused') main.click();
    else if (!close.hidden) exit();
  };
  return {
    open,
    get active(){return !!href;},
    get link(){return connection;},
    key(e) {
      if (phase==='paused' && !e.repeat && e.code==='KeyP') main.click();
    },
  };
}
