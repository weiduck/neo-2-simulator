// ================= 10 物理與世界資料：不需要 three.js，node 也能跑 =================
// 座標：x、z 是水平面，y 向上，單位公尺。航向 psi＝0 朝 +x，往左轉為正（從上面看逆時針）。
// 機頭方向＝(cos psi, 0, -sin psi)，機身右邊＝(sin psi, 0, cos psi)。
const DEG=Math.PI/180,G=9.81,H_FIX=1/120;
const clamp=(v,a,b)=>v<a?a:v>b?b:v,lerp=(a,b,t)=>a+(b-a)*t,smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const wrapPi=a=>{a=(a+Math.PI)%(2*Math.PI);if(a<0)a+=2*Math.PI;return a-Math.PI;};
function rng32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}

// ---- 地圖：公園（預設）或校園。載入時決定，換地圖＝重新載入（網址加 ?map=school） ----
// 校園資料來自另一個專案的校園導覽模型（只有校舍外觀）；瀏覽器用頁面裡內嵌的 SCH_D，node 測試用全域的 __NEO_SCHOOL
// 選哪張地圖只在 mapPick 判斷：有全域變數 __NEO_MAP 就看它（node 測試、對話版），沒有才看網址。遊戲.html 解壓校舍資料前也是叫這一支
function mapPick(){try{if(typeof __NEO_MAP!=='undefined')return __NEO_MAP;if(typeof location!=='undefined')return new URLSearchParams(location.search).get('map')||'';}catch(_){}return '';}
const SCH=(()=>{if(mapPick()!=='school')return null;return typeof __NEO_SCHOOL!=='undefined'?__NEO_SCHOOL:typeof SCH_D!=='undefined'?SCH_D:null;})();
const IS_SCHOOL=!!SCH,MAP_ID=IS_SCHOOL?'school':'park';
// 校園三角網：把模型的三角形（牆、樓板、屋頂、樹）拿來當碰撞體，所以看到的校舍就是會撞到的校舍。
// 窗框、欄杆這類小零件不逐根算，用模型裡材質叫「碰撞」的面擋（零件表 pmesh 的 free＝1），那些面不畫出來。
// 頂點等數字：node 測試讀到的是 base64 字串，網頁解壓後已經是 Uint8Array，schU8 兩種都收。
// 座標平移成「操場中央＝原點」；地面（y＝0 的平面）不收，交給 terrain()。用 2 m 的格子當粗篩。
const schU8=s=>{if(typeof s!=='string')return s;const t=atob(s),n=t.length,u=new Uint8Array(n);for(let i=0;i<n;i++)u[i]=t.charCodeAt(i);return u;};
// 重複零件（窗、欄杆、柱）的擺法：位置、方向、三個方向的縮放（s＝沿牆、sd＝深度、sy＝高）
const schInst=I=>{const a=new Uint16Array(schU8(I.t).buffer),q=SCH.q,o=I.o,R=[];for(let i=0;i<I.n;i++){const k=i*7;
  R.push({x:o[0]+a[k]*q,y:o[1]+a[k+1]*q,z:o[2]+a[k+2]*q,a:a[k+3]*Math.PI/32768,s:a[k+4]/8192,sd:a[k+5]/8192,sy:a[k+6]/8192});}return R;};
const schTag=p=>{const g=SCH.colls[p.g]||'';if(p.m.startsWith('樹')||p.r==='灌木')return '樹';if(g.includes('忠勤樓'))return '忠勤樓';if(g.includes('操場'))return '操場設施';
  if(g.includes('景觀'))return p.m==='紅磚'||p.m==='校名石牆'||p.r==='欄杆'||p.r==='圍牆柱'?'圍牆':'校園設施';return '校舍';};
// 警衛室和圍牆都是紅磚、併在同一塊網格裡：落在警衛室外框（放大 1.4 倍，含屋簷和窗）裡的三角形不算圍牆
const guardBox=()=>{const f=SCH.foot[SCH.zone.indexOf('校門')];if(!f)return ()=>false;let cx=0,cy=0;for(const p of f){cx+=p[0]/f.length;cy+=p[1]/f.length;}
  const g=f.map(p=>[cx+(p[0]-cx)*1.4,cy+(p[1]-cy)*1.4]);
  return (e,n)=>{let r=false;for(let i=0,j=g.length-1;i<g.length;j=i++){const a=g[i],b=g[j];if((a[1]>n)!==(b[1]>n)&&e<a[0]+(n-a[1])*(b[0]-a[0])/(b[1]-a[1]))r=!r;}return r;};};
const MESH=IS_SCHOOL?(()=>{
  const ox=-SCH.pg.c[0],oz=SCH.pg.c[1],q=SCH.q,guard=guardBox(),T=[],TT=[],tags=[],tagOf=n=>{let i=tags.indexOf(n);if(i<0){i=tags.length;tags.push(n);}return i;};
  const add=(p,tag,f)=>{const a=new Uint16Array(schU8(p.pos).buffer),ib=schU8(p.idx).buffer,idx=p.i32?new Uint32Array(ib):new Uint16Array(ib),P=new Float32Array(p.n*3);
    for(let i=0;i<p.n;i++){let x=p.o[0]+a[i*3]*q,y=p.o[1]+a[i*3+1]*q,z=p.o[2]+a[i*3+2]*q;
      if(f){x*=f.s;y*=f.sy;z*=f.sd||f.s;const X=x*f.c+z*f.sn,Z=-x*f.sn+z*f.c;x=X+f.x;z=Z+f.z;y+=f.y||0;}
      P[i*3]=x+ox;P[i*3+1]=y;P[i*3+2]=z+oz;}
    for(let i=0;i+2<idx.length;i+=3){const a0=idx[i]*3,b0=idx[i+1]*3,c0=idx[i+2]*3;if(P[a0+1]<0.002&&P[b0+1]<0.002&&P[c0+1]<0.002)continue;
      T.push(P[a0],P[a0+1],P[a0+2],P[b0],P[b0+1],P[b0+2],P[c0],P[c0+1],P[c0+2]);
      TT.push(tags[tag]==='圍牆'&&guard((P[a0]+P[b0]+P[c0])/3-ox,oz-(P[a0+2]+P[b0+2]+P[c0+2])/3)?tagOf('校園設施'):tag);}};
  for(const p of SCH.parts)add(p,tagOf(schTag(p)),null);
  for(const I of SCH.inst||[]){const M=SCH.pmesh[I.p],F=schInst(I);for(const p of M.parts)if(!M.free||p.m==='碰撞')for(const f of F)add(p,tagOf(schTag({g:I.g,m:p.m,r:I.p})),{...f,c:Math.cos(f.a),sn:Math.sin(f.a)});}
  const by={};for(const t of SCH.trees)(by[t[0]]=by[t[0]]||[]).push(t);
  for(const name in SCH.tmesh)for(const t of by[name]||[])for(const p of SCH.tmesh[name])add(p,tagOf('樹'),{x:t[1],z:-t[2],s:t[3],sy:t[4],c:Math.cos(t[5]),sn:Math.sin(t[5])});
  const tri=new Float32Array(T),n=TT.length,tg=new Uint8Array(TT),ylo=new Float32Array(n),yhi=new Float32Array(n),c=2;
  let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;for(let i=0;i<tri.length;i+=3){x0=Math.min(x0,tri[i]);x1=Math.max(x1,tri[i]);z0=Math.min(z0,tri[i+2]);z1=Math.max(z1,tri[i+2]);}
  x0=Math.floor(x0)-1;z0=Math.floor(z0)-1;const nx=Math.ceil((x1+1-x0)/c),nz=Math.ceil((z1+1-z0)/c),start=new Int32Array(nx*nz+1),R=new Int32Array(n*4);
  for(let t=0;t<n;t++){const o=t*9,ax=tri[o],bx=tri[o+3],cx=tri[o+6],az=tri[o+2],bz=tri[o+5],cz=tri[o+8];ylo[t]=Math.min(tri[o+1],tri[o+4],tri[o+7]);yhi[t]=Math.max(tri[o+1],tri[o+4],tri[o+7]);
    const i0=Math.floor((Math.min(ax,bx,cx)-x0)/c),i1=Math.floor((Math.max(ax,bx,cx)-x0)/c),j0=Math.floor((Math.min(az,bz,cz)-z0)/c),j1=Math.floor((Math.max(az,bz,cz)-z0)/c);
    R[t*4]=i0;R[t*4+1]=i1;R[t*4+2]=j0;R[t*4+3]=j1;for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++)start[j*nx+i+1]++;}
  for(let k=0;k<nx*nz;k++)start[k+1]+=start[k];
  const list=new Int32Array(start[nx*nz]),fill=start.slice(0,nx*nz);
  for(let t=0;t<n;t++)for(let j=R[t*4+2];j<=R[t*4+3];j++)for(let i=R[t*4];i<=R[t*4+1];i++)list[fill[j*nx+i]++]=t;
  return {ox,oz,tri,tg,tags,n,ylo,yhi,c,x0,z0,nx,nz,start,list,stamp:new Int32Array(n),q:0,tag:''};})():null;
