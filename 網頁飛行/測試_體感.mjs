// node 測試_體感.mjs ：不開鏡頭，用畫出來的假骨架驗證體感的判讀規則（src/66_體感判讀.js）
// 假骨架只有肩、肘、腕、髖八個點，量的是「規則有沒有照寫的做」，不是真人做動作準不準。
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
const src=fs.readFileSync(path.join(here,'src/66_體感判讀.js'),'utf8');
const {BK,makeBody,bodyRead,bodyStep}=new Function(src+'\nreturn {BK,makeBody,bodyRead,bodyStep};')();
let fail=0;const ok=(c,m)=>{console.log((c?'  ✓ ':'  ✗ ')+m);if(!c)fail++;};
const ASP=16/9,DT=0.04,D=Math.PI/180,f2=v=>(+v).toFixed(2);
// 畫一個假人。長度單位是畫面高度；eL、eR＝左右手仰角（度，0＝打平）；fL、fR＝手臂看起來剩幾成長（往前伸會變短）；
// lean＝身體往使用者左邊倒幾度；rigid＝手跟著身體一起歪；squat＝肩膀往下掉多少個肩寬；scale＝整個人放大幾倍
function skel(p={}){
  const {eL=0,eR=0,fL=1,fR=1,lean=0,rigid=false,squat=0,scale=1,cx=0.5,sy=0.36,chest=false,noWristL=false,hipsOut=false,noHips=false,dx=0}=p;
  const sw=0.14*scale,torso=0.2*scale,arm=0.235*scale,hy=sy+torso;
  const lm=Array.from({length:33},()=>({x:0.5,y:0.5,z:0,visibility:0}));
  const put=(i,x,y,v=0.99)=>{lm[i]={x:cx+dx+x/ASP,y,z:0,visibility:v};};
  const a=lean*D,mx=Math.sin(a)*torso,my=hy-Math.cos(a)*torso+squat*sw,hyy=hy+squat*sw*0.9;       // 肩膀中點（繞著髖轉）
  const ca=Math.cos(a),sa=Math.sin(a),sh=s=>[mx+s*ca*sw/2,my+s*sa*sw/2];                            // s＝+1 左肩（畫面右邊）、−1 右肩；往左倒時左肩比較低
  const [lx,ly]=sh(1),[rx,ry]=sh(-1);put(11,lx,ly);put(12,rx,ry);
  put(23,sw*0.3,hyy,noHips?0.05:0.99);put(24,-sw*0.3,hyy,noHips?0.05:0.99);if(hipsOut){lm[23].y=1.12;lm[24].y=1.12;}
  const armTo=(s,x0,y0,e,f,ie,iw,noW)=>{const ang=(e-(rigid?s*lean:0))*D,ux=s*Math.cos(ang),uy=-Math.sin(ang);
    if(chest){put(ie,x0+s*0.01,y0+arm*0.5);put(iw,x0-s*sw*0.3,y0+arm*0.12);return;}                 // 手抱胸：上臂垂著，手腕在胸前
    put(ie,x0+ux*arm*0.52*f,y0+uy*arm*0.52*f);put(iw,x0+ux*arm*f,y0+uy*arm*f,noW?0.05:0.99);};
  armTo(1,lx,ly,eL,fL,13,15,noWristL);armTo(-1,rx,ry,eR,fR,14,16,false);
  return lm;}
const AIR={ground:false,air:true,auto:false},GND={ground:true,air:false,auto:false},AUTO={ground:false,air:true,auto:true};
const run=(B,p,sec,ctx=AIR)=>{let fire=0,grab=0;const lm=p===null?null:skel(p);for(let t=0;t<sec-1e-9;t+=DT){bodyStep(B,lm,ASP,DT,ctx);if(B.fire)fire++;if(B.grab)grab++;}return {fire,grab};};
const ready=(ctx=AIR)=>{const B=makeBody();run(B,{},1.2,ctx);return B;};
const O=B=>`lx ${f2(B.out.lx)} ly ${f2(B.out.ly)} rx ${f2(B.out.rx)} ry ${f2(B.out.ry)}`;
const near=(v,t,e=0.08)=>Math.abs(v-t)<=e;

