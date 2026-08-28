import * as THREE from 'three';
import { EnemyFaction } from '../types/combat';

/**
 * High-performance procedural military textures generated using HTML5 Canvas.
 * Cached singleton instances prevent redundant generation and GPU memory bloat.
 */
export class ProceduralTextures {
  private static camoCache = new Map<EnemyFaction, THREE.CanvasTexture>();
  private static plateCarrierTexture: THREE.CanvasTexture | null = null;
  private static helmetKevlarTexture: THREE.CanvasTexture | null = null;
  private static weaponMetalTexture: THREE.CanvasTexture | null = null;
  private static balaclavaTexture: THREE.CanvasTexture | null = null;
  private static bloodSplatterTextures: THREE.CanvasTexture[] = [];
  private static muzzleFlashTexture: THREE.CanvasTexture | null = null;
  private static eyeLensTexture: THREE.CanvasTexture | null = null;

  /**
   * Generates realistic military camouflage patterns
   */
  public static getCamoTexture(faction: EnemyFaction = 'SHADOW_COMPANY'): THREE.CanvasTexture {
    if (this.camoCache.has(faction)) {
      return this.camoCache.get(faction)!;
    }

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    if (faction === 'SHADOW_COMPANY') {
      // Modern Warfare Shadow Company MultiCam Black / Charcoal / Dark Slate
      ctx.fillStyle = '#181a1c';
      ctx.fillRect(0, 0, 512, 512);

      const colors = ['#22252a', '#2c3038', '#141618', '#383d47', '#0d0e10'];
      for (let i = 0; i < 400; i++) {
        ctx.fillStyle = colors[Math.floor(Math.random() * colors.length)];
        ctx.beginPath();
        const x = Math.random() * 512;
        const y = Math.random() * 512;
        const radius = 15 + Math.random() * 45;
        const stretchX = 0.5 + Math.random() * 1.5;
        const stretchY = 0.5 + Math.random() * 1.5;
        ctx.ellipse(x, y, radius * stretchX, radius * stretchY, Math.random() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (faction === 'SPETSNAZ') {
      // Russian EMR / Flora Olive, Khaki, Dark Pine Green, Russet Brown
      ctx.fillStyle = '#2f3b28';
      ctx.fillRect(0, 0, 512, 512);

      const colors = ['#1e2918', '#404f32', '#1a2113', '#4d4631', '#26241b'];
      for (let i = 0; i < 500; i++) {
        ctx.fillStyle = colors[Math.floor(Math.random() * colors.length)];
        ctx.beginPath();
        const x = Math.random() * 512;
        const y = Math.random() * 512;
        const radius = 12 + Math.random() * 40;
        ctx.ellipse(x, y, radius * 1.4, radius * 0.8, Math.random() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Urban Mercenary Digital Camo
      ctx.fillStyle = '#3a3f47';
      ctx.fillRect(0, 0, 512, 512);

      const colors = ['#24272c', '#4e555f', '#1b1d21', '#6b7482', '#2f343b'];
      const tileSize = 8;
      for (let x = 0; x < 512; x += tileSize) {
        for (let y = 0; y < 512; y += tileSize) {
          if (Math.random() > 0.4) {
            ctx.fillStyle = colors[Math.floor(Math.random() * colors.length)];
            ctx.fillRect(x, y, tileSize, tileSize);
          }
        }
      }
    }

    // Add fine fabric micro-weave noise
    const imgData = ctx.getImageData(0, 0, 512, 512);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      const noise = (Math.random() - 0.5) * 14;
      data[i] = Math.min(255, Math.max(0, data[i] + noise));
      data[i + 1] = Math.min(255, Math.max(0, data[i + 1] + noise));
      data[i + 2] = Math.min(255, Math.max(0, data[i + 2] + noise));
    }
    ctx.putImageData(imgData, 0, 0);

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(2, 2);
    this.camoCache.set(faction, texture);
    return texture;
  }

  /**
   * Plate carrier Cordura nylon with horizontal MOLLE webbing straps
   */
  public static getPlateCarrierTexture(): THREE.CanvasTexture {
    if (this.plateCarrierTexture) return this.plateCarrierTexture;

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    // Base dark tactical Cordura nylon
    ctx.fillStyle = '#1c1e22';
    ctx.fillRect(0, 0, 256, 256);

    // MOLLE Webbing straps (horizontal dark textured bars with vertical stitching)
    ctx.fillStyle = '#141618';
    const rowHeight = 24;
    const strapHeight = 14;

    for (let y = 10; y < 256; y += rowHeight) {
      ctx.fillStyle = '#15171a';
      ctx.fillRect(0, y, 256, strapHeight);

      // Webbing stitch lines every 28px
      ctx.fillStyle = '#2d333b';
      for (let x = 14; x < 256; x += 28) {
        ctx.fillRect(x, y - 2, 2, strapHeight + 4);
      }
    }

    // Velcro patch rectangle in upper center
    ctx.fillStyle = '#22252a';
    ctx.fillRect(48, 12, 160, 36);
    ctx.strokeStyle = '#2d323b';
    ctx.lineWidth = 2;
    ctx.strokeRect(48, 12, 160, 36);

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    this.plateCarrierTexture = texture;
    return texture;
  }

  /**
   * Ballistic Helmet Kevlar / Matte Carbon Texture
   */
  public static getHelmetKevlarTexture(): THREE.CanvasTexture {
    if (this.helmetKevlarTexture) return this.helmetKevlarTexture;

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#1a1d20';
    ctx.fillRect(0, 0, 256, 256);

    // Cross-hatch carbon weave
    ctx.strokeStyle = '#262b30';
    ctx.lineWidth = 1;
    for (let i = 0; i < 256; i += 4) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }

    const texture = new THREE.CanvasTexture(canvas);
    this.helmetKevlarTexture = texture;
    return texture;
  }

  /**
   * Metallic gunmetal weapon finish with polymer stippling and rail grooves
   */
  public static getWeaponTexture(): THREE.CanvasTexture {
    if (this.weaponMetalTexture) return this.weaponMetalTexture;

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    // Matte gunmetal grey
    ctx.fillStyle = '#1e2124';
    ctx.fillRect(0, 0, 256, 256);

    // Picatinny rail slots
    ctx.fillStyle = '#121416';
    for (let x = 0; x < 256; x += 12) {
      ctx.fillRect(x, 0, 6, 256);
    }

    // Subtle brushed metal streaks
    ctx.strokeStyle = '#2b2f34';
    ctx.lineWidth = 1;
    for (let i = 0; i < 60; i++) {
      const y = Math.random() * 256;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }

    const texture = new THREE.CanvasTexture(canvas);
    this.weaponMetalTexture = texture;
    return texture;
  }

  /**
   * Tactical Balaclava & Mask Texture
   */
  public static getBalaclavaTexture(): THREE.CanvasTexture {
    if (this.balaclavaTexture) return this.balaclavaTexture;

    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#121315';
    ctx.fillRect(0, 0, 128, 128);

    // Eye aperture zone with dark tactical mesh
    ctx.fillStyle = '#1c1f24';
    ctx.fillRect(24, 44, 80, 24);

    const texture = new THREE.CanvasTexture(canvas);
    this.balaclavaTexture = texture;
    return texture;
  }

  /**
   * Optical night vision / holographic lens texture with glowing reticle / glass tint
   */
  public static getEyeLensTexture(): THREE.CanvasTexture {
    if (this.eyeLensTexture) return this.eyeLensTexture;

    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, '#00ffcc');
    grad.addColorStop(0.5, '#008877');
    grad.addColorStop(1, '#002220');

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);

    const texture = new THREE.CanvasTexture(canvas);
    this.eyeLensTexture = texture;
    return texture;
  }

  /**
   * Procedural Blood Splatter Decals (Multiple variations)
   */
  public static getBloodSplatterTexture(index: number = 0): THREE.CanvasTexture {
    if (this.bloodSplatterTextures.length > 0 && this.bloodSplatterTextures[index % this.bloodSplatterTextures.length]) {
      return this.bloodSplatterTextures[index % this.bloodSplatterTextures.length];
    }

    for (let variant = 0; variant < 4; variant++) {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d')!;

      ctx.clearRect(0, 0, 256, 256);

      const centerX = 128;
      const centerY = 128;

      // Central viscous pool
      const poolGrad = ctx.createRadialGradient(centerX, centerY, 5, centerX, centerY, 50);
      poolGrad.addColorStop(0, '#550005');
      poolGrad.addColorStop(0.6, '#88000a');
      poolGrad.addColorStop(1, 'rgba(120, 0, 10, 0)');

      ctx.fillStyle = poolGrad;
      ctx.beginPath();
      ctx.arc(centerX, centerY, 55, 0, Math.PI * 2);
      ctx.fill();

      // Radiating droplets and splatter streaks
      const splatterCount = 35 + variant * 10;
      for (let s = 0; s < splatterCount; s++) {
        const angle = Math.random() * Math.PI * 2;
        const dist = 20 + Math.random() * 95;
        const dropX = centerX + Math.cos(angle) * dist;
        const dropY = centerY + Math.sin(angle) * dist;
        const dropSize = 2 + Math.random() * 9 * (1 - dist / 120);

        ctx.fillStyle = Math.random() > 0.3 ? '#6b0008' : '#94000f';
        ctx.beginPath();
        ctx.ellipse(dropX, dropY, dropSize * 1.5, dropSize * 0.8, angle, 0, Math.PI * 2);
        ctx.fill();

        // Tendril / streak line back to center
        if (Math.random() > 0.6) {
          ctx.strokeStyle = '#750009';
          ctx.lineWidth = 1.5 + Math.random() * 2;
          ctx.beginPath();
          ctx.moveTo(centerX + Math.cos(angle) * (dist * 0.3), centerY + Math.sin(angle) * (dist * 0.3));
          ctx.lineTo(dropX, dropY);
          ctx.stroke();
        }
      }

      const texture = new THREE.CanvasTexture(canvas);
      this.bloodSplatterTextures.push(texture);
    }

    return this.bloodSplatterTextures[index % this.bloodSplatterTextures.length];
  }

  /**
   * Explosive incandescent muzzle flash sprite texture
   */
  public static getMuzzleFlashTexture(): THREE.CanvasTexture {
    if (this.muzzleFlashTexture) return this.muzzleFlashTexture;

    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, 128, 128);

    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.2, '#fff3a8');
    grad.addColorStop(0.5, '#ff8800');
    grad.addColorStop(0.8, '#cc2200');
    grad.addColorStop(1, 'rgba(200, 30, 0, 0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(64, 64, 60, 0, Math.PI * 2);
    ctx.fill();

    // Starburst spikes
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    for (let a = 0; a < 8; a++) {
      const angle = (a * Math.PI) / 4;
      const len = 35 + (a % 2 === 0 ? 25 : 10);
      ctx.beginPath();
      ctx.moveTo(64 - Math.cos(angle) * 10, 64 - Math.sin(angle) * 10);
      ctx.lineTo(64 + Math.cos(angle) * len, 64 + Math.sin(angle) * len);
      ctx.stroke();
    }

    const texture = new THREE.CanvasTexture(canvas);
    this.muzzleFlashTexture = texture;
    return texture;
  }

  /**
   * Cleanup all textures on application teardown
   */
  public static disposeAll(): void {
    this.camoCache.forEach(t => t.dispose());
    this.camoCache.clear();
    this.plateCarrierTexture?.dispose();
    this.plateCarrierTexture = null;
    this.helmetKevlarTexture?.dispose();
    this.helmetKevlarTexture = null;
    this.weaponMetalTexture?.dispose();
    this.weaponMetalTexture = null;
    this.balaclavaTexture?.dispose();
    this.balaclavaTexture = null;
    this.eyeLensTexture?.dispose();
    this.eyeLensTexture = null;
    this.bloodSplatterTextures.forEach(t => t.dispose());
    this.bloodSplatterTextures = [];
    this.muzzleFlashTexture?.dispose();
    this.muzzleFlashTexture = null;
  }
}
