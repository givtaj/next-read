async page=>{
  const check=(ok,message)=>{ if (!ok) throw Error(message); };
  const errors=[];
  const views=[];
  for (const [width,height,touch] of [[1366,768,false],[390,844,true],[812,375,true],[320,657,true]]) {
    const context=await page.context().browser().newContext({
      viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1
    });
    try {
      const t=await context.newPage();
      t.on('pageerror',error=>errors.push(String(error)));
      const start=new Date('2026-01-02T18:19:00Z');
      await t.clock.install({time:start});
      await t.clock.pauseAt(new Date(start.getTime()+200));
      await t.addInitScript(()=>{ window.AudioContext=undefined; });
      const tick=count=>t.clock.runFor(16*count);
      const key=k=>t.keyboard.press(k);
      const read=()=>t.locator('#arena').evaluate(a=>({
        ...a.dataset,tally:a.querySelector('#made').textContent,
        tag:a.querySelector('.dish[data-call]')?.dataset.call,
        menu:!a.querySelector('#game-menu').hidden
      }));
      async function expect(want) {
        const got=await read();
        for (const [k,v] of Object.entries(want)) {
          check(got[k]===v,width+' expected '+k+'='+v+', saw '+JSON.stringify(got));
        }
      }
      async function tap(selector) {
        const box=await t.locator(selector).boundingBox();
        check(box,'Unavailable '+selector);
        await t.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
      }
      async function fit() {
        const boxes=await t.evaluate(()=>[...document.querySelectorAll(
          '#screen,#cut,#cross,#shoot,.dish,#stick,#run-score,.game-tools,#ready-tools,#game-guide'
        )].map(el=>{
          const {x,y,width:w,height:h}=el.getBoundingClientRect();
          return {x,y:y-(el.dataset.call ? 17 : 0),r:x+w,b:y+h,w,h,id:el.id||el.textContent.trim()};
        }).filter(el=>el.w));
        for (const [i,a] of boxes.entries()) {
          check(a.x>=0 && a.r<=width+.01 && a.y>=0 && a.b<=height+.01,'Clipped '+a.id+' at '+width);
          for (const b of boxes.slice(i+1)) {
            check(a.x>=b.r-.1 || a.r<=b.x+.1 || a.y>=b.b-.1 || a.b<=b.y+.1,
              width+' overlap '+a.id+' and '+b.id);
          }
        }
      }
      await t.goto('http://127.0.0.1:4173/?mode=3x3');
      await t.locator('#arena[data-mode="3x3"][data-state="ready"] #game-camera').waitFor({timeout:8000});
      await key('r');
      await tick(8);
      await fit();
      await expect({state:'ready',play:'',owner:'7',tally:'0 / 0'});
      if (!touch) {
        await key('z');
        await tick(118);
        await expect({state:'playing',play:'screen',mate:'22',tag:'Set'});
        await fit();
        await t.keyboard.down('Shift');
        await t.keyboard.down('d');
        await tick(24);
        await t.keyboard.up('d');
        await t.keyboard.down('w');
        await tick(57);
        await t.keyboard.up('w');
        await t.keyboard.up('Shift');
        await tick(4);
        await expect({play:'roll',tag:'Roll',mate:'22'});
        await fit();
        await key('e');
        await tick(3);
        await expect({phase:'pass'});
        await t.keyboard.down('Space');
        for (let j=0;j<50 && (await read()).phase==='pass';j++) await tick(2);
        await tick(5);
        await expect({phase:'gather',owner:'22',play:''});
        check(await t.locator('#shoot strong').innerText()==='Layup','Catch outside layup range');
        check(await t.locator('#shoot small').textContent()==='Release','Missing layup release cue');
        await t.keyboard.up('Space');
        await tick(27);
        await expect({phase:'shot',menu:false});
        await tick(184);
        await expect({phase:'live',state:'playing',owner:'22',menu:false,tally:'1 / 1'});
        await key('h');
        check(await t.locator('#team-calls').isHidden(),'Calls left visible with a hidden HUD');
        await key('h');
        await key('r');
        await tick(6);
        await key('z');
        await tick(45);
        await key('b');
        await tick(3);
        await expect({play:'slip',tag:'Slip'});
        await key('z');
        await tick(3);
        await expect({play:'',state:'playing'});
        await key('p');
        await expect({state:'paused',menu:true});
        await key('p');
        await tick(6);
        await expect({state:'playing',menu:false});
        await key('r');
        await tick(6);
        await t.keyboard.down('Shift');
        await t.keyboard.down('w');
        await tick(50);
        await t.keyboard.up('w');
        await t.keyboard.up('Shift');
        await expect({state:'playing',play:'',owner:'7'});
        const open=t.locator('.dish.available[data-target="22"]');
        check(await open.isVisible(),'Missing open corner on the drive');
        check(await open.locator('kbd').textContent()==='E','Wrong pass key over the open wing');
        await fit();
        await key('e');
        await tick(3);
        await expect({phase:'pass'});
        await tick(83);
        await expect({state:'playing',phase:'live',owner:'22',tally:'0 / 0',menu:false});
        await t.goto('http://127.0.0.1:4173/?mode=play');
        await t.locator('#arena[data-state="ready"]').waitFor({timeout:8000});
        await key('z');
        await key('b');
        await tick(4);
        await expect({mode:'play',state:'ready',play:''});
        check(await t.locator('#team-calls').isHidden(),'Calls visible in a timed attempt');
      } else {
        await tap('#screen');
        await tick(57);
        await expect({play:'approach',tag:'Pick',state:'playing'});
        await fit();
        await tick(64);
        await expect({play:'screen',mate:'22',tag:'Set'});
        await fit();
        await tap('#cut');
        await tick(7);
        await expect({play:'roll',tag:'Roll'});
        await tap('#screen');
        await tick(4);
        await expect({play:''});
        await key('r');
        await tick(5);
        await tap('#cut');
        await tick(64);
        await expect({play:'backdoor',mate:'22',tag:'Cut'});
        await fit();
        await tick(24);
        await expect({tag:'Seal'});
        await fit();
        await tap('.dish[data-target="22"]');
        await tick(3);
        await expect({phase:'pass'});
        await tick(91);
        await expect({phase:'live',owner:'22',menu:false,state:'playing',tally:'0 / 0'});
        await fit();
      }
      views.push(width);
    } finally { await context.close(); }
  }
  check(!errors.length,errors.join(', '));
  return {views,errors};
}
