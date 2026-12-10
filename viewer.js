import * as THREE from 'three';
import { OrbitControls } from './vendor/controls/OrbitControls.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { RoomEnvironment } from './vendor/environments/RoomEnvironment.js';

const models = [
  ['manta_full','整机总装','520 × 600 × 344 mm'],
  ['manta_cutaway','右舷纵剖','Y = 0 · 固定光学窗与电控抽屉'],
  ['mod1_hull','耐压干舱','PMMA Ø100 / Ø90 × 380 mm'],
  ['mod2_wet_payload','快拆湿载荷','75 × 25 mm 玻片 · 三组快接'],
  ['mod3_propulsion','翼壳推进','4 × T200 · 闭孔泡棉 1.05 L'],
  ['mod4_electronics','电控通信','4S2P 10 Ah · 6 W 太阳能板'],
  ['integration_lumina','LUMINA 接入仿真','光学隔窗 · 三路快接 · 废液端负压'],
  ['integration_lumotherm','LumoTherm 扩展接入','干舱控制接口 · 外置温控舱 · 供液支路']
];
const $ = id => document.getElementById(id);
const host = $('canvasframe'), message = $('loading'), progress = message.querySelector('progress');
const tabs = [...document.querySelectorAll('[data-model]')];
function failure(text) {
  progress.hidden = true;
  message.firstElementChild.textContent = text;
  message.hidden = false;
}
function start() {
  const renderer = new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.appendChild(renderer.domElement);
  renderer.domElement.setAttribute('aria-label','可拖动的三维模型');
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#eaf0f4');
  const generator = new THREE.PMREMGenerator(renderer);
  const studio = new RoomEnvironment();
  const environment = generator.fromScene(studio,.04);
  scene.environment = environment.texture;
  studio.dispose(); generator.dispose();
  const camera = new THREE.PerspectiveCamera(31,1,.015,80);
  const controls = new OrbitControls(camera,renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor=.09;
  controls.minDistance=.42; controls.maxDistance=11; controls.autoRotateSpeed=.9;
  const sky = new THREE.HemisphereLight(0xffffff,0xcbd9e3,1.0); scene.add(sky);
  const light = new THREE.DirectionalLight(0xfff7ee,2.6);
  light.position.set(3,5,4); light.castShadow=true; light.shadow.mapSize.set(1024,1024);
  Object.assign(light.shadow.camera,{left:-2,right:2,top:2,bottom:-2,near:.5,far:12});
  light.shadow.normalBias=.002;light.shadow.bias=-.0003;scene.add(light);
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(12,12),new THREE.ShadowMaterial({opacity:.13,depthWrite:false}));
  floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;scene.add(floor);
  const loader = new GLTFLoader(), cache=new Map();
  let root=null, current=0, serial=0, size=new THREE.Vector3(), centre=new THREE.Vector3(), wire=false;
  function view(mode) {
    if(!root) return;
    const rays={iso:[.8,.65,1],side:[.02,.05,1],top:[0,1,.001],bottom:[0,-1,.001]};
    if(current===1 && mode==='iso') rays.iso=[.1,.22,1];
    const ray=new THREE.Vector3(...rays[mode]).normalize();
    const up=new THREE.Vector3(0,1,0);
    const right=new THREE.Vector3().crossVectors(up,ray).normalize();
    up.crossVectors(ray,right);
    const tan=Math.tan(THREE.MathUtils.degToRad(camera.fov/2));
    const vertex=new THREE.Vector3();
    let distance=0;
    root.traverse(mesh=>{
      if(!mesh.isMesh) return;
      const positions=mesh.geometry.getAttribute('position');
      for(let i=0;i<positions.count;i++){
        vertex.fromBufferAttribute(positions,i).applyMatrix4(mesh.matrixWorld).sub(centre);
        const span=Math.max(Math.abs(vertex.dot(up))/tan,Math.abs(vertex.dot(right))/(tan*camera.aspect));
        distance=Math.max(distance,vertex.dot(ray)+span);
      }
    });
    controls.reset();
    controls.target.copy(centre); camera.position.copy(centre).addScaledVector(ray,distance*1.09);
    camera.lookAt(centre);controls.update();
  }
  function resize() {
    const {width,height}=host.getBoundingClientRect();renderer.setSize(width,height,false);
    camera.aspect=width/height;camera.updateProjectionMatrix();view($('angle').value);
  }
  new ResizeObserver(resize).observe(host);
  function style() {
    if(!root) return;
    root.traverse(o=>{if(o.isMesh) for(const mat of [].concat(o.material)) mat.wireframe=wire;});
  }
  async function choose(index) {
    const token=++serial;current=index;
    renderer.toneMappingExposure=index>=6 ? .52 : 1.15;
    const [file,name,spec]=models[index];
    $('modelName').textContent=name;$('modelSpec').textContent=spec;
    for(const [i,b] of tabs.entries()) b.setAttribute('aria-pressed',String(i===index));
    delete host.dataset.loaded;
    message.hidden=false;progress.hidden=false;progress.removeAttribute('value');
    message.firstElementChild.textContent='加载模型';$('angle').value='iso';
    try {
      if(!cache.has(file)) {
        const promise=loader.loadAsync('./models/'+file+'.glb',e=>{
          if(token===serial && e.total) progress.value=e.loaded/e.total*100;
        }).then(g=>g.scene);
        cache.set(file,promise);
        promise.catch(()=>cache.delete(file));
      }
      const model=await cache.get(file);
      if(token!==serial) return;
      if(root)scene.remove(root);
      root=model;scene.add(root);
      model.traverse(o=>{if(o.isMesh){o.receiveShadow=true;o.castShadow=![].concat(o.material).some(m=>m.transparent);}});
      const box=new THREE.Box3().setFromObject(model);box.getCenter(centre);box.getSize(size);
      floor.position.y=box.min.y-.006;
      style();resize();renderer.render(scene,camera);
      host.dataset.loaded=file;message.hidden=true;
    } catch {if(token===serial) failure('模型加载失败，点选标签可重试。');}
  }
  tabs.forEach((b,i)=>b.onclick=()=>choose(i));
  $('angle').onchange=e=>view(e.target.value);
  $('wire').onclick=e=>{wire=!wire;e.currentTarget.setAttribute('aria-pressed',String(wire));style();};
  $('spin').onclick=e=>{controls.autoRotate=!controls.autoRotate;e.currentTarget.setAttribute('aria-pressed',String(controls.autoRotate));};
  $('reset').onclick=()=>{$('angle').value='iso';controls.autoRotate=false;$('spin').setAttribute('aria-pressed','false');view('iso');};
  let visible=true;
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;}).observe(host);
  renderer.setAnimationLoop(()=>{if(visible && !document.hidden){controls.update();floor.visible=camera.position.y>floor.position.y;renderer.render(scene,camera);}});
  resize();choose(0);
}
try {start();} catch {failure('此浏览器未能启动 WebGL。可在下方观看模块影像或下载 STEP。');}

