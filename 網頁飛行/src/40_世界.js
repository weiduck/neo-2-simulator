// ================= 40 世界：地面、水、樹、設施、光圈（公園是虛構的；校園地圖另外在最下面那一段） =================
const mkCanvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
const canvasTex=(c,flipY=true)=>{const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;t.flipY=flipY;return t;};
const std=(c,r=0.85,m=0,o)=>new THREE.MeshStandardMaterial(Object.assign({color:c,roughness:r,metalness:m},o||{}));
// 步道（只是畫在地上，不影響飛行）
const WALKS=[
  [[0,0],[20,6.5],[42,9],[62,4],[80,-7],[93.75,-17.1]],
  [[74.25,-50.9],[57,-72],[38,-92.5],[24,-100.5],[16,-104]],
  [[16,-104],[-3,-97.5],[-12,-93],[-46,-76],[-60,-58],[-61,-30],[-61,-8]],
  [[0,0],[-13,20],[-22,31]],
  [[93.75,-17.1],[112,-22],[128,-50],[130,-85],[118,-108],[100,-115]]];

// ---- 地面貼圖：草地、步道、池邊沙地、樹下陰影 ----
const GN=2048,GS=GN/(2*TG.half),gpx=v=>(v+TG.half)*GS;
const groundTex=IS_SCHOOL?null:(()=>{
  const c=mkCanvas(GN,GN),g=c.getContext('2d'),r=rng32(99);
  g.fillStyle='#6d9a43';g.fillRect(0,0,GN,GN);
  const blob=(x,y,rad,col,a)=>{const gr=g.createRadialGradient(x,y,0,x,y,rad);gr.addColorStop(0,`rgba(${col},${a})`);gr.addColorStop(1,`rgba(${col},0)`);g.fillStyle=gr;g.fillRect(x-rad,y-rad,rad*2,rad*2);};
  for(let i=0;i<2400;i++){const t=r();blob(r()*GN,r()*GN,10+r()*46,t<0.4?'84,128,50':t<0.75?'132,172,78':'158,166,84',0.10+r()*0.16);}
  // 池邊
  {const x=gpx(POND.x),y=gpx(POND.z),gr=g.createRadialGradient(x,y,11*GS,x,y,21*GS);
   gr.addColorStop(0,'rgba(84,78,56,1)');gr.addColorStop(0.32,'rgba(150,136,96,1)');gr.addColorStop(0.62,'rgba(196,180,132,1)');gr.addColorStop(0.8,'rgba(190,176,128,.85)');gr.addColorStop(1,'rgba(150,160,90,0)');
   g.fillStyle=gr;g.beginPath();g.arc(x,y,21*GS,0,6.3);g.fill();}
  // 步道
  g.lineCap='round';g.lineJoin='round';
  for(const pass of[0,1])for(const w of WALKS){g.strokeStyle=pass?'#d3c4a0':'rgba(92,104,58,.55)';g.lineWidth=(pass?2.5:3.5)*GS;g.beginPath();g.moveTo(gpx(w[0][0]),gpx(w[0][1]));
    for(let i=1;i<w.length-1;i++){const mx=(w[i][0]+w[i+1][0])/2,mz=(w[i][1]+w[i+1][1])/2;g.quadraticCurveTo(gpx(w[i][0]),gpx(w[i][1]),gpx(mx),gpx(mz));}
    const e=w[w.length-1];g.lineTo(gpx(e[0]),gpx(e[1]));g.stroke();}
  // 停機坪周圍的小廣場
  g.fillStyle='rgba(92,104,58,.55)';g.beginPath();g.arc(gpx(0),gpx(0),6.1*GS,0,6.3);g.fill();
  g.fillStyle='#cfc6ae';g.beginPath();g.arc(gpx(0),gpx(0),5.6*GS,0,6.3);g.fill();
  // 球場底、建築和樹的地面陰影
  g.fillStyle='rgba(60,110,40,.5)';g.fillRect(gpx(FIELD.x-FIELD.hx-1.5),gpx(FIELD.z-FIELD.hz-1.5),(FIELD.hx*2+3)*GS,(FIELD.hz*2+3)*GS);
  blob(gpx(PAV.x),gpx(PAV.z),6*GS,'30,40,20',0.5);blob(gpx(KIOSK.x),gpx(KIOSK.z),6*GS,'30,40,20',0.5);blob(gpx(TOWER.x),gpx(TOWER.z),5*GS,'30,40,20',0.5);
  for(const t of TREES)blob(gpx(t.x-SUN_DIR.x*1.2),gpx(t.z-SUN_DIR.z*1.2),t.cr*(t.kind?1.15:1.45)*GS,'22,44,16',0.5);
  return canvasTex(c,false);})();
