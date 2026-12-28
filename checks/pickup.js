// Start on the HTTP site or the packaged HTML. All inputs go through the
// page. Advancing Chrome's clock keeps the shot timing independent of GPU load.
async page=>{
  const root=page.url().split(/[?#]/)[0];
  const offline=root.startsWith('file:');
  const url=mode=>root+(offline ? '#' : '?')+'mode='+mode;
  const check=(ok,message)=>{ if (!ok) throw Error(message); };
  const views=[],errors=[];
  const limit={timeout:20000};
  for (const [width,height,touch,map] of [[1366,768,false,false],[390,844,true,false],
      [812,375,true,false],[320,657,true,true]]) {
    const context=await page.context().browser().newContext({
      viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:1,offline,
    });
    try {
      const t=await context.newPage();
      t.on('pageerror',e=>errors.push(String(e).slice(0,200)));
      t.on('response',r=>{ if (r.status()>=400) errors.push(r.url().slice(0,140)); });
      const start=new Date('2026-03-19T13:00:00Z');
      await t.clock.install({time:start});
      await t.clock.pauseAt(new Date(start.getTime()+200));
      await t.addInitScript(map=>{
        window.AudioContext=undefined;
        if (!map) return;
        const get=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(type,...args) {
          return type==='webgl2' ? null : get.call(this,type,...args);
        };
      },map);
      const advance=async ms=>{
        while (ms>0) {
          const n=Math.min(192,ms);
          await t.clock.fastForward(n);
          ms-=n;
        }
      };
      const key=k=>t.keyboard.press(k);
      const down=k=>t.keyboard.down(k);
      const up=k=>t.keyboard.up(k);
      const text=sel=>t.locator(sel).textContent();
      const visible=sel=>t.locator(sel).isVisible();
      const click=sel=>touch ? t.locator(sel).tap(limit) : t.locator(sel).click(limit);
      const read=()=>t.locator('#arena').evaluate(a=>({
        ...a.dataset,score:[...a.querySelectorAll('#match-score b')].map(n=>n.textContent).join('-'),
        shot:a.querySelector('#shoot strong').textContent,handUp:a.querySelector('#shoot small').textContent,
        move:a.querySelector('#cross span').textContent,tip:a.querySelector('#tip').textContent,
        canDunk:!a.querySelector('#team-calls').hidden && !a.querySelector('#windmill').hidden
      }));
      async function expect(values) {
        const got=await read();
        for (const [key,value] of Object.entries(values)) {
          check(got[key]===value,width+' expected '+key+'='+value+', got '+JSON.stringify(got));
        }
      }
      async function until(fn,ms=6500) {
        for (let i=0;i<ms;i+=128) {
          const state=await read();
          if (fn(state)) return state;
          await advance(128);
        }
        throw Error('Timed out at '+width+' '+JSON.stringify(await read()));
      }
      async function fit() {
        const boxes=await t.evaluate(()=>[...document.querySelectorAll(
          '#match-score,#run-score,.game-tools,#ready-tools,#stick,#shoot,#cross,#game-guide,#timing,#team-calls'
        )].map(el=>{
          const {x,y,right,bottom,width}=el.getBoundingClientRect();
          return {id:el.id||el.className,x,y,right,bottom,width};
        }).filter(el=>el.width));
        for (const [i,a] of boxes.entries()) {
          check(a.x>=-.1 && a.y>=0 && a.right<=width+.1 && a.bottom<=height+.1,'Clipped '+a.id+' at '+width);
          for (const b of boxes.slice(i+1)) {
            check(a.right<=b.x+.1 || b.right<=a.x+.1 || a.bottom<=b.y+.1 || b.bottom<=a.y+.1,
              'Overlap at '+width+' '+a.id+' / '+b.id);
          }
        }
      }
      await t.goto(url('3x3'));
      await t.locator('#arena[open][data-state="ready"] #shoot').waitFor(limit);
      await fit();
      await click('#quick-duel');
      await expect({mode:'1x1',state:'ready',owner:'7',score:'0-0',court:map?'map':'3d'});
      check(t.url()===url('1x1'),'Mode link was not updated');
      for (const s of ['#pass-options','#team-calls','#run-score','.game-score']) {
        check(!await visible(s),s+' visible during individual play');
      }
      for (const k of ['q','e','z','b']) await key(k);
      await expect({state:'ready',phase:'live'});
      await fit();
      if (!touch) {
        await key('v');
        check(await text('#player-index')==='01 / 02','Expected a two-player roster');
        await key('ArrowRight');
        check(await text('#last-name')==='Wynn','Missing opponent');
        await key('Escape');
        await key('c');
        await key('c');
        await key('x');
      } else await click('#cross');
      await advance(608);
      await expect({hand:'left',state:'playing'});
      await click('#pause-game');
      await expect({state:'paused'});
      check(await visible('#match-panel') && !await visible('#run-panel'),'Wrong details in pause');
      await click('#replay');
      await expect({state:'ready',hand:'right',score:'0-0'});
      const cdp=touch ? await context.newCDPSession(t) : null;
      const center=async(sel,id=1)=>{
        const b=await t.locator(sel).boundingBox();
        check(b,'No target at '+sel);
        return {id,x:b.x+b.width/2,y:b.y+b.height/2};
      };
      const send=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
      async function finish(mode) {
        const style=mode==='1x1' ? 'Tomahawk' : 'Windmill';
        const stick=touch ? await center('#stick') : null;
        if (touch) {
          await send('touchStart',stick);
          stick.y-=52;
          await send('touchMove',stick);
        } else {
          await down('Shift'); await down('w');
        }
        await until(s=>s.canDunk,2400);
        await fit();
        if (touch) {
          await send('touchStart',stick,await center('#'+style.toLowerCase(),2));
          await advance(64);
          await send('touchEnd');
        } else {
          await key(style==='Tomahawk' ? 'k' : 'j');
          await up('w'); await up('Shift'); await advance(64);
        }
        await expect({mode,phase:'gather',dunk:style,owner:'7',canDunk:false});
        check(!await visible('#charge') && !await visible('#shoot'),'Dunk is showing a jump-shot prompt');
        await until(s=>s.role==='check');
        await expect({score:mode==='1x1' ? '1-0' : '1-0-0'});
        await until(s=>s.phase==='live');
        await expect(mode==='1x1' ? {owner:'4',role:'defense'} : {owner:'7',role:'free',free:'1'});
        if (mode==='1x1' && !touch) {
          // Give Wynn the drive, then attack the same way after the check.
          await until(s=>s.owner==='7' && s.phase==='live');
          await expect({score:'1-1'});
          await down('Shift'); await down('w');
          await advance(320);
          await expect({tip:'Wynn is set · Cross or pull up'});
          await until(s=>s.shot==='Layup',3000);
          await expect({canDunk:false});
          await key('Space'); await up('w'); await up('Shift');
          await until(s=>s.role==='rebound');
          await expect({score:'1-1',move:'Chase'});
        }
        await key('r');
      }
      async function jumper() {
        if (touch) await send('touchStart',await center('#shoot'));
        else await down('Space');
        await advance(496);
        check(await visible('#charge'),'No user shot meter at '+width);
        if (touch) await send('touchEnd');
        else await up('Space');
        await advance(48);
        await expect({phase:'shot'});
      }
      await finish('1x1');
      await jumper();
      await until(s=>s.score==='2-0');
      await until(s=>s.role==='defense');
      await expect({owner:'4',move:'Guard',shot:'Contest'});
      await fit();
      if (touch) {
        const guard=await center('#cross'),hands=await center('#shoot',2);
        await send('touchStart',guard);
        await send('touchStart',guard,hands);
      } else {
        await down('x');
        await down('Space');
      }
      await advance(160);
      await expect({guard:'true',handUp:'Up',owner:'4',phase:'live'});
      await until(s=>s.phase==='gather');
      check(!await visible('#charge'),'Opponent controls the user meter');
      if (touch) await send('touchEnd');
      else { await up('x'); await up('Space'); }
      await key('p');
      const saved=await read();
      await advance(640);
      await expect(saved);
      await click('#change-run');
      await expect({mode:'3x3',state:'ready'});
      await fit();
      await click('#quick-duel');
      await expect({mode:'1x1',score:'2-0',owner:'4',phase:'gather'});
      await until(s=>s.phase==='shot');
      await key('p');
      await click('#back-to-board');
      await t.locator('.board:not(#arena) #park').waitFor({state:'attached',...limit});
      await click('#math');
      check((await text('#explanation')).includes('54%'),'Missing break-even calculation');
      await key('Escape');
      await click('#reset');
      await click('#open-duel');
      await expect({state:'playing',mode:'1x1',owner:'4',score:'2-0',phase:'shot'});
      await key('r');
      await expect({state:'ready',score:'0-0',owner:'7'});
      if (touch) {
        const stick=await center('#stick');
        await send('touchStart',stick);
        await send('touchMove',{...stick,y:stick.y-52});
        await until(s=>s.shot==='Layup',1900);
        await expect({state:'playing',shot:'Layup'});
        await send('touchStart',{...stick,y:stick.y-52},await center('#shoot',2));
        await advance(48);
        await send('touchEnd');
        await until(s=>s.phase==='shot');
        check(!await visible('#charge'),'Meter on layup');
        await until(s=>s.score==='1-0');
      } else {
        await key('Space');
        await until(s=>s.role==='rebound');
        await expect({move:'Chase'});
        await until(s=>s.clear==='true' && s.owner==='4');
        await until(s=>s.clear==='false' && s.phase==='live');
        await key('p');
        check((await text('#match-panel tbody')).includes('0 / 1'),'Miss missing in box score');
      }
      if (map) {
        // Play all the way to a win using only normal game inputs.
        await key('r');
        for (let i=0;i<8;i++) {
          const result=await until(s=>s.state==='over' || s.owner==='7' && s.phase==='live',16000);
          if (result.state==='over') break;
          if (result.clear==='true') {
            await down('s'); await down('Shift');
            await until(s=>s.clear==='false');
            await up('Shift'); await up('s');
          }
          await jumper();
        }
        await expect({state:'over'});
        check(await text('#play-result')==='You win' && await text('#replay')==='Rematch','Wrong result');
        await click('#replay');
        await expect({state:'ready',score:'0-0'});
      }
      // Start 21 from the same court. Make a field goal and a free throw,
      // then visit the other game and the board in the middle of the trip.
      await key('r');
      await click('#quick-21');
      await expect({mode:'21',state:'ready',score:'0-0-0',owner:'7',free:'0'});
      check(t.url()===url('21'),'Missing 21 deep link');
      await fit();
      await finish('21');
      if (!touch) {
        await key('v');
        check(await text('#player-index')==='01 / 03','Missing third player');
        await key('ArrowLeft');
        check(await text('#last-name')==='Bell' && await visible('#roster.gold'),'Missing gold kit');
        await key('Escape');
      }
      await jumper();
      await until(s=>s.role==='free');
      await expect({score:'2-0-0',owner:'7',free:'1',phase:'live'});
      await fit();
      check(!await visible('#cross') && !await visible('#stick'),'Movement offered at the line');
      await key('x');
      await down('w'); await advance(320); await up('w');
      await expect({owner:'7',phase:'live',hand:'right',free:'1'});
      await jumper();
      await until(s=>s.free==='2' && s.role==='free');
      await click('#match-score');
      await expect({score:'3-0-0',state:'paused'});
      check(await visible('#free-heading') && await text('#match-panel tr[data-player="7"] td:nth-child(3)')==='1 / 1',
        'Free throws and field goals were combined');
      await click('#change-duel');
      await expect({mode:'1x1',state:'ready',score:'0-0'});
      await key('x');
      await advance(624);
      await key('p');
      await click('#change-21');
      await expect({mode:'21',phase:'live',score:'3-0-0',free:'2'});
      await key('p');
      await click('#back-to-board');
      await t.locator('.board:not(#arena) #park').waitFor({state:'attached',...limit});
      await click('#open-21');
      await expect({mode:'21',role:'free',score:'3-0-0',free:'2'});
      await jumper();
      await until(s=>s.free==='3' && s.role==='free');
      await jumper();
      await until(s=>s.free==='0' && s.phase==='live');
      await expect({score:'5-0-0',owner:'7',move:'Cross'});
      if (map) {
        // Finish a full game by taking the last point from inside.
        for (let i=0;i<12;i++) {
          await jumper();
          await until(s=>s.phase==='live');
        }
        await expect({score:'20-0-0',tip:'You need 1 · Step inside the arc'});
        await down('w'); await advance(400); await up('w');
        await expect({tip:'Your ball · 1 point'});
        await jumper();
        await until(s=>s.state==='over');
        await expect({score:'21-0-0'});
        check(await text('#play-result')==='You win' && await text('#replay')==='Rematch','21 result');
        await click('#replay');
        await expect({state:'ready',score:'0-0-0'});
      }
      // A missed free throw releases the defenders. Either can win the
      // race, depending on the exact steps through the live rebound.
      await key('r');
      await jumper();
      await until(s=>s.role==='free');
      if (touch) await send('touchStart',await center('#shoot'));
      else await down('Space');
      await advance(760);
      if (touch) await send('touchEnd');
      else await up('Space');
      await until(s=>s.role==='rebound');
      await expect({move:'Chase'});
      const {owner}=await until(s=>s.phase==='live' && s.clear==='true');
      check(['4','15'].includes(owner),'No opponent on the rebound');
      await expect({free:'0',role:'defense',shot:'Contest'});
      await fit();
      await until(s=>s.phase==='gather');
      check(!await visible('#charge'),'A computer opponent is using the human meter');
      await key('p');
      await click('#change-duel');
      await expect({mode:'1x1',score:'0-0',hand:'left',state:'playing'});
      await key('r');
      await click('#quick-21');
      await expect({score:'2-0-0',owner,phase:'gather',clear:'false'});
      await key('r');
      await expect({state:'ready',score:'0-0-0'});
      views.push(width);
    } finally { await context.close(); }
  }
  check(!errors.length,errors.join(', '));
  return {views,errors,offline};
}
