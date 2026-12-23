// node 測試_校園.mjs ：不開瀏覽器，驗證「校園地圖」的碰撞、光圈路線、屋頂降落、返航
// 校園地圖＝網址帶 ?map=school；這裡用 __NEO_MAP／__NEO_SCHOOL 兩個全域變數把同一份資料塞給物理層。
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
globalThis.__NEO_MAP='school';
globalThis.__NEO_SCHOOL=JSON.parse(fs.readFileSync(path.join(here,'build/校園模型.json'),'utf8'));
const src=fs.readFileSync(path.join(here,'src/10_物理.js'),'utf8');
const t0=Date.now();
const names='DEG,H_FIX,SPEC,MODES,WORLD_R,CEIL,PAD_R,DR,CRASH_V,CRASH_VY,RTH_ALT,POND,GATES,PATH,COL,TREES,terrain,HOME_Y,IS_SCHOOL,MAP_ID,SCH,MESH,meshHit,meshDist,meshTop,floorAt,clearance,makeDrone,stepDrone,startTakeoff,startLand,makeGame,stepGame,command,makePilot,ZERO';
const W=new Function(src+`\nreturn {${names}};`)();
const loadMs=Date.now()-t0;
const {H_FIX,MODES,GATES,PATH,COL,TREES,terrain,HOME_Y,MESH,SCH,meshHit,meshDist,meshTop,clearance,makeGame,stepGame,command,ZERO,WORLD_R,DR,CRASH_V,RTH_ALT}=W;
let fail=0;const ok=(c,m)=>{console.log((c?'  ✓ ':'  ✗ ')+m);if(!c)fail++;};
const f=(v,n=2)=>v.toFixed(n);
const N={x:0,y:0,z:0};

console.log('— 載入 —');
{let mx=0;for(let k=0;k<MESH.nx*MESH.nz;k++)mx=Math.max(mx,MESH.start[k+1]-MESH.start[k]);
 let top=0;for(let i=0;i<MESH.n;i++)top=Math.max(top,MESH.yhi[i]);
 console.log(`  三角形 ${MESH.n} 個、格網 ${MESH.nx}×${MESH.nz}（每格 ${MESH.c} m，最多 ${mx} 個）、建表 ${loadMs} ms、最高點 ${f(top,1)} m、停機坪高度 ${f(HOME_Y,3)} m、範圍半徑 ${WORLD_R} m`);
 ok(W.IS_SCHOOL&&W.MAP_ID==='school','選到校園地圖');
 ok(MESH.n>20000,'三角形超過 2 萬個（校舍＋66 棵樹）');
 ok(loadMs<1500,'建碰撞表不到 1.5 秒');
 ok(HOME_Y>=0&&HOME_Y<0.2,'停機坪在操場表面（高度 0～0.2 m）');
 ok(terrain(30,-40)===0&&terrain(-80,20)===0,'校園當平地（地形高度都是 0）');
 ok(TREES.length===0&&W.POND.R===0,'公園的樹和池塘沒有跑進校園');
 ok(top<RTH_ALT-1,`最高的東西比返航高度 ${RTH_ALT} m 低（返航不會撞到屋頂）`);
 MESH.topAll=top;}

console.log('— 光圈和路線 —');
ok(GATES.length===10,'光圈 10 個');
for(const g of GATES){const m=meshDist(g.x,g.y,g.z,12),below=meshTop(g.x,g.y,g.z),agl=g.y-Math.max(0,below);
  console.log(`  光圈 ${g.n}：(${f(g.x,0)}, ${f(g.y,1)}, ${f(g.z,0)}) 半徑 ${g.R}，下面的面高 ${f(Math.max(0,below),1)}、離它 ${f(agl,1)} m，圈心離最近的「${m<12?MESH.tag:'—'}」 ${m<12?f(m):'超過 12'} m`);
  ok(Math.min(m,agl)>g.R+0.5,`光圈 ${g.n} 整圈都在空中（圈心淨空大於半徑＋0.5 m）`);
  ok(Math.hypot(g.x,g.z)<WORLD_R-10,`光圈 ${g.n} 在飛行範圍裡`);}
{let worst=9,wi=0,wt='';
 for(let i=0;i<PATH.length;i++){const p=PATH[i];if(p.s<1.5||p.s>PATH.total-1.5)continue;const c=clearance(p.x,p.y,p.z);if(c.tag==='光圈')continue;if(c.d<worst){worst=c.d;wi=i;wt=c.tag;}}
 const p=PATH[wi];console.log(`  路線 ${PATH.length} 點、全長 ${f(PATH.total,0)} m；離障礙最近 ${f(worst)} m（${wt}，在 ${f(p.x,1)}, ${f(p.y,1)}, ${f(p.z,1)}）`);
 ok(worst>1.0,'示範路線離校舍、樹、地面都超過 1 m');}

