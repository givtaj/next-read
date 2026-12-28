// The corner radar and the playable overhead court share the same projection.
// Drawing units are metres, measured from the middle of the baseline.
const circle = Math.PI*2;
function disk(ctx,x,y,r,fill,line) {
  ctx.beginPath();
  ctx.arc(x,y,r,0,circle);
  if (fill) { ctx.fillStyle=fill; ctx.fill(); }
  if (line) { ctx.strokeStyle=line; ctx.stroke(); }
}

function lines(ctx,compact) {
  ctx.lineWidth = compact ? .09 : .049;
  ctx.strokeStyle = compact ? '#ddeeff9c' : '#d8efffcc';
  ctx.strokeRect(-7.56,0,15.12,12.2);
  ctx.strokeRect(-2.4,0,4.8,5.78);
  ctx.beginPath();
  ctx.moveTo(-6.48,0);
  const a=Math.acos(6.48/7);
  ctx.arc(0,1.66,7,Math.PI-a,a,true);
  ctx.lineTo(6.48,0);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0,5.78,1.8,0,Math.PI);
  ctx.stroke();
  ctx.setLineDash([.2,.15]);
  ctx.beginPath();
  ctx.arc(0,5.78,1.8,Math.PI,circle);
  ctx.stroke();
  ctx.setLineDash([]);
  if (!compact) {
    ctx.beginPath();
    ctx.arc(0,1.66,1.28,0,Math.PI);
    ctx.moveTo(-1.77,12.2);
    ctx.arc(0,12.2,1.77,Math.PI,circle);
    for (const x of [-2.4,2.4]) {
      for (const y of [2.05,3,4,5]) {
        ctx.moveTo(x,y);
        ctx.lineTo(x*1.07,y);
      }
    }
    ctx.stroke();
    ctx.fillStyle='#d9ecff';
    ctx.fillRect(-.93,1.18,1.86,.09);
    ctx.fillRect(-.08,1.27,.16,.18);
    ctx.lineWidth=.09;
  }
  disk(ctx,0,1.66,.25,'#14234288','#ff974c');
}

// Paint the pavement and lights once per size. Devices without a GPU
// only have to redraw the six moving players and the ball each frame.
function pavement(canvas,scale,cx,cy) {
  const bg=document.createElement('canvas');
  bg.width=canvas.width;
  bg.height=canvas.height;
  const ctx=bg.getContext('2d');
  ctx.setTransform(scale,0,0,scale,cx,cy);
  const fill=(style,pad=0)=>{
    ctx.fillStyle=style;
    ctx.fillRect(-7.56-pad,-pad,15.12+pad*2,12.2+pad*2);
  };
  const backdrop=ctx.createRadialGradient(0,6,3,0,6,15);
  backdrop.addColorStop(0,'#1b2b4d');
  backdrop.addColorStop(1,'#070d1d');
  ctx.fillStyle=backdrop;
  ctx.fillRect(-cx/scale,-cy/scale,bg.width/scale,bg.height/scale);
  fill('#080f1f',.36);
  const floor=ctx.createLinearGradient(-7,1,7,6);
  floor.addColorStop(0,'#155477');
  floor.addColorStop(.52,'#1e3455');
  floor.addColorStop(1,'#4e305e');
  fill(floor);
  const lane=ctx.createLinearGradient(0,0,0,5.78);
  lane.addColorStop(0,'#68293e');
  lane.addColorStop(1,'#ae4656');
  ctx.fillStyle=lane;
  ctx.fillRect(-2.4,0,4.8,5.78);
  for (const side of [-1,1]) {
    const x=side*7.56;
    const glow=ctx.createRadialGradient(x,2,0,x,2,6);
    glow.addColorStop(0,side>0 ? '#ff789a59' : '#5be3ff59');
    glow.addColorStop(1,'transparent');
    fill(glow);
    ctx.fillStyle=side>0 ? '#ec678b' : '#53cde8';
    ctx.fillRect(x+side*.19,0,.055,12.2);
  }
  ctx.fillStyle='#d9f4ff4a';
  ctx.font='italic 900 48px system-ui, sans-serif';
  ctx.textAlign='center';
  ctx.save();
  ctx.scale(.01,.01);
  ctx.fillText('SUNSET PARK',0,997);
  ctx.restore();
  lines(ctx,false);
  return bg;
}

