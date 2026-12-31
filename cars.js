// Cars you can drive, and the garage: what each car is, what can be changed on it, and how a change looks and drives.
import * as T from 'three';

// file: the packed shape in a/ (made by tools/car-convert). wh: wheel places, tyre: size of the drawn tyre.
// head/tail: one lamp of the left side, the right one mirrors it. exhaust: pipe ends. wing: where a spoiler sits.
// base: driving numbers before upgrades.
export const CARS={
  bmw:{name:'M3 GTR',tag:'Street racer',file:'bmw.json',kind:'bmw',
    head:[.60,.54,-2.0],tail:[.66,.71,2.24],exhaust:[[-.43,.235,2.16],[.43,.235,2.16]],wing:null,livery:true,
    base:{max:76,acc:12.5,mass:1.45,grip:15}},
  concept:{name:'Concept K',tag:'Concept coupe',file:'concept.json',kind:'concept',
    wh:{x:.983,y:.384,zf:-1.49,zr:1.314,r:.384},tyre:{r:.384,w:.14,b:.309},
    head:[.646,.653,-2.19],tail:[.605,.972,1.56],exhaust:[[-.38,.30,1.93],[.38,.30,1.93]],wing:{y:.95,z:1.70,w:1.62},
    base:{max:79,acc:13.4,mass:1.38,grip:15.8}},
};

export const PAINT=[['Silver','#c9ccd1'],['White','#eef0f2'],['Black','#111214'],['Gunmetal','#3a3e44'],['Racing red','#b01217'],['Orange','#e8620c'],
  ['Yellow','#f2c40c'],['Lime','#6fc01e'],['Teal','#0e8c8c'],['Blue','#1747c9'],['Midnight','#101c3c'],['Purple','#5b2a9a']];
export const FINISH={stock:'Stock',gloss:'Gloss',metallic:'Metallic',matte:'Matte',pearl:'Pearl'};
export const RIM=[['Silver','#c4c8cc'],['Gunmetal','#3b3e43'],['Black','#15161a'],['White','#e8e8e8'],['Gold','#b8913a'],['Bronze','#7a5530'],['Red','#a3141a']];
export const RIMFIN={stock:'Stock',chrome:'Chrome',gloss:'Gloss',matte:'Matte'};
export const CAL=[['Red','#c0161a'],['Yellow','#e6b800'],['Blue','#1b4fd1'],['Green','#2e9e44'],['Orange','#e8620c'],['Black','#151515']];
export const WHEEL={s:['Small',.94],m:['Stock',1],l:['Large',1.06]};
export const TINT={light:'Light',dark:'Dark',limo:'Limo',mirror:'Mirror'};
export const RIDE={raised:['Raised',.035],stock:['Stock',0],low:['Lowered',-.03],slam:['Slammed',-.055]};
export const SPOILER={none:'None',lip:'Ducktail',gt:'GT wing'};
export const PERF={engine:'Engine',nitro:'Nitro',tyres:'Tyres',susp:'Suspension',weight:'Weight reduction'};
export const LEVELS=['Stock','Street','Sport','Race'];

// 'stock' keeps what the car came with
const fresh=id=>({...(CARS[id].livery?{paint:'stock',finish:'stock',rim:'stock',rimFin:'stock',cal:'stock'}:{paint:'#b01217',finish:'metallic',rim:'#c4c8cc',rimFin:'chrome',cal:'#c0161a'}),wheel:'m',tint:'dark',ride:'stock',spoiler:CARS[id].wing?'none':'stock',
  perf:{engine:0,nitro:0,tyres:0,susp:0,weight:0}});
const KEY='pc-garage-v1';
export function loadSave(){let s={};try{s=JSON.parse(localStorage.getItem(KEY))||{}}catch{}
  const o={car:CARS[s.car]?s.car:'bmw',cfg:{}};for(const id in CARS){const f=fresh(id),c=s.cfg?.[id]||{};o.cfg[id]={...f,...c,perf:{...f.perf,...c.perf}}}return o}
export function store(s){try{localStorage.setItem(KEY,JSON.stringify(s))}catch{}}
export const reset=id=>fresh(id);

// driving numbers after upgrades
export function stats(id,c){const b=CARS[id].base,p=c.perf,r=RIDE[c.ride]?.[1]||0;
  return{max:b.max*(1+.035*p.engine),acc:b.acc*(1+.08*p.engine)*(1+.04*p.weight),mass:b.mass*(1-.05*p.weight),
    grip:b.grip*(1+.05*p.tyres)*(1+.02*p.susp)*(1-r*.6),nk:1+.25*p.nitro,burn:1+.2*p.nitro,susp:1+.3*p.susp,ride:r}}
// 0..1 bars for the garage
export function bars(id,c){const s=stats(id,c);return{Speed:(s.max*3.6-250)/90,Acceleration:(s.acc-11)/7,Handling:(s.grip-14)/5.5,Nitro:(s.nk*s.burn-1)/1.6}}

