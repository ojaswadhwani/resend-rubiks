import * as THREE from 'three';
import { createCube, createHeroMotion, faceFromNormal } from './cube.js';

function createStudioEnvironment(renderer) {
  const width = 512;
  const height = 256;
  const pixels = new Uint16Array(width * height * 4);
  const half = THREE.DataUtils.toHalfFloat;
  const direction = new THREE.Vector3();
  const sources = [
    { position: [-3.4, 5, 4], peak: 2.1, spread: 0.09 },
    { position: [4, 1.5, 1.2], peak: 0.9, spread: 0.06 },
    { position: [0.1, 3.3, -4.1], peak: 1.6, spread: 0.08 },
  ].map(source => ({
    ...source,
    direction: new THREE.Vector3(...source.position).normalize(),
  }));

  // Smooth radiance in every direction gives polished faces a feathered reflection.
  for (let y = 0; y < height; y++) {
    const latitude = ((y + 0.5) / height - 0.5) * Math.PI;
    const ring = Math.cos(latitude);
    for (let x = 0; x < width; x++) {
      const longitude = ((x + 0.5) / width - 0.5) * 2 * Math.PI;
      direction.set(ring * Math.cos(longitude), Math.sin(latitude), ring * Math.sin(longitude));

      let radiance = 0.018;
      for (const source of sources) {
        radiance += source.peak * Math.exp((direction.dot(source.direction) - 1) / source.spread);
      }

      const index = (y * width + x) * 4;
      pixels.fill(half(radiance), index, index + 3);
      pixels[index + 3] = half(1);
    }
  }

  const map = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  map.mapping = THREE.EquirectangularReflectionMapping;
  map.colorSpace = THREE.LinearSRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromEquirectangular(map);
  map.dispose();
  pmrem.dispose();
  return environment;
}

function createSpotFalloff() {
  const size = 256;
  const bandSpacing = 0.13;
  const bandContrast = 0.28;
  const pixels = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size - 0.46;
      const v = (y + 0.5) / size - 0.55;
      const across = 0.94 * u + 0.34 * v;
      const along = -0.34 * u + 0.94 * v;
      const distance = Math.hypot(across / 0.24, along / 0.36);
      const falloff = Math.exp(-0.95 * distance ** 2);
      // Soft shadow bands inherit the spotlight's falloff at both ends.
      const bandShadow = (1 - Math.cos(2 * Math.PI * across / bandSpacing)) / 2;
      const value = Math.round(255 * falloff * (1 - bandContrast * bandShadow));
      const index = (y * size + x) * 4;
      pixels.fill(value, index, index + 3);
      pixels[index + 3] = 255;
    }
  }

  const map = new THREE.DataTexture(pixels, size, size);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

function lightCube(scene) {
  scene.add(new THREE.HemisphereLight(0xcacaca, 0x414141, 0.67));

  const fill = new THREE.DirectionalLight(0xffffff, 0.36);
  fill.position.set(8.5, 13, 10);
  scene.add(fill);

  const key = new THREE.SpotLight(0xffffff, 3.6, 0, THREE.MathUtils.degToRad(18), 0.82, 0);
  key.position.set(-3.5, 7.5, 9);
  key.target.position.set(-0.2, 0.35, 0);
  key.map = createSpotFalloff();
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 20;
  key.shadow.radius = 3.5;
  key.shadow.intensity = 0.58;
  key.shadow.bias = -0.0002;
  key.shadow.normalBias = 0.009;
  scene.add(key, key.target);
}

