// node 測試_點選飛行.mjs ：不開瀏覽器，驗證校園地圖的「點哪一站，飛機就自動飛過去」（12_導覽判讀.js 的 stepGoto、tourPick；指令在 10_物理.js）
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
const rd=f=>fs.readFileSync(path.join(here,f),'utf8');
globalThis.__NEO_MAP='school';
globalThis.__NEO_SCHOOL=JSON.parse(rd('build/校園模型.json'));
globalThis.__NEO_TOUR=JSON.parse(rd('build/校園導覽點.json'));
const names='DEG,H_FIX,MODES,WORLD_R,HOME_Y,CEIL,MESH,clearance,makeGame,stepGame,command,ZERO,TOUR,tourAt,makeTour,tourStep,gotoSpot,lineOk,tourPick,topAt,GO_H,GO_PAD';
const W=new Function(rd('src/10_物理.js')+'\n'+rd('src/12_導覽判讀.js')+`\nreturn {${names}};`)();
const {H_FIX,HOME_Y,CEIL,MESH,clearance,makeGame,stepGame,command,ZERO,TOUR,tourAt,makeTour,tourStep,gotoSpot,lineOk,tourPick,topAt,GO_H,GO_PAD}=W;
let fail=0;const ok=(c,m)=>{console.log((c?'  ✓ ':'  ✗ ')+m);if(!c)fail++;};
const f=(v,n=1)=>v.toFixed(n);
const ST=TOUR.stops,IDS=ST.map((_,i)=>i).filter(i=>i!==TOUR.ALL);
const stick=o=>Object.assign({lx:0,ly:0,rx:0,ry:0,brake:false},o);

// 跑到自動飛行結束（或超過 maxSec）；記下事件、離障礙物最近多少（只算平飛和最後升降那兩段；一開始原地往上升那一段，旁邊有什麼是玩家自己飛過去的，不算；離地 3 m 以下也不算，那是剛從停機坪起飛）
function fly(S,maxSec,T){
  const ev=[];let t=0,minC=1e9,tag='',top=-1e9;
  while(t<maxSec){stepGame(S,ZERO,H_FIX);t+=H_FIX;if(T)tourStep(T,S.d,H_FIX);
    if(S.events.length)ev.push(...S.events.splice(0));
    const d=S.d;top=Math.max(top,d.y);
    if(d.st==='fly'&&S.auto==='goto'&&S.goto.ph>=1&&d.y-HOME_Y>3&&Math.round(t/H_FIX)%6===0){const c=clearance(d.x,d.y,d.z);if(c.d<minC){minC=c.d;tag=c.tag;}}
    if(S.auto!=='goto')break;}
  return {ev,t,minC,tag,top};}
const bad=ev=>ev.filter(e=>e==='hit'||e==='crash'||e==='water'||e==='goto-stuck'||e==='goto-off'||e==='fence'||e==='ceiling');

console.log('— 要停的位置 —');
for(const i of IDS){const p=gotoSpot(i),c=clearance(p.x,p.y,p.z);
  ok(tourAt(p.x,p.y,p.z)===i&&c.d>=GO_H-0.01&&p.y-HOME_Y<TOUR.HIGH-6,`${ST[i].name}：停在離地 ${f(p.y-HOME_Y)} m，判成這一站，離最近的東西 ${f(c.d)} m（${c.tag}）`);}

console.log('— 從停機坪（還沒起飛）點每一站 —');
for(const i of IDS){const S=makeGame(),T=makeTour();command(S,'goto:'+i);
  const on=S.events.includes('goto-on');const r=fly(S,150,T),d=S.d,Q=S.goto;
  ok(on&&r.ev.includes('takeoff')&&r.ev.includes('goto-done')&&!bad(r.ev).length&&S.auto===null&&d.st==='fly'
    &&tourAt(d.x,d.y,d.z)===i&&Math.hypot(d.x-Q.x,d.z-Q.z)<0.8&&Math.abs(d.y-Q.y)<0.3&&r.minC>(i===TOUR.FIELD?2.5:3),      // 操場那一站就在停機坪正上方，飛手本來就站在 2.9 m 外
   
    `${ST[i].name}：${f(r.t)} 秒到，最高飛到 ${f(r.top-HOME_Y)} m，沿路離障礙物最近 ${f(r.minC)} m（${r.tag}）${bad(r.ev).length?'　事件：'+bad(r.ev).join(','):''}`);
  // 到了以後再懸停 2 秒：導覽卡應該是這一站，而且算逛過
  for(let k=0;k<240;k++){stepGame(S,ZERO,H_FIX);tourStep(T,S.d,H_FIX);}
  if(!(T.cur===i&&T.seen[i]))ok(false,`${ST[i].name}：到了以後導覽卡不是這一站（現在 ${T.cur}）`);}

