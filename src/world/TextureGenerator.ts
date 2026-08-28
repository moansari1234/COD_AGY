import * as THREE from 'three';

/**
 * Procedural PBR Canvas Texture Generator for AAA Tactical FPS.
 * Generates high-fidelity PBR texture sets (Albedo, Normal, Roughness, Metalness, AO)
 * entirely via procedural algorithms (Simplex/Worley noise, Sobel normal filtering,
 * aggregate synthesis, weathering & edge-wear simulation).
 */

// --- Fast Procedural Noise & Utility Functions ---

function createNoise2D(seed = 1337) {
  const p = new Uint8Array(512);
  let s = seed;
  for (let i = 0; i < 256; i++) {
    s = (s * 16807) % 2147483647;
    p[i] = s & 255;
    p[256 + i] = p[i];
  }

  function fade(t: number) {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  function lerp(t: number, a: number, b: number) {
    return a + t * (b - a);
  }

  function grad(hash: number, x: number, y: number) {
    const h = hash & 3;
    const u = h < 2 ? x : y;
    const v = h < 2 ? y : x;
    return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
  }

  return function noise(x: number, y: number): number {
    const X = Math.floor(x) & 255;
    const Y = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const u = fade(xf);
    const v = fade(yf);
    const aa = p[p[X] + Y];
    const ab = p[p[X] + Y + 1];
    const ba = p[p[X + 1] + Y];
    const bb = p[p[X + 1] + Y + 1];

    return lerp(v, lerp(u, grad(aa, xf, yf), grad(ba, xf - 1, yf)),
                   lerp(u, grad(ab, xf, yf - 1), grad(bb, xf - 1, yf - 1)));
  };
}

const defaultNoise = createNoise2D(42);
const rustNoise = createNoise2D(999);
const scratchNoise = createNoise2D(5555);

function fbm(noiseFn: (x: number, y: number) => number, x: number, y: number, octaves = 4, persistence = 0.5): number {
  let total = 0;
  let frequency = 1;
  let amplitude = 1;
  let maxValue = 0;
  for (let i = 0; i < octaves; i++) {
    total += noiseFn(x * frequency, y * frequency) * amplitude;
    maxValue += amplitude;
    amplitude *= persistence;
    frequency *= 2;
  }
  return total / maxValue;
}

function cellularNoise(x: number, y: number, scale = 8): number {
  const xi = Math.floor(x * scale);
  const yi = Math.floor(y * scale);
  const xf = (x * scale) - xi;
  const yf = (y * scale) - yi;

  let minDist = 1.0;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      const neighborX = xi + dx;
      const neighborY = yi + dy;
      const hash = Math.sin(neighborX * 374761393 + neighborY * 668265263) * 43758.5453;
      const pointX = (Math.abs(hash) % 1) * 0.8 + 0.1;
      const pointY = (Math.abs(hash * 2.3) % 1) * 0.8 + 0.1;
      const dist = Math.hypot(dx + pointX - xf, dy + pointY - yf);
      if (dist < minDist) minDist = dist;
    }
  }
  return minDist;
}

/**
 * Converts a grayscale height map on a canvas context to a tangent-space normal map.
 */
function heightToNormalMap(
  srcCtx: CanvasRenderingContext2D,
  width: number,
  height: number,
  strength = 2.0
): HTMLCanvasElement {
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = width;
  normalCanvas.height = height;
  const normalCtx = normalCanvas.getContext('2d')!;
  const imgData = srcCtx.getImageData(0, 0, width, height);
  const src = imgData.data;
  const normalImgData = normalCtx.createImageData(width, height);
  const dst = normalImgData.data;

  const getH = (x: number, y: number): number => {
    const px = (x + width) % width;
    const py = (y + height) % height;
    const idx = (py * width + px) * 4;
    return (src[idx] + src[idx + 1] + src[idx + 2]) / (3 * 255);
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      // Sobel kernel filter for gradient
      const tl = getH(x - 1, y - 1);
      const t  = getH(x, y - 1);
      const tr = getH(x + 1, y - 1);
      const l  = getH(x - 1, y);
      const r  = getH(x + 1, y);
      const bl = getH(x - 1, y + 1);
      const b  = getH(x, y + 1);
      const br = getH(x + 1, y + 1);

      const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;

      dst[idx]     = Math.floor(((nx + 1) * 0.5) * 255); // R = X
      dst[idx + 1] = Math.floor(((ny + 1) * 0.5) * 255); // G = Y
      dst[idx + 2] = Math.floor(((nz + 1) * 0.5) * 255); // B = Z
      dst[idx + 3] = 255;
    }
  }

  normalCtx.putImageData(normalImgData, 0, 0);
  return normalCanvas;
}

function canvasToTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function dataTextureFromCanvas(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  metalnessMap?: THREE.CanvasTexture;
  aoMap?: THREE.CanvasTexture;
}

export class TextureGenerator {
  private static cache: Map<string, any> = new Map();

  /**
   * Generates Weathered Concrete PBR Textures (with aggregate speckles, micro-pits, cracks, subtle stain).
   */
  public static createWeatheredConcrete(size = 512): PBRTextureSet {
    const key = `concrete_${size}`;
    if (this.cache.has(key)) return this.cache.get(key);

    const albedoCanvas = document.createElement('canvas');
    albedoCanvas.width = size;
    albedoCanvas.height = size;
    const aCtx = albedoCanvas.getContext('2d')!;

    const heightCanvas = document.createElement('canvas');
    heightCanvas.width = size;
    heightCanvas.height = size;
    const hCtx = heightCanvas.getContext('2d')!;

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = size;
    roughCanvas.height = size;
    const rCtx = roughCanvas.getContext('2d')!;

    const aData = aCtx.createImageData(size, size);
    const hData = hCtx.createImageData(size, size);
    const rData = rCtx.createImageData(size, size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        const nx = x / size;
        const ny = y / size;

        const baseNoise = fbm(defaultNoise, nx * 6, ny * 6, 5, 0.55);
        const microNoise = fbm(scratchNoise, nx * 32, ny * 32, 3, 0.5);
        const aggregate = cellularNoise(nx, ny, 24);

        // Cracks
        const crackNoise = Math.abs(fbm(defaultNoise, nx * 10, ny * 10, 4));
        const isCrack = crackNoise < 0.03 ? (1.0 - crackNoise / 0.03) : 0;

        // Base concrete tint (greyish tan with dirt variations)
        const tone = 0.55 + baseNoise * 0.25 - microNoise * 0.08 - (1.0 - aggregate) * 0.05 - isCrack * 0.35;
        const clampedTone = Math.max(0.1, Math.min(1.0, tone));

        // Albedo
        const r = Math.floor(clampedTone * 185);
        const g = Math.floor(clampedTone * 180);
        const b = Math.floor(clampedTone * 170);
        aData.data[idx] = r;
        aData.data[idx + 1] = g;
        aData.data[idx + 2] = b;
        aData.data[idx + 3] = 255;

        // Height for Normal Map
        const heightVal = Math.floor((clampedTone * 0.7 + (1.0 - aggregate) * 0.3 - isCrack * 0.5) * 255);
        hData.data[idx] = heightVal;
        hData.data[idx + 1] = heightVal;
        hData.data[idx + 2] = heightVal;
        hData.data[idx + 3] = 255;

        // Roughness (Concrete is mostly matte 0.8 - 0.95 with micro-gloss on stones)
        const roughVal = Math.floor((0.85 + baseNoise * 0.1 - (1.0 - aggregate) * 0.25) * 255);
        rData.data[idx] = roughVal;
        rData.data[idx + 1] = roughVal;
        rData.data[idx + 2] = roughVal;
        rData.data[idx + 3] = 255;
      }
    }

    aCtx.putImageData(aData, 0, 0);
    hCtx.putImageData(hData, 0, 0);
    rCtx.putImageData(rData, 0, 0);

