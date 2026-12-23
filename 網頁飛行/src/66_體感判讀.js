// ================= 66 體感判讀：鏡頭看到的人體關鍵點 → 四支搖桿的值（和畫面無關，node 也能跑：測試_體感.mjs） =================
// 關鍵點是 MediaPipe Pose 的 33 點：x、y 是畫面比例（0–1，y 往下）。影像沒有左右鏡射，所以「使用者的左邊」在畫面右邊（x 比較大）。
// 動作和方向是照使用者說的：雙手舉高＝上升、雙手放下＝下降、打平＝維持高度、身體左右倒＝往左右飛、蹲下＝前進、雙手往前伸＝後退。
// 一手高一手低（像飛機壓翼）＝轉向，是另外補的。下面所有門檻數字都是估的，沒有真人量過。
const BK={
  calSec:1.0,                 // 雙手打平站好要撐幾秒才算校正完成
  flatDeg:18,fullDeg:55,      // 手臂離水平 18° 內算「打平」（不升不降）；舉到／放到 55° 就是全速
  bankDz:12,bankFull:38,      // 壓翼轉向：兩手仰角差的一半，12° 內不轉，38° 轉到底
  leanDz:4,leanFull:15,       // 身體往旁邊倒：4° 內不動，15° 到底
  sqDz:0.18,sqFull:0.5,       // 蹲：肩膀比校正時低多少（以肩寬為單位）
  fwd0:0.68,fwd1:0.42,        // 手往前伸：手臂在畫面上看起來剩幾成長（0.68 開始算，0.42 算全伸）
  elb0:0.44,elb1:0.32,        //   同時上臂也要變短（手抱胸、手插腰時上臂是垂著的，不算往前伸）
  fwdHold:0.25,               // 往前伸要撐幾秒才算（手從前面舉起來會短暫經過）
  upDeg:45,upSec:0.45,        // 在地面：雙手舉過 45° 撐 0.45 秒＝起飛
  engSec:0.5,offSec:0.3,      // 打平半秒＝接手；要先離開打平 0.3 秒才算「重新」打平
  autoGuard:1.5,              // 自動飛行剛開始的 1.5 秒不算（電量不足自己返航時，人還在做上一個動作）
  lostHold:0.5,lostDrop:1.0,  // 看不到人 0.5 秒＝放開搖桿（懸停）；超過 1 秒要重新打平才接手
  kMin:0.75,kMax:1.33,kSec:0.8,   // 走近走遠到身體大小差這麼多，持續 0.8 秒＝重新校正
  tau:0.13,                   // 輸出的平滑時間
  yawK:0.7,                   // 轉向最多只用到七成（普通檔約每秒 77°）：身體的動作比搖桿粗，轉太快會暈
};
const bdC=(v,a,b)=>v<a?a:v>b?b:v,bdDeg=180/Math.PI;
const bdUp=(v,a,b)=>bdC((v-a)/(b-a),0,1);                 // a 以下＝0，b 以上＝1
const bdSym=(v,a,b)=>v>=0?bdUp(v,a,b):-bdUp(-v,a,b);      // 正負對稱，中間 ±a 是死區
function makeBody(){return {cal:null,acc:null,calT:0,eng:1,engT:0,offT:0,autoT:9,reT:0,lostT:0,fwdT:0,upT:0,armed:true,sinceFire:9,kT:0,wasAir:false,wasAuto:false,
  out:{lx:0,ly:0,rx:0,ry:0},raw:{lx:0,ly:0,rx:0,ry:0},fire:false,grab:false,flat:false,act:'',msg:'',prog:0,m:null,hold:{L:null,R:null,tL:9,tR:9}};}
