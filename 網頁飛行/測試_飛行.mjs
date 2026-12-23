// node 測試_飛行.mjs ：不開瀏覽器，直接驗證飛行物理、路線、碰撞、返航
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
const src=fs.readFileSync(path.join(here,'src/10_物理.js'),'utf8');
const names='DEG,G,H_FIX,SPEC,MODES,MODE_ORDER,WORLD_R,CEIL,PAD_R,DR,POND,HILL,FIELD,PAV,KIOSK,BRIDGE,TOWER,BALLOON,GATES,PATH,COL,TREES,LAMPS,terrain,HOME_Y,clearance,hitTest,makeDrone,stepDrone,startTakeoff,startLand,makeGame,stepGame,command,resetGame,speedProfile,makePilot,ZERO';
const W=new Function(src+`\nreturn {${names}};`)();
const {H_FIX,MODES,GATES,PATH,COL,TREES,terrain,HOME_Y,clearance,makeGame,stepGame,command,ZERO,POND,BRIDGE,PAV,SPEC,WORLD_R,CEIL}=W;
let fail=0;const ok=(c,m)=>{console.log((c?'  ✓ ':'  ✗ ')+m);if(!c)fail++;};
const f=(v,n=2)=>v.toFixed(n);

console.log('— 世界 —');
console.log(`  樹 ${TREES.length} 棵、碰撞體 ${COL.length} 個、路線 ${PATH.length} 點、全長 ${f(PATH.total,0)} m、停機坪高度 ${f(HOME_Y,3)}`);
ok(Math.abs(HOME_Y)<0.01,'停機坪在平地（高度 0）');
ok(TREES.length>=150,'樹至少 150 棵');
// 路線離障礙物的距離（光圈自己的邊框不算）
{let worst=9,wi=0,wt='';
 for(let i=0;i<PATH.length;i++){const p=PATH[i];if(p.s<1.5||p.s>PATH.total-1.5)continue;const c=clearance(p.x,p.y,p.z);if(c.tag==='光圈')continue;if(c.d<worst){worst=c.d;wi=i;wt=c.tag;}}
 const p=PATH[wi];console.log(`  路線離障礙最近 ${f(worst)} m（${wt}，在 ${f(p.x,1)}, ${f(p.y,1)}, ${f(p.z,1)}）`);
 ok(worst>0.6,'路線離所有障礙物超過 0.6 m');}
for(const g of GATES){const c=clearance(g.x,g.y,g.z);const agl=g.y-terrain(g.x,g.z);
  console.log(`  光圈 ${g.n}：(${f(g.x,0)}, ${f(g.y,1)}, ${f(g.z,0)}) 半徑 ${g.R}，離地 ${f(agl,1)}，圈心離最近的「${c.tag}」 ${f(c.d)} m`);}

function fly(mode,opt={}){
  const S=makeGame();S.d.mode=mode;command(S,'demo');S.d.mode=mode;S.pilot=W.makePilot(mode);
  let t=0,maxV=0,maxUp=0,maxDn=0,maxTilt=0,maxXte=0,hits=0,ev=[];
  while(t<900){stepGame(S,ZERO,H_FIX);t+=H_FIX;const d=S.d;
    maxV=Math.max(maxV,Math.hypot(d.vx,d.vz));maxUp=Math.max(maxUp,d.vy);maxDn=Math.max(maxDn,-d.vy);maxTilt=Math.max(maxTilt,Math.hypot(d.th,d.ph));
    if(S.pilot&&d.st==='fly')maxXte=Math.max(maxXte,S.pilot.xte);
    for(const e of S.events){if(e==='hit')hits++;if(e==='crash'||e==='water'||e==='wrongway'||e==='offpad'||e==='forceland')ev.push(e+'@'+f(t,1)+'('+S.d.why+')');}
    S.events.length=0;if(S.R.done)break;}
  return {S,t,maxV,maxUp,maxDn,maxTilt,maxXte,hits,ev};}
console.log('— 自動駕駛飛完全程 —');
for(const m of ['normal','sport','cine']){
  const r=fly(m),M=MODES[m],d=r.S.d;
  console.log(`  ${M.name}檔：${r.S.R.done?'完成':'沒完成'}，${f(r.S.R.t,1)} 秒，光圈 ${r.S.R.i}/10，最快 ${f(r.maxV,1)} m/s、上升 ${f(r.maxUp,1)}、下降 ${f(r.maxDn,1)}、最大傾角 ${f(r.maxTilt*57.3,0)}°、偏離路線最多 ${f(r.maxXte)} m、碰撞 ${r.hits} 次、摔機 ${r.S.crashes} 次、剩餘電量 ${f(d.batt*100,0)}%、落點離坪心 ${f(Math.hypot(d.x,d.z))} m`);
  if(r.ev.length)console.log('    事件：'+r.ev.join(' '));
  ok(r.S.R.done,`${M.name}檔飛完 10 個光圈並降落在停機坪`);
  ok(r.S.crashes===0&&r.hits===0,`${M.name}檔全程沒有碰撞`);
  ok(r.maxV<=M.vh+0.3,`${M.name}檔水平速度不超過 ${M.vh} m/s`);
  ok(r.maxUp<=M.up+0.3&&r.maxDn<=M.dn+0.3,`${M.name}檔升降速度不超過 ${M.up}／${M.dn} m/s`);
  ok(r.maxTilt<=M.tilt+0.02,`${M.name}檔傾角不超過設定`);
}

