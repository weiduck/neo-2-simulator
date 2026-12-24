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
const names='DEG,H_FIX,SPEC,MODES,WORLD_R,CEIL,PAD_R,DR,CRASH_V,CRASH_VY,RTH_ALT,POND,GATES,PATH,COL,TREES,terrain,HOME_Y,IS_SCHOOL,MAP_ID,SCH,MESH,meshHit,meshDist,meshTop,floorAt,clearance,schInst,schU8,clamp,makeDrone,stepDrone,startTakeoff,startLand,makeGame,stepGame,command,makePilot,ZERO';
const W=new Function(src+`\nreturn {${names}};`)();
const loadMs=Date.now()-t0;
const {H_FIX,MODES,GATES,PATH,COL,TREES,terrain,HOME_Y,MESH,SCH,meshHit,meshDist,meshTop,clearance,schInst,makeGame,stepGame,command,ZERO,WORLD_R,DR,CRASH_V,RTH_ALT}=W;
let fail=0;const ok=(c,m)=>{console.log((c?'  ✓ ':'  ✗ ')+m);if(!c)fail++;};
const f=(v,n=2)=>v.toFixed(n);
const N={x:0,y:0,z:0};

console.log('— 載入 —');
{let mx=0;for(let k=0;k<MESH.nx*MESH.nz;k++)mx=Math.max(mx,MESH.start[k+1]-MESH.start[k]);
 let top=0;for(let i=0;i<MESH.n;i++)top=Math.max(top,MESH.yhi[i]);
 console.log(`  三角形 ${MESH.n} 個、格網 ${MESH.nx}×${MESH.nz}（每格 ${MESH.c} m，最多 ${mx} 個）、建表 ${loadMs} ms、最高點 ${f(top,1)} m、停機坪高度 ${f(HOME_Y,3)} m、範圍半徑 ${WORLD_R} m`);
 ok(W.IS_SCHOOL&&W.MAP_ID==='school','選到校園地圖');
 ok(MESH.n>20000,'三角形超過 2 萬個（校舍＋樹）');
 ok(loadMs<1500,'建碰撞表不到 1.5 秒');
 ok(HOME_Y>=0&&HOME_Y<0.2,'停機坪在操場表面（高度 0～0.2 m）');
 ok(terrain(30,-40)===0&&terrain(-80,20)===0,'校園當平地（地形高度都是 0）');
 ok(TREES.length===0&&W.POND.R===0,'公園的樹和池塘沒有跑進校園');
 ok(top<RTH_ALT-1,`最高的東西比返航高度 ${RTH_ALT} m 低（返航不會撞到屋頂）`);
 MESH.topAll=top;}

console.log('— 新模型：高度和樓層照資料 —');
{// 高度＝校舍模型專案的開放外框資料（孝悌樓照使用執照和建築師雜誌，其他棟多是參考使用執照的推定值）；樓層＝學校 115 學年度校舍配置圖。這裡寫死，不從模型檔讀
 const inP=(x,y,p)=>{let r=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[i],b=p[j];if((a[1]>y)!==(b[1]>y)&&x<a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]))r=!r;}return r;};
 const wins=[];for(const I of SCH.inst)if(/窗|教室牆/.test(I.p))for(const q of schInst(I))wins.push({e:q.x,n:-q.z,y:q.y});
 console.log(`  窗和教室門窗 ${wins.length} 組、樹 ${SCH.trees.length} 棵、外框 ${SCH.foot.length} 塊`);
 ok(wins.length>800,'窗戶是一扇一扇的（超過 800 組）');
 const seen={};
 for(const [name,h,fl] of [['忠勤樓',12.2,3],['平靜樓',14.61,4],['八角亭',14.61,4],['孝悌樓南區',19.35,5],['孝悌樓北區',19.35,5],['仁民樓',11.2,3],['愛物樓',11.2,3],['信實樓',11.2,3],['義勇樓',14.61,4]]){
  const F=SCH.foot[SCH.zone.indexOf(name)],xs=F.map(p=>p[0]),ys=F.map(p=>p[1]),cnt={};let nAll=0,top=0;
  for(let x=Math.min(...xs)+0.3;x<Math.max(...xs);x+=0.7)for(let y=Math.min(...ys)+0.3;y<Math.max(...ys);y+=0.7)if(inP(x,y,F)){const t=meshTop(x+MESH.ox,1e3,MESH.oz-y),k=f(t);cnt[k]=(cnt[k]||0)+1;nAll++;top=Math.max(top,t);}
  const [mode,n]=Object.entries(cnt).sort((a,b)=>b[1]-a[1])[0];
  // 樓層＝牆邊 1 m 內的窗，窗台高度分成幾群（差 2 m 以上算另一層；屋頂上的突出物不算）
  const ys2=wins.filter(w=>w.y<h-1&&[0,1,2,3,4,5,6,7].some(a=>inP(w.e+Math.cos(a*Math.PI/4),w.n+Math.sin(a*Math.PI/4),F))).map(w=>w.y).sort((a,b)=>a-b);
  let k=0,last=-9;for(const y of ys2){if(y-last>2)k++;last=y;}
  console.log(`  ${name}：最常見的屋頂高 ${mode} m（佔 ${f(n/nAll*100,0)}%，資料 ${h}），最高 ${f(top,1)} m；窗 ${ys2.length} 組、${k} 層（資料 ${fl}）`);
  const sh=Object.entries(cnt).reduce((a,[k,v])=>a+(Math.abs(+k-h)<0.05?v:0),0)/nAll;   // 孝悌樓北區的綠屋頂比樓板高 0.34 m，所以看「這個高度佔多少」，最常見的那個只要求差不到 0.4 m
  ok(sh>0.1&&Math.abs(+mode-h)<0.4,`${name}：屋頂高度和資料一致（${h} m 佔 ${f(sh*100,0)}%）`);ok(k===fl,`${name}：窗戶排成 ${fl} 層`);}
}