// 一格關鍵點量成幾個數（單位：畫面高度）。看不到兩邊肩膀回 null。
function bodyRead(lm,asp){
  if(!lm||lm.length<25)return null;
  const vis=(p,t)=>!!p&&(p.visibility==null||p.visibility>t),inn=(p,m)=>!!p&&p.x>-m&&p.x<1+m&&p.y>-m&&p.y<1+m;
  const ls=lm[11],rs=lm[12],lh=lm[23],rh=lm[24];
  if(!(vis(ls,0.5)&&vis(rs,0.5)&&inn(ls,0.02)&&inn(rs,0.02)))return null;
  const sx=(ls.x+rs.x)/2,sy=(ls.y+rs.y)/2,sw=Math.hypot((ls.x-rs.x)*asp,ls.y-rs.y);if(sw<0.03)return null;
  let hipOk=vis(lh,0.3)&&vis(rh,0.3)&&inn(lh,0.3)&&inn(rh,0.3),torso=0,spine=0;
  if(hipOk){const dx=(sx-(lh.x+rh.x)/2)*asp,dy=(lh.y+rh.y)/2-sy;torso=Math.hypot(dx,dy);if(dy>sw*0.4)spine=Math.atan2(dx,dy)*bdDeg;else hipOk=false;}   // 脊椎：正＝往使用者的左邊倒
  const tilt=Math.atan2(rs.y-ls.y,(ls.x-rs.x)*asp)*bdDeg;                                              // 肩線：正＝左肩比較高（＝往右倒）
  const arm=(s,e,w)=>{const wOk=vis(w,0.3)&&inn(w,0.35),eOk=vis(e,0.3)&&inn(e,0.35);if(!wOk&&!eOk)return null;
    const ex=eOk?(e.x-s.x)*asp:0,ey=eOk?s.y-e.y:0,le=eOk?Math.hypot(ex,ey):-1;let dx,dy,len;
    if(wOk){dx=(w.x-s.x)*asp;dy=s.y-w.y;len=Math.hypot(dx,dy);}else{dx=ex;dy=ey;len=le*1.9;}           // 手腕看不清楚：改用上臂的方向
    return {elev:Math.atan2(dy,Math.abs(dx))*bdDeg,len,le,wOk,wIn:wOk&&inn(w,0.01)};};
  return {sx,sy,sw,torso,hipOk,hipIn:hipOk&&inn(lh,0.02)&&inn(rh,0.02),spine,tilt,L:arm(ls,lm[13],lm[15]),R:arm(rs,lm[14],lm[16])};}
