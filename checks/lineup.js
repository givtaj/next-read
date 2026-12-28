// Run from the game URL or standalone HTML. Use real inputs for all
// changes, including returning to a live duel after a visit to 21.
async page=>{
  const home=page.url().split(/[?#]/)[0];
  const offline=home.startsWith('file:');
  const root=home+(offline ? '#' : '?')+'mode=1x1';
  const direct=root+'&player=22&opponent=32';
  const results=[],errors=[];
  const check=(ok,message)=>{ if (!ok) throw Error(message); };
  for (const [width,height,touch,map] of [[1366,768,false,false],[390,844,true,false],
      [568,320,true,false],[320,568,true,true]]) {
    const context=await page.context().browser().newContext({
      isMobile:touch,hasTouch:touch,deviceScaleFactor:1,viewport:{width,height},offline,
    });
    try {
      const t=await context.newPage();
      t.on('pageerror',err=>errors.push(String(err).slice(0,200)));
      t.on('response',res=>{if(res.status()>=400) errors.push(res.url().slice(0,120));});
      await t.addInitScript(map=>{
        window.AudioContext=undefined;
        if (map) {
          const proto=HTMLCanvasElement.prototype, get=proto.getContext;
          proto.getContext=function(name,...args) {
            return name==='webgl2' ? null : get.call(this,name,...args);
          };
        }
      },map);
      const time=new Date('2026-03-19T13:00:00Z');
      await t.clock.install({time});
      await t.clock.pauseAt(new Date(time.getTime()+200));
      const tick=async ms=>{
        while (ms>0) {
          const n=Math.min(128,ms);
          await t.clock.fastForward(n);
          ms-=n;
        }
      };
      const key=k=>t.keyboard.press(k);
      const options={timeout:15000};
      const use=s=>touch ? t.locator(s).tap(options) : t.locator(s).click(options);
      const visible=s=>t.locator(s).isVisible();
      const ready=()=>t.locator('#arena[data-state="ready"] #choose-duel').waitFor(options);
      const read=()=>t.locator('#arena').evaluate(a=>({
        ...a.dataset,score:[...a.querySelectorAll('#match-score b')].map(e=>e.textContent).join('-'),
        ids:[...a.querySelectorAll('#match-score [data-player]')].map(e=>e.dataset.player).join('-'),
        selected:[...a.querySelectorAll('#duel-picker [aria-pressed=true]')].map(e=>e.dataset.pick).join('-'),
        modal:a.querySelector('#duel-picker').open,
      }));
      async function expect(values) {
        const d=await read();
        for (const [k,v] of Object.entries(values)) {
          check(d[k]===v,'At '+width+' expected '+k+'='+v+' in '+JSON.stringify(d));
        }
      }
      const until=async predicate=>{
        for (let i=0;i<145;i++) {
          const d=await read();
          if (await predicate(d)) return d;
          await tick(128);
        }
        throw Error('Stopped at '+JSON.stringify(await read()));
      };
      await t.goto(root);
      await ready();
      await expect({mode:'1x1',owner:'7',ids:'7-4',score:'0-0',court:map?'map':'3d'});
      if (touch) await use('#choose-duel');
      else await key('m');
      await expect({selected:'7-4',modal:true});
      const issues=await t.locator('#duel-picker').evaluate((p,map)=>{
        const failures=[];
        if (p.scrollWidth>p.clientWidth+1 || p.scrollHeight>p.clientHeight+1) failures.push('overflow');
        if (p.querySelectorAll('canvas:not([hidden])').length!==(map ? 0 : 6)) failures.push('portraits');
        for (const b of p.querySelectorAll('button')) {
          const r=b.getBoundingClientRect();
          if (!b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))) failures.push(b.id || b.dataset.pick);
        }
        return failures;
      },map);
      check(!issues.length,'Picker at '+width+' '+issues.join(', '));
      await use('[data-pick="11"]');
      await use('[data-pick="15"]');
      await expect({selected:'11-15',owner:'7'});
      await key('w');
      await key('r');
      await expect({state:'ready',selected:'11-15',owner:'7'});
      if (touch) await use('#duel-close');
      else await key('Escape');
      await expect({modal:false,ids:'7-4',state:'ready'});
      check(t.url()===root,'Cancel changed URL');
      // Both players can be changed without a reload.
      await use('#choose-duel');
      if (touch) {
        await use('[data-pick="22"]');
        await use('[data-pick="32"]');
        await use('#duel-start');
      } else {
        await key('3'); await key('6'); await key('Enter');
      }
      await expect({modal:false,ids:'22-32',owner:'22',score:'0-0'});
      check(t.url()===direct,'Missing duel link '+t.url());
      await t.reload();
      await ready();
      await expect({ids:'22-32',owner:'22'});
      if (!map) {
        await key('v');
        check(await t.locator('#last-name').textContent()==='Ellis','Wrong portrait');
        await key('ArrowRight');
        check(await t.locator('#last-name').textContent()==='Vale','Wrong opponent');
        await key('Escape');
      }
      await use('#cross');
      await t.keyboard.down('Shift');
      await t.keyboard.down('w');
      await until(()=>visible('#windmill'));
      await use('#windmill');
      await t.keyboard.up('w');
      await t.keyboard.up('Shift');
      await tick(200);
      await expect({state:'playing',dunk:'Windmill',hand:'left',owner:'22'});
      await key('m');
      await expect({modal:false,state:'playing'});
      await until(d=>d.owner==='32');
      await expect({score:'1-0',role:'defense'});
      await use('#match-score');
      check((await t.locator('#play-detail').textContent()).includes('Ellis, #22'),'Wrong pause menu');
      check(!await visible('#next-duel'),'Match reset during pause');
      await use('#change-21');
      await expect({mode:'21',ids:'7-4-15',owner:'7',score:'0-0-0'});
      check(!t.url().includes('opponent=') && !await visible('#choose-duel'),'Duel leaked into 21');
      await use('#quick-duel');
      await expect({mode:'1x1',ids:'22-32',owner:'32',score:'1-0',role:'defense'});
      check(t.url()===direct,'Duel link lost on return');
      await key('r');
      await expect({owner:'22',score:'0-0',state:'ready'});
      if (map) {
        // Finish a different pairing. Cancelling a change leaves the result
        // intact. Rematch keeps the selected pair and clears the scores.
        await use('#choose-duel');
        await use('[data-pick="11"]');
        await use('[data-pick="15"]');
        await use('#duel-start');
        for (let i=0;i<9;i++) {
          const d=await until(d=>d.state==='over' || d.phase==='live' && d.owner==='11');
          if (d.state==='over') break;
          if (d.clear==='true') {
            await t.keyboard.down('s');
            await until(d=>d.clear==='false');
            await t.keyboard.up('s');
          }
          await t.keyboard.down('Space');
          await tick(496);
          await t.keyboard.up('Space');
        }
        await expect({state:'over',ids:'11-15'});
        await use('#next-duel');
        await use('#duel-close');
        await expect({state:'over'});
        await use('#replay');
        await expect({ids:'11-15',owner:'11',score:'0-0',state:'ready'});
      }
      // Simulate opening a bookmark in a new document. Navigating to
      // another fragment of the current file alone won't reload the game.
      await t.goto('about:blank');
      await t.goto(direct+'&view=matchup');
      await ready();
      await expect({selected:'22-32',modal:true});
      await key('ArrowRight');
      await key('ArrowDown');
      await key('ArrowRight');
      await expect({selected:'7-15',modal:true});
      await key('Enter');
      await expect({ids:'7-15',owner:'7',modal:false});
      check(t.url()===root+'&player=7&opponent=15','Choice did not update link');
      await t.goto('about:blank');
      await t.goto(root+'&player=4&opponent=22');
      await ready();
      await expect({ids:'7-4',owner:'7'});
      check(t.url()===root,'Invalid IDs survived navigation');
      results.push(width);
    } finally { await context.close(); }
  }
  check(!errors.length,errors.join(', '));
  return {offline,views:results,errors};
}