// 手動飛：給固定搖桿量，量極速、煞車距離、升降
function manual(mode,script,T){
  const S=makeGame();S.d.mode=mode;command(S,'tl');let t=0;const log=[];
  while(t<T){const u=script(t,S.d)||ZERO;stepGame(S,u,H_FIX);t+=H_FIX;S.events.length=0;log.push([t,S.d.x,S.d.y,S.d.z,Math.hypot(S.d.vx,S.d.vz),S.d.vy,S.d.st]);}
  return {S,log};}
console.log('— 手動操作 —');
for(const m of ['cine','normal','sport']){
  const M=MODES[m];
  // 先升到 40 m 再往前推到底 12 秒，放開
  const r=manual(m,(t,d)=>{if(d.y<40&&t<90)return {lx:0,ly:1,rx:0,ry:0};if(t<100)return ZERO;if(t<112)return {lx:0,ly:0,rx:0,ry:1};return ZERO;},125);
  const at=tt=>r.log[Math.min(r.log.length-1,Math.round(tt/H_FIX))];
  const vmax=Math.max(...r.log.map(q=>q[4])),vup=Math.max(...r.log.map(q=>q[5]));
  const t90=r.log.find(q=>q[0]>100&&q[4]>0.9*M.vh),xs=at(112)[1],stop=r.log.find(q=>q[0]>112&&q[4]<0.3),xe=stop?stop[1]:NaN;
  const drift=Math.hypot(at(124.9)[1]-at(118)[1],at(124.9)[3]-at(118)[3]);
  console.log(`  ${M.name}檔：極速 ${f(vmax)} m/s（設定 ${M.vh}），到九成速 ${t90?f(t90[0]-100,1):'—'} 秒，放開搖桿 ${stop?f(stop[0]-112,1):'—'} 秒、${f(xe-xs,1)} m 停住，最快上升 ${f(vup)} m/s，懸停 7 秒漂移 ${f(drift)} m`);
  ok(Math.abs(vmax-M.vh)<0.25,`${M.name}檔極速符合 ${M.vh} m/s`);
  ok(Math.abs(vup-M.up)<0.2,`${M.name}檔上升速度符合 ${M.up} m/s`);
  ok(!!stop&&stop[0]-112<4.5,`${M.name}檔放開搖桿 4.5 秒內停住`);
  ok(drift<0.3,`${M.name}檔懸停漂移小於 0.3 m（官方懸停精度 ±0.3 m）`);
}
{ // 轉向方向：左搖桿往左（lx<0）→ 往左轉（psi 變大）；右搖桿往右 → 往機身右邊（+z）移動
  const r=manual('normal',(t)=>t>4&&t<5?{lx:-1,ly:0,rx:0,ry:0}:ZERO,6);ok(r.S.d.psi>1.2,'左搖桿往左＝機頭往左轉（1 秒轉 '+f(r.S.d.psi*57.3,0)+'°）');
  const r2=manual('normal',(t)=>t>4&&t<6?{lx:0,ly:0,rx:1,ry:0}:ZERO,6);ok(r2.S.d.z>3&&Math.abs(r2.S.d.x)<0.5,'右搖桿往右＝往右平移（'+f(r2.S.d.z,1)+' m）');
  const r3=manual('normal',(t)=>t>4&&t<6?{lx:0,ly:0,rx:0,ry:1}:ZERO,6);ok(r3.S.d.x>3&&Math.abs(r3.S.d.z)<0.5,'右搖桿往前＝往機頭方向飛（'+f(r3.S.d.x,1)+' m）');}
{ // 自動起飛高度、自動降落
  const r=manual('normal',()=>ZERO,6);ok(Math.abs(r.S.d.y-HOME_Y-1.2)<0.12&&r.S.d.st==='fly','自動起飛後懸停在 1.2 m（實際 '+f(r.S.d.y-HOME_Y)+'）');
  const S=r.S;command(S,'tl');let t=0;while(t<10&&S.d.st!=='idle'){stepGame(S,ZERO,H_FIX);t+=H_FIX;}
  ok(S.d.st==='idle'&&Math.abs(S.d.y-HOME_Y)<0.01,'自動降落：'+f(t,1)+' 秒落地停槳');
  // 油門拉到底降落
  const r4=manual('normal',(t)=>t>4?{lx:0,ly:-1,rx:0,ry:0}:ZERO,9);ok(r4.S.d.st==='idle','油門往下拉到底：落地後停槳');}