// 走一格。ctx：ground＝現在舉手會起飛（在地面待命或完成畫面）、air＝飛機在飛（含起飛、降落中）、auto＝自動示範或自動返航中
// 回傳後看 B.out（四軸 −1～1）、B.fire（這一格觸發起飛）、B.grab（這一格從自動飛行手上接手）、B.act（動作名稱）、B.msg（給人看的狀態）、B.prog（進度 0–1）
// B.eng：0＝自動飛行中，要先離開打平；1＝等打平（輸出 0＝懸停）；2＝操控中
function bodyStep(B,lm,asp,dt,ctx){
  B.fire=false;B.grab=false;B.prog=0;B.sinceFire+=dt;B.autoT+=dt;B.reT-=dt;
  if(ctx.auto&&!B.wasAuto){B.eng=0;B.engT=B.offT=B.autoT=0;}                                  // 自動飛行開始：手可以放下，不會被當成「下降」
  if(ctx.air&&!B.wasAir&&!ctx.auto&&B.sinceFire>3&&B.eng===2){B.eng=1;B.engT=0;}      // 不是用舉手起飛的（鍵盤、遙控器、摔機後重來）：先懸停，打平才接手
  B.wasAuto=!!ctx.auto;B.wasAir=!!ctx.air;
  const m=bodyRead(lm,asp),o=B.out,r=B.raw;B.m=m;
  const ease=(tx,ty,ux,uy)=>{const a=1-Math.exp(-dt/BK.tau),f=(v,t)=>{v+=(t-v)*a;return Math.abs(v)<0.02&&t===0?0:v;};o.lx=f(o.lx,tx);o.ly=f(o.ly,ty);o.rx=f(o.rx,ux);o.ry=f(o.ry,uy);};
  if(!m){B.lostT+=dt;B.acc=null;B.calT=0;B.upT=0;B.engT=0;B.fwdT=0;B.flat=false;B.act='';
    if(B.lostT>BK.lostHold){r.lx=r.ly=r.rx=r.ry=0;ease(0,0,0,0);}
    if(B.lostT>BK.lostDrop&&B.eng===2)B.eng=1;
    B.msg=B.cal?'看不到你':'看不到你：退後到頭到屁股都在畫面裡';return B;}
  B.lostT=0;const L=m.L,R=m.R;
  // ---- 還沒校正：雙手打平站好別動 ----
  if(!B.cal){r.lx=r.ly=r.rx=r.ry=0;ease(0,0,0,0);B.act='';B.flat=false;
    const inView=m.hipIn&&L&&R&&L.wIn&&R.wIn;
    const T=inView&&Math.abs(L.elev)<15&&Math.abs(R.elev)<15&&L.len>m.sw*1.05&&R.len>m.sw*1.05&&Math.abs(m.tilt)<9&&Math.abs(m.spine)<9;
    if(!T){B.acc=null;B.calT=0;B.msg=inView?(B.reT>0?'你換位置了：重新':'')+'雙手往兩邊打平，站好別動':'再退後一點：頭到屁股、打平的雙手都要在畫面裡';return B;}
    let a=B.acc;if(a&&Math.hypot((m.sx-a.x0)*asp,m.sy-a.y0)>m.sw*0.18){a=null;B.calT=0;}                // 人在動：重新數
    if(!a)a=B.acc={n:0,sy:0,sw:0,torso:0,aL:0,aR:0,spine:0,tilt:0,x0:m.sx,y0:m.sy};
    a.n++;a.sy+=m.sy;a.sw+=m.sw;a.torso+=m.torso;a.aL+=L.len;a.aR+=R.len;a.spine+=m.spine;a.tilt+=m.tilt;B.calT+=dt;B.prog=bdC(B.calT/BK.calSec,0,1);B.msg='很好，別動…';
    if(B.calT>=BK.calSec){const n=a.n;B.cal={sy:a.sy/n,sw:a.sw/n,K:a.sw/a.torso,aL:a.aL/n,aR:a.aR/n,spine:a.spine/n,tilt:a.tilt/n};
      B.acc=null;B.calT=0;B.kT=0;B.fwdT=0;B.upT=0;B.armed=true;B.eng=ctx.auto?0:2;B.engT=B.offT=0;B.hold={L:null,R:null,tL:9,tR:9};B.msg='校正好了';B.prog=1;}
    return B;}
  // ---- 已校正 ----
  const c=B.cal,k=Math.max(m.sw,m.hipOk?m.torso*c.K:0)/c.sw;        // 現在的身體大小是校正時的幾倍（肩寬和上半身長取大的：側身或彎腰都不會誤判）
  if(k<BK.kMin||k>BK.kMax){B.kT+=dt;if(B.kT>BK.kSec){B.cal=null;B.acc=null;B.calT=0;B.kT=0;B.reT=4;if(B.eng===2)B.eng=1;r.lx=r.ly=r.rx=r.ry=0;ease(0,0,0,0);B.act='';B.msg='你換位置了：重新雙手打平站好';return B;}}
  else B.kT=0;
  const H=B.hold,A=(a,cl,s)=>{                                       // 每隻手：仰角、看起來多長、往前伸的程度（0–1）
    if(!a){H['t'+s]+=dt;return H['t'+s]<0.6?H[s]:null;}
    const len=a.len/(cl*k);let f=bdUp(BK.fwd0-len,0,BK.fwd0-BK.fwd1);if(a.le>=0)f=Math.min(f,bdUp(BK.elb0-a.le/(cl*k),0,BK.elb0-BK.elb1));
    H['t'+s]=0;return H[s]={elev:a.elev,len,fwd:f};};
  const aL=A(L,c.aL,'L'),aR=A(R,c.aR,'R'),both=!!(aL&&aR);
  const lean=m.hipOk?0.7*(m.spine-c.spine)-0.3*(m.tilt-c.tilt):-(m.tilt-c.tilt);      // 正＝往使用者的左邊倒
  const sq=(m.sy-c.sy)/c.sw,fw=bdUp(sq,BK.sqDz,BK.sqFull);                            // 蹲
  const upDn=a=>a?bdSym(a.elev,BK.flatDeg,BK.fullDeg)*(1-a.fwd):0;
  const bk=both?Math.min(aL.fwd,aR.fwd):0;if(bk>0.35)B.fwdT+=dt;else B.fwdT=0;
  r.ly=(upDn(aL)+upDn(aR))/2;
  r.lx=both?bdSym((aL.elev-aR.elev)/2+0.5*lean,BK.bankDz,BK.bankFull)*(1-aL.fwd)*(1-aR.fwd):0;   // 左手高右手低＝機頭右轉
  r.rx=-bdSym(lean,BK.leanDz,BK.leanFull);                                             // 往哪邊倒就往哪邊飛
  r.ry=fw>0?fw:(B.fwdT>=BK.fwdHold?-bk:0);                                             // 蹲著時手往前伸是為了平衡，不算後退
  const flat=both&&Math.abs(aL.elev)<BK.flatDeg&&Math.abs(aR.elev)<BK.flatDeg&&aL.len>0.72&&aR.len>0.72,neutral=flat&&!r.lx&&!r.rx&&!r.ry;B.flat=flat;
  if(neutral)c.sy+=(m.sy-c.sy)*Math.min(1,dt/4);                                       // 站姿慢慢變了：基準跟著修
  // ---- 在地面：雙手舉高＝起飛（或完成畫面的「再飛一次」） ----
  const up=both&&aL.elev>BK.upDeg&&aR.elev>BK.upDeg&&aL.fwd<0.5&&aR.fwd<0.5;
  if(ctx.ground&&up&&B.armed){B.upT+=dt;B.prog=bdC(B.upT/BK.upSec,0,1);if(B.upT>=BK.upSec){B.upT=0;B.armed=false;B.fire=true;B.sinceFire=0;B.eng=2;}}
  else{B.upT=0;if(!up&&r.ly<0.2)B.armed=true;}
  // ---- 接手 ----
  if(B.eng===0){if(!flat&&B.autoT>BK.autoGuard){B.offT+=dt;if(B.offT>BK.offSec){B.eng=1;B.engT=0;}}else B.offT=0;}
  else if(B.eng===1&&(ctx.air||ctx.auto)){if(neutral){B.engT+=dt;B.prog=bdC(B.engT/BK.engSec,0,1);if(B.engT>=BK.engSec){B.eng=2;B.engT=0;if(ctx.auto)B.grab=true;}}else B.engT=0;}
  if(B.eng===2)ease(r.lx,r.ly,r.rx,r.ry);else ease(0,0,0,0);
  // ---- 給人看的字 ----
  const n=[];if(r.ly>0.15)n.push('上升');else if(r.ly<-0.15)n.push('下降');if(r.ry>0.15)n.push('前進');else if(r.ry<-0.15)n.push('後退');
  if(r.rx>0.15)n.push('右移');else if(r.rx<-0.15)n.push('左移');if(r.lx>0.15)n.push('右轉');else if(r.lx<-0.15)n.push('左轉');
  B.act=n.length?n.slice(0,2).join('＋'):flat?'打平':'';
  B.msg=ctx.ground?(B.upT>0?'起飛…':'雙手舉高＝起飛'):ctx.auto?(B.eng===0?'自動飛行中，手可以放下':'打平雙手＝換你飛'):ctx.air?(B.eng===2?'操控中':'雙手打平＝接手'):'';
  return B;}