// 近看用的細紋（重複貼）
const detailTex=IS_SCHOOL?null:(()=>{
  const N=256,c=mkCanvas(N,N),g=c.getContext('2d'),im=g.createImageData(N,N),r=rng32(5);
  const grid=n=>{const a=new Float32Array(n*n);for(let i=0;i<a.length;i++)a[i]=r();return (x,y)=>{const fx=x/N*n,fy=y/N*n,i=fx|0,j=fy|0,u=fx-i,v=fy-j,i1=(i+1)%n,j1=(j+1)%n;return lerp(lerp(a[j*n+i],a[j*n+i1],u),lerp(a[j1*n+i],a[j1*n+i1],u),v);};};
  const a=grid(96),b=grid(12),e=grid(40);
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){const o=(y*N+x)*4;im.data[o]=255*(0.5*r()+0.5*a(x,y));im.data[o+1]=255*(0.6*b(x,y)+0.4*e(x,y));im.data[o+2]=0;im.data[o+3]=255;}
  g.putImageData(im,0,0);const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;return t;})();

// ---- 地形：和物理用同一組三角形 ----
if(!IS_SCHOOL){const n1=TG.n+1,P=new Float32Array(n1*n1*3),U=new Float32Array(n1*n1*2),C=new Float32Array(n1*n1*3),I=new Uint32Array(TG.n*TG.n*6);
 for(let j=0;j<n1;j++)for(let i=0;i<n1;i++){const k=j*n1+i,x=i*TG.c-TG.half,z=j*TG.c-TG.half,h=TG.h[k];
   P[k*3]=x;P[k*3+1]=h;P[k*3+2]=z;U[k*2]=i/TG.n;U[k*2+1]=j/TG.n;
   const hx=TG.h[j*n1+Math.min(TG.n,i+1)]-TG.h[j*n1+Math.max(0,i-1)],hz=TG.h[Math.min(TG.n,j+1)*n1+i]-TG.h[Math.max(0,j-1)*n1+i],sl=Math.hypot(hx,hz)/(2*TG.c);
   const far=smooth((Math.hypot(x,z)-165)/60),st=smooth((sl-0.25)/0.5);
   C[k*3]=lerp(1,0.60,far)*lerp(1,0.86,st);C[k*3+1]=lerp(1,0.80,far)*lerp(1,0.80,st);C[k*3+2]=lerp(1,0.66,far)*lerp(1,0.70,st);}
 let o=0;for(let j=0;j<TG.n;j++)for(let i=0;i<TG.n;i++){const a=j*n1+i,b=a+1,c=a+n1,d=c+1;I[o++]=a;I[o++]=c;I[o++]=b;I[o++]=b;I[o++]=c;I[o++]=d;}
 const G0=new THREE.BufferGeometry();G0.setAttribute('position',new THREE.BufferAttribute(P,3));G0.setAttribute('uv',new THREE.BufferAttribute(U,2));G0.setAttribute('color',new THREE.BufferAttribute(C,3));G0.setIndex(new THREE.BufferAttribute(I,1));G0.computeVertexNormals();
 const mat=new THREE.MeshStandardMaterial({map:groundTex,vertexColors:true,roughness:1,metalness:0});
 mat.onBeforeCompile=sh=>{sh.uniforms.uDet={value:detailTex};
   sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vWxz;').replace('#include <begin_vertex>','#include <begin_vertex>\nvWxz=position.xz;');
   sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 vWxz;uniform sampler2D uDet;')
     .replace('#include <map_fragment>','#include <map_fragment>\nfloat dt=texture2D(uDet,vWxz*0.9).r*0.45+texture2D(uDet,vWxz*0.13).r*0.25+texture2D(uDet,vWxz*0.021).g*0.3;diffuseColor.rgb*=0.74+0.52*dt;');};
 const m=new THREE.Mesh(G0,mat);m.receiveShadow=true;scene.add(m);}
// ---- 遠景：公園外面的丘陵和遠山（飛不到，只是背景） ----
if(!IS_SCHOOL){const NA=120,NR=22,P=[],C=[],I=[],rr=[];for(let k=0;k<=NR;k++)rr.push(330*Math.pow(6200/330,Math.pow(k/NR,1.25)));
 for(let k=0;k<=NR;k++)for(let a=0;a<NA;a++){const r=rr[k],an=a/NA*6.2832,x=Math.cos(an)*r,z=Math.sin(an)*r;
   const mt=smooth((r-520)/1700)*(170+100*Math.sin(an*4+1)+60*Math.sin(an*9+2.3)+34*Math.sin(an*17+0.4)+26*Math.sin(an*31+r*0.004));
   const h=baseH(x,z)-1.6*(1-smooth((r-500)/60))+mt*(0.75+0.25*Math.sin(r*0.0031+an*3));
   P.push(x,h,z);const t=smooth((h-30)/260),v=0.9+0.2*Math.sin(an*23+r*0.01);C.push(lerp(0.20,0.30,t)*v,lerp(0.37,0.40,t)*v,lerp(0.17,0.30,t)*v);}
 for(let k=0;k<NR;k++)for(let a=0;a<NA;a++){const a1=(a+1)%NA,p=k*NA+a,q=k*NA+a1,r=(k+1)*NA+a,s=(k+1)*NA+a1;I.push(p,q,r,q,s,r);}
 const G0=new THREE.BufferGeometry();G0.setAttribute('position',new THREE.Float32BufferAttribute(P,3));G0.setAttribute('color',new THREE.Float32BufferAttribute(C,3));G0.setIndex(I);G0.computeVertexNormals();
 scene.add(new THREE.Mesh(G0,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,flatShading:true})));}
