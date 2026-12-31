// Use: npm install && node convert.mjs <car.glb> <rule name> <out.json>   (see "Add a car" in the README)
// GLB car -> the game's packed car format (same as a/bmw.json) + measured spec
import {NodeIO} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';import draco3d from 'draco3dgltf';import {MeshoptSimplifier as MS} from 'meshoptimizer';import fs from 'fs';
await MS.ready;
const [,, src, model, out]=process.argv;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'draco3d.decoder':await draco3d.createDecoderModule()});
const doc=await io.read(src);
// ---- per model rules: category for a primitive (or per triangle), which wheel to keep ----
const R={
 concept:{flip:true,wheel:'WheelRearL',budget:{paint:22000,black:12000,chrome:500,glass:1500,head:300,tail:400,plate:40,W_rim:2400,W_hub:400,W_disc:300,W_cal:600},
  cat(node,par,mat,path){if(/Wheel(Front|Rear)[LR]/.test(path)){if(!path.includes('WheelRearL'))return null;return {Rim1:'W_rim',Rim2:'W_hub',Disc:'W_disc',Brake:'W_cal'}[mat]||null}
   if(/(^|\/)Interior/.test(path)||/Wipers$/.test(node))return null;
   return {'Paint 1 Carmine':'paint','Paint 2 Carmine':'black',Glass:'glass',Headlight:'head',Brakelight:'tail',Signallight:'tail',Mirror:'chrome',License:'plate',Mechanical:'black'}[mat]||'black'},
  tri:c=>c}}[model];
const tr=(m,x,y,z,w=1)=>[m[0]*x+m[4]*y+m[8]*z+m[12]*w,m[1]*x+m[5]*y+m[9]*z+m[13]*w,m[2]*x+m[6]*y+m[10]*z+m[14]*w];
const pathOf=n=>{const a=[];for(let p=n;p;p=p.getParentNode?.())a.unshift(p.getName());return a.join('/')};
const G={};const add=(c)=>G[c]||(G[c]={p:[],n:[],i:[]});
let tyre=null;
for(const node of doc.getRoot().listNodes()){const mesh=node.getMesh();if(!mesh)continue;const W=node.getWorldMatrix(),path=pathOf(node),par=node.getParentNode?.()?.getName()||'';
 for(const pr of mesh.listPrimitives()){const mat=pr.getMaterial()?.getName()||'-';const P=pr.getAttribute('POSITION'),N=pr.getAttribute('NORMAL'),I=pr.getIndices();
  // tyre of the kept wheel: measure only
  if(path.includes(R.wheel)&&(/Tire/i.test(mat))){const a=[9,9,9],b=[-9,-9,-9],v=[];for(let k=0;k<P.getCount();k++){let q=tr(W,...P.getElement(k,v));if(R.flip)q=[-q[0],q[1],-q[2]];for(let j=0;j<3;j++){a[j]=Math.min(a[j],q[j]);b[j]=Math.max(b[j],q[j])}}
   if(!tyre)tyre={a,b};else for(let j=0;j<3;j++){tyre.a[j]=Math.min(tyre.a[j],a[j]);tyre.b[j]=Math.max(tyre.b[j],b[j])}continue}
  const c0=R.cat(node.getName(),par,mat,path);if(!c0)continue;
  const pos=[],nor=[],v=[];for(let k=0;k<P.getCount();k++){let q=tr(W,...P.getElement(k,v));let n=N?tr(W,...N.getElement(k,v),0):[0,1,0];if(R.flip){q=[-q[0],q[1],-q[2]];n=[-n[0],n[1],-n[2]]}const l=Math.hypot(...n)||1;pos.push(q);nor.push(n.map(x=>x/l))}
  const idx=I?Array.from(I.getArray()):[...Array(P.getCount()).keys()];
  const det=W[0]*(W[5]*W[10]-W[6]*W[9])-W[4]*(W[1]*W[10]-W[2]*W[9])+W[8]*(W[1]*W[6]-W[2]*W[5]);
  for(let t=0;t<idx.length;t+=3){const T=[idx[t],idx[t+1],idx[t+2]];if(det<0)T.reverse();const zc=(pos[T[0]][2]+pos[T[1]][2]+pos[T[2]][2])/3;const c=R.tri(c0,zc);const g=add(c);
   for(const k of T){g.i.push(g.p.length/3);g.p.push(...pos[k]);g.n.push(...nor[k])}}}}
