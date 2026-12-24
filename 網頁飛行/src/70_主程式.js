// ================= 70 主程式：一局遊戲、按鍵、鏡頭、提示、主迴圈 =================
const S=makeGame();
let started=false,helpOn=false,finOn=false,camMode=0,gim=0,assist=false,tNow=0,hitN=0,fenceT=-9,ceilT=-9;
const show=(id,on)=>{$(id).style.display=on?'flex':'none';};
function begin(demo){if(started)return;started=true;show('start',false);document.body.classList.add('play');cam.clearViewOffset();if(demo)command(S,'demo');try{canvas.focus();}catch(_){}}
function showHelp(on){helpOn=on;show('help',on);}
function hideFin(){finOn=false;show('fin',false);}
function showFin(){
  const d=S.d,R=S.R,m=d.mode,t=R.t;finOn=true;
  $('finH').textContent=assist?'示範完成':'完成！';$('finT').textContent=fmtT(t);
  $('finM').textContent=MODES[m].name+'檔・擦撞 '+hitN+' 次・摔機 '+S.crashes+' 次';
  let msg;
  if(assist)msg='用了自動示範，這次不列入紀錄。換你飛飛看。';
  else{const prev=BEST[m];if(!prev||t<prev){BEST[m]=Math.round(t*100)/100;store.set(BEST_SLOT,BEST);msg=prev?'新紀錄！比原本快 '+(prev-t).toFixed(1)+' 秒':'第一筆紀錄！';}
    else msg='最佳 '+fmtT(prev)+'（這次慢 '+(t-prev).toFixed(1)+' 秒）';}
  $('finB').textContent=msg;$('btnAgain').textContent=assist?'換我飛':'再飛一次';show('fin',true);
  beep(660,.12,.12,'sine',0);beep(880,.12,.12,'sine',.13);beep(1320,.25,.12,'sine',.26);}

// ---- 物理層丟出來的事件 → 畫面上的字和聲音 ----
function handleEvents(){
  const ev=S.events.splice(0);
  for(const e of ev){const d=S.d,R=S.R;
    switch(e){
      case 'takeoff':toast('起飛','ok',1.2);beep(520,.1);break;
      case 'landing':toast('自動降落中','',1.5);break;
      case 'land-off':toast('取消降落，繼續飛','',1.4);break;
      case 'landed':if(R.i<GATES.length||R.done)toast('已降落','ok',1.3);beep(440,.12);break;
      case 'hit':hitN++;toast('擦撞：'+d.why,'warn',1.2);thud();break;
      case 'crash':toast('摔機：'+d.why,'bad',2.4);thud();break;
      case 'water':toast('掉進池塘了','bad',2.4);thud();break;
      case 'respawn':toast(R.i>0&&!R.done?'從第 '+R.i+' 個光圈後面重新開始':'回到停機坪','',2);break;
      case 'gate':toast('光圈 '+R.i+'/'+GATES.length+'　'+fmtT(R.t),'ok',1.3);beep(880,.1);break;
      case 'gate-last':toast('全部通過！回停機坪降落','ok',3.2);beep(880,.1);beep(1175,.16,.12,'sine',.11);break;
      case 'wrongway':toast('方向反了：要從有箭頭的那一面穿過去','warn',2.4);beep(220,.2,.1,'square');break;
      case 'offpad':toast('要降落在停機坪上才算完成','warn',3);break;
      case 'finish':showFin();break;
      case 'lowbatt':toast('電量低於 15%，該回來了','warn',3);beep(330,.2,.12,'square');beep(330,.2,.12,'square',.3);break;
      case 'forceland':toast('電量 3%，強制降落','bad',3);break;
      case 'fence':if(tNow-fenceT>2.5){fenceT=tNow;toast('到飛行範圍的邊界了','warn',1.4);}break;
      case 'ceiling':if(tNow-ceilT>2.5){ceilT=tNow;toast('已到限高 '+CEIL+' m','warn',1.4);}break;
      case 'rth-on':toast('自動返航：先升到 '+RTH_ALT+' m 再飛回來','',2.8);beep(700,.1);break;
      case 'rth-off':toast('已取消返航','',1.4);break;
      case 'rth-low':toast('電量只夠飛回來了：自動返航（放開搖桿再動一下可以取消）','warn',4);beep(330,.2,.12,'square',.15);break;
      case 'rth-land':toast('到停機坪上方，開始降落','',2);break;
      case 'goto-on':toast('自動飛往：'+TOUR.stops[S.goto.i].name,'',2.4);beep(700,.1);break;
      case 'goto-done':toast('到了：'+TOUR.stops[S.goto.i].name,'ok',1.8);beep(880,.1);break;
      case 'goto-off':toast('已取消自動飛行，換你飛','',1.5);break;
      case 'goto-stuck':toast('被擋住了，已取消自動飛行','warn',2.6);beep(220,.2,.1,'square');break;
      case 'demo-on':assist=true;toast('自動示範：動一下搖桿就換你飛','',3);break;
      case 'demo-off':toast('換你飛','ok',1.6);break;
      case 'mode':toast(MODES[d.mode].name+'檔：最高 '+MODES[d.mode].vh+' m/s','',1.6);break;
      case 'reset':assist=false;hitN=0;hideFin();toast('回到停機坪，重新開始','',1.4);break;
    }}}