// ---- 池水 ----
const water=IS_SCHOOL?null:new THREE.Mesh(new THREE.CircleGeometry(POND.R-1,56).rotateX(-Math.PI/2),new THREE.MeshStandardMaterial({color:0x2c6a78,roughness:0.06,metalness:0.1,transparent:true,opacity:0.86,envMapIntensity:1.4}));
if(water){water.position.set(POND.x,POND.water,POND.z);water.receiveShadow=true;scene.add(water);}

// ---- 把一堆小零件依材質合併成少數幾個網格 ----
const _batch=new Map(),_bm=new M4(),_bq=new THREE.Quaternion(),_be=new THREE.Euler(),_bs=new V3(),_bp=new V3();
function put(mat,geo,x,y,z,yaw=0,sx=1,sy=1,sz=1,rx=0,rz=0){
  const g=geo.index?geo.toNonIndexed():geo.clone();_be.set(rx,yaw,rz,'YXZ');_bq.setFromEuler(_be);_bm.compose(_bp.set(x,y,z),_bq,_bs.set(sx,sy,sz));g.applyMatrix4(_bm);
  let b=_batch.get(mat);if(!b)_batch.set(mat,b=[]);b.push(g);}
function flushBatches(){
  for(const [mat,list] of _batch){let n=0;for(const g of list)n+=g.attributes.position.count;
    const P=new Float32Array(n*3),N=new Float32Array(n*3);let o=0;
    for(const g of list){P.set(g.attributes.position.array,o*3);N.set(g.attributes.normal.array,o*3);o+=g.attributes.position.count;g.dispose();}
    const G0=new THREE.BufferGeometry();G0.setAttribute('position',new THREE.BufferAttribute(P,3));G0.setAttribute('normal',new THREE.BufferAttribute(N,3));
    const m=new THREE.Mesh(G0,mat);m.castShadow=true;m.receiveShadow=true;scene.add(m);}
  _batch.clear();}
const UBOX=new THREE.BoxGeometry(1,1,1),UCYL=new THREE.CylinderGeometry(1,1,1,18),UCONE=new THREE.CylinderGeometry(0,1,1,20),USPH=new THREE.SphereGeometry(1,16,12);
const pbox=(mat,x,y0,y1,z,hx,hz,yaw)=>put(mat,UBOX,x,(y0+y1)/2,z,yaw,hx*2,y1-y0,hz*2);
const pcyl=(mat,x,y0,y1,z,r)=>put(mat,UCYL,x,(y0+y1)/2,z,0,r,y1-y0,r);
const MAT={wood:std(0xa5733f,.8),woodD:std(0x74502e,.85),conc:std(0xb5b1a6,.92),white:std(0xf1f1ec,.55),red:std(0xc5452f,.7),dark:std(0x343941,.6),glass:std(0x2a4660,.12,.3),
  cream:std(0xe8dec4,.85),metal:std(0x868d96,.4,.6),skin:std(0xdfa982,.8),shirt:std(0xf08a24,.8),pants:std(0x2b2f3a,.85),basket:std(0x8a5a2c,.9),lamp:std(0xfdf6da,.4,0,{emissive:0xfff0b0,emissiveIntensity:.25})};
// 設施：直接照物理的碰撞體畫，看到的和撞到的是同一個形狀
const TAGMAT={'橋':MAT.wood,'欄杆':MAT.woodD,'橋墩':MAT.conc,'涼亭地板':MAT.conc,'涼亭柱':MAT.wood,'涼亭屋頂':MAT.dark,'瞭望台':MAT.dark,'球門柱':MAT.white,'球門橫梁':MAT.white,
  '小賣店':MAT.cream,'小賣店屋頂':MAT.red,'長椅':MAT.wood,'路燈':MAT.metal,'熱氣球吊籃':MAT.basket};