console.log('— 新模型：材質、零件、外框 —');
{const used=new Set(),noP=[],noT=[];for(const p of SCH.parts)used.add(p.m);
 for(const I of SCH.inst){const M=SCH.pmesh[I.p];if(!M){noP.push(I.p);continue;}for(const p of M.parts)used.add(p.m);}
 for(const t of SCH.trees)if(!SCH.tmesh[t[0]])noT.push(t[0]);for(const n in SCH.tmesh)for(const p of SCH.tmesh[n])used.add(p.m);
 const miss=[...used].filter(m=>m!=='碰撞'&&!SCH.mats[m]);
 ok(!miss.length&&!noP.length&&!noT.length,`用到的 ${used.size-(used.has('碰撞')?1:0)} 種材質、零件、樹形都有定義（畫面不會退回預設色或漏畫）${[...miss,...noP,...noT].join('、')}`);
 ok(['樹葉_3','樹幹淺','綠磁磚','米褐磁磚','屋頂淺灰','屋頂深灰'].every(m=>used.has(m)&&SCH.mats[m].c.length===3&&SCH.mats[m].c.every(v=>v>=0&&v<=1)),'新的六種材質都有用到、都有顏色');
 // 用成品旁邊那份 three.js，把 40_世界.js 的校園那一段真的跑一遍（畫布和圖檔用假的；不碰 WebGL），數實際會畫的三角形
 const tp=path.join(here,'成品/three.module.min.js');
 if(!fs.existsSync(tp))console.log('  （沒有 three.module.min.js，跳過場景檢查）');
 else{globalThis.self??=globalThis;const THREE=await import('file://'+tp),w=fs.readFileSync(path.join(here,'src/40_世界.js'),'utf8'),seg=w.slice(w.indexOf('\nif(IS_SCHOOL){')+1);
  const g2={measureText:t=>({width:t.length*80}),fillText(){}},doc={createElement:()=>({width:0,height:0,getContext:()=>g2})},scene=new THREE.Scene();
  class Img{async decode(){}}
  const Async=Object.getPrototypeOf(async()=>{}).constructor;
  await new Async('THREE','scene','renderer','document','Image','SCH_MAP','SCH','MESH','IS_SCHOOL','schInst','schU8',seg)(THREE,scene,{capabilities:{getMaxAnisotropy:()=>8}},doc,Img,JSON.parse(fs.readFileSync(path.join(here,'build/校園底圖.json'),'utf8')),SCH,MESH,true,schInst,W.schU8);
  let tris=0,bad=0,glass=0,nan=0;const seen=new Set();
  scene.traverse(o=>{if(!o.isMesh)return;const m=o.material;if(!m||Array.isArray(m)){bad++;return;}if(!m.isMeshStandardMaterial)return;tris+=o.geometry.index.count/3*(o.isInstancedMesh?o.count:1);seen.add(m);
   if(m.transparent)glass++;if(m.color.r===1&&m.color.g===1&&m.color.b===1)bad++;if(o.isInstancedMesh&&!o.instanceMatrix.array.every(Number.isFinite))nan++;});
  const drawn=[...used].filter(m=>m!=='碰撞').length;
  console.log(`  場景實際會畫 ${tris} 個三角形、${seen.size} 種材質（資料裡 ${drawn} 種）、半透明網格 ${glass} 個`);
  ok(bad===0&&nan===0&&seen.size===drawn,'場景裡每個網格都拿到自己的材質，沒有退回預設的白色、沒有壞掉的擺放');
  ok(tris===SCH.stat['三角形'],`場景的三角形數和模型說明一致（${SCH.stat['三角形']}），沒有漏畫`);}
 const g=SCH.foot[SCH.zone.indexOf('校門')],cx=g.reduce((a,p)=>a+p[0],0)/g.length+MESH.ox,cz=MESH.oz-g.reduce((a,p)=>a+p[1],0)/g.length;
 let tag='';for(let x=cx-8;x<cx+8;x+=0.05)if(meshHit(x,1.55,cz,DR,N)>0){tag=MESH.tag;break;}
 ok(tag==='校園設施',`撞到紅磚警衛室寫「校園設施」，不是「圍牆」（得到「${tag}」）`);}