// 點到三角形最近的點（寫進 CP_）
const CP_={x:0,y:0,z:0};
function triClosest(T,o,px,py,pz){
  const ax=T[o],ay=T[o+1],az=T[o+2],bx=T[o+3],by=T[o+4],bz=T[o+5],cx=T[o+6],cy=T[o+7],cz=T[o+8];
  const abx=bx-ax,aby=by-ay,abz=bz-az,acx=cx-ax,acy=cy-ay,acz=cz-az,apx=px-ax,apy=py-ay,apz=pz-az;
  const d1=abx*apx+aby*apy+abz*apz,d2=acx*apx+acy*apy+acz*apz;
  if(d1<=0&&d2<=0){CP_.x=ax;CP_.y=ay;CP_.z=az;return;}
  const bpx=px-bx,bpy=py-by,bpz=pz-bz,d3=abx*bpx+aby*bpy+abz*bpz,d4=acx*bpx+acy*bpy+acz*bpz;
  if(d3>=0&&d4<=d3){CP_.x=bx;CP_.y=by;CP_.z=bz;return;}
  const vc=d1*d4-d3*d2;
  if(vc<=0&&d1>=0&&d3<=0){const v=d1/((d1-d3)||1);CP_.x=ax+abx*v;CP_.y=ay+aby*v;CP_.z=az+abz*v;return;}
  const cpx=px-cx,cpy=py-cy,cpz=pz-cz,d5=abx*cpx+aby*cpy+abz*cpz,d6=acx*cpx+acy*cpy+acz*cpz;
  if(d6>=0&&d5<=d6){CP_.x=cx;CP_.y=cy;CP_.z=cz;return;}
  const vb=d5*d2-d1*d6;
  if(vb<=0&&d2>=0&&d6<=0){const w=d2/((d2-d6)||1);CP_.x=ax+acx*w;CP_.y=ay+acy*w;CP_.z=az+acz*w;return;}
  const va=d3*d6-d5*d4;
  if(va<=0&&d4-d3>=0&&d5-d6>=0){const w=(d4-d3)/(((d4-d3)+(d5-d6))||1);CP_.x=bx+(cx-bx)*w;CP_.y=by+(cy-by)*w;CP_.z=bz+(cz-bz)*w;return;}
  const sm=va+vb+vc;if(!(Math.abs(sm)>1e-12)){CP_.x=ax;CP_.y=ay;CP_.z=az;return;}
  const v=vb/sm,w=vc/sm;CP_.x=ax+abx*v+acx*w;CP_.y=ay+aby*v+acy*w;CP_.z=az+abz*v+acz*w;}
// 球（圓心 cx,cy,cz、半徑 r）碰到三角網多深：回傳最深的穿入量，法線寫進 out，碰到什麼寫在 MESH.tag
function meshHit(cx,cy,cz,r,out){
  const M=MESH,T=M.tri,i0=Math.max(0,Math.floor((cx-r-M.x0)/M.c)),i1=Math.min(M.nx-1,Math.floor((cx+r-M.x0)/M.c)),j0=Math.max(0,Math.floor((cz-r-M.z0)/M.c)),j1=Math.min(M.nz-1,Math.floor((cz+r-M.z0)/M.c));
  let best=0,bt=-1,bx=0,by=1,bz=0;const st=++M.q,r2=r*r;
  for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){const c=j*M.nx+i;
    for(let k=M.start[c],e=M.start[c+1];k<e;k++){const t=M.list[k];if(M.stamp[t]===st)continue;M.stamp[t]=st;if(cy+r<M.ylo[t]||cy-r>M.yhi[t])continue;
      triClosest(T,t*9,cx,cy,cz);const dx=cx-CP_.x,dy=cy-CP_.y,dz=cz-CP_.z,d2=dx*dx+dy*dy+dz*dz;if(d2>=r2)continue;
      const dd=Math.sqrt(d2),pen=r-dd;if(pen<=best)continue;best=pen;bt=t;
      if(dd>1e-6){bx=dx/dd;by=dy/dd;bz=dz/dd;}
      else{const o=t*9,ux=T[o+3]-T[o],uy=T[o+4]-T[o+1],uz=T[o+5]-T[o+2],vx=T[o+6]-T[o],vy=T[o+7]-T[o+1],vz=T[o+8]-T[o+2];let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const l=Math.hypot(nx,ny,nz)||1;if(ny<0){nx=-nx;ny=-ny;nz=-nz;}bx=nx/l;by=ny/l;bz=nz/l;}}}
  if(bt<0)return 0;out.x=bx;out.y=by;out.z=bz;M.tag=M.tags[M.tg[bt]];return best;}
// 某一點離三角網多遠（只找 rmax 以內；找不到回傳 rmax）
function meshDist(px,py,pz,rmax){
  const M=MESH,T=M.tri,i0=Math.max(0,Math.floor((px-rmax-M.x0)/M.c)),i1=Math.min(M.nx-1,Math.floor((px+rmax-M.x0)/M.c)),j0=Math.max(0,Math.floor((pz-rmax-M.z0)/M.c)),j1=Math.min(M.nz-1,Math.floor((pz+rmax-M.z0)/M.c));
  let b2=rmax*rmax,bt=-1;const st=++M.q;
  for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){const c=j*M.nx+i;
    for(let k=M.start[c],e=M.start[c+1];k<e;k++){const t=M.list[k];if(M.stamp[t]===st)continue;M.stamp[t]=st;const lo=M.ylo[t]-py,hi=py-M.yhi[t];if(lo>0&&lo*lo>=b2||hi>0&&hi*hi>=b2)continue;
      triClosest(T,t*9,px,py,pz);const dx=px-CP_.x,dy=py-CP_.y,dz=pz-CP_.z,d2=dx*dx+dy*dy+dz*dz;if(d2<b2){b2=d2;bt=t;}}}
  if(bt>=0)M.tag=M.tags[M.tg[bt]];return bt<0?rmax:Math.sqrt(b2);}
// (x,z) 正下方、不高於 ymax 的最高一個面（屋頂、看台、樹頂）；沒有就回傳 -1e9
function meshTop(x,ymax,z){
  const M=MESH,i=Math.floor((x-M.x0)/M.c),j=Math.floor((z-M.z0)/M.c);if(i<0||j<0||i>=M.nx||j>=M.nz)return -1e9;
  const T=M.tri,c=j*M.nx+i;let best=-1e9;
  for(let k=M.start[c],e=M.start[c+1];k<e;k++){const t=M.list[k];if(M.ylo[t]>ymax||M.yhi[t]<=best)continue;const o=t*9,ax=T[o],az=T[o+2],bx=T[o+3],bz=T[o+5],cx=T[o+6],cz=T[o+8];
    const dn=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz);if(Math.abs(dn)<1e-9)continue;
    const u=((bz-cz)*(x-cx)+(cx-bx)*(z-cz))/dn,v=((cz-az)*(x-cx)+(ax-cx)*(z-cz))/dn,w=1-u-v;if(u<0||v<0||w<0)continue;
    const y=u*T[o+1]+v*T[o+4]+w*T[o+7];if(y<=ymax&&y>best)best=y;}
  return best;}
// 腳下的面有多高：公園＝地形；校園＝地面或正下方的屋頂
const floorAt=(x,y,z)=>MESH?Math.max(0,meshTop(x,y+0.3,z)):terrain(x,z);

