// ================= 60 介面：搖桿、儀表、小地圖、指引、聲音、紀錄 =================
const fmtT=t=>{const m=Math.floor(t/60),s=t-m*60;return String(m).padStart(2,'0')+':'+(s<10?'0':'')+s.toFixed(1);};
const GATE_NAME=IS_SCHOOL?['操場中央','跑道東側','司令臺前','跑道西側','校門上空','東側校舍','校園東北角','孝悌樓屋頂','忠勤樓','回程']:['草地','池塘前','橋下','山腳','山腰','山丘西側','涼亭','林蔭道','球門','回程'];
// ---- 搖桿輸入：鍵盤、螢幕上的兩個搖桿、手把、鏡頭體感、真的遙控器，合成同一組數值 ----
const touch={l:{id:-1,x:0,y:0},r:{id:-1,x:0,y:0}},kb={lx:0,ly:0,rx:0,ry:0},U={lx:0,ly:0,rx:0,ry:0,brake:false};
const held={brake:false,gimUp:false,gimDn:false};
const SH={lx:0,ly:0,rx:0,ry:0};                                  // 畫面上搖桿圓點顯示的值（自動飛行時顯示自動駕駛打的桿）
for(const side of['l','r']){const el=$('s'+side),t=touch[side];
  const set=e=>{const b=el.getBoundingClientRect(),R=b.width/2,x=(e.clientX-b.left-R)/(R*0.7),y=(e.clientY-b.top-R)/(R*0.7),m=Math.hypot(x,y);t.x=m>1?x/m:x;t.y=m>1?y/m:y;};
  el.addEventListener('pointerdown',e=>{e.preventDefault();t.id=e.pointerId;try{el.setPointerCapture(e.pointerId);}catch(_){}set(e);});
  el.addEventListener('pointermove',e=>{if(e.pointerId===t.id)set(e);});
  const end=e=>{if(e.pointerId===t.id){t.id=-1;t.x=t.y=0;}};el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);}
let padOK=true;const padPrev=[];
const expo=v=>v*(0.4+0.6*Math.abs(v)),dz=v=>Math.abs(v)<0.12?0:(v-Math.sign(v)*0.12)/0.88;
// ---- 真的遙控器（DJI RC-N3）：搖桿值有兩條路進來，都交給 rcFeed() ----
//   sse＝本機的橋接程式（遙控器/遙控器橋接.py）用 rc 這個網址一直推進來；只有從本機網址（127.0.0.1）開這一頁才會去連。
//   usb＝網頁自己用 Web Serial 讀（65_遙控器直連.js）；線上版走這條，Chrome、Edge 電腦版才有。
// 一包的內容：lx ly rx ry cam＝−1～1、ok＝遙控器有在回、kb＝讀得到按鍵資料、rth＝返航鍵正被按著、kl＝認到的返航鍵（-1＝還沒認）、kn＝認鍵次數（變大＝剛認到）
const RC={ok:false,seen:false,via:'',t:-1e9,lx:0,ly:0,rx:0,ry:0,cam:0,was:null,upT:0,armed:true,n:0,
  kb:false,rth:false,kl:-1,kn:-1,learned:false,prev:false,hT:0,fired:false,brakeT:0,lostT:0,used:false,tip:''};
function rcFeed(m){RC.seen=true;RC.ok=!!m.ok;RC.lx=+m.lx||0;RC.ly=+m.ly||0;RC.rx=+m.rx||0;RC.ry=+m.ry||0;RC.cam=+m.cam||0;RC.t=performance.now();RC.n++;
  RC.kb=!!m.kb;RC.rth=!!m.rth;RC.kl=typeof m.kl==='number'?m.kl:-1;const kn=m.kn|0;if(RC.kn>=0&&kn>RC.kn)RC.learned=true;RC.kn=kn;}
try{if(/^(127\.0\.0\.1|localhost)$/.test(location.hostname)&&typeof EventSource!=='undefined'){
  const es=new EventSource('rc');
  es.onmessage=e=>{if(RC.via==='usb')return;try{const m=JSON.parse(e.data);RC.via='sse';rcFeed(m);}catch(_){}};   // 網頁已經自己接上遙控器時，以它為準
  es.onerror=()=>{if(RC.via==='sse')RC.ok=false;};}}catch(_){}