console.log('— 八角亭川堂 —');
{// 通道中線（東、北）：從操場那一側進去，穿過川堂，從校門那一側出來
 const L=[[-49,-41.2],[-60,-43.3],[-65,-48],[-66.8,-49.4]],pts=[];
 for(let i=0;i+1<L.length;i++){const a=L[i],b=L[i+1],n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/0.05);for(let k=0;k<=n;k++)pts.push([a[0]+(b[0]-a[0])*k/n+MESH.ox,MESH.oz-a[1]-(b[1]-a[1])*k/n]);}
 const at=h=>{let hits=0,mn=9;for(const [x,z] of pts){if(meshHit(x,h+DR,z,DR,N)>0)hits++;mn=Math.min(mn,meshDist(x,h+DR,z,3));}return {hits,mn};};
 const lo=at(1.6);console.log(`  離地 1.6 m 沿通道中線 ${pts.length} 點：碰到 ${lo.hits} 點，離兩側最近 ${f(lo.mn)} m`);
 ok(lo.hits===0&&lo.mn>0.5,'川堂離地 1.6 m 的通道中線從頭到尾不碰撞');
 const up=[5.3,9,12.7].map(h=>at(h).hits);ok(up.every(n=>n>0),`同一條線在 2、3、4 樓的高度都會撞到牆（碰到 ${up.join('、')} 點）`);
 const cxz=[-60+MESH.ox,MESH.oz+43.3];let ceil=0;for(let y=1.6;y<8;y+=0.02)if(meshHit(cxz[0],y,cxz[1],DR,N)>0){ceil=y;break;}
 ok(ceil>2.5&&ceil<4,`川堂中間往上飛會被天花板擋住（高 ${f(ceil)} m）`);
 let w=false;for(let e=-64;e>-72;e-=0.05)if(meshHit(e+MESH.ox,1.7,MESH.oz+40.5,DR,N)>0){w=true;break;}ok(w,'川堂往西側是實牆，會擋住');
 // 真的飛一趟：從操場側平飛穿到校門側
 const S=makeGame();S.noLowRth=true;const d=S.d;d.x=pts[0][0];d.z=pts[0][1];d.y=1.6;d.st='fly';d.rpm=0.55;d.onGround=false;d.mode='normal';d.psi=Math.PI;
 let i=1,t=0,hit=0;while(t<60&&i<L.length){const tx=L[i][0]+MESH.ox,tz=MESH.oz-L[i][1],dx=tx-d.x,dz=tz-d.z,q=Math.hypot(dx,dz);if(q<0.4){i++;continue;}
  const v=Math.min(0.25,q*0.1+0.05),c=Math.cos(d.psi),s=Math.sin(d.psi),vx=dx/q*v,vz=dz/q*v;stepGame(S,{lx:0,ly:0,rx:vx*s+vz*c,ry:vx*c-vz*s,brake:false},H_FIX);t+=H_FIX;for(const e of S.events)if(e==='hit'||e==='crash')hit++;S.events.length=0;}
 ok(i===L.length&&hit===0,`飛機實際穿過川堂：${f(t,1)} 秒、擦撞 ${hit} 次`);}