for(const c of COL){
  if(c.tag==='瞭望塔'){pcyl(c.r>1.2?MAT.glass:MAT.white,c.x,c.y0,c.y1,c.z,c.r);continue;}
  if(c.tag==='塔頂'){put(MAT.red,UCONE,c.x,(c.y0+c.y1)/2,c.z,0,c.r,c.y1-c.y0,c.r);continue;}
  const m=TAGMAT[c.tag];if(!m)continue;
  if(c.t==='b')pbox(m,c.x,c.y0,c.y1,c.z,c.hx,c.hz,c.yaw);else if(c.t==='c')pcyl(m,c.x,c.y0,c.y1,c.z,c.r);}
// 瞭望塔的紅色腰帶、路燈燈頭、小賣店的門窗、涼亭裡的桌子不做（留空好穿越）
if(!IS_SCHOOL){pcyl(MAT.red,TOWER.x,TOWER.y+3,TOWER.y+3.8,TOWER.z,1.115);pcyl(MAT.red,TOWER.x,TOWER.y+6,TOWER.y+6.8,TOWER.z,1.115);
for(const l of LAMPS)put(MAT.lamp,USPH,l.x,l.y+4.3,l.z,0,.2,.14,.2);
{const o={x:KIOSK.x,z:KIOSK.z,c:Math.cos(KIOSK.yaw),s:Math.sin(KIOSK.yaw)};
 let p=boxPt(o,-1.4,2.0);pbox(MAT.dark,p.x,KIOSK.y+1.0,KIOSK.y+2.2,p.z,1.0,0.02,KIOSK.yaw);p=boxPt(o,1.6,2.0);pbox(MAT.woodD,p.x,KIOSK.y,KIOSK.y+2.1,p.z,0.5,0.02,KIOSK.yaw);
 p=boxPt(o,-1.4,2.0);pbox(MAT.white,p.x,KIOSK.y+0.9,KIOSK.y+1.0,p.z,1.1,0.06,KIOSK.yaw);}}
// 飛手（拿著遙控器，面向停機坪）
{const yaw=-Math.atan2(-PILOT.z,-PILOT.x),o={x:PILOT.x,z:PILOT.z,c:Math.cos(yaw),s:Math.sin(yaw)},y=PILOT.y,at=(m,g,lx,ly,lz,sx,sy,sz)=>{const p=boxPt(o,lx,lz);put(m,g,p.x,y+ly,p.z,yaw,sx,sy,sz);};
 at(MAT.pants,UBOX,0,.41,-.09,.14,.82,.14);at(MAT.pants,UBOX,0,.41,.09,.14,.82,.14);at(MAT.shirt,UBOX,0,1.11,0,.22,.58,.38);
 at(MAT.skin,USPH,0,1.54,0,.105,.115,.105);at(MAT.dark,USPH,0,1.6,0,.112,.07,.112);at(MAT.dark,UBOX,.1,1.585,0,.1,.015,.16);
 at(MAT.shirt,UBOX,.13,1.17,-.22,.3,.09,.09);at(MAT.shirt,UBOX,.13,1.17,.22,.3,.09,.09);at(MAT.skin,UBOX,.3,1.17,-.13,.08,.07,.12);at(MAT.skin,UBOX,.3,1.17,.13,.08,.07,.12);
 at(MAT.dark,UBOX,.34,1.18,0,.08,.035,.18);}
flushBatches();
// 熱氣球
if(!IS_SCHOOL){const c=mkCanvas(256,32),g=c.getContext('2d'),cols=['#e8503a','#f6c544','#fff6e2','#2f8fd0'];for(let i=0;i<16;i++){g.fillStyle=cols[i%4];g.fillRect(i*16,0,16,32);}
 const m=new THREE.Mesh(new THREE.SphereGeometry(BALLOON.r,32,20),new THREE.MeshStandardMaterial({map:canvasTex(c),roughness:.75}));m.position.set(BALLOON.x,BALLOON.y,BALLOON.z);scene.add(m);
 const sk=new THREE.Mesh(new THREE.CylinderGeometry(4.2,1.0,3.6,20,1,true),new THREE.MeshStandardMaterial({color:0xe8503a,roughness:.8,side:THREE.DoubleSide}));sk.position.set(BALLOON.x,BALLOON.y-8.6,BALLOON.z);scene.add(sk);}