console.log('— 量骨架 —');
{const m=bodyRead(skel(),ASP);ok(m&&near(m.sw,0.14,0.002)&&near(m.L.elev,0,0.5)&&near(m.R.elev,0,0.5)&&near(m.spine,0,0.5),'打平站好：肩寬、兩手仰角 0°、脊椎 0°');
 const u=bodyRead(skel({eL:70,eR:70}),ASP);ok(near(u.L.elev,70,0.5)&&near(u.R.elev,70,0.5),'雙手舉 70°：兩邊都量到 70°');
 const l=bodyRead(skel({lean:12}),ASP);ok(near(l.spine,12,0.5)&&l.tilt<-11,'往左倒 12°：脊椎 +12°、左肩比較低');
 ok(bodyRead(null,ASP)===null&&bodyRead(Array.from({length:33},()=>({x:.5,y:.5,visibility:0})),ASP)===null,'沒有人、或肩膀看不清楚：回 null');}

console.log('— 校正 —');
{const B=makeBody();run(B,{eL:-80,eR:-80},2,GND);ok(!B.cal&&/打平/.test(B.msg),'手垂著站 2 秒：不會校正，提示「'+B.msg+'」');
 run(B,{},0.6,GND);ok(!B.cal&&B.prog>0.4,'打平 0.6 秒：還沒好，進度 '+f2(B.prog));
 run(B,{},0.5,GND);ok(!!B.cal&&near(B.cal.sw,0.14,0.003)&&near(B.cal.aL,0.235,0.003),'再 0.5 秒：校正完成（肩寬 '+f2(B.cal.sw)+'、手臂 '+f2(B.cal.aL)+'）');
 const B2=makeBody();run(B2,{},0.6,GND);run(B2,{dx:0.06},0.6,GND);ok(!B2.cal,'打平到一半人走動：重新數，不會用混在一起的數字');
 run(B2,{dx:0.06},0.6,GND);ok(!!B2.cal,'在新位置站滿 1 秒：校正完成');
 const B3=makeBody();run(B3,{scale:3.3},2,GND);ok(!B3.cal&&/退後/.test(B3.msg),'太近、手伸出畫面：不校正，提示「'+B3.msg+'」');
 const B4=makeBody();run(B4,null,1,GND);ok(!B4.cal&&/看不到/.test(B4.msg),'沒有人：提示「'+B4.msg+'」');}

console.log('— 六個動作＋轉向（飛行中、已接手） —');
{let B=ready();ok(B.eng===2&&O(B)==='lx 0.00 ly 0.00 rx 0.00 ry 0.00','飛行中校正完（人正打平）：直接接手，四軸都是 0（懸停）');
 run(B,{eL:75,eR:75},0.6);ok(B.out.ly>0.95&&!B.out.lx&&!B.out.rx&&!B.out.ry&&B.act==='上升','雙手舉高 → 上升　'+O(B));
 run(B,{eL:-80,eR:-80},0.6);ok(B.out.ly<-0.95&&!B.out.lx&&!B.out.rx&&!B.out.ry&&B.act==='下降','雙手放下 → 下降　'+O(B));
 run(B,{},0.6);ok(O(B)==='lx 0.00 ly 0.00 rx 0.00 ry 0.00'&&B.act==='打平','打平 → 維持高度　'+O(B));
 run(B,{eL:12,eR:-10},0.6);ok(O(B)==='lx 0.00 ly 0.00 rx 0.00 ry 0.00','手沒有平得很準（+12°、−10°）：還是懸停');
 run(B,{eL:36,eR:36},0.6);ok(near(B.out.ly,(36-18)/(55-18),0.03),'雙手舉 36°：慢慢上升（'+f2(B.out.ly)+'）');
 B=ready();run(B,{lean:15,rigid:true},0.6);ok(B.out.rx<-0.9&&!B.out.lx&&!B.out.ry,'身體往左倒 15°（手跟著歪）→ 往左飛、不轉向　'+O(B));
 B=ready();run(B,{lean:15},0.6);ok(B.out.rx<-0.9&&!B.out.lx,'身體往左倒 15°（手還是平的）→ 往左飛、不轉向　'+O(B));
 B=ready();run(B,{lean:-15,rigid:true},0.6);ok(B.out.rx>0.9&&!B.out.lx&&B.act==='右移','身體往右倒 15° → 往右飛　'+O(B));
 B=ready();run(B,{lean:3},0.6);ok(!B.out.rx,'只歪 3°：不動');
 B=ready();run(B,{squat:0.6},0.6);ok(B.out.ry>0.95&&!B.out.rx&&!B.out.lx&&B.act==='前進','蹲下（肩膀掉 0.6 個肩寬）→ 前進　'+O(B));
 B=ready();run(B,{squat:0.1},0.6);ok(!B.out.ry,'只掉 0.1 個肩寬（手放下時肩膀會稍微掉）：不前進');
 B=ready();run(B,{fL:0.25,fR:0.25},0.2);ok(!B.out.ry,'雙手往前伸才 0.2 秒：還不算');
 run(B,{fL:0.25,fR:0.25},0.6);ok(B.out.ry<-0.95&&near(B.out.ly,0,0.05)&&!B.out.lx&&B.act==='後退','雙手往前伸 → 後退，不升不降　'+O(B));
 B=ready();run(B,{fL:0.25},0.8);ok(!B.out.ry,'只有一隻手往前伸：不後退');
 B=ready();run(B,{squat:0.6,fL:0.25,fR:0.25},0.8);ok(B.out.ry>0.95,'蹲著又把手往前伸（為了平衡）→ 還是前進　'+O(B));
 B=ready();run(B,{chest:true},0.8);ok(!B.out.ry,'手抱胸（手腕在胸前、上臂垂著）：不算往前伸　'+O(B));
 B=ready();run(B,{eL:38,eR:-38},0.6);ok(B.out.lx>0.95&&near(B.out.ly,0,0.05)&&!B.out.rx&&B.act==='右轉','左手高右手低 → 機頭右轉，高度不變　'+O(B));
 B=ready();run(B,{eL:-38,eR:38},0.6);ok(B.out.lx<-0.95&&near(B.out.ly,0,0.05)&&B.act==='左轉','右手高左手低 → 機頭左轉　'+O(B));
 B=ready();run(B,{eL:75,eR:75,lean:-15,rigid:true},0.6);ok(B.out.ly>0.9&&B.out.rx>0.9,'舉高又往右倒 → 邊上升邊往右　'+O(B));}