console.log('— 成品頁面 —');
{const fp=path.join(here,'成品/index.html');
 if(!fs.existsSync(fp))console.log('  （還沒打包，跳過）');
 else{const html=fs.readFileSync(fp,'utf8'),m=html.match(/SCH_Z="([A-Za-z0-9+/=]+)"/),code=html.match(/let SCH_D=null;[\s\S]*?\n(?=\/\/ =)/),pick=html.match(/\nfunction mapPick\(\)\{.*\}\n/);
  // 直接跑頁面裡那一段解壓程式，解出來的每一個數字都要和 build/校園模型.json 一樣
  const load=q=>new (Object.getPrototypeOf(async()=>{}).constructor)('SCH_Z','location','__NEO_MAP','gunzip',code[0]+pick[0]+'return SCH_D;')(m[1],{search:q},undefined,()=>{throw new Error('這裡不該用到後備解壓');});   // 後備解壓在 測試_解壓.mjs
  const same=(a,b)=>b instanceof Uint8Array?typeof a==='string'&&Buffer.from(b).equals(Buffer.from(a,'base64')):a&&typeof a==='object'?!!b&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>same(a[k],b[k])):a===b;
  ok(!!m&&!!code&&!!pick,'頁面裡有壓縮的校舍模型和解壓程式');
  const got=await load('?map=school');
  ok(same(SCH,got),'頁面解開的校舍模型和 build/校園模型.json 一模一樣');
  ok(await load('')===null&&await load('?map=park')===null,'公園地圖不解壓校舍模型');
  ok(html.length>0&&fs.statSync(fp).size<=2000000,`成品不超過 2,000,000 位元組（${fs.statSync(fp).size}）`);}}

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
 // 牆不是正東西向，頂著牆會往旁邊滑一點：拿「停下來那個 x」的牆面來比（樹冠不算牆）
 let wz=null;for(let z=wallZ+2;z>-80;z-=0.01){if(meshHit(d.x,d.y+DR,z,DR,N)>0&&MESH.tag==='校舍'){wz=z;break;}}
 console.log(`  停下來的 x=${f(d.x,2)}，那裡的牆在 z=${wz===null?'—':f(wz,2)}`);
 ok(wz!==null&&d.z>wz-0.05,'被牆擋住，沒有穿進校舍');}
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
 const spots=[[72,15,-20,'東側校舍上面'],[-68,22,-62,'忠勤樓上面'],[-30,14,40,'校門上空'],[84,16,-56,'校園東北角'],[-60,19,-14,'平靜樓上面']];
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
{const S=air(0,3,-24,0);const r=run(S,{lx:0,ly:0,rx:0,ry:1,brake:false},12,S=>S.d.st==='down');const d=S.d;
 console.log(`  從操場北側貼地 3 m 全速往東推：${f(r.t,1)} 秒後${d.st==='down'?'摔機（'+d.why+'）':'還在飛'}，位置 (${f(d.x,1)}, ${f(d.y,1)}, ${f(d.z,1)})`);
 ok(d.st==='down'&&d.x>30&&d.y>=-0.001,'低空全速會撞上操場東邊的東西而摔機，不會穿過去也不會掉到地面以下');}

