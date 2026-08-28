import * as THREE from 'three';
import { TextureGenerator, PBRTextureSet } from './TextureGenerator';

/**
 * Shared PBR Material Kit with Named Roles.
 * Manages reusable, performant PBR materials across weapons, compound architecture,
 * and particle VFX to minimize WebGL state changes and shader recompilation.
 */
export class MaterialKit {
  private static instance: MaterialKit;
  private materials: Map<string, THREE.Material> = new Map();

  private constructor() {
    this.initMaterials();
  }

  public static getInstance(): MaterialKit {
    if (!MaterialKit.instance) {
      MaterialKit.instance = new MaterialKit();
    }
    return MaterialKit.instance;
  }

  private initMaterials() {
    // 1. Concrete Wall
    const concreteTex = TextureGenerator.createWeatheredConcrete(512);
    const concreteWall = new THREE.MeshStandardMaterial({
      map: concreteTex.map,
      normalMap: concreteTex.normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: concreteTex.roughnessMap,
      roughness: 0.88,
      metalness: 0.05,
      name: 'concreteWall'
    });
    this.materials.set('concreteWall', concreteWall);

    // 2. Concrete Floor / Wet Asphalt
    const asphaltTex = TextureGenerator.createWetAsphalt(512);
    const concreteFloor = new THREE.MeshStandardMaterial({
      map: asphaltTex.map,
      normalMap: asphaltTex.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: asphaltTex.roughnessMap,
      roughness: 0.8,
      metalness: 0.08,
      name: 'concreteFloor'
    });
    this.materials.set('concreteFloor', concreteFloor);

    // 3. Shipping Container Rusted Metals (Olive, Blue, Red, Tan)
    const containerOliveTex = TextureGenerator.createRustedCorrugatedMetal('olive', 512);
    const shippingContainerOlive = new THREE.MeshStandardMaterial({
      map: containerOliveTex.map,
      normalMap: containerOliveTex.normalMap,
      normalScale: new THREE.Vector2(1.8, 1.8),
      roughnessMap: containerOliveTex.roughnessMap,
      metalnessMap: containerOliveTex.metalnessMap,
      roughness: 0.7,
      metalness: 0.45,
      name: 'shippingContainerOlive'
    });
    this.materials.set('rustyMetal', shippingContainerOlive);
    this.materials.set('shippingContainerOlive', shippingContainerOlive);

    const containerBlueTex = TextureGenerator.createRustedCorrugatedMetal('blue', 512);
    const shippingContainerBlue = new THREE.MeshStandardMaterial({
      map: containerBlueTex.map,
      normalMap: containerBlueTex.normalMap,
      normalScale: new THREE.Vector2(1.8, 1.8),
      roughnessMap: containerBlueTex.roughnessMap,
      metalnessMap: containerBlueTex.metalnessMap,
      roughness: 0.7,
      metalness: 0.45,
      name: 'shippingContainerBlue'
    });
    this.materials.set('shippingContainerBlue', shippingContainerBlue);

    const containerRedTex = TextureGenerator.createRustedCorrugatedMetal('red', 512);
    const shippingContainerRed = new THREE.MeshStandardMaterial({
      map: containerRedTex.map,
      normalMap: containerRedTex.normalMap,
      normalScale: new THREE.Vector2(1.8, 1.8),
      roughnessMap: containerRedTex.roughnessMap,
      metalnessMap: containerRedTex.metalnessMap,
      roughness: 0.7,
      metalness: 0.45,
      name: 'shippingContainerRed'
    });
    this.materials.set('shippingContainerRed', shippingContainerRed);

    const containerTanTex = TextureGenerator.createRustedCorrugatedMetal('tan', 512);
    const shippingContainerTan = new THREE.MeshStandardMaterial({
      map: containerTanTex.map,
      normalMap: containerTanTex.normalMap,
      normalScale: new THREE.Vector2(1.8, 1.8),
      roughnessMap: containerTanTex.roughnessMap,
      metalnessMap: containerTanTex.metalnessMap,
      roughness: 0.7,
      metalness: 0.45,
      name: 'shippingContainerTan'
    });
    this.materials.set('shippingContainerTan', shippingContainerTan);

    // 4. Weapons Gunmetal Dark & Trim
    const gunmetalTex = TextureGenerator.createScratchedGunmetal(512);
    const gunmetalDark = new THREE.MeshStandardMaterial({
      map: gunmetalTex.map,
      normalMap: gunmetalTex.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: gunmetalTex.roughnessMap,
      metalnessMap: gunmetalTex.metalnessMap,
      roughness: 0.35,
      metalness: 0.88,
      name: 'gunmetalDark'
    });
    this.materials.set('gunmetalDark', gunmetalDark);

    const gunmetalTrim = new THREE.MeshStandardMaterial({
      color: 0x9098a0,
      metalness: 0.95,
      roughness: 0.22,
      normalMap: gunmetalTex.normalMap,
      normalScale: new THREE.Vector2(0.4, 0.4),
      name: 'gunmetalTrim'
    });
    this.materials.set('gunmetalTrim', gunmetalTrim);

    // 5. Polymer Dark (Receiver grips, stock, magazine body)
    const polymerDark = new THREE.MeshStandardMaterial({
      color: 0x1d1e20,
      roughness: 0.72,
      metalness: 0.08,
      name: 'polymerDark'
    });
    this.materials.set('polymerDark', polymerDark);

    // 6. Holographic Sight Reticle (Additive glowing red)
    const holoTex = TextureGenerator.createHoloReticle(256);
    const holoReticle = new THREE.MeshBasicMaterial({
      map: holoTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      name: 'holoReticle'
    });
    this.materials.set('holoReticle', holoReticle);

    // 7. Holographic Sight Lens Glass
    const holoGlass = new THREE.MeshPhysicalMaterial({
      color: 0x224455,
      transparent: true,
      opacity: 0.3,
      roughness: 0.05,
      metalness: 0.1,
      transmission: 0.65,
      ior: 1.52,
      reflectivity: 0.6,
      name: 'holoGlass'
    });
    this.materials.set('holoGlass', holoGlass);

    // 8. Laser Beam Material
    const laserBeam = new THREE.MeshBasicMaterial({
      color: 0xff1010,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      name: 'laserBeam'
    });
    this.materials.set('laserBeam', laserBeam);

    // 9. Wood Crate Material
    const woodTex = TextureGenerator.createWoodCrate(512);
    const woodCrate = new THREE.MeshStandardMaterial({
      map: woodTex.map,
      normalMap: woodTex.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: woodTex.roughnessMap,
      roughness: 0.85,
      metalness: 0.02,
      name: 'woodCrate'
    });
    this.materials.set('woodCrate', woodCrate);

    // 10. Camo Uniform Material
    const camoTex = TextureGenerator.createCamoFabric(256);
    const camoUniform = new THREE.MeshStandardMaterial({
      map: camoTex,
      roughness: 0.85,
      metalness: 0.0,
      name: 'camoUniform'
    });
    this.materials.set('camoUniform', camoUniform);

    // 11. Blood Splatter Decal Material
    const bloodTex = TextureGenerator.createBloodSplatter(256);
    const bloodSplatter = new THREE.MeshStandardMaterial({
      map: bloodTex,
      transparent: true,
      roughness: 0.15,
      metalness: 0.05,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      name: 'bloodSplatter'
    });
    this.materials.set('bloodSplatter', bloodSplatter);

    // 12. Water Puddle Specular Material
    const waterPuddle = new THREE.MeshStandardMaterial({
      color: 0x050a0f,
      roughness: 0.02,
      metalness: 0.1,
      transparent: true,
      opacity: 0.88,
      name: 'waterPuddle'
    });
    this.materials.set('waterPuddle', waterPuddle);

    // 13. Muzzle Flame Particle Material
    const muzzleTex = TextureGenerator.createMuzzleFlashSprite(256);
    const muzzleFlame = new THREE.MeshBasicMaterial({
      map: muzzleTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      name: 'muzzleFlame'
    });
    this.materials.set('muzzleFlame', muzzleFlame);

    // 14. Smoke Particle Material
    const smokeTex = TextureGenerator.createSmokeSprite(128);
    const smokeParticle = new THREE.MeshBasicMaterial({
      map: smokeTex,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      name: 'smokeParticle'
    });
    this.materials.set('smokeParticle', smokeParticle);

    // 15. Spark Particle Material
    const sparkTex = TextureGenerator.createSparkSprite(64);
    const sparkParticle = new THREE.MeshBasicMaterial({
      map: sparkTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      name: 'sparkParticle'
    });
    this.materials.set('sparkParticle', sparkParticle);

    // 16. Hazard Stripe Material
    const hazardTex = TextureGenerator.createHazardStripes(512);
    const hazardStripe = new THREE.MeshStandardMaterial({
      map: hazardTex,
      roughness: 0.65,
      metalness: 0.2,
      name: 'hazardStripe'
    });
    this.materials.set('hazardStripe', hazardStripe);

    // 17. Sandbag Material
    const sandbag = new THREE.MeshStandardMaterial({
      color: 0xa8906c,
      roughness: 0.95,
      metalness: 0.0,
      name: 'sandbag'
    });
    this.materials.set('sandbag', sandbag);

    // 18. Fluorescent Light Fixture Emissive Material
    const fluorescentLight = new THREE.MeshStandardMaterial({
      color: 0xeeffff,
      emissive: 0xddeeff,
      emissiveIntensity: 3.5,
      roughness: 0.1,
      metalness: 0.1,
      name: 'fluorescentLight'
    });
    this.materials.set('fluorescentLight', fluorescentLight);

    // 19. Explosive Red Fuel Barrel Material
    const redBarrel = new THREE.MeshStandardMaterial({
      color: 0xbd1818,
      roughness: 0.4,
      metalness: 0.6,
      name: 'redBarrel'
    });
    this.materials.set('redBarrel', redBarrel);

    // 20. Tactical Knife Blade Carbon Steel
    const carbonBlade = new THREE.MeshStandardMaterial({
      color: 0x1b1f23,
      metalness: 0.92,
      roughness: 0.18,
      name: 'carbonBlade'
    });
    this.materials.set('carbonBlade', carbonBlade);

    // 21. Tritium Night Sight Glow
    const tritiumGreen = new THREE.MeshBasicMaterial({
      color: 0x33ff44,
      name: 'tritiumGreen'
    });
    this.materials.set('tritiumGreen', tritiumGreen);

    // 22. Dust Mote Particle Material
    const dustTex = TextureGenerator.createDustSprite(32);
    const dustMote = new THREE.PointsMaterial({
      map: dustTex,
      size: 0.06,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      name: 'dustMote'
    });
    this.materials.set('dustMote', dustMote);
  }

  public get(name: string): THREE.Material {
    const mat = this.materials.get(name);
    if (!mat) {
      console.warn(`[MaterialKit] Material '${name}' not found, falling back to default.`);
      return this.materials.get('gunmetalDark')!;
    }
    return mat;
  }

  public getStandard(name: string): THREE.MeshStandardMaterial {
    return this.get(name) as THREE.MeshStandardMaterial;
  }

  public getBasic(name: string): THREE.MeshBasicMaterial {
    return this.get(name) as THREE.MeshBasicMaterial;
  }
}