// ---- 樹（同一種樹一次畫完） ----
if(!IS_SCHOOL){const dummy=new THREE.Object3D(),col=new THREE.Color(),v=new V3();
 const shade=(g,lo)=>{const p=g.attributes.position,n=p.count,C=new Float32Array(n*3);g.computeBoundingBox();const b=g.boundingBox;
   for(let i=0;i<n;i++){const s=lerp(lo,1,smooth((p.getY(i)-b.min.y)/(b.max.y-b.min.y)));C[i*3]=C[i*3+1]=C[i*3+2]=s;}g.setAttribute('color',new THREE.BufferAttribute(C,3));return g;};
 const trunkG=new THREE.CylinderGeometry(0.7,1,1,7);trunkG.translate(0,0.5,0);
 const crownG=new THREE.IcosahedronGeometry(1,2);{const p=crownG.attributes.position;for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i);const k=1+0.10*Math.sin(v.x*5.1+v.y*3.3)*Math.cos(v.z*4.7-v.y*2.1)+0.05*Math.sin(v.x*11+v.z*9);v.multiplyScalar(k);v.y*=0.92;p.setXYZ(i,v.x,v.y,v.z);}crownG.computeVertexNormals();shade(crownG,0.55);}
 const tiers=[[0,.45,1],[.3,.75,.76],[.58,1,.5]].map(t=>{const g=new THREE.ConeGeometry(t[2],t[1]-t[0],9).toNonIndexed();g.translate(0,(t[0]+t[1])/2,0);return g;});
 const coneG=new THREE.BufferGeometry();{let n=0;for(const g of tiers)n+=g.attributes.position.count;const P=new Float32Array(n*3),N=new Float32Array(n*3);let o=0;for(const g of tiers){P.set(g.attributes.position.array,o*3);N.set(g.attributes.normal.array,o*3);o+=g.attributes.position.count;}
   coneG.setAttribute('position',new THREE.BufferAttribute(P,3));coneG.setAttribute('normal',new THREE.BufferAttribute(N,3));shade(coneG,0.6);}
 const t0=TREES.filter(t=>t.kind===0),t1=TREES.filter(t=>t.kind===1);
 const trunks=new THREE.InstancedMesh(trunkG,std(0x6a4a2f,.95),TREES.length),crowns=new THREE.InstancedMesh(crownG,std(0xffffff,.9,0,{vertexColors:true,flatShading:true}),Math.max(1,t0.length)),cones=new THREE.InstancedMesh(coneG,std(0xffffff,.9,0,{vertexColors:true,flatShading:true}),Math.max(1,t1.length));
 let a=0,b=0;TREES.forEach((t,i)=>{
   dummy.rotation.set(0,t.rot,0);dummy.position.set(t.x,t.y-0.3,t.z);const tr=(t.kind?0.17:0.2)*t.sc;dummy.scale.set(tr,t.th+(t.kind?0.5:0.7),tr);dummy.updateMatrix();trunks.setMatrixAt(i,dummy.matrix);
   if(t.kind===0){dummy.position.set(t.x,t.cy,t.z);dummy.scale.set(t.cr*1.03,t.cr*1.03,t.cr*1.03);dummy.updateMatrix();crowns.setMatrixAt(a,dummy.matrix);col.setHSL(0.26+t.tint*0.07,0.52,0.30+t.tint*0.09);crowns.setColorAt(a++,col);}
   else{dummy.position.set(t.x,t.y+t.th,t.z);dummy.scale.set(t.cr,t.ch,t.cr);dummy.updateMatrix();cones.setMatrixAt(b,dummy.matrix);col.setHSL(0.34+t.tint*0.05,0.45,0.20+t.tint*0.07);cones.setColorAt(b++,col);}});
 for(const m of[trunks,crowns,cones]){m.castShadow=true;m.receiveShadow=true;m.frustumCulled=false;scene.add(m);}}

// ---- 停機坪、足球場 ----
{const c=mkCanvas(512,512),g=c.getContext('2d');g.scale(2,2);g.fillStyle='#3a3f46';g.beginPath();g.arc(128,128,128,0,6.3);g.fill();g.strokeStyle='#ff8a1f';g.lineWidth=18;g.beginPath();g.arc(128,128,112,0,6.3);g.stroke();
 g.strokeStyle='#fff';g.lineWidth=20;g.lineCap='butt';g.beginPath();g.moveTo(88,70);g.lineTo(88,186);g.moveTo(168,70);g.lineTo(168,186);g.moveTo(88,128);g.lineTo(168,128);g.stroke();
 const m=new THREE.Mesh(new THREE.CircleGeometry(PAD_R,96).rotateX(-Math.PI/2).rotateY(-Math.PI/2),new THREE.MeshStandardMaterial({map:canvasTex(c),roughness:.9,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-8}));
 m.position.set(0,HOME_Y+0.008,0);m.receiveShadow=true;scene.add(m);}