// ---- 按鍵（鍵盤、畫面按鈕、手把都走這裡） ----
function onKey(code){
  if(code==='KeyN'){setSound(!sndOn);if(started)toast(sndOn?'聲音：開':'聲音：關','',1);return;}
  if(code==='KeyU'){wsPick();return;}                       // 連接 DJI 遙控器（網頁直接讀；要由按鍵或按鈕觸發）
  if(code==='KeyV'){if(!started)begin(false);if(helpOn)showHelp(false);toggleBody();return;}   // 鏡頭體感開關（開始畫面按了就直接進遊戲，在停機坪上校正）
  if(!started){if(code==='Enter'||code==='Space'||code==='KeyT')begin(false);else if(code==='KeyP')begin(true);return;}
  if(helpOn){if(['KeyH','Escape','Enter','Space'].includes(code))showHelp(false);return;}
  if(finOn){if(code==='Enter'){command(S,'reset');return;}if(code==='Escape'){hideFin();return;}}
  switch(code){
    case 'KeyT':command(S,'tl');if(S.d.st==='spool'){toast('馬達啟動','',1);beep(392,.08);}break;
    case 'KeyG':if(S.d.st==='idle'||S.d.st==='spool')toast('起飛後才能返航','warn',1.4);command(S,'rth');break;
    case 'KeyB':if(RC.seen&&RC.via){rcForget();toast('重新認返航鍵：請按一下遙控器的返航鍵','',3.2);}break;
    case 'KeyP':command(S,'demo');break;
    case 'KeyR':command(S,'reset');break;
    case 'KeyM':command(S,'mode');break;
    case 'Digit1':case 'Numpad1':command(S,'mode:cine');break;
    case 'Digit2':case 'Numpad2':command(S,'mode:normal');break;
    case 'Digit3':case 'Numpad3':command(S,'mode:sport');break;
    case 'KeyC':camMode=(camMode+1)%3;CH.az=0;toast('視角：'+CAM_NAME[camMode],'',1.2);break;
    case 'KeyX':gim=0;break;
    case 'KeyH':showHelp(true);break;
    case 'KeyZ':tourToggle();break;                           // 校園導覽開關（只有校園地圖有）
  }
  if(S.events.length)handleEvents();}
// ---- 選地圖：換地圖＝重新載入這一頁（網址帶 ?map=school 就是校園） ----
{const u=k=>{const q=new URLSearchParams(location.search);if(k)q.set('map',k);else q.delete('map');const s=q.toString();return location.pathname+(s?'?'+s:'')+location.hash;};
 $('mapPark').href=u('');$('mapSchool').href=u('school');$(IS_SCHOOL?'mapSchool':'mapPark').classList.add('on');
 if(IS_SCHOOL){document.body.classList.add('school');document.title='Neo 2 校園試飛';$('ttl').textContent='Neo 2 校園試飛';
   $('intro').textContent='起飛後照順序穿過 10 個光圈，再回操場中央的停機坪降落，看花多少時間。也可以不管光圈，在校園上空自由飛：飛到哪一棟，左邊就會介紹那一棟（校園導覽，共 15 站）；點畫面上的站名或建築，飛機會自己飛過去。';}}
