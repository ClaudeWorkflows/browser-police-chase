// The garage screen: pick a car, then change its paint, wheels, parts and body. Every change shows on the car at once.
import {CARS,PAINT,FINISH,RIM,RIMFIN,CAL,WHEEL,TINT,RIDE,SPOILER,PERF,LEVELS,bars,reset} from './cars.js';
const $=i=>document.getElementById(i),esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const TABS={car:'Car',paint:'Paint',wheels:'Wheels',perf:'Performance',body:'Body'};

export class Garage{
  constructor(o){this.o=o;this.tab='car';this.el=$('garage');this.on=false;
    this.el.addEventListener('click',e=>{const b=e.target.closest('[data-k]');if(!b||b.disabled)return;this.pick(b.dataset.k,b.dataset.v)});
    $('gar-done').addEventListener('click',()=>this.close());
    addEventListener('keydown',e=>{if(!this.on)return;if(e.code=='Escape'||e.code=='KeyG'){e.preventDefault();e.stopPropagation();this.close()}},true)}
  get cfg(){return this.s.cfg[this.s.car]}
  open(s){this.s=s;this.on=true;this.el.classList.remove('off');document.documentElement.classList.add('in-garage');this.draw();$('gar-done').focus({preventScroll:true})}
  close(){if(!this.on)return;this.on=false;this.el.classList.add('off');document.documentElement.classList.remove('in-garage');this.o.onClose()}
  async pick(k,v){const c=this.cfg;
    if(k=='tab'){this.tab=v;this.draw();return}
    if(k=='car'){if(v===this.s.car||this.busy)return;this.busy=v;this.bad=null;this.draw();try{await this.o.onCar(v)}catch(e){console.error(e);this.busy=null;this.bad=v;this.draw();return}this.busy=null;this.s.car=v;this.o.onChange();this.draw();return}
    if(k=='reset'){this.s.cfg[this.s.car]=reset(this.s.car)}
    else if(k.startsWith('perf.'))c.perf[k.slice(5)]=+v;
    else c[k]=v;
    this.o.onChange();this.draw()}
  draw(){const s=this.s,c=this.cfg,d=CARS[s.car],t=this.tab;
    $('gar-name').textContent=d.name;$('gar-tag').textContent=d.tag;
    $('gar-tabs').innerHTML=Object.entries(TABS).map(([k,n])=>`<button type="button" data-k="tab" data-v="${k}" class="${k==t?'is-on':''}" aria-pressed="${k==t}"><span>${n}</span></button>`).join('');
    const sw=(k,list,cur)=>`<div class="g-sw">${list.map(([n,h])=>`<button type="button" data-k="${k}" data-v="${h}" class="${cur==h?'is-on':''}" style="--c:${h}" title="${esc(n)}" aria-label="${esc(n)}" aria-pressed="${cur==h}"></button>`).join('')}</div>`;
    const ch=(k,map,cur,dis)=>`<div class="g-ch">${Object.entries(map).map(([v,n])=>`<button type="button" data-k="${k}" data-v="${v}" class="${cur==v?'is-on':''}" aria-pressed="${cur==v}" ${dis?'disabled':''}><span>${esc(Array.isArray(n)?n[0]:n)}</span></button>`).join('')}</div>`;
    const stock=(k,cur)=>d.livery?ch(k,{stock:'Stock'},cur):'';
    const row=(label,html)=>`<div class="g-row"><h3>${label}</h3>${html}</div>`;
    let h='';
    if(t=='car')h=Object.entries(CARS).map(([id,q])=>{const b=bars(id,s.cfg[id]);return`<button type="button" class="g-car ${id==s.car?'is-on':''}" data-k="car" data-v="${id}" aria-pressed="${id==s.car}">
        <b>${esc(q.name)}</b><small>${esc(q.tag)}${this.busy==id?' · loading…':this.bad==id?' · could not load, try again':''}</small><i style="--w:${Math.round(Math.max(.06,Math.min(1,b.Speed))*100)}%"></i></button>`}).join('');
    else if(t=='paint')h=row('Colour',(d.livery?`<div class="g-ch"><button type="button" data-k="paint" data-v="stock" class="${c.paint=='stock'?'is-on':''}" aria-pressed="${c.paint=='stock'}"><span>Stock livery</span></button></div>`:'')+sw('paint',PAINT,c.paint))
      +row('Finish',ch('finish',FINISH,c.finish));
    else if(t=='wheels')h=row('Rim colour',stock('rim',c.rim)+sw('rim',RIM,c.rim))+row('Rim finish',ch('rimFin',RIMFIN,c.rimFin))+row('Brake calipers',stock('cal',c.cal)+sw('cal',CAL,c.cal))+row('Wheel size',ch('wheel',WHEEL,c.wheel));
    else if(t=='perf')h=Object.entries(PERF).map(([k,n])=>row(n,`<div class="g-lv">${LEVELS.map((L,i)=>`<button type="button" data-k="perf.${k}" data-v="${i}" class="${c.perf[k]>=i?'is-on':''} ${c.perf[k]==i?'is-cur':''}" aria-pressed="${c.perf[k]==i}"><span>${L}</span></button>`).join('')}</div>`)).join('');
    else if(t=='body')h=row('Spoiler',d.wing?ch('spoiler',SPOILER,c.spoiler):'<p class="g-note">This car keeps its own racing wing.</p>')+row('Ride height',ch('ride',RIDE,c.ride))+row('Window tint',ch('tint',TINT,c.tint));
    if(t!='car')h+=`<button type="button" class="g-reset" data-k="reset" data-v="1">Reset ${esc(d.name)} to stock</button>`;
    $('gar-body').innerHTML=h;
    const b=bars(s.car,c);$('gar-stats').innerHTML=Object.entries(b).map(([n,v])=>`<div><span>${n}</span><i style="--w:${Math.round(Math.max(.04,Math.min(1,v))*100)}%"></i></div>`).join('')}
}