console.log('— 不落地，一站接一站（每一站到下一站、再反著飛回來） —');
for(const order of[IDS,[...IDS].reverse(),[4,12,7,14,5,10,1,9,13,6,3,11,8,2]]){
  const S=makeGame();let minC=1e9,tag='',tot=0,evs=[],okAll=true;
  for(const i of order){command(S,'goto:'+i);S.events.length=0;const r=fly(S,150);tot+=r.t;evs.push(...bad(r.ev));if(r.minC<minC){minC=r.minC;tag=ST[i].name+'／'+r.tag;}
    const d=S.d;if(!r.ev.includes('goto-done')||tourAt(d.x,d.y,d.z)!==i)okAll=false;}
  ok(okAll&&!evs.length&&minC>3,`${order.map(i=>ST[i].name).slice(0,3).join('→')}…共 ${order.length} 站：全部到得了，${f(tot)} 秒，離障礙物最近 ${f(minC)} m（${tag}）${evs.length?'　事件：'+evs.join(','):''}`);}

console.log('— 各種起始狀況 —');
{// 運動檔全速往前衝的時候點
 const S=makeGame();command(S,'tl');for(let k=0;k<120*4;k++)stepGame(S,ZERO,H_FIX);command(S,'mode:sport');
 for(let k=0;k<120*3;k++)stepGame(S,stick({ly:1,ry:1}),H_FIX);const v0=Math.hypot(S.d.vx,S.d.vz);
 const i=ST.findIndex(s=>s.id==='green');command(S,'goto:'+i);S.events.length=0;
 for(let k=0;k<60;k++)stepGame(S,stick({ry:1}),H_FIX);                    // 點的當下搖桿還推著：不算取消
 ok(S.auto==='goto','點的當下搖桿還推著，不會馬上被自己取消');
 const r=fly(S,150),d=S.d;
 ok(v0>8&&r.ev.includes('goto-done')&&!bad(r.ev).length&&tourAt(d.x,d.y,d.z)===i&&r.minC>2,`運動檔時速 ${f(v0)} m/s 往前衝的時候點「綠大地」：${f(r.t)} 秒到，離障礙物最近 ${f(r.minC)} m`);}
{// 在 100 m 高空點：邊飛邊降
 const S=makeGame();command(S,'tl');for(let k=0;k<120*4;k++)stepGame(S,ZERO,H_FIX);
 for(let k=0;k<120*40&&S.d.y-HOME_Y<100;k++)stepGame(S,stick({ly:1}),H_FIX);for(let k=0;k<120;k++)stepGame(S,ZERO,H_FIX);
 const i=ST.findIndex(s=>s.id==='octagon'),y0=S.d.y;command(S,'goto:'+i);S.events.length=0;const r=fly(S,150),d=S.d;
 ok(y0-HOME_Y>95&&r.top<=y0+0.5&&r.ev.includes('goto-done')&&!bad(r.ev).length&&tourAt(d.x,d.y,d.z)===i,`在 ${f(y0-HOME_Y)} m 高空點「八角亭」：不再往上升，${f(r.t)} 秒到，停在 ${f(d.y-HOME_Y)} m`);}
{// 平穩檔：自動換成普通檔（和自動返航一樣）
 const S=makeGame();command(S,'mode:cine');command(S,'goto:'+IDS[3]);ok(S.d.mode==='normal'&&S.auto==='goto','平穩檔點了會換成普通檔');}
{// 降落到一半點：取消降落改飛過去
 const S=makeGame();command(S,'tl');for(let k=0;k<120*5;k++)stepGame(S,stick({ly:1}),H_FIX);command(S,'tl');for(let k=0;k<60;k++)stepGame(S,ZERO,H_FIX);
 const was=S.d.st;command(S,'goto:'+IDS[1]);S.events.length=0;const r=fly(S,150);
 ok(was==='land'&&r.ev.includes('goto-done')&&!bad(r.ev).length,'自動降落到一半點：取消降落，飛過去');}
{// 已經在那一站上空：只調高度
 const S=makeGame(),i=ST.findIndex(s=>s.id==='field');command(S,'tl');for(let k=0;k<120*6;k++)stepGame(S,stick({ly:1}),H_FIX);for(let k=0;k<120;k++)stepGame(S,ZERO,H_FIX);
 command(S,'goto:'+i);S.events.length=0;const r=fly(S,60),d=S.d;
 ok(r.ev.includes('goto-done')&&Math.abs(d.y-S.goto.y)<0.3&&Math.hypot(d.x,d.z)<1,`已經在操場上空點「操場」：只調高度（${f(r.t)} 秒）`);}

