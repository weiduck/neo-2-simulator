// ================= 62 校園導覽的畫面：飛到哪一站，就顯示那一站的介紹卡；建物上方的站名；小地圖上的站點 =================
// 判讀在 12_導覽判讀.js（TOUR、tourStep）。只有校園地圖有；公園地圖 TOUR 是 null，這裡的函式都直接跳過。
const TR=TOUR?makeTour():null,TL=[];
let tourOn=!!TOUR,tourShown=-2,tourCnt=-1,tourLayT=0;
const TOUR_BADGE={'官方數字':'a','照片量測':'b','推定':'c'};
if(TOUR){
  const box=$('tlabs');
  TOUR.stops.forEach((s,i)=>{if(i===TOUR.ALL){TL.push(null);return;}
    const el=document.createElement('div');el.textContent=s.name;box.appendChild(el);
    TL.push({el,i,x:s.at[0]+MESH.ox,y:s.at[2],z:MESH.oz-s.at[1],w:s.name.length*13+34,ok:false,vis:false,cls:'',sx:0,sy:0,d:0});});
  $('tour').style.display='block';$('bTour').classList.add('on');
  $('tour').addEventListener('click',()=>{$('tour').classList.toggle('alt');tourLayT=0;});   // 點卡片：寬畫面＝收起來；窄畫面＝展開全文
}
function tourToggle(){if(!TOUR)return;tourOn=!tourOn;$('tour').style.display=tourOn?'block':'none';$('bTour').classList.toggle('on',tourOn);tourLayT=0;
  toast(tourOn?'校園導覽：開':'校園導覽：關','',1);}
// 介紹卡的內容（換站或「已逛」數字變了才重畫）
function tourCard(){
  const i=TR.cur;if(i===tourShown&&TR.nSeen===tourCnt)return;
  const el=$('tour'),chg=i!==tourShown;tourShown=i;tourCnt=TR.nSeen;
  $('tourC').textContent='已逛 '+TR.nSeen+'/'+TOUR.n;
  if(!chg)return;
  const L=$('tourL'),B=$('tourB');L.textContent='';
  const add=(tag,txt)=>{const e=document.createElement(tag);e.textContent=txt;L.appendChild(e);};
  if(i<0){$('tourN').textContent='校園導覽';B.textContent='';B.className='';
    add('p','飛到哪一棟的上空或旁邊，這裡就介紹那一棟。');add('p','升到 '+TOUR.HIGH+' m 以上看全校。');}
  else{const s=TOUR.stops[i];$('tourN').textContent=s.name;B.textContent=s.badge||'';B.className=TOUR_BADGE[s.badge]||'b';
    for(const t of s.lines)add('p',t);add('small','資料來源：'+s.src);
    el.classList.remove('new');void el.offsetWidth;el.classList.add('new');}   // 換站時卡片閃一下
  L.scrollTop=0;el.scrollTop=0;}
// 介紹卡的位置：接在左上角儀表（或體感預覽）下面，不要壓到左搖桿；放不下就只留標題
function tourLayout(){
  const el=$('tour'),b=$('body'),te=$('tele');let top=te.offsetTop+te.offsetHeight+8;
  if(!b.hidden)top=b.offsetTop+b.offsetHeight+8;
  const lim=VW<=620?VH-214:$('sl').getBoundingClientRect().top-26,room=lim-top;
  el.style.top=top+'px';el.style.maxHeight=Math.max(32,room)+'px';el.classList.toggle('tiny',room<92);}
// 每一格呼叫一次（run＝遊戲沒有暫停）
function tourTick(d,dt,run){
  if(!TOUR)return;
  if(run){const e=tourStep(TR,d,dt);
    if(tourOn){
      if(e==='change'&&TR.cur>=0)beep(620,.07,.05);
      else if(e==='seen')beep(990,.08,.06);
      else if(e==='all'){toast(TOUR.n+' 站都逛過了！','ok',3.4);beep(784,.1,.1,'sine',0);beep(988,.1,.1,'sine',.12);beep(1319,.22,.1,'sine',.24);}}}
  if(!tourOn)return;
  tourCard();tourLayT-=dt;if(tourLayT<=0){tourLayT=0.2;tourLayout();}}
// 建物上方的站名：投影到畫面上；近的優先，疊在一起就只留近的。目前這一站是橘色，逛過的前面有勾
const _tv=new V3(),_tu=[];
function tourLabels(show){
  if(!TOUR)return;const box=$('tlabs'),on=show&&tourOn;
  if(box._on!==on){box._on=on;box.style.display=on?'block':'none';}if(!on)return;
  const arr=[];
  for(const L of TL){if(!L)continue;
    _tv.set(L.x,L.y,L.z).applyMatrix4(cam.matrixWorldInverse);const zc=-_tv.z;L.ok=false;if(zc<3||zc>340)continue;
    _tv.applyMatrix4(cam.projectionMatrix);if(Math.abs(_tv.x)>1.04||Math.abs(_tv.y)>1.04)continue;
    L.sx=(_tv.x*0.5+0.5)*VW;L.sy=(-_tv.y*0.5+0.5)*VH;L.d=zc;L.ok=true;arr.push(L);}
  arr.sort((a,b)=>(b.i===TR.cur)-(a.i===TR.cur)||a.d-b.d);_tu.length=0;
  for(const L of arr){const x0=L.sx-L.w/2,y0=L.sy-24,x1=x0+L.w,y1=L.sy;let hit=false;
    for(const r of _tu)if(x0<r[2]&&x1>r[0]&&y0<r[3]&&y1>r[1]){hit=true;break;}
    if(hit)L.ok=false;else _tu.push([x0-3,y0-2,x1+3,y1+2]);}
  for(const L of TL){if(!L)continue;
    if(L.ok!==L.vis){L.vis=L.ok;L.el.style.display=L.ok?'block':'none';}if(!L.ok)continue;
    L.el.style.transform='translate('+L.sx.toFixed(1)+'px,'+L.sy.toFixed(1)+'px) translate(-50%,-100%)';
    const cls=(L.i===TR.cur?'cur':'')+(TR.seen[L.i]?' seen':'');if(cls!==L.cls){L.cls=cls;L.el.className=cls;}}}
// 小地圖上的站點（小方塊）：還沒逛＝白、逛過＝綠、目前這一站＝黃
function tourMini(g,t){
  if(!TOUR||!tourOn)return;g.strokeStyle='rgba(16,32,48,.9)';g.lineWidth=1.5;
  for(const L of TL){if(!L)continue;const c=L.i===TR.cur,r=c?5+0.8*Math.sin(t*6):3.3,x=mx(L.x),y=mz(L.z);
    g.fillStyle=c?'#ffd34d':TR.seen[L.i]?'#7fe08f':'#fff';g.beginPath();g.rect(x-r,y-r,2*r,2*r);g.fill();g.stroke();}}