if(!IS_SCHOOL){const S=16,w=FIELD.hx*2*S,h=FIELD.hz*2*S,c=mkCanvas(w,h),g=c.getContext('2d');
 for(let i=0;i<11;i++){g.fillStyle=i%2?'#5fa23e':'#6cae45';g.fillRect(0,i*h/11,w,h/11+1);}
 g.strokeStyle='rgba(255,255,255,.92)';g.lineWidth=2.4;const L=x=>x*S;g.strokeRect(L(1),L(1),w-L(2),h-L(2));g.beginPath();g.moveTo(L(1),h/2);g.lineTo(w-L(1),h/2);g.stroke();g.beginPath();g.arc(w/2,h/2,L(4),0,6.3);g.stroke();
 for(const s of[0,1]){const y=s?h-L(1):L(1),d=s?-1:1;g.strokeRect(w/2-L(8),Math.min(y,y+d*L(7)),L(16),L(7));g.strokeRect(w/2-L(4),Math.min(y,y+d*L(2.5)),L(8),L(2.5));}
 const m=new THREE.Mesh(new THREE.PlaneGeometry(FIELD.hx*2,FIELD.hz*2).rotateX(-Math.PI/2),new THREE.MeshStandardMaterial({map:canvasTex(c),roughness:1,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-8}));
 m.position.set(FIELD.x,FIELD.y+0.01,FIELD.z);m.receiveShadow=true;scene.add(m);}

// ---- 光圈 ----
const GCOL={next:new THREE.Color(0xffa41c),todo:new THREE.Color(0x2fd0ff),done:new THREE.Color(0x7de08a)};
const gateObjs=GATES.map(g=>{
  const grp=new THREE.Group();grp.position.set(g.x,g.y,g.z);grp.rotation.y=g.psi+Math.PI/2;
  const mat=new THREE.MeshBasicMaterial({color:GCOL.todo.clone(),transparent:true,opacity:.9});
  const hm=new THREE.MeshBasicMaterial({color:GCOL.todo.clone(),transparent:true,opacity:.2,blending:THREE.AdditiveBlending,depthWrite:false});
  const halo=new THREE.Mesh(new THREE.TorusGeometry(g.R,g.tube*2.8,8,56),hm);
  grp.add(new THREE.Mesh(new THREE.TorusGeometry(g.R,g.tube,10,56),mat),halo);scene.add(grp);
  const c=mkCanvas(128,128),x=c.getContext('2d');x.fillStyle='rgba(8,24,44,.78)';x.beginPath();x.arc(64,64,56,0,6.3);x.fill();x.strokeStyle='#fff';x.lineWidth=7;x.stroke();x.fillStyle='#fff';x.font='800 70px -apple-system,Helvetica,Arial,sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText(String(g.n),64,69);
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:canvasTex(c),transparent:true,depthWrite:false}));sp.scale.set(.62,.62,1);sp.position.set(g.x,!IS_SCHOOL&&g.n===3?BRIDGE.y1+1.75:g.y+g.R+0.5,g.z);scene.add(sp);
  return {g,grp,mat,hm,halo,sp,state:''};});
// 指出下一個光圈：往上的光柱＋圈前的箭頭
const beam=new THREE.Mesh(new THREE.CylinderGeometry(.14,.14,1,10,1,true),new THREE.MeshBasicMaterial({color:0xffb030,transparent:true,opacity:.22,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));beam.scale.y=90;scene.add(beam);
const arrow=new THREE.Mesh(new THREE.ConeGeometry(.17,.46,14).rotateX(Math.PI/2),new THREE.MeshBasicMaterial({color:0xffa41c}));scene.add(arrow);
function updateGates(R,t){
  const pulse=0.5+0.5*Math.sin(t*6);
  for(let i=0;i<gateObjs.length;i++){const o=gateObjs[i],st=i<R.i?'done':i===R.i?'next':'todo';
    if(st!==o.state){o.state=st;o.mat.color.copy(GCOL[st]);o.hm.color.copy(GCOL[st]);o.mat.opacity=st==='done'?.28:.95;o.sp.material.opacity=st==='done'?.25:1;o.sp.scale.setScalar(st==='next'?.8:.62);}
    o.hm.opacity=st==='next'?.25+.3*pulse:st==='done'?.05:.14;o.halo.scale.setScalar(st==='next'?1+.03*pulse:1);}
  const all=R.i>=GATES.length;
  if(all||R.done){arrow.visible=false;beam.visible=!R.done;beam.position.set(0,HOME_Y+45,0);}
  else{const g=GATES[R.i];beam.visible=true;beam.position.set(g.x,g.y+g.R+45.4,g.z);arrow.visible=true;const s=1.5+0.35*Math.sin(t*4);arrow.position.set(g.x-g.nx*s,g.y,g.z-g.nz*s);arrow.rotation.y=g.psi+Math.PI/2;}}
// ---- 飛行範圍的邊界（靠近才看得到） ----
const fence=(()=>{const c=mkCanvas(64,64),g=c.getContext('2d');g.strokeStyle='#bff';g.lineWidth=3;g.strokeRect(0,0,64,64);const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(300,36);
  const m=new THREE.Mesh(new THREE.CylinderGeometry(WORLD_R+0.3,WORLD_R+0.3,150,128,1,true),new THREE.MeshBasicMaterial({map:t,color:0x66e0ff,transparent:true,opacity:0,side:THREE.DoubleSide,depthWrite:false}));m.position.y=HOME_Y+60;m.visible=false;scene.add(m);return m;})();
// ---- 無人機正下方的影子（對準落點用） ----
const blob=(()=>{const c=mkCanvas(64,64),g=c.getContext('2d'),gr=g.createRadialGradient(32,32,2,32,32,31);gr.addColorStop(0,'rgba(0,0,0,.85)');gr.addColorStop(.6,'rgba(0,0,0,.5)');gr.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=gr;g.fillRect(0,0,64,64);
  const m=new THREE.Mesh(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-6,polygonOffsetUnits:-12}));m.renderOrder=2;scene.add(m);return m;})();