const rcLive=()=>RC.ok&&performance.now()-RC.t<700;
function readInput(dt){
  const k=kbDown,slow=(k.ShiftLeft||k.ShiftRight)?0.4:1;
  const tg={lx:((k.KeyD?1:0)-(k.KeyA?1:0))*slow,ly:((k.KeyW?1:0)-(k.KeyS?1:0))*slow,
    rx:(((k.ArrowRight||k.KeyL)?1:0)-((k.ArrowLeft||k.KeyJ)?1:0))*slow,ry:(((k.ArrowUp||k.KeyI)?1:0)-((k.ArrowDown||k.KeyK)?1:0))*slow};
  for(const a in kb){const dd=tg[a]-kb[a],r=((Math.abs(tg[a])<Math.abs(kb[a])||tg[a]*kb[a]<0)?12:6)*dt;kb[a]+=clamp(dd,-r,r);}
  let lx=kb.lx,ly=kb.ly,rx=kb.rx,ry=kb.ry,brake=!!k.Space||held.brake,gUp=!!k.KeyE||held.gimUp,gDn=!!k.KeyQ||held.gimDn;
  if(touch.l.id>=0){lx=expo(touch.l.x);ly=-expo(touch.l.y);}
  if(touch.r.id>=0){rx=expo(touch.r.x);ry=-expo(touch.r.y);}
  if(padOK){try{const gps=navigator.getGamepads?navigator.getGamepads():[];for(const gp of gps){if(!gp||!gp.connected||gp.axes.length<4)continue;
      const a=gp.axes.map(dz);if(Math.abs(a[0])+Math.abs(a[1])>0){lx=expo(a[0]);ly=-expo(a[1]);}if(Math.abs(a[2])+Math.abs(a[3])>0){rx=expo(a[2]);ry=-expo(a[3]);}
      const B=i=>!!(gp.buttons[i]&&gp.buttons[i].pressed),edge=(i,code)=>{const p=B(i);if(p&&!padPrev[i])onKey(code);padPrev[i]=p;};
      edge(0,'KeyT');edge(2,'KeyC');edge(3,'KeyM');edge(8,'KeyG');edge(9,'KeyR');if(B(1))brake=true;if(B(5))gUp=true;if(B(4))gDn=true;break;}}catch(_){padOK=false;}}
  if(BD.on){const o=BD.B.out;if(o.lx)lx=o.lx*BK.yawK;if(o.ly)ly=o.ly;if(o.rx)rx=o.rx;if(o.ry)ry=o.ry;}   // 鏡頭體感（67_體感.js）：有動作就以身體為準；沒接手時四軸都是 0
  if(RC.brakeT>0){RC.brakeT-=dt;brake=true;}                 // 遙控器短按返航鍵＝急停懸停
  const rc=rcLive();if(rc){if(RC.lx)lx=expo(RC.lx);if(RC.ly)ly=expo(RC.ly);if(RC.rx)rx=expo(RC.rx);if(RC.ry)ry=expo(RC.ry);}   // 遙控器有推桿就以遙控器為準
  U.lx=clamp(lx,-1,1);U.ly=clamp(ly,-1,1);U.rx=clamp(rx,-1,1);U.ry=clamp(ry,-1,1);U.brake=brake;U.gim=clamp((gUp?1:0)-(gDn?1:0)+(rc?RC.cam:0),-1,1);return U;}
// ---- 按鈕 ----
document.querySelectorAll('[data-k]').forEach(b=>{b.addEventListener('click',e=>{e.preventDefault();onKey(b.dataset.k);b.blur();});});
document.querySelectorAll('[data-h]').forEach(b=>{const n=b.dataset.h,on=e=>{e.preventDefault();held[n]=true;b.classList.add('dn');},off=()=>{held[n]=false;b.classList.remove('dn');};
  b.addEventListener('pointerdown',on);b.addEventListener('pointerup',off);b.addEventListener('pointercancel',off);b.addEventListener('pointerleave',off);});
// ---- 提示文字 ----
let toastT=0;
function toast(msg,cls,sec=2.2){const el=$('toast');el.textContent=msg;el.className=cls||'';el.style.opacity=1;toastT=sec;}
function hint(msg,cls){const el=$('hint');if(el._m===msg+cls)return;el._m=msg+cls;el.innerHTML=msg;el.className='pn '+(cls||'');}
// ---- 紀錄（每個檔位各記一個最佳時間） ----
const store={mem:{},async get(k){try{if(window.mausbot&&mausbot.state){const v=await mausbot.state.get(k);if(v!=null)return v;}}catch(_){}
    try{const s=localStorage.getItem(k);if(s)return JSON.parse(s);}catch(_){}return this.mem[k];},
  async set(k,v){this.mem[k]=v;try{if(window.mausbot&&mausbot.state){await mausbot.state.set(k,v);return;}}catch(_){}try{localStorage.setItem(k,JSON.stringify(v));}catch(_){}}};