console.log('— 反應快慢、看不到手 —');
{const B=ready();run(B,{eL:75,eR:75},0.2);ok(B.out.ly>0.6&&B.out.ly<0.9,'舉手 0.2 秒後輸出 '+f2(B.out.ly)+'（有平滑，不會一格跳到底）');
 run(B,{eL:75,eR:75},0.2);ok(B.out.ly>0.93,'0.4 秒後 '+f2(B.out.ly));
 const B2=ready();run(B2,{eL:60,eR:60,noWristL:true},0.6);ok(B2.out.ly>0.95,'左手腕看不清楚：改看上臂方向，照樣上升　'+O(B2));
 const B3=ready();run(B3,{squat:0.6,hipsOut:true},0.6);ok(B3.out.ry>0.95,'蹲下時屁股掉出畫面：照樣前進　'+O(B3));
 const B4=ready();run(B4,{lean:-15,noHips:true},0.6);ok(B4.out.rx>0.9,'屁股被擋住：改看肩線，往右倒照樣往右　'+O(B4));}

console.log('— 人不見了 —');
{const B=ready();run(B,{eL:75,eR:75},0.6);run(B,null,0.3);ok(B.out.ly>0.9,'看不到人 0.3 秒：先維持原本的動作　'+O(B));
 run(B,null,0.6);ok(Math.abs(B.out.ly)<0.05&&B.eng===2,'超過 0.5 秒：放開搖桿（懸停）　'+O(B));
 run(B,null,0.6);ok(B.eng===1&&O(B)==='lx 0.00 ly 0.00 rx 0.00 ry 0.00','超過 1 秒：要重新打平才接手');
 run(B,{eL:-80,eR:-80},1);ok(O(B)==='lx 0.00 ly 0.00 rx 0.00 ry 0.00'&&/打平/.test(B.msg),'人回來但手垂著：不會突然下降，提示「'+B.msg+'」');
 run(B,{},0.3);ok(B.eng===1&&B.prog>0.4,'打平 0.3 秒：還沒接手');
 run(B,{},0.3);ok(B.eng===2,'打平滿 0.5 秒：接手');
 run(B,{eL:-80,eR:-80},0.6);ok(B.out.ly<-0.95,'接手後手放下 → 下降');}

console.log('— 走近走遠 —');
{const B=ready();run(B,{scale:1.2,eL:75,eR:75},1.5);ok(!!B.cal&&B.out.ly>0.95,'靠近一點（1.2 倍）：不用重新校正，照樣判得出舉手');
 run(B,{scale:0.6,eL:-80,eR:-80},0.6);ok(!!B.cal,'突然變成 0.6 倍才 0.6 秒：先不重來');
 run(B,{scale:0.6,eL:-80,eR:-80},0.5);ok(!B.cal&&B.eng===1&&/重新/.test(B.msg),'超過 0.8 秒：要重新校正，提示「'+B.msg+'」');
 run(B,{scale:0.6,eL:-80,eR:-80},0.6);ok(!B.cal&&O(B)==='lx 0.00 ly 0.00 rx 0.00 ry 0.00','還沒重新打平之前：懸停　'+O(B));
 run(B,{scale:0.6},1.2);ok(!!B.cal&&near(B.cal.sw,0.084,0.003)&&B.eng===2,'在新位置打平 1 秒：校正好、接手');
 run(B,{scale:0.6,fL:0.25,fR:0.25},0.8);ok(B.out.ry<-0.9,'新位置雙手往前伸 → 後退');}

