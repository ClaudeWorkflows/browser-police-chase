// The map: a round one for the corner of the screen and the whole city for the map screen.
// Streets and houses are the real ones from the world, seen from above.
import {tr,N,DS,W} from './world.js';
const TAU=Math.PI*2,cl=(x,a,b)=>Math.min(b,Math.max(a,x));
const AMBER='#ffb21f',RED='255,58,44',BLUE='74,140,255';

export class CityMap{
  constructor(blocks=[],lamps=[]){
    const road=this.road=new Path2D();this.box=[1e9,1e9,-1e9,-1e9];
    for(let i=0;i<=N;i+=2){const k=W(i),x=tr.x[k],z=tr.z[k];i?road.lineTo(x,z):road.moveTo(x,z);const b=this.box;b[0]=Math.min(b[0],x);b[1]=Math.min(b[1],z);b[2]=Math.max(b[2],x);b[3]=Math.max(b[3],z)}road.closePath();
    // houses in tiles, so the small map only draws the ones close by
    this.tiles=new Map();this.all=new Path2D();
    for(const b of blocks){const c=Math.cos(b.ry),s=Math.sin(b.ry),w=b.w/2,d=b.d/2,q=[[-w,-d],[w,-d],[w,d],[-w,d]].map(([u,v])=>[b.x+c*u+s*v,b.z-s*u+c*v]);
      const k=Math.floor(b.x/200)+','+Math.floor(b.z/200);let p=this.tiles.get(k);if(!p)this.tiles.set(k,p=new Path2D());for(const t of[p,this.all]){q.forEach((v,i)=>i?t.lineTo(...v):t.moveTo(...v));t.closePath()}}
    this.lamps=lamps.map(l=>[l.hx,l.hz])}
  // the road in front of the car
  ahead(g,s,m){g.beginPath();for(let k=0;k<=m/DS;k+=3){const i=W(s.i+k);k?g.lineTo(tr.x[i],tr.z[i]):g.moveTo(s.x,s.z)}}
  car(g,k){g.beginPath();g.moveTo(0,-11*k);g.lineTo(8*k,9*k);g.lineTo(0,5*k);g.lineTo(-8*k,9*k);g.closePath()}
  cop(g,x,y,rot,q,t,k,edge){const f=(t*2.6)%1<.5,c=q.dead?'140,150,162':f?RED:BLUE;g.save();g.translate(x,y);
    if(!q.dead){g.fillStyle=`rgba(${c},.28)`;g.beginPath();g.arc(0,0,13*k,0,TAU);g.fill()}
    g.fillStyle=`rgb(${c})`;g.strokeStyle='#fff';g.lineWidth=1.6*k;g.rotate(rot);g.beginPath();if(edge){g.moveTo(0,-9*k);g.lineTo(7*k,5*k);g.lineTo(-7*k,5*k);g.closePath()}else g.arc(0,0,(q.dead?4:6)*k,0,TAU);g.fill();if(!q.dead)g.stroke();g.restore()}
  block(g,x,y,k){g.save();g.translate(x,y);g.fillStyle='#0b0e14';g.strokeStyle=AMBER;g.lineWidth=2*k;g.beginPath();g.rect(-10*k,-6*k,20*k,12*k);g.fill();g.stroke();g.lineWidth=2.6*k;g.beginPath();for(const u of[-6,0,6]){g.moveTo((u-2.5)*k,4*k);g.lineTo((u+2.500)*k,-4*k)}g.stroke();g.restore()}

  // round map; S: size, s: the same state the rest of the screen gets
  mini(g,S,s,north,far){const c=S/2,R=c-9,turn=north?0:s.yaw,cy=north?c:c+R*.30,z=(far?.27:.42)-cl(s.speed/1500,0,far?.07:.13),cs=Math.cos(turn),sn=Math.sin(turn);
    const at=(x,y)=>{const a=(x-s.x)*z,b=(y-s.z)*z;return[c+a*cs-b*sn,cy+a*sn+b*cs]};
    g.clearRect(0,0,S,S);g.save();g.beginPath();g.arc(c,c,R,0,TAU);g.fillStyle='rgba(8,12,19,.80)';g.fill();g.clip();
    g.save();g.translate(c,cy);g.rotate(turn);g.scale(z,z);g.translate(-s.x,-s.z);g.lineJoin=g.lineCap='round';
    g.fillStyle='rgba(128,152,190,.30)';const q=(R*1.4)/z,x0=Math.floor((s.x-q)/200),x1=Math.floor((s.x+q)/200),y0=Math.floor((s.z-q)/200),y1=Math.floor((s.z+q)/200);for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){const p=this.tiles.get(x+','+y);p&&g.fill(p)}
    g.strokeStyle='#05070b';g.lineWidth=24;g.stroke(this.road);g.strokeStyle='#56637a';g.lineWidth=17;g.stroke(this.road);
    this.ahead(g,s,420);g.strokeStyle='#e9f1ff';g.lineWidth=17;g.stroke();g.restore();
    // what you look at
    const u=north?-s.yaw:0;g.save();g.translate(c,cy);g.rotate(u);const v=g.createRadialGradient(0,0,6,0,0,84);v.addColorStop(0,'rgba(255,178,31,.42)');v.addColorStop(1,'rgba(255,178,31,0)');g.fillStyle=v;g.beginPath();g.moveTo(0,0);g.arc(0,0,84,-Math.PI/2-.42,-Math.PI/2+.42);g.fill();g.restore();
    const rim=(x,y,m)=>{const dx=x-c,dy=y-c,d=Math.hypot(dx,dy);return d>R-m?[c+dx/d*(R-m),c+dy/d*(R-m),1,Math.atan2(dx,-dy)]:[x,y,0,0]};
    if(s.block){const[x,y,o]=rim(...at(s.block.x,s.block.z),14);if(!o||s.block.dist<900)this.block(g,x,y,1)}
    for(const p of s.cops){if(!p.chase)continue;const[x,y,o,a]=rim(...at(p.x,p.z),13);if(o&&p.dead)continue;this.cop(g,x,y,a,p,s.t,1,o)}
    g.save();g.translate(c,cy);g.rotate(u);this.car(g,1.15);g.fillStyle='#fff';g.strokeStyle='#0b0e14';g.lineWidth=3;g.stroke();g.fill();g.restore();g.restore();
    // rim and north
    g.lineWidth=3;g.strokeStyle='rgba(255,255,255,.26)';g.beginPath();g.arc(c,c,R,0,TAU);g.stroke();
    if(s.hunt){g.strokeStyle=(s.t*2.6)%1<.5?`rgba(${RED},.9)`:`rgba(${BLUE},.9)`;g.beginPath();g.arc(c,c,R,-Math.PI*.80,-Math.PI*.20);g.stroke()}
    const nx=c+Math.sin(turn)*R,ny=c-Math.cos(turn)*R;g.fillStyle='#0b0e14';g.beginPath();g.arc(nx,ny,8.5,0,TAU);g.fill();g.fillStyle='#fff';g.font='800 12px BC,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('N',nx,ny+.5)}