const BEST_SLOT=IS_SCHOOL?'neo2-best-school':'neo2-best';
let BEST={};store.get(BEST_SLOT).then(v=>{if(v&&typeof v==='object')BEST=v;}).catch(()=>{});
// ---- 聲音（預設關） ----
let AC=null,sndOn=false,mot=null;
function initAudio(){if(AC)return;try{AC=new (window.AudioContext||window.webkitAudioContext)();
  const out=AC.createGain();out.gain.value=0;const lp=AC.createBiquadFilter();lp.type='lowpass';lp.frequency.value=2600;lp.connect(out);out.connect(AC.destination);
  const os=[0,1,2,3].map(i=>{const o=AC.createOscillator();o.type=i<2?'sawtooth':'square';o.frequency.value=200;const g=AC.createGain();g.gain.value=i<2?0.5:0.22;o.connect(g);g.connect(lp);o.start();return o;});
  mot={out,os,lp};}catch(_){AC=null;}}
function setSound(on){sndOn=on;if(on){initAudio();if(AC&&AC.state==='suspended')AC.resume();}else if(mot)mot.out.gain.value=0;$('bSnd').classList.toggle('on',on);}
function motorSound(rpm,dist,thr){if(!sndOn||!mot)return;const t=AC.currentTime,f=70+rpm*640,det=[1,1.013,2.004,0.5];
  mot.os.forEach((o,i)=>o.frequency.setTargetAtTime(f*det[i],t,0.04));mot.lp.frequency.setTargetAtTime(900+rpm*3800,t,0.05);
  mot.out.gain.setTargetAtTime(rpm<0.02?0:(0.012+0.05*rpm)/(1+dist*0.12),t,0.05);}
function beep(f,dur=0.12,vol=0.12,type='sine',when=0){if(!sndOn||!AC)return;const t=AC.currentTime+when,o=AC.createOscillator(),g=AC.createGain();o.type=type;o.frequency.value=f;
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol,t+0.01);g.gain.exponentialRampToValueAtTime(0.0001,t+dur);o.connect(g);g.connect(AC.destination);o.start(t);o.stop(t+dur+0.02);}
function thud(){if(!sndOn||!AC)return;const n=AC.sampleRate*0.25,b=AC.createBuffer(1,n,AC.sampleRate),a=b.getChannelData(0);for(let i=0;i<n;i++)a[i]=(Math.random()*2-1)*Math.pow(1-i/n,2.2);
  const s=AC.createBufferSource(),g=AC.createGain();g.gain.value=0.35;s.buffer=b;s.connect(g);g.connect(AC.destination);s.start();}