console.log('— 起飛（在地面） —');
{const B=ready(GND);let r=run(B,{eL:75,eR:75},0.3,GND);ok(r.fire===0&&B.prog>0.5,'雙手舉高 0.3 秒：還沒起飛，進度 '+f2(B.prog));
 r=run(B,{eL:75,eR:75},0.3,GND);ok(r.fire===1&&B.eng===2,'滿 0.45 秒：觸發起飛一次');
 r=run(B,{eL:75,eR:75},2,GND);ok(r.fire===0,'手一直舉著：不會連續觸發');
 r=run(B,{eL:75,eR:75},1,{ground:false,air:true,auto:false});ok(B.eng===2&&B.out.ly>0.95,'起飛後手還舉著：直接是操控中，繼續上升');
 run(B,{eL:-80,eR:-80},1,GND);r=run(B,{eL:75,eR:75},0.6,GND);ok(r.fire===1,'落地、手放下、再舉高：可以再起飛');
 const B2=ready(GND);r=run(B2,{eL:75,eR:-80},1,GND);ok(r.fire===0,'只舉一隻手：不起飛');
 r=run(B2,{eL:75,eR:75},1,{ground:false,air:false,auto:false});ok(r.fire===0,'不在可以起飛的畫面（例如說明開著）：舉手不起飛');}

console.log('— 用鍵盤或遙控器起飛 —');
{const B=ready(GND);run(B,{eL:-80,eR:-80},3.5,GND);run(B,{eL:-80,eR:-80},1,AIR);
 ok(B.eng===1&&O(B)==='lx 0.00 ly 0.00 rx 0.00 ry 0.00','別的方式起飛、手垂著：不會被當成下降，先懸停');
 run(B,{},0.6,AIR);ok(B.eng===2,'打平半秒：接手');}

console.log('— 自動示範／自動返航 —');
{const B=ready();run(B,{eL:75,eR:75},0.6);let r=run(B,{eL:75,eR:75},0.6,AUTO);ok(B.eng===0&&Math.abs(B.out.ly)<0.02,'舉著手時自動返航開始：交出操控，輸出歸 0　'+O(B));
 r=run(B,{},2,AUTO);ok(r.grab===0&&B.eng===0&&O(B)==='lx 0.00 ly 0.00 rx 0.00 ry 0.00','返航開始後回到打平、一直平著：不會誤取消（沒有先放下過）');
 r=run(B,{eL:-80,eR:-80},0.2,AUTO);ok(B.eng===0,'手才放下 0.2 秒：還不算「放下過」');
 r=run(B,{eL:-80,eR:-80},3,AUTO);ok(r.grab===0&&B.eng===1&&O(B)==='lx 0.00 ly 0.00 rx 0.00 ry 0.00'&&/打平/.test(B.msg),'手放下休息 3 秒：輸出還是 0，不會取消返航');
 r=run(B,{eL:75,eR:75},1,AUTO);ok(r.grab===0&&O(B)==='lx 0.00 ly 0.00 rx 0.00 ry 0.00','舉手、伸懶腰：也不會取消');
 r=run(B,{},0.3,AUTO);ok(r.grab===0,'重新打平 0.3 秒：還沒');
 r=run(B,{},0.3,AUTO);ok(r.grab===1&&B.eng===2,'打平滿 0.5 秒：接手（通知遊戲取消自動飛行）一次');
 run(B,{eL:75,eR:75},0.6,AIR);ok(B.out.ly>0.95,'接手後舉手 → 上升');
 const B2=makeBody();run(B2,{},1.2,AUTO);ok(B2.cal&&B2.eng===0,'自動示範中才開體感、校正完：不會馬上搶走');
 const B3=ready();run(B3,{eL:-80,eR:-80},0.6);r=run(B3,{eL:-80,eR:-80},1.0,AUTO);ok(B3.eng===0,'手放下（下降中）時自己開始返航：頭 1.5 秒不算「放下過」');
 r=run(B3,{},1,AUTO);ok(r.grab===0&&B3.eng===0,'這時候回到打平（想停止下降）：不會誤取消返航');}

console.log(fail?`\n有 ${fail} 項沒過`:'\n全部通過');process.exit(fail?1:0);
