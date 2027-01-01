// Menus: start, pause, map, settings, help and the page after you are caught. One screen is open at a time; Back returns.
import {CARS} from './cars.js';
import {STEER} from './mobile.js';
const $=i=>document.getElementById(i),KEY='pc-settings-v1',BEST='pc-best-v1';
const read=(k,d)=>{try{return{...d,...JSON.parse(localStorage.getItem(k)||'{}')}}catch{return{...d}}},write=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
export const SET=read(KEY,{quality:'auto',volume:80,units:'kmh',shake:true,fps:false,north:false,far:false});
export const best=read(BEST,{cash:0,time:0,wrecks:0,top:0});
export const clock=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;
const money=n=>'$'+Math.round(n).toLocaleString('en-US'),speed=k=>SET.units=='mph'?`${Math.round(k*.6214)} mph`:`${Math.round(k)} km/h`,far=m=>SET.units=='mph'?`${(m/1609).toFixed(1)} mi`:`${(m/1000).toFixed(1)} km`;
// keeps the best of every run; returns which numbers are new records
export function record(r){const n={};for(const k of['cash','time','wrecks','top'])if(r[k]>best[k]){if(best[k]>0)n[k]=1;best[k]=r[k]}write(BEST,best);return n}

const KEYS=[['W A S D','Drive (arrow keys work too)'],['Space','Drift'],['Shift','Nitro'],['F','Slow motion'],['B','Look back'],['C','Change camera'],['M','City map'],['R','Restart'],['Esc','Pause']];
export class UI{
  constructor(o){this.o=o;this.el=$('ui');this.at=null;this.stack=[];this.tab='';
    this.el.addEventListener('click',e=>{const b=e.target.closest('[data-do]');if(b&&!b.disabled)this.act(...b.dataset.do.split(':'),b)});
    this.el.addEventListener('input',e=>{const i=e.target;if(i.dataset.set)this.change(i.dataset.set,i.type=='checkbox'?i.checked:+i.value,i)});
    addEventListener('keydown',e=>this.key(e),true)}
  get on(){return this.at!==null}
  show(name,opt={}){if(!opt.back&&this.at&&this.at!=name&&!opt.fresh)this.stack.push(this.at);if(opt.fresh)this.stack=[];this.at=name;this.data=opt.data??this.data;this.paint();this.o.onOpen(name);this.el.querySelector('[autofocus]')?.focus({preventScroll:true})}
  hide(){this.at=null;this.stack=[];this.el.innerHTML='';this.el.className='';delete document.documentElement.dataset.ui;cancelAnimationFrame(this.raf);this.o.onClose()}
  back(){const p=this.stack.pop();if(p)this.show(p,{back:1});else if(this.at=='pause'||this.at=='map')this.act('resume')}
  paint(){if(!this.on)return;const s=this.el.querySelector('.scroll')?.scrollTop||0,f=document.activeElement?.dataset?.do;document.documentElement.dataset.ui=this.at;this.el.className='on ui-'+this.at;this.el.innerHTML=this[this.at]();
    cancelAnimationFrame(this.raf);if(this.at=='map')this.live();if(this.at=='settings'&&this.tab=='touch'&&this.o.mob.prefs.mode=='gyro')this.liveGyro();if(f)this.el.querySelector(`[data-do="${f}"]`)?.focus({preventScroll:true});const c=this.el.querySelector('.scroll');if(c)c.scrollTop=s;}
  act(k,v){const o=this.o;
    if(k=='start')o.start();else if(k=='resume'){this.hide();o.resume()}else if(k=='restart'){this.hide();o.restart()}else if(k=='retry'){this.hide();o.retry()}else if(k=='quit')o.quit();else if(k=='garage')o.garage();
    else if(k=='go')this.show(v);else if(k=='back')this.back();else if(k=='tab'){this.tab=v;this.el.querySelector('.scroll').scrollTop=0;this.paint()}
    else if(k=='pick'){const[a,b]=v.split('=');this.change(a,b=='true'?true:b=='false'?false:b)}
    else if(k=='steer')Promise.resolve(o.mob.setSteerMode(v)).then(()=>this.on&&this.paint());
    else if(k=='layout')o.layout();else if(k=='centre')o.mob.recenterGyro(true);else if(k=='full')o.mob.toggleFullscreen()}
  // a changed setting; 'm.' ones belong to the phone controls
  change(k,v,input){if(k.startsWith('m.'))this.o.mob.setPref(k.slice(2),v);else{SET[k]=v;write(KEY,SET);this.o.apply(k)}
    if(input){const u=input.parentElement.querySelector('output');if(u)u.textContent=v+(u.dataset.u||'')}else this.paint()}
  key(e){if(this.o.mob?.editing){if(e.code=='Escape'){e.stopPropagation();this.o.mob._endEdit(false)}return}if(!this.on||e.metaKey||e.ctrlKey||e.altKey)return;const c=e.code,go=(d)=>{const l=[...this.el.querySelectorAll('button:not(:disabled),input')].filter(b=>b.offsetParent),i=l.indexOf(document.activeElement);l[i<0?0:(i+d+l.length)%l.length]?.focus()};
    if(c=='Escape'||c=='KeyP'&&this.at=='pause'||c=='KeyM'&&this.at=='map'){e.preventDefault();e.stopPropagation();this.back()}
    else if(c=='ArrowDown'||c=='ArrowUp'){e.preventDefault();go(c=='ArrowDown'?1:-1)}
    else if((c=='ArrowLeft'||c=='ArrowRight')&&document.activeElement?.type!='range'){e.preventDefault();go(c=='ArrowRight'?1:-1)}
    else if(this.at=='menu'&&c=='KeyG')this.act('garage');else if(this.at=='menu'&&c=='KeyM')this.show('map')}