$('btnStart').addEventListener('click',()=>begin(false));
$('btnDemo').addEventListener('click',()=>begin(true));
$('btnAgain').addEventListener('click',()=>{command(S,'reset');handleEvents();});
$('btnFree').addEventListener('click',hideFin);
$('help').addEventListener('click',()=>showHelp(false));
$('btnRc').addEventListener('click',e=>{e.preventDefault();wsPick();e.currentTarget.blur();});

// ---- 鏡頭 ----
cam.rotation.order='YXZ';
const CH={yaw:0,az:0,el:0.24,dist:1.2,de:1.2,idle:9},_l=new V3();
const _cn={x:0,y:0,z:0};
function setLens(fov,near){if(Math.abs(cam.fov-fov)>0.01||Math.abs(cam.near-near)>1e-4){cam.fov=fov;cam.near=near;cam.updateProjectionMatrix();}}
// 追尾：跟在機尾後上方；拖曳可以繞著看，滾輪拉遠近；被東西擋住會自己拉近
function camChase(d,dt){
  if(drag.dx||drag.dy){CH.az-=drag.dx*0.006;CH.el=clamp(CH.el+drag.dy*0.005,-0.3,1.5);CH.idle=0;}
  if(drag.wheel)CH.dist=clamp(CH.dist*Math.exp(drag.wheel*0.0012),0.45,12);
  CH.idle+=dt;
  if(!drag.on&&CH.idle>1.5&&(Math.hypot(d.vx,d.vz)>0.8||Math.abs(d.r)>0.3))CH.az-=CH.az*Math.min(1,dt*2.5);
  CH.az=wrapPi(CH.az);CH.yaw=wrapPi(CH.yaw+wrapPi(d.psi-CH.yaw)*Math.min(1,dt*7));
  const a=CH.yaw+CH.az,ce=Math.cos(CH.el),se=Math.sin(CH.el),ux=-Math.cos(a)*ce,uy=se,uz=Math.sin(a)*ce,tx=d.x,ty=d.y+0.03,tz=d.z;
  let want=CH.dist;const N=MESH?Math.max(7,Math.ceil(CH.dist/0.4)):7;
  for(let i=1;i<=N;i++){const f=CH.dist*i/N;if(f<0.3)continue;const px=tx+ux*f,py=ty+uy*f,pz=tz+uz*f;let blocked;
    if(MESH)blocked=meshHit(px,py,pz,0.22,_cn)>0;else{const c=clearance(px,py,pz);blocked=c.d<0.05&&c.tag!=='光圈';}
    if(blocked){want=Math.max(0.3,CH.dist*(i-1)/N);break;}}
  CH.de+=(want-CH.de)*Math.min(1,dt*(want<CH.de?16:3));
  const cx=tx+ux*CH.de,cz=tz+uz*CH.de;let cy=ty+uy*CH.de,fl=terrain(cx,cz)+0.12;
  if(Math.hypot(cx-POND.x,cz-POND.z)<POND.R)fl=Math.max(fl,POND.water+0.12);if(cy<fl)cy=fl;
  cam.position.set(cx,cy,cz);_l.set(tx,ty+0.13*CH.de*ce,tz);cam.lookAt(_l);setLens(60,clamp(CH.de*0.1,0.04,0.4));}
// 第一人稱：從機上的鏡頭看出去。視野照官方的對角 119.8°，雲台增穩所以地平線不會歪
function camFPV(d){lensWorld(cam.position);cam.rotation.set(gim*DEG,d.psi-Math.PI/2,0);
  setLens(2*Math.atan(Math.tan(SPEC.fovDiag/2*DEG)*VH/Math.hypot(VW,VH))/DEG,0.06);}
