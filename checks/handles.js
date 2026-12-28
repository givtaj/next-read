// Exercise player inputs through the actual page. Works at a site root
// or on the extracted offline game. Use Chrome for two-finger touch.
async page=>{
  const root=page.url().split(/[?#]/)[0];
  const offline=root.startsWith('file:');
  const url=mode=>root+(offline ? '#' : '?')+'mode='+mode;
  const results=[],errors=[];
  for (const [width,height,touch,map] of [[1366,768,false,false],[390,844,true,false],
      [568,320,true,false],[320,568,true,true]]) {
    const context=await page.context().browser().newContext({
      isMobile:touch,hasTouch:touch,deviceScaleFactor:1,viewport:{width,height},offline,
    });
    try {
      const t=await context.newPage();
      t.on('pageerror',e=>errors.push(String(e).slice(0,200)));
      t.on('response',r=>{if (r.status()>=400) errors.push(r.url().slice(0,140));});
      const check=(ok,message)=>{ if (!ok) throw Error(width+' '+message); };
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
      const limit={timeout:12000};
      const read=()=>t.locator('#arena').evaluate(a=>({
        ...a.dataset,made:a.querySelector('#made').textContent,
        menu:!a.querySelector('#game-menu').hidden,press:!a.querySelector('#charge').hidden,
        points:a.querySelector('#match-score [data-human] b')?.textContent,
      }));
      const tick=async ms=>{
        while (ms>0) {
          const n=Math.min(128,ms);
          await t.clock.fastForward(n);
          ms-=n;
        }
      };
      const until=async (ok,label,ms=6500,quantum=96)=>{
        for (let i=0;i<ms;i+=quantum) {
          const s=await read();
          if (ok(s)) return s;
          await tick(quantum);
        }
        throw Error(width+' '+label+' '+JSON.stringify(await read()));
      };
      const fit=async()=>{
        const problem=await t.evaluate(()=>{
          const visible=[...document.querySelectorAll('#game-overlay button,#stick')]
            .filter(b=>b.offsetWidth && b.offsetHeight && !b.closest('[inert]'));
          const name=b=>b.id || b.dataset.move || b.innerText;
          for (const [i,b] of visible.entries()) {
            const r=b.getBoundingClientRect();
            const top=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
            if (!b.contains(top) || r.left<-.1 || r.right>innerWidth+.1 || r.top<-.1 || r.bottom>innerHeight+.1) {
              return name(b)+' unreachable';
            }
            for (const other of visible.slice(i+1)) {
              const q=other.getBoundingClientRect();
              if (Math.min(q.right,r.right)>Math.max(q.left,r.left)+1 &&
                  Math.min(q.bottom,r.bottom)>Math.max(q.top,r.top)+1) {
                return name(b)+' collides with '+name(other);
              }
            }
          }
        });
        check(!problem,problem);
      };
      const enter=async mode=>{
        // File bookmarks differ only by a hash. Start from a fresh
        // document, just as when the offline file is opened again.
        if (offline && t.url()!=='about:blank') await t.goto('about:blank');
        await t.goto(url(mode));
        await t.locator('#arena[open][data-state="ready"] #handles').waitFor(limit);
        check((await read()).mode===mode.split('&')[0],'wrong game');
        check((await read()).court===(map?'map':'3d'),'wrong court');
        await fit();
      };
      const cdp=touch ? await context.newCDPSession(t) : null;
      const fingers=new Map();
      const fingerEvent=(type)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:[...fingers.values()]});
      async function down(selector,key,id=1) {
        if (!touch) return t.keyboard.down(key);
        const box=await t.locator(selector).boundingBox();
        check(box,'no target at '+selector);
        fingers.set(id,{id,x:box.x+box.width/2,y:box.y+box.height/2});
        await fingerEvent('touchStart');
      }
      async function up(key,id=1) {
        if (!touch) return t.keyboard.up(key);
        fingers.delete(id);
        await fingerEvent('touchEnd');
      }
      async function tap(selector,key,id=1) {
        await down(selector,key,id);
        await up(key,id);
      }
      const move=(kind,key,id)=>tap('#handles [data-move="'+kind+'"]',key,id);
      const free=()=>until(s=>s.phase==='live' && !s.move && !s.queued,'move recovery',1800,64);
      await enter('3x3');
      await down('#stick','w');
      if (touch) {
        fingers.get(1).y-=31;
        await fingerEvent('touchMove');
      }
      await tick(128);
      await move('hesi','u',2);
      await tick(48);
      check((await read()).move==='hesi','lost two-thumb hesitation');
      await up('w');
      for (let i=0;i<30 && !await t.locator('button[data-move="wrap"]').isEnabled();i++) await tick(32);
      await move('wrap','l');
      await tick(32);
      check((await read()).queued==='wrap','did not queue a return move');
      await until(s=>s.move==='wrap','transition to wrap',1100,48);
      await tick(208);
      await down('#shoot','Space');
      await tick(336);
      check((await read()).press,'shot meter missing during wrap');
      await tick(160);
      await up('Space');
      await until(s=>s.phase==='live' && s.made==='1 / 1','green shot out of wrap');
      check((await read()).hand==='left','wrap changed to wrong hand');
      for (const [kind,key,hand] of [['inout','i','left'],['snatch','o','right']]) {
        await move(kind,key);
        await tick(48);
        check((await read()).move===kind,kind+' did not start');
        check((await free()).hand===hand,kind+' changed to wrong hand');
        await tick(192);
      }
      await tap('#cross','x');
      await tick(112);
      await tap('#cross','x');
      await tick(48);
      check((await read()).move==='double','double cross missing');
      check((await free()).hand==='right','second bounce failed');
      await tick(176);
      await move('legs','y');
      await tick(64);
      check((await read()).move==='legs','between-the-legs move missing');
      check((await free()).hand==='left','leg switch did not change hands');
      await fit();
      await down('#shoot','Space');
      await tick(269);
      await up('Space');
      await until(s=>s.box==='open','practice box out');
      await down('#box-out','b');
      await until(s=>['boxing','sealed'].includes(s.box),'practice did not box out');
      await fit();
      await up('b');
      const resumed=await until(s=>s.phase==='live' && s.made==='1 / 2','lost practice return');
      check(!resumed.menu && resumed.state==='playing','3×3 interruption');
      await t.keyboard.press('p');
      await t.locator('#controls-tab').click(limit);
      check((await t.locator('#run-controls').textContent()).includes('Wrap'),'instructions missing');
      await t.keyboard.press('r');
      check((await read()).made==='0 / 0','reset failed');

      // Defend Bell, follow the ball off the rim, seal him and clear it.
      await enter('1x1&player=7&opponent=15');
      await down('#shoot','Space');
      await tick(496);
      await up('Space');
      const checking=await until(s=>s.owner==='15' && s.phase==='live','Bell check');
      check(checking.points==='2','opening score');
      check(!await t.locator('#handles').isVisible(),'dribble controls during defense');
      await down('#cross','x');
      await until(s=>s.phase==='gather','Bell pull-up',4500,48);
      await down('#shoot','Space',2);
      await until(s=>s.role==='rebound','missed contest',1900,48);
      await up('Space',2);
      await up('x');
      await down('#box-out','b');
      await until(s=>s.box==='sealed','no seal',2300,32);
      await fit();
      await up('b');
      await until(s=>s.phase==='live' && s.owner==='7' && s.clear==='true','no defensive rebound');
      check(await t.locator('#shoot').isDisabled(),'shot before clearing');
      await t.keyboard.press('r');
      const reset=await read();
      check(!reset.box && !reset.move && reset.state==='ready' && reset.points==='0','stale input after restart');
      results.push({width,touch,box:true,practice:resumed.made});
    } finally { await context.close(); }
  }
  if (errors.length) throw Error(errors.join(', '));
  return {offline,results,errors};
}