function fly(mode){
  const S=makeGame();S.d.mode=mode;command(S,'demo');S.d.mode=mode;S.pilot=W.makePilot(mode);
  let t=0,hits=0,ev=[];
  while(t<900){stepGame(S,ZERO,H_FIX);t+=H_FIX;
    for(const e of S.events){if(e==='hit')hits++;if(e==='hit'||e==='crash'||e==='water'||e==='wrongway'||e==='offpad'||e==='forceland')ev.push(e+'@'+f(t,1)+'('+S.d.why+')');}
    S.events.length=0;if(S.R.done)break;}
  return {S,t,hits,ev};}
console.log('— 自動示範飛完全程 —');
for(const m of ['normal','sport']){
  const r=fly(m),d=r.S.d;
  console.log(`  ${MODES[m].name}檔：${r.S.R.done?'完成':'沒完成'}，${f(r.S.R.t,1)} 秒，光圈 ${r.S.R.i}/10，碰撞 ${r.hits} 次、摔機 ${r.S.crashes} 次、剩餘電量 ${f(d.batt*100,0)}%、落點離坪心 ${f(Math.hypot(d.x,d.z))} m、落點高度 ${f(d.y,2)}`);
  if(r.ev.length)console.log('    事件：'+r.ev.slice(0,8).join(' '));
  ok(r.S.R.done,`${MODES[m].name}檔飛完 10 個光圈並降落在停機坪`);
  ok(r.S.crashes===0&&r.hits===0,`${MODES[m].name}檔全程沒有碰撞`);
  ok(Math.hypot(d.x,d.z)<W.PAD_R&&Math.abs(d.y-HOME_Y)<0.05,`${MODES[m].name}檔落在停機坪上`);}

// 把飛機直接放到空中某一點（懸停狀態）
function air(x,y,z,psiDeg,mode='normal'){const S=makeGame();S.noLowRth=true;const d=S.d;d.x=x;d.y=y;d.z=z;d.psi=psiDeg*W.DEG;d.mode=mode;d.st='fly';d.rpm=0.55;d.onGround=false;return S;}
function run(S,inp,sec,until){let t=0;const ev=[];while(t<sec){stepGame(S,inp,H_FIX);t+=H_FIX;for(const e of S.events)ev.push(e);S.events.length=0;if(until&&until(S,ev))break;}return {t,ev};}

