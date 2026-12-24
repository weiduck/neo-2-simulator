// ================= 30 基礎：three.js、畫面、燈光、天空、輸入 =================
const $=id=>document.getElementById(id);
const QS=new URLSearchParams(location.search),local=QS.get('local')==='1';
// three.js：先用同一個資料夾裡的那一份（不用連網）；沒有的話再連 CDN
const THREE_CDN='https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';
let THREE;try{THREE=await import(QS.get('cdn')==='1'?THREE_CDN:'./three.module.min.js');}catch(_){THREE=await import(THREE_CDN);}
const V3=THREE.Vector3,M4=THREE.Matrix4;
const canvas=$('c');
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:QS.has('shot'),logarithmicDepthBuffer:IS_SCHOOL});
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.0;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
const scene=new THREE.Scene();
const cam=new THREE.PerspectiveCamera(60,1,0.08,7000);
let VW=1,VH=1;
function resize(){VW=Math.max(1,window.innerWidth);VH=Math.max(1,window.innerHeight);renderer.setSize(VW,VH,false);cam.aspect=VW/VH;cam.updateProjectionMatrix();}
window.addEventListener('resize',resize);resize();

// ---- 太陽、天光 ----
const SUN_DIR=new V3(0.50,0.62,0.42).normalize();
const C_ZEN=new THREE.Color(0.11,0.33,0.76),C_HOR=new THREE.Color(0.66,0.81,0.93);
scene.fog=new THREE.Fog(C_HOR,260,3800);
const sun=new THREE.DirectionalLight(0xfff1d8,2.9);
sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
{const c=sun.shadow.camera;c.left=-38;c.right=38;c.top=38;c.bottom=-38;c.near=10;c.far=260;sun.shadow.bias=-0.0005;sun.shadow.normalBias=0.06;}
// 校園地圖：陰影一次蓋住整個校園、固定不動（校舍很大，跟著飛機移動的小範圍陰影會看到影子突然冒出來）
if(IS_SCHOOL){const c=sun.shadow.camera,n=Math.min(matchMedia('(pointer:coarse)').matches?2048:4096,renderer.capabilities.maxTextureSize);
  c.left=-150;c.right=150;c.top=150;c.bottom=-150;c.near=120;c.far=600;sun.shadow.mapSize.set(n,n);sun.shadow.bias=-0.0007;sun.shadow.normalBias=0.07;
  sun.target.position.set(10,0,-20);sun.position.copy(sun.target.position).addScaledVector(SUN_DIR,350);sun.target.updateMatrixWorld();}
scene.add(sun,sun.target);
scene.add(new THREE.HemisphereLight(0xc4dcff,0x4a6b3a,0.75));

// ---- 天空（漸層＋太陽＋雲） ----
const skyMat=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,depthTest:false,fog:false,
  uniforms:{uSun:{value:SUN_DIR},uHor:{value:C_HOR},uZen:{value:C_ZEN},uTime:{value:0}},
  vertexShader:`varying vec3 vDir;void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`uniform vec3 uSun,uHor,uZen;uniform float uTime;varying vec3 vDir;
  float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
  float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
  float fbm(vec2 p){return .5*noise(p)+.25*noise(p*2.03+3.1)+.125*noise(p*4.1+1.7)+.0625*noise(p*8.2+9.4);}
  void main(){vec3 d=normalize(vDir);float t=clamp(d.y,0.,1.);vec3 col=mix(uHor,uZen,pow(t,.5));
    float sd=max(dot(d,uSun),0.);col+=vec3(1.,.9,.72)*(pow(sd,1400.)*14.+pow(sd,40.)*.22+pow(sd,6.)*.10);
    if(d.y>.015){vec2 p=d.xz/(d.y+.14)*1.25+vec2(uTime*.004,uTime*.0015);float n=fbm(p);
      float c=smoothstep(.50,.74,n)*smoothstep(.015,.16,d.y);vec3 cc=mix(vec3(.80,.86,.93),vec3(1.),smoothstep(.55,.85,n+sd*.2));col=mix(col,cc,c*.9);}
    if(d.y<0.)col=mix(uHor,vec3(.30,.42,.30),smoothstep(0.,-.10,d.y));
    gl_FragColor=vec4(col,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`});
const sky=new THREE.Mesh(new THREE.SphereGeometry(6000,48,24),skyMat);
sky.frustumCulled=false;sky.renderOrder=-10;scene.add(sky);
// 用同一片天空做環境反射（鏡頭玻璃、水面才有反光）
{const es=new THREE.Scene();es.add(new THREE.Mesh(sky.geometry,skyMat));
 const pm=new THREE.PMREMGenerator(renderer);scene.environment=pm.fromScene(es,0,1,20000).texture;scene.environmentIntensity=0.8;pm.dispose();}

// ---- 鍵盤、滑鼠 ----
const kbDown={};
window.addEventListener('keydown',e=>{
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault();
  if(e.metaKey||e.ctrlKey||e.altKey)return;
  if(!e.repeat){kbDown[e.code]=true;onKey(e.code);}});
window.addEventListener('keyup',e=>{kbDown[e.code]=false;});
window.addEventListener('blur',()=>{for(const k in kbDown)kbDown[k]=false;});
// 滑鼠／手指在畫面上拖曳轉鏡頭，滾輪拉遠近
const drag={on:false,id:-1,x:0,y:0,dx:0,dy:0,wheel:0,t:-9,x0:0,y0:0,mv:0,t0:0,tap:null};   // tap＝剛剛在畫面上點了一下的位置（按下到放開移動不到 6 px、不到 0.45 秒；拖曳轉鏡頭不算）
canvas.addEventListener('pointerdown',e=>{if(drag.on)return;drag.on=true;drag.id=e.pointerId;drag.x=drag.x0=e.clientX;drag.y=drag.y0=e.clientY;drag.mv=0;drag.t0=performance.now();try{canvas.setPointerCapture(e.pointerId);}catch(_){}});
canvas.addEventListener('pointermove',e=>{if(!drag.on||e.pointerId!==drag.id)return;drag.dx+=e.clientX-drag.x;drag.dy+=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;drag.mv=Math.max(drag.mv,Math.hypot(drag.x-drag.x0,drag.y-drag.y0));});
const endDrag=e=>{if(e.pointerId===drag.id){drag.on=false;drag.id=-1;if(e.type==='pointerup'&&drag.mv<6&&performance.now()-drag.t0<450)drag.tap=[e.clientX,e.clientY];}};
canvas.addEventListener('pointerup',endDrag);canvas.addEventListener('pointercancel',endDrag);
canvas.addEventListener('wheel',e=>{e.preventDefault();drag.wheel+=e.deltaY;},{passive:false});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