console.log('— 碰撞 —');
{ // 找一棵闊葉樹，從 -x 方向對著樹幹飛
  const t0=TREES.find(t=>t.kind===0&&Math.hypot(t.x,t.z)<80&&COL.every(c=>c.tag==='樹'||c.tag==='樹幹'||Math.hypot(c.x-(t.x-6),c.z-t.z)>c.br+7));
  const run=(v,dy)=>{const S=makeGame(),d=S.d;d.st='fly';d.rpm=.55;d.x=t0.x-6;d.z=t0.z;d.y=t0.y+dy;d.vx=v;d.psi=0;d.mode='sport';let minD=9,hit=0,crash=0,t=0;
    while(t<6){stepGame(S,{lx:0,ly:0,rx:0,ry:v/12,brake:false},H_FIX);t+=H_FIX;minD=Math.min(minD,Math.hypot(S.d.x-t0.x,S.d.z-t0.z));for(const e of S.events){if(e==='hit')hit++;if(e==='crash')crash++;}S.events.length=0;if(crash)break;}
    return {minD,hit,crash,S};};
  const a=run(3,1.2);ok(a.hit>0&&a.crash===0&&a.minD>=0.2*t0.sc+W.DR-0.01,`3 m/s 撞樹幹：彈開、沒摔機（碰撞 ${a.hit} 次，最近 ${f(a.minD)} m）`);
  const b=run(11,1.2);ok(b.crash===1,'11 m/s 撞樹幹：摔機');
  let t=0;while(t<8&&b.S.d.st!=='fly'){stepGame(b.S,ZERO,H_FIX);t+=H_FIX;}
  ok(b.S.d.st==='idle'||b.S.d.st==='fly','摔機後 '+f(t,1)+' 秒內重生（狀態 '+b.S.d.st+'，位置 '+f(b.S.d.x,1)+', '+f(b.S.d.z,1)+'）');
  const c=run(4,t0.th+t0.cr*0.72);ok(c.hit>0&&c.crash===0,'4 m/s 撞樹冠：彈開');}
{ // 落水
  const S=makeGame(),d=S.d;d.st='fly';d.rpm=.55;d.x=POND.x+8;d.z=POND.z+8;d.y=1;let w=0,t=0;
  while(t<8){stepGame(S,{lx:0,ly:-1,rx:0,ry:0,brake:false},H_FIX);t+=H_FIX;for(const e of S.events)if(e==='water')w++;S.events.length=0;if(w)break;}
  ok(w===1,'降到池塘水面：落水');}
{ // 橋下可以穿過、橋面可以降落
  const S=makeGame(),d=S.d;d.st='fly';d.rpm=.55;d.x=BRIDGE.x;d.z=BRIDGE.z;d.y=3;let t=0;
  while(t<8&&d.st!=='idle'){stepGame(S,{lx:0,ly:-1,rx:0,ry:0,brake:false},H_FIX);t+=H_FIX;S.events.length=0;}
  ok(S.d.st==='idle'&&Math.abs(S.d.y-BRIDGE.y1)<0.01,'可以降落在橋面上（高度 '+f(S.d.y)+'）');}
{ // 邊界與限高
  const S=makeGame(),d=S.d;d.st='fly';d.rpm=.55;d.y=60;d.mode='sport';let t=0,mr=0;
  while(t<40){stepGame(S,{lx:0,ly:0,rx:0,ry:1,brake:false},H_FIX);t+=H_FIX;mr=Math.max(mr,Math.hypot(S.d.x,S.d.z));S.events.length=0;}
  ok(mr<=WORLD_R+0.01,'飛不出 '+WORLD_R+' m 範圍（最遠 '+f(mr,1)+'）');
  const S2=makeGame(),e=S2.d;e.st='fly';e.rpm=.55;e.y=100;e.mode='sport';t=0;let mh=0;
  while(t<20){stepGame(S2,{lx:0,ly:1,rx:0,ry:0,brake:false},H_FIX);t+=H_FIX;mh=Math.max(mh,S2.d.y);S2.events.length=0;}
  ok(mh<=CEIL+0.3,'限高 '+CEIL+' m（最高 '+f(mh,1)+'）');}