// ---- 官方規格（dji.com/tw/neo-2/specs，2026-12-23 查）----
const SPEC={vh:{normal:8,sport:12},up:{cine:.5,normal:3,sport:5},dn:{cine:.5,normal:3,sport:3},flightMin:17,hoverMin:16.5,gimMin:-90,gimMax:70,gimRate:100,fovDiag:119.8};
// ---- 飛行檔位：升降、水平速度照官方；平穩檔的水平速度、各檔傾角和反應快慢是估的 ----
const MODES={
  cine:{name:'平穩',vh:3,up:.5,dn:.5,yaw:45*DEG,tilt:14*DEG,kv:1.5,wn:8},
  normal:{name:'普通',vh:8,up:3,dn:3,yaw:110*DEG,tilt:27*DEG,kv:2.0,wn:10},
  sport:{name:'運動',vh:12,up:5,dn:3,yaw:160*DEG,tilt:40*DEG,kv:2.4,wn:12}};
const MODE_ORDER=['cine','normal','sport'];

// ---- 世界 ----
const WORLD_R=IS_SCHOOL?150:190,CEIL=120,PAD_R=0.75,DR=0.09,DH=0.041;          // 飛行範圍、限高、停機坪半徑、無人機碰撞半徑與機身高
const CRASH_V=6.5,CRASH_VY=4.5,RTH_ALT=30;
const POND=IS_SCHOOL?{x:0,z:0,R:0,depth:0,water:-99}:{x:84,z:-34,R:18,depth:3.6,water:-2.6};     // 校園沒有池塘：半徑 0，所有池水判定自然不成立
const HILL={x:96,z:-118,h:13,s:26};
const FIELD={x:-78,z:-28,hx:14,hz:22};
const PAV={x:16,z:-104,yaw:20*DEG};
const KIOSK={x:-24,z:34,yaw:15*DEG};
const BRIDGE={x:POND.x,z:POND.z,yaw:-60*DEG,hl:19.5,hw:1.3,y0:0.05,y1:0.35};
const TOWER={x:HILL.x,z:HILL.z};
const BALLOON={x:-118,y:60,z:92,r:8};
const PILOT={x:-2.6,z:-1.2};
const FLAT=[[POND.x,POND.z,24,14],[FIELD.x,FIELD.z,30,14],[PAV.x,PAV.z,6,10],[KIOSK.x,KIOSK.z,7,8]];
function baseH(x,z){
  const r=Math.hypot(x,z),a=Math.atan2(z,x);let h=0,f=smooth((r-60)/80);
  for(const q of FLAT)f*=smooth((Math.hypot(x-q[0],z-q[1])-q[2])/q[3]);
  h+=f*(1.1*Math.sin(x*0.043+1.3)*Math.cos(z*0.051-0.7)+0.5*Math.sin(x*0.11-z*0.09));
  h+=smooth((r-150)/110)*(20+7*Math.sin(a*3+0.6)+4*Math.sin(a*7+2.0));
  h+=HILL.h*Math.exp(-((x-HILL.x)**2+(z-HILL.z)**2)/(2*HILL.s*HILL.s));
  h+=5*Math.exp(-((x+105)**2+(z-80)**2)/(2*28*28));
  const dp=Math.hypot(x-POND.x,z-POND.z);if(dp<POND.R)h-=POND.depth*smooth((POND.R-dp)/6);
  return h;}
// 地形格網：畫面和物理用同一組三角形，所以落地的高度和看到的地面一致
const TG={n:176,c:4};TG.half=TG.n*TG.c/2;TG.h=new Float32Array((TG.n+1)*(TG.n+1));
if(!IS_SCHOOL)for(let j=0;j<=TG.n;j++)for(let i=0;i<=TG.n;i++)TG.h[j*(TG.n+1)+i]=baseH(i*TG.c-TG.half,j*TG.c-TG.half);
function terrain(x,z){
  if(IS_SCHOOL)return 0;                              // 校園當平地（模型本來就沒做地形起伏）
  const fx=clamp((x+TG.half)/TG.c,0,TG.n-1e-6),fz=clamp((z+TG.half)/TG.c,0,TG.n-1e-6),i=fx|0,j=fz|0,u=fx-i,v=fz-j,n1=TG.n+1;
  const h00=TG.h[j*n1+i],h10=TG.h[j*n1+i+1],h01=TG.h[(j+1)*n1+i],h11=TG.h[(j+1)*n1+i+1];
  return u+v<1?h00+(h10-h00)*u+(h01-h00)*v:h11+(h01-h11)*(1-u)+(h10-h11)*(1-v);}
const HOME_Y=IS_SCHOOL?Math.max(0,meshTop(0,2,0)):terrain(0,0);

// ---- 光圈：照順序穿過。x、z、離地高、航向（度）、半徑、進場距離、出場距離、絕對高度（有寫就用） ----
const GDEF=IS_SCHOOL?[
  [12,-2,2.2,0,1.3,6,5],[34,-12,3,100,1.3,6,5],[-6,-23,4,180,1.3,7,6],[-30,-2,12,265,1.4,7,6],[-22,44,15,330,1.5,7,6],
  [64,4,18,95,1.5,7,6],[58,-52,22,130,1.5,7,6],[8,-60,26,180,1.5,7,6],[-62,-50,26,270,1.5,7,6],[-34,-6,16,330,1.4,7,5]]:[
  [24,-3,2.2,8,1.25,6,5],[50,-14,4,24,1.25,6,5],[POND.x,POND.z,0,30,1.0,6,5,-1.25],[121,-84,6,88,1.3,6,5],[109,-131,7,135,1.4,6,5],
  [60,-134,9,180,1.4,6,5],[PAV.x,PAV.z,1.77,200,1.1,8,7],[-29,-84.5,3,206.6,1.3,6,12],[-78,-8,1.25,270,1.05,10,5],[-46,14,6,345,1.3,6,5]];
const GATES=GDEF.map((g,i)=>{const psi=g[3]*DEG;return {n:i+1,x:g[0],z:g[1],y:g[7]!==undefined?g[7]:terrain(g[0],g[1])+g[2],psi,nx:Math.cos(psi),ny:0,nz:-Math.sin(psi),R:g[4],tube:0.07,pre:g[5],post:g[6]};});

// ---- 自動駕駛的路線：通過每個光圈的平滑曲線 ----
function catmull(P,step){
  const out=[],n=P.length,dd=(a,b)=>Math.max(1e-3,Math.sqrt(Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)));
  const mix=(a,b,wa,wb)=>({x:a.x*wa+b.x*wb,y:a.y*wa+b.y*wb,z:a.z*wa+b.z*wb});
  for(let i=0;i<n-1;i++){
    const p0=P[Math.max(0,i-1)],p1=P[i],p2=P[i+1],p3=P[Math.min(n-1,i+2)];
    const t0=0,t1=t0+dd(p0,p1),t2=t1+dd(p1,p2),t3=t2+dd(p2,p3);
    const m=Math.max(2,Math.ceil(Math.hypot(p2.x-p1.x,p2.y-p1.y,p2.z-p1.z)/step));
    for(let k=0;k<m;k++){const t=t1+(t2-t1)*k/m;
      const A1=mix(p0,p1,(t1-t)/(t1-t0),(t-t0)/(t1-t0)),A2=mix(p1,p2,(t2-t)/(t2-t1),(t-t1)/(t2-t1)),A3=mix(p2,p3,(t3-t)/(t3-t2),(t-t2)/(t3-t2));
      const B1=mix(A1,A2,(t2-t)/(t2-t0),(t-t0)/(t2-t0)),B2=mix(A2,A3,(t3-t)/(t3-t1),(t-t1)/(t3-t1));
      const C=mix(B1,B2,(t2-t)/(t2-t1),(t-t1)/(t2-t1));if(k===0)C.cp=i;out.push(C);}
  }
  const L=P[n-1];out.push({x:L.x,y:L.y,z:L.z,cp:n-1});return out;}