// 飛手視角：站在停機坪旁邊的人看出去，飛遠了自動拉近
function camPilot(d){const dx=d.x-PILOT.x,dz=d.z-PILOT.z,h=Math.hypot(dx,dz)||1;
  cam.position.set(PILOT.x+dx/h*0.3,PILOT.y+1.62,PILOT.z+dz/h*0.3);_l.set(d.x,d.y+0.02,d.z);const dist=cam.position.distanceTo(_l);cam.lookAt(_l);
  setLens(clamp(2*Math.atan(0.9/dist)/DEG,4,55),0.25);}
// 開始畫面：繞著停機坪上的無人機慢慢轉
function camIntro(t){const a=t*0.22+0.7,r=0.6;cam.position.set(Math.cos(a)*r,HOME_Y+0.23,Math.sin(a)*r);_l.set(0,HOME_Y+0.035,0);cam.lookAt(_l);setLens(34,0.03);
  if(VW>=900)cam.setViewOffset(VW,VH,-VW*0.24,0,VW,VH);else cam.clearViewOffset();}

// ---- 畫面下方那一行提示 ----
function updateHint(d,R){
  if(!started){hint('','');return;}
  const K=k=>'<span class="k">'+k+'</span>',rc=rcLive(),TO=rc?'左桿往上推（或按 '+K('T')+'）起飛':'按 '+K('T')+' 起飛';
  const bh=bodyHint(d,R);
  if(d.st==='crash'||d.st==='down')hint('摔機了，馬上重來…','warn');
  else if(bh)hint(bh[0],bh[1]);
  else if(S.auto==='demo')hint('自動示範中：動一下搖桿，或按 '+K('P')+' 就換你飛','');
  else if(S.auto==='goto')hint('自動飛往 <b>'+TOUR.stops[S.goto.i].name+'</b>（'+Math.hypot(S.goto.x-d.x,S.goto.z-d.z).toFixed(0)+' m）'+(VW<560?'：動搖桿就取消':'：動一下搖桿就取消，也可以直接點別棟'),'');
  else if(S.auto==='rth')hint('自動返航中：'+(rc&&RC.kl>=0?'短按返航鍵、':'')+'動一下搖桿，或按 '+K('G')+' 取消','');
  else if(R.done)hint(d.st==='idle'?'自由飛行：'+TO+'，按 '+K('R')+' 重新計時':'自由飛行：按 '+K('R')+' 重新計時','');
  else if(d.st==='idle')hint(TO+(R.i===0?'，然後飛向橘色的 1 號光圈':''),'');
  else if(R.i<GATES.length){const g=GATES[R.i],q=Math.hypot(g.x-d.x,g.y-d.y,g.z-d.z);hint('下一個：'+g.n+' 號 '+GATE_NAME[R.i]+'（'+q.toFixed(0)+' m）','');}
  else hint('回停機坪降落'+(rc?'：降到地面後左桿往下拉住':'')+'（'+Math.hypot(d.x,d.z).toFixed(0)+' m）','ok');}

