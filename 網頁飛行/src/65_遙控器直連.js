// ================= 65 遙控器直連：網頁自己讀 DJI 遙控器（Web Serial；Chrome、Edge 電腦版才有） =================
// 線上版沒有本機的橋接程式，所以讓網頁直接開遙控器的 USB 序列埠：
//   按「連接 DJI 遙控器」（或按 U）→ 瀏覽器跳出清單 → 選遙控器。選過一次瀏覽器會記得，下次開這一頁會自己連上。
// 只送兩種「讀」的查詢（見 15_遙控器封包.js），每秒 60 次；按鍵那一種只對實測過的 RC-N3 送。
// 讀到的值走 60_介面.js 的 rcFeed()，和本機橋接程式推進來的是同一條路，後面的起飛、返航鍵、斷訊返航都共用。
// 同一支遙控器一次只能給一個程式讀：本機橋接程式開著、而且有頁面在用它時，這裡會開不了埠。
const WS={can:false,st:'off',note:'',ui:'',port:null,reader:null,writer:null,link:null,rd:null,timer:0,busy:false,gen:0,t0:0,saved:-1,auto:false,fine:false};
// st：off＝沒連、opening＝正在開、on＝開著而且有回應、quiet＝開著但沒回應、lost＝本來連著後來不見了、err＝開不了
try{WS.can=typeof navigator!=='undefined'&&!!navigator.serial&&typeof navigator.serial.requestPort==='function';}catch(_){}
try{WS.fine=matchMedia('(hover:hover) and (pointer:fine)').matches;}catch(_){}
const WS_SLOT='neo2sim-rc-rth';                                 // 認到的返航鍵記在瀏覽器裡（本機橋接是記在 按鍵.json）
const WS_INTRO='有 DJI RC-N3 遙控器？USB 線接上電腦、遙控器開機，就能拿它飛。<b>先確認真的無人機是關機的</b>（推桿的訊號也會傳給真機）。只在 RC-N3 試過。';
const wsNow=()=>performance.now()/1000;
function wsLoadRth(){try{const v=parseInt(localStorage.getItem(WS_SLOT),10);return v>=0&&v<512?v:-1;}catch(_){return -1;}}
function wsSaveRth(v){try{if(v>=0)localStorage.setItem(WS_SLOT,String(v));else localStorage.removeItem(WS_SLOT);}catch(_){}}
function wsSay(msg,cls){WS.note=msg;if(msg&&document.body.classList.contains('play'))toast(msg.replace(/<[^>]+>/g,''),cls||'',4.5);}

async function wsClose(st,fromRead){
  WS.gen++;clearInterval(WS.timer);WS.timer=0;
  const port=WS.port,reader=WS.reader,writer=WS.writer,rd=WS.rd;WS.port=WS.reader=WS.writer=WS.link=WS.rd=null;
  WS.st=st||'off';if(RC.via==='usb')RC.via='';
  try{if(reader)await reader.cancel();}catch(_){}
  if(rd&&!fromRead){try{await rd;}catch(_){}}                    // 等讀取迴圈把鎖放掉，不然埠關不起來
  try{if(writer)writer.releaseLock();}catch(_){}
  try{if(port)await port.close();}catch(_){}}

async function wsRead(port,L,gen){
  let lost=false,empty=0;
  try{while(port.readable&&gen===WS.gen&&!lost){
      const reader=WS.reader=port.readable.getReader();let got=false;
      try{for(;;){const r=await reader.read();if(r.done)break;const v=r.value;if(!v||!v.length)continue;got=true;
          const now=wsNow();L.rx(v,now);
          if(now-L.t<0.5){RC.via='usb';rcFeed(L.msg(now));}
          if(L.keys.rth!==WS.saved){WS.saved=L.keys.rth;wsSaveRth(WS.saved);}}}
      catch(e){if(!e||e.name==='NetworkError'||e.name==='InvalidStateError')lost=true;}   // 裝置不見了；其他讀取錯誤（溢位之類）換一個 reader 繼續
      finally{try{reader.releaseLock();}catch(_){}}
      empty=got?0:empty+1;if(empty>5)lost=true;}}
  catch(_){lost=true;}
  if(gen===WS.gen){                                             // 不是我們自己關的：線被拔掉，或遙控器關機
    await wsClose('lost',true);wsSay('遙控器斷線了。USB 線接回去會自己重連；沒有的話再按一次「重新連接遙控器」。','warn');}}