console.log('— 取消 —');
{const S=makeGame();command(S,'goto:'+IDS[5]);for(let k=0;k<120*8;k++)stepGame(S,ZERO,H_FIX);S.events.length=0;
 stepGame(S,stick({rx:0.6}),H_FIX);ok(S.auto===null&&S.events.includes('goto-off'),'飛到一半動搖桿：取消，換玩家飛');}
{const S=makeGame();command(S,'goto:'+IDS[5]);for(let k=0;k<120*8;k++)stepGame(S,ZERO,H_FIX);S.events.length=0;
 stepGame(S,stick({brake:true}),H_FIX);ok(S.auto===null&&S.events.includes('goto-off'),'按煞車：取消');}
{const S=makeGame();command(S,'goto:'+IDS[5]);for(let k=0;k<120*8;k++)stepGame(S,ZERO,H_FIX);S.events.length=0;
 command(S,'goto');ok(S.auto===null&&S.events.includes('goto-off'),"command('goto')：取消（體感「先放下再打平」用的）");}
{const S=makeGame();command(S,'goto:'+IDS[5]);for(let k=0;k<120*8;k++)stepGame(S,ZERO,H_FIX);
 command(S,'goto:'+IDS[8]);ok(S.auto==='goto'&&S.goto.i===IDS[8],'飛到一半再點別棟：改飛新的');
 command(S,'rth');ok(S.auto==='rth','飛到一半按返航：改成返航');}
{const S=makeGame();command(S,'goto:'+IDS[5]);for(let k=0;k<120*8;k++)stepGame(S,ZERO,H_FIX);
 command(S,'tl');ok(S.auto===null&&S.d.st==='land','飛到一半按起降鍵：取消，開始降落');}
{const S=makeGame();command(S,'goto:'+IDS[5]);for(let k=0;k<120*8;k++)stepGame(S,ZERO,H_FIX);
 command(S,'reset');ok(S.auto===null&&S.d.st==='idle','飛到一半按重來：取消，回停機坪');}
{const S=makeGame();command(S,'goto:'+TOUR.ALL);const a=S.auto;command(S,'goto:99');command(S,'goto:abc');
 ok(a===null&&S.auto===null&&S.d.st==='idle','「全校鳥瞰」和不存在的站序號：不理');}
{const S=makeGame();S.d.st='down';command(S,'goto:'+IDS[2]);ok(S.auto===null,'摔機躺在地上的時候點：不理');}
{// 被擋住：把目標硬改到忠勤樓裡面、高度改成離地 8 m，飛過去會頂到牆 → 幾秒後自己放棄，不會一直頂著
 const S=makeGame(),i=ST.findIndex(s=>s.id==='zhongqin');command(S,'goto:'+i);for(let k=0;k<120*5;k++)stepGame(S,ZERO,H_FIX);
 const Q=S.goto;Q.ph=1;Q.yc=HOME_Y+8;Q.y=HOME_Y+8;S.events.length=0;const r=fly(S,90);
 ok(r.ev.includes('hit')&&r.ev.includes('goto-stuck')&&S.auto===null&&!r.ev.includes('crash'),`硬叫它用 8 m 的高度飛進忠勤樓：頂到牆，${f(r.t)} 秒後自己放棄（沒有摔機）`);}
{// 把目標改到地面以下：落地之後不會自己再起飛、一直重複
 const S=makeGame();command(S,'goto:'+IDS[1]);for(let k=0;k<120*5;k++)stepGame(S,ZERO,H_FIX);
 const Q=S.goto;Q.ph=2;Q.x=S.d.x;Q.z=S.d.z;Q.y=HOME_Y-5;const r=fly(S,60);for(let k=0;k<120*5;k++)stepGame(S,ZERO,H_FIX);
 ok(S.auto===null&&S.d.st!=='takeoff'&&S.d.st!=='spool',`硬叫它降到地面以下：${f(r.t)} 秒後結束（${S.d.st}），不會自己再起飛`);}
{// 規劃要快：最遠的一趟（八角亭 → 附幼遊戲場）算高度花多久
 const a=gotoSpot(ST.findIndex(s=>s.id==='octagon')),b=gotoSpot(ST.findIndex(s=>s.id==='kids'));const t0=performance.now();let y=b.y,n=0;
 for(let r=0;r<20;r++){y=b.y;while(y<CEIL-5&&!lineOk(a.x,a.z,b.x,b.z,y)){y+=1;n++;}}const ms=(performance.now()-t0)/20;
 ok(ms<40,`八角亭→附幼遊戲場（${f(Math.hypot(b.x-a.x,b.z-a.z))} m）：要飛 ${f(y-HOME_Y)} m 高，算一次 ${f(ms,2)} 毫秒`);}

