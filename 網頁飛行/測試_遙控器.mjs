// node 測試_遙控器.mjs ：不開瀏覽器，驗證「網頁直接讀遙控器」用的封包、搖桿換算和按鍵判讀（src/15_遙控器封包.js）
// node 測試_遙控器.mjs --真機 /dev/cu.usbmodemXXXX ：再用同一份程式對真的遙控器問 3 秒（只送那兩個「讀」的查詢）。
//   先確認真的無人機是關機的，也先把本機橋接程式和開著遊戲的分頁關掉（同一支遙控器一次只能給一個程式讀）。
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
const src=fs.readFileSync(path.join(here,'src/15_遙控器封包.js'),'utf8');
const names='DJI_VID,RCN3_PID,dumlCrc8,dumlCrc16,dumlPack,dumlSplitter,dumlParse,RC_Q_STICK,RC_Q_BTNS,RC_CH,RC_MAP,rcRaw8,rcAxes,makeRcKeys,makeRcLink';
const W=new Function(src+`\nreturn {${names}};`)();
const {dumlCrc8,dumlCrc16,dumlPack,dumlSplitter,dumlParse,RC_Q_STICK,RC_Q_BTNS,rcRaw8,rcAxes,makeRcKeys,makeRcLink}=W;
let fail=0;const ok=(c,m)=>{console.log((c?'  ✓ ':'  ✗ ')+m);if(!c)fail++;};
const hex=a=>Array.from(a,b=>b.toString(16).padStart(2,'0')).join('');
const unhex=s=>Uint8Array.from(s.replace(/\s+/g,'').match(/../g).map(h=>parseInt(h,16)));
const cat=(...a)=>{const n=a.reduce((s,x)=>s+x.length,0),o=new Uint8Array(n);let i=0;for(const x of a){o.set(x,i);i+=x.length;}return o;};

console.log('— 封包（對照值是 Python 版 遙控器/duml.py 算出來的） —');
ok(hex(RC_Q_STICK)==='550d04330a06eb344006017424','讀搖桿的查詢和 Python 版一字不差：'+hex(RC_Q_STICK));
ok(hex(RC_Q_BTNS)==='550d04330a06ec344006279c50','讀按鍵的查詢和 Python 版一字不差：'+hex(RC_Q_BTNS));
const pl27=Uint8Array.from({length:27},(_,i)=>i);
ok(hex(dumlPack(0x06,0x0a,0x34eb,0x80,0x06,0x01,pl27))==='5528040d060aeb34800601000102030405060708090a0b0c0d0e0f101112131415161718191acb37','帶 27 bytes 內容的封包和 Python 版一字不差');
const real=unhex('55130403060a010020061ea60900005f01f743');           // 2026-12-23 從 RC-N3 聽到的真實封包
ok(dumlCrc8(real,3)===real[3],'真實封包的檔頭檢查碼算得對');
ok(dumlCrc16(real,real.length-2)===(real[17]|(real[18]<<8)),'真實封包的整包檢查碼算得對');
{const sp=dumlSplitter(),fs1=sp(cat(real,real,real.subarray(0,5)));ok(fs1.length===2,'兩包半切出 2 包');
 const fs2=sp(real.subarray(5));ok(fs2.length===1&&hex(fs2[0])===hex(real),'後半段補上後切出第 3 包');
 const p=dumlParse(fs1[0]);ok(p.src===0x06&&p.dst===0x0a&&p.type===0x20&&p.set===0x06&&p.id===0x1e&&p.payload.length===6,'拆出來源、目的、指令和內容');}
{const sp=dumlSplitter();let n=0;const stream=cat(unhex('00ff55'),real,unhex('5555aa'),real,unhex('550d04'),real);
 for(const b of stream)n+=sp(Uint8Array.of(b)).length;ok(n===3,'一次只給 1 byte、中間夾雜訊，還是切出 3 包（得到 '+n+'）');}
{const bad=Uint8Array.from(real);bad[12]^=1;ok(dumlSplitter()(bad).length===0,'內容被改過 1 個位元的封包會被丟掉');}

console.log('— 搖桿換算 —');
{const r=rcRaw8(pl27);ok(r.join()==='770,1541,2312,3083,3854,4625,5396,6167','從回覆內容取出 8 個通道值');
 const ax=(lh,lv,rh,rv,cam)=>rcAxes([rh,rv,lv,lh,cam,1024,1024,1024]);
 const a=ax(1024,1684,364,1354,1044);
 ok(a.lx===0&&a.ly===1&&a.rx===-1&&Math.abs(a.ry-0.485)<0.0011&&a.cam===0,'中心 0、推到底 ±1、推一半 0.485、死區內 0：'+JSON.stringify(a));
 const b=ax(2000,0,1024+20,1024-20,1024+21);ok(b.lx===1&&b.ly===-1&&b.rx===0.0&&b.ry===-0.0+0&&b.cam>0&&b.cam<0.01,'超出行程夾在 ±1；剛出死區是很小的值：'+JSON.stringify(b));}