const PATH=(()=>{
  const cp=[{x:0,y:HOME_Y+1.2,z:0}],gcp=[];
  for(const g of GATES){cp.push({x:g.x-g.nx*g.pre,y:g.y,z:g.z-g.nz*g.pre});gcp.push(cp.length);cp.push({x:g.x,y:g.y,z:g.z});cp.push({x:g.x+g.nx*g.post,y:g.y,z:g.z+g.nz*g.post});}
  cp.push(IS_SCHOOL?{x:-11,y:HOME_Y+3,z:5}:{x:-9,y:HOME_Y+3,z:9.5});cp.push({x:0,y:HOME_Y+1.2,z:0});
  const p=catmull(cp,0.5);let s=0;
  for(let i=0;i<p.length;i++){if(i)s+=Math.hypot(p[i].x-p[i-1].x,p[i].y-p[i-1].y,p[i].z-p[i-1].z);p[i].s=s;}
  for(let i=0;i<p.length;i++){const a=p[Math.max(0,i-2)],b=p[i],c=p[Math.min(p.length-1,i+2)];
    const ux=b.x-a.x,uy=b.y-a.y,uz=b.z-a.z,vx=c.x-b.x,vy=c.y-b.y,vz=c.z-b.z,lu=Math.hypot(ux,uy,uz)||1,lv=Math.hypot(vx,vy,vz)||1;
    const cs=clamp((ux*vx+uy*vy+uz*vz)/(lu*lv),-1,1);b.k=Math.acos(cs)/((lu+lv)/2);                      // 曲率
    const n2=p[Math.min(p.length-1,i+1)],p2=p[Math.max(0,i-1)],dh=Math.hypot(n2.x-p2.x,n2.z-p2.z)||1e-6;b.sl=(n2.y-p2.y)/dh;   // 坡度
    b.hd=Math.atan2(-(n2.z-p2.z),n2.x-p2.x);}
  p.gateIdx=gcp.map(ci=>p.findIndex(q=>q.cp===ci));p.total=s;return p;})();
function speedProfile(mode){
  const M=MODES[mode],n=PATH.length,v=new Float32Array(n),cruise=M.vh*(mode==='sport'?0.72:0.8),aLat=mode==='sport'?4.2:mode==='cine'?1.5:3.0,aAcc=mode==='cine'?1.0:2.4;
  for(let i=0;i<n;i++){const p=PATH[i];let s=Math.min(cruise,Math.sqrt(aLat/Math.max(p.k,1e-4)));
    if(Math.abs(p.sl)>1e-3)s=Math.min(s,0.8*(p.sl>0?M.up:M.dn)/Math.abs(p.sl));v[i]=Math.max(0.4,s);}
  v[0]=0.8;v[n-1]=0.4;
  for(let i=1;i<n;i++)v[i]=Math.min(v[i],Math.sqrt(v[i-1]*v[i-1]+2*aAcc*(PATH[i].s-PATH[i-1].s)));
  for(let i=n-2;i>=0;i--)v[i]=Math.min(v[i],Math.sqrt(v[i+1]*v[i+1]+2*aAcc*(PATH[i+1].s-PATH[i].s)));
  return v;}

// ---- 場景裡會撞到的東西 ----
// 方塊 b：中心 x,z、高度 y0..y1、半長 hx,hz、轉角 yaw；圓柱 c；球 s；光圈 r
const COL=[],TREES=[],LAMPS=[],BENCHES=[];
const addBox=(x,z,y0,y1,hx,hz,yaw,tag)=>{const o={t:'b',x,z,y0,y1,hx,hz,c:Math.cos(yaw||0),s:Math.sin(yaw||0),yaw:yaw||0,tag,br:Math.hypot(hx,hz)};COL.push(o);return o;};
const addCyl=(x,z,y0,y1,r,tag)=>{const o={t:'c',x,z,y0,y1,r,tag,br:r};COL.push(o);return o;};
const addSph=(x,y,z,r,tag)=>{const o={t:'s',x,y,z,r,tag,br:r};COL.push(o);return o;};
// 方塊自己的座標 (lx,lz) → 世界座標
const boxPt=(b,lx,lz)=>({x:b.x+lx*b.c+lz*b.s,z:b.z-lx*b.s+lz*b.c});
(function buildWorld(){
  for(const g of GATES)COL.push({t:'r',x:g.x,y:g.y,z:g.z,nx:g.nx,ny:g.ny,nz:g.nz,R:g.R,tube:g.tube,tag:'光圈',br:g.R+g.tube});
  if(IS_SCHOOL){PILOT.y=HOME_Y;addCyl(PILOT.x,PILOT.z,PILOT.y,PILOT.y+1.72,0.26,'飛手');return;}      // 校園：其他東西都在三角網裡
  // 橋：橋面、兩側欄杆、四根橋墩
  {const B=BRIDGE,o={x:B.x,z:B.z,c:Math.cos(B.yaw),s:Math.sin(B.yaw)};
   addBox(B.x,B.z,B.y0,B.y1,B.hl,B.hw,B.yaw,'橋');
   for(const sd of[-1,1]){const p=boxPt(o,0,sd*(B.hw-0.05));addBox(p.x,p.z,B.y1,B.y1+1.0,B.hl,0.04,B.yaw,'欄杆');}
   B.piers=[];for(const a of[-7.5,7.5])for(const sd of[-1,1]){const p=boxPt(o,a,sd*0.9);B.piers.push(p);addCyl(p.x,p.z,-POND.depth,B.y0,0.2,'橋墩');}}
  // 涼亭：地板、四根柱子、屋頂兩層
  {const y=terrain(PAV.x,PAV.z),o={x:PAV.x,z:PAV.z,c:Math.cos(PAV.yaw),s:Math.sin(PAV.yaw)};PAV.y=y;
   addBox(PAV.x,PAV.z,y-0.3,y+0.12,2.9,2.9,PAV.yaw,'涼亭地板');PAV.posts=[];
   for(const a of[-2.3,2.3])for(const b of[-2.3,2.3]){const p=boxPt(o,a,b);PAV.posts.push(p);addBox(p.x,p.z,y,y+3.0,0.16,0.16,PAV.yaw,'涼亭柱');}
   addBox(PAV.x,PAV.z,y+3.0,y+3.3,3.2,3.2,PAV.yaw,'涼亭屋頂');addBox(PAV.x,PAV.z,y+3.3,y+4.3,1.9,1.9,PAV.yaw,'涼亭屋頂');}
  // 瞭望塔（小山頂）
  {const y=terrain(TOWER.x,TOWER.z);TOWER.y=y;addCyl(TOWER.x,TOWER.z,y-1,y+9,1.1,'瞭望塔');addCyl(TOWER.x,TOWER.z,y+9,y+9.35,2.4,'瞭望台');
   addCyl(TOWER.x,TOWER.z,y+9.35,y+11.2,1.5,'瞭望塔');addCyl(TOWER.x,TOWER.z,y+11.2,y+12.8,2.5,'塔頂');}
  // 足球場兩個球門（沒有網）
  FIELD.y=terrain(FIELD.x,FIELD.z);FIELD.goals=[];
  for(const sd of[-1,1]){const gz=FIELD.z+sd*FIELD.hz;FIELD.goals.push({x:FIELD.x,z:gz});
    for(const px of[-3.66,3.66])addCyl(FIELD.x+px,gz,FIELD.y,FIELD.y+2.44,0.06,'球門柱');addBox(FIELD.x,gz,FIELD.y+2.38,FIELD.y+2.5,3.72,0.06,0,'球門橫梁');}
  // 小賣店
  {const y=terrain(KIOSK.x,KIOSK.z);KIOSK.y=y;addBox(KIOSK.x,KIOSK.z,y-0.3,y+2.9,3,2,KIOSK.yaw,'小賣店');addBox(KIOSK.x,KIOSK.z,y+2.9,y+3.1,3.6,2.6,KIOSK.yaw,'小賣店屋頂');}
  // 飛手、長椅、路燈、熱氣球
  PILOT.y=terrain(PILOT.x,PILOT.z);addCyl(PILOT.x,PILOT.z,PILOT.y,PILOT.y+1.72,0.26,'飛手');
  for(const b of[[-6.2,-4.6,35*DEG],[-6.6,3.6,-25*DEG],[7.5,9.5,100*DEG]]){const y=terrain(b[0],b[1]);BENCHES.push({x:b[0],z:b[1],y,yaw:b[2]});addBox(b[0],b[1],y,y+0.45,0.75,0.24,b[2],'長椅');}
  for(const l of[[19,8.5],[41,11],[63,5],[56,-74],[37,-94.5],[-4,-99.5],[-63.5,-55],[-14,22]]){const y=terrain(l[0],l[1]);LAMPS.push({x:l[0],z:l[1],y});addCyl(l[0],l[1],y,y+4.3,0.08,'路燈');}
  addSph(BALLOON.x,BALLOON.y,BALLOON.z,BALLOON.r,'熱氣球');addBox(BALLOON.x,BALLOON.z,BALLOON.y-12.2,BALLOON.y-10.8,0.8,0.8,0,'熱氣球吊籃');
  // 樹：林蔭道兩排（固定位置）＋其他照亂數撒（避開航線、設施、池塘、球場）
  const rnd=rng32(20261223);
  const addTree=(x,z,kind,sc)=>{const y=terrain(x,z),t={x,z,y,kind,sc,rot:rnd()*6.28,tint:rnd()};
    if(kind===0){t.th=2.4*sc;t.cr=2.2*sc;t.cy=y+t.th+t.cr*0.72;addCyl(x,z,y-0.5,y+t.th+0.3,0.2*sc,'樹幹');addSph(x,t.cy,z,t.cr,'樹');}
    else{t.th=1.3*sc;t.ch=7.2*sc;t.cr=2.0*sc;addCyl(x,z,y-0.5,y+t.th,0.17*sc,'樹幹');
      for(const q of[[0.2,0.78],[0.5,0.5],[0.78,0.24]])addSph(x,y+t.th+t.ch*q[0],z,t.cr*q[1]+0.15,'樹');}
    TREES.push(t);};
  const AV={x:-12,z:-93,dx:-0.894,dz:0.447};
  for(let k=0;k<5;k++)for(const sd of[-1,1]){const s=k*7.67;addTree(AV.x+AV.dx*s+sd*0.447*5.5,AV.z+AV.dz*s+sd*0.894*5.5,0,1.0);}
  const keep=[[0,0,13],[POND.x,POND.z,22],[PAV.x,PAV.z,8],[TOWER.x,TOWER.z,6],[KIOSK.x,KIOSK.z,8],[BALLOON.x,BALLOON.z,6]];
  const B=BRIDGE,bo={x:B.x,z:B.z,c:Math.cos(B.yaw),s:Math.sin(B.yaw)};for(const a of[-24,24]){const p=boxPt(bo,a,0);keep.push([p.x,p.z,6]);}
  for(const l of LAMPS)keep.push([l.x,l.z,3]);
  let tries=0;
  while(TREES.length<190&&tries++<20000){
    const r=30+Math.sqrt(rnd())*215,a=rnd()*6.283,x=Math.cos(a)*r,z=Math.sin(a)*r,kind=rnd()<0.45?1:0,sc=0.8+rnd()*0.55;
    if(r<75&&rnd()<0.6)continue;
    if(Math.abs(x-FIELD.x)<FIELD.hx+5&&Math.abs(z-FIELD.z)<FIELD.hz+6)continue;
    let ok=true;for(const q of keep)if(Math.hypot(x-q[0],z-q[1])<q[2]){ok=false;break;}
    if(ok)for(const t of TREES)if(Math.hypot(x-t.x,z-t.z)<5.5){ok=false;break;}
    if(ok)for(let i=0;i<PATH.length;i+=2){const p=PATH[i];if(Math.abs(x-p.x)<8&&Math.abs(z-p.z)<8&&Math.hypot(x-p.x,z-p.z)<7.5&&p.y-terrain(p.x,p.z)<16){ok=false;break;}}
    if(ok)addTree(x,z,kind,sc);}
})();