    const normalCanvas = heightToNormalMap(hCtx, size, size, 2.5);

    const set: PBRTextureSet = {
      map: canvasToTexture(albedoCanvas, 4, 4),
      normalMap: dataTextureFromCanvas(normalCanvas, 4, 4),
      roughnessMap: dataTextureFromCanvas(roughCanvas, 4, 4)
    };

    this.cache.set(key, set);
    return set;
  }

  /**
   * Generates Rusted Corrugated Shipping Container Metal Textures.
   */
  public static createRustedCorrugatedMetal(
    colorScheme: 'olive' | 'blue' | 'red' | 'tan' = 'olive',
    size = 512
  ): PBRTextureSet {
    const key = `corrugated_${colorScheme}_${size}`;
    if (this.cache.has(key)) return this.cache.get(key);

    const albedoCanvas = document.createElement('canvas');
    albedoCanvas.width = size;
    albedoCanvas.height = size;
    const aCtx = albedoCanvas.getContext('2d')!;

    const heightCanvas = document.createElement('canvas');
    heightCanvas.width = size;
    heightCanvas.height = size;
    const hCtx = heightCanvas.getContext('2d')!;

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = size;
    roughCanvas.height = size;
    const rCtx = roughCanvas.getContext('2d')!;

    const metalCanvas = document.createElement('canvas');
    metalCanvas.width = size;
    metalCanvas.height = size;
    const mCtx = metalCanvas.getContext('2d')!;

    const aData = aCtx.createImageData(size, size);
    const hData = hCtx.createImageData(size, size);
    const rData = rCtx.createImageData(size, size);
    const mData = mCtx.createImageData(size, size);

    // Color definitions
    let baseColor = [65, 80, 50]; // olive
    if (colorScheme === 'blue') baseColor = [35, 65, 95];
    if (colorScheme === 'red') baseColor = [130, 40, 30];
    if (colorScheme === 'tan') baseColor = [140, 120, 85];

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        const nx = x / size;
        const ny = y / size;

        // Corrugated vertical wave profile (ribs every 1/8th of width)
        const corrugationPhase = (nx * 16) % 1.0;
        const corrugation = Math.sin(corrugationPhase * Math.PI * 2) * 0.5 + 0.5;

        // Rust noise mask
        const rNoise1 = fbm(rustNoise, nx * 8, ny * 8, 4, 0.6);
        const rNoise2 = fbm(rustNoise, nx * 24, ny * 24, 3, 0.5);
        const rustMask = Math.max(0, Math.min(1, (rNoise1 * 0.7 + rNoise2 * 0.3 + (ny * 0.25) - 0.45) * 2.2));

        // Scratches & metal wear
        const sVal = Math.abs(fbm(scratchNoise, nx * 40, ny * 40, 2));
        const isScratch = sVal < 0.04 ? 1.0 : 0.0;

        // Base paint with ambient dirt gradient
        const dirtGradient = 1.0 - (ny * 0.2);
        let cr = baseColor[0] * dirtGradient * (0.85 + rNoise2 * 0.3);
        let cg = baseColor[1] * dirtGradient * (0.85 + rNoise2 * 0.3);
        let cb = baseColor[2] * dirtGradient * (0.85 + rNoise2 * 0.3);

        // Rust coloring (oxidized reddish-brown and dark crust)
        const rustR = 120 + rNoise2 * 40;
        const rustG = 50 + rNoise2 * 20;
        const rustB = 25 + rNoise2 * 10;

        // Blend rust
        cr = cr * (1 - rustMask) + rustR * rustMask;
        cg = cg * (1 - rustMask) + rustG * rustMask;
        cb = cb * (1 - rustMask) + rustB * rustMask;

        // Scratches expose raw steel
        if (isScratch > 0.5 && rustMask < 0.4) {
          cr = 160 + rNoise2 * 30;
          cg = 165 + rNoise2 * 30;
          cb = 170 + rNoise2 * 30;
        }

        aData.data[idx] = Math.min(255, Math.max(0, Math.floor(cr)));
        aData.data[idx + 1] = Math.min(255, Math.max(0, Math.floor(cg)));
        aData.data[idx + 2] = Math.min(255, Math.max(0, Math.floor(cb)));
        aData.data[idx + 3] = 255;

        // Height (Corrugation ribs + rust roughness pits)
        const heightVal = Math.floor((corrugation * 0.65 + (1 - rustMask * 0.2) * 0.25 + rNoise2 * 0.1) * 255);
        hData.data[idx] = heightVal;
        hData.data[idx + 1] = heightVal;
        hData.data[idx + 2] = heightVal;
        hData.data[idx + 3] = 255;

        // Roughness: Paint is semi-glossy (0.45), rust is rough (0.9), scratches are polished (0.25)
        let rough = 0.45 * (1 - rustMask) + 0.88 * rustMask;
        if (isScratch > 0.5) rough = 0.28;
        const rByte = Math.floor(rough * 255);
        rData.data[idx] = rByte;
        rData.data[idx + 1] = rByte;
        rData.data[idx + 2] = rByte;
        rData.data[idx + 3] = 255;

        // Metalness: Paint is non-metal (0.05), rust is 0.1, exposed steel scratch is 0.95
        let metal = 0.05 * (1 - rustMask) + 0.12 * rustMask;
        if (isScratch > 0.5) metal = 0.92;
        const mByte = Math.floor(metal * 255);
        mData.data[idx] = mByte;
        mData.data[idx + 1] = mByte;
        mData.data[idx + 2] = mByte;
        mData.data[idx + 3] = 255;
      }
    }

    aCtx.putImageData(aData, 0, 0);
    hCtx.putImageData(hData, 0, 0);
    rCtx.putImageData(rData, 0, 0);
    mCtx.putImageData(mData, 0, 0);

    const normalCanvas = heightToNormalMap(hCtx, size, size, 3.5);

    const set: PBRTextureSet = {
      map: canvasToTexture(albedoCanvas, 1, 1),
      normalMap: dataTextureFromCanvas(normalCanvas, 1, 1),
      roughnessMap: dataTextureFromCanvas(roughCanvas, 1, 1),
      metalnessMap: dataTextureFromCanvas(metalCanvas, 1, 1)
    };

    this.cache.set(key, set);
    return set;
  }

  /**
   * Generates Scratched Gunmetal Steel PBR Textures (anisotropic micro-scratches, parkerized black steel).
   */
  public static createScratchedGunmetal(size = 512): PBRTextureSet {
    const key = `gunmetal_${size}`;
    if (this.cache.has(key)) return this.cache.get(key);

    const albedoCanvas = document.createElement('canvas');
    albedoCanvas.width = size;
    albedoCanvas.height = size;
    const aCtx = albedoCanvas.getContext('2d')!;

    const heightCanvas = document.createElement('canvas');
    heightCanvas.width = size;
    heightCanvas.height = size;
    const hCtx = heightCanvas.getContext('2d')!;

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = size;
    roughCanvas.height = size;
    const rCtx = roughCanvas.getContext('2d')!;

    const metalCanvas = document.createElement('canvas');
    metalCanvas.width = size;
    metalCanvas.height = size;
    const mCtx = metalCanvas.getContext('2d')!;

    const aData = aCtx.createImageData(size, size);
    const hData = hCtx.createImageData(size, size);
    const rData = rCtx.createImageData(size, size);
    const mData = mCtx.createImageData(size, size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        const nx = x / size;
        const ny = y / size;

        // Anisotropic fine brushed lines
        const brush = Math.sin(ny * size * 2.5) * 0.03;
        const noiseVal = fbm(scratchNoise, nx * 64, ny * 64, 3, 0.6);

        // Fine scratches
        const s1 = Math.abs(fbm(scratchNoise, nx * 30, ny * 30, 2));
        const s2 = Math.abs(fbm(defaultNoise, nx * 50, ny * 50, 2));
        const isScratch = (s1 < 0.02 || s2 < 0.015) ? 0.35 : 0.0;

        // Gunmetal tone (deep charcoal blue-grey with silver scratch highlights)
        const tone = 0.16 + noiseVal * 0.06 + brush + isScratch;
        const r = Math.floor(tone * 180);
        const g = Math.floor(tone * 190);
        const b = Math.floor(tone * 205);

        aData.data[idx] = Math.min(255, r);
        aData.data[idx + 1] = Math.min(255, g);
        aData.data[idx + 2] = Math.min(255, b);
        aData.data[idx + 3] = 255;

        // Height
        const heightVal = Math.floor((0.5 + noiseVal * 0.1 - (isScratch > 0 ? 0.2 : 0)) * 255);
        hData.data[idx] = heightVal;
        hData.data[idx + 1] = heightVal;
        hData.data[idx + 2] = heightVal;
        hData.data[idx + 3] = 255;

        // Roughness: Scratches are sharper (0.22), base gunmetal is satin matte (0.36)
        const rough = Math.max(0.18, 0.36 - isScratch * 0.4 + noiseVal * 0.05);
        const rByte = Math.floor(rough * 255);
        rData.data[idx] = rByte;
        rData.data[idx + 1] = rByte;
        rData.data[idx + 2] = rByte;
        rData.data[idx + 3] = 255;

        // Metalness: Gunmetal steel is 0.88 - 0.95
        const metal = Math.min(0.98, 0.88 + isScratch * 0.1);
        const mByte = Math.floor(metal * 255);
        mData.data[idx] = mByte;
        mData.data[idx + 1] = mByte;
        mData.data[idx + 2] = mByte;
        mData.data[idx + 3] = 255;
      }
    }

    aCtx.putImageData(aData, 0, 0);
    hCtx.putImageData(hData, 0, 0);
    rCtx.putImageData(rData, 0, 0);
    mCtx.putImageData(mData, 0, 0);

    const normalCanvas = heightToNormalMap(hCtx, size, size, 1.8);

    const set: PBRTextureSet = {
      map: canvasToTexture(albedoCanvas, 1, 1),
      normalMap: dataTextureFromCanvas(normalCanvas, 1, 1),
      roughnessMap: dataTextureFromCanvas(roughCanvas, 1, 1),
      metalnessMap: dataTextureFromCanvas(metalCanvas, 1, 1)
    };

    this.cache.set(key, set);
    return set;
  }

  /**
   * Generates Wet Asphalt with Puddle Specular Masks.
   */
  public static createWetAsphalt(size = 512): PBRTextureSet {
    const key = `wet_asphalt_${size}`;
    if (this.cache.has(key)) return this.cache.get(key);

    const albedoCanvas = document.createElement('canvas');
    albedoCanvas.width = size;
    albedoCanvas.height = size;
    const aCtx = albedoCanvas.getContext('2d')!;

    const heightCanvas = document.createElement('canvas');
    heightCanvas.width = size;
    heightCanvas.height = size;
    const hCtx = heightCanvas.getContext('2d')!;

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = size;
    roughCanvas.height = size;
    const rCtx = roughCanvas.getContext('2d')!;

    const aData = aCtx.createImageData(size, size);
    const hData = hCtx.createImageData(size, size);
    const rData = rCtx.createImageData(size, size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        const nx = x / size;
        const ny = y / size;

        // Asphalt gravel noise
        const gravel = cellularNoise(nx, ny, 32);
        const micro = fbm(scratchNoise, nx * 64, ny * 64, 3);

        // Puddle smooth pool mask
        const puddleNoise = fbm(defaultNoise, nx * 3.5, ny * 3.5, 4, 0.5);
        const isPuddle = Math.max(0, Math.min(1, (puddleNoise - 0.15) * 3.5));

        // Dry asphalt is dark grey (0.2), wet asphalt is darker (0.08) due to light absorption
        const dryTone = 0.18 + gravel * 0.08 + micro * 0.03;
        const wetTone = 0.07 + gravel * 0.02;
        const tone = dryTone * (1 - isPuddle) + wetTone * isPuddle;

        const byteTone = Math.floor(tone * 255);
        aData.data[idx] = byteTone;
        aData.data[idx + 1] = Math.floor(byteTone * 0.98);
        aData.data[idx + 2] = Math.floor(byteTone * 0.95);
        aData.data[idx + 3] = 255;

        // Height: gravel bumps flattened inside puddles
        const hVal = Math.floor(((1 - gravel) * 0.5 * (1 - isPuddle) + isPuddle * 0.1) * 255);
        hData.data[idx] = hVal;
        hData.data[idx + 1] = hVal;
        hData.data[idx + 2] = hVal;
        hData.data[idx + 3] = 255;

        // Roughness: Dry is coarse (0.88), puddles are glass-smooth (0.04)
        const rough = 0.88 * (1 - isPuddle) + 0.04 * isPuddle;
        const rByte = Math.floor(rough * 255);
        rData.data[idx] = rByte;
        rData.data[idx + 1] = rByte;
        rData.data[idx + 2] = rByte;
        rData.data[idx + 3] = 255;
      }
    }

    aCtx.putImageData(aData, 0, 0);
    hCtx.putImageData(hData, 0, 0);
    rCtx.putImageData(rData, 0, 0);

    const normalCanvas = heightToNormalMap(hCtx, size, size, 2.2);

    const set: PBRTextureSet = {
      map: canvasToTexture(albedoCanvas, 8, 8),
      normalMap: dataTextureFromCanvas(normalCanvas, 8, 8),
      roughnessMap: dataTextureFromCanvas(roughCanvas, 8, 8)
    };

    this.cache.set(key, set);
    return set;
  }

  /**
   * Generates Military Caution Hazard Stripes and Stencils.
   */
  public static createHazardStripes(size = 512): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    // 45 degree yellow and black diagonal stripes
    const stripeWidth = size / 8;
    ctx.fillStyle = '#1c1c1c';
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = '#ffb300';
    for (let i = -size; i < size * 2; i += stripeWidth * 2) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + stripeWidth, 0);
      ctx.lineTo(i + stripeWidth - size, size);
      ctx.lineTo(i - size, size);
      ctx.closePath();
      ctx.fill();
    }

    // Weathering & grunge overlay
    const imgData = ctx.getImageData(0, 0, size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        const noiseVal = fbm(scratchNoise, (x / size) * 16, (y / size) * 16, 3);
        const grunge = 0.75 + noiseVal * 0.35;
        imgData.data[idx] = Math.floor(imgData.data[idx] * grunge);
        imgData.data[idx + 1] = Math.floor(imgData.data[idx + 1] * grunge);
        imgData.data[idx + 2] = Math.floor(imgData.data[idx + 2] * grunge);
      }
    }
    ctx.putImageData(imgData, 0, 0);

    return canvasToTexture(canvas, 1, 1);
  }

  /**
   * Generates Weathered Wood Military Supply Crate Texture.
   */
  public static createWoodCrate(size = 512): PBRTextureSet {
    const key = `wood_crate_${size}`;
    if (this.cache.has(key)) return this.cache.get(key);

    const albedoCanvas = document.createElement('canvas');
    albedoCanvas.width = size;
    albedoCanvas.height = size;
    const aCtx = albedoCanvas.getContext('2d')!;

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = size;
    roughCanvas.height = size;
    const rCtx = roughCanvas.getContext('2d')!;

    // Planks background
    aCtx.fillStyle = '#5c452d';
    aCtx.fillRect(0, 0, size, size);

    const numPlanks = 5;
    const plankHeight = size / numPlanks;
    const aData = aCtx.getImageData(0, 0, size, size);

    for (let y = 0; y < size; y++) {
      const plankIdx = Math.floor(y / plankHeight);
      const isPlankGap = (y % plankHeight < 4) || (y % plankHeight > plankHeight - 4);

      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        const nx = x / size;
        const ny = y / size;

        // Wood grain lines
        const grain = Math.sin(ny * 200 + defaultNoise(nx * 12, ny * 4) * 10) * 0.1;
        const woodNoise = fbm(defaultNoise, nx * 8 + plankIdx * 2, ny * 2, 4);

        let tone = 0.5 + woodNoise * 0.2 + grain;
        if (isPlankGap) tone *= 0.35;

        aData.data[idx] = Math.floor(tone * 140);
        aData.data[idx + 1] = Math.floor(tone * 105);
        aData.data[idx + 2] = Math.floor(tone * 70);
        aData.data[idx + 3] = 255;
      }
    }
    aCtx.putImageData(aData, 0, 0);

    // Stencil text: "US ORD - EXPLOSIVES 1.1D"
    aCtx.fillStyle = 'rgba(20, 20, 20, 0.75)';
    aCtx.font = 'bold 36px monospace';
    aCtx.textAlign = 'center';
    aCtx.fillText('US ORD - CLASS 1.1D', size / 2, size / 2 - 20);
    aCtx.font = '24px monospace';
    aCtx.fillText('LOT NO. 8839-B4', size / 2, size / 2 + 25);

    // Nails on corners
    aCtx.fillStyle = '#222222';
    for (let py = 0; py < size; py += plankHeight) {
      aCtx.beginPath();
      aCtx.arc(16, py + plankHeight / 2, 5, 0, Math.PI * 2);
      aCtx.arc(size - 16, py + plankHeight / 2, 5, 0, Math.PI * 2);
      aCtx.fill();
    }

    // Roughness
    const rData = rCtx.createImageData(size, size);
    for (let i = 0; i < rData.data.length; i += 4) {
      rData.data[i] = 190;
      rData.data[i + 1] = 190;
      rData.data[i + 2] = 190;
      rData.data[i + 3] = 255;
    }
    rCtx.putImageData(rData, 0, 0);

    const normalCanvas = heightToNormalMap(aCtx, size, size, 1.5);

    const set: PBRTextureSet = {
      map: canvasToTexture(albedoCanvas, 1, 1),
      normalMap: dataTextureFromCanvas(normalCanvas, 1, 1),
      roughnessMap: dataTextureFromCanvas(roughCanvas, 1, 1)
    };

    this.cache.set(key, set);
    return set;
  }

  /**
   * Generates Multicam / Digital Camo Uniform Fabric Texture.
   */
  public static createCamoFabric(size = 256): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const palette = [
      [90, 85, 65],   // Coyote tan
      [55, 65, 45],   // Olive foliage
      [40, 42, 35],   // Dark earth
      [120, 115, 90], // Pale khaki
      [28, 28, 25]    // Charcoal shadow
    ];

    const imgData = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        const nx = x / size;
        const ny = y / size;

        const n1 = fbm(defaultNoise, nx * 6, ny * 6, 3);
        const n2 = fbm(rustNoise, nx * 14, ny * 14, 2);
        const val = (n1 * 0.6 + n2 * 0.4 + 1) * 0.5;

        const colorIdx = Math.min(palette.length - 1, Math.floor(val * palette.length));
        const col = palette[colorIdx];

        // Fabric weave micro-pattern
        const weave = ((x % 2 === 0) !== (y % 2 === 0)) ? 1.06 : 0.94;

        imgData.data[idx] = Math.floor(col[0] * weave);
        imgData.data[idx + 1] = Math.floor(col[1] * weave);
        imgData.data[idx + 2] = Math.floor(col[2] * weave);
        imgData.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);

    return canvasToTexture(canvas, 4, 4);
  }

  /**
   * Generates Holographic Reticle Sight Sprite (68 MOA outer ring with quadrant ticks & 1 MOA dot).
   */
  public static createHoloReticle(size = 256): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const cx = size / 2;
    const cy = size / 2;
    const radius = size * 0.36;

    ctx.clearRect(0, 0, size, size);

    // Glowing outer circle
    ctx.strokeStyle = '#ff2a18';
    ctx.lineWidth = 4;
    ctx.shadowColor = '#ff3300';
    ctx.shadowBlur = 12;

    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();

    // 4 Quadrant tick marks
    const tickLen = size * 0.08;
    ctx.beginPath();
    // Top
    ctx.moveTo(cx, cy - radius - tickLen * 0.5);
    ctx.lineTo(cx, cy - radius + tickLen * 0.5);
    // Bottom
    ctx.moveTo(cx, cy + radius - tickLen * 0.5);
    ctx.lineTo(cx, cy + radius + tickLen * 0.5);
    // Left
    ctx.moveTo(cx - radius - tickLen * 0.5, cy);
    ctx.lineTo(cx - radius + tickLen * 0.5, cy);
    // Right
    ctx.moveTo(cx + radius - tickLen * 0.5, cy);
    ctx.lineTo(cx + radius + tickLen * 0.5, cy);
    ctx.stroke();

    // Center 1 MOA dot
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#ff2200';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /**
   * Generates Muzzle Flash 4-Point Star Flame Sprite.
   */
  public static createMuzzleFlashSprite(size = 256): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const cx = size / 2;
    const cy = size / 2;

    const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, size * 0.48);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.15, 'rgba(255, 220, 120, 0.95)');
    grad.addColorStop(0.4, 'rgba(255, 120, 20, 0.7)');
    grad.addColorStop(0.7, 'rgba(200, 40, 5, 0.3)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // 4 sharp flame spikes
    ctx.fillStyle = 'rgba(255, 240, 200, 0.85)';
    ctx.beginPath();
    // Horizontal spike
    ctx.ellipse(cx, cy, size * 0.48, size * 0.06, 0, 0, Math.PI * 2);
    // Vertical spike
    ctx.ellipse(cx, cy, size * 0.06, size * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /**
   * Generates Soft Volumetric Smoke Particle Sprite.
   */
  public static createSmokeSprite(size = 128): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const cx = size / 2;
    const cy = size / 2;

    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.48);
    grad.addColorStop(0.0, 'rgba(200, 200, 200, 0.6)');
    grad.addColorStop(0.4, 'rgba(150, 150, 150, 0.35)');
    grad.addColorStop(0.75, 'rgba(90, 90, 90, 0.12)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    return new THREE.CanvasTexture(canvas);
  }

  /**
   * Generates Intense Glowing Spark Particle Sprite.
   */
  public static createSparkSprite(size = 64): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const cx = size / 2;
    const cy = size / 2;

    const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, size * 0.48);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.2, 'rgba(255, 200, 80, 0.9)');
    grad.addColorStop(0.5, 'rgba(255, 100, 10, 0.4)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    return new THREE.CanvasTexture(canvas);
  }

  /**
   * Generates Soft Airborne Dust Mote Sprite.
   */
  public static createDustSprite(size = 32): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const cx = size / 2;
    const cy = size / 2;

    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.45);
    grad.addColorStop(0.0, 'rgba(255, 255, 235, 0.8)');
    grad.addColorStop(0.5, 'rgba(220, 220, 200, 0.3)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    return new THREE.CanvasTexture(canvas);
  }

  /**
   * Generates Blood Splatter Decal Texture.
   */
  public static createBloodSplatter(size = 256): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const cx = size / 2;
    const cy = size / 2;

    ctx.clearRect(0, 0, size, size);

    // Coagulated dark red center
    ctx.fillStyle = 'rgba(95, 8, 8, 0.92)';
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.2, 0, Math.PI * 2);
    ctx.fill();

    // Radiating droplets & splatters
    for (let i = 0; i < 28; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = size * (0.15 + Math.random() * 0.32);
      const dropRadius = 2 + Math.random() * 8;

      ctx.fillStyle = `rgba(${70 + Math.floor(Math.random() * 40)}, 4, 4, ${0.7 + Math.random() * 0.3})`;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(angle) * dist, cy + Math.sin(angle) * dist, dropRadius, 0, Math.PI * 2);
      ctx.fill();
    }

    return new THREE.CanvasTexture(canvas);
  }
}