console.log('— 自動返航 —');
for(const [x,y,z] of [[120,8,-90],[-70,3,-40],[5,2,3],[96,30,-118],[3,6,2]]){
  const S=makeGame(),d=S.d;d.st='fly';d.rpm=.55;d.x=x;d.y=y;d.z=z;d.psi=1;command(S,'rth');let t=0,cr=0;
  while(t<200&&d.st!=='idle'){stepGame(S,ZERO,H_FIX);t+=H_FIX;for(const e of S.events)if(e==='crash'||e==='water'||e==='hit')cr++;S.events.length=0;if(S.d!==d)break;}
  ok(S.d===d&&d.st==='idle'&&Math.hypot(d.x,d.z)<0.6&&cr===0,`從 (${x}, ${y}, ${z}) 返航：${f(t,0)} 秒後降落，離坪心 ${f(Math.hypot(d.x,d.z))} m`);}

console.log('— 電量 —');
{const S=makeGame(),d=S.d;S.noLowRth=true;d.st='fly';d.rpm=.55;d.y=20;let t=0;while(t<1500&&d.st==='fly'){stepGame(S,ZERO,1/30);t+=1/30;S.events.length=0;}
 console.log(`  懸停到強制降落：${f(t/60,1)} 分鐘（官方帶保護罩懸停約 ${SPEC.hoverMin} 分鐘；剩 3% 就強制降落）`);ok(t/60>15.5&&t/60<16.6,'懸停續航在 15.5–16.6 分鐘之間');}

console.log('— 返航的三種觸發 —');
{ // 離停機坪不到 5 m：不爬升，直接降落
  const S=makeGame(),d=S.d;d.st='fly';d.rpm=.55;d.x=3;d.z=2;d.y=HOME_Y+6;command(S,'rth');let t=0,mh=0;
  while(t<60&&d.st!=='idle'){stepGame(S,ZERO,H_FIX);t+=H_FIX;mh=Math.max(mh,d.y-HOME_Y);S.events.length=0;}
  ok(d.st==='idle'&&mh<6.5&&Math.hypot(d.x,d.z)<0.6,`離坪 3.6 m 返航：沒有爬升（最高 ${f(mh,1)} m），${f(t,0)} 秒降落`);}
{ // 返航開始時搖桿還推著：不會馬上被取消；放開再推才取消
  const S=makeGame(),d=S.d;d.st='fly';d.rpm=.55;d.x=60;d.z=-30;d.y=HOME_Y+10;const push={lx:0,ly:0,rx:0,ry:1,brake:false};let t=0;
  while(t<1){stepGame(S,push,H_FIX);t+=H_FIX;}command(S,'rth');
  while(t<3){stepGame(S,push,H_FIX);t+=H_FIX;}const a=S.auto;
  while(t<3.3){stepGame(S,ZERO,H_FIX);t+=H_FIX;}const b=S.auto;
  while(t<3.6){stepGame(S,push,H_FIX);t+=H_FIX;}
  ok(a==='rth'&&b==='rth'&&S.auto===null&&S.events.includes('rth-off'),'推著桿按返航不會被自己取消；放開再推一下才取消');}
{ // 低電量：電量只夠飛回來時自動返航，平安降落在停機坪
  const S=makeGame(),d=S.d;d.st='fly';d.rpm=.55;d.x=150;d.z=-60;d.y=HOME_Y+12;d.batt=0.5;let t=0,at=null,cr=0,low=false;
  while(t<1200&&d.st!=='idle'&&S.d===d){stepGame(S,ZERO,H_FIX);t+=H_FIX;for(const e of S.events){if(e==='rth-low'&&at===null){at=d.batt;low=true;}if(e==='crash'||e==='water'||e==='forceland')cr++;}S.events.length=0;}
  console.log(`  離坪 ${f(Math.hypot(150,60),0)} m 懸停：電量 ${f(at*100,1)}% 時自動返航，降落時剩 ${f(d.batt*100,1)}%`);
  ok(low&&S.d===d&&d.st==='idle'&&Math.hypot(d.x,d.z)<0.6&&cr===0&&d.batt>0.03,'低電量自動返航：回到停機坪降落，沒有摔、沒有被強制降落');}
{ // 低電量返航被取消後不再自動觸發，飛到 3% 強制降落
  const S=makeGame(),d=S.d;d.st='fly';d.rpm=.55;d.x=40;d.z=20;d.y=HOME_Y+15;d.batt=0.12;let t=0,n=0,fl=false,rt=0;
  while(t<400&&d.st==='fly'){if(S.auto==='rth')rt+=H_FIX;const u=(S.auto==='rth'&&rt>0.3)?{lx:0,ly:0,rx:0,ry:0,brake:true}:ZERO;stepGame(S,u,H_FIX);t+=H_FIX;for(const e of S.events){if(e==='rth-low')n++;if(e==='forceland')fl=true;}S.events.length=0;}
  ok(n===1&&fl,'低電量返航取消後不會再跳出來，電量 3% 強制降落（自動觸發 '+n+' 次）');}

console.log(fail?`\n有 ${fail} 項沒過`:'\n全部通過');process.exit(fail?1:0);