// ---- 碰撞：回傳穿入深度（>0 就是碰到），法線寫進 out ----
function hitTest(c,px,py,pz,out){
  if(c.t==='s'){const dx=px-c.x,dy=py+0.02-c.y,dz=pz-c.z,dd=Math.hypot(dx,dy,dz),pen=c.r+DR-dd;if(pen<=0)return 0;const k=1/(dd||1);out.x=dx*k;out.y=dy*k;out.z=dz*k;return pen;}
  if(c.t==='c'){if(py+DH<c.y0||py>c.y1)return 0;const dx=px-c.x,dz=pz-c.z,dd=Math.hypot(dx,dz),ph=c.r+DR-dd;if(ph<=0)return 0;
    const pt=c.y1-py,pb=py+DH-c.y0,m=Math.min(ph,pt,pb);
    if(m===pt){out.x=0;out.y=1;out.z=0;return pt;}if(m===pb){out.x=0;out.y=-1;out.z=0;return pb;}
    const k=1/(dd||1);out.x=dx*k;out.y=0;out.z=dz*k;return ph;}
  if(c.t==='b'){if(py+DH<c.y0||py>c.y1)return 0;const dx=px-c.x,dz=pz-c.z,lx=dx*c.c-dz*c.s,lz=dx*c.s+dz*c.c;
    const ex=c.hx+DR-Math.abs(lx),ez=c.hz+DR-Math.abs(lz);if(ex<=0||ez<=0)return 0;
    const pt=c.y1-py,pb=py+DH-c.y0,m=Math.min(ex,ez,pt,pb);
    if(m===pt){out.x=0;out.y=1;out.z=0;return pt;}if(m===pb){out.x=0;out.y=-1;out.z=0;return pb;}
    if(m===ex){const sg=lx<0?-1:1;out.x=sg*c.c;out.y=0;out.z=-sg*c.s;return ex;}
    const sg=lz<0?-1:1;out.x=sg*c.s;out.y=0;out.z=sg*c.c;return ez;}
  if(c.t==='r'){const qx=px-c.x,qy=py+0.02-c.y,qz=pz-c.z,ax=qx*c.nx+qy*c.ny+qz*c.nz,rx=qx-ax*c.nx,ry=qy-ax*c.ny,rz=qz-ax*c.nz,rl=Math.hypot(rx,ry,rz)||1e-6,k=c.R/rl;
    const ex=qx-rx*k,ey=qy-ry*k,ez=qz-rz*k,dd=Math.hypot(ex,ey,ez),pen=c.tube+DR-dd;if(pen<=0)return 0;const kk=1/(dd||1);out.x=ex*kk;out.y=ey*kk;out.z=ez*kk;return pen;}
  return 0;}
// 某一點離最近障礙物多遠（測試和安全檢查用）；rmax＝校舍三角網只找這麼遠（預設 12 m），只想知道「有沒有 rmax 這麼空」時給小一點比較快
function clearance(px,py,pz,rmax){
  let best=py-terrain(px,pz),tag='地面';const o={x:0,y:0,z:0};
  if(Math.hypot(px-POND.x,pz-POND.z)<POND.R&&py-POND.water<best){best=py-POND.water;tag='水面';}
  for(const c of COL){const dx=px-c.x,dz=pz-c.z;if(dx*dx+dz*dz>(c.br+12)*(c.br+12))continue;
    let d;if(c.t==='s')d=Math.hypot(dx,py-c.y,dz)-c.r;
    else if(c.t==='c'){const dh=Math.max(0,Math.hypot(dx,dz)-c.r),dv=Math.max(0,c.y0-py,py-c.y1);d=Math.hypot(dh,dv);}
    else if(c.t==='b'){const lx=dx*c.c-dz*c.s,lz=dx*c.s+dz*c.c;d=Math.hypot(Math.max(0,Math.abs(lx)-c.hx),Math.max(0,Math.abs(lz)-c.hz),Math.max(0,c.y0-py,py-c.y1));}
    else{const qy=py-c.y,ax=dx*c.nx+qy*c.ny+dz*c.nz,rx=dx-ax*c.nx,ry=qy-ax*c.ny,rz=dz-ax*c.nz,rl=Math.hypot(rx,ry,rz)||1e-6,k=c.R/rl;d=Math.hypot(dx-rx*k,qy-ry*k,dz-rz*k)-c.tube;}
    if(d<best){best=d;tag=c.tag;}}
  if(MESH){const m=meshDist(px,py,pz,Math.min(best,rmax||12));if(m<best){best=m;tag=MESH.tag;}}
  return {d:best,tag};}

// ---- 無人機 ----
function makeDrone(){return {x:0,y:HOME_Y,z:0,vx:0,vy:0,vz:0,psi:0,r:0,th:0,ph:0,thd:0,phd:0,mode:'normal',st:'idle',stT:0,rpm:0,thr:0,
  batt:1,flightT:0,odo:0,onGround:true,gT:0,gT2:0,hits:0,ev:null,why:'',gx:0,gy:0,gz:0,tw1:0,tw2:0,tgtY:0,lowWarn:false,agl:0,hold:false,hx:0,hz:0,ah:false,hy:0,rnd:rng32(7)};}