// ---- measure the wheel ----
const wc=[(tyre.a[0]+tyre.b[0])/2,(tyre.a[1]+tyre.b[1])/2,(tyre.a[2]+tyre.b[2])/2],r=(tyre.b[1]-tyre.a[1])/2,w=(tyre.b[0]-tyre.a[0])/2,ground=tyre.a[1];
// ---- weld, simplify, pack ----
const b64=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength).toString('base64');
const parts=[];const info={};
for(const c in G){const g=G[c],isW=c.startsWith('W_');
 // move: wheel parts to the wheel's own middle; body so the tyres stand on y=0
 for(let k=0;k<g.p.length;k+=3){if(isW){g.p[k]-=wc[0];g.p[k+1]-=wc[1];g.p[k+2]-=wc[2]}else g.p[k+1]-=ground}
 // weld equal vertices (same place and same normal)
 const map=new Map(),P=[],Nn=[],I=new Uint32Array(g.i.length);
 for(let k=0;k<g.i.length;k++){const j=g.i[k]*3;const key=g.p.slice(j,j+3).map(x=>Math.round(x*1e4)).join();let q=map.get(key);if(q===undefined){q=P.length/3;map.set(key,q);P.push(g.p[j],g.p[j+1],g.p[j+2]);Nn.push(g.n[j],g.n[j+1],g.n[j+2])}I[k]=q}
 const pos=new Float32Array(P);P.push=function(...a){for(const x of a)Array.prototype.push.call(this,x);return this.length};Nn.push=P.push;const want=(R.budget[c]||1000)*3;let ix=I;
 if(I.length>want){const [s,err]=MS.simplifyWithAttributes(I,pos,3,new Float32Array(Nn),3,[.3,.3,.3],null,want,process.env.ERR?+process.env.ERR:.01,[]);ix=s;info[c]=`${I.length/3}->${s.length/3} err ${err.toFixed(4)}`}else info[c]=`${I.length/3}`;
 // fresh normals: average the faces around a corner, but only those within 45 degrees of this face
 {const fn=[];for(let k=0;k<ix.length;k+=3){const a=ix[k]*3,b=ix[k+1]*3,c=ix[k+2]*3;const ux=P[b]-P[a],uy=P[b+1]-P[a+1],uz=P[b+2]-P[a+2],vx=P[c]-P[a],vy=P[c+1]-P[a+1],vz=P[c+2]-P[a+2];fn.push(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx)}
  const around=new Map();for(let k=0;k<ix.length;k++){const v=ix[k];(around.get(v)||around.set(v,[]).get(v)).push((k/3)|0)}
  const P2=[],N2=[],I2=new Uint32Array(ix.length),cache=new Map();
  for(let k=0;k<ix.length;k++){const v=ix[k],f=(k/3)|0;const fx=fn[f*3],fy=fn[f*3+1],fz=fn[f*3+2],fl=Math.hypot(fx,fy,fz)||1;let nx=0,ny=0,nz=0;const grp=[];for(const o of around.get(v)){const ox=fn[o*3],oy=fn[o*3+1],oz=fn[o*3+2],ol=Math.hypot(ox,oy,oz)||1;if((ox*fx+oy*fy+oz*fz)/(ol*fl)>.7){nx+=ox;ny+=oy;nz+=oz;grp.push(o)}}
   const l=Math.hypot(nx,ny,nz)||1;nx/=l;ny/=l;nz/=l;const key=v+'|'+Math.round(nx*30)+','+Math.round(ny*30)+','+Math.round(nz*30);let q=cache.get(key);if(q===undefined){q=P2.length/3;cache.set(key,q);P2.push(P[v*3],P[v*3+1],P[v*3+2]);N2.push(nx,ny,nz)}I2[k]=q}
  P.length=0;P.push(...P2);Nn.length=0;Nn.push(...N2);ix=I2}
 // keep only used vertices
 const re=new Map(),Q=[],M=[],J=new Uint32Array(ix.length);for(let k=0;k<ix.length;k++){let q=re.get(ix[k]);if(q===undefined){q=Q.length/3;re.set(ix[k],q);const j=ix[k]*3;Q.push(P[j],P[j+1],P[j+2]);M.push(Nn[j],Nn[j+1],Nn[j+2])}J[k]=q}
 const rr=Q.reduce((a,x)=>Math.max(a,Math.abs(x)),0)*1.0001;
 parts.push({name:c,r:+rr.toFixed(5),p:b64(Int16Array.from(Q,x=>Math.round(x/rr*32767))),n:b64(Int8Array.from(M,x=>Math.round(x*127))),i:b64(J)})}
// lamps: middle of each side
const side=(c,s)=>{const g=G[c];if(!g)return null;let n=0,x=0,y=0,z=0;for(let k=0;k<g.p.length;k+=3)if(g.p[k]*s>0){x+=g.p[k];y+=g.p[k+1];z+=g.p[k+2];n++}return n?[x/n,y/n,z/n].map(v=>+v.toFixed(3)):null};
let zb=[9,-9],xm=0,ym=0;{const g=G.paint;for(let k=0;k<g.p.length;k+=3){zb[0]=Math.min(zb[0],g.p[k+2]);zb[1]=Math.max(zb[1],g.p[k+2]);xm=Math.max(xm,Math.abs(g.p[k]));ym=Math.max(ym,g.p[k+1])}}
const spec={wh:{x:+Math.abs(wc[0]).toFixed(3),y:+(wc[1]-ground).toFixed(3),r:+r.toFixed(3)},tyreW:+w.toFixed(3),head:side('head',-1),tail:side('tail',-1),len:zb.map(v=>+v.toFixed(3)),halfW:+xm.toFixed(3),top:+ym.toFixed(3)};
fs.writeFileSync(out,JSON.stringify(parts));
console.log(JSON.stringify(info,null,1));console.log('spec',JSON.stringify(spec),'rear wheel z',wc[2].toFixed(3));console.log('size',fs.statSync(out).size);