console.log('— 用遙控器、用體感在校園裡飛 —');
// 直接拿 src/ 裡讀輸入的原始碼來跑（60 的 rcFeed／readInput、67 的 bodyFeed、70 的 rcStep），只把畫面、聲音換成空的。
// 遙控器從「回覆封包」開始走（15 拆包 → 60 → 70 推桿起飛），體感從「骨架關鍵點」開始走（66 判讀 → 67 → 60），都接到同一份物理。
{const rd=n=>fs.readFileSync(path.join(here,n),'utf8'),cut=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);if(i<0||j<0)throw new Error('原始碼裡找不到：'+(i<0?a:b));return s.slice(i,j);};
 const ui=rd('src/60_介面.js'),mainJs=rd('src/70_主程式.js'),bodyJs=rd('src/67_體感.js'),skelJs=cut(rd('測試_體感.mjs'),'function skel(','\nconst AIR=');
 const code=rd('src/15_遙控器封包.js')+rd('src/66_體感判讀.js')+cut(ui,'const touch={','const SH=')+cut(ui,'let padOK=','// ---- 按鈕 ----')+cut(mainJs,'const RTH_HOLD=','// ---- 主迴圈')+cut(bodyJs,'function bodyFeed(','function bodyTick(')
  +'const ASP=16/9,D=Math.PI/180;'+skelJs+'\nreturn {RC,U,BD,readInput,rcStep,rcFeed,bodyFeed,skel,makeRcLink,dumlPack};';
 const rig=()=>{const S=makeGame();S.noLowRth=true;const clk={t:1000},log=[],el={style:{},className:'',innerHTML:''};
  const flush=()=>{for(const e of S.events)log.push(e);S.events.length=0;},onKey=k=>{if(k==='KeyT')command(S,'tl');};
  const BD={on:false,B:null,n:0,pe:1};
  const X=new Function('S','BD','clamp','command','handleEvents','onKey','performance','location','navigator','kbDown','$','toast','beep','wsUi','bodyDraw','started','helpOn','finOn','begin','EventSource',code)
   (S,BD,W.clamp,command,flush,onKey,{now:()=>clk.t},{hostname:''},{},{},()=>el,()=>{},()=>{},()=>{},()=>{},true,false,false,()=>{},undefined);
  let nan=0;const tick=dt=>{clk.t+=dt*1000;X.readInput(dt);X.rcStep(dt);for(let k=0;k<Math.round(dt/H_FIX);k++){stepGame(S,X.U,H_FIX);flush();}
   const d=S.d;if(![d.x,d.y,d.z,d.vx,d.vy,d.vz,d.psi,d.p,d.r,d.batt,X.U.lx,X.U.ly,X.U.rx,X.U.ry].every(v=>v===undefined||Number.isFinite(v)))nan++;};
  return {S,X,BD,log,tick,nan:()=>nan};};
 // 起飛 → 升到 14 m → 機頭轉向北 → 往孝悌樓推 → 撞到牆以後再頂 4 秒。stick(想做的動作) 由兩種輸入各自實作
 const mission=(R,act,label)=>{const {S}=R,d=S.d;let t=0,took=0,hitT=-1,why='',ph=0,zmin=9;
  while(t<120){let w={};
   if(d.st==='idle'&&!took)w={up:1};else if(d.st!=='fly')w={};
   else{if(!took)took=t;const err=Math.atan2(Math.sin(Math.PI/2-d.psi),Math.cos(Math.PI/2-d.psi));
    if(ph===0){if(d.y<14)w={up:1};else ph=1;}
    if(ph===1){if(Math.abs(err)>0.12)w=err>0?{left:1}:{right:1};else ph=2;}
    if(ph===2)w={fwd:1};}
   act(R,w);t+=0.05;zmin=Math.min(zmin,d.z);
   if(hitT<0&&R.log.includes('hit')){hitT=t;why=d.why;}if(hitT>0&&t>hitT+4)break;if(S.crashes)break;}
  let wz=null;for(let z=d.z+6;z>-80;z-=0.01)if(meshHit(d.x,d.y+DR,z,DR,N)>0&&MESH.tag==='校舍'){wz=z;break;}
  console.log(`  ${label}：${f(took,1)} 秒離地，飛 ${f(t,1)} 秒，撞到「${why}」後再頂 4 秒停在 (${f(d.x,1)}, ${f(d.y,1)}, ${f(d.z,2)})，那裡的牆在 z=${wz===null?'—':f(wz,2)}，摔機 ${S.crashes} 次、不是數字的格數 ${R.nan()}`);
  ok(took>0&&d.y>10,label+'：起得來、升得上去');ok(hitT>0&&why==='校舍'&&S.crashes===0,label+'：朝孝悌樓飛會撞到「校舍」，輕撞不摔機');
  ok(wz!==null&&d.z>wz-0.05,label+'：頂著牆推也穿不過去');ok(R.nan()===0,label+'：全程數值正常，沒有 NaN');};
 {const R=rig(),L=R.X.makeRcLink({keys:true,rth:-1});
  const act=(R,w)=>{const raw=[1024,1024,1024,1024,1024,1024,1024,1024],set=(i,v)=>raw[i]=Math.round(1024+v*660);   // 順序 rh rv lv lh cam
   if(w.up)set(2,1);if(w.left)set(3,-0.35);if(w.right)set(3,0.35);if(w.fwd)set(1,0.55);
   const p=new Uint8Array(27);raw.forEach((v,i)=>{p[2+3*i]=v&255;p[3+3*i]=v>>8;});
   const now=(R.t=(R.t||10)+0.05);L.rx(R.X.dumlPack(0x06,0x0a,0x34eb,0x80,0x06,0x01,p),now);R.X.rcFeed(L.msg(now));R.tick(0.05);};
  for(let i=0;i<4;i++)act(R,{});mission(R,act,'遙控器');}
 {const R=rig();R.BD.on=true;R.BD.B=new Function(rd('src/66_體感判讀.js')+'\nreturn makeBody();')();
  const act=(R,w)=>{R.X.bodyFeed(R.X.skel(w.up?{eL:75,eR:75}:w.left?{eL:-24,eR:24}:w.right?{eL:24,eR:-24}:w.fwd?{squat:0.3}:{}),16/9,0.05);R.tick(0.05);};
  for(let i=0;i<30;i++)act(R,{});ok(!!R.BD.B.cal,'體感：打平站好 1.5 秒，校正完成');mission(R,act,'體感');}}

console.log(fail?`\n有 ${fail} 項沒過`:'\n全部通過');
process.exit(fail?1:0);
