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
  return {stops,n:stops.length,ALL,FIELD,NEAR,HIGH,own,feet,score,best};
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