export function mountCube() {
  const stage = document.querySelector('#stage');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!gl) throw new Error('WebGL 2 unavailable');

  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.97;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  canvas.setAttribute('aria-hidden', 'true');

  const environment = createStudioEnvironment(renderer);
  const scene = new THREE.Scene();
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.9;
  lightCube(scene);

  const camera = new THREE.OrthographicCamera(-3, 3, 3, -3, 0.1, 50);
  camera.position.set(5.76, 5.76, 5.76);
  camera.lookAt(0, 0, 0);
  const cube = createCube();
  const orbitRig = new THREE.Group();
  const tumbleRig = new THREE.Group();
  scene.add(orbitRig);
  orbitRig.add(tumbleRig);
  tumbleRig.add(cube.root);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const tilt = new THREE.Vector2();
  const tiltTarget = new THREE.Vector2();
  const rayDirection = new THREE.Vector3();
  const inverseOrientation = new THREE.Quaternion();
  const cameraInverse = camera.quaternion.clone().invert();
  const viewEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const heroMotion = createHeroMotion();
  let yaw = 0;
  let pitch = 0;
  let spin = 0;
  let spinOffset = 0;
  let lastFrame;
  let motion = !reducedMotion.matches;
  let needsRender = true;
  let drag;

  function setMotion(enabled) {
    motion = enabled;
    if (!enabled) tiltTarget.set(0, 0);
  }

  function stopForManualTurn() {
    spinOffset += spin;
    spin = 0;
    heroMotion.reset();
    setMotion(false);
    cube.settleSlices();
  }

  function turnFace(face, direction = 1) {
    stopForManualTurn();
    if (cube.startTurn(face, direction, performance.now(), reducedMotion.matches ? 0 : 470)) {
      needsRender = true;
    }
  }

  function turnVisibleFace() {
    cube.root.getWorldQuaternion(inverseOrientation).invert();
    camera.getWorldDirection(rayDirection).negate().applyQuaternion(inverseOrientation);
    turnFace(faceFromNormal(rayDirection));
  }

  function orbit(dx, dy) {
    yaw += dx;
    pitch = THREE.MathUtils.clamp(pitch + dy, -1.25, 1.25);
    needsRender = true;
  }

  function reset() {
    cube.reset();
    yaw = 0;
    pitch = 0;
    heroMotion.reset();
    spin = 0;
    spinOffset = 0;
    tilt.set(0, 0);
    tiltTarget.set(0, 0);
    needsRender = true;
  }

  function resize() {
    const { width, height } = stage.getBoundingClientRect();
    if (!width || !height) return;

    const aspect = width / height;
    const halfHeight = 2.75 / Math.min(1, aspect);
    camera.left = -halfHeight * aspect;
    camera.right = halfHeight * aspect;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    needsRender = true;
  }

  function setPointer(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((event.clientY - rect.top) / rect.height) * 2,
    );
  }

  function turnAt(event) {
    setPointer(event);
    raycaster.setFromCamera(pointer, camera);
    if (raycaster.intersectObjects(cube.pieces, false).length === 0) return;

    stopForManualTurn();
    cube.root.updateMatrixWorld(true);
    const [hit] = raycaster.intersectObjects(cube.pieces, false);
    if (!hit) {
      needsRender = true;
      return;
    }

    const normal = rayDirection.copy(hit.face.normal).applyQuaternion(hit.object.quaternion);
    const face = faceFromNormal(normal);
    if (hit.object.position.getComponent(face.axis) === face.side) {
      turnFace(face, event.shiftKey ? -1 : 1);
    }
    needsRender = true;
  }

  stage.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag) return;
    drag = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      moved: false,
    };
    stage.setPointerCapture(event.pointerId);
    stage.focus({ preventScroll: true });
  });

  stage.addEventListener('pointermove', event => {
    if (!drag) {
      if (motion && !reducedMotion.matches && event.pointerType === 'mouse') {
        setPointer(event);
        tiltTarget.set(pointer.x * 0.09, pointer.y * 0.07);
      }
      return;
    }
    if (event.pointerId !== drag.id) return;
    const { clientX, clientY } = event;
    if (!drag.moved && Math.hypot(clientX - drag.startX, clientY - drag.startY) < 5) return;

    orbit((clientX - drag.x) * 0.009, (clientY - drag.y) * 0.009);
    drag.x = clientX;
    drag.y = clientY;
    drag.moved = true;
    stage.dataset.dragging = '';
  });

  function endDrag(event) {
    if (event.pointerId !== drag?.id) return;
    const wasClick = !drag.moved && event.type === 'pointerup';
    drag = undefined;
    delete stage.dataset.dragging;
    if (wasClick) turnAt(event);
  }

  stage.addEventListener('pointerleave', () => tiltTarget.set(0, 0));
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  stage.addEventListener('lostpointercapture', endDrag);
  stage.addEventListener('keydown', event => {
    switch (event.key) {
      case 'ArrowLeft': orbit(-0.17, 0); break;
      case 'ArrowRight': orbit(0.17, 0); break;
      case 'ArrowUp': orbit(0, -0.17); break;
      case 'ArrowDown': orbit(0, 0.17); break;
      case 'Enter': turnVisibleFace(); break;
      case ' ': setMotion(!motion); break;
      case 'Home': reset(); break;
      default: return;
    }
    event.preventDefault();
  });

  reducedMotion.addEventListener('change', ({ matches }) => setMotion(!matches));

  stage.append(canvas);
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(stage);

  renderer.setAnimationLoop(now => {
    const dt = lastFrame === undefined ? 0 : Math.min(now - lastFrame, 50);
    lastFrame = now;
    if (motion && !drag) {
      const pose = heroMotion.advance(dt);
      spin = pose.spin;
      cube.setSlices(pose.left, pose.right);
      needsRender = true;
    }

    if (tilt.distanceToSquared(tiltTarget) > 0.0000001) {
      tilt.lerp(tiltTarget, 1 - Math.exp(-dt / 130));
      needsRender = true;
    }
    if (cube.updateTurn(now)) needsRender = true;
    if (!needsRender) return;

    const angle = spinOffset + spin;
    tumbleRig.rotation.x = angle;
    cube.root.rotation.y = angle;
    viewEuler.set(pitch - tilt.y, yaw + tilt.x, 0);
    orbitRig.quaternion.setFromEuler(viewEuler).premultiply(camera.quaternion).multiply(cameraInverse);
    renderer.render(scene, camera);
    needsRender = false;
  });

  document.querySelector('#message').hidden = true;
}