function marker(ctx,p) {
  ctx.save();
  ctx.translate(p.x,-p.y);
  const home=(p.club ?? p.team)==='offense';
  const rim=p.violet ? '#edccff' : p.gold ? '#ffeaa1' : home ? '#94e8ff' : '#ffb49a';
  disk(ctx,.025,.08,.42,'#040c1c94');
  ctx.lineWidth=.045;
  disk(ctx,0,0,.39,p.violet ? '#7a32b8' : p.gold ? '#a26308' : home ? '#105fc0' : '#bc2346',rim);
  ctx.save();
  ctx.rotate(p.angle);
  ctx.fillStyle=rim;
  ctx.beginPath();
  ctx.moveTo(-.11,-.39);
  ctx.lineTo(0,-.55);
  ctx.lineTo(.11,-.39);
  ctx.fill();
  ctx.restore();
  ctx.scale(.01,.01);
  ctx.font='800 41px system-ui, sans-serif';
  ctx.textAlign='center';
  ctx.fillStyle='white';
  ctx.fillText(p.id,0,15);
  ctx.restore();
}

let background;
export function drawMap(canvas,game,viewport) {
  const ctx=canvas.getContext('2d');
  const w=canvas.width, h=canvas.height;
  const compact=!viewport;
  const ratio=compact ? 1 : w/viewport.width;
  const landscape=!compact && viewport.height<=500;
  const top=compact ? 0 : (landscape ? 55 : 84)*ratio;
  const bottom=compact ? 0 : (landscape ? 58 : viewport.width<=560 ? 154 : 92)*ratio;
  const scale=Math.min(w/16.8,Math.max(h*.58,h-top-bottom)/13.6);
  const cx=w/2, cy=(h+top-bottom)/2-6*scale;
  ctx.setTransform(1,0,0,1,0,0);
  if (compact) ctx.clearRect(0,0,w,h);
  else {
    if (background?.width!==w || background?.height!==h || background.scale!==scale || background.cy!==cy) {
      background={image:pavement(canvas,scale,cx,cy),width:w,height:h,scale,cy};
    }
    ctx.drawImage(background.image,0,0);
  }
  ctx.setTransform(scale,0,0,scale,cx,cy);
  if (compact) {
    ctx.fillStyle='#08152acf';
    ctx.fillRect(-7.56,0,15.12,12.2);
    ctx.fillStyle='#a4e7ff20';
    ctx.fillRect(-2.4,0,4.8,5.78);
    lines(ctx,true);
  }
  ctx.lineWidth=.08;
  for (const p of game.players) {
    if (p.id===(game.match?.human ?? game.owner)) disk(ctx,p.x,-p.y,.64,null,'#69ffcf');
    if (p.id===game.play?.id) disk(ctx,p.x,-p.y,.61,null,'#ffda87');
    if (compact) disk(ctx,p.x,-p.y,.36,p.violet ? '#cb8fff' : p.gold ? '#ffc847' :
      (p.club ?? p.team)==='offense' ? '#62b8ff' : '#ff5269','#ffffffb0');
    else marker(ctx,p);
  }
  const {x,y,z}=game.ball;
  if (!compact) {
    disk(ctx,x,-y+.11*z,.16,'#0608208c');
    ctx.lineWidth=.046;
  }
  disk(ctx,x,-y,.17+.03*z,'#ff9132','#fff');
  return p=>[(cx+p.x*scale)/ratio,(cy-p.y*scale)/ratio];
}