async function wsOpen(port,how){                                // how：pick＝使用者剛選的；auto＝之前允許過，自動重連
  const gen=++WS.gen;WS.st='opening';
  let info={};try{info=port.getInfo()||{};}catch(_){}
  try{await port.open({baudRate:115200});}                      // USB 虛擬序列埠，鮑率其實沒作用，照本機橋接寫 115200
  catch(e){if(gen!==WS.gen)return false;WS.st=how==='pick'?'err':'off';
    if(how==='pick')wsSay('開不了這個埠：多半是別的程式正在用遙控器（本機的「開始遙控器飛行」，或另一個開著這個遊戲的分頁）。把那邊關掉再按一次。','warn');
    return false;}
  if(gen!==WS.gen){try{await port.close();}catch(_){}return false;}
  const L=makeRcLink({keys:(info.usbProductId|0)===RCN3_PID,rth:wsLoadRth()});
  WS.port=port;WS.link=L;WS.saved=L.keys.rth;WS.t0=wsNow();WS.busy=false;WS.st='on';WS.note='';
  let writer=null;try{writer=WS.writer=port.writable.getWriter();}catch(_){}
  WS.timer=setInterval(()=>{if(gen!==WS.gen)return;const now=wsNow();
    if(writer&&!WS.busy){WS.busy=true;writer.write(L.query.slice()).then(()=>{WS.busy=false;},()=>{WS.busy=false;});}
    if(document.hidden){WS.t0=now;return;}                      // 分頁在背景時瀏覽器會放慢計時器，這時不判斷「沒回應」
    const quiet=now-Math.max(L.t,WS.t0)>1.5;
    if(quiet&&WS.st==='on'){WS.st='quiet';if(RC.via==='usb')RC.via='';
      wsSay(L.n?'遙控器沒有回應了：確認遙控器還開著。':'接上了，但這個埠沒有回應。遙控器在清單裡可能出現兩個：按「重新連接遙控器」選另一個；也確認遙控器有開機。','warn');}
    else if(!quiet&&WS.st==='quiet'){WS.st='on';WS.note='';}},1000/60);
  WS.rd=wsRead(port,L,gen);
  return true;}

async function wsPick(){                                        // 一定要由按鈕或按鍵觸發：瀏覽器規定要使用者動手才會跳出選裝置的清單
  if(RC.via==='sse'){toast('遙控器已經由本機程式接上了','',2);return;}
  if(!WS.can){toast('這個瀏覽器不能直接讀遙控器：請用 Chrome 或 Edge 電腦版開這一頁','warn',4.5);return;}
  if(WS.st==='opening')return;
  let port;const tAsk=performance.now();
  try{port=await navigator.serial.requestPort({filters:[{usbVendorId:DJI_VID}]});}
  catch(e){const fast=performance.now()-tAsk<300;          // 不到 0.3 秒就被拒絕＝清單根本沒跳出來（內嵌視窗、被擋掉的 iframe）
    if((e&&e.name==='SecurityError')||fast)wsSay('這個視窗跳不出選遙控器的清單：請直接用 Chrome 或 Edge 開遊戲的網址。','warn');
    else if(WS.st!=='on')wsSay('沒有選到遙控器。清單是空的＝電腦沒看到遙控器：確認 USB 線接好、遙控器有開機，再按一次。','');
    return;}
  if(WS.port||WS.st==='on'||WS.st==='quiet')await wsClose('off');
  await wsOpen(port,'pick');}

async function wsAuto(){                                        // 之前允許過的遙控器：一個一個開來問，有回搖桿值的就用它（RC-N3 會出現兩個埠，只有一個會回）
  if(!WS.can||WS.auto||WS.st==='on'||WS.st==='opening'||WS.st==='quiet'||RC.via==='sse')return;
  WS.auto=true;
  try{const ps=await navigator.serial.getPorts();
    for(const p of ps){let i={};try{i=p.getInfo()||{};}catch(_){}
      if(i.usbVendorId!==DJI_VID)continue;
      const note=WS.note,st=WS.st;
      if(!(await wsOpen(p,'auto'))){WS.note=note;if(WS.st==='off')WS.st=st;continue;}
      const L=WS.link,gen=WS.gen;for(let k=0;k<16&&gen===WS.gen&&L.n===0;k++)await new Promise(r=>setTimeout(r,50));
      if(gen!==WS.gen||L.n>0)break;                             // 有回應就是它；或中途使用者自己按了連接
      await wsClose(st);WS.note=note;}}
  catch(_){}
  WS.auto=false;}

function rcForget(){                                            // 忘掉返航鍵，下一顆按下又放開的鍵重新認
  if(RC.via==='usb'&&WS.link){WS.link.keys.forget();WS.saved=-1;wsSaveRth(-1);}
  else if(RC.via==='sse'){try{fetch('rc-forget',{method:'POST'}).catch(()=>{});}catch(_){}}}

function wsUi(){                                                // 開始畫面上那一塊「連接 DJI 遙控器」
  const box=$('wsBox'),no=$('wsNo');if(!box||!no)return;
  const show=WS.can&&RC.via!=='sse'&&!rcLive(),showNo=!WS.can&&WS.fine&&RC.via!=='sse';
  const sig=show+'|'+showNo+'|'+WS.st+'|'+WS.note+'|'+(WS.link?WS.link.n>0:0);if(sig===WS.ui)return;WS.ui=sig;
  no.style.display=showNo?'block':'none';box.style.display=show?'flex':'none';if(!show)return;
  box.className='rc ws'+(WS.note&&WS.st!=='off'?' warn':'');
  $('btnRc').textContent=WS.st==='opening'||(WS.st==='on'&&WS.link&&WS.link.n===0)?'連接中…':WS.st==='off'?'連接 DJI 遙控器':'重新連接遙控器';   // 開了埠、還在等第一包回覆也算連接中
  $('wsMsg').innerHTML=WS.note||WS_INTRO;}

if(WS.can){try{
  navigator.serial.addEventListener('connect',()=>{setTimeout(wsAuto,400);});            // USB 線接回去：自動重連
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&(WS.st==='on'||WS.st==='quiet')){WS.t0=wsNow();if(RC.via==='usb')RC.t=performance.now();}});
  setTimeout(wsAuto,/^(127\.0\.0\.1|localhost)$/.test(location.hostname)?1500:0);       // 本機網址先等一下，讓橋接程式有機會先接上
}catch(_){}}
