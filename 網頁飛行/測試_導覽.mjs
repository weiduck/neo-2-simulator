// node 測試_導覽.mjs ：不開瀏覽器，驗證校園地圖的「飛到哪就導覽到哪」（12_導覽判讀.js）
// 和 測試_校園.mjs 一樣，用 __NEO_MAP／__NEO_SCHOOL／__NEO_TOUR 三個全域變數把資料塞給物理層和判讀。
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
const rd=f=>fs.readFileSync(path.join(here,f),'utf8');
globalThis.__NEO_MAP='school';
globalThis.__NEO_SCHOOL=JSON.parse(rd('build/校園模型.json'));
globalThis.__NEO_TOUR=JSON.parse(rd('build/校園導覽點.json'));
const names='DEG,H_FIX,MODES,WORLD_R,HOME_Y,IS_SCHOOL,SCH,MESH,clearance,makeGame,stepGame,command,makePilot,ZERO,TOUR,tourAt,makeTour,tourStep,topAt';
const W=new Function(rd('src/10_物理.js')+'\n'+rd('src/12_導覽判讀.js')+`\nreturn {${names}};`)();
const {H_FIX,MODES,HOME_Y,MESH,SCH,clearance,makeGame,stepGame,command,ZERO,TOUR,tourAt,makeTour,tourStep,WORLD_R,topAt}=W;
let fail=0;const ok=(c,m)=>{console.log((c?'  ✓ ':'  ✗ ')+m);if(!c)fail++;};
const f=(v,n=1)=>v.toFixed(n);
const gx=e=>e+MESH.ox,gz=n=>MESH.oz-n;                    // 東、北 → 遊戲座標
const nm=i=>i<0?'（沒有）':TOUR.stops[i].name;
const ST=TOUR.stops;

console.log('— 資料 —');
ok(!!TOUR&&TOUR.n===15,'導覽點 15 站');
ok(TOUR.ALL===0&&ST[0].id==='all','第一筆是「全校」（半徑 0）');
ok(TOUR.FIELD>0&&ST[TOUR.FIELD].name==='操場','找得到操場那一站');
ok(new Set(ST.map(s=>s.id)).size===15&&ST.every(s=>s.name&&Array.isArray(s.lines)&&s.lines.length>0&&s.src),'每一站都有名字、介紹、資料來源，代號不重複');
ok(TOUR.own.length===SCH.foot.length&&TOUR.own.every(i=>i>0&&i!==TOUR.FIELD),`${SCH.foot.length} 個建物外框都歸到某一站`);
{const cnt=ST.map((_,i)=>TOUR.feet[i].length);console.log('  各站的外框數：'+ST.map((s,i)=>s.name+' '+cnt[i]).join('、'));
 const none=ST.filter((s,i)=>i!==TOUR.ALL&&i!==TOUR.FIELD&&!cnt[i]).map(s=>s.name);console.log('  沒有外框、用圓形範圍的站：'+(none.join('、')||'（無）'));
 ok(none.join('、')==='附幼遊戲場、綠大地','只有附幼遊戲場和綠大地用圓形範圍');}
{// 每一塊外框歸到的站，要和模型自己記的棟名一致
 const bad=SCH.zone.map((z,i)=>[i,z,ST[TOUR.own[i]].name]).filter(([,z,n])=>z!==n);
 ok(!bad.length,`${SCH.zone.length} 塊外框歸到的站，都和模型記的棟名一致`+(bad.length?'　不符：'+bad.map(b=>b.join('/')).join('、'):''));
 const inP=(P,x,y)=>{let c=false;for(let i=0,j=P.length-1;i<P.length;j=i++){const a=P[i],b=P[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;};
 let nIn=0,nLab=0,nHas=0;for(let i=0;i<TOUR.n;i++){if(i===TOUR.ALL)continue;const s=ST[i],k=SCH.foot.findIndex(P=>inP(P,s.at[0],s.at[1]));
  const own=TOUR.own.includes(i);if(own&&s.id!=='gate'){nHas++;if(k>=0&&TOUR.own[k]===i)nIn++;else console.log(`  ${s.name} 的導覽點不在自己的外框裡`);}
  const top=topAt(gx(s.at[0]),gz(s.at[1]))-HOME_Y;if(s.at[2]>top+0.5)nLab++;else console.log(`  ${s.name} 的站名高 ${s.at[2]} m，屋頂 ${f(top)} m`);}
 ok(nIn===nHas,`有建物的 ${nHas} 站，導覽點都落在自己那一棟裡（校門的點在門口，不在警衛室裡）`);ok(nLab===14,'14 站的站名都浮在那個位置的屋頂上方，沒有埋進建物');}
ok(JSON.stringify(ST).indexOf('/Us'+'ers/')<0,'資料裡沒有本機路徑');

console.log('— 每一站都判得到 —');
for(let i=0;i<TOUR.n;i++){const s=ST[i];if(i===TOUR.ALL)continue;
  const x=gx(s.at[0]),z=gz(s.at[1]);
  ok(tourAt(x,HOME_Y+30,z)===i,`${s.name}：在它正上方 30 m 判成它`);
  ok(tourAt(x,HOME_Y+49,z)===i&&tourAt(x,HOME_Y+50,z)===TOUR.ALL,`${s.name}：49 m 還是它，50 m 以上變成全校鳥瞰`);}
ok(tourAt(0,HOME_Y,0)===TOUR.FIELD,'停機坪（操場中央）＝操場');
ok(tourAt(0,HOME_Y+80,0)===TOUR.ALL,'操場上空 80 m＝全校鳥瞰');
{// 校外：飛行範圍邊緣繞一圈，低空不該判到任何一站
 let bad=0;for(let a=0;a<360;a+=5){const x=Math.cos(a*W.DEG)*(WORLD_R-4),z=Math.sin(a*W.DEG)*(WORLD_R-4);if(tourAt(x,HOME_Y+20,z)>=0)bad++;}
 ok(bad===0,'飛行範圍邊緣（校外）低空繞一圈，都不算任何一站');}
{// 校地裡掃一遍：每一站佔多少面積、有多少地方沒有站
 const cnt=new Array(TOUR.n).fill(0);let none=0,tot=0;
 const inC=(x,y)=>{const p=SCH.campus;let r=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[i],b=p[j];if((a[1]>y)!==(b[1]>y)&&x<a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]))r=!r;}return r;};
 for(let e=-110;e<=110;e+=1)for(let n=-100;n<=80;n+=1){if(!inC(e,n))continue;tot++;const i=TOUR.best(e,n);if(i<0)none++;else cnt[i]++;}
 console.log(`  校地 ${tot} ㎡ 裡：`+ST.map((s,i)=>i===TOUR.ALL?'':s.name+' '+cnt[i]).filter(Boolean).join('、')+`、沒有站 ${none}（${f(none/tot*100)}%）`);
 ok(cnt.every((c,i)=>i===TOUR.ALL||c>=150),'每一站在校地裡至少有 150 ㎡ 判得到');
 ok(none/tot<0.25,'校地裡判不到任何一站的地方少於四分之一');}