console.log('— 畫面上點一下，算哪一站 —');
{// 從操場上空 110 m 往每一站的導覽點看過去（60 m 的話，附幼遊戲場和綠大地會被前面那棟的屋頂擋住，那是正常的）
 let miss=[];for(const i of IDS){const s=ST[i],x=s.at[0]+MESH.ox,z=MESH.oz-s.at[1],y=topAt(x,z),o=[0,HOME_Y+110,0],L=Math.hypot(x-o[0],y-o[1],z-o[2]);
   const g=tourPick(o[0],o[1],o[2],(x-o[0])/L,(y-o[1])/L,(z-o[2])/L);if(g!==i)miss.push(s.name+'→'+(g<0?'沒有':ST[g].name));}
 ok(miss.length===0,'從操場上空 110 m 點每一站的導覽點，都選到那一站'+(miss.length?'：'+miss.join('、'):''));}
{// 正上方往下看
 let n=0;for(const i of IDS){const s=ST[i];if(tourPick(s.at[0]+MESH.ox,HOME_Y+45,MESH.oz-s.at[1],0,-1,0)===i)n++;}
 ok(n===IDS.length,'在每一站正上方往下點，都選到那一站');}
{// 站在停機坪旁邊（眼睛高度）往孝悌樓南區的牆面點
 const i=ST.findIndex(s=>s.id==='xiaoti_s'),s=ST[i],x=s.at[0]+MESH.ox,z=MESH.oz-s.at[1],o=[0,HOME_Y+1.6,0],L=Math.hypot(x,8,z);
 ok(tourPick(o[0],o[1],o[2],x/L,(HOME_Y+8-o[1])/L,z/L)===i,'在操場地面往孝悌樓南區的牆面點：選到孝悌樓南區');}
ok(tourPick(0,HOME_Y+20,0,0,1,0)===-1&&tourPick(0,HOME_Y+20,0,0.8,0.6,0)===-1,'點天空：不選任何一站');
ok(tourPick(0,HOME_Y+30,0,0,-1,0)===TOUR.FIELD,'點操場的地面：選到操場');
{const g=ST.findIndex(s=>s.id==='green'),s=ST[g];
 ok(TOUR.near(s.at[0],s.at[1])===g&&IDS.every(i=>TOUR.near(ST[i].at[0],ST[i].at[1])===i),'小地圖：點每一站的位置都選到那一站');
 ok(TOUR.near(140,140)===-1&&TOUR.near(-140,-120)===-1,'小地圖：點校外不選任何一站');}

console.log(fail?`\n有 ${fail} 項沒過`:'\n全部通過');
process.exit(fail?1:0);