const N_=new Object({x:0,y:0,z:0});
function crashDrone(d,why){d.st='crash';d.why=why;d.ev='crash';d.tw1=(d.rnd()-0.5)*14;d.tw2=(d.rnd()-0.5)*14;}
function collideDrone(d,h){
  d.onGround=false;
  // 地面
  const g=terrain(d.x,d.z);
  if(d.y<g){const imp=-d.vy;d.y=g;d.onGround=true;
    if(d.st==='crash'){d.st='down';d.vx=d.vy=d.vz=0;return;}
    if(imp>CRASH_VY){crashDrone(d,'重摔');d.st='down';d.vx=d.vy=d.vz=0;return;}
    d.vy=imp>1.2?imp*0.2:0;const f=Math.max(0,1-h*7);d.vx*=f;d.vz*=f;}
  // 池水
  if(d.y<POND.water+0.01&&Math.hypot(d.x-POND.x,d.z-POND.z)<POND.R){d.y=POND.water;d.vx=d.vy=d.vz=0;d.why='落水';d.st='down';d.ev='water';return;}
  // 其他東西
  for(let pass=0;pass<2;pass++){let any=false;
    for(const c of COL){const dx=d.x-c.x,dz=d.z-c.z,rr=c.br+DR+0.05;if(dx*dx+dz*dz>rr*rr)continue;
      const pen=hitTest(c,d.x,d.y,d.z,N_);if(pen<=0)continue;any=true;
      if(bump(d,pen,c.tag))return;}
    if(!any)break;}
  // 校園的三角網：無人機當一顆半徑 DR 的球（球底在 d.y）。一步飛超過半個機身就分段檢查，免得穿牆
  if(MESH){
    const mx=d.vx*h,my=d.vy*h,mz=d.vz*h,ns=Math.min(14,Math.ceil(Math.hypot(mx,my,mz)/(DR*0.6)));
    for(let k=1;k<ns;k++){const f=k/ns-1,sx=d.x+mx*f,sy=d.y+my*f,sz=d.z+mz*f;if(meshHit(sx,sy+DR,sz,DR,N_)>0){d.x=sx;d.y=sy;d.z=sz;break;}}
    for(let pass=0;pass<3;pass++){const pen=meshHit(d.x,d.y+DR,d.z,DR,N_);if(pen<=0)break;const top=N_.y>0.7;
      if(top&&d.st!=='crash'&&-d.vy>CRASH_VY){d.y+=N_.y*pen;d.onGround=true;crashDrone(d,'重摔');d.st='down';d.vx=d.vy=d.vz=0;return;}
      if(bump(d,pen,MESH.tag))return;
      if(top){const f=Math.max(0,1-h*7);d.vx*=f;d.vz*=f;}}}
}
// 碰到東西之後：推出來、反彈或摔機。回傳 true＝這一步到此為止（摔了或停住了）
function bump(d,pen,tag){
  d.x+=N_.x*pen;d.y+=N_.y*pen;d.z+=N_.z*pen;
  const vn=d.vx*N_.x+d.vy*N_.y+d.vz*N_.z;
  if(N_.y>0.7)d.onGround=true;
  if(vn<0){const imp=-vn;
    if(d.st==='crash'){if(N_.y>0.7){d.st='down';d.vx=d.vy=d.vz=0;return true;}d.vx-=1.3*vn*N_.x;d.vy-=1.3*vn*N_.y;d.vz-=1.3*vn*N_.z;return false;}
    if(imp>CRASH_V){d.vx-=1.25*vn*N_.x;d.vy-=1.25*vn*N_.y;d.vz-=1.25*vn*N_.z;crashDrone(d,'撞到'+tag);return true;}
    const e=N_.y>0.7?(imp>1.5?0.2:0):0.35;
    d.vx-=(1+e)*vn*N_.x;d.vy-=(1+e)*vn*N_.y;d.vz-=(1+e)*vn*N_.z;
    if(imp>0.6&&N_.y<0.7){d.hits++;d.ev='hit';d.why=tag;
      const cp=Math.cos(d.psi),sp=Math.sin(d.psi),nf=N_.x*cp-N_.z*sp,nr=N_.x*sp+N_.z*cp;d.thd+=-nf*imp*1.6;d.phd+=-nr*imp*1.6;d.r+=(d.rnd()-0.5)*imp*0.8;}}
  return false;}