  // ---- pieces ----
  item(label,act,main,note=''){return`<button type="button" class="nav${main?' main':''}" data-do="${act}" ${main?'autofocus':''}><span>${label}</span>${note?`<small>${note}</small>`:''}</button>`}
  head(t){return`<header class="bar"><button type="button" class="back" data-do="back" aria-label="Back"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><h2>${t}</h2></header>`}
  chips(key,list,cur,act='pick'){return`<div class="chips">${Object.entries(list).map(([v,n])=>`<button type="button" data-do="${act=='pick'?`pick:${key}=${v}`:`${act}:${v}`}" class="${String(cur)==v?'is-on':''}" aria-pressed="${String(cur)==v}">${n}</button>`).join('')}</div>`}
  row(n,html,note=''){return`<div class="row"><div><h3>${n}</h3>${note?`<p>${note}</p>`:''}</div>${html}</div>`}
  range(k,v,a,b,s,u){return`<div class="rng"><input type="range" data-set="${k}" min="${a}" max="${b}" step="${s}" value="${v}" aria-label="${k}"><output data-u="${u}">${v}${u}</output></div>`}
  toggle(k,v,n){return`<label class="sw"><input type="checkbox" data-set="${k}" ${v?'checked':''} aria-label="${n}"><i></i></label>`}