// ---- 小地圖（上方是 -z，右邊是 +x；整張地圖） ----
const mini=$('mini'),mctx=mini.getContext('2d'),MW=mini.width,MS=(MW/2-8)/WORLD_R,mx=x=>MW/2+x*MS,mz=z=>MW/2+z*MS;
const miniBase=(()=>{const c=mkCanvas(MW,MW),g=c.getContext('2d');
  g.fillStyle=IS_SCHOOL?'rgba(28,36,48,.66)':'rgba(16,44,30,.62)';g.beginPath();g.arc(MW/2,MW/2,MW/2-2,0,6.3);g.fill();g.save();g.beginPath();g.arc(MW/2,MW/2,MW/2-3,0,6.3);g.clip();
  if(IS_SCHOOL){
    // 校園：校地外框、操場跑道、各棟外框、樹（資料是「東、北」平面座標，轉成遊戲座標再畫）
    const poly=a=>{g.beginPath();a.forEach((q,i)=>{const x=mx(q[0]+MESH.ox),y=mz(MESH.oz-q[1]);i?g.lineTo(x,y):g.moveTo(x,y);});g.closePath();};
    g.fillStyle='rgba(200,192,170,.34)';poly(SCH.campus);g.fill();g.strokeStyle='rgba(255,255,255,.5)';g.lineWidth=1.2;g.stroke();
    {const q=SCH.pg,hs=q.hs*MS,st=r=>{g.beginPath();g.moveTo(-hs,-r);g.lineTo(hs,-r);g.arc(hs,0,r,-Math.PI/2,Math.PI/2);g.lineTo(-hs,r);g.arc(-hs,0,r,Math.PI/2,Math.PI*1.5);g.closePath();};
     g.save();g.translate(mx(q.c[0]+MESH.ox),mz(MESH.oz-q.c[1]));g.rotate(-q.deg*DEG);g.fillStyle='rgba(58,112,190,.9)';st(q.ro*MS);g.fill();g.fillStyle='rgba(96,164,84,.95)';st(q.ri*MS);g.fill();g.restore();}
    g.fillStyle='rgba(232,226,214,.92)';g.strokeStyle='rgba(40,50,64,.8)';g.lineWidth=1;for(const f of SCH.foot){poly(f);g.fill();g.stroke();}
    g.fillStyle='rgba(70,140,70,.85)';for(const t of SCH.trees){g.beginPath();g.arc(mx(t[1]+MESH.ox),mz(MESH.oz-t[2]),Math.max(1.5,1.6*t[3]*MS),0,6.3);g.fill();}
    g.restore();g.strokeStyle='rgba(140,230,255,.8)';g.lineWidth=2;g.setLineDash([5,5]);g.beginPath();g.arc(MW/2,MW/2,WORLD_R*MS,0,6.3);g.stroke();return c;}
  g.fillStyle='rgba(120,170,90,.20)';for(const t of TREES){g.beginPath();g.arc(mx(t.x),mz(t.z),Math.max(1.6,t.cr*MS),0,6.3);g.fill();}
  g.strokeStyle='rgba(225,210,170,.75)';g.lineWidth=2.4;g.lineJoin='round';for(const w of WALKS){g.beginPath();w.forEach((p,i)=>i?g.lineTo(mx(p[0]),mz(p[1])):g.moveTo(mx(p[0]),mz(p[1])));g.stroke();}
  g.fillStyle='#3f8fb0';g.beginPath();g.arc(mx(POND.x),mz(POND.z),(POND.R-3)*MS,0,6.3);g.fill();
  const bx=Math.cos(BRIDGE.yaw)*BRIDGE.hl,bz=-Math.sin(BRIDGE.yaw)*BRIDGE.hl;g.strokeStyle='#c69a62';g.lineWidth=3.2;g.beginPath();g.moveTo(mx(BRIDGE.x-bx),mz(BRIDGE.z-bz));g.lineTo(mx(BRIDGE.x+bx),mz(BRIDGE.z+bz));g.stroke();
  g.fillStyle='rgba(110,190,90,.9)';g.fillRect(mx(FIELD.x-FIELD.hx),mz(FIELD.z-FIELD.hz),FIELD.hx*2*MS,FIELD.hz*2*MS);g.strokeStyle='rgba(255,255,255,.7)';g.lineWidth=1;g.strokeRect(mx(FIELD.x-FIELD.hx),mz(FIELD.z-FIELD.hz),FIELD.hx*2*MS,FIELD.hz*2*MS);
  g.fillStyle='#d9d2c0';for(const q of[PAV,KIOSK]){g.fillRect(mx(q.x)-3.5,mz(q.z)-3.5,7,7);}g.fillStyle='#e8553d';g.beginPath();g.arc(mx(TOWER.x),mz(TOWER.z),4,0,6.3);g.fill();
  g.restore();g.strokeStyle='rgba(140,230,255,.8)';g.lineWidth=2;g.setLineDash([5,5]);g.beginPath();g.arc(MW/2,MW/2,WORLD_R*MS,0,6.3);g.stroke();return c;})();
function drawMini(S,t){
  const g=mctx,d=S.d,R=S.R;g.clearRect(0,0,MW,MW);g.drawImage(miniBase,0,0);
  g.font='700 13px -apple-system,Helvetica,Arial,sans-serif';g.textAlign='center';g.textBaseline='middle';
  GATES.forEach((q,i)=>{const x=mx(q.x),y=mz(q.z),nx=i===R.i;g.fillStyle=i<R.i?'rgba(170,230,170,.55)':nx?'#ffa41c':'#39d2ff';g.beginPath();g.arc(x,y,nx?7.5+1.5*Math.sin(t*6):5,0,6.3);g.fill();
    if(nx){g.fillStyle='#1a1205';g.fillText(String(q.n),x,y+0.5);}});
  tourMini(g,t);
  g.fillStyle='#ff8a1f';g.beginPath();g.arc(mx(0),mz(0),6,0,6.3);g.fill();g.fillStyle='#fff';g.fillText('H',mx(0),mz(0)+0.5);
  g.save();g.translate(mx(d.x),mz(d.z));g.rotate(-d.psi);g.fillStyle='#fff';g.strokeStyle='#102030';g.lineWidth=2;g.beginPath();g.moveTo(11,0);g.lineTo(-7,-7);g.lineTo(-3,0);g.lineTo(-7,7);g.closePath();g.stroke();g.fill();g.restore();}