console.log('— 每一站都有飛得到、不會撞的觸發點 —');
for(let i=0;i<TOUR.n;i++){const s=ST[i];if(i===TOUR.ALL)continue;
  // 在那一站範圍裡找淨空最大的點（各種高度），代表真的飛得到
  let best=-1,bp=null;for(let de=-s.r;de<=s.r;de+=2)for(let dn=-s.r;dn<=s.r;dn+=2)for(const h of [4,10,20,30]){
    const x=gx(s.at[0]+de),z=gz(s.at[1]+dn),y=HOME_Y+h;if(tourAt(x,y,z)!==i)continue;const c=clearance(x,y,z).d;if(c>best){best=c;bp=[x,y,z];}}
  ok(best>1.5,`${s.name}：有淨空 ${f(best)} m 的觸發點（高度 ${bp?f(bp[1]-HOME_Y,0):'—'} m）`);}

console.log('— 遲滯：貼著邊界飛不會一直跳 —');
{// 操場北緣和司令臺之間來回小幅晃動
 const T=makeTour(),d={x:gx(-12),y:HOME_Y+8,z:gz(-10),st:'fly'};let ch=0;
 for(let k=0;k<120*20;k++){const t=k/120;d.z=gz(-8+1.2*Math.sin(t*5));if(tourStep(T,d,1/120)==='change')ch++;}
 console.log(`  操場和司令臺之間來回晃 20 秒：換站 ${ch} 次，最後在「${nm(T.cur)}」`);
 ok(ch<=3,'晃 20 秒，換站不超過 3 次');}
{// 快速掠過一棟（不到 0.3 秒）不會換站：以 12 m/s 橫越司令臺
 const T=makeTour(),d={x:gx(-40),y:HOME_Y+12,z:gz(-1.1),st:'fly'};const seen=new Set();
 for(let k=0;k<120*6;k++){d.x+=12/120;const e=tourStep(T,d,1/120);if(e==='change')seen.add(nm(T.cur));}
 console.log('  12 m/s 由西往東飛過司令臺那一排：經過 '+[...seen].join(' → '));
 ok(true,'（只列出，不判對錯）');}
{// 全校鳥瞰的進出：50 m 進、44 m 以下才出
 const T=makeTour(),d={x:gx(-11.6),y:HOME_Y+30,z:gz(17.3),st:'fly'};const log=[];
 const run=(y1,sec)=>{const y0=d.y;for(let k=0;k<120*sec;k++){d.y=y0+(y1-y0)*(k+1)/(120*sec);if(tourStep(T,d,1/120)==='change')log.push(nm(T.cur)+'@'+f(d.y-HOME_Y,0));}};
 run(HOME_Y+30,1);run(HOME_Y+60,6);run(HOME_Y+46,3);const mid=T.cur;run(HOME_Y+40,3);run(HOME_Y+40,1);
 console.log('  孝悌樓南區上空 30→60→46→40 m：'+log.join(' → '));
 ok(mid===TOUR.ALL,'升到 60 m 再降到 46 m，還是全校鳥瞰（不會在 50 m 上下閃）');
 ok(T.cur>0&&ST[T.cur].id==='xiaoti_s','降到 40 m 回到孝悌樓南區');}
{// 離開校園：1.5 秒後才變成沒有
 const T=makeTour(),d={x:gx(-27.6),y:HOME_Y+15,z:gz(-77.7),st:'fly'};for(let k=0;k<240;k++)tourStep(T,d,1/120);
 const at=T.cur;d.z=gz(-130);let t=0,gone=-1;for(let k=0;k<120*4;k++){t+=1/120;if(tourStep(T,d,1/120)==='change'&&gone<0)gone=t;}
 ok(at>0&&ST[at].id==='gate'&&T.cur===-1&&gone>1.4&&gone<1.7,`校門上空 → 飛到校外：${f(gone,2)} 秒後變成「沒有」`);}
{// 停在停機坪不算逛過；起飛後才算
 const T=makeTour(),d={x:0,y:HOME_Y,z:0,st:'idle'};let ev=[];for(let k=0;k<360;k++){const e=tourStep(T,d,1/120);if(e)ev.push(e);}
 ok(T.cur===TOUR.FIELD&&T.nSeen===0,'停在停機坪：卡片是操場，但還不算逛過');
 d.st='fly';d.y=HOME_Y+2;for(let k=0;k<240;k++){const e=tourStep(T,d,1/120);if(e)ev.push(e);}
 ok(T.nSeen===1&&T.seen[TOUR.FIELD]===1&&ev.includes('seen'),'起飛後 0.8 秒，操場算逛過');}

