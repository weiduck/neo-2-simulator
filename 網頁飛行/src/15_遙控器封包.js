// ================= 15 遙控器封包：DJI 遙控器的 DUML 封包、搖桿換算、按鍵判讀 =================
// 照 遙控器/duml.py 和 遙控器/遙控器橋接.py 移植成 JavaScript，給「網頁直接讀遙控器」（65_遙控器直連.js）用。
// 這一檔不碰畫面也不碰 USB，node 也能跑（測試_遙控器.mjs）。
// 對遙控器只會送兩種查詢，都是「讀」：0x06/0x01 讀搖桿通道值、0x06/0x27 讀硬體偵測資訊（裡面有按鍵）。不送任何會改設定的指令。
const DJI_VID=0x2ca3,RCN3_PID=0x1020;                      // USB 廠商代碼＝DJI；產品代碼 0x1020＝實測過的 RC-N3
// ---- 檢查碼和組包 ----
function dumlCrc8(a,n){let c=0x77;for(let i=0;i<n;i++){c^=a[i];for(let k=0;k<8;k++)c=c&1?(c>>1)^0x8C:c>>1;}return c;}        // 檔頭：CRC-8/MAXIM 的表，起始值 0x77
function dumlCrc16(a,n){let c=0x3692;for(let i=0;i<n;i++){c^=a[i];for(let k=0;k<8;k++)c=c&1?(c>>1)^0x8408:c>>1;}return c;}   // 整包：多項式 0x8408，起始值 0x3692
function dumlPack(src,dst,seq,type,set,id,payload){
  const pl=payload||[],n=13+pl.length,p=new Uint8Array(n);
  p[0]=0x55;p[1]=n&0xFF;p[2]=(n>>8)|0x04;p[3]=dumlCrc8(p,3);p[4]=src;p[5]=dst;p[6]=seq&0xFF;p[7]=seq>>8;p[8]=type;p[9]=set;p[10]=id;p.set(pl,11);
  const c=dumlCrc16(p,n-2);p[n-2]=c&0xFF;p[n-1]=c>>8;return p;}
// ---- 拆包：序列埠來的資料是一段一段的，一包可能被切成兩段；回傳的函式每餵一段就吐出這段湊齊的完整封包 ----
function dumlSplitter(){
  let buf=new Uint8Array(0);
  return function(chunk){
    let b=chunk;if(buf.length){b=new Uint8Array(buf.length+chunk.length);b.set(buf);b.set(chunk,buf.length);}
    const out=[],n=b.length;let i=0;buf=new Uint8Array(0);
    for(;;){const j=b.indexOf(0x55,i);
      if(j<0)break;
      if(n-j<4){buf=b.slice(j);break;}
      const ln=b[j+1]|((b[j+2]&3)<<8);
      if(ln<13||dumlCrc8(b.subarray(j,j+3),3)!==b[j+3]){i=j+1;continue;}
      if(n-j<ln){buf=b.slice(j);break;}
      if(dumlCrc16(b.subarray(j,j+ln),ln-2)===(b[j+ln-2]|(b[j+ln-1]<<8))){out.push(b.slice(j,j+ln));i=j+ln;}else i=j+1;}
    if(buf.length>8192)buf=new Uint8Array(0);
    return out;};}
function dumlParse(f){return{src:f[4],dst:f[5],seq:f[6]|(f[7]<<8),type:f[8],set:f[9],id:f[10],payload:f.subarray(11,f.length-2)};}
// ---- 兩個查詢（內容固定，和 Python 版一字不差） ----
const RC_Q_STICK=dumlPack(0x0a,0x06,0x34eb,0x40,0x06,0x01);   // 讀搖桿通道值
const RC_Q_BTNS=dumlPack(0x0a,0x06,0x34ec,0x40,0x06,0x27);    // 讀硬體偵測資訊（RC-N3 回 45 bytes，按鍵在裡面）
// ---- 搖桿：回覆內容位移 2,5,8,…,23 各是一個 16 位元數值，中心 1024、行程 ±660 ----
const RC_CH=['rh','rv','lv','lh','cam','c5','c6','c7'];        // 前五個照 RC-N1 的公開逆向結果命名，後三個用途不明
const RC_MAP={lx:['lh',1],ly:['lv',1],rx:['rh',1],ry:['rv',1],cam:['cam',1]};   // DJI 預設「美國手」：左桿＝升降＋轉向，右桿＝前後＋左右
function rcRaw8(pl){const r=[];for(let i=0;i<8;i++)r.push(pl[2+3*i]|(pl[3+3*i]<<8));return r;}
function rcAxes(raw,map){
  map=map||RC_MAP;const out={},DZ=0.03;
  for(const k in map){let x=(raw[RC_CH.indexOf(map[k][0])]-1024)/660*map[k][1];x=x<-1?-1:x>1?1:x;
    x=Math.abs(x)<DZ?0:(x-(x>0?DZ:-DZ))/(1-DZ);out[k]=Math.round(x*1000)/1000;}
  return out;}
