// ================= 67 體感：電腦上方的鏡頭看身體動作 → 搖桿（判讀規則在 66_體感判讀.js） =================
// 影像只在這個瀏覽器裡算，不上傳、不存檔。追蹤用的函式庫和模型第一次開體感時才從網路抓（約 15 MB）：
//   函式庫 MediaPipe Tasks Vision 來自 jsDelivr，人體模型 Pose Landmarker (lite) 來自 Google 的模型庫。
// 固定用 0.10.21：這一版不會回傳使用統計（1.x 會送到 Google，所以不用）。
const MPV='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21',MPM='https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const BD={on:false,busy:false,fake:false,gen:0,pose:null,vid:null,stream:null,lastV:-1,lastD:0,msg:null,act:null,big:null,lm:null,asp:16/9,n:0,g:null,posT:0,pe:1,test:null,B:makeBody()};
let bodyLib=null;
function bodyCan(){try{const md=navigator.mediaDevices;if(!md||!md.getUserMedia)return false;const fp=document.featurePolicy||document.permissionsPolicy;if(fp&&fp.allowsFeature&&!fp.allowsFeature('camera'))return false;return true;}catch(e){return false;}}
function bodyMsg(s){if(BD.msg!==s){BD.msg=s;$('bodyt').textContent=s;}}
function bodyUi(on){$('body').hidden=!on;$('bBody').classList.toggle('on',on);$('bodyFin').style.display=on?'block':'none';if(!on){BD.msg=BD.act=BD.big=null;}}
function bodyStop(){BD.on=false;BD.fake=false;BD.lm=null;BD.B=makeBody();
  if(BD.stream){BD.stream.getTracks().forEach(t=>t.stop());BD.stream=null;}if(BD.vid){BD.vid.srcObject=null;BD.vid=null;}bodyUi(false);}
async function bodyStart(){
  if(BD.busy||BD.on)return;
  if(!BD.test&&!bodyCan()){toast('這個視窗開不了鏡頭：請用瀏覽器直接開這一頁','warn',3.6);return;}
  const gen=++BD.gen,dead=()=>gen!==BD.gen;BD.busy=true;bodyUi(true);bodyMsg('開鏡頭中…（瀏覽器問要不要用相機時按允許）');bodyDraw();
  let stream=null,step='cam',lib=null;
  try{
    stream=BD.test?BD.test():await navigator.mediaDevices.getUserMedia({video:{width:{ideal:960},height:{ideal:540},facingMode:'user'},audio:false});   // 16:9：雙手打平才放得進畫面
    if(dead())throw 0;
    const v=document.createElement('video');v.muted=true;v.playsInline=true;v.srcObject=stream;await v.play();
    if(dead())throw 0;step='lib';bodyMsg('載入追蹤模型…（第一次約 15 MB）');
    if(!bodyLib)bodyLib=(async()=>{const m=await import(MPV+'/vision_bundle.mjs'),fs=await m.FilesetResolver.forVisionTasks(MPV+'/wasm');
      const mk=d=>m.PoseLandmarker.createFromOptions(fs,{baseOptions:{modelAssetPath:MPM,delegate:d},runningMode:'VIDEO',numPoses:1});
      try{return await mk('GPU');}catch(e){return await mk('CPU');}})();
    lib=bodyLib;const pose=await lib;
    if(dead())throw 0;
    BD.stream=stream;stream=null;BD.vid=v;BD.pose=pose;BD.B=makeBody();BD.lastD=0;BD.lastV=-1;BD.pe=1;BD.fake=false;BD.on=true;
    toast('體感開了：面對鏡頭，雙手往兩邊打平站好','ok',3);
  }catch(e){
    if(stream)stream.getTracks().forEach(t=>t.stop());if(e!==0&&lib&&bodyLib===lib)bodyLib=null;
    if(gen===BD.gen){bodyStop();if(e!==0){const n=e&&e.name;console.warn('體感',e);
      toast(step==='lib'?'體感開不起來：追蹤模型載入失敗（要連網路）':n==='NotFoundError'||n==='OverconstrainedError'?'找不到鏡頭':n==='NotReadableError'?'鏡頭被別的程式佔用':'開不了鏡頭：沒有允許使用相機','warn',3.6);}}
  }finally{if(gen===BD.gen)BD.busy=false;}
}
function toggleBody(){if(BD.busy){BD.gen++;BD.busy=false;bodyStop();toast('體感：關','',1.2);}else if(BD.on){bodyStop();toast('體感：關','',1.2);}else bodyStart();}
// 一格關鍵點進來：判讀 → 起飛、接手 → 更新小畫面
function bodyFeed(lm,asp,dt){
  const B=BD.B,d=S.d,had=!!B.cal;
  const ctx={ground:!helpOn&&(finOn||(d.st==='idle'&&!S.auto)),air:d.st==='fly'||d.st==='takeoff'||d.st==='land'||d.st==='spool',auto:!!S.auto};
  bodyStep(B,lm,asp,dt,ctx);BD.lm=lm;BD.asp=asp;BD.n++;
  if(!had&&B.cal){toast(ctx.ground?'校正好了：雙手舉高＝起飛':ctx.auto?'校正好了：自動飛行中，先放下再打平雙手＝換你飛':'校正好了：換你用身體飛','ok',2.6);beep(880,.08);}
  if(B.fire){if(finOn){command(S,'reset');handleEvents();}else onKey('KeyT');}
  if(B.grab&&S.auto){command(S,S.auto);handleEvents();}             // 'demo'、'rth'、'goto' 都是「再下一次＝取消」
  if(B.cal&&ctx.air&&!ctx.auto&&B.eng!==BD.pe){if(B.eng===2&&!B.fire&&!B.grab&&had)toast('體感接手','ok',1.1);else if(B.eng===1&&BD.pe===2)toast(B.lostT>0?'看不到你：先懸停':'先懸停：雙手打平＝接手','warn',2);}
  BD.pe=B.eng;bodyDraw();}