console.log('— 按鍵判讀（用 RC-N3 實測的樣本） —');
const KEY0=unhex('00 20 00 00 00 70 08 f3 07 7a 08 29 08 5a 07 00 00 10 00 24 00'+' 00'.repeat(24));
const withBits=(base,bits)=>{const b=Uint8Array.from(base);for(const x of bits)b[x>>3]^=1<<(x&7);return b;};
{const K=makeRcKeys(-1);let t=100;const step=(bits,dt)=>{t+=dt;K.feed(withBits(KEY0,bits),t);};
 step([],0);ok(K.rth===-1&&K.down.size===0,'第一包當基準，還沒認鍵');
 for(let i=0;i<60;i++){const b=Uint8Array.from(KEY0);b[5]=0x70+(i%3);b[7]=0xf3-(i%2);b[19]=0x24+(i>30?1:0);t+=1/60;K.feed(b,t);}
 ok(K.rth===-1&&K.down.size===0,'類比量（第 5–14 位元組）和慢慢變的數值（19–20）在跳，不算按鍵');
 // 短按返航鍵：位元 151 亮 0.15 秒；同時第 4 位元組的「按過了」旗標亮了就不回去；放開後位元 144 亮 0.18 秒
 const latch=[4*8+0];
 for(let i=0;i<9;i++)step([151,...latch],1/60);
 ok(K.pressed(t)===false&&K.down.has(151),'還沒認鍵時，按著不算返航鍵');
 step(latch,1/60);
 ok(K.rth===151&&K.learnN===1,'放開的那一刻認到返航鍵＝位元 151（旗標位元沒變回來，不會被認成返航鍵）');
 for(let i=0;i<11;i++)step([144,...latch],1/60);step(latch,1/60);
 ok(K.rth===151&&K.learnN===1,'之後位元 144 亮了又滅，不會改掉已經認到的鍵');
 for(let i=0;i<63;i++)step([151,...latch],1/60);
 ok(K.pressed(t)===true,'按住 1.05 秒：這段時間「返航鍵按著」是真的');
 step(latch,1/60);ok(K.pressed(t)===false,'放開後變回沒按');
 for(let i=0;i<60*7;i++)step(latch,1/60);
 ok(!K.down.has(latch[0])&&K.base[4]===1,'旗標位元亮了 6 秒以上：併進基準，不再當成按著');
 K.forget();ok(K.rth===-1,'忘掉返航鍵');
 for(let i=0;i<8;i++)step([11,...latch],1/60);step(latch,1/60);ok(K.rth===11&&K.learnN===2,'忘掉後，下一顆按下又放開的鍵（位元 11）被認成返航鍵');
 ok(K.pressed(t+1)===false,'資料停了 0.6 秒以上：不算按著');}
{const K=makeRcKeys(151);let t=5;K.feed(KEY0,t);for(let i=0;i<40;i++){t+=0.05;K.feed(withBits(KEY0,i%2?[21*8+3]:[]),t);}
 ok(K.noisy.has(21)&&K.down.size===0&&K.rth===151,'10 秒內變了 30 次的位元組當成類比量，之後不看');
 for(let i=0;i<70*8;i++){t+=1/60;K.feed(withBits(KEY0,[151]),t);}ok(K.pressed(t),'記住的返航鍵按住 9 秒也不會被當成撥桿');}