// ---- 遙控器的返航鍵和斷訊返航（行為照官方說明書：短按＝急停懸停；長按到嘀嘀聲＝智能返航；返航中短按＝結束返航；斷訊超過 6 秒＝失控返航） ----
const RTH_HOLD=1.0,LOST_SEC=6;                 // 長按幾秒官方沒寫，1 秒是估的；6 秒是官方數字
function rcKeys(dt,live){
  const play=started&&!helpOn&&!finOn,d=S.d,air=d.st==='fly'||d.st==='takeoff'||d.st==='land';
  if(RC.learned){RC.learned=false;RC.prev=false;                    // 橋接剛認到返航鍵：這一下就當成「要返航」
    if(play&&air&&S.auto!=='rth'){command(S,'rth');handleEvents();}
    toast('認得返航鍵了：之後按住 1 秒＝自動返航，短按＝急停','ok',3.6);beep(988,.09);beep(988,.09,.12,'sine',.16);}
  const dn=live&&RC.rth;
  if(dn&&!RC.prev){RC.hT=0;RC.fired=false;}
  if(dn){RC.hT+=dt;
    if(!RC.fired&&RC.hT>=RTH_HOLD){RC.fired=true;
      if(play&&S.auto!=='rth'){if(air){beep(988,.09);beep(988,.09,.12,'sine',.16);command(S,'rth');handleEvents();}else toast('起飛後才能返航','warn',1.4);}}}
  else if(RC.prev&&!RC.fired&&play){                                // 短按
    if(S.auto==='rth'){command(S,'rth');handleEvents();}
    else if(air){RC.brakeT=1.0;toast('急停懸停','',1.2);}}
  RC.prev=dn;
  // 失控返航：這趟飛行用過遙控器，之後訊號斷了超過 6 秒、這段時間也沒人用鍵盤接手
  if(live){RC.lostT=0;if(started&&d.st!=='idle')RC.used=true;else if(d.st==='idle')RC.used=false;}
  else if(RC.used&&play&&d.st==='fly'&&!S.auto){
    const act=Math.abs(U.lx)+Math.abs(U.ly)+Math.abs(U.rx)+Math.abs(U.ry)>0.05||U.brake;RC.lostT=act?0:RC.lostT+dt;
    if(act)RC.used=false;
    else if(RC.lostT>LOST_SEC){RC.lostT=0;RC.used=false;command(S,'rth');handleEvents();toast('遙控器斷訊超過 '+LOST_SEC+' 秒：失控返航','warn',4);}}
  else RC.lostT=0;}

// ---- 真的遙控器：連線提示；「左桿往上推住」當成開始／起飛／再飛一次，所以只拿遙控器也能玩 ----
function rcStep(dt){
  wsUi();if(!RC.seen)return;const live=rcLive();
  const sig=live+'|'+RC.kb+'|'+RC.kl+'|'+RC.via;
  if(sig!==RC.tip){RC.tip=sig;const tip=$('rcTip');tip.style.display=live||RC.via==='sse'?'block':'none';tip.className=live?'rc ok':'rc';   // 網頁直連沒連上時的說明在 #wsBox
    const rthTip=!RC.kb?'這支遙控器讀不到按鍵，返航請按鍵盤 G。':RC.kl<0?'返航鍵還沒認過：<b>先按一下遙控器的返航鍵</b>，讓遊戲記住是哪一顆（第一下別按別的鍵）。'
      :'返航鍵：按住 1 秒＝自動返航，短按＝急停，返航中短按＝取消。';
    tip.innerHTML=live?'<b>遙控器已連線。</b>左桿往上推就開始。左桿：升降、轉向；右桿：前後、左右；撥輪：鏡頭。<br>'+rthTip+'<br>推桿的訊號也會傳給真機：<b>玩之前先確認真的無人機是關機的。</b>'
      :'<b>沒找到遙控器。</b>確認 USB 線接好、遙控器有開機，接上後這裡會自己變。現在先用鍵盤也能飛。';}
  if(live!==RC.was){const first=RC.was===null;RC.was=live;$('rcb').style.display=live?'':'none';
    $('rcFin').style.display=live?'block':'none';
    if(started&&!(first&&!live))toast(live?'遙控器已連線':(S.d.st==='fly'&&!S.auto?'遙控器斷線：'+LOST_SEC+' 秒內沒人接手就自動返航（鍵盤可以飛）':'遙控器斷線，先用鍵盤'),live?'ok':'warn',live?1.6:3.2);}
  rcKeys(dt,live);
  if(!live||helpOn){RC.upT=0;return;}
  const can=!started||finOn||(S.d.st==='idle'&&!S.auto);
  if(can&&RC.armed&&RC.ly>0.6){RC.upT+=dt;
    if(RC.upT>0.3){RC.upT=0;RC.armed=false;if(!started)begin(false);else if(finOn){command(S,'reset');handleEvents();}else onKey('KeyT');}}
  else{RC.upT=0;if(RC.ly<0.2)RC.armed=true;}}

