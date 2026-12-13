import * as THREE from 'three';

const resolution = 512;
const clamp = THREE.MathUtils.clamp;

function texture(pixels, colorSpace = THREE.NoColorSpace) {
  const map = new THREE.DataTexture(pixels, resolution, resolution);
  map.colorSpace = colorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

function makeFinish(sample, properties) {
  const color = new Uint8Array(resolution ** 2 * 4);
  const relief = new Uint8Array(color.length);
  const roughness = new Uint8Array(color.length);
  const samplePixel = { shade: 0, height: 0, rough: 0 };
  let seed = 91831;

  for (let y = 0; y < resolution; y++) {
    for (let x = 0; x < resolution; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      sample((x + 0.5) / resolution, (y + 0.5) / resolution, seed / 2 ** 32, samplePixel);
      const offset = (y * resolution + x) * 4;
      for (let channel = 0; channel < 3; channel++) {
        color[offset + channel] = clamp(samplePixel.shade, 0, 255);
        relief[offset + channel] = clamp(samplePixel.height, 0, 1) * 255;
        roughness[offset + channel] = clamp(samplePixel.rough, 0, 1) * 255;
      }
      color[offset + 3] = relief[offset + 3] = roughness[offset + 3] = 255;
    }
  }

  return new THREE.MeshPhysicalMaterial({
    map: texture(color, THREE.SRGBColorSpace),
    bumpMap: texture(relief),
    roughnessMap: texture(roughness),
    roughness: 1,
    ...properties,
  });
}

function perforatedMetal() {
  return makeFinish((u, v, noise, pixel) => {
    const x = (u - 0.5) * 18;
    const y = (v - 0.5) * (18 / 0.866);
    const row = Math.round(y);
    let distance = 1;

    for (let i = row - 1; i <= row + 1; i++) {
      const offsetX = x - (i & 1) * 0.5;
      distance = Math.min(distance, Math.hypot(offsetX - Math.round(offsetX), (y - i) * 0.866));
    }

    const border = THREE.MathUtils.smoothstep(Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)), 0.425, 0.45);
    const surface = Math.max(border, THREE.MathUtils.smoothstep(distance, 0.29, 0.39));
    pixel.shade = 7 + surface * (73 + noise * 5);
    pixel.height = 0.2 + 0.72 * surface;
    pixel.rough = 0.27 + (1 - surface) * 0.66;
  }, { metalness: 0.79, bumpScale: 0.024, clearcoat: 0.12 });
}

function crosshatchedPlastic() {
  return makeFinish((u, v, noise, pixel) => {
    const weave = Math.sin((u + v) * 147 * Math.PI) * Math.sin((u - v) * 147 * Math.PI);
    pixel.shade = 25 + (weave + 1) * 9 + noise * 5;
    pixel.height = 0.5 + weave * 0.39;
    pixel.rough = 0.37 + (1 - weave) * 0.14;
  }, { metalness: 0.28, bumpScale: 0.006, clearcoat: 0.3, clearcoatRoughness: 0.26 });
}

function speckledRubber() {
  const flecks = new Float32Array(resolution ** 2);
  let seed = 60733;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  }

  for (let i = 0; i < 140; i++) {
    const x = 10 + Math.floor(random() * (resolution - 20));
    const y = 10 + Math.floor(random() * (resolution - 20));
    const width = 1 + random() * 4;
    const height = 1 + random() * 7;
    const value = 0.25 + random() * 0.75;
    const shear = random() * 1.2 - 0.6;
    for (let dy = -Math.ceil(height); dy <= height; dy++) {
      for (let dx = -10; dx <= 10; dx++) {
        const distance = Math.hypot((dx + shear * dy) / width, dy / height);
        const index = (y + dy) * resolution + x + dx;
        flecks[index] = Math.max(flecks[index], value * Math.max(0, 1 - distance));
      }
    }
  }

  return makeFinish((u, v, noise, pixel) => {
    const fleck = flecks[Math.floor(v * resolution) * resolution + Math.floor(u * resolution)];
    pixel.shade = 30 + fleck * 89 + noise * 6;
    pixel.height = 0.48 + fleck * 0.32 + noise * 0.14;
    pixel.rough = 0.77 - fleck * 0.22;
  }, { metalness: 0.06, bumpScale: 0.009 });
}

function grainedPlastic(shade, sheen) {
  return makeFinish((u, v, noise, pixel) => {
    const grain = Math.sin((u * 194 + v * 33) * Math.PI) * Math.sin(v * 280 * Math.PI);
    pixel.shade = shade + noise * 6 + grain * 3;
    pixel.height = 0.42 + noise * 0.43 + grain * 0.14;
    pixel.rough = sheen + noise * 0.08;
  }, { metalness: 0.23, bumpScale: 0.009, clearcoat: 0.26, clearcoatRoughness: sheen });
}

export function createFinishes() {
  return {
    rubber: speckledRubber(),
    matte: grainedPlastic(30, 0.48),
    polished: new THREE.MeshPhysicalMaterial({
      color: 0x141414, metalness: 0.92, roughness: 0.14,
      clearcoat: 0.61, clearcoatRoughness: 0.12,
    }),
    perforated: perforatedMetal(),
    woven: crosshatchedPlastic(),
    satin: new THREE.MeshPhysicalMaterial({
      color: 0x181818, metalness: 0.46, roughness: 0.25,
      clearcoat: 0.28, clearcoatRoughness: 0.27,
    }),
    glossyPlastic: grainedPlastic(44, 0.29),
  };
}