function surfaceBelow(x,y,z){
  let s=terrain(x,z),flat=false;
  if(s<POND.water&&Math.hypot(x-POND.x,z-POND.z)<POND.R){s=POND.water;flat=true;}
  for(const c of COL){if(c.t!=='b'&&c.t!=='c')continue;if(c.y1>y+0.06||c.y1<s)continue;const dx=x-c.x,dz=z-c.z;
    if(c.t==='b'){const lx=dx*c.c-dz*c.s,lz=dx*c.s+dz*c.c;if(Math.abs(lx)<=c.hx&&Math.abs(lz)<=c.hz){s=c.y1;flat=true;}}
    else if(dx*dx+dz*dz<=c.r*c.r){s=c.y1;flat=true;}}
  if(MESH){const t=meshTop(x,y+0.06,z);if(t>s){s=t;flat=true;}}
  return {y:s,flat};}
const _bn=new V3(),_up=new V3(0,1,0);
function updateBlob(d){
  const sf=surfaceBelow(d.x,d.y,d.z),h=Math.max(0,d.y-sf.y),a=clamp(0.62-h*0.03,0,0.62)*(d.st==='down'?0.4:1);
  blob.visible=a>0.01;if(!blob.visible)return;blob.material.opacity=a;const s=0.24+Math.min(h,25)*0.05;blob.scale.set(s,1,s);blob.position.set(d.x,sf.y+0.012,d.z);
  if(sf.flat)blob.quaternion.identity();else{const e=0.25;_bn.set(terrain(d.x-e,d.z)-terrain(d.x+e,d.z),2*e,terrain(d.x,d.z-e)-terrain(d.x,d.z+e)).normalize();blob.quaternion.setFromUnitVectors(_up,_bn);}}

