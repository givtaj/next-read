// Run from the site root or a standalone file using Playwright in Chrome.
// Only the page clock is controlled. Inputs, camera and rendering are live.
async page=>{
  const home=page.url().split(/[?#]/)[0];
  const offline=home.startsWith('file:');
  const check=(ok,message)=>{ if (!ok) throw Error(message); };
  const errors=[],results=[];
  for (const [width,height,touch] of [[1366,768,false],[390,844,true],[568,320,true]]) {
    const context=await page.context().browser().newContext({
      isMobile:touch,hasTouch:touch,deviceScaleFactor:1,viewport:{width,height},offline,
    });
    try {
      const t=await context.newPage();
      t.on('pageerror',err=>errors.push(String(err).slice(0,200)));
      t.on('response',res=>{if (res.status()>=400) errors.push(res.url().slice(0,100));});
      await t.addInitScript(()=>{ window.AudioContext=undefined; });
      const time=new Date('2026-04-04T19:00:00Z');
      await t.clock.install({time});
      await t.clock.pauseAt(new Date(time.getTime()+200));
      const tick=n=>t.clock.runFor(n*16);
      const key=k=>t.keyboard.press(k);
      const limit={timeout:9000};
      const use=sel=>touch ? t.locator(sel).tap(limit) : t.locator(sel).click(limit);
      const visible=sel=>t.locator(sel).isVisible();
      const state=async expected=>{
        const current=await t.locator('#arena').evaluate(el=>({
          ...el.dataset,score:el.querySelector('#made').textContent,menu:!el.querySelector('#game-menu').hidden,
        }));
        for (const [k,v] of Object.entries(expected)) {
          check(current[k]===v,'Expected '+k+'='+v+' at '+width+' in '+JSON.stringify(current));
        }
      };
      const layout=async()=>{
        const issue=await t.evaluate(()=>{
          const controls=Array.from(document.querySelectorAll('#arena button,#stick'))
            .filter(b=>b.offsetWidth && b.offsetHeight && !b.disabled && !b.closest('[inert]'));
          for (const [i,b] of controls.entries()) {
            const r=b.getBoundingClientRect();
            const top=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
            if (!b.contains(top) || r.x<0 || r.y<0 || r.right>innerWidth+.5 || r.bottom>innerHeight+.5) {
              return b.id+' inaccessible';
            }
            for (const other of controls.slice(i+1)) {
              const q=other.getBoundingClientRect();
              if (Math.min(r.right,q.right)>Math.max(r.left,q.left)+1 &&
                  Math.min(r.bottom,q.bottom)>Math.max(r.top,q.top)+1) {
                return b.id+' overlaps '+other.id;
              }
            }
          }
        });
        check(!issue,width+' '+issue);
      };
      await t.goto(home);
      await t.locator('#arena[open][data-state="ready"] #shoot').waitFor(limit);
      await state({mode:'3x3',court:'3d',owner:'7',dunk:'',score:'0 / 0'});
      await key('j');
      await tick(3);
      await state({state:'ready',phase:'live'});
      check(await visible('#screen') && !await visible('#windmill'),'Arc controls');
      await layout();
      await use('#quick-dunks');
      await tick(2);
      check(await visible('#windmill') && await visible('#tomahawk') && !await visible('#cut'),'Dunk controls');
      check(await visible('#dunk-lineup'),'Missing finisher selection');
      await layout();
      if (!touch) {
        for (const [keycap,id] of [['2','11'],['1','7'],['3','22']]) {
          await key(keycap);
          await state({owner:id,phase:'live',state:'ready'});
          check(await visible('#dunk-lineup [data-player="'+id+'"][aria-pressed=true]'),'Selection state');
        }
      } else await use('#dunk-lineup [data-player="22"]');
      await state({owner:'22',score:'0 / 0'});
      check(t.url().includes('finisher=22'),'Missing direct link');
      if (touch) await use('#tomahawk');
      else await key('k');
      await tick(24);
      await state({state:'playing',phase:'gather',dunk:'Tomahawk',hand:'right',menu:false});
      check(!await visible('#charge') && !await visible('#dunk-lineup'),'Meter or lineup during takeoff');
      if (!touch) {
        await key('f');
        await tick(75);
        await state({state:'photo',phase:'gather',score:'0 / 0'});
        await use('#back-to-game');
        await key('p');
        await state({state:'paused',phase:'gather'});
        await use('#change-run');
        await state({mode:'play',state:'ready'});
        check(!await visible('#quick-dunks'),'Practice selector leaked into timed play');
        await use('#quick-run');
        await state({mode:'3x3',owner:'22',dunk:'Tomahawk',phase:'gather',state:'playing'});
      }
      await tick(202);
      await state({state:'playing',phase:'live',dunk:'',score:'1 / 1',menu:false,owner:'22'});
      if (touch) await use('#cross');
      else await key('x');
      await tick(32);
      await state({hand:'left'});
      if (touch) await use('#windmill');
      else await key('j');
      await tick(25);
      await state({phase:'gather',dunk:'Windmill',hand:'left',menu:false});
      await tick(199);
      await state({state:'playing',phase:'live',owner:'22',score:'2 / 2',menu:false});
      await use('#run-score');
      check((await t.locator('#last-shot').textContent()).endsWith('Windmill'),'Shot chart label');
      await use('#replay');
      await state({owner:'22',score:'0 / 0',state:'ready'});
      await use('#quick-dunks');
      check(!t.url().includes('finisher=') && await visible('#screen'),'Return to the arc');
      if (!touch) {
        await key('v');
        await use('#next-player');
        await use('#roster-dunk');
        await state({state:'ready',owner:'11'});
        await key('r');
        await state({state:'ready',owner:'11',score:'0 / 0'});
        await key('v');
        await use('#next-player');
        await use('#next-player');
        check(!await visible('#roster-dunk'),'A defender cannot start on offense');
        await use('#back-to-game');
        await t.reload();
        await t.locator('#arena[open][data-owner="11"] #windmill').waitFor(limit);
      }
      results.push(width+'×'+height);
    } finally { await context.close(); }
  }
  check(!errors.length,errors.join(', '));
  return {offline,screens:results,dunks:['Tomahawk','Windmill'],returned:'2 / 2'};
}
