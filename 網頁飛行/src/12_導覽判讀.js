// ================= 12 校園導覽判讀：無人機現在算在哪一站（不需要 three.js，node 也能跑） =================
// 導覽點來自同一位作者的校園導覽網頁（另一個專案），和校園模型同一套座標：at＝[東, 北, 上]（公尺），r＝那一站大概的半徑；r＝0 的那一筆是「全校」。
// 瀏覽器用頁面裡內嵌的 TOUR_D，node 測試用全域的 __NEO_TOUR。只有校園地圖有導覽。
const TOUR=IS_SCHOOL?(()=>{
  const stops=typeof __NEO_TOUR!=='undefined'?__NEO_TOUR:typeof TOUR_D!=='undefined'?TOUR_D:null;if(!Array.isArray(stops)||!stops.length)return null;
  const NEAR=8,HIGH=50;                       // 離建物外框幾公尺以內算「在那一棟旁邊」；離地幾公尺以上算「全校鳥瞰」。兩個都是自己定的
  const ALL=stops.findIndex(s=>!(s.r>0)),FIELD=stops.findIndex(s=>s.id==='field');
  const inPoly=(x,y,p)=>{let r=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[i],b=p[j];if((a[1]>y)!==(b[1]>y)&&x<a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]))r=!r;}return r;};
  const segDist=(x,y,a,b)=>{const dx=b[0]-a[0],dy=b[1]-a[1],t=clamp(((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1),0,1);return Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy);};
  const polyDist=(x,y,p)=>{if(inPoly(x,y,p))return 0;let d=1e9;for(let i=0,j=p.length-1;i<p.length;j=i++)d=Math.min(d,segDist(x,y,p[i],p[j]));return d;};
  // 每個建物外框算哪一站的：導覽點（at，或 own 裡替其他幾塊各給的一個點）落在外框裡的就是它的；還有剩下的，歸給最近的、本來就有外框的那一站
  const own=SCH.foot.map(f=>stops.findIndex((s,i)=>i!==ALL&&i!==FIELD&&[s.at,...(s.own||[])].some(p=>inPoly(p[0],p[1],f))));
  const has=[...new Set(own.filter(i=>i>=0))];
  SCH.foot.forEach((f,k)=>{if(own[k]>=0)return;let cx=0,cy=0;for(const p of f){cx+=p[0];cy+=p[1];}cx/=f.length;cy/=f.length;
    let b=-1,bd=1e9;for(const i of has){const s=stops[i],d=Math.hypot(cx-s.at[0],cy-s.at[1])/s.r;if(d<bd){bd=d;b=i;}}own[k]=b;});
  const feet=stops.map((_,i)=>SCH.foot.filter((f,k)=>own[k]===i));
  const pg=SCH.pg,pc=Math.cos(pg.deg*DEG),ps=Math.sin(pg.deg*DEG);
  // 分數（e、n＝東、北）：0～0.5＝就在那一站上面（建物正上方是 0；操場、圓形的站從中心往邊緣 0→0.5），0.5～1＝在旁邊 NEAR 公尺以內，1 以上不算。
  // 這樣「正在某個東西上面」一定贏過「只是在另一棟旁邊」。
  const edge=(d,r)=>d<=r?0.5*d/r:0.5+0.5*(d-r)/NEAR;
  const score=(i,e,n)=>{
    if(i===FIELD){const de=e-pg.c[0],dn=n-pg.c[1],lx=de*pc+dn*ps,ly=-de*ps+dn*pc;return edge(Math.hypot(Math.max(Math.abs(lx)-pg.hs,0),ly),pg.ro);}   // 操場＝跑道外緣圍起來的那一圈
    if(feet[i].length){let d=1e9;for(const f of feet[i])d=Math.min(d,polyDist(e,n,f));return d<=0?0:0.5+0.5*d/NEAR;}
    const s=stops[i];return edge(Math.hypot(e-s.at[0],n-s.at[1]),s.r);};
  // 這個位置（東、北）最像哪一站；都不像就回傳 −1。不看高度
  const best=(e,n)=>{let b=-1,bs=1;for(let i=0;i<stops.length;i++){if(i===ALL)continue;const s=score(i,e,n);if(s<bs){bs=s;b=i;}}return b;};
  // 小地圖上點的位置算哪一站：先照上面的規則；都不像，就找 15 m 以內最近的導覽點
  const near=(e,n)=>{let b=best(e,n);if(b<0){let bd=15;stops.forEach((s,i)=>{const q=Math.hypot(e-s.at[0],n-s.at[1]);if(i!==ALL&&q<bd){bd=q;b=i;}});}return b;};
  return {stops,n:stops.length,ALL,FIELD,NEAR,HIGH,own,feet,score,best,near};
})():null;
// 遊戲座標 → 那一站的序號（不含遲滯；測試和小工具用）
const tourAt=(x,y,z)=>!TOUR?-1:TOUR.ALL>=0&&y-HOME_Y>=TOUR.HIGH?TOUR.ALL:TOUR.best(x-MESH.ox,MESH.oz-z);
function makeTour(){return {cur:-1,cand:-1,candT:0,dwell:0,seen:new Uint8Array(TOUR.n),nSeen:0};}
// 每一格呼叫一次：更新「現在在哪一站」。回傳 null、'change'（換站，或離開變成沒有）、'seen'（這一站第一次算逛過）、'all'（剛好全部逛完）
// 有遲滯：新的一站要明顯比現在這站更近才換、要連續 0.3 秒才算數（離開要 1.5 秒），貼著兩棟中間飛不會一直跳。
// 起飛之後、在同一站待滿 0.8 秒才算逛過（停在停機坪上不算）。
function tourStep(T,d,dt){
  const e=d.x-MESH.ox,n=MESH.oz-d.z,alt=d.y-HOME_Y,cur=T.cur,A=TOUR.ALL;let want;
  if(A>=0&&alt>=(cur===A?TOUR.HIGH-6:TOUR.HIGH))want=A;
  else{let b=-1,bs=1;for(let i=0;i<TOUR.n;i++){if(i===A)continue;const s=TOUR.score(i,e,n);if(s<bs){bs=s;b=i;}}
    if(cur>=0&&cur!==A){const sc=TOUR.score(cur,e,n);want=sc<1.1&&(b<0||b===cur||bs>sc-0.12)?cur:b;}else want=b;}
  let ev=null;
  if(want===cur){T.cand=cur;T.candT=0;}
  else{if(want!==T.cand){T.cand=want;T.candT=0;}T.candT+=dt;if(T.candT>=(want<0?1.5:0.3)){T.cur=want;T.dwell=0;T.cand=want;T.candT=0;ev='change';}}
  if(T.cur>=0){T.dwell+=dt;
    if(!T.seen[T.cur]&&T.dwell>=0.8&&(d.st==='fly'||d.st==='takeoff'||d.st==='land')){T.seen[T.cur]=1;T.nSeen++;ev=T.nSeen===TOUR.n?'all':'seen';}}
  return ev;}