// ================= 校園地圖：校舍、樹、字牌、街道底圖 =================
// 模型資料的座標：x 向東、y 向上、z 向南，原點在校園中間；整組平移 (MESH.ox, MESH.oz)，讓操場中央＝遊戲原點（停機坪）。
// 看到的和撞到的是同一份三角形（碰撞在 10_物理.js）。地形當成平地。
if(IS_SCHOOL){
  const grp=new THREE.Group();grp.position.set(MESH.ox,0,MESH.oz);scene.add(grp);
  const geomOf=p=>{const q=new Uint16Array(schU8(p.pos).buffer),pos=new Float32Array(p.n*3),k=SCH.q;
    for(let i=0;i<p.n;i++){pos[i*3]=p.o[0]+q[i*3]*k;pos[i*3+1]=p.o[1]+q[i*3+1]*k;pos[i*3+2]=p.o[2]+q[i*3+2]*k;}
    const ib=schU8(p.idx).buffer,g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));
    g.setIndex(new THREE.BufferAttribute(p.i32?new Uint32Array(ib):new Uint16Array(ib),1));g.computeVertexNormals();g.computeBoundingSphere();return g;};
  // 材質：顏色照原模型的值（線性）；除了樹葉都用平面著色
  const SM={};
  for(const [name,m] of Object.entries(SCH.mats)){
    const mat=new THREE.MeshStandardMaterial({roughness:m.r,metalness:Math.min(m.m,0.25),flatShading:!name.startsWith('樹葉'),side:THREE.DoubleSide});
    mat.color.setRGB(m.c[0],m.c[1],m.c[2]);if(m.m>0.5)mat.color.multiplyScalar(0.92);
    if(m.a!==undefined){mat.transparent=true;mat.opacity=m.a;mat.depthWrite=false;}
    if(m.es){mat.emissive.setRGB(m.c[0],m.c[1],m.c[2]);mat.emissiveIntensity=m.es;}
    SM[name]=mat;}
  // 地面：OpenStreetMap 畫的街道底圖＋遠處一大片同色平面
  {const M=SCH_MAP,img=new Image();img.src=M.url;await img.decode();
   const tex=new THREE.Texture(img);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=renderer.capabilities.getMaxAnisotropy();tex.needsUpdate=true;
   const base=new THREE.Mesh(new THREE.PlaneGeometry(M.xe-M.xw,M.yn-M.ys).rotateX(-Math.PI/2),new THREE.MeshLambertMaterial({map:tex}));
   base.position.set((M.xw+M.xe)/2,0,-(M.ys+M.yn)/2);base.receiveShadow=true;grp.add(base);
   const fm=new THREE.MeshLambertMaterial();fm.color.setRGB(M.far[0],M.far[1],M.far[2],THREE.SRGBColorSpace);
   const far=new THREE.Mesh(new THREE.PlaneGeometry(14000,14000).rotateX(-Math.PI/2),fm);far.position.y=-0.3;scene.add(far);}
  // 校舍和景觀：一塊「集合 × 材質」一個網格
  for(const p of SCH.parts){const mat=SM[p.m],m=new THREE.Mesh(geomOf(p),mat);m.castShadow=!mat.transparent;m.receiveShadow=true;if(mat.transparent)m.renderOrder=2;grp.add(m);}
  // 重複的零件（窗、欄杆、柱、太陽能板…）：網格只存一份，用實例畫；材質「碰撞」的面只給物理用，不畫
  for(const I of SCH.inst||[]){const F=schInst(I),o=new THREE.Object3D();
    for(const p of SCH.pmesh[I.p].parts){if(p.m==='碰撞')continue;const im=new THREE.InstancedMesh(geomOf(p),SM[p.m],I.n);
      F.forEach((f,i)=>{o.position.set(f.x,f.y,f.z);o.rotation.set(0,f.a,0);o.scale.set(f.s,f.sy,f.sd);o.updateMatrix();im.setMatrixAt(i,o.matrix);});
      im.instanceMatrix.needsUpdate=true;im.frustumCulled=false;im.castShadow=!(I.p.startsWith('窗')&&(p.m==='玻璃'||!p.m.includes('框')))&&I.p!=='教室牆';im.receiveShadow=true;grp.add(im);}}
  // 樹：同一種樹只存一份，用實例畫
  {const by={};for(const t of SCH.trees)(by[t[0]]=by[t[0]]||[]).push(t);const o=new THREE.Object3D();
   for(const [name,plist] of Object.entries(SCH.tmesh)){const list=by[name];if(!list)continue;
     for(const p of plist){const im=new THREE.InstancedMesh(geomOf(p),SM[p.m],list.length);
       list.forEach((t,i)=>{o.position.set(t[1],0,-t[2]);o.rotation.set(0,t[5],0);o.scale.set(t[3],t[4],t[3]);o.updateMatrix();im.setMatrixAt(i,o.matrix);});
       im.instanceMatrix.needsUpdate=true;im.frustumCulled=false;im.castShadow=true;im.receiveShadow=true;grp.add(im);}}}
  // 字（校名、樓名）：用畫布寫字貼在平面上
  {const FONT='"PingFang TC","Noto Sans TC","Microsoft JhengHei","Heiti TC",sans-serif';
   for(const s of SCH.signs){const rows=s.t.split('\n'),vert=rows.length>1,cv=document.createElement('canvas'),g=cv.getContext('2d'),col=new THREE.Color().setRGB(s.c[0],s.c[1],s.c[2]).getStyle();
     if(vert){const ch=160;cv.width=ch;cv.height=Math.round(ch*s.h/s.w);g.font='700 '+Math.round(ch*0.94)+'px '+FONT;g.textAlign='center';g.textBaseline='middle';g.fillStyle=col;
       rows.forEach((r,i)=>g.fillText(r,ch/2,cv.height*(i+0.5)/rows.length+ch*0.03));}
     else{cv.height=96;cv.width=Math.round(96*s.w/s.h);g.font='700 86px '+FONT;g.textBaseline='middle';g.fillStyle=col;
       const w=g.measureText(s.t).width,n=s.t.length,gap=(cv.width-w)/Math.max(1,n-1);let x=0;for(const c of s.t){g.fillText(c,x,52);x+=g.measureText(c).width+gap;}}
     const tex=new THREE.CanvasTexture(cv);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=8;
     const m=new THREE.Mesh(new THREE.PlaneGeometry(s.w,s.h),new THREE.MeshBasicMaterial({map:tex,transparent:true,alphaTest:0.35,side:THREE.DoubleSide})),a=s.deg*Math.PI/180;
     m.position.set(s.p[0]+Math.cos(a)*0.03,s.p[1],s.p[2]-Math.sin(a)*0.03);m.rotation.y=a+Math.PI/2;m.renderOrder=3;grp.add(m);}}
}
