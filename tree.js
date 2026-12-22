import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const themes = {
  pink: { gold: 0xff9ebb, red: 0xb03060, star: 0xffc2d1, bg: 0x080307 },
  gold: { gold: 0xffc75e, red: 0xad1724, star: 0xffdd88, bg: 0x080503 },
  blue: { gold: 0x8ecfff, red: 0x2f6fb0, star: 0xcfeaff, bg: 0x02061a },
};
const clamp = THREE.MathUtils.clamp;
const smooth = (x) => {
  x = clamp(x, 0, 1);
  return x * x * (3 - 2 * x);
};
const defaults = Array.from({ length: 6 }, (_, i) => 'assets/photos/0' + (i + 1) + '.jpg');

// 十个三角切面让树顶的星星随灯光变亮，同时保持正面轮廓。
function foldedStar() {
  const vertices = [];
  const tip = (i) => {
    const r = i % 2 ? 0.62 : 1.44,
      angle = Math.PI / 2 + (i * Math.PI) / 5;
    return [r * Math.cos(angle), r * Math.sin(angle), 0];
  };
  for (let i = 0; i < 10; i++) vertices.push(0, 0, 0.56, ...tip(i), ...tip(i + 1));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.computeVertexNormals();
  return geo;
}

export async function startTree({
  theme,
  photos = [],
  onStatus = () => {},
  onMode = () => {},
  onCamera = () => {},
} = {}) {
  const container = document.getElementById('canvas-container');
  const video = document.getElementById('webcam');
  const header = document.querySelector('.top-block');
  const footer = document.querySelector('.upload-wrapper');
  const THEME = themes[theme] || themes.gold;
  const low = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 3;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const CONFIG = {
    colors: { champagneGold: THEME.gold, accentRed: THEME.red, deepGreen: 0x09221a },
    particles: { count: low ? 1000 : 1500, dustCount: low ? 680 : 1480, treeHeight: 24, treeRadius: 8 },
  };
  const scene = new THREE.Scene();
  const mainGroup = new THREE.Group();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1000);
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'default' });
  renderer.toneMapping = THREE.ReinhardToneMapping;
  renderer.toneMappingExposure = 1.65;
  renderer.domElement.style.touchAction = 'none';
  container.appendChild(renderer.domElement);
  scene.add(mainGroup);
  scene.background = new THREE.Color(THEME.bg);
  scene.fog = new THREE.FogExp2(THEME.bg, 0.007);
  const composer = new EffectComposer(renderer);
  const bloom = new UnrealBloomPass(new THREE.Vector2(128, 128), 0.3, 0.42, 0.72);
  const outputPass = new OutputPass();
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(outputPass);
  const particleSystem = [],
    instancedGroups = [],
    frames = [];
  const dummy = new THREE.Object3D(),
    v = new THREE.Vector3();
  const ray = new THREE.Raycaster(),
    ndc = new THREE.Vector2();
  const events = new AbortController();
  const listen = (el, name, fn) => el?.addEventListener(name, fn, { signal: events.signal });
  let starMesh, caneTexture, environment, observer, sky;
  let width = 0,
    height = 0,
    top = 0,
    bottom = 0,
    ratio = 0,
    quality = low ? 0.76 : 1;
  let time = 0,
    previous = 0,
    frameRequest = 0,
    paused = false,
    dead = false;
  let perfStart = 0,
    renderCount = 0,
    fastRuns = 0;
  let mode = 'TREE',
    selected = -1,
    yaw = 0,
    pitch = 0,
    focusDim = 0;
  let intro = !reduced,
    phase = 0;
  const tan = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));

  function layout() {
    if (dead) return;
    width = Math.max(1, container.clientWidth || innerWidth);
    height = Math.max(1, container.clientHeight || innerHeight);
    const limit = low ? 570000 : 1480000;
    ratio = Math.max(
      0.58,
      Math.min(devicePixelRatio || 1, low ? 1.3 : 2, Math.sqrt(limit / (width * height))) * quality
    );
    if (
      renderer.domElement.width !== Math.floor(width * ratio) ||
      renderer.domElement.height !== Math.floor(height * ratio)
    ) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height);
      composer.setPixelRatio(ratio);
      composer.setSize(width, height);
      bloom.setSize(
        Math.max(2, Math.round(width * ratio * 0.71)),
        Math.max(2, Math.round(height * ratio * 0.71))
      );
    }
    top = Math.max(12, (header?.getBoundingClientRect().bottom || 0) + 10);
    bottom = Math.min(height - 12, (footer?.getBoundingClientRect().top || height) - 10);
    if (bottom < top + height * 0.16) {
      top = height * 0.24;
      bottom = height * 0.76;
    }
    const usable = (bottom - top) / height;
    camera.aspect = width / height;
    camera.position.z = Math.max(49, 29.2 / (tan * usable), 20.8 / (tan * camera.aspect));
    camera.updateProjectionMatrix();
    mainGroup.position.y = (0.5 - (top + bottom) / (2 * height)) * camera.position.z * tan - 0.17;
    if (sky) sky.position.z = camera.position.z - 55;
  }

  // 在投影前用同一条三维曲线布置小灯和灯线，转动时能被树上的饰品遮挡。
  let garland,
    bulbs,
    lightsFade = 0;
  function makeGarland() {
    const points = [],
      lamps = [];
    for (let i = 0; i <= 480; i++) {
      const t = i / 480,
        a = t * Math.PI * 9.4;
      const radius = (1 - t) * 8.5 + 0.69;
      const pt = new THREE.Vector3(Math.sin(a) * radius, t * 21.85 - 11.18, Math.cos(a) * radius);
      points.push(pt);
      if (i % 3 === 0) lamps.push(pt);
    }
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [s, alpha] of [
      [0, 1],
      [0.14, 1],
      [0.21, 0.82],
      [0.39, 0.25],
      [0.68, 0.08],
      [1, 0],
    ]) {
      gradient.addColorStop(s, 'rgba(255,255,255,' + alpha + ')');
    }
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    const style = { transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending };
    const lightColor = theme === 'blue' ? 0xdcfaff : 0xffd995;
    garland = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(points),
      new THREE.LineBasicMaterial({ ...style, color: lightColor })
    );
    bulbs = new THREE.Points(
      new THREE.BufferGeometry().setFromPoints(lamps),
      new THREE.PointsMaterial({
        ...style,
        map: new THREE.CanvasTexture(canvas),
        color: lightColor,
        size: 1.62,
      })
    );
    mainGroup.add(garland, bulbs);
  }
  // 点精灵留在远处，照片放大时保持轻微星光。
  function makeSky() {
    const n = low ? 360 : 920,
      xyz = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      xyz[3 * i] = (Math.random() - 0.5) * 102;
      xyz[3 * i + 1] = (Math.random() - 0.5) * 74;
      xyz[3 * i + 2] = -Math.random() * 22 - 14;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(xyz, 3));
    sky = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        color: THEME.star,
        transparent: true,
        opacity: 0.52,
        size: 0.18,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    scene.add(sky);
  }

  class Particle {
    constructor(kind, type, isDust, { baseScale }) {
      this.isDust = isDust;
      const { posTree, posScatter } = calcPositions(isDust);
      this.tree = posTree;
      this.scatter = posScatter;
      this.position = (intro ? posScatter : posTree).clone();
      this.size = baseScale ?? (0.4 + Math.random() * 0.48) * (low ? 1.13 : 1);
      this.seed = Math.random() * Math.PI * 2;
      this.scale = intro ? this.size * 0.28 : isDust ? 0 : this.size;
      this.delay = ((posTree.y + 12) / 24) * 0.42 + Math.random() * 0.24;
    }
    update(dt) {
      const dust = this.isDust,
        scatter = mode !== 'TREE';
      let amount = this.size;
      if (intro) {
        const t = smooth((phase - this.delay) / 1.29);
        this.position.lerpVectors(this.scatter, this.tree, t);
        const arc = (1 - t) * 1.07;
        const x = this.position.x,
          z = this.position.z;
        this.position.x = x * Math.cos(arc) - z * Math.sin(arc);
        this.position.z = z * Math.cos(arc) + x * Math.sin(arc);
        this.scale = amount * (dust ? 0.7 * (1 - t) : 0.28 + 0.72 * t);
      } else {
        const k = reduced ? 1 : 1 - Math.exp(-dt * (scatter ? 3.4 : 3.05));
        this.position.lerp(scatter ? this.scatter : this.tree, k);
        if (dust) amount *= scatter ? 0.68 + 0.35 * Math.sin(time * 3 + this.seed) : 0;
        if (mode === 'FOCUS') amount *= 0.78 * (1 - 0.88 * focusDim);
        this.scale += (amount - this.scale) * (reduced ? 1 : 1 - Math.exp(-dt * 5));
      }
      dummy.position.copy(this.position);
      dummy.rotation.set(this.seed + time * 0.22, this.seed * 3 + time * 0.46, this.seed * 2);
      dummy.scale.setScalar(Math.max(0.0001, this.scale));
      dummy.updateMatrix();
      this.inst.setMatrixAt(this.idx, dummy.matrix);
    }
  }

  function setupLights() {
    scene.add(new THREE.AmbientLight(0xffffff, 0.6));

    const innerLight = new THREE.PointLight(0xffaa00, 2, 20);
    innerLight.position.set(0, 5, 0);
    mainGroup.add(innerLight);

    const spotGold = new THREE.SpotLight(0xffcc66, 1200);
    spotGold.position.set(30, 40, 40);
    spotGold.angle = 0.5;
    spotGold.penumbra = 0.5;
    scene.add(spotGold);

    const spotBlue = new THREE.SpotLight(0x6688ff, 600);
    spotBlue.position.set(-30, 20, -30);
    scene.add(spotBlue);

    const fill = new THREE.DirectionalLight(0xffeebb, 0.8);
    fill.position.set(0, 0, 50);
    scene.add(fill);
  }
  function createTextures() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#880000';
    ctx.beginPath();
    for (let i = -128; i < 256; i += 32) {
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 32, 128);
      ctx.lineTo(i + 16, 128);
      ctx.lineTo(i - 16, 0);
    }
    ctx.fill();

    caneTexture = new THREE.CanvasTexture(canvas);
    caneTexture.wrapS = THREE.RepeatWrapping;
    caneTexture.wrapT = THREE.RepeatWrapping;
    caneTexture.repeat.set(3, 3);
  }

  // 计算一个粒子在“树形”和“散开”两种状态下的目标位置
  function calcPositions(isDust) {
    const h = CONFIG.particles.treeHeight;
    const halfH = h / 2;
    let t = Math.random();
    t = Math.pow(t, 1.04);
    const y = t * h - halfH;
    let rMax = CONFIG.particles.treeRadius * (1.0 - t);
    if (rMax < 0.5) rMax = 0.5;
    const angle = t * 50 * Math.PI + Math.random() * Math.PI;
    const r = rMax * (0.85 + Math.random() * 0.28);
    const posTree = new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);

    let rScatter = isDust ? 12 + Math.random() * 20 : 8 + Math.random() * 12;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const posScatter = new THREE.Vector3(
      rScatter * Math.sin(phi) * Math.cos(theta),
      rScatter * Math.sin(phi) * Math.sin(theta),
      rScatter * Math.cos(phi)
    );
    return { posTree, posScatter };
  }
  function createParticles() {
    const sphereGeo = new THREE.SphereGeometry(0.5, low ? 8 : 12, low ? 6 : 9);
    const boxGeo = new THREE.BoxGeometry(0.55, 0.55, 0.55);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.5, 0),
      new THREE.Vector3(0, 0.3, 0),
      new THREE.Vector3(0.1, 0.5, 0),
      new THREE.Vector3(0.3, 0.4, 0),
    ]);
    const candyGeo = new THREE.TubeGeometry(curve, 12, 0.08, 6, false);

    const goldMat = new THREE.MeshStandardMaterial({
      color: CONFIG.colors.champagneGold,
      metalness: 1.0,
      roughness: 0.1,
      envMapIntensity: 2.0,
      emissive: 0x443300,
      emissiveIntensity: 0.3,
    });

    const greenMat = new THREE.MeshStandardMaterial({
      color: CONFIG.colors.deepGreen,
      metalness: 0.2,
      roughness: 0.8,
      emissive: 0x002200,
      emissiveIntensity: 0.2,
    });

    const redMat = new THREE.MeshStandardMaterial({
      color: CONFIG.colors.accentRed,
      metalness: 0.3,
      roughness: 0.2,
      emissive: 0x330000,
    });

    const candyMat = new THREE.MeshStandardMaterial({ map: caneTexture, roughness: 0.4 });

    // 按材质合批渲染。
    const groups = {
      BOX: { geo: boxGeo, mat: greenMat, items: [] },
      GOLD_BOX: { geo: boxGeo, mat: goldMat, items: [] },
      GOLD_SPHERE: { geo: sphereGeo, mat: goldMat, items: [] },
      RED: { geo: sphereGeo, mat: redMat, items: [] },
      CANE: { geo: candyGeo, mat: candyMat, items: [] },
    };

    for (let i = 0; i < CONFIG.particles.count; i++) {
      const rand = Math.random();
      let type;
      if (rand < 0.255) type = 'BOX';
      else if (rand < 0.615) type = 'GOLD_BOX';
      else if (rand < 0.92) type = 'GOLD_SPHERE';
      else if (rand < 0.97) type = 'RED';
      else type = 'CANE';
      groups[type].items.push(new Particle('inst', type, false, {}));
    }

    for (const key of Object.keys(groups)) {
      const g = groups[key];
      if (!g.items.length) continue;
      const inst = new THREE.InstancedMesh(g.geo, g.mat, g.items.length);
      inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      inst.frustumCulled = false;
      mainGroup.add(inst);
      instancedGroups.push(inst);
      g.items.forEach((p, idx) => {
        p.inst = inst;
        p.idx = idx;
        particleSystem.push(p);
      });
    }

    const starGeo = foldedStar();
    const starMat = new THREE.MeshStandardMaterial({
      color: THEME.star,
      emissive: 0xffb247,
      emissiveIntensity: 0.78,
      metalness: 1.0,
      roughness: 0,
    });
    const star = new THREE.Mesh(starGeo, starMat);
    star.position.set(0, CONFIG.particles.treeHeight / 2 + 1.2, 0);
    mainGroup.add(star);
    starMesh = star;
  }
  function createDust() {
    const geo = new THREE.TetrahedronGeometry(0.08, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffeebb, transparent: true, opacity: 0.8 });

    const items = [];
    for (let i = 0; i < CONFIG.particles.dustCount; i++) {
      const p = new Particle('inst', 'DUST', true, { baseScale: 0.5 + Math.random() });
      items.push(p);
    }
    const inst = new THREE.InstancedMesh(geo, mat, items.length);
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    inst.frustumCulled = false;
    mainGroup.add(inst);
    instancedGroups.push(inst);
    items.forEach((p, idx) => {
      p.inst = inst;
      p.idx = idx;
      particleSystem.push(p);
    });
  }
  // URL 顺序独立于下载速度。遇到失败项时跳过，不用风景图冒充用户的照片。
  let waiting = false,
    pending = 0;
  function loadPhotos() {
    const urls = photos?.length ? photos.slice(0, 12) : defaults;
    const slots = Array(urls.length);
    const loader = new THREE.TextureLoader().setCrossOrigin('anonymous');
    let cursor = 0,
      failures = 0;
    pending = urls.length;
    urls.forEach((url, i) => {
      let complete = false;
      const timeout = setTimeout(() => finish(null), 18000);
      const finish = (texture) => {
        if (complete || dead) {
          texture?.dispose();
          return;
        }
        complete = true;
        clearTimeout(timeout);
        slots[i] = texture;
        if (!texture) failures++;
        pending--;
        while (cursor < urls.length && slots[cursor] !== undefined) {
          const tex = slots[cursor++];
          if (tex) addFrame(tex);
        }
        if (waiting && frames.length) setMode('FOCUS');
        else onMode(mode, selected, frames.length);
        if (!pending && failures) {
          waiting = false;
          onStatus(frames.length ? '部分照片未加载，可刷新重试' : '照片未加载，请检查网络后刷新');
        }
      };
      events.signal.addEventListener('abort', () => clearTimeout(timeout), { once: true });
      loader.load(url, finish, undefined, () => finish(null));
    });
  }

  function addFrame(texture) {
    texture.colorSpace = THREE.SRGBColorSpace;
    const im = texture.image,
      w = im.naturalWidth || im.width,
      h = im.naturalHeight || im.height;
    const pw = (1.2 * w) / Math.max(w, h),
      ph = (1.2 * h) / Math.max(w, h);
    const fw = pw + 0.14,
      fh = ph + 0.14;
    const mesh = new THREE.Group();
    mesh.add(
      new THREE.Mesh(
        new THREE.BoxGeometry(fw, fh, 0.045),
        new THREE.MeshStandardMaterial({ color: THEME.gold, metalness: 0.44, roughness: 0.48 })
      )
    );
    const image = new THREE.Mesh(
      new THREE.PlaneGeometry(pw, ph),
      new THREE.MeshBasicMaterial({ map: texture })
    );
    image.position.z = 0.036;
    mesh.add(image);
    const i = frames.length,
      t = 0.16 + ((i * 0.618 + 0.19) % 1) * 0.64;
    const angle = i * 2.399,
      radius = 8.65 * (1 - t);
    const tree = new THREE.Vector3(Math.cos(angle) * radius, 24 * t - 12, Math.sin(angle) * radius);
    const scatter = new THREE.Vector3(
      Math.sin(angle) * 7.25,
      (((i * 7 + 4) % 13) - 6) * 1.98,
      Math.cos(angle) * 9
    );
    mesh.scale.setScalar(0.001);
    mesh.position.copy(mode === 'TREE' ? tree : scatter).applyMatrix4(mainGroup.matrixWorld);
    frames.push({ mesh, tree, scatter, fw, fh, angle, slot: i, transition: null });
    scene.add(mesh);
  }

  const destination = new THREE.Vector3(),
    facing = new THREE.Quaternion(),
    turns = new THREE.Euler();
  function animateFrame(frame, dt) {
    const { mesh, tree, scatter, fw, fh, angle, slot, transition } = frame;
    const chosen = selected === slot;
    let size = 1,
      tilt = 0;
    if (chosen) {
      // 聚焦在世界坐标中，父组转动不会带偏中心。兼顾小屏和横竖照片。
      const distance = 15,
        units = (distance * tan) / height,
        safe = units * 0.991;
      size = Math.min(
        4.85,
        (0.88 * width * safe) / fw,
        (Math.min(0.53 * height, bottom - top) * safe) / fh
      );
      const half = (fh * size) / (2 * safe);
      const y = clamp(height * 0.5, top + half, bottom - half);
      destination.set(0, (height * 0.5 - y) * units, camera.position.z - distance);
    } else {
      const treeMode = mode === 'TREE';
      destination.copy(treeMode ? tree : scatter).applyMatrix4(mainGroup.matrixWorld);
      size = treeMode ? 1.1 : mode === 'FOCUS' ? 0.12 : 2.28;
      if (intro) size *= smooth((phase - 0.58) / 0.84);
      tilt = Math.sin(time * 0.42 + angle) * 0.135;
    }
    facing.setFromEuler(turns.set(0, 0, tilt));
    if (transition) {
      const { start, from, scale, rotation, enter, page } = transition;
      const p = clamp((time - start) / (page ? 0.58 : 0.66), 0, 1),
        k = smooth(p),
        arc = Math.sin(Math.PI * p);
      const side = enter ? 1 : -1;
      mesh.position.lerpVectors(from, destination, k);
      if (page) {
        const near = Math.sin(p * Math.PI);
        mesh.position.z = THREE.MathUtils.lerp(mesh.position.z, camera.position.z - 19, near);
        mesh.position.y *= 1 - near * 0.7;
        mesh.position.x *= 1 - near * 0.74;
      }
      mesh.position.x += arc * side * (page ? 2.42 : 1.2);
      mesh.position.y += arc * 0.92;
      mesh.quaternion.slerpQuaternions(rotation, facing, k);
      mesh.rotateY(-arc * side * (page ? 1.22 : 0.48));
      const travelScale = THREE.MathUtils.lerp(scale, size, k);
      mesh.scale.setScalar(travelScale + (page ? arc * Math.max(scale, size) * 0.21 : 0));
      if (p >= 1) frame.transition = null;
    } else {
      const k = reduced ? 1 : 1 - Math.exp(-dt * (chosen ? 13 : 5.6));
      mesh.position.lerp(destination, k);
      mesh.quaternion.slerp(facing, k);
      mesh.scale.setScalar(mesh.scale.x + (size - mesh.scale.x) * k);
    }
  }
  function beginTravel(index, enter, page) {
    if (index < 0 || reduced) return;
    const f = frames[index],
      m = f.mesh;
    f.transition = {
      start: time,
      from: m.position.clone(),
      rotation: m.quaternion.clone(),
      scale: m.scale.x,
      enter,
      page,
    };
  }
  function setMode(next, index) {
    if (dead || !['TREE', 'SCATTER', 'FOCUS'].includes(next)) return;
    waiting = false;
    if (next === 'FOCUS' && !frames.length) {
      waiting = pending > 0;
      onStatus(waiting ? '正在加载照片…' : '照片未加载，请刷新重试');
      return;
    }
    const nextIndex = next === 'FOCUS' ? (index ?? (selected + 1) % frames.length) : -1;
    const page = selected >= 0 && nextIndex >= 0;
    if (nextIndex !== selected) {
      beginTravel(selected, false, page);
      beginTravel(nextIndex, true, page);
    }
    mode = next;
    selected = nextIndex;
    intro = false;
    onMode(mode, selected, frames.length);
  }
  let generation = 0,
    camState = 'off',
    stream = null,
    tracker = null,
    camTimer = 0;
  let lastDetect = -1,
    lastFrame = -1,
    videoReadyAt = 0,
    errors = 0,
    seenAt = -Infinity,
    handPresent = false,
    ignoreUntil = 0;
  let gesture = '',
    votes = 0,
    since = 0,
    pinchHeld = false,
    relaxing = 0,
    lastPinch = -Infinity;
  let handX = null,
    handY = null;
  const stopTracks = (s) => s?.getTracks().forEach((t) => t.stop());
  function resetVote() {
    gesture = '';
    votes = 0;
    since = 0;
  }
  function loseHand(now) {
    resetVote();
    handX = handY = null;
    relaxing = 0;
    // 短暂遮挡不算松开。连续投票则必须从第一帧重新算。
    if (now - seenAt >= 600) {
      pinchHeld = false;
      if (handPresent) {
        handPresent = false;
        onStatus('把手举到镜头前');
      }
    }
  }
  function recognize(lm, now) {
    if (!lm || now < ignoreUntil) {
      loseHand(now);
      return;
    }
    const aspect = (video?.videoWidth || 640) / (video?.videoHeight || 480);
    const d = (a, b) => Math.hypot((lm[a].x - lm[b].x) * aspect, lm[a].y - lm[b].y);
    // 以腕部到中指根和掌宽中较长的一项为尺度。方向和远近变化不会直接改变阈值。
    const palm = Math.max(d(0, 9), d(5, 17));
    if (!Number.isFinite(palm) || palm < 0.045) {
      loseHand(now);
      return;
    }
    if (!handPresent) {
      handPresent = true;
      onStatus('已检测到手');
    }
    seenAt = now;
    const gap = d(4, 8) / palm;
    const reach = (d(0, 8) + d(0, 12) + d(0, 16) + d(0, 20)) / (4 * palm);
    const extended = [8, 12, 16, 20].filter((i) => d(0, i) > d(0, i - 2) * 1.12).length;
    const fist = reach < 1.2 && extended <= 1;
    let action = '';
    if (fist) action = 'TREE';
    else if (gap < 0.27) action = 'FOCUS';
    else if (reach > 1.52 && extended >= 3 && gap > 0.46) action = 'SCATTER';
    if (gap > 0.34 || fist) {
      if (!relaxing) relaxing = now;
      if (now - relaxing >= (gap > 0.43 ? 65 : 175)) pinchHeld = false;
    } else relaxing = 0;
    if (action !== gesture) {
      gesture = action;
      votes = 1;
      since = now;
    } else votes++;
    if (
      action === 'FOCUS' &&
      !pinchHeld &&
      votes >= 3 &&
      now - since >= 90 &&
      now - lastPinch >= 600 &&
      frames.length
    ) {
      if (selected < 0) {
        let best = 0,
          min = Infinity;
        for (const f of frames) {
          v.copy(f.mesh.position).project(camera);
          const dist = (v.x - (1 - 2 * lm[9].x)) ** 2 + (v.y - (1 - 2 * lm[9].y)) ** 2;
          if (dist < min) {
            min = dist;
            best = f.slot;
          }
        }
        setMode('FOCUS', best);
      } else setMode('FOCUS');
      pinchHeld = true;
      lastPinch = now;
    } else if (
      (action === 'TREE' || action === 'SCATTER') &&
      action !== mode &&
      votes >= 3 &&
      now - since >= (mode === 'FOCUS' && action === 'SCATTER' ? 330 : 130)
    ) {
      setMode(action);
    }
    if (mode === 'SCATTER' && action === 'SCATTER') {
      const x = 1 - lm[9].x,
        y = lm[9].y;
      if (handX !== null) {
        const dx = x - handX,
          dy = y - handY;
        if (Math.abs(dx) > 0.005) yaw += clamp(dx * 3.3, -0.28, 0.28);
        if (Math.abs(dy) > 0.005) pitch = clamp(pitch + dy * 1.4, -0.5, 0.5);
      }
      handX = x;
      handY = y;
    } else handX = handY = null;
  }

  function closeCamera(state = 'off', message = '') {
    ++generation;
    clearTimeout(camTimer);
    if (video) {
      video.pause();
      video.srcObject = null;
    }
    stopTracks(stream);
    stream = null;
    if (tracker) {
      try {
        tracker.close();
      } catch {}
      tracker = null;
    }
    lastDetect = lastFrame = -1;
    errors = 0;
    handPresent = false;
    seenAt = lastPinch = -Infinity;
    loseHand(performance.now());
    camState = state;
    if (!dead) {
      onCamera(state);
      if (message) onStatus(message);
    }
  }
  async function toggleCamera(enable) {
    if (dead) return false;
    if (!enable) {
      closeCamera('off', '手势已关闭');
      return false;
    }
    if (camState === 'on' || camState === 'loading') return camState === 'on';
    if (!video || !navigator.mediaDevices?.getUserMedia || document.hidden) {
      closeCamera('error', '当前无法使用摄像头，可用按钮操作');
      return false;
    }
    const run = ++generation;
    camState = 'loading';
    onCamera(camState);
    onStatus('请允许使用前置摄像头');
    const failTimeout = () => {
      if (run === generation) closeCamera('error', '手势启动超时，可重试或使用按钮');
    };
    camTimer = setTimeout(failTimeout, 30000);
    try {
      const incoming = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      if (run !== generation) {
        stopTracks(incoming);
        return false;
      }
      stream = incoming;
      stream.getVideoTracks().forEach((t) =>
        t.addEventListener(
          'ended',
          () => {
            if (run === generation) closeCamera('error', '摄像头已中断，可重新开启');
          },
          { once: true }
        )
      );
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      await video.play();
      if (run !== generation) return false;
      clearTimeout(camTimer);
      camTimer = setTimeout(failTimeout, 45000);
      onStatus('正在加载手势识别…');
      const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
      if (run !== generation) return false;
      const vision = await FilesetResolver.forVisionTasks(
        new URL('./vendor/tasks-vision/wasm', import.meta.url).href
      );
      if (run !== generation) return false;
      const model = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: new URL('./vendor/hand_landmarker.task', import.meta.url).href,
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numHands: 1,
      });
      if (run !== generation) {
        model.close();
        return false;
      }
      clearTimeout(camTimer);
      tracker = model;
      videoReadyAt = performance.now();
      camState = 'on';
      onCamera('on');
      onStatus('把手举到镜头前');
      return true;
    } catch (e) {
      if (run === generation)
        closeCamera(
          'error',
          stream
            ? '手势加载失败，可重试或使用按钮'
            : e?.name === 'NotAllowedError'
              ? '未获摄像头权限，可用按钮操作'
              : '无法打开摄像头，可用按钮操作'
        );
      return false;
    }
  }

  function detect(now) {
    if (!tracker) return;
    if (video.readyState < 2) {
      if (now - videoReadyAt > 8000) closeCamera('error', '未收到摄像头画面，可重新开启');
      return;
    }
    videoReadyAt = now;
    if (now - lastDetect < (quality < 0.8 ? 86 : 50)) return;
    if (video.currentTime === lastFrame && now - lastDetect < 300) return;
    lastFrame = video.currentTime;
    lastDetect = now;
    try {
      // MediaPipe Web 的视频时间戳使用毫秒。
      const result = tracker.detectForVideo(video, now);
      recognize(result.landmarks?.[0], now);
      errors = 0;
    } catch {
      loseHand(now);
      if (++errors >= 5) closeCamera('error', '手势识别中断，可重新开启');
    }
  }
  function controls() {
    const canvas = renderer.domElement;
    let pointer = null,
      lastX = 0,
      lastY = 0,
      moved = 0,
      downTime = 0;
    listen(canvas, 'pointerdown', (e) => {
      if (pointer !== null || e.button !== 0) return;
      pointer = e.pointerId;
      lastX = e.clientX;
      lastY = e.clientY;
      moved = 0;
      downTime = performance.now();
      canvas.setPointerCapture(pointer);
    });
    listen(canvas, 'pointermove', (e) => {
      if (e.pointerId !== pointer) return;
      const dx = e.clientX - lastX,
        dy = e.clientY - lastY;
      moved += Math.abs(dx) + Math.abs(dy);
      lastX = e.clientX;
      lastY = e.clientY;
      if (moved < 6) return;
      ignoreUntil = performance.now() + 450;
      if (mode === 'FOCUS') setMode('SCATTER');
      yaw += dx * 0.006;
      pitch = clamp(pitch + dy * 0.003, -0.5, 0.5);
    });
    listen(canvas, 'pointerup', (e) => {
      if (e.pointerId !== pointer) return;
      pointer = null;
      if (moved >= 6 || performance.now() - downTime > 450) return;
      const r = canvas.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) * 2) / r.width - 1, 1 - ((e.clientY - r.top) * 2) / r.height);
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects(
        frames.map((f) => f.mesh),
        true
      )[0];
      if (hit) {
        ignoreUntil = performance.now() + 650;
        const idx = frames.findIndex((f) => f.mesh === hit.object.parent);
        if (idx >= 0) setMode('FOCUS', idx === selected ? undefined : idx);
      }
    });
    listen(canvas, 'lostpointercapture', (e) => {
      if (e.pointerId === pointer) pointer = null;
    });
    listen(window, 'resize', layout);
    if (window.ResizeObserver) {
      observer = new ResizeObserver(layout);
      [header, footer, container].filter(Boolean).forEach((el) => observer.observe(el));
    }
    listen(document, 'visibilitychange', () => (document.hidden ? suspend() : resume()));
    listen(window, 'pagehide', suspend);
    listen(window, 'pageshow', resume);
    listen(canvas, 'webglcontextlost', (e) => {
      e.preventDefault();
      suspend();
      onStatus('画面暂时中断，请返回页面或刷新');
    });
    listen(canvas, 'webglcontextrestored', resume);
  }

  function adapt(now) {
    if (!perfStart) perfStart = now;
    renderCount++;
    if (now - perfStart < 2300) return;
    const fps = (1000 * renderCount) / (now - perfStart);
    perfStart = now;
    renderCount = 0;
    fastRuns = fps > 48 ? fastRuns + 1 : 0;
    const next =
      fps < 24
        ? Math.max(0.55, quality - 0.15)
        : fastRuns >= 3
          ? Math.min(low ? 0.8 : 1, quality + 0.08)
          : quality;
    if (Math.abs(next - quality) > 0.01) {
      quality = next;
      fastRuns = 0;
      layout();
    }
  }

  function render(now) {
    if (dead || paused) return;
    frameRequest = requestAnimationFrame(render);
    if (previous && now - previous < (low || quality < 0.7 || reduced ? 31 : 15)) return;
    const dt = previous ? clamp((now - previous) / 1000, 0, 0.085) : 0.016;
    previous = now;
    time += dt;
    adapt(now);
    detect(now);
    if (intro) {
      phase += dt;
      if (phase >= 1.96) intro = false;
    }
    if (mode === 'TREE') {
      yaw += dt * (reduced ? 0.05 : intro ? 0.46 : 0.25);
      pitch *= Math.exp(-dt * 3.1);
    }
    if (mode === 'FOCUS') yaw += 0.08 * dt;
    mainGroup.rotation.set(pitch, yaw, 0);
    mainGroup.updateMatrixWorld(true);
    sky.rotation.z = Math.sin(time * 0.056) * 0.16;
    const target = mode === 'FOCUS' ? 1 : 0;
    focusDim += (target - focusDim) * (reduced ? 1 : 1 - Math.exp(-dt * 5.8));
    bloom.enabled = quality > 0.6 && focusDim < 0.985;
    bloom.strength = (mode === 'SCATTER' ? 0.19 : 0.265) * (1 - focusDim);
    starMesh.quaternion.copy(mainGroup.quaternion).invert();
    starMesh.rotateY(Math.sin(time * 1.25) * 0.23);
    const starScale = intro ? smooth((phase - 1.08) / 0.65) : 1;
    starMesh.scale.setScalar(Math.max(0.001, starScale * (1 - 0.94 * focusDim)));
    starMesh.material.emissiveIntensity = (0.78 + 0.17 * Math.sin(time * 2)) * (1 - focusDim);
    const lights = mode === 'TREE' ? (intro ? smooth((phase - 1.16) / 0.8) : 1) : 0;
    lightsFade += (lights - lightsFade) * (reduced ? 1 : 1 - Math.exp(-dt * 10));
    garland.material.opacity = 0.48 * lightsFade;
    bulbs.material.opacity = (0.91 + 0.07 * Math.cos(time * 2.1)) * lightsFade;
    for (const p of particleSystem) p.update(dt);
    for (const g of instancedGroups) g.instanceMatrix.needsUpdate = true;
    for (const frame of frames) animateFrame(frame, dt);
    composer.render(dt);
  }

  function suspend() {
    if (paused || dead) return;
    paused = true;
    cancelAnimationFrame(frameRequest);
    if (camState === 'on' || camState === 'loading') closeCamera('off', '已暂停摄像头，可重新开启');
  }
  function resume() {
    if (dead || document.hidden || !paused) return;
    paused = false;
    previous = perfStart = renderCount = 0;
    layout();
    frameRequest = requestAnimationFrame(render);
  }
  function destroy() {
    if (dead) return;
    dead = true;
    events.abort();
    observer?.disconnect();
    cancelAnimationFrame(frameRequest);
    closeCamera();
    scene.traverse((o) => {
      o.geometry?.dispose();
      o.material?.map?.dispose();
      o.material?.dispose();
      if (o.isInstancedMesh) o.dispose();
    });
    environment?.dispose();
    bloom.dispose();
    outputPass.dispose();
    composer.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  }

  try {
    const generator = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    environment = generator.fromScene(room, 0.04);
    scene.environment = environment.texture;
    room.dispose();
    generator.dispose();
    setupLights();
    createTextures();
    createParticles();
    createDust();
    makeSky();
    makeGarland();
    layout();
    controls();
    onCamera('off');
    onMode('TREE', -1, 0);
    loadPhotos();
    if (document.hidden) paused = true;
    else render(performance.now());
    return {
      setMode: (next) => {
        ignoreUntil = performance.now() + 650;
        setMode(next);
      },
      toggleCamera,
      destroy,
    };
  } catch (err) {
    destroy();
    throw err;
  }
}