// ---- 按鍵：從「硬體偵測資訊」看哪些位元和一開始不一樣 ----
// RC-N3 實測：返航鍵＝第 18 位元組的 0x80（位元 151），按著才亮；第 1–4 位元組是「這顆鍵按過了」的旗標，亮了就不回去。
// 還不認得返航鍵時，第一個「變了又變回來」的位元就記成返航鍵。
const RCK_SKIP=i=>i===0||(i>=5&&i<=14)||i===19||i===20;       // 0＝狀態碼，5–14＝五個類比量，19–20＝會慢慢變的數值
const RCK_MIN=0.01,RCK_ABSORB=6;                              // 至少變這麼久才算按鍵；變了這麼多秒沒回來的當成撥桿或旗標
function makeRcKeys(rth){
  const K={base:null,last:null,t:-1e9,down:new Map(),noisy:new Set(),chg:new Map(),rth:rth>=0?rth:-1,learnN:0};
  K.feed=(b,now)=>{
    K.t=now;
    if(!K.base||b.length!==K.base.length){K.base=Uint8Array.from(b);K.last=Uint8Array.from(b);K.down.clear();return;}
    let same=true;for(let i=0;i<b.length;i++)if(b[i]!==K.last[i]){same=false;break;}
    if(!same){                                               // 一直在變的位元組是類比量，不是按鍵
      for(let i=0;i<b.length;i++){if(b[i]===K.last[i]||RCK_SKIP(i)||K.noisy.has(i))continue;
        let q=K.chg.get(i);if(!q){q=[];K.chg.set(i,q);}q.push(now);while(q.length&&now-q[0]>10)q.shift();
        if(q.length>=30){K.noisy.add(i);for(const bit of [...K.down.keys()])if(bit>>3===i)K.down.delete(bit);}}
      K.last=Uint8Array.from(b);}
    const cur=new Set();
    for(let i=0;i<b.length;i++){if(RCK_SKIP(i)||K.noisy.has(i))continue;const x=b[i]^K.base[i];if(x)for(let k=0;k<8;k++)if(x>>k&1)cur.add(i*8+k);}
    const rel=[];
    for(const bit of cur)if(!K.down.has(bit))K.down.set(bit,now);
    for(const [bit,t0] of [...K.down])if(!cur.has(bit)){K.down.delete(bit);rel.push([bit,now-t0]);}
    for(const [bit,t0] of [...K.down])if(now-t0>RCK_ABSORB&&bit!==K.rth){K.base[bit>>3]^=1<<(bit&7);K.down.delete(bit);}
    if(K.rth<0&&rel.length===1&&rel[0][1]>=RCK_MIN){K.rth=rel[0][0];K.learnN++;}};
  K.alive=now=>now-K.t<0.6;
  K.pressed=now=>K.rth>=0&&K.down.has(K.rth)&&now-K.t<0.6;
  K.forget=()=>{K.rth=-1;};
  return K;}
// ---- 一條連線：把收到的位元組變成遊戲要的那一包（格式和本機橋接程式推給遊戲的一樣） ----
// o.keys＝要不要問按鍵（只對 RC-N3 問）、o.rth＝之前記住的返航鍵位元（沒有就 -1）。時間 now 由呼叫的人給，單位秒。
function makeRcLink(o){
  o=o||{};
  const L={split:dumlSplitter(),keys:makeRcKeys(o.rth),useKeys:!!o.keys,raw:[1024,1024,1024,1024,1024,1024,1024,1024],t:-1e9,n:0,nk:0,nx:0};
  L.query=RC_Q_STICK;
  if(L.useKeys){L.query=new Uint8Array(RC_Q_STICK.length+RC_Q_BTNS.length);L.query.set(RC_Q_STICK);L.query.set(RC_Q_BTNS,RC_Q_STICK.length);}
  L.rx=(chunk,now)=>{let got=0;
    for(const f of L.split(chunk)){const p=dumlParse(f),re=p.set===0x06&&(p.type&0x80);
      if(re&&p.id===0x01&&p.payload.length>=25){L.raw=rcRaw8(p.payload);L.t=now;L.n++;got++;}
      else if(re&&p.id===0x27&&p.payload.length>=16&&L.useKeys){L.keys.feed(p.payload,now);L.nk++;got++;}
      else L.nx++;}
    return got;};
  L.msg=now=>{const ok=now-L.t<0.5,a=rcAxes(L.raw,o.map),k=L.keys;                 // 資料停了半秒就當斷線
    return{lx:ok?a.lx:0,ly:ok?a.ly:0,rx:ok?a.rx:0,ry:ok?a.ry:0,cam:ok?a.cam:0,ok,raw:L.raw,
      kb:L.useKeys&&k.alive(now)?1:0,rth:ok&&k.pressed(now)?1:0,kl:k.rth,kn:k.learnN};};
  return L;}