const ZERO={lx:0,ly:0,rx:0,ry:0,brake:false};
function startTakeoff(d){if(d.st==='idle'&&d.batt>0.03){d.st='spool';d.stT=0;d.ev='spool';}}
function startLand(d){if(d.st==='fly'||d.st==='takeoff'){d.st='land';d.ev='landing';}}
function stepDrone(d,inp,h){
  d.ev=null;const M=MODES[d.mode];d.agl=d.y-floorAt(d.x,d.y,d.z);
  if(d.st==='idle'||d.st==='down'){d.rpm+=(0-d.rpm)*Math.min(1,h*3);d.thr=0;d.vx=d.vy=d.vz=d.r=0;
    if(d.st==='idle'){d.th+=(0-d.th)*Math.min(1,h*8);d.ph+=(0-d.ph)*Math.min(1,h*8);d.thd=d.phd=0;}return;}
  if(d.st==='spool'){d.stT+=h;d.rpm+=(0.32-d.rpm)*Math.min(1,h*5);d.thr=0.3;if(d.stT>0.9){d.st='takeoff';d.tgtY=d.y+1.2;d.ev='takeoff';}return;}
  if(d.st==='crash'){d.vy-=G*h;const f=Math.max(0,1-h*0.4);d.vx*=f;d.vz*=f;d.x+=d.vx*h;d.y+=d.vy*h;d.z+=d.vz*h;d.th+=d.tw1*h;d.ph+=d.tw2*h;d.psi=wrapPi(d.psi+d.r*h);
    d.rpm+=(0-d.rpm)*Math.min(1,h*2.5);d.thr=0;collideDrone(d,h);return;}
  let lx=inp.lx,ly=inp.ly,rx=inp.rx,ry=inp.ry;
  if(d.st==='takeoff'){if(ly>0.3){d.st='fly';d.ev='airborne';}else{const e=d.tgtY-d.y;ly=clamp(e*1.6,0.12,1.0)/M.up;if(ly>1)ly=1;lx=rx=ry=0;if(e<0.04){d.st='fly';d.ev='airborne';ly=0;}}}
  else if(d.st==='land'){if(ly>0.3){d.st='fly';d.ev='land-off';}else ly=-(d.agl>2?Math.min(M.dn,2):0.6)/M.dn;}
  // 水平：搖桿給的是速度；機身靠傾斜來加速、煞車
  const cp=Math.cos(d.psi),sp=Math.sin(d.psi),vf=d.vx*cp-d.vz*sp,vr=d.vx*sp+d.vz*cp;
  let vfc=ry*M.vh,vrc=rx*M.vh;const mg=Math.hypot(rx,ry);if(mg>1){vfc/=mg;vrc/=mg;}
  if(inp.brake){vfc=0;vrc=0;}
  const sh=Math.hypot(vf,vr),kd=0.12+0.02*sh;
  // 放開搖桿：先煞車，慢下來後記住位置並定點（像真機的視覺定位懸停）
  if(mg>0.02)d.hold=false;else if(!d.hold&&sh<0.45){d.hold=true;d.hx=d.x;d.hz=d.z;}
  if(d.hold){const ex=d.hx-d.x,ez=d.hz-d.z;if(Math.hypot(ex,ez)>1.5)d.hold=false;else{vfc=clamp((ex*cp-ez*sp)*1.8,-1.2,1.2);vrc=clamp((ex*sp+ez*cp)*1.8,-1.2,1.2);}}
  let af=M.kv*(vfc-vf)+kd*vf,ar=M.kv*(vrc-vr)+kd*vr;const amax=G*Math.tan(M.tilt),am=Math.hypot(af,ar);if(am>amax){af*=amax/am;ar*=amax/am;}
  const tht=Math.atan(af/G),pht=Math.atan(ar/G),wn=M.wn,z2=2*0.85*wn;
  d.thd+=(wn*wn*(tht-d.th)-z2*d.thd)*h;d.th+=d.thd*h;d.phd+=(wn*wn*(pht-d.ph)-z2*d.phd)*h;d.ph+=d.phd*h;
  d.th=clamp(d.th,-1.1,1.1);d.ph=clamp(d.ph,-1.1,1.1);
  // 陣風（小小的，讓定點也有一點晃）
  const gs=Math.sqrt(2*h/1.5),n=()=>(d.rnd()+d.rnd()+d.rnd()-1.5)*2;
  d.gx+=-d.gx/1.5*h+0.12*gs*n();d.gz+=-d.gz/1.5*h+0.12*gs*n();d.gy+=-d.gy/1.5*h+0.06*gs*n();
  const aF=G*Math.tan(d.th)-kd*vf,aR=G*Math.tan(d.ph)-kd*vr;
  const ax=aF*cp+aR*sp+d.gx,az=-aF*sp+aR*cp+d.gz;
  // 垂直：搖桿給的是升降速度；接近地面自動放慢（降落保護）；有限高
  let vyc=ly>0?ly*M.up:ly*M.dn;
  if(Math.abs(ly)>0.02||d.st!=='fly')d.ah=false;else if(!d.ah&&Math.abs(d.vy)<0.25){d.ah=true;d.hy=d.y;}
  if(d.ah)vyc=clamp((d.hy-d.y)*2.2,-0.6,0.6);
  if(d.agl<1.2)vyc=Math.max(vyc,-(0.35+d.agl*2.4));
  const alt=d.y-HOME_Y;if(alt>CEIL-3)vyc=Math.min(vyc,(CEIL-alt)*1.0);
  const ay=clamp((vyc-d.vy)*4,-6,7)+d.gy;
  // 轉向
  d.r+=(-lx*M.yaw-d.r)*Math.min(1,h*9);d.psi=wrapPi(d.psi+d.r*h);
  d.vx+=ax*h;d.vy+=ay*h;d.vz+=az*h;d.x+=d.vx*h;d.y+=d.vy*h;d.z+=d.vz*h;
  d.odo+=Math.hypot(d.vx,d.vz)*h;d.flightT+=h;
  d.thr=Math.sqrt(clamp((G+ay)/G,0.15,2.4)/Math.max(0.5,Math.cos(d.th)*Math.cos(d.ph)));
  d.rpm+=(0.55*d.thr-d.rpm)*Math.min(1,h*14);
  // 飛行範圍
  const rr=Math.hypot(d.x,d.z);if(rr>WORLD_R){const k=WORLD_R/rr,ux=d.x/rr,uz=d.z/rr,vo=d.vx*ux+d.vz*uz;d.x*=k;d.z*=k;if(vo>0){d.vx-=vo*ux;d.vz-=vo*uz;}d.ev='fence';}
  if(alt>CEIL-0.5&&ly>0.2)d.ev='ceiling';
  collideDrone(d,h);if(d.st==='crash'||d.st==='down')return;
  // 落地
  if(d.onGround){
    if(d.st==='land'){d.st='idle';d.ev='landed';return;}
    if(d.st==='fly'){if(inp.ly<-0.7){d.gT+=h;if(d.gT>0.4){d.st='idle';d.ev='landed';d.gT=0;return;}}else d.gT=0;
      if(Math.max(Math.abs(inp.lx),Math.abs(inp.ly),Math.abs(inp.rx),Math.abs(inp.ry))<0.1){d.gT2+=h;if(d.gT2>1.5){d.st='idle';d.ev='landed';d.gT2=0;return;}}else d.gT2=0;}
  }else{d.gT=0;d.gT2=0;}
  // 電量：懸停照官方「帶保護罩約 16.5 分鐘」；飛越快掉越快（倍率是估的）
  d.batt-=h/(SPEC.hoverMin*60)*(1+0.5*(sh/12)*(sh/12));
  if(!d.lowWarn&&d.batt<0.15){d.lowWarn=true;d.ev='lowbatt';}
  if(d.batt<=0.03&&d.st==='fly'){d.st='land';d.ev='forceland';}
  if(d.batt<=0){d.batt=0;crashDrone(d,'沒電');}
}

// ---- 計時賽：起飛開始算，照順序穿過所有光圈，回停機坪降落才停錶 ----
function makeRace(){return {i:0,t:0,run:false,done:false,splits:[],ev:null,armed:true};}
function stepRace(R,d,px,py,pz,h){
  R.ev=null;if(R.done)return;
  if(!R.run&&R.armed&&d.st==='takeoff'){R.run=true;R.t=0;}
  if(R.run)R.t+=h;
  if(R.i<GATES.length){const g=GATES[R.i];
    const s0=(px-g.x)*g.nx+(py+.02-g.y)*g.ny+(pz-g.z)*g.nz,s1=(d.x-g.x)*g.nx+(d.y+.02-g.y)*g.ny+(d.z-g.z)*g.nz;
    if((s0<0&&s1>=0)||(s0>0&&s1<=0)){const t=s0/(s0-s1),cx=lerp(px,d.x,t)-g.x,cy=lerp(py,d.y,t)+.02-g.y,cz=lerp(pz,d.z,t)-g.z;
      if(Math.hypot(cx,cy,cz)<g.R-0.02){if(s0<0){R.splits.push(R.t);R.i++;R.ev=R.i===GATES.length?'gate-last':'gate';if(!R.run){R.run=true;}}else R.ev='wrongway';}}
  }else if(d.st==='idle'){if(Math.hypot(d.x,d.z)<PAD_R+0.08){R.done=true;R.run=false;R.ev='finish';}else if(d.ev==='landed')R.ev='offpad';}
}

// ---- 自動駕駛：沿著路線飛（示範用），和玩家用同一組搖桿輸入 ----
function makePilot(mode){return {i:0,v:speedProfile(mode),mode,xte:0};}
function stepPilot(P,d){
  const M=MODES[d.mode],n=PATH.length;let bi=P.i,bd=1e9;
  for(let i=P.i;i<Math.min(n,P.i+90);i++){const p=PATH[i],q=Math.hypot(p.x-d.x,p.y-d.y,p.z-d.z);if(q<bd){bd=q;bi=i;}}
  P.i=bi;P.xte=bd;const sp=Math.hypot(d.vx,d.vz),here=PATH[bi],L=1.0+0.42*sp;
  let j=bi;while(j<n-1&&PATH[j].s<here.s+L)j++;const T=PATH[j];
  let k=bi;while(k<n-1&&PATH[k].s<here.s+0.25*sp+0.3)k++;const Ty=PATH[k];
  const dx=T.x-d.x,dz=T.z-d.z,dh=Math.hypot(dx,dz)||1e-6;let vt=P.v[bi];
  const end=PATH[n-1],de=Math.hypot(end.x-d.x,end.z-d.z);
  if(bi>=n-4){vt=Math.min(vt,de*1.2);}
  const vxd=dx/dh*vt,vzd=dz/dh*vt,cp=Math.cos(d.psi),sn=Math.sin(d.psi);
  let vyd=(Ty.y-d.y)*2.6+here.sl*sp;
  const out={lx:0,ly:0,rx:0,ry:0,brake:false,land:false};
  out.ry=clamp((vxd*cp-vzd*sn)/M.vh,-1,1);out.rx=clamp((vxd*sn+vzd*cp)/M.vh,-1,1);
  out.ly=clamp(vyd>0?vyd/M.up:vyd/M.dn,-1,1);
  const hd=bi>=n-6?d.psi:T.hd;out.lx=-clamp(2.6*wrapPi(hd-d.psi)/M.yaw,-1,1);
  if(bi>=n-4&&de<0.2&&sp<0.5&&Math.abs(d.y-end.y)<0.4)out.land=true;
  return out;}