  // ---- screens ----
  menu(){const c=this.o.car(),d=CARS[c.id],m=this.o.mob;return`<div class="side"><div class="logo"><span>Police</span><b>Chase</b></div><nav>${this.item('Start chase','start',1,m.active?STEER[m.prefs.mode]:'')}${this.item('Garage','garage',0,d.name)}${this.item('City map','go:map')}${this.item('Settings','go:settings')}${this.item('How to play','go:help')}</nav></div>
    ${m.isTouchDevice?`<div class="menu-steer"><span>Steering</span>${this.chips('',STEER,m.prefs.mode,'steer')}</div>`:''}
    ${best.time?`<dl class="best"><h3>Your best</h3><div><dt>Money in one run</dt><dd>${money(best.cash)}</dd></div><div><dt>Longest run</dt><dd>${clock(best.time)}</dd></div><div><dt>Cars wrecked</dt><dd>${best.wrecks}</dd></div><div><dt>Top speed</dt><dd>${speed(best.top)}</dd></div></dl>`:''}`}
  pause(){const r=this.o.run();return`<div class="side"><h1>Paused</h1><nav>${this.item('Resume','resume',1)}${this.item('City map','go:map')}${this.item('Settings','go:settings')}${this.o.mob.active?this.item('Move controls','layout'):''}${this.item('Restart','restart')}${this.item('Main menu','quit')}</nav></div>
    <dl class="best"><h3>This run</h3><div><dt>Money</dt><dd>${money(r.cash)}</dd></div><div><dt>Time</dt><dd>${clock(r.time)}</dd></div><div><dt>Distance</dt><dd>${far(r.dist)}</dd></div><div><dt>Cars wrecked</dt><dd>${r.wrecks}</dd></div></dl>`}
  result(){const{r,n,keep}=this.data,row=(k,t,v)=>`<div class="${n[k]?'new':''}"><dt>${t}</dt><dd>${v}</dd></div>`;return`<div class="card"><h1 class="red">Busted</h1><p>${keep?`The police take half. You keep ${money(keep)}.`:'They got you. Try to stay above walking speed when they are close.'}</p>
    <dl>${row('cash','Money made',money(r.cash))}${row('time','Time',clock(r.time))}${row('','Distance',far(r.dist))}${row('top','Top speed',speed(r.top))}${row('wrecks','Cars wrecked',r.wrecks)}${row('','Times escaped',r.esc)}</dl>
    <nav class="line">${this.item('Try again','retry',1)}${this.item('Garage','garage')}${this.item('Main menu','quit')}</nav></div>`}
  map(){const p=this.o.state().play;return`${this.head('City map')}<div class="mapbox"><canvas></canvas></div><ul class="legend"><li class="l-you">You</li>${p?'<li class="l-cop">Police</li><li class="l-block">Roadblock</li>':''}<li class="l-start">Start line</li></ul>`}
  live(){const c=this.el.querySelector('canvas'),g=c.getContext('2d'),f=()=>{if(this.at!='map')return;const w=c.clientWidth,h=c.clientHeight,d=Math.min(2,devicePixelRatio||1);if(c.width!=Math.round(w*d)||c.height!=Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}g.setTransform(d,0,0,d,0,0);this.o.map.full(g,w,h,{...this.o.state(),t:performance.now()/1000});this.raf=requestAnimationFrame(f)};f()}
  liveGyro(){this.o.mob.ensureGyroPreview();const dot=this.el.querySelector('#m-gyro-live-dot'),deg=this.el.querySelector('#m-gyro-live-deg');if(!dot||!deg)return;const f=()=>{if(this.at!='settings'||this.tab!='touch'||this.o.mob.prefs.mode!='gyro')return;const r=this.o.mob.getGyroReading();dot.style.transform=`translate3d(${(r.steer*88).toFixed(1)}px,0,0)`;dot.style.background=r.steer==0?'var(--amber)':'#59d2ff';deg.textContent=(r.deltaDeg>=0?'+':'')+r.deltaDeg.toFixed(1)+'°';this.raf=requestAnimationFrame(f)};f()}
  settings(){const m=this.o.mob,p=m.prefs,tabs={...(m.isTouchDevice?{touch:'Touch controls'}:{}),game:'Game',screen:'Picture and sound'};if(!tabs[this.tab])this.tab=Object.keys(tabs)[0];const t=this.tab;let h='';
    if(t=='touch')h=this.row('Steering',this.chips('',STEER,p.mode,'steer'))
      +this.row('Button layout','<button type="button" class="act" data-do="layout">Move and resize</button>','Every button, the speedometer, the map and the rest.')
      +(p.mode=='gyro'?this.row('Live tilt &amp; centre','<div class="m-tilt-live"><div class="m-tilt-bar"><i id="m-gyro-live-dot"></i></div><output id="m-gyro-live-deg">0.0°</output><button type="button" class="act" data-do="centre">Centre</button></div>','Hold comfortably and tap Centre to set straight ahead.')
        +this.row('Tilt for full lock',this.range('m.sens',p.sens,18,48,1,'°'))
        +this.row('Still zone in the middle',this.range('m.deadzone',p.deadzone,0,6,.5,'°'))
        +this.row('Horizon tilt',this.toggle('m.horizonTilt',p.horizonTilt,'Horizon tilt'),'Keeps the road closer to level as you lean the phone.')
        :this.row('Steering strength',this.range('m.touchSens',p.touchSens,60,160,5,'%')))
      +(p.mode=='stick'||p.mode=='wheel'?this.row('Steer from anywhere',this.toggle('m.floating',p.floating,'Steer from anywhere'),'The control appears where your thumb lands.'):'')
      +this.row('Automatic gas',this.toggle('m.autoGas',p.autoGas,'Automatic gas'),'You only steer, brake and boost.')+this.row('Vibration',this.toggle('m.haptics',p.haptics,'Vibration'));
    if(t=='game')h=this.row('Speed in',this.chips('units',{kmh:'km/h',mph:'mph'},SET.units))+this.row('Small map points',this.chips('north',{false:'Where you drive',true:'North'},SET.north))+this.row('Small map zoom',this.chips('far',{false:'Near',true:'Far'},SET.far))+this.row('Screen shake',this.toggle('shake',SET.shake,'Screen shake'));
    if(t=='screen')h=this.row('Picture quality',this.chips('quality',{auto:'Automatic',high:'High',medium:'Medium',low:'Low'},SET.quality),'Automatic keeps the game smooth.')+this.row('Volume',this.range('volume',SET.volume,0,100,5,'%'))+this.row('Show frame rate',this.toggle('fps',SET.fps,'Show frame rate'))+(document.fullscreenEnabled?this.row('Full screen','<button type="button" class="act" data-do="full">Turn on or off</button>'):'');
    return`${this.head('Settings')}<div class="tabs">${Object.entries(tabs).map(([k,n])=>`<button type="button" data-do="tab:${k}" class="${k==t?'is-on':''}" aria-pressed="${k==t}">${n}</button>`).join('')}</div><div class="scroll">${h}</div>`}
  help(){const m=this.o.mob,touch=m.active,gyro=touch&&m.prefs.mode=='gyro';return`${this.head('How to play')}<div class="scroll help"><section><h3>The chase</h3><ul><li>Stay fast. If you nearly stop beside a police car, you are busted and lose half your money.</li><li>Get 120 metres away and hold it to escape. That pays $1,000.</li><li>Wreck police cars and smash roadblocks for more. Each wreck brings more heat.</li><li>Drifting refills nitro three times faster.</li></ul></section>
    <section><h3>Controls</h3>${touch?`<ul><li>${gyro?'Turn the phone like a steering wheel to steer. Tap the bar below the police stars anytime to centre.':'Put a thumb anywhere on the steering side to steer (or spin the wheel rim).'}</li><li>Press higher on Gas or Brake for full force, or lower for a gentler touch.</li><li>Slide your thumb from Gas to Nitro or Drift to use both at once.</li><li>Drag on an empty spot on the screen to look around.</li><li>Tap the small map for the whole city.</li><li>Move or resize anything on the screen: pause, then Move controls.</li></ul>`:`<table>${KEYS.map(([k,t])=>`<tr><th>${k.split(' ').map(x=>`<kbd>${x}</kbd>`).join('')}</th><td>${t}</td></tr>`).join('')}</table>`}</section></div>`}
}