console.log('— 撞校舍 —');
// 從操場往北飛向孝悌樓的南面（航向 90°＝北）。先沿著這條線找牆在哪。
const WX=4,WY=14;let wallZ=null,wallTag='';
for(let z=10;z>-80;z-=0.05){if(meshHit(WX,WY+DR,z,DR,N)>0){wallZ=z;wallTag=MESH.tag;break;}}
console.log(`  x=${WX}、高 ${WY} m 這條線往北，第一個碰到的是「${wallTag}」，在 z=${wallZ===null?'—':f(wallZ,2)}`);
ok(wallZ!==null&&wallZ<-36&&wallTag==='校舍','往北會碰到孝悌樓（標成「校舍」）');
{const S=air(WX,WY,wallZ+8,90,'normal');const r=run(S,{lx:0,ly:0,rx:0,ry:0.3,brake:false},12);const d=S.d;
 console.log(`  慢慢飛過去（約 ${f(MODES.normal.vh*0.3,1)} m/s）：擦撞 ${r.ev.filter(e=>e==='hit').length} 次（${d.why}），摔機 ${S.crashes} 次，最後停在 z=${f(d.z,2)}（牆在 ${f(wallZ,2)}），高度 ${f(d.y,1)}`);
 ok(r.ev.includes('hit')&&d.why==='校舍','慢速撞牆＝擦撞，原因寫「校舍」');
 ok(S.crashes===0&&d.st==='fly','慢速撞牆不會摔機，還在飛');
 ok(d.z>wallZ-0.05,'被牆擋住，沒有穿進校舍');}
{const S=air(WX,WY,wallZ+45,90,'sport');let vmax=0,zmin=9e9;
 const r=run(S,{lx:0,ly:0,rx:0,ry:1,brake:false},9,(S,ev)=>{vmax=Math.max(vmax,Math.hypot(S.d.vx,S.d.vz));zmin=Math.min(zmin,S.d.z);return S.d.st==='down';});const d=S.d;
 console.log(`  運動檔全速衝過去：最快 ${f(vmax,1)} m/s，事件 ${[...new Set(r.ev)].join('、')}，原因「${d.why}」，最北到 z=${f(zmin,2)}，最後掉在 (${f(d.x,1)}, ${f(d.y,2)}, ${f(d.z,1)})`);
 ok(vmax>CRASH_V&&r.ev.includes('crash')&&d.why==='撞到校舍',`超過 ${CRASH_V} m/s 撞牆＝摔機，原因寫「撞到校舍」`);
 ok(zmin>wallZ-0.3,'全速也沒有穿牆');
 ok(d.st==='down'&&d.y<WY-1&&d.y>=0,'摔機後往下掉、停在下面的面上（屋簷、陽台或地面）');}
{// 自由落體等級的速度也不能穿過屋頂：從屋頂上方 1 m 以 30 m/s 往下
 const rx=20,rz=-58,roof=meshTop(rx,60,rz);const S=air(rx,roof+1,rz,0);S.d.vy=-30;const r=run(S,ZERO,1.5,S=>S.d.st==='down');const d=S.d;
 console.log(`  孝悌樓屋頂（高 ${f(roof,2)} m）上方 1 m 以 30 m/s 往下砸：原因「${d.why}」，停在高度 ${f(d.y,2)}`);
 ok(d.st==='down'&&d.why==='重摔'&&Math.abs(d.y-roof)<0.3,'高速砸屋頂＝重摔，停在屋頂上，沒有穿過去');}

console.log('— 屋頂降落、再起飛 —');
{const rx=20,rz=-58,roof=meshTop(rx,60,rz);const S=air(rx,roof+4,rz,0);command(S,'tl');
 const r=run(S,ZERO,30,S=>S.d.st==='idle');const d=S.d;
 console.log(`  在孝悌樓屋頂上方 4 m 按降落：${f(r.t,1)} 秒後狀態 ${d.st}，高度 ${f(d.y,2)}（屋頂 ${f(roof,2)}），離地顯示 ${f(d.agl,2)} m，摔機 ${S.crashes} 次`);
 ok(d.st==='idle'&&Math.abs(d.y-roof)<0.05&&S.crashes===0,'降在屋頂上，自己停槳，沒有摔');
 ok(roof>15,'那個屋頂真的在高處（超過 15 m）');
 command(S,'tl');const r2=run(S,ZERO,6,S=>S.d.st==='fly');
 console.log(`  再按起飛：${f(r2.t,1)} 秒後狀態 ${S.d.st}，高度 ${f(S.d.y,2)}`);
 ok(S.d.st==='fly'&&S.d.y>roof+0.9,'從屋頂再起飛，離屋頂約 1.2 m 懸停');
 // 從屋頂返航
 command(S,'rth');const r3=run(S,ZERO,120,S=>S.d.st==='idle');const d3=S.d;
 console.log(`  從屋頂按返航：${f(r3.t,1)} 秒後狀態 ${d3.st}，落點離坪心 ${f(Math.hypot(d3.x,d3.z))} m、高度 ${f(d3.y,2)}，擦撞 ${r3.ev.filter(e=>e==='hit').length} 次、摔機 ${S.crashes} 次`);
 ok(d3.st==='idle'&&Math.hypot(d3.x,d3.z)<W.PAD_R&&Math.abs(d3.y-HOME_Y)<0.05,'返航回到操場中央的停機坪');
 ok(!r3.ev.includes('hit')&&S.crashes===0,'返航途中沒有碰到任何東西');}
{// 從校園最遠的幾個角落、低空返航（先垂直升到 30 m 再飛回來）。位置都避開光圈正下方：垂直爬升會撞到圈框，那是光圈不是校舍。
 const spots=[[72,15,-20,'東側校舍上面'],[-68,22,-62,'活動中心上面'],[-30,14,40,'校門上空'],[84,16,-56,'校園東北角'],[-60,19,-14,'平靜樓上面']];
 for(const [x,y,z,name] of spots){const c=clearance(x,y,z);ok(c.d>1&&GATES.every(g=>Math.hypot(g.x-x,g.z-z)>4),`${name}這個起點是空的、頭上沒有光圈（離最近的「${c.tag}」 ${f(c.d,1)} m）`);const S=air(x,y,z,0);command(S,'rth');let ymax=0;const r=run(S,ZERO,150,S=>{ymax=Math.max(ymax,S.d.y);return S.d.st==='idle';});const d=S.d;
   console.log(`  ${name} (${x}, ${y}, ${z})（離最近的東西 ${f(c.d,1)} m）返航：${f(r.t,1)} 秒，最高 ${f(ymax,1)} m，落點離坪心 ${f(Math.hypot(d.x,d.z))} m，擦撞 ${r.ev.filter(e=>e==='hit').length}、摔機 ${S.crashes}`);
   ok(d.st==='idle'&&Math.hypot(d.x,d.z)<W.PAD_R&&S.crashes===0&&!r.ev.includes('hit'),`${name}返航成功、沒有碰撞`);}}