// ---- 點哪一站，飛機就自動飛過去（command(S,'goto:站序號')；畫面上的點選在 62_導覽.js） ----
// 停在哪：那一站導覽點的正上方，離所有東西（屋頂、樹、旗桿、光圈、地面）至少 GO_H 公尺的最低高度。
// 怎麼飛：先煞停，原地升到「整條直線離所有東西至少 GO_PAD 公尺」的高度，直線平飛過去，到了再升降到要停的高度。這些數字都是自己定的
const GO_H=8,GO_PAD=4;
const topAt=(x,z)=>Math.max(0,meshTop(x,1e3,z));
function gotoSpot(i){const s=TOUR.stops[i],x=s.at[0]+MESH.ox,z=MESH.oz-s.at[1];let y=topAt(x,z)+GO_H;
  while(y<CEIL-10&&clearance(x,y,z,GO_H).d<GO_H-0.02)y+=0.5;return {x,y,z};}
// 從 (x0,z0) 直線到 (x1,z1)、高度 y：沿路（每 1 m 看一次）離最近的東西有沒有 GO_PAD 公尺
function lineOk(x0,z0,x1,z1,y){const n=Math.max(1,Math.ceil(Math.hypot(x1-x0,z1-z0)));
  for(let k=0;k<=n;k++)if(clearance(x0+(x1-x0)*k/n,y,z0+(z1-z0)*k/n,GO_PAD).d<GO_PAD-1e-6)return false;return true;}