  // the whole city, fitted into a canvas that is w x h; on a wide screen it lies on its side to use the room
  full(g,w,h,s){const b=this.box,p=Math.min(w,h)*.09,lie=w>h*1.15,bw=b[2]-b[0],bh=b[3]-b[1],z=Math.min((w-p*2)/(lie?bh:bw),(h-p*2)/(lie?bw:bh)),mx=(b[0]+b[2])/2*z,my=(b[1]+b[3])/2*z,ox=w/2-(lie?my:mx),oy=h/2+(lie?mx:-my),tn=lie?-Math.PI/2:0,k=cl(Math.min(w,h)/560,.75,1.4),at=(x,y)=>lie?[ox+y*z,oy-x*z]:[ox+x*z,oy+y*z];
    g.clearRect(0,0,w,h);
    // a quiet grid, 200 m to a square
    g.strokeStyle='rgba(255,255,255,.055)';g.lineWidth=1;g.beginPath();for(let x=ox%(200*z);x<w;x+=200*z){g.moveTo(x,0);g.lineTo(x,h)}for(let y=oy%(200*z);y<h;y+=200*z){g.moveTo(0,y);g.lineTo(w,y)}g.stroke();
    g.save();g.translate(ox,oy);g.rotate(tn);g.scale(z,z);g.lineJoin=g.lineCap='round';g.fillStyle='rgba(128,152,190,.38)';g.fill(this.all);
    const px=1/z;g.strokeStyle='#05070b';g.lineWidth=Math.max(26,11*k*px);g.stroke(this.road);g.strokeStyle='#8d9bb3';g.lineWidth=Math.max(17,6.5*k*px);g.stroke(this.road);
    if(s.play){this.ahead(g,s,s.block?Math.max(60,s.block.dist):500);g.strokeStyle='#fff';g.lineWidth=Math.max(17,6.5*k*px);g.stroke()}
    g.fillStyle='rgba(255,196,110,.75)';for(const l of this.lamps){g.beginPath();g.arc(l[0],l[1],1.2*k*px,0,TAU);g.fill()}g.restore();
    // start line
    {const[x,y]=at(tr.x[4],tr.z[4]);g.save();g.translate(x,y);g.rotate(Math.atan2(tr.tx[4],-tr.tz[4])+tn);const u=4*k;for(let r=0;r<2;r++)for(let c=-3;c<3;c++){g.fillStyle=(r+c)&1?'#fff':'#0b0e14';g.fillRect(c*u,r*u-u,u,u)}g.restore()}
    if(s.play){if(s.block)this.block(g,...at(s.block.x,s.block.z),1.15*k);for(const c of s.cops)if(c.chase)this.cop(g,...at(c.x,c.z),0,c,s.t,k)}
    const[x,y]=at(s.x,s.z);g.save();g.translate(x,y);const r=(s.t*.7)%1;g.strokeStyle=`rgba(255,178,31,${1-r})`;g.lineWidth=2.5*k;g.beginPath();g.arc(0,0,(12+22*r)*k,0,TAU);g.stroke();g.rotate(tn-s.yaw);this.car(g,1.45*k);g.fillStyle=AMBER;g.strokeStyle='#0b0e14';g.lineWidth=4*k;g.stroke();g.fill();g.restore();
    // scale and north
    const L=200*z;g.strokeStyle=g.fillStyle='rgba(255,255,255,.75)';g.lineWidth=2;g.beginPath();g.moveTo(14,h-20);g.lineTo(14,h-14);g.lineTo(14+L,h-14);g.lineTo(14+L,h-20);g.stroke();g.font='600 14px BC,sans-serif';g.textAlign='left';g.textBaseline='alphabetic';g.fillText('200 m',18,h-22);
    g.textAlign='center';g.font='800 18px BC,sans-serif';g.save();g.translate(w-34,30);g.textBaseline='middle';g.fillText('N',0,1);g.rotate(tn);g.beginPath();g.moveTo(0,-26);g.lineTo(7,-13);g.lineTo(-7,-13);g.fill();g.restore()}
}