console.log('— 樹和其他 —');
{let n=0,bad=0;for(const t of SCH.trees){const x=t[1]+MESH.ox,z=MESH.oz-t[2],top=meshTop(x,80,z);n++;if(!(top>2))bad++;}
 console.log(`  樹 ${n} 棵：正上方往下量得到樹頂的有 ${n-bad} 棵`);ok(bad===0,'每棵樹都撞得到（樹頂高於 2 m）');
 const t=SCH.trees[0],x=t[1]+MESH.ox,z=MESH.oz-t[2],top=meshTop(x,80,z),c=clearance(x,top*0.7,z);
 console.log(`  第一棵樹（${f(x,1)}, ${f(z,1)}）樹頂 ${f(top,1)} m；樹中間那一點離最近的東西 ${f(c.d,2)} m，是「${c.tag}」`);
 ok(c.tag==='樹'&&c.d<1.5,'樹冠裡面量到的是「樹」');}
{const S=air(0,40,0,0);const r=run(S,{lx:0,ly:0,rx:0,ry:1,brake:false},40);const d=S.d,rr=Math.hypot(d.x,d.z);
 console.log(`  在 40 m 高一路往東推 40 秒：最後在 (${f(d.x,1)}, ${f(d.y,1)}, ${f(d.z,1)})，離原點 ${f(rr,1)} m，擦撞 ${r.ev.filter(e=>e==='hit').length} 次，摔機 ${S.crashes} 次`);
 ok(rr<=WORLD_R+0.01&&rr>WORLD_R-2&&r.ev.includes('fence'),`飛到 ${WORLD_R} m 的邊界就被擋住`);ok(S.crashes===0,'高空沒有東西可撞');}
{const S=air(0,3,0,0);const r=run(S,{lx:0,ly:0,rx:0,ry:1,brake:false},12,S=>S.d.st==='down');const d=S.d;
 console.log(`  從操場中央貼地 3 m 全速往東推：${f(r.t,1)} 秒後${d.st==='down'?'摔機（'+d.why+'）':'還在飛'}，位置 (${f(d.x,1)}, ${f(d.y,1)}, ${f(d.z,1)})`);
 ok(d.st==='down'&&d.x>30&&d.y>=-0.001,'低空全速會撞上操場東邊的東西而摔機，不會穿過去也不會掉到地面以下');}

console.log(fail?`\n有 ${fail} 項沒過`:'\n全部通過');
process.exit(fail?1:0);
