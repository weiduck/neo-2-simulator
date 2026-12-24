
// ================= 05 解壓後備：瀏覽器沒有 DecompressionStream（或它丟錯）時，用這支解開校舍資料 =================
// 照 RFC 1951（deflate）和 RFC 1952（gzip）自己寫的，沒有用別人的程式。z 是整包 gzip 的 Uint8Array，回傳解開的 Uint8Array；
// 資料不對（截斷、長度或 CRC 不合）就丟錯。寫成函式宣告，遊戲.html 前面那段才叫得到。
function gunzip(z){
  const bad=()=>{throw new Error('校園模型的壓縮資料壞了，請重新下載頁面');},end=z.length-8;
  if(end<10||z[0]!==31||z[1]!==139||z[2]!==8)bad();
  const u32=i=>(z[i]|z[i+1]<<8|z[i+2]<<16|z[i+3]<<24)>>>0,fl=z[3];
  let p=10,bb=0,bn=0,n=0;                                         // p 讀到第幾個位元組、bb／bn 還沒用的位元、n 寫了幾個
  if(fl&4)p+=2+(z[p]|z[p+1]<<8);                                  // 檔頭的選用欄位：額外資料、檔名、註解、檔頭 CRC
  for(const f of [8,16])if(fl&f){while(p<end&&z[p])p++;p++;}
  if(fl&2)p+=2;
  const size=u32(end+4);if(size>end*1032)bad();                   // deflate 最多壓 1032 倍，超過就是壞資料，不要去要那麼大的記憶體
  const out=new Uint8Array(size);
  const bits=k=>{while(bn<k){if(p>=end)bad();bb|=z[p++]<<bn;bn+=8;}const v=bb&(1<<k)-1;bb>>>=k;bn-=k;return v;};
  // 霍夫曼表：c[長度]＝那個長度有幾個碼，s＝照碼的順序排好的符號
  const table=L=>{const c=new Uint16Array(16),o=new Uint16Array(17),s=new Uint16Array(L.length);
    for(const l of L)c[l]++;c[0]=0;for(let i=1;i<16;i++)o[i+1]=o[i]+c[i];
    L.forEach((l,i)=>{if(l)s[o[l]++]=i;});return {c,s};};
  const sym=t=>{let code=0,first=0,at=0;for(let l=1;l<16;l++){code|=bits(1);const c=t.c[l];
    if(code-c<first)return t.s[at+code-first];at+=c;first=first+c<<1;code<<=1;}return bad();};
  const ORD=[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
  let last=0;
  while(!last){last=bits(1);const type=bits(2);
    if(type===3)bad();
    if(type===0){                                                 // 沒壓縮的區塊：對齊到整個位元組，長度＋反相長度，後面照抄
      bb=bn=0;const len=z[p]|z[p+1]<<8,inv=z[p+2]|z[p+3]<<8;p+=4;
      if((len^inv)!==65535||p+len>end||n+len>size)bad();
      out.set(z.subarray(p,p+len),n);p+=len;n+=len;continue;}
    let lt,dt;
    if(type===1){const L=[];for(let i=0;i<288;i++)L.push(i<144?8:i<256?9:i<280?7:8);lt=table(L);dt=table(Array(30).fill(5));}
    else{const nl=bits(5)+257,nd=bits(5)+1,nc=bits(4)+4,C=Array(19).fill(0),L=[];
      for(let i=0;i<nc;i++)C[ORD[i]]=bits(3);
      const ct=table(C);
      while(L.length<nl+nd){const s=sym(ct);if(s<16){L.push(s);continue;}
        if(s===16&&!L.length)bad();
        const v=s===16?L[L.length-1]:0;for(let r=s===16?3+bits(2):s===17?3+bits(3):11+bits(7);r--;)L.push(v);}
      if(L.length>nl+nd)bad();
      lt=table(L.slice(0,nl));dt=table(L.slice(nl));}
    for(;;){const s=sym(lt);
      if(s<256){if(n>=size)bad();out[n++]=s;continue;}
      if(s===256)break;if(s>285)bad();
      let e=s<265||s===285?0:s-261>>2,len=s===285?258:s<265?s-254:(4+(s-261&3)<<e)+3;len+=bits(e);
      const d=sym(dt);if(d>29)bad();e=d<4?0:(d>>1)-1;
      const far=(d<4?d:2+(d&1)<<e)+1+bits(e);
      if(far>n||n+len>size)bad();
      while(len--){out[n]=out[n-far];n++;}}}
  let crc=-1;for(let i=0;i<n;i++){crc^=out[i];for(let k=8;k--;)crc=crc>>>1^(crc&1?0xEDB88320:0);}
  if(n!==size||(~crc>>>0)!==u32(end))bad();
  return out;
}
