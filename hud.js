// The game screen while you drive: speed, nitro, map, police, money, crash calls.
const $=i=>document.getElementById(i),cl=(x,a,b)=>Math.min(b,Math.max(a,x)),F='BC,"Arial Narrow",sans-serif',TAU=Math.PI*2;
const cv=(id,w,h)=>{const c=$(id),d=Math.min(2,devicePixelRatio||1),g=c.getContext('2d');c.width=w*d;c.height=h*d;c.style.width=w+'px';c.style.height=h+'px';g.scale(d,d);return g};
const set=(e,t)=>{if(e.textContent!==t)e.textContent=t};
const A0=Math.PI*.78,A1=Math.PI*2.22; // the dial runs from lower left to lower right
export class Hud{
  constructor(map,opt){this.map=map;this.opt=opt;this.d=cv('dial',250,232);this.m=cv('map',236,236);this.cash=0;this.spd=0;this.ng=0;this.nf=1;this.lx=this.ly=0;this.n=0;
    $('stars').innerHTML='<svg viewBox="0 0 24 24"><path d="M12 2l3 6.700 7.200.8-5.400 4.900 1.500 7.200L12 18l-6.300 3.600 1.500-7.200L1.800 9.500 9 8.700z"/></svg>'.repeat(5);this.stars=[...$('stars').children]}
  up(s,dt){ // s: speed km/h, rpm, gear, nitro, hunt, dist, ahead, bust, esc, heat, cash, dmg, x,z,yaw,i, cops, block, gx, gy, shake, t
    const touch=document.documentElement.classList.contains('touch-ui'),calm=this.opt.shake?1:.15,lean=(touch?.5:1)*calm;
    this.spd+=(s.speed-this.spd)*Math.min(1,dt*14);this.ng+=(s.rpm-this.ng)*Math.min(1,dt*18);
    // the whole screen leans a little with the car
    this.lx+=(cl(-s.gx*8*lean,-13,13)-this.lx)*Math.min(1,dt*6);this.ly+=(cl(s.gy*7*lean,-8,9)-this.ly)*Math.min(1,dt*7);const k=s.shake*12*lean,jx=(Math.random()-.5)*k,jy=(Math.random()-.5)*k;$('hud').style.transform=`translate3d(${(this.lx+jx).toFixed(1)}px,${(this.ly+jy).toFixed(1)}px,0)`;
    if(this.iw!=innerWidth||this.ih!=innerHeight||this.tm!==touch){this.iw=innerWidth;this.ih=innerHeight;this.tm=touch;$('hud').style.setProperty('--k',touch?cl(Math.min(innerWidth/1330,innerHeight/640),.42,1):cl(Math.min(innerWidth/1700,innerHeight/930),.62,1.3))}
    this.n++;const odd=this.n%2;if(!touch||!odd)this.dial(s);if(touch?this.n%4==1:odd)this.map.mini(this.m,236,s,this.opt.north,this.opt.far);else if(this.n%4==(touch?3:2))this.pol(s);
    const c=this.cash,t=s.cash;if(c!=t){this.cash=Math.abs(t-c)<3?t:c+(t-c)*Math.min(1,dt*7);set($('cash'),Math.round(this.cash).toLocaleString('en-US'))}
    set($('takes'),s.takes?`${s.takes} wrecked`:'');
    const v=$('edge');v.style.opacity=s.hunt&&s.dist<60?(1-s.dist/60)*.26+(s.bust>0?.4:0):0;v.className=s.t*2.6%1<.5?'r':'b';
    $('hurt').style.opacity=cl((s.dmg-.55)*1.6,0,.8);
    for(const q of s.pop)this.call(q);s.pop.length=0}
  dial(s){const g=this.d,X=125,Y=122,R=104;g.clearRect(0,0,250,232);const hot=this.ng>.88;this.nf+=(s.nitro-this.nf)*.18;const nf=cl(this.nf,0,1),r=cl(this.ng,0,1);
    let q=g.createRadialGradient(X,Y,20,X,Y,R+16);q.addColorStop(0,'rgba(6,9,15,.78)');q.addColorStop(.8,'rgba(6,9,15,.52)');q.addColorStop(1,'rgba(6,9,15,0)');g.fillStyle=q;g.beginPath();g.arc(X,Y,R+16,0,TAU);g.fill();
    // revs: ticks that light up and turn red at the end
    const n=46;g.lineCap='butt';for(let i=0;i<=n;i++){const u=i/n,a=A0+(A1-A0)*u,on=u<=r,red=u>.86,big=i%5==0,l=big?17:11,c=Math.cos(a),d=Math.sin(a);g.strokeStyle=on?red?'#ff4a34':u>.70?'#ffb21f':'#f4f8ff':red?'rgba(255,74,52,.42)':'rgba(255,255,255,.22)';g.lineWidth=big?3.6:2.6;g.beginPath();g.moveTo(X+c*R,Y+d*R);g.lineTo(X+c*(R-l),Y+d*(R-l));g.stroke()}
    // nitro: the inner ring
    const N=R-25;g.lineWidth=6;g.strokeStyle='rgba(89,190,255,.20)';g.beginPath();g.arc(X,Y,N,A0,A1);g.stroke();if(nf>.01){const e=A0+(A1-A0)*nf;if(s.boost){g.strokeStyle='rgba(120,215,255,.35)';g.lineWidth=14;g.beginPath();g.arc(X,Y,N,A0,e);g.stroke();g.lineWidth=6}g.strokeStyle=s.boost?'#e2f8ff':nf<.15?'#ff7a5c':'#45b8ff';g.beginPath();g.arc(X,Y,N,A0,e);g.stroke()}
    const mph=this.opt.units=='mph';g.textAlign='center';g.textBaseline='alphabetic';g.fillStyle='#fff';g.font=`800 72px ${F}`;g.fillText(String(Math.round(this.spd*(mph?.6214:1))),X-3,Y+22);
    g.font=`600 17px ${F}`;g.fillStyle='rgba(255,255,255,.72)';g.fillText(mph?'mph':'km/h',X,Y+42);
    g.fillStyle=hot?'#ff4a34':'#ffb21f';g.beginPath();g.moveTo(X-17,Y+58);g.lineTo(X+22,Y+58);g.lineTo(X+17,Y+92);g.lineTo(X-22,Y+92);g.fill();g.fillStyle='#0b0e14';g.font=`800 29px ${F}`;g.fillText(s.gear,X-1,Y+85);
    if(s.dmg>.12){g.font=`800 15px ${F}`;g.fillStyle=s.dmg>.7?'#ff5a40':'#ffd27a';g.fillText(`DAMAGE ${Math.round(cl(s.dmg,0,1)*100)}%`,X,Y-42)}}
  pol(s){this.stars.forEach((e,i)=>{const c=i<s.heat?s.hunt?((s.t*2.6+i*.5)%1<.5?'r':'b'):'on':'';if(e.className.baseVal!==c)e.className.baseVal=c});
    const v=s.bust>0?-s.bust:s.esc,p=$('pol'),b=$('chase-bar');p.dataset.s=!s.hunt?'clear':v<0?'bust':v>0?'esc':'';b.style.transform=`scaleX(${Math.abs(v).toFixed(3)})`;b.style.transformOrigin=v<0?'100% 50%':'0 50%';b.style.left=v<0?'0':'50%';
    set($('pol-text'),!s.hunt?'You lost them':v<0?'Move! They are boxing you in':v>0?'Losing them, keep going':s.ahead?`Unit ahead ${s.dist} m`:`Unit behind ${s.dist} m`);
    const k=s.block&&s.block.dist<900?s.block.dist:0;$('map-text').className=k&&k<350?'near':'';set($('map-text'),k?`Roadblock ${Math.round(k/10)*10} m`:'')}
  call(q){const o=$('calls'),e=document.createElement('div');e.className='call '+(q.k||'');const b=document.createElement('b');b.textContent=q.a;e.append(b);if(q.b){const i=document.createElement('i');i.textContent=q.b;e.append(i)}o.prepend(e);while(o.children.length>3)o.lastChild.remove();setTimeout(()=>e.classList.add('bye'),q.k=='red'?2900:1900);setTimeout(()=>e.remove(),q.k=='red'?3300:2300)}
}
