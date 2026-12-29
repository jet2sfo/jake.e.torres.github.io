import * as T from 'three';
import {LineSegments2} from 'three/examples/jsm/lines/LineSegments2.js';
import {LineSegmentsGeometry} from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import {LineMaterial} from 'three/examples/jsm/lines/LineMaterial.js';
import {toCreasedNormals,mergeVertices,mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Units are roughly metres. x runs nose to tail, y is up, z is out along the wing.
const V=(x,y,z)=>new T.Vector3(x,y,z), RED=new T.Color('#ff3b36'), WHITE=new T.Color('#f4f4f7');
const lerp=(a,b,t)=>a+(b-a)*t, clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
const smooth=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;

export function start(canvas,{still=false}={}){
  const R=new T.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'high-performance'});
  R.setClearColor(0,0);
  const scene=new T.Scene(), cam=new T.PerspectiveCamera(26,2,1,200), jet=new T.Group(), rig=new T.Group();
  rig.add(jet); scene.add(rig); jet.position.set(-9.3,0,0);
  scene.add(new T.HemisphereLight('#aab0c4','#1a0708',1.1));
  const key=new T.DirectionalLight('#ffffff',2.6); key.position.set(-6,14,10); scene.add(key);
  const rim=new T.DirectionalLight('#ff2f2a',1.15); rim.position.set(8,-9,7); scene.add(rim);

  const mats=[], res=new T.Vector2(1,1), parts=[];
  const line=(w,o,color=WHITE,xray=false)=>{const m=new LineMaterial({color,linewidth:w,transparent:true,opacity:o,depthWrite:false});
    if(xray){m.depthFunc=T.GreaterDepth} m.resolution=res; mats.push(m); return m};
  const edge=line(1.5,.95), panel=line(1,.36), redLine=line(1.7,1,RED), ghost=line(1,.2,WHITE,true), ghostRed=line(1.2,.42,RED,true);
  const skin=(c,o={})=>new T.MeshStandardMaterial({color:c,roughness:.5,metalness:.45,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:2,polygonOffsetUnits:2,...o});
  const body=skin('#24252b'), dark=skin('#141518'), metal=skin('#3a3b42',{metalness:.7,roughness:.35}), hot=skin('#5a1013',{emissive:'#d8201c',emissiveIntensity:.75}),
    glass=skin('#7a1518',{transparent:true,opacity:.42,emissive:'#b01815',emissiveIntensity:.25,roughness:.15});

  // A white rim that hugs the silhouette from any angle.
  const hull=(color)=>new T.ShaderMaterial({side:T.BackSide,uniforms:{c:{value:color.clone()},r:{value:res},w:{value:2.3}},
    vertexShader:'uniform vec2 r;uniform float w;void main(){vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);vec3 n=normalize(normalMatrix*normal);vec2 d=(projectionMatrix*vec4(n,0.)).xy;d=length(d)>1e-5?normalize(d):vec2(0.);p.xy+=d*w*2./r*p.w;gl_Position=p;}',
    fragmentShader:'uniform vec3 c;void main(){gl_FragColor=vec4(c,1.);}'});

  function part(name,off,at,dur=1.1){const g=new T.Group(); g.name=name; jet.add(g);
    const p={g,off:V(...off),at,dur,hulls:[],base:WHITE}; parts.push(p); return p}
  function mesh(p,geo,mat,{outline=true,color=WHITE,crease=.5,rim=null}={}){
    const shade=toCreasedNormals(geo,crease); const m=new T.Mesh(shade,mat); p.g.add(m);
    if(outline){const g=(rim||geo).clone(); g.deleteAttribute('normal'); g.deleteAttribute('uv'); const w=mergeVertices(g,1e-3); w.computeVertexNormals();
      const h=hull(color); const o=new T.Mesh(w,h); if(mat===glass){h.transparent=true;o.renderOrder=6;m.renderOrder=5} p.g.add(o); p.hulls.push({m:h,c:color})}
    return m}
  // Lines are collected per part and style, then drawn together to keep the animation smooth.
  function lines(p,segs,mat){const m=p.lines||=new Map(); if(!m.has(mat))m.set(mat,[]); const a=m.get(mat); for(const v of segs)a.push(v.x,v.y,v.z)}
  const flush=()=>parts.forEach(p=>p.lines?.forEach((a,mat)=>{if(!a.length)return; const g=new LineSegmentsGeometry(); g.setPositions(a); const l=new LineSegments2(g,mat); l.frustumCulled=false; p.g.add(l)}));
  const poly=(pts,close)=>{const s=[]; for(let i=0;i<pts.length-(close?0:1);i++)s.push(pts[i],pts[(i+1)%pts.length]); return s};

  // ---- lofted bodies: st = [x, halfWidth, top, bottom, chineHeight]
  const HALF=16;
  function ring(s,k=1,cz=0,up=1.62,lo=2.9){const [x,w,t,b,c=0]=s, out=[];
    const half=[]; for(let i=0;i<=HALF;i++){const a=i/HALF*Math.PI; const cs=Math.cos(a), sn=Math.sin(a); const e=cs>=0?2/up:2/lo;
      half.push([w*Math.pow(Math.abs(sn),e), c+(cs>=0?(t-c)*Math.pow(cs,e):-(b+c)*Math.pow(-cs,e))])}
    for(const [z,y] of half) out.push(V(x,y*k,cz+z*k));
    for(let i=HALF-1;i>0;i--) out.push(V(x,half[i][1]*k,cz-half[i][0]*k)); return out}
  function sample(st,x){let i=0; while(i<st.length-2&&x>st[i+1][0])i++; const p0=st[Math.max(0,i-1)],a=st[i],b=st[i+1],p3=st[Math.min(st.length-1,i+2)], t=clamp((x-a[0])/(b[0]-a[0]));
    return a.map((_,k)=>{if(k===0)return x; const m1=(b[k]-p0[k])/((b[0]-p0[0])||1)*(b[0]-a[0]),m2=(p3[k]-a[k])/((p3[0]-a[0])||1)*(b[0]-a[0]),t2=t*t,t3=t2*t;
      return (2*t3-3*t2+1)*a[k]+(t3-2*t2+t)*m1+(-2*t3+3*t2)*b[k]+(t3-t2)*m2})}
  function loft(rings,cap0=true,cap1=true){const pos=[],idx=[],M=rings[0].length; rings.forEach(r=>r.forEach(v=>pos.push(v.x,v.y,v.z)));
    for(let i=0;i<rings.length-1;i++)for(let j=0;j<M;j++){const a=i*M+j,b=i*M+(j+1)%M,c=a+M,d=b+M; idx.push(a,b,c,b,d,c)}
    const cap=(i,f)=>{const n=pos.length/3,c=rings[i].reduce((s,v)=>s.add(v),V(0,0,0)).divideScalar(M); pos.push(c.x,c.y,c.z); for(let j=0;j<M;j++){const a=i*M+j,b=i*M+(j+1)%M; f?idx.push(n,b,a):idx.push(n,a,b)}};
    if(cap0)cap(0,true); if(cap1)cap(rings.length-1,false);
    const g=new T.BufferGeometry(); g.setAttribute('position',new T.Float32BufferAttribute(pos,3)); g.setIndex(idx); g.computeVertexNormals(); return g}
  const range=(a,b,n)=>Array.from({length:n+1},(_,i)=>lerp(a,b,i/n));

  const FUS=[[0,.03,.0,.06,-.03],[.5,.27,.17,.2,-.03],[1.3,.52,.4,.36,-.03],[2.4,.78,.63,.52,-.02],[3.7,.97,.82,.66,0],[5.1,1.12,.96,.76,.03],[6.5,1.4,1.06,.82,.08],[7.8,1.86,1.12,.84,.12],[9.4,2.12,1.08,.84,.14],[11.4,2.16,1.0,.8,.14],[13,2.14,.9,.74,.13],[15,1.98,.76,.6,.11],[16.9,1.7,.54,.44,.08]];
  const R_=(x,k=1)=>ring(sample(FUS,x),k);
  function section(p,a,b,frames,mat=body){const rs=range(a,b,Math.max(6,Math.round((b-a)*5))).map(x=>R_(x)); mesh(p,loft(rs,a>0,true),mat,{rim:loft(rs,false,false)});
    if(a>0)lines(p,poly(R_(a,1.002),true),edge); lines(p,poly(R_(b,1.002),true),edge);
    frames.forEach(x=>lines(p,poly(R_(x,1.004),true),panel));
    for(const j of [HALF/2,2*HALF-HALF/2]) lines(p,poly(rs.map(r=>r[j])),edge);
    for(const j of [4,HALF*2-4,11,HALF*2-11]) lines(p,poly(rs.map(r=>r[j])),panel)}
  function door(p,x0,x1,j0,j1,mat=panel){ // panel outline lying on the skin
    const at=(x,j)=>{const r=R_(x,1.006),f=Math.floor(j),t=j-f,M=r.length; return r[(f+M)%M].clone().lerp(r[(f+1+M)%M],t)};
    const s=[...range(x0,x1,6).map(x=>at(x,j0)),...range(j0,j1,6).map(j=>at(x1,j)),...range(x1,x0,6).map(x=>at(x,j1)),...range(j1,j0,6).map(j=>at(x0,j))]; lines(p,poly(s),mat)}
  const both=(f)=>{f(1);f(-1)}, J=(j,s)=>s>0?j:2*HALF-j;

  // ---- wing-like surfaces
  function surf({root,span,cr,ct,sweep,thick,n}){const N=V(...n).normalize(), S=V(...span);
    const P=(c,s,side)=>{const ch=lerp(cr,ct,s), th=thick*lerp(1,.35,s)*Math.pow(Math.max(0,4*c*(1-c)),.75)*.5; return V(...root).addScaledVector(S,s).add(V(sweep*s+c*ch,0,0)).addScaledVector(N,side*th)};
    return {P,piece(p,c0,c1,s0,s1,mat=body,o={}){const nc=8,ns=6,pos=[],idx=[]; const id=(k,i,j)=>k*(nc+1)*(ns+1)+j*(nc+1)+i;
      for(const k of [1,-1])for(let j=0;j<=ns;j++)for(let i=0;i<=nc;i++){const v=P(lerp(c0,c1,i/nc),lerp(s0,s1,j/ns),k); pos.push(v.x,v.y,v.z)}
      for(let j=0;j<ns;j++)for(let i=0;i<nc;i++){const a=id(0,i,j),b=id(0,i+1,j),c=id(0,i,j+1),d=id(0,i+1,j+1); idx.push(a,b,c,b,d,c); const e=id(1,i,j),f=id(1,i+1,j),g=id(1,i,j+1),h=id(1,i+1,j+1); idx.push(e,g,f,f,g,h)}
      const wall=(a,b,c,d)=>idx.push(a,c,b,b,c,d); for(let i=0;i<nc;i++){wall(id(0,i,0),id(0,i+1,0),id(1,i,0),id(1,i+1,0));wall(id(0,i,ns),id(1,i,ns),id(0,i+1,ns),id(1,i+1,ns))}
      for(let j=0;j<ns;j++){wall(id(0,0,j),id(1,0,j),id(0,0,j+1),id(1,0,j+1));wall(id(0,nc,j),id(0,nc,j+1),id(1,nc,j),id(1,nc,j+1))}
      const g=new T.BufferGeometry(); g.setAttribute('position',new T.Float32BufferAttribute(pos,3)); g.setIndex(idx); g.computeVertexNormals(); mesh(p,g,mat,{outline:false,crease:.35});
      const m=o.red?redLine:edge; for(const k of [1,-1]){const w=(c,s)=>P(c,s,k*1.02); lines(p,poly([...range(c0,c1,8).map(c=>w(c,s0)),...range(c0,c1,8).reverse().map(c=>w(c,s1))],true),m);
        for(const c of o.spars||[])lines(p,poly(range(s0,s1,6).map(s=>w(c,s))),panel); for(const s of o.ribs||[])lines(p,poly(range(c0,c1,8).map(c=>w(c,s))),panel)}}}}

  // ================= PARTS (offset when apart, when it starts to move in, seconds) =================
  let t=1.5; const next=(d=.42)=>{const r=t; t+=d; return r};
  // centre fuselage is the anchor
  const mid=part('centre',[0,0,0],0); section(mid,6.5,13,[7.6,8.8,10.2,11.6]);
  both(s=>{door(mid,8.1,9.5,J(2.2,s),J(5,s));door(mid,10.4,11.4,J(2.2,s),J(5,s));door(mid,8.2,11.2,J(12.2,s),J(15.3,s))});
  // bulkheads
  for(const [x,o,k] of [[6.5,-1.5,.93],[13,1.7,.93]]){const p=part('bulkhead',[o,0,0],next(.25)); const a=R_(x,k),b=R_(x,k*.8),d=.09; const sh=(r,q)=>r.map(v=>v.clone().add(V(q,0,0)));
    const g=loft([sh(a,-d),sh(a,d),sh(b,d),sh(b,-d),sh(a,-d)],false,false); mesh(p,g,metal,{outline:false}); for(const r of [sh(a,-d),sh(a,d),sh(b,-d),sh(b,d)])lines(p,poly(r,true),redLine)}
  // engines
  const eng=(s)=>{const z=.86*s,p=part('engine',[4.6,-2.9,s*1.5],s>0?next(.3):next(.55),1.4); const cyl=(x0,x1,r0,r1,m)=>{const rr=(x,r)=>Array.from({length:32},(_,i)=>V(x,.08+r*Math.cos(i/32*2*Math.PI),z+r*Math.sin(i/32*2*Math.PI))); mesh(p,loft([rr(x0,r0),rr(lerp(x0,x1,.5),(r0+r1)/2),rr(x1,r1)]),m); return rr};
    const c=cyl(10.6,12.4,.64,.6,metal); cyl(12.4,13.6,.6,.52,dark); cyl(13.6,15,.55,.55,hot); cyl(15,16.7,.52,.58,metal);
    for(const x of [10.6,11,11.4,11.9,12.4,12.8,13.2,13.6,15,15.6,16.2,16.7]){const h=x>=13.6&&x<=15,q=poly(c(x,x<12.4?.655:x<13.6?.6:.6),true); lines(p,q,h?redLine:panel); lines(p,q,h?ghostRed:ghost)}
    const bl=[]; for(let i=0;i<26;i++){const a=i/26*2*Math.PI; bl.push(V(10.56,.08+.16*Math.cos(a),z+.16*Math.sin(a)),V(10.5,.08+.62*Math.cos(a+.22),z+.62*Math.sin(a+.22)))} lines(p,bl,edge); lines(p,poly(c(10.55,.16),true),redLine)};
  both(eng);
  // aft fuselage
  const aft=part('aft',[3.3,0,0],next(.45),1.3); section(aft,13,16.9,[14,15.2,16.1]); both(s=>{door(aft,13.4,14.8,J(2.4,s),J(5,s));door(aft,13.5,15.2,J(11,s),J(14.5,s))});
  // forward fuselage with cockpit inside
  const fwd=part('forward',[-3,0,0],next(.45),1.3); section(fwd,2.4,6.5,[3.4,4.6,5.6]);
  both(s=>{door(fwd,2.8,3.9,J(4.6,s),J(7,s));door(fwd,4.3,5.3,J(5,s),J(7.2,s));door(fwd,3,4.7,J(11.5,s),J(14.6,s))});
  // cockpit: seat and pilot
  const pit=part('cockpit',[-3,2.1,0],next(.4)); const box=(w,h,d,x,y,z,r=0)=>{const g=new T.BoxGeometry(w,h,d); g.rotateZ(r); g.translate(x,y,z); return g};
  mesh(pit,box(.16,.85,.5,5.35,1.15,0,-.28),dark); mesh(pit,box(.6,.14,.5,4.95,.86,0),dark); mesh(pit,box(.3,.3,.62,3.95,.86,0),dark);
  const head=new T.SphereGeometry(.2,20,14); head.translate(5.02,1.36,0); mesh(pit,head,metal);
  // radar and nose cone
  const radar=part('radar',[-4.3,0,0],next(.35)); {const r=x=>R_(x,.82).map(v=>v.clone()); const a=R_(2.3,.8),b=R_(2.3,.8).map(v=>v.clone().add(V(-.12,0,0))); mesh(radar,loft([b,a]),hot,{color:RED}); const g=[]; for(let i=-4;i<=4;i++){const z=i*.13,h=.4*Math.sqrt(1-Math.pow(i/5,2)); g.push(V(2.15,-h+.04,z),V(2.15,h+.04,z)); g.push(V(2.15,z*.85+.04,-h*1.35),V(2.15,z*.85+.04,h*1.35))} lines(radar,g,redLine)}
  const nose=part('nose',[-6.6,0,0],next(.5),1.3); section(nose,0,2.4,[.8,1.6]);
  // canopy
  const can=part('canopy',[-3,3.7,0],next(.5),1.2); {const C=[[3.15,.03,.8,-.7,.74],[3.6,.34,1.12,-.66,.7],[4.3,.52,1.45,-.62,.68],[5,.58,1.6,-.6,.68],[5.8,.52,1.5,-.62,.7],[6.6,.34,1.24,-.7,.78],[7.3,.04,1.02,-.86,.9]]; const rs=range(3.15,7.3,26).map(x=>ring(sample(C,x),1,0,2,2)); mesh(can,loft(rs),glass,{color:RED}); for(const x of [3.95,6.05])lines(can,poly(ring(sample(C,x),1.004,0,2,2).filter((_,j)=>j<=8||j>=24).sort((a,b)=>a.z-b.z)),redLine); for(const j of [8,24])lines(can,poly(rs.map(r=>r[j])),redLine)}
  // intakes
  both(s=>{const p=part('intake',[-1.6,-.5,s*2.5],s>0?next(.18):next(.5)); const q=(x,z0,z1,y0,y1)=>[V(x,y1,s*z0),V(x,y1-.04,s*z1),V(x,lerp(y0,y1,.45),s*(z1+.1)),V(x,y0,s*(z1-.28)),V(x,y0,s*z0)];
    const a=q(5.6,1.12,1.9,-.72,.42).map((v,i)=>v.add(V(i===3||i===4?.55:i===2?.2:0,0,0))),b=q(7.2,1.2,2.06,-.82,.46),c=q(9.4,1.3,2.08,-.84,.42); mesh(p,loft([a,b,c],false,false),body,{crease:.2,outline:false}); for(const r of [a])lines(p,poly(r,true),redLine); lines(p,poly(c,true),panel); lines(p,poly(b,true),panel); for(let i=0;i<5;i++)lines(p,poly([a[i],b[i],c[i]]),edge);
    const back=a.map(v=>v.clone().lerp(b[a.indexOf(v)],.55)); const f=loft([back,back.map(v=>v.clone().add(V(.02,0,0)))]); mesh(p,f,hot,{outline:false})});
  // wings
  const W=s=>surf({root:[8.5,.14,s*2.05],span:[0,-.12,s*4.75],cr:6.9,ct:1.7,sweep:4.15,thick:.42,n:[0,1,0]});
  both(s=>{const w=W(s),p=part('wing',[.4,0,s*3.6],s>0?next(.2):next(.55),1.4); w.piece(p,.11,.75,0,1,body,{spars:[.27,.43,.6],ribs:[.16,.33,.5,.67,.84]})});
  both(s=>{const w=W(s),p=part('slat',[-1.6,0,s*4.6],s>0?next(.1):next(.25),1); w.piece(p,0,.105,.06,.98,body,{red:true})});
  both(s=>{const w=W(s),a=part('flap',[2.2,0,s*3.9],s>0?next(.1):next(.2),1); w.piece(a,.76,1,.02,.5,body,{ribs:[.18,.34]}); const b=part('aileron',[2.4,0,s*5.1],s>0?next(.1):next(.35),1); w.piece(b,.76,1,.52,.98,body,{ribs:[.67,.82]})});
  // tails
  const F=s=>surf({root:[12.5,.62,s*1.55],span:[0,2.95,s*1.5],cr:3.5,ct:1.45,sweep:1.9,thick:.24,n:[0,-1.5*s,2.95]});
  both(s=>{const f=F(s),p=part('fin',[3.4,2.7,s*1.6],s>0?next(.18):next(.4),1.2); f.piece(p,0,.7,0,1,body,{spars:[.25,.48],ribs:[.25,.5,.75]}); const r=part('rudder',[5,3,s*1.8],t-.1,1); f.piece(r,.72,1,.04,.94,body,{red:true})});
  const H=s=>surf({root:[14.7,.02,s*1.8],span:[0,-.05,s*2.9],cr:3.6,ct:1.15,sweep:2.35,thick:.2,n:[0,1,0]});
  both(s=>{const p=part('stab',[5,-.3,s*3],s>0?next(.18):next(.4),1.2); H(s).piece(p,0,1,.02,1,body,{spars:[.3,.62],ribs:[.33,.66]})});
  // nozzles
  both(s=>{const z=.86*s,p=part('nozzle',[7.4,-.6,s*.7],s>0?next(.15):next(.1),1.2); const q=(x,h,w)=>[V(x,h+.08,z-w),V(x,h+.08,z+w),V(x,-h+.04,z+w),V(x,-h+.04,z-w)]; const a=q(16.6,.44,.62),b=q(17.5,.36,.6),c=q(18.3,.14,.56); mesh(p,loft([a,b,c],true,false),metal,{outline:false,crease:.2}); for(const r of [a,b])lines(p,poly(r,true),edge); lines(p,poly(c,true),redLine); for(let i=0;i<4;i++)lines(p,poly([a[i],b[i],c[i]]),edge); mesh(p,loft([q(17.6,.3,.56),q(17.62,.3,.56)]),hot,{outline:false})});

  flush();
  // dashed guide lines showing where each part goes
  const dash=new T.LineDashedMaterial({color:'#ff4f4a',transparent:true,opacity:.55,dashSize:.22,gapSize:.16,depthWrite:false});
  parts.forEach(p=>{if(p.off.lengthSq()<1)return; const c=new T.Box3().setFromObject(p.g).getCenter(V(0,0,0)); jet.worldToLocal(c); p.c=c; const g=new T.BufferGeometry().setFromPoints([c,c.clone().add(p.off)]); p.guide=new T.Line(g,dash); p.guide.frustumCulled=false; jet.add(p.guide)});
  const END=Math.max(...parts.map(p=>p.at+p.dur));

  // ---- camera: [yaw, pitch, roll, distance, shiftX, shiftY]
  let wide=true, W0=1,H0=1;
  const pose=()=>wide?{a:[-.88,.36,-.40,41,-3.6,-1.6],b:[-.70,.22,-.42,21.5,-2.3,-1.0]}:{a:[-.88,.38,-.34,74,.4,-6.4],b:[-.72,.24,-.42,50,-.3,-5.2]};
  function resize(){const w=canvas.clientWidth,h=canvas.clientHeight; if(!w||!h||(w===W0&&h===H0))return; W0=w;H0=h; wide=w>760; R.setPixelRatio(Math.min(devicePixelRatio||1,wide?1.75:2)); R.setSize(w,h,false); res.set(w,h); mats.forEach(m=>{m.linewidth=(m.w0??=m.linewidth)*(wide?1:.75)}); parts.forEach(p=>p.hulls.forEach(q=>q.m.uniforms.w.value=wide?2.1:1.5)); cam.aspect=w/h; cam.updateProjectionMatrix()}
  const mouse={x:0,y:0,sx:0,sy:0};
  function draw(time){ resize(); const e=still?END+1:time;
    for(const p of parts){const k=smooth(clamp((e-p.at)/p.dur)), intro=still?0:Math.pow(1-clamp(e/1.3),3)*.35; p.g.position.copy(p.off).multiplyScalar((1-k)*(1+intro));
      const since=e-p.at-p.dur, moving=k>0&&k<1, glow=moving?1:since>=0?clamp(1-since/.7):0; for(const h of p.hulls)h.m.uniforms.c.value.copy(h.c).lerp(RED,p.off.lengthSq()?glow:0);
      if(p.guide){p.guide.visible=k<.995; const q=p.guide.geometry.attributes.position; const v=p.c.clone().add(p.g.position); q.setXYZ(1,v.x,v.y,v.z); q.needsUpdate=true; p.guide.computeLineDistances()}}
    const {a,b}=pose(), k=smooth(clamp((e-3)/(END-2))), v=a.map((x,i)=>lerp(x,b[i],k)); const idle=still?0:clamp((e-END-1)/3);
    mouse.sx+=(mouse.x-mouse.sx)*.05; mouse.sy+=(mouse.y-mouse.sy)*.05;
    rig.rotation.set(0,0,0); rig.rotation.order='ZXY'; rig.rotation.y=v[0]*-1+Math.sin(e*.35)*.035*idle+mouse.sx*.10; rig.rotation.x=v[1]+Math.sin(e*.27+1)*.018*idle+mouse.sy*.05; rig.rotation.z=v[2]+Math.sin(e*.4)*.012*idle;
    cam.position.set(v[4],v[5]-Math.sin(e*.6)*.12*idle,v[3]); cam.lookAt(v[4],v[5]-Math.sin(e*.6)*.12*idle,0); R.render(scene,cam)}
  return {draw,END,mouse,resize,info:R.info}
}
