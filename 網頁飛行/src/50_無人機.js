// ================= 50 無人機：把 Blender 匯出的 Neo 2 模型解開，裝上會轉的槳和會增穩的雲台 =================
const b64=s=>{const b=atob(s),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u;};
const droneMats={};
for(const k in D.mats){const m=D.mats[k],M=new THREE.MeshStandardMaterial({roughness:m.r,metalness:m.m||0});M.color.setRGB(m.c[0],m.c[1],m.c[2]);
  if(m.e){M.emissive.setRGB(m.e[0],m.e[1],m.e[2]);M.emissiveIntensity=m.es||1;}droneMats[k]=M;}
const propMat=droneMats['槳黑'].clone();propMat.transparent=true;
const CGY=0.02;                                             // 傾斜時繞著機身中心轉，不是繞著機腹
const drone=new THREE.Group(),tilt=new THREE.Group(),bodyG=new THREE.Group(),headG=new THREE.Group(),props=[];
tilt.rotation.order='YZX';tilt.position.y=CGY;bodyG.position.y=-CGY;drone.add(tilt);tilt.add(bodyG);
headG.position.fromArray(D.pivots.head);bodyG.add(headG);
for(let i=0;i<4;i++){const g=new THREE.Group();g.position.fromArray(D.pivots['p'+i]);bodyG.add(g);
  const disc=new THREE.Mesh(new THREE.CircleGeometry(0.0279,28).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:0x15171a,transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide}));
  disc.position.y=0.0015;g.add(disc);props.push({g,disc,spin:D.spin[i],a:i*1.3});}
let droneTris=0;
for(const p of D.parts){
  const q=new Uint16Array(b64(p.pos).buffer),P=new Float32Array(q.length);
  for(let i=0;i<q.length;i+=3){P[i]=D.qmin[0]+q[i]*D.qstep;P[i+1]=D.qmin[1]+q[i+1]*D.qstep;P[i+2]=D.qmin[2]+q[i+2]*D.qstep;}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(P,3));
  g.setAttribute('normal',new THREE.BufferAttribute(new Int8Array(b64(p.nrm).buffer),3,true));
  const ib=b64(p.idx).buffer;g.setIndex(new THREE.BufferAttribute(p.i32?new Uint32Array(ib):new Uint16Array(ib),1));droneTris+=g.index.count/3;
  const isProp=p.g[0]==='p',m=new THREE.Mesh(g,isProp?propMat:droneMats[p.m]);m.frustumCulled=false;
  (p.g==='body'?bodyG:p.g==='head'?headG:props[+p.g[1]].g).add(m);}
scene.add(drone);
const _tq=new THREE.Quaternion(),_gq=new THREE.Quaternion(),_zAx=new V3(0,0,1),_lens=new V3();
const LENS_LOCAL=new V3(D.lens[0]-D.pivots.head[0],D.lens[1]-D.pivots.head[1],D.lens[2]-D.pivots.head[2]);
// d＝物理狀態，gim＝雲台俯仰（度，往上為正）
function updateDrone(d,gim,dt){
  drone.position.set(d.x,d.y,d.z);drone.rotation.y=d.psi;
  tilt.rotation.set(d.ph,0,-d.th);
  // 雲台：兩軸機械增穩（俯仰、橫滾），鏡頭不跟著機身歪
  _tq.copy(tilt.quaternion).invert();_gq.setFromAxisAngle(_zAx,gim*DEG);headG.quaternion.copy(_tq).multiply(_gq);
  // 槳：慢的時候看得到葉片，轉快了變成一片淡淡的圓盤
  const fast=smooth((d.rpm-0.06)/0.22);propMat.opacity=1-0.82*fast;
  for(const p of props){p.a+=p.spin*d.rpm*95*dt;p.g.rotation.y=p.a;p.disc.material.opacity=0.30*fast;}
  droneMats['綠燈'].emissiveIntensity=d.st==='crash'||d.st==='down'?0:1.6;
  droneMats['紅燈'].emissiveIntensity=(d.st==='crash'||d.st==='down'||d.batt<0.15)&&(performance.now()%600<300)?3:d.st==='idle'?0.6:2;}
function lensWorld(out){drone.updateMatrixWorld(true);return headG.localToWorld(out.copy(LENS_LOCAL));}
