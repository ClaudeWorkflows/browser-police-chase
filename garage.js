// The garage screen: pick a car, then change its paint, wheels, parts and body. Every change shows on the car at once.
import {CARS,PAINT,FINISH,RIM,RIMFIN,CAL,WHEEL,TINT,RIDE,SPOILER,PERF,LEVELS,bars,reset} from './cars.js';
const $=i=>document.getElementById(i),esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const TABS={car:'Car',paint:'Paint',wheels:'Wheels',perf:'Performance',body:'Body'};

// The camera around the car: drag to turn it, pinch or scroll to come closer. Nothing moves by itself unless you press Spin.
const VIEW={front:[2.55,.16,1],side:[1.57,.10,1],rear:[.55,.18,1]},cl=(x,a,b)=>Math.min(b,Math.max(a,x));
export class Orbit{
  constructor(el){this.el=el;this.yaw=this.ty=2.45;this.pitch=this.tp=.17;this.zoom=this.tz=1;this.vy=0;this.spin=false;this.f=new Map();
    const at=e=>[e.clientX,e.clientY],gap=()=>{const[a,b]=[...this.f.values()];return Math.hypot(a[0]-b[0],a[1]-b[1])};
    el.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;e.preventDefault();try{el.setPointerCapture(e.pointerId)}catch{}this.f.set(e.pointerId,at(e));this.vy=0;this.ty=this.yaw;el.classList.add('drag');$('gar-hint').classList.add('off');if(this.f.size==2)this.g=gap()});
    el.addEventListener('pointermove',e=>{const o=this.f.get(e.pointerId);if(!o)return;const n=at(e),k=1/this.f.size,s=5.2/Math.min(innerWidth,innerHeight*1.6);this.f.set(e.pointerId,n);const d=-(n[0]-o[0])*s*k;this.ty+=d;this.vy=this.vy*.6+d*.4;this.last=performance.now();this.tp=cl(this.tp+(n[1]-o[1])*s*.6*k,.02,1.15);if(this.f.size==2){const g=gap();if(g>20)this.tz=cl(this.tz*this.g/g,.42,1.5);this.g=g}});
    const end=e=>{if(!this.f.delete(e.pointerId))return;if(this.f.size==1)this.vy=0;if(!this.f.size){el.classList.remove('drag');if(performance.now()-this.last>60)this.vy=0}};for(const t of['pointerup','pointercancel','lostpointercapture'])el.addEventListener(t,end);
    el.addEventListener('wheel',e=>{e.preventDefault();this.tz=cl(this.tz*Math.exp(cl(e.deltaY,-120,120)*.0014),.42,1.5);$('gar-hint').classList.add('off')},{passive:false});
    el.addEventListener('dblclick',()=>this.go('front'));
    $('gar-tools').addEventListener('click',e=>{const v=e.target.closest('button')?.dataset.v;if(v=='in'||v=='out')this.tz=cl(this.tz*(v=='in'?.82:1.22),.42,1.5);else if(v=='spin')this.turn(!this.spin);else if(v)this.go(v)})}
  turn(on){this.spin=on;$('gar-tools').querySelector('[data-v=spin]').setAttribute('aria-pressed',on)}
  // glide to a side of the car, the short way round
  go(v){const[y,p,z]=VIEW[v]||VIEW.front;this.turn(false);this.vy=0;this.ty=this.yaw+Math.atan2(Math.sin(y-this.yaw),Math.cos(y-this.yaw));this.tp=p;this.tz=z}
  start(){Object.assign(this,{yaw:3.3,ty:2.45,pitch:.3,tp:.17,zoom:1.25,tz:1,vy:0});this.f.clear();this.turn(false);$('gar-hint').textContent=matchMedia('(pointer: coarse)').matches?'Drag to turn. Pinch to zoom.':'Drag to turn. Scroll to zoom.';$('gar-hint').classList.remove('off')}
  step(dt){if(!this.f.size){this.ty+=this.vy;this.vy*=Math.exp(-dt*5);if(this.spin)this.ty+=dt*.35}const k=1-Math.exp(-dt*(this.f.size?26:7));this.yaw+=(this.ty-this.yaw)*k;this.pitch+=(this.tp-this.pitch)*k;this.zoom+=(this.tz-this.zoom)*(1-Math.exp(-dt*9))}
}