function bodyTick(dt){
  if(BD.busy&&!BD.on){bodyPlace();return;}
  if(!BD.on||BD.fake)return;const v=BD.vid,now=performance.now();
  if(v&&v.readyState>=2&&now-BD.lastD>=40&&v.currentTime!==BD.lastV){
    const fdt=BD.lastD?Math.min(0.25,(now-BD.lastD)/1000):0.04;BD.lastD=now;BD.lastV=v.currentTime;let lm=null;
    try{const r=BD.pose.detectForVideo(v,now);lm=r&&r.landmarks&&r.landmarks[0]||null;}catch(e){console.warn('體感',e);}
    bodyFeed(lm,(v.videoWidth||16)/(v.videoHeight||9),fdt);}
  else if(BD.lastD&&now-BD.lastD>700){BD.lastD=now-600;bodyFeed(null,BD.asp,0.1);}}     // 鏡頭沒有新畫面：當成看不到人
// ---- 小畫面：鏡射（像照鏡子）、骨架、校正時的肩膀高度、現在判成哪個動作 ----
const BODY_LINES=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24]];
function bodyPlace(){const now=performance.now();if(now-BD.posT<400)return;BD.posT=now;const el=$('body'),t=$('tele').getBoundingClientRect();el.style.top=Math.round(t.bottom+8)+'px';el.style.left=Math.round(t.left)+'px';}
function bodyDraw(){
  const cv=$('bodyc'),B=BD.B,v=BD.vid,lm=BD.lm,W=cv.width,H=Math.round(W/BD.asp);if(cv.height!==H)cv.height=H;
  const g=BD.g||(BD.g=cv.getContext('2d'));bodyPlace();
  g.save();g.translate(W,0);g.scale(-1,1);
  if(v&&v.readyState>=2){try{g.drawImage(v,0,0,W,H);}catch(e){}g.fillStyle='rgba(8,20,40,.28)';g.fillRect(0,0,W,H);}else{g.fillStyle='#16263c';g.fillRect(0,0,W,H);}
  if(B.cal){g.strokeStyle='rgba(120,230,255,.85)';g.lineWidth=2;g.setLineDash([8,7]);g.beginPath();g.moveTo(0,B.cal.sy*H);g.lineTo(W,B.cal.sy*H);g.stroke();g.setLineDash([]);}
  if(lm&&B.m){const on=B.cal&&B.eng===2;g.lineCap='round';g.lineWidth=5;g.strokeStyle=on?'#ffa41c':'#fff';
    for(const[a,b]of BODY_LINES){const p=lm[a],q=lm[b];if(!p||!q)continue;g.beginPath();g.moveTo(p.x*W,p.y*H);g.lineTo(q.x*W,q.y*H);g.stroke();}
    g.fillStyle='#fff';for(const i of[11,12,13,14,15,16,23,24]){const p=lm[i];if(!p)continue;g.beginPath();g.arc(p.x*W,p.y*H,5,0,6.3);g.fill();}}
  g.restore();
  const big=!B.cal;if(big!==BD.big){BD.big=big;$('body').classList.toggle('big',big);}
  const act=BD.busy?'':B.cal?(B.act||(B.m?'':'？')):'校正';if(act!==BD.act){BD.act=act;$('bodya').textContent=act;}
  if(!BD.busy)bodyMsg(B.msg);
  $('bodyp').firstElementChild.style.width=Math.round(B.prog*100)+'%';$('bodyp').style.opacity=B.prog>0&&B.prog<1?1:0;}
// 畫面下方那一行提示：體感開著時換成體感的說法；回 null＝照原本的
function bodyHint(d,R){
  if(BD.busy&&!BD.on)return ['體感：開鏡頭、載入追蹤模型中…',''];
  if(!BD.on)return null;const B=BD.B;
  if(!B.cal)return ['體感：面對鏡頭，<b>雙手往兩邊打平</b>站好別動（看左邊的小畫面）',''];
  if(d.st==='crash'||d.st==='down')return null;
  if(S.auto)return [(S.auto==='demo'?'自動示範中':S.auto==='goto'?'自動飛行中':'自動返航中')+'：手可以放下休息；<b>先放下、再打平雙手</b>＝換你飛',''];
  if(d.st==='idle')return [(R.done?'自由飛行：':'')+'<b>雙手舉高</b>＝起飛'+(R.i===0&&!R.done?'，然後飛向橘色的 1 號光圈':''),''];
  if(d.st==='land')return B.eng===2?null:['自動降落中：手可以放著（<b>雙手打平</b>半秒＝接手）',''];
  if(B.eng!==2)return ['懸停中：<b>雙手打平</b>半秒＝接手操控','warn'];
  if(R.i>=GATES.length&&!R.done)return ['回停機坪降落：飛到上方後雙手放下，落地會自己停槳（'+Math.hypot(d.x,d.z).toFixed(0)+' m）','ok'];
  return null;}
if(!bodyCan()){$('btnBody').style.display='none';$('bodyNo').style.display='block';}
$('btnBody').addEventListener('click',e=>{e.preventDefault();onKey('KeyV');e.currentTarget.blur();});
window.addEventListener('pagehide',()=>{if(BD.stream)BD.stream.getTracks().forEach(t=>t.stop());});