// ---- the look ----

// clearcoat must stay above 0: the rain and damage shader in car.js needs it
function finish(m,f,s){const o={stock:s,gloss:[.05,.30,1,.04,0],metallic:[.6,.32,1,.05,0],matte:[.08,.78,.02,.5,0],pearl:[.35,.28,1,.04,.9]}[f]||[.6,.32,1,.05,0];
  const ir=m.iridescence>0;[m.metalness,m.roughness,m.clearcoat,m.clearcoatRoughness,m.iridescence]=o;if(o[4]){m.iridescenceIOR=1.6;m.iridescenceThicknessMinimum=180;m.iridescenceThicknessMaximum=520}if(ir!==o[4]>0)m.needsUpdate=true}
// a spoiler made here, so every car can wear one
function spoiler(kind,w,mats){const g=new T.Group();if(kind=='gt'){
    const sh=new T.Shape();sh.moveTo(-.2,0);sh.bezierCurveTo(-.12,.05,.08,.045,.2,.012);sh.lineTo(.2,0);sh.bezierCurveTo(.08,.012,-.1,.004,-.2,0);
    const foil=new T.ExtrudeGeometry(sh,{depth:w.w,bevelEnabled:false});foil.translate(0,0,-w.w/2);foil.rotateY(Math.PI/2);foil.rotateX(-.10);
    const a=new T.Mesh(foil,mats.black);a.position.set(0,w.y+.24,w.z+.06);g.add(a);
    for(const s of[-1,1]){const st=new T.Mesh(new T.BoxGeometry(.03,.27,.12),mats.black);st.position.set(s*w.w*.3,w.y+.12,w.z+.04);st.rotation.x=.18;g.add(st);
      const ep=new T.Mesh(new T.BoxGeometry(.012,.13,.3),mats.black);ep.position.set(s*w.w/2,w.y+.25,w.z+.07);g.add(ep)}}
  else{const sh=new T.Shape();sh.moveTo(0,0);sh.lineTo(.2,0);sh.lineTo(.22,.07);sh.lineTo(0,.012);
    const lip=new T.ExtrudeGeometry(sh,{depth:w.w*.82,bevelEnabled:false});lip.translate(0,0,-w.w*.41);lip.rotateY(Math.PI/2);lip.rotateY(Math.PI);
    const m=new T.Mesh(lip,mats.paint);m.position.set(0,w.y-.01,w.z);g.add(m)}
  g.traverse(o=>{if(o.isMesh){o.castShadow=true;o.layers.enable(1)}});return g}

export function applyLook(v,id,c,tex){const d=CARS[id],M=v.mats,p=M.paint;
  const S=v.stock||(v.stock={paint:[p.metalness,p.roughness,p.clearcoat,p.clearcoatRoughness,0],rim:M.W_rim.color.clone(),rimFin:[M.W_rim.metalness,M.W_rim.roughness],cal:M.W_cal.color.clone()});
  // paint
  if(c.paint=='stock'&&d.livery){if(p.map!==tex.bmw_d){p.map=tex.bmw_d;p.needsUpdate=true}p.color.setScalar(.5)}
  else{if(p.map){p.map=null;p.needsUpdate=true}p.color.set(c.paint=='stock'?'#b01217':c.paint)}
  finish(p,c.finish,S.paint);
  // wheels
  for(const m of new Set([M.W_rim,M.W_hub].filter(Boolean))){if(m===M.W_hub&&M.W_hub!==M.W_rim){m.color.set(c.rim=='stock'?S.rim:c.rim).multiplyScalar(.35);continue}
    m.color.set(c.rim=='stock'?S.rim:c.rim);const o={stock:S.rimFin,chrome:[1,.12],gloss:[.6,.3],matte:[.35,.72]}[c.rimFin]||[1,.12];m.metalness=o[0];m.roughness=o[1]}
  M.W_cal.color.set(c.cal=='stock'?S.cal:c.cal);
  const k=WHEEL[c.wheel]?.[1]||1;for(const w of v.wheels){w.r0=w.r0||w.r;w.y0=w.y0??w.h.position.y;w.h.scale.setScalar(k);w.h.position.y=w.y0*k;w.r=w.r0*k}
  // windows
  const gl=M.glass,t={light:[0x26313a,.08,0],dark:[0x020303,.10,0],limo:[0x000000,.05,0],mirror:[0x5a6878,.04,.95]}[c.tint]||[0x020303,.1,0];gl.color.setHex(t[0]);gl.roughness=t[1];gl.metalness=t[2];
  // spoiler
  if(v.wing){v.body.remove(v.wing);v.wing=null}if(d.wing&&SPOILER[c.spoiler]&&c.spoiler!='none'){v.wing=spoiler(c.spoiler,d.wing,M);v.body.add(v.wing)}}

// put the numbers on the car
export function applyDrive(car,id,c){Object.assign(car,stats(id,c))}