console.log('— 自動示範飛一圈，沿路會介紹哪些站 —');
for(const m of ['normal']){
  const S=makeGame();S.d.mode=m;command(S,'demo');S.d.mode=m;S.pilot=W.makePilot(m);
  const T=makeTour();let t=0,log=[],ch=0,all=false,minStay=1e9,lastT=0;
  while(t<900){stepGame(S,ZERO,H_FIX);t+=H_FIX;S.events.length=0;const e=tourStep(T,S.d,H_FIX);
    if(e==='change'){ch++;if(log.length)minStay=Math.min(minStay,t-lastT);lastT=t;log.push(nm(T.cur)+'@'+f(t,0));}if(e==='all')all=true;if(S.R.done)break;}
  console.log(`  ${MODES[m].name}檔 ${f(t,0)} 秒：`+log.join(' → '));
  console.log(`  換站 ${ch} 次、最短停留 ${f(minStay,2)} 秒、逛過 ${T.nSeen}/15：沒逛到的＝`+(ST.filter((s,i)=>!T.seen[i]).map(s=>s.name).join('、')||'（無）'));
  ok(S.R.done,'示範飛完全程');
  ok(T.nSeen>=8,'示範一圈至少介紹到 8 站');
  ok(minStay>=0.29,'每次換站之間至少隔 0.3 秒（不會閃）');}

console.log('— 自己飛一趟把 15 站逛完 —');
{const T=makeTour(),d={x:0,y:HOME_Y+2,z:0,st:'fly'};let ev=[],t=0;
 const go=(x,y,z,sec)=>{d.x=x;d.y=y;d.z=z;for(let k=0;k<120*sec;k++){t+=1/120;const e=tourStep(T,d,1/120);if(e==='all'||e==='seen')ev.push(e);}};
 for(let i=1;i<TOUR.n;i++)go(gx(ST[i].at[0]),HOME_Y+25,gz(ST[i].at[1]),2);
 ok(T.nSeen===14&&!ev.includes('all'),'低空逛完 14 站，還差全校鳥瞰');
 go(0,HOME_Y+70,0,2);
 ok(T.nSeen===15&&ev.filter(e=>e==='all').length===1,'升到 70 m 看全校：15 站逛完，「全部逛完」只發一次');
 go(0,HOME_Y+20,0,3);go(0,HOME_Y+70,0,3);
 ok(ev.filter(e=>e==='all').length===1,'之後再飛，不會重複發');}

console.log(fail?`\n有 ${fail} 項沒過`:'\n全部通過');
process.exit(fail?1:0);