function makeGoto(i){const p=gotoSpot(i);return {i,ph:0,x:p.x,y:p.y,z:p.z,yc:null,best:1e9,stuck:0};}
// 回傳虛擬搖桿（和自動返航同一套寫法）；done＝到了，stuck＝連續 5 秒沒有更靠近（被擋住了）
function stepGoto(Q,d,h){
  const M=MODES[d.mode],hx=Q.x-d.x,hz=Q.z-d.z,dist=Math.hypot(hx,hz)||1e-6,sp=Math.hypot(d.vx,d.vz),cp=Math.cos(d.psi),sn=Math.sin(d.psi);
  let vx=0,vz=0,vy=0,left;const hd=dist>3?Math.atan2(-hz,hx):d.psi,out={lx:0,ly:0,rx:0,ry:0,brake:false,done:false,stuck:false};
  if(Q.ph===0){                                         // 煞停 → 算這趟要飛多高 → 原地升上去
    if(Q.yc===null&&sp<1){if(dist<2)Q.ph=2;else{let y=Q.y;while(y<CEIL-5&&!lineOk(d.x,d.z,Q.x,Q.z,y))y+=1;Q.yc=y;}}
    if(Q.yc!==null){vy=clamp((Q.yc-d.y)*1.2,0,M.up);if(d.y>Q.yc-0.6)Q.ph=1;}
    left=2e3+(Q.yc===null?1e3+sp:Math.max(0,Q.yc-d.y));}
  if(Q.ph===1){const v=Math.min(M.vh*0.8,dist*0.7+0.2);vx=hx/dist*v;vz=hz/dist*v;vy=clamp((Q.yc-d.y)*1.0,-M.dn,M.up);left=1e3+dist;if(dist<0.5&&sp<0.7)Q.ph=2;}
  if(Q.ph===2){vx=clamp(hx*1.4,-2.5,2.5);vz=clamp(hz*1.4,-2.5,2.5);vy=clamp((Q.y-d.y)*1.2,-M.dn,M.up);left=dist+Math.abs(Q.y-d.y);if(Math.abs(Q.y-d.y)<0.3&&dist<0.8)out.done=true;}
  if(left<Q.best-0.05){Q.best=left;Q.stuck=0;}else{Q.stuck+=h;if(Q.stuck>5)out.stuck=true;}
  out.ry=clamp((vx*cp-vz*sn)/M.vh,-1,1);out.rx=clamp((vx*sn+vz*cp)/M.vh,-1,1);out.ly=clamp(vy>0?vy/M.up:vy/M.dn,-1,1);
  out.lx=-clamp(2.2*wrapPi(hd-d.psi)/M.yaw,-1,1);return out;}
// 畫面上點一下：沿著那條視線（起點、方向，遊戲座標）找到它碰到的地面、屋頂或樹頂，回傳那個位置算哪一站（−1＝都不是）
function tourPick(ox,oy,oz,dx,dy,dz){
  for(let t=0.5;t<450;t+=t<80?0.4:0.8){const x=ox+dx*t,y=oy+dy*t,z=oz+dz*t;
    if(y<=topAt(x,z))return TOUR.best(x-MESH.ox,MESH.oz-z);
    if(dy>=0&&y>60)break;}
  return -1;}
