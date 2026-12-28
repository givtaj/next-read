// Open the optional guide directly and from Pause. A scrub or a move
// shortcut must never step the game underneath it.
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
      const limit={timeout:15000};
      const guide=t.locator('#move-guide'),bar=t.locator('#move-scrub');
      const value=async()=>Number(await bar.inputValue());
      const chapter=()=>guide.getAttribute('data-chapter');
      const playing=async()=>await guide.getAttribute('data-playing')==='true';
      const tap=selector=>touch ? t.locator(selector).tap(limit) : t.locator(selector).click(limit);
      const scene=()=>t.locator('#arena').evaluate(a=>({
        ...a.dataset,tally:a.querySelector('#made').textContent,
        score:a.querySelector('#match-score').textContent.trim(),
        overlay:a.querySelector('#game-overlay').hidden,
      }));
      async function open(path) {
        // A hash change alone keeps the active possession on file URLs.
        if (offline && t.url()!=='about:blank') await t.goto('about:blank');
        await t.goto(url(path));
        await t.locator('#arena[open][data-court]').waitFor(limit);
        check((await scene()).mode===path.split('&')[0],'wrong game');
      }
      async function guideFit() {
        await guide.waitFor(limit);
        const problem=await guide.evaluate(panel=>{
          const targets=[...panel.querySelectorAll('button,select,input')];
          for (const b of [...targets,...panel.querySelectorAll('.moves-head,#move-note,.move-line')]) {
            const r=b.getBoundingClientRect();
            if (r.x<-.5 || r.y<-.5 || r.right>innerWidth+.5 || r.bottom>innerHeight+.5 ||
                b.scrollWidth>b.clientWidth+1 && b.tagName!=='SELECT') return b.id || b.className;
            if (targets.includes(b) && !b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))) {
              return b.id+' blocked';
            }
          }
        });
        check(!problem,'guide fit '+problem);
      }
      await open('1x1&player=7&opponent=15&view=moves');
      await guideFit();
      check((await scene()).court===(map?'map':'3d'),'renderer');
      check(await chapter()==='hesi' && await playing(),'no opening chapter');
      await t.clock.fastForward(98);
      check(await value()>0,'guide did not advance');
      await tap('#move-toggle');
      check(!await playing(),'pause');
      const held=await value();
      await t.clock.fastForward(500);
      check(await value()===held,'pause drift');
      await tap('#move-next');
      check(await chapter()==='legs' && await playing(),'skip ahead');
      await tap('#move-prev');
      check(await chapter()==='hesi','go back');
      await tap('#move-speed');
      check((await t.locator('#move-speed').innerText())==='1×','full speed');
      await tap('#move-speed');
      check((await t.locator('#move-speed').innerText())==='0.25×','slow motion');
      await t.keyboard.press('b');
      check(await chapter()==='box','box shortcut');
      await t.keyboard.press('ArrowRight');
      check(await chapter()==='clear','right arrow');
      await t.keyboard.press('ArrowLeft');
      check(await chapter()==='box','left arrow');
      const names=['hesi','legs','inout','wrap','snatch','guard','box','clear','double','windmill'];
      for (const [i,name] of names.entries()) {
        await t.locator('#move-list').selectOption(String(i),limit);
        check(await chapter()===name,'wrong chapter '+name);
        check(t.url().includes('chapter='+name),'missing bookmark for '+name);
        await guideFit();
      }
      if (width===390) {
        await t.setViewportSize({width:844,height:390});
        await t.clock.fastForward(64);
        await guideFit();
        await t.setViewportSize({width,height});
        await t.clock.fastForward(64);
      }
      await bar.evaluate(b=>{b.value=String(Number(b.max)-1);b.dispatchEvent(new Event('input'));});
      check(!await playing(),'scrub did not pause');
      await tap('#move-toggle');
      await t.clock.fastForward(110);
      check(!await playing() && await value()===Number(await bar.getAttribute('max')),'end of guide');
      await tap('#move-toggle');
      check(await chapter()==='hesi' && await playing(),'replay');
      await tap('#leave-moves');
      const ready=await scene();
      check(ready.state==='ready' && !ready.overlay && !t.url().includes('view=moves') &&
        t.url().includes('opponent=15') && ready.owner==='7','lost matchup');
      await t.keyboard.down('Space');
      for (const ms of [125,125,125,121]) await t.clock.fastForward(ms);
      await t.keyboard.up('Space');
      for (let n=0;n<27 && (await scene()).owner!=='15';n++) await t.clock.fastForward(120);
      await t.keyboard.press('p');
      const match=await scene();
      check(match.state==='paused' && match.owner==='15' && match.score.includes('2'),'no lead');
      await tap('#open-moves');
      await guideFit();
      await t.keyboard.press('y');
      await t.clock.fastForward(74);
      await t.keyboard.press('Escape');
      const restart=await scene();
      check(restart.state==='playing' && restart.owner==='15' && restart.score===match.score,'lost score');
      await open('3x3');
      await t.keyboard.press('y');
      await t.clock.fastForward(120);
      await t.keyboard.press('p');
      const saved=await scene();
      check(saved.move==='legs' && saved.state==='paused','no live move');
      await tap('#open-moves');
      await t.keyboard.press('l');
      await t.keyboard.press('r');
      await t.clock.fastForward(5000);
      check(await chapter()==='wrap' && (await scene()).state==='moves','game input leaked');
      await tap('#leave-moves');
      const resumed=await scene();
      check(resumed.state==='playing' && resumed.move===saved.move && resumed.hand===saved.hand &&
        resumed.tally===saved.tally && !resumed.play,'practice changed');
      for (let n=0;n<6;n++) await t.clock.fastForward(116);
      check((await scene()).hand==='left' && !await guide.isVisible(),'did not finish the switch');
      const bookmark=touch ? 'box' : 'double';
      await open('3x3&view=moves&chapter='+bookmark);
      await guideFit();
      check(await chapter()===bookmark && await value()>0,'wrong bookmarked chapter');
      // Scrub to the close-up where the advice changes, and make sure
      // the longer tip still fits above the phone controls.
      const offset=bookmark==='box' ? 192 : 156;
      await bar.evaluate((el,n)=>{el.value=n;el.dispatchEvent(new Event('input'));},await value()+offset);
      await guideFit();
      const tip=await t.locator('#move-note').innerText();
      check(tip.includes(touch ? 'rebound' : 'shoulder'),'wrong tip for '+bookmark);
      await tap('#leave-moves');
      check((await scene()).state==='ready' && !t.url().includes('chapter='),'chapter leaked');
      if (!touch) {
        await open('3x3&view=moves&chapter=unknown');
        check(await chapter()==='hesi' && !t.url().includes('chapter='),'invalid bookmark');
      }
      results.push({width,touch,chapters:names.length,resumed:true,bookmark});
    } finally { await context.close(); }
  }
  if (errors.length) throw Error(errors.join(', '));
  return {offline,results,errors};
}