console.log('— 一條連線（把查詢和回覆接起來） —');
{const stickReply=(raw,seq=0x34eb)=>{const p=new Uint8Array(27);raw.forEach((v,i)=>{p[2+3*i]=v&255;p[3+3*i]=v>>8;});return dumlPack(0x06,0x0a,seq,0x80,0x06,0x01,p);};
 const keyReply=b=>dumlPack(0x06,0x0a,0x34ec,0x80,0x06,0x27,b);
 const L=makeRcLink({keys:true,rth:-1});
 ok(hex(L.query)===hex(RC_Q_STICK)+hex(RC_Q_BTNS),'RC-N3：一次送「讀搖桿＋讀按鍵」兩個查詢');
 ok(hex(makeRcLink({keys:false}).query)===hex(RC_Q_STICK),'其他 DJI 遙控器：只送「讀搖桿」');
 let t=10;const m0=L.msg(t);ok(m0.ok===false&&m0.ly===0,'還沒收到回覆：ok 是 false');
 const all=cat(stickReply([1024,1024,1684,1024,1024,1024,1024,1024]),keyReply(KEY0),real);
 L.rx(all.subarray(0,20),t);L.rx(all.subarray(20),t);
 const m1=L.msg(t);ok(m1.ok&&m1.ly===1&&m1.lx===0&&m1.kb===1&&m1.rth===0&&m1.kl===-1&&L.n===1&&L.nk===1&&L.nx===1,'回覆切成兩段送進來：左桿往上 1、讀得到按鍵、其他封包略過');
 for(let i=0;i<9;i++){t+=1/60;L.rx(cat(stickReply([1024,1024,1024,1024,1024,1024,1024,1024]),keyReply(withBits(KEY0,[151]))),t);}
 t+=1/60;L.rx(cat(stickReply([1024,1024,1024,1024,1024,1024,1024,1024]),keyReply(KEY0)),t);
 const m2=L.msg(t);ok(m2.kl===151&&m2.kn===1&&m2.rth===0,'短按一下：認到返航鍵，認鍵次數 +1');
 t+=1/60;L.rx(keyReply(withBits(KEY0,[151])),t);ok(L.msg(t).rth===1,'再按住：rth 是 1');
 ok(L.msg(t+0.7).ok===false&&L.msg(t+0.7).rth===0&&L.msg(t+0.7).ly===0,'資料停了半秒以上：ok 變 false、搖桿歸零、不算按著');
 const N=makeRcLink({keys:false,rth:151});N.rx(cat(stickReply([364,1024,1024,1024,1024,1024,1024,1024]),keyReply(withBits(KEY0,[151]))),1);
 ok(N.msg(1).rx===-1&&N.msg(1).kb===0&&N.msg(1).rth===0,'沒開按鍵查詢的遙控器：按鍵回覆不看');}

// ---------------- 真機 ----------------
const ai=process.argv.indexOf('--真機');
if(ai>0){
  const dev=process.argv[ai+1],sec=3;
  console.log('— 真機 '+dev+'：只送「讀搖桿」「讀按鍵」兩個查詢，問 '+sec+' 秒 —');
  let fd;
  try{fd=fs.openSync(dev,fs.constants.O_RDWR|fs.constants.O_NOCTTY|fs.constants.O_NONBLOCK);}catch(e){console.log('  ✗ 開不了：'+e.code);process.exit(1);}
  try{execFileSync('/bin/stty',['-f',dev,'raw','-echo','115200']);}catch(e){console.log('  （stty 設定失敗：'+e.message+'）');}
  const L=makeRcLink({keys:true,rth:-1}),now=()=>performance.now()/1000,t0=now(),buf=Buffer.alloc(4096);let sent=0,bytes=0,minRaw=Array(8).fill(9999),maxRaw=Array(8).fill(0);
  const iv=setInterval(()=>{
    try{fs.writeSync(fd,L.query);sent++;}catch(e){if(e.code!=='EAGAIN')console.log('  寫入失敗：'+e.code);}
    for(;;){let n=0;try{n=fs.readSync(fd,buf,0,buf.length,null);}catch(e){if(e.code!=='EAGAIN'&&e.code!=='EOF')console.log('  讀取失敗：'+e.code);break;}
      if(!n)break;bytes+=n;L.rx(Uint8Array.from(buf.subarray(0,n)),now());L.raw.forEach((v,i)=>{minRaw[i]=Math.min(minRaw[i],v);maxRaw[i]=Math.max(maxRaw[i],v);});}
    if(now()-t0>=sec){clearInterval(iv);try{fs.closeSync(fd);}catch(_){}
      const m=L.msg(now());console.log(`  送 ${sent} 次查詢，收到 ${bytes} bytes：搖桿回覆 ${L.n} 包、按鍵回覆 ${L.nk} 包、其他 ${L.nx} 包`);
      console.log('  最後一包：'+JSON.stringify(m));console.log('  各通道最小～最大：'+minRaw.map((v,i)=>v+'～'+maxRaw[i]).join('、'));
      if(L.keys.base)console.log('  按鍵基準：'+hex(L.keys.base).match(/../g).join(' '));
      ok(L.n>=sec*40,'每秒至少 40 包搖桿回覆（實際 '+(L.n/sec).toFixed(1)+'）');ok(L.nk>=sec*40,'每秒至少 40 包按鍵回覆（實際 '+(L.nk/sec).toFixed(1)+'）');
      ok(m.ok&&m.kb===1,'最後一包 ok、讀得到按鍵');
      console.log(fail?`\n有 ${fail} 項沒過`:'\n全部通過');process.exit(fail?1:0);}
  },1000/60);
}else{console.log(fail?`\n有 ${fail} 項沒過`:'\n全部通過');process.exit(fail?1:0);}