// ---- 自動返航：先升到 30 公尺（估的），直線飛回停機坪上方，再降落；離停機坪不到 5 m 就直接降落（官方說明書 4.3 節） ----
// 觸發方式照官方分三種：自己按（鍵盤 G、遙控器長按返航鍵）、低電量（這裡的 rthNeed）、遙控器斷訊超過 6 秒（在主程式）。
function makeRth(){return {ph:0};}
function stepRth(Q,d){
  const M=MODES[d.mode],hx=-d.x,hz=-d.z,dist=Math.hypot(hx,hz)||1e-6,alt=d.y-HOME_Y,cp=Math.cos(d.psi),sn=Math.sin(d.psi);
  let vx=0,vz=0,vy=0,hd=d.psi;const out={lx:0,ly:0,rx:0,ry:0,brake:false,land:false};
  if(Q.ph===0){if(dist<5)Q.ph=2;else{vy=clamp((RTH_ALT-alt)*1.2,-M.dn,M.up);hd=Math.atan2(-hz,hx);if(alt>RTH_ALT-0.6||alt>RTH_ALT)Q.ph=1;}}
  if(Q.ph===1){const v=Math.min(M.vh*0.8,dist*0.7+0.2);vx=hx/dist*v;vz=hz/dist*v;vy=clamp((Math.max(RTH_ALT,0)-alt)*1.0,-1,1);if(dist>3)hd=Math.atan2(-hz,hx);if(dist<0.4&&Math.hypot(d.vx,d.vz)<0.6)Q.ph=2;}
  if(Q.ph===2){vx=clamp(hx*1.4,-2.5,2.5);vz=clamp(hz*1.4,-2.5,2.5);vy=dist<1.2?-(alt>4?M.dn:1.0):0;if(alt<1.3&&dist<0.25)out.land=true;}
  out.ry=clamp((vx*cp-vz*sn)/M.vh,-1,1);out.rx=clamp((vx*sn+vz*cp)/M.vh,-1,1);out.ly=clamp(vy>0?vy/M.up:vy/M.dn,-1,1);
  out.lx=-clamp(2.2*wrapPi(hd-d.psi)/M.yaw,-1,1);return out;}

// ---- 一局遊戲：把搖桿、自動駕駛、計時、摔機重來串起來 ----
// 低電量返航：官方只說「電量僅足夠完成返航時」會自動返航，沒給算法；這裡用 爬升＋平飛＋下降＋12 秒餘裕 的時間 ×1.6 倍耗電，再加強制降落的 3%（估的）
function rthNeed(d){const M=MODES[d.mode==='cine'?'normal':d.mode],dist=Math.hypot(d.x,d.z),alt=Math.max(0,d.y-HOME_Y),top=dist<5?alt:Math.max(alt,RTH_ALT);
  return 0.03+((top-alt)/M.up+dist/(M.vh*0.8)+top/M.dn+12)/(SPEC.hoverMin*60)*1.6;}
function makeGame(){return {d:makeDrone(),R:makeRace(),auto:null,pilot:null,rth:null,goto:null,events:[],t:0,downT:0,crashes:0,lowRth:false,noLowRth:false,rthHold:false};}
function resetGame(S,keepMode){const m=S.d.mode;S.d=makeDrone();if(keepMode)S.d.mode=m;S.R=makeRace();S.auto=null;S.pilot=null;S.rth=null;S.downT=0;S.crashes=0;S.lowRth=false;S.rthHold=false;S.events.push('reset');}
function respawn(S){
  const d=S.d,R=S.R,m=d.mode,b=d.batt,ft=d.flightT,od=d.odo;S.d=makeDrone();const n=S.d;n.mode=m;n.batt=Math.max(b,0.2);n.flightT=ft;n.odo=od;
  if(R.i>0&&!R.done){const g=GATES[R.i-1];n.x=g.x+g.nx*1.2;n.y=g.y-0.02;n.z=g.z+g.nz*1.2;n.psi=g.psi;n.st='fly';n.rpm=0.55;n.onGround=false;
    if(S.pilot)S.pilot.i=PATH.gateIdx[R.i-1];}
  else if(S.auto==='demo'){S.pilot=makePilot(n.mode);}
  if(S.auto==='rth'||S.auto==='goto')S.auto=null;S.lowRth=false;
  S.downT=0;S.events.push('respawn');}
function command(S,c){
  const d=S.d;
  if(c==='tl'){if(d.st==='idle')startTakeoff(d);else if(d.st==='fly'){startLand(d);S.events.push('landing');}else if(d.st==='land'||d.st==='takeoff'){d.st='fly';S.events.push('land-off');}if(S.auto==='rth'||S.auto==='goto')S.auto=null;}
  else if(c==='rth'){if(S.auto==='rth'){S.auto=null;S.events.push('rth-off');}else if(d.st==='fly'||d.st==='land'||d.st==='takeoff'){d.st='fly';if(d.mode==='cine')d.mode='normal';S.auto='rth';S.rth=makeRth();S.rthHold=true;S.events.push('rth-on');}}
  else if(c==='demo'){if(S.auto==='demo'){S.auto=null;S.events.push('demo-off');}else{resetGame(S,true);if(S.d.mode==='cine')S.d.mode='normal';S.auto='demo';S.pilot=makePilot(S.d.mode);S.events.push('demo-on');}}
  else if(c==='reset'){resetGame(S,true);}
  // 'goto:站序號'＝自動飛到校園導覽的那一站（在地面會自己起飛）；'goto'＝取消。飛法在 12_導覽判讀.js
  else if(c==='goto'){if(S.auto==='goto'){S.auto=null;S.events.push('goto-off');}}
  else if(c.startsWith('goto:')){const i=+c.slice(5),T=typeof TOUR!=='undefined'?TOUR:null;
    if(T&&T.stops[i]&&i!==T.ALL&&d.st!=='crash'&&d.st!=='down'){if(d.st==='land')d.st='fly';else if(d.st==='idle')startTakeoff(d);     // 還在地面：先自己起飛
      if(d.st!=='idle'){if(d.mode==='cine')d.mode='normal';S.auto='goto';S.goto=makeGoto(i);S.rthHold=true;S.events.push('goto-on');}}}
  else if(c==='mode'){const i=MODE_ORDER.indexOf(d.mode);command(S,'mode:'+MODE_ORDER[(i+1)%3]);}
  else if(c.startsWith('mode:')){const m=c.slice(5);if(MODES[m]&&m!==d.mode&&S.auto!=='demo'){d.mode=m;S.events.push('mode');}}
}
function stepGame(S,u,h){
  const d=S.d;S.t+=h;let inp=u;
  const active=Math.max(Math.abs(u.lx),Math.abs(u.ly),Math.abs(u.rx),Math.abs(u.ry))>0.3||u.brake;
  if(!active)S.rthHold=false;                       // 返航開始時搖桿還推著：要先放開一次，之後再動才算取消（不然一開始就被自己取消）
  if(S.auto&&active&&!(S.auto!=='demo'&&S.rthHold)){S.events.push(S.auto==='demo'?'demo-off':S.auto==='goto'?'goto-off':'rth-off');S.auto=null;}
  if(!S.lowRth&&!S.noLowRth&&d.st==='fly'&&S.auto!=='rth'&&d.batt<rthNeed(d)){S.lowRth=true;command(S,'rth');if(S.auto==='rth')S.events.push('rth-low');}   // 每趟只自動觸發一次；取消後繼續飛，到 3% 強制降落
  if(S.auto==='demo'){
    if(S.R.done){S.auto=null;S.events.push('demo-done');}
    else if(d.st==='idle'&&S.R.i<GATES.length){if(S.R.i>0||d.flightT>0){/* 中途落地：重新起飛接著飛 */}startTakeoff(d);inp=ZERO;}
    else if(d.st==='fly'){const o=stepPilot(S.pilot,d);inp=o;if(o.land)startLand(d);}
    else inp=ZERO;}
  else if(S.auto==='rth'){
    if(d.st==='fly'){const o=stepRth(S.rth,d);inp=o;if(o.land){startLand(d);S.auto=null;S.events.push('rth-land');}}
    else if(d.st!=='land'){S.auto=null;}else inp=ZERO;}
  else if(S.auto==='goto'){inp=ZERO;
    if(d.st==='fly'){const o=stepGoto(S.goto,d,h);inp=o;if(o.done||o.stuck){S.auto=null;S.events.push(o.done?'goto-done':'goto-stuck');}}
    else if(d.st!=='spool'&&d.st!=='takeoff')S.auto=null;}                                              // 摔機、強制降落、落地了：不飛了
  const px=d.x,py=d.y,pz=d.z;S.inp=inp;
  stepDrone(d,inp,h);
  if(d.ev){S.events.push(d.ev);if(d.ev==='crash'||d.ev==='water')S.crashes++;}
  stepRace(S.R,d,px,py,pz,h);if(S.R.ev)S.events.push(S.R.ev);
  if(d.st==='down'){S.downT+=h;if(S.downT>2.2)respawn(S);}else S.downT=0;
}
