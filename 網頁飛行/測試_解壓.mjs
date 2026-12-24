// node 測試_解壓.mjs ：後備解壓（src/05_解壓.js）和「選哪張地圖」的判斷。要先跑過 打包.py，用的是 成品/index.html 裡實際的程式和資料
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
let fail=0;const ok=(c,m)=>{console.log((c?'  ✓ ':'  ✗ ')+m);if(!c)fail++;};
const html=fs.readFileSync(path.join(here,'成品/index.html'),'utf8'),src=fs.readFileSync(path.join(here,'src/05_解壓.js'),'utf8');
const phys=fs.readFileSync(path.join(here,'src/10_物理.js'),'utf8');
const Z=html.match(/SCH_Z="([A-Za-z0-9+/=]+)"/)[1],load=html.match(/let SCH_D=null;[\s\S]*?\n(?=\/\/ =)/)[0];
const gunzip=new Function(src+'\nreturn gunzip;')();
const same=(z,want)=>Buffer.from(gunzip(new Uint8Array(z))).equals(want);
const throws=z=>{try{gunzip(new Uint8Array(z));return false;}catch(e){return /壓縮資料壞了/.test(e.message);}};

console.log('— 後備解壓 —');
ok(html.includes(src)&&html.includes(phys),'成品裡的解壓和物理程式就是 src/ 這一版（有重新打包）');
ok(Buffer.byteLength(src)<=6144,`後備程式 ${Buffer.byteLength(src)} 位元組，不到 6 KB`);
{const z=Buffer.from(Z,'base64'),want=zlib.gunzipSync(z),t=performance.now(),got=gunzip(new Uint8Array(z)),ms=performance.now()-t;
 ok(Buffer.from(got).equals(want),`實際的校舍資料：${z.length} → ${got.length} 位元組，和 zlib.gunzipSync 完全相同（${ms.toFixed(0)} ms）`);}
{// 一包裡放三種區塊：三段各自壓，前兩段用 SYNC_FLUSH 收尾（對齊到整個位元組）就能直接接起來
 const text='內湖國小校園 飛行 '.repeat(40),A=Buffer.from('stored '+text),B=Buffer.from('fixed '+text),C=Buffer.from(Array.from({length:3000},(_,i)=>(i*i%97).toString(36)).join(' '));
 const F=zlib.constants,a=zlib.deflateRawSync(A,{level:0,finishFlush:F.Z_SYNC_FLUSH}),b=zlib.deflateRawSync(B,{strategy:F.Z_FIXED,finishFlush:F.Z_SYNC_FLUSH}),c=zlib.deflateRawSync(C);
 const kind=x=>x[0]>>1&3;ok(kind(a)===0&&kind(b)===1&&kind(c)===2,'小樣本確實是 stored、fixed、dynamic 三種區塊');
 const all=Buffer.concat([A,B,C]),g=zlib.gzipSync(all),z=Buffer.concat([g.subarray(0,10),a,b,c,g.subarray(-8)]);
 ok(zlib.gunzipSync(z).equals(all)&&same(z,all),`三種區塊接成一包：${z.length} → ${all.length} 位元組，解對`);
 const h=Buffer.from(z.subarray(0,10));h[3]=4|8|16|2;
 ok(same(Buffer.concat([h,Buffer.from([3,0,1,2,3]),Buffer.from('a.json\0註解\0'),Buffer.from([0,0]),z.subarray(10)]),all),'檔頭帶額外資料、檔名、註解、檔頭 CRC 也讀得過去');
 const bad=Buffer.from(z);bad[z.length-8]^=1;const cut=z.subarray(0,z.length-40),flip=Buffer.from(z);flip[20]^=1;
 ok(throws(bad)&&throws(cut)&&throws(flip)&&throws(Buffer.from('not gzip at all, sorry')),'CRC 不合、截斷、內容改掉、不是 gzip：都會丟錯，不會給錯的資料');}
{let n=0,good=0,seed=7;const rnd=()=>(seed=Math.imul(seed,1103515245)+12345>>>0)/4294967296;
 for(const len of [0,1,2,257,258,259,5000,70000,200000])for(const span of [1,4,60,256])for(const o of [{level:0},{level:1},{level:9},{strategy:zlib.constants.Z_FIXED},{strategy:zlib.constants.Z_HUFFMAN_ONLY},{strategy:zlib.constants.Z_RLE}]){
  const d=Buffer.alloc(len);for(let i=0;i<len;i++)d[i]=i>=32768&&i%50000<9000?d[i-32768]:rnd()*span;
  n++;if(same(zlib.gzipSync(d,o),d))good++;}
 ok(good===n,`各種長度、亂度、壓法 ${good}／${n} 組都解對（含最遠 32768、最長 258 的重複）`);}

console.log('— 選哪張地圖：頁面解壓和物理層要一致 —');
{const Async=Object.getPrototypeOf(async()=>{}).constructor;
 // 跑成品那一段載入程式，後面接 src/ 的解壓和物理層；參數給 undefined 就等於瀏覽器裡沒有這個東西
 const run=(search,map,DS)=>{let used=0;const spy=z=>{used++;return gunzip(z);};
  return new Async('SCH_Z','location','__NEO_MAP','DecompressionStream','gunzip',load+phys+'\nreturn {SCH_D,MAP_ID,SCH,GATES,TREES};')(Z,{search},map,DS,spy).then(r=>({...r,used}));};
 const Real=globalThis.DecompressionStream,Broken=class{constructor(){throw new TypeError('gzip not supported');}};
 const eq=(a,b)=>a instanceof Uint8Array?b instanceof Uint8Array&&Buffer.from(a).equals(Buffer.from(b)):a&&typeof a==='object'?!!b&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>eq(a[k],b[k])):a===b;
 const ref=await run('?map=school',undefined,Real);
 for(const [s,m,want,label] of [['',undefined,'park','沒有 __NEO_MAP、網址沒帶'],['?map=park',undefined,'park','沒有 __NEO_MAP、?map=park'],['?map=SCHOOL',undefined,'park','沒有 __NEO_MAP、?map=SCHOOL（大小寫不同不算）'],
  ['?map=school',undefined,'school','沒有 __NEO_MAP、?map=school'],['?a=1&map=school',undefined,'school','沒有 __NEO_MAP、?a=1&map=school'],['','school','school',"__NEO_MAP='school'、網址沒帶（對話版）"],['?map=park','school','school',"__NEO_MAP='school'、?map=park（對話版固定校園）"],['?map=school','','park',"__NEO_MAP=''、?map=school"]]){
  const r=await run(s,m,Real);ok(r.MAP_ID===want&&(r.SCH_D!==null)===(want==='school')&&r.used===0,`${label} → ${want==='school'?'校園，有解壓':'公園，沒解壓'}`);}
 const none=await run('?map=school',undefined,undefined),broken=await run('?map=school',undefined,Broken);
 ok(ref.used===0&&none.used===1&&eq(ref.SCH_D,none.SCH_D)&&none.MAP_ID==='school','沒有 DecompressionStream：改用後備，解出來的校舍資料一樣');
 ok(broken.used===1&&eq(ref.SCH_D,broken.SCH_D),'DecompressionStream 丟錯：改用後備，解出來的校舍資料一樣');
 ok((await run('',undefined,undefined)).used===0,'舊瀏覽器開公園地圖：完全不碰解壓');}

console.log(fail?`\n有 ${fail} 項沒過`:'\n全部通過');process.exit(fail?1:0);
