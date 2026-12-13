import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createFinishes } from './materials.js';

const axes = [
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, 0, 1),
];

// Planes run from left to right, with each plane listed top to bottom and back to front.
const finishLayout = [
  ['rubber', 'matte', 'polished', 'perforated', 'woven', 'satin', 'satin', 'rubber', 'woven'],
  ['perforated', 'woven', 'matte', 'woven', 'satin', 'satin', 'rubber', 'woven', 'matte'],
  ['matte', 'satin', 'perforated', 'satin', 'rubber', 'satin', 'woven', 'polished', 'glossyPlastic'],
];

export function faceFromNormal(normal) {
  const components = normal.toArray();
  const axis = components.reduce((largest, value, index) =>
    Math.abs(value) > Math.abs(components[largest]) ? index : largest, 0);
  return { axis, side: Math.sign(components[axis]) };
}

function easeInOut(progress) {
  if (progress === 0) return 0;
  // CSS ease-in-out has x control points 0.42 and 0.58, and y control points 0 and 1.
  let low = 0;
  let high = 1;
  for (let i = 0; i < 20; i++) {
    const t = (low + high) / 2;
    const x = ((0.52 * t - 0.78) * t + 1.26) * t;
    if (x < progress) low = t;
    else high = t;
  }
  const t = (low + high) / 2;
  return t * t * (3 - 2 * t);
}

function sliceAngle(elapsed, delay, interval, duration) {
  if (elapsed <= delay) return 0;
  const time = elapsed - delay;
  const cycle = Math.floor(time / interval);
  const progress = (time % interval) / duration;
  const eased = progress >= 1 ? 1 : easeInOut(progress);
  return -Math.PI * (cycle % 2 === 0 ? eased : 1 - eased);
}

export function createHeroMotion() {
  const spinDuration = 10000;
  const spinEnd = THREE.MathUtils.degToRad(-359);
  let elapsed;
  let phase;
  let startFrames;

  function reset() {
    elapsed = 0;
    phase = 0;
    startFrames = 3;
  }

  function advance(delta) {
    if (startFrames > 0) {
      startFrames--;
      return { spin: 0, left: 0, right: 0 };
    }
    elapsed += delta;
    phase += delta;
    const spin = spinEnd * (Math.min(phase, spinDuration) / spinDuration);
    if (phase >= spinDuration) phase %= spinDuration;
    return {
      spin,
      left: sliceAngle(elapsed, 1500, 5000, 2000),
      right: sliceAngle(elapsed, 2500, 8000, 3000),
    };
  }

  reset();
  return { advance, reset };
}

export function createCube() {
  const root = new THREE.Group();
  const pivot = new THREE.Group();
  const leftSlice = new THREE.Group();
  const rightSlice = new THREE.Group();
  root.add(pivot, leftSlice, rightSlice);

  const geometry = new RoundedBoxGeometry(0.995, 0.995, 0.995, 5, 0.08);
  const finishes = createFinishes();
  const pieces = [];
  let turn;
  let slicesAttached = false;

  for (let x = -1; x <= 1; x++) {
    for (let y = 1; y >= -1; y--) {
      for (let z = -1; z <= 1; z++) {
        const finish = finishLayout[x + 1][(1 - y) * 3 + z + 1];
        const piece = new THREE.Mesh(geometry, finishes[finish]);
        piece.position.set(x, y, z);
        piece.userData.home = piece.position.clone();
        piece.castShadow = true;
        piece.receiveShadow = true;
        root.add(piece);
        pieces.push(piece);
      }
    }
  }

  function commit(group) {
    // Commit in cube-local coordinates and snap to the lattice.
    for (const piece of [...group.children]) {
      root.add(piece);
      piece.position.applyQuaternion(group.quaternion).round();
      piece.quaternion.premultiply(group.quaternion).normalize();
    }
    group.quaternion.identity();
  }

  function updateTurn(now) {
    if (!turn) return false;

    const progress = turn.duration === 0
      ? 1
      : THREE.MathUtils.clamp((now - turn.start) / turn.duration, 0, 1);
    pivot.quaternion.setFromAxisAngle(axes[turn.axis], turn.angle * progress * progress * (3 - 2 * progress));

    if (progress === 1) {
      commit(pivot);
      turn = undefined;
    }
    return true;
  }

  function setSlices(left, right) {
    if (turn) return;
    if (!slicesAttached) {
      for (const piece of pieces) {
        if (piece.position.x === -1) leftSlice.add(piece);
        if (piece.position.x === 1) rightSlice.add(piece);
      }
      slicesAttached = true;
    }
    leftSlice.rotation.x = left;
    rightSlice.rotation.x = right;
  }

  function settleSlices() {
    if (!slicesAttached) return;
    for (const slice of [leftSlice, rightSlice]) {
      slice.rotation.x = Math.round(slice.rotation.x / Math.PI) * Math.PI;
      commit(slice);
    }
    slicesAttached = false;
  }

  function startTurn({ axis, side }, direction, now, duration) {
    if (turn) return false;

    settleSlices();
    const layer = pieces.filter(piece => piece.position.getComponent(axis) === side);
    for (const piece of layer) pivot.add(piece);
    turn = { axis, angle: -direction * side * Math.PI / 2, start: now, duration };
    if (duration === 0) updateTurn(now);
    return true;
  }

  function reset() {
    turn = undefined;
    slicesAttached = false;
    for (const group of [pivot, leftSlice, rightSlice]) group.quaternion.identity();
    for (const piece of pieces) {
      root.add(piece);
      piece.position.copy(piece.userData.home);
      piece.quaternion.identity();
    }
  }

  return { root, pieces, setSlices, settleSlices, startTurn, updateTurn, reset };
}