export class Garage{
  constructor(o){this.o=o;this.tab='car';this.el=$('garage');this.on=false;this.cam=new Orbit($('gar-stage'));
    this.el.addEventListener('click',e=>{const b=e.target.closest('[data-k]');if(!b||b.disabled)return;this.pick(b.dataset.k,b.dataset.v)});
    $('gar-done').addEventListener('click',()=>this.close());
    addEventListener('keydown',e=>{if(!this.on)return;if(e.code=='Escape'||e.code=='KeyG'){e.preventDefault();e.stopPropagation();this.close();return}
      const o=this.cam,z=e.code=='ArrowUp'?.88:e.code=='ArrowDown'?1.14:0;if(z){e.preventDefault();o.tz=cl(o.tz*z,.42,1.5)}else if(e.code=='ArrowLeft'||e.code=='ArrowRight'){e.preventDefault();o.vy=0;o.ty+=e.code=='ArrowLeft'?.3:-.3}},true)}
  get cfg(){return this.s.cfg[this.s.car]}
  open(s){this.s=s;this.on=true;this.cam.start();this.el.classList.remove('off');document.documentElement.classList.add('in-garage');this.draw();$('gar-done').focus({preventScroll:true})}
  close(){if(!this.on)return;this.on=false;this.el.classList.add('off');document.documentElement.classList.remove('in-garage');this.o.onClose()}
  async pick(k,v){const c=this.cfg;
    if(k=='tab'){this.tab=v;$('gar-body').scrollTop=0;this.draw();if(v=='wheels'&&!this.cam.f.size)this.cam.go('side');return}
    if(k=='car'){if(v===this.s.car||this.busy)return;this.busy=v;this.bad=null;this.draw();try{await this.o.onCar(v)}catch(e){console.error(e);this.busy=null;this.bad=v;this.draw();return}this.busy=null;this.s.car=v;this.o.onChange();this.draw();return}
    if(k=='reset'){this.s.cfg[this.s.car]=reset(this.s.car)}
    else if(k.startsWith('perf.'))c.perf[k.slice(5)]=+v;
    else c[k]=v;
    this.o.onChange();this.draw()}
  draw(){const s=this.s,c=this.cfg,d=CARS[s.car],t=this.tab,F=document.activeElement?.dataset,keep=F?.k&&[F.k,F.v],top=$('gar-body').scrollTop;
    $('gar-name').textContent=d.name;$('gar-tag').textContent=d.tag;
    $('gar-tabs').innerHTML=Object.entries(TABS).map(([k,n])=>`<button type="button" data-k="tab" data-v="${k}" class="${k==t?'is-on':''}" aria-pressed="${k==t}"><span>${n}</span></button>`).join('');
    const sw=(k,list,cur)=>`<div class="g-sw">${list.map(([n,h])=>`<button type="button" data-k="${k}" data-v="${h}" class="${cur==h?'is-on':''}" style="--c:${h}" title="${esc(n)}" aria-label="${esc(n)}" aria-pressed="${cur==h}"></button>`).join('')}</div>`;
    const ch=(k,map,cur,dis)=>`<div class="g-ch">${Object.entries(map).map(([v,n])=>`<button type="button" data-k="${k}" data-v="${v}" class="${cur==v?'is-on':''}" aria-pressed="${cur==v}" ${dis?'disabled':''}><span>${esc(Array.isArray(n)?n[0]:n)}</span></button>`).join('')}</div>`;
    const stock=(k,cur)=>d.livery?ch(k,{stock:'Stock'},cur):'';
    const row=(label,html)=>`<div class="g-row"><h3>${label}</h3>${html}</div>`;
    let h='';
    if(t=='car')h=Object.entries(CARS).map(([id,q])=>{return`<button type="button" class="g-car ${id==s.car?'is-on':''}" data-k="car" data-v="${id}" aria-pressed="${id==s.car}">
        <b>${esc(q.name)}</b><small>${esc(q.tag)}, ${Math.round(CARS[id].base.max*3.6)} km/h${this.busy==id?' · loading…':this.bad==id?' · could not load, try again':''}</small></button>`}).join('');
    else if(t=='paint')h=row('Colour',(d.livery?`<div class="g-ch"><button type="button" data-k="paint" data-v="stock" class="${c.paint=='stock'?'is-on':''}" aria-pressed="${c.paint=='stock'}"><span>Stock livery</span></button></div>`:'')+sw('paint',PAINT,c.paint))
      +row('Finish',ch('finish',FINISH,c.finish));
    else if(t=='wheels')h=row('Rim colour',stock('rim',c.rim)+sw('rim',RIM,c.rim))+row('Rim finish',ch('rimFin',RIMFIN,c.rimFin))+row('Brake calipers',stock('cal',c.cal)+sw('cal',CAL,c.cal))+row('Wheel size',ch('wheel',WHEEL,c.wheel));
    else if(t=='perf')h=Object.entries(PERF).map(([k,n])=>row(n,`<div class="g-lv">${LEVELS.map((L,i)=>`<button type="button" data-k="perf.${k}" data-v="${i}" class="${c.perf[k]>=i?'is-on':''} ${c.perf[k]==i?'is-cur':''}" aria-pressed="${c.perf[k]==i}"><span>${L}</span></button>`).join('')}</div>`)).join('');
    else if(t=='body')h=row('Spoiler',d.wing?ch('spoiler',SPOILER,c.spoiler):'<p class="g-note">This car keeps its own racing wing.</p>')+row('Ride height',ch('ride',RIDE,c.ride))+row('Window tint',ch('tint',TINT,c.tint));
    if(t!='car')h+=`<button type="button" class="g-reset" data-k="reset" data-v="1">Reset ${esc(d.name)} to stock</button>`;
    $('gar-body').innerHTML=h;
    const b=bars(s.car,c);$('gar-stats').innerHTML=Object.entries(b).map(([n,v])=>`<div><span>${n}</span><i style="--w:${Math.round(Math.max(.04,Math.min(1,v))*100)}%"></i></div>`).join('');
    // the lists are drawn again on every change: stay on the same button and at the same place
    $('gar-body').scrollTop=top;if(keep)[...this.el.querySelectorAll('[data-k]')].find(b=>b.dataset.k==keep[0]&&b.dataset.v==keep[1])?.focus({preventScroll:true})}
}