// ---- 畫面上指向下一個目標的標記 ----
const _pv=new V3();
function updatePointer(S,show){
  const el=$('ptr');if(!show||S.R.done){el.style.display='none';return;}
  const R=S.R,all=R.i>=GATES.length,g=all?null:GATES[R.i],tx=all?0:g.x,ty=all?HOME_Y+0.3:g.y,tz=all?0:g.z,d=S.d;
  _pv.set(tx,ty,tz).applyMatrix4(cam.matrixWorldInverse);const behind=_pv.z>0;_pv.applyMatrix4(cam.projectionMatrix);
  let sx=_pv.x,sy=_pv.y;if(behind){sx=-sx;sy=-sy;}
  const dist=Math.hypot(tx-d.x,ty-d.y,tz-d.z),on=!behind&&Math.abs(sx)<0.9&&Math.abs(sy)<0.86;
  el.style.display='block';el.classList.toggle('off',!on);
  if(on){el.style.left=(sx*0.5+0.5)*VW+'px';el.style.top=(-sy*0.5+0.5)*VH-(all?26:34)+'px';el.firstElementChild.style.transform='';}
  else{const a=Math.atan2(sy,sx*VW/VH),m=behind?9:Math.max(Math.abs(sx)/0.86,Math.abs(sy)/0.8,1e-3);let ex=clamp(sx/m,-0.86,0.86),ey=clamp(sy/m,-0.8,0.8);
    if(behind){const k=1/Math.max(Math.abs(Math.cos(a))/0.86,Math.abs(Math.sin(a))/0.8);ex=Math.cos(a)*k;ey=Math.sin(a)*k;}
    el.style.left=(ex*0.5+0.5)*VW+'px';el.style.top=(-ey*0.5+0.5)*VH+'px';el.firstElementChild.style.transform=`rotate(${-a}rad)`;}
  el.lastElementChild.textContent=(all?'停機坪 ':'')+(dist<10?dist.toFixed(1):dist.toFixed(0))+' m';}
// ---- 儀表 ----
const ST_NAME={idle:'待命',spool:'馬達啟動',takeoff:'起飛中',fly:'飛行中',land:'降落中',crash:'失控',down:'摔機'};
const CAM_NAME=['追尾','第一人稱','飛手視角'];
let hudT=0;
function updateHUD(S,gim,camMode,dt,t){
  const d=S.d,R=S.R;
  // 兩個搖桿的小圓點每一格都更新
  $('kl').style.transform=`translate(${SH.lx*30}px,${-SH.ly*30}px)`;$('kr').style.transform=`translate(${SH.rx*30}px,${-SH.ry*30}px)`;
  if(toastT>0){toastT-=dt;if(toastT<=0)$('toast').style.opacity=0;}
  hudT-=dt;if(hudT>0)return;hudT=0.08;
  const alt=d.y-HOME_Y,dist=Math.hypot(d.x,d.z),hs=Math.hypot(d.vx,d.vz);
  $('alt').textContent=(Math.abs(alt)<0.05?0:alt).toFixed(1);$('dist').textContent=dist<100?dist.toFixed(1):dist.toFixed(0);$('hs').textContent=hs.toFixed(1);$('vs').textContent=(Math.abs(d.vy)<0.05?0:d.vy).toFixed(1);
  const mEl=$('mode');mEl.textContent=MODES[d.mode].name;mEl.className='badge '+d.mode;
  $('st').textContent=S.auto==='demo'?'自動示範':S.auto==='rth'?'返航中':S.auto==='goto'?'自動飛行':ST_NAME[d.st];
  $('clock').textContent=fmtT(d.flightT).slice(0,5);
  const b=Math.round(d.batt*100);$('batt').textContent=b+'%';const bi=$('battbar').firstElementChild;bi.style.width=b+'%';bi.style.background=b<=15?'#ff4b3a':b<=30?'#ffb020':'#56e080';
  $('remain').textContent='約 '+Math.max(0,d.batt*SPEC.hoverMin).toFixed(0)+' 分';
  $('gim').textContent=(gim>0?'+':'')+gim.toFixed(0)+'°';$('camn').textContent=CAM_NAME[camMode];
  $('gi').textContent=Math.min(R.i,GATES.length);$('rt').textContent=fmtT(R.t);
  const bt=BEST[d.mode];$('best').textContent=bt?'最佳 '+fmtT(bt):'';
  const tl=$('btnTL');tl.firstChild.textContent=d.st==='idle'?'起飛':(d.st==='land'||d.st==='takeoff'||d.st==='spool')?'取消':(d.st==='crash'||d.st==='down')?'摔機':'降落';tl.classList.toggle('go',d.st==='idle');
  $('bRth').classList.toggle('on',S.auto==='rth');$('bDemo').classList.toggle('on',S.auto==='demo');
  drawMini(S,t);}