// ---- 主迴圈：物理固定每秒 120 步，畫面照螢幕的更新率 ----
let last=performance.now(),acc=0,frames=0;
function tick(dt){
  tNow+=dt;bodyTick(dt);readInput(dt);rcStep(dt);
  if(started&&!helpOn){acc+=dt;let n=0;
    while(acc>=H_FIX&&n<24){stepGame(S,U,H_FIX);acc-=H_FIX;n++;if(S.events.length)handleEvents();}
    if(acc>H_FIX)acc=0;
    gim=clamp(gim+U.gim*60*dt,SPEC.gimMin,SPEC.gimMax);}
  tourTick(S.d,dt,!helpOn);
  const d=S.d,R=S.R,si=S.auto&&S.inp?S.inp:U;SH.lx=si.lx;SH.ly=si.ly;SH.rx=si.rx;SH.ry=si.ry;
  drone.visible=!(started&&camMode===1);
  updateDrone(d,gim,dt);
  if(!started)camIntro(tNow);else if(camMode===0)camChase(d,dt);else if(camMode===1)camFPV(d);else camPilot(d);
  drag.dx=drag.dy=drag.wheel=0;
  $('fpv').style.display=started&&camMode===1?'block':'none';
  if(!IS_SCHOOL){sun.target.position.set(Math.round(d.x),d.y,Math.round(d.z));sun.position.copy(sun.target.position).addScaledVector(SUN_DIR,120);sun.target.updateMatrixWorld();}
  sky.position.copy(cam.position);skyMat.uniforms.uTime.value=tNow;
  const fa=clamp((Math.hypot(d.x,d.z)-(WORLD_R-26))/20,0,1);fence.visible=fa>0.01;fence.material.opacity=fa*0.45;
  updateGates(R,tNow);updateBlob(d);
  renderer.render(scene,cam);frames++;
  updateHint(d,R);updateHUD(S,gim,camMode,dt,tNow);updatePointer(S,started&&!finOn&&d.st!=='down'&&d.st!=='crash');tourLabels(started&&!finOn);
  if(drag.tap){const p=drag.tap;drag.tap=null;tourTap(p[0],p[1]);}                    // 畫面上點了一下：點到哪一站就自動飛過去（校園導覽）
  motorSound(d.rpm,cam.position.distanceTo(drone.position),d.thr);}
function frame(now){requestAnimationFrame(frame);const dt=clamp((now-last)/1000,0.001,0.1);last=now;tick(dt);}

// ---- 測試用的掛勾（玩的時候用不到） ----
window.__neo={MAP_ID,MESH,TOUR,TR,TL,tourAt,tourGo,tourTap,cam,S,U,RC,WS,wsPick,wsAuto,wsClose,command,onKey,tick,handleEvents,GATES,
  BD,BK,bodyStart,bodyStop,bodyFeed,bodyFake(){bodyStop();BD.B=makeBody();BD.fake=true;BD.on=true;BD.pe=1;bodyUi(true);},   // 體感測試：不開鏡頭，骨架由外面餵 bodyFeed(lm,asp,dt)
  get state(){const d=S.d,R=S.R;return {st:d.st,x:+d.x.toFixed(2),y:+d.y.toFixed(2),z:+d.z.toFixed(2),psi:+d.psi.toFixed(3),
    v:+Math.hypot(d.vx,d.vz).toFixed(2),vy:+d.vy.toFixed(2),mode:d.mode,batt:+d.batt.toFixed(3),gate:R.i,t:+R.t.toFixed(2),done:R.done,auto:S.auto,crashes:S.crashes,hits:hitN,
    cam:camMode,gim,started,frames,tour:TOUR?{on:tourOn,cur:TR.cur<0?null:TOUR.stops[TR.cur].id,seen:TR.nSeen}:null,body:BD.on?{cal:!!BD.B.cal,eng:BD.B.eng,act:BD.B.act,msg:BD.B.msg}:null,tris:renderer.info.render.triangles,calls:renderer.info.render.calls,droneTris};},
  setCam(i){camMode=i;},setGim(v){gim=v;},chase:CH,
  // 不等畫面，直接把物理往前推 sec 秒（示範跑完整圈用）
  run(sec,inp){const n=Math.round(sec/H_FIX);for(let i=0;i<n;i++){stepGame(S,inp||ZERO,H_FIX);if(S.events.length)handleEvents();}return this.state;}};

show('start',true);$('load').style.display='none';
requestAnimationFrame(frame);
