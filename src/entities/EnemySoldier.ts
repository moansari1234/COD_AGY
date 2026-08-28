import * as THREE from 'three';
import {
  EnemyFaction,
  EnemyState,
  HitboxZone,
  HitResult,
  HITBOX_MULTIPLIERS,
  AICombatStats
} from '../types/combat';
import { ProceduralTextures } from '../utils/ProceduralTextures';
import { CombatFXManager } from '../effects/CombatFX';
import { BloodFXManager } from '../effects/BloodFX';
import { TacticalVoiceAudio } from '../audio/TacticalVoiceAudio';

export interface SoldierConfig {
  id: string;
  faction?: EnemyFaction;
  position?: THREE.Vector3;
  rotationY?: number;
  stats?: Partial<AICombatStats>;
}

/**
 * Tactical Enemy AI Combatant with procedural 3D military mesh,
 * hierarchical procedural bone kinematics, localized hit reactions,
 * precision hitbox zones, and ragdoll death collapse.
 */
export class EnemySoldier {
  public readonly id: string;
  public readonly faction: EnemyFaction;
  public readonly group: THREE.Group;
  public state: EnemyState = 'PATROL';

  // Combat Stats & Health
  public maxHealth = 100;
  public health = 100;
  public armor = 50; // Plate carrier armor points (absorbs 35% torso damage)
  public isAlive = true;
  public isDying = false;
  public deathTime = 0;

  // AI Combat Parameters
  public stats: AICombatStats;

  // Hierarchy Nodes (Procedural Rig)
  public pelvisNode!: THREE.Group;
  public spineNode!: THREE.Group;
  public chestNode!: THREE.Group;
  public neckNode!: THREE.Group;
  public headNode!: THREE.Group;
  public leftShoulderNode!: THREE.Group;
  public leftUpperArmNode!: THREE.Group;
  public leftForearmNode!: THREE.Group;
  public leftHandNode!: THREE.Group;
  public rightShoulderNode!: THREE.Group;
  public rightUpperArmNode!: THREE.Group;
  public rightForearmNode!: THREE.Group;
  public rightHandNode!: THREE.Group;
  public weaponNode!: THREE.Group;
  public muzzlePointNode!: THREE.Group;
  public leftHipNode!: THREE.Group;
  public leftThighNode!: THREE.Group;
  public leftShinNode!: THREE.Group;
  public leftFootNode!: THREE.Group;
  public rightHipNode!: THREE.Group;
  public rightThighNode!: THREE.Group;
  public rightShinNode!: THREE.Group;
  public rightFootNode!: THREE.Group;

  // Hitbox Meshes
  public hitboxMeshes: THREE.Mesh[] = [];
  public headHitboxMesh!: THREE.Mesh;
  public torsoHitboxMesh!: THREE.Mesh;
  public limbsHitboxMeshes: THREE.Mesh[] = [];

  // Visual Effects & Lighting
  private muzzleFlashSprite!: THREE.Sprite;
  private muzzleLight!: THREE.PointLight;
  private laserPointerMesh!: THREE.Line;
  private flashDuration = 0;
  private isAiming = false;

  // Animation Kinematic Variables
  private animTimer = 0;
  private walkPhase = 0;
  private aimBlend = 0; // 0 = low ready / patrol, 1 = ADS aim
  private fireRecoil = 0;
  private flinchHead = new THREE.Vector3();
  private flinchTorso = new THREE.Vector3();
  private flinchLegs = 0;

  // Death Physics
  private deathPhase = 0;
  private deathVelocity = new THREE.Vector3();
  private deathAngularVel = new THREE.Vector3();
  private droppedWeaponMesh: THREE.Group | null = null;
  private droppedWeaponVel = new THREE.Vector3();
  private droppedWeaponRotVel = new THREE.Vector3();

  // Shared Materials
  private camoMaterial!: THREE.MeshStandardMaterial;
  private vestMaterial!: THREE.MeshStandardMaterial;
  private helmetMaterial!: THREE.MeshStandardMaterial;
  private weaponMaterial!: THREE.MeshStandardMaterial;
  private skinMaterial!: THREE.MeshStandardMaterial;
  private gearBlackMaterial!: THREE.MeshStandardMaterial;
  private eyeLensMaterial!: THREE.MeshStandardMaterial;

  constructor(scene: THREE.Scene, config: SoldierConfig) {
    this.id = config.id;
    this.faction = config.faction || 'SHADOW_COMPANY';

    this.stats = {
      accuracy: 0.045,          // Spread cone angle
      reactionTime: 0.28,       // Seconds before acquiring and firing
      fireRate: 9.0,            // 9 rounds/sec (~540 RPM)
      burstSize: 3,             // 3-round burst
      burstCooldown: 0.65,      // Pause between bursts
      health: 100,
      armor: 50,
      moveSpeed: 2.2,           // Walk m/s
      sprintSpeed: 4.8,         // Sprint m/s
      flankTendency: 0.65,
      retreatHealthThreshold: 25,
      ...config.stats
    };

    this.health = this.stats.health;
    this.maxHealth = this.stats.health;
    this.armor = this.stats.armor;

    this.group = new THREE.Group();
    this.group.name = `EnemySoldier_${this.id}`;

    if (config.position) {
      this.group.position.copy(config.position);
    }
    if (config.rotationY !== undefined) {
      this.group.rotation.y = config.rotationY;
    }

    // Initialize Materials
    this.initMaterials();

    // Build Procedural 3D Skeleton and Mesh
    this.buildProceduralSoldier();

    // Build Hitbox Volumes
    this.buildHitboxes();

    // Attach Muzzle Flash & Laser
    this.buildWeaponAttachments(scene);

    scene.add(this.group);
  }

  /**
   * Initializes high-fidelity tactical PBR materials with procedural textures
   */
  private initMaterials(): void {
    const camoTex = ProceduralTextures.getCamoTexture(this.faction);
    const vestTex = ProceduralTextures.getPlateCarrierTexture();
    const helmetTex = ProceduralTextures.getHelmetKevlarTexture();
    const weaponTex = ProceduralTextures.getWeaponTexture();
    const lensTex = ProceduralTextures.getEyeLensTexture();

    this.camoMaterial = new THREE.MeshStandardMaterial({
      map: camoTex,
      roughness: 0.85,
      metalness: 0.05,
      bumpScale: 0.03
    });

    this.vestMaterial = new THREE.MeshStandardMaterial({
      map: vestTex,
      roughness: 0.9,
      metalness: 0.1
    });

    this.helmetMaterial = new THREE.MeshStandardMaterial({
      map: helmetTex,
      roughness: 0.65,
      metalness: 0.25
    });

    this.weaponMaterial = new THREE.MeshStandardMaterial({
      map: weaponTex,
      roughness: 0.45,
      metalness: 0.75,
      color: 0x222428
    });

    this.skinMaterial = new THREE.MeshStandardMaterial({
      color: 0x18181a, // Dark balaclava under-mask
      roughness: 0.9,
      metalness: 0.05
    });

    this.gearBlackMaterial = new THREE.MeshStandardMaterial({
      color: 0x111315, // Hard polymer straps, clips, boots, knee pad caps
      roughness: 0.6,
      metalness: 0.2
    });

    this.eyeLensMaterial = new THREE.MeshStandardMaterial({
      map: lensTex,
      emissive: new THREE.Color(0x00ff88),
      emissiveIntensity: 0.7,
      roughness: 0.1,
      metalness: 0.9
    });
  }

  /**
   * Procedurally models the tactical soldier skeleton and geometry
   */
  private buildProceduralSoldier(): void {
    // 1. Root & Pelvis
    this.pelvisNode = new THREE.Group();
    this.pelvisNode.position.set(0, 0.95, 0); // 0.95m hip height
    this.group.add(this.pelvisNode);

    // Tactical Belt & Hips
    const hipGeo = new THREE.BoxGeometry(0.34, 0.18, 0.22);
    const hipMesh = new THREE.Mesh(hipGeo, this.camoMaterial);
    hipMesh.castShadow = true;
    this.pelvisNode.add(hipMesh);

    // Combat Belt & Side Pouches / Holster
    const beltGeo = new THREE.BoxGeometry(0.36, 0.08, 0.24);
    const beltMesh = new THREE.Mesh(beltGeo, this.gearBlackMaterial);
    beltMesh.position.y = 0.04;
    this.pelvisNode.add(beltMesh);

    // Sidearm Holster on right hip
    const holsterGeo = new THREE.BoxGeometry(0.08, 0.16, 0.1);
    const holsterMesh = new THREE.Mesh(holsterGeo, this.gearBlackMaterial);
    holsterMesh.position.set(0.2, -0.05, 0.02);
    holsterMesh.rotation.z = -0.1;
    this.pelvisNode.add(holsterMesh);

    // 2. Spine & Chest (Upper Torso)
    this.spineNode = new THREE.Group();
    this.spineNode.position.set(0, 0.1, 0);
    this.pelvisNode.add(this.spineNode);

    this.chestNode = new THREE.Group();
    this.chestNode.position.set(0, 0.18, 0);
    this.spineNode.add(this.chestNode);

    // Inner Chest BDU
    const chestGeo = new THREE.BoxGeometry(0.38, 0.32, 0.24);
    const chestMesh = new THREE.Mesh(chestGeo, this.camoMaterial);
    chestMesh.castShadow = true;
    this.chestNode.add(chestMesh);

    // Tactical Plate Carrier (Front & Back armor plates)
    const vestGeo = new THREE.BoxGeometry(0.40, 0.34, 0.28);
    const vestMesh = new THREE.Mesh(vestGeo, this.vestMaterial);
    vestMesh.castShadow = true;
    this.chestNode.add(vestMesh);

    // Triple Rifle Magazine Pouches on front chest
    for (let m = -1; m <= 1; m++) {
      const magPouchGeo = new THREE.BoxGeometry(0.09, 0.15, 0.06);
      const magPouchMesh = new THREE.Mesh(magPouchGeo, this.gearBlackMaterial);
      magPouchMesh.position.set(m * 0.11, -0.04, 0.16);
      this.chestNode.add(magPouchMesh);
    }

    // Tactical Radio with bendable Antenna on left shoulder back
    const radioGeo = new THREE.BoxGeometry(0.07, 0.14, 0.06);
    const radioMesh = new THREE.Mesh(radioGeo, this.gearBlackMaterial);
    radioMesh.position.set(-0.16, 0.1, -0.14);
    this.chestNode.add(radioMesh);

    const antennaGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.35, 4);
    const antennaMesh = new THREE.Mesh(antennaGeo, this.gearBlackMaterial);
    antennaMesh.position.set(-0.16, 0.32, -0.14);
    antennaMesh.rotation.x = -0.2;
    this.chestNode.add(antennaMesh);

    // 3. Neck & Head
    this.neckNode = new THREE.Group();
    this.neckNode.position.set(0, 0.2, 0);
    this.chestNode.add(this.neckNode);

    this.headNode = new THREE.Group();
    this.headNode.position.set(0, 0.12, 0);
    this.neckNode.add(this.headNode);

    // Balaclava Head Base
    const headGeo = new THREE.SphereGeometry(0.13, 12, 10);
    headGeo.scale(0.9, 1.1, 1.0);
    const headMesh = new THREE.Mesh(headGeo, this.skinMaterial);
    headMesh.castShadow = true;
    this.headNode.add(headMesh);

    // Ballistic Helmet (FAST High Cut / Ops-Core)
    const helmetGeo = new THREE.SphereGeometry(0.155, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.58);
    const helmetMesh = new THREE.Mesh(helmetGeo, this.helmetMaterial);
    helmetMesh.position.set(0, 0.03, 0);
    helmetMesh.castShadow = true;
    this.headNode.add(helmetMesh);

    // Helmet Front NVG Shroud
    const shroudGeo = new THREE.BoxGeometry(0.06, 0.06, 0.03);
    const shroudMesh = new THREE.Mesh(shroudGeo, this.gearBlackMaterial);
    shroudMesh.position.set(0, 0.08, 0.15);
    this.headNode.add(shroudMesh);

    // Dual-Tube Night Vision Goggles (NVG) or Combat Goggles
    const nvgMountGeo = new THREE.BoxGeometry(0.08, 0.04, 0.07);
    const nvgMount = new THREE.Mesh(nvgMountGeo, this.gearBlackMaterial);
    nvgMount.position.set(0, 0.07, 0.19);
    this.headNode.add(nvgMount);

    for (let eye = -1; eye <= 1; eye += 2) {
      // NVG Tube
      const tubeGeo = new THREE.CylinderGeometry(0.028, 0.032, 0.09, 8);
      tubeGeo.rotateX(Math.PI / 2);
      const tubeMesh = new THREE.Mesh(tubeGeo, this.gearBlackMaterial);
      tubeMesh.position.set(eye * 0.055, 0.06, 0.22);
      this.headNode.add(tubeMesh);

      // Glowing Cyan/Green Lens
      const lensGeo = new THREE.CircleGeometry(0.025, 8);
      const lensMesh = new THREE.Mesh(lensGeo, this.eyeLensMaterial);
      lensMesh.position.set(eye * 0.055, 0.06, 0.266);
      this.headNode.add(lensMesh);
    }

    // Tactical Comms Headset Earpieces
    for (let s = -1; s <= 1; s += 2) {
      const earGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.03, 8);
      earGeo.rotateZ(Math.PI / 2);
      const earMesh = new THREE.Mesh(earGeo, this.gearBlackMaterial);
      earMesh.position.set(s * 0.14, 0.02, 0);
      this.headNode.add(earMesh);
    }

    // 4. Arms & Hands
    this.leftShoulderNode = new THREE.Group();
    this.leftShoulderNode.position.set(-0.25, 0.14, 0);
    this.chestNode.add(this.leftShoulderNode);

    this.leftUpperArmNode = new THREE.Group();
    this.leftShoulderNode.add(this.leftUpperArmNode);
    const upperArmGeo = new THREE.CylinderGeometry(0.06, 0.055, 0.26, 8);
    const leftUpperArmMesh = new THREE.Mesh(upperArmGeo, this.camoMaterial);
    leftUpperArmMesh.position.y = -0.13;
    leftUpperArmMesh.castShadow = true;
    this.leftUpperArmNode.add(leftUpperArmMesh);

    this.leftForearmNode = new THREE.Group();
    this.leftForearmNode.position.set(0, -0.26, 0);
    this.leftUpperArmNode.add(this.leftForearmNode);
    const forearmGeo = new THREE.CylinderGeometry(0.052, 0.046, 0.24, 8);
    const leftForearmMesh = new THREE.Mesh(forearmGeo, this.camoMaterial);
    leftForearmMesh.position.y = -0.12;
    leftForearmMesh.castShadow = true;
    this.leftForearmNode.add(leftForearmMesh);

    // Elbow pad
    const elbowPadGeo = new THREE.BoxGeometry(0.08, 0.08, 0.05);
    const leftElbowPad = new THREE.Mesh(elbowPadGeo, this.gearBlackMaterial);
    leftElbowPad.position.set(0, 0, -0.04);
    this.leftForearmNode.add(leftElbowPad);

    this.leftHandNode = new THREE.Group();
    this.leftHandNode.position.set(0, -0.24, 0);
    this.leftForearmNode.add(this.leftHandNode);
    const handGeo = new THREE.BoxGeometry(0.07, 0.1, 0.05);
    const leftHandMesh = new THREE.Mesh(handGeo, this.gearBlackMaterial);
    leftHandMesh.position.y = -0.04;
    this.leftHandNode.add(leftHandMesh);

    // Right Arm (Weapon Arm)
    this.rightShoulderNode = new THREE.Group();
    this.rightShoulderNode.position.set(0.25, 0.14, 0);
    this.chestNode.add(this.rightShoulderNode);

    this.rightUpperArmNode = new THREE.Group();
    this.rightShoulderNode.add(this.rightUpperArmNode);
    const rightUpperArmMesh = new THREE.Mesh(upperArmGeo, this.camoMaterial);
    rightUpperArmMesh.position.y = -0.13;
    rightUpperArmMesh.castShadow = true;
    this.rightUpperArmNode.add(rightUpperArmMesh);

    this.rightForearmNode = new THREE.Group();
    this.rightForearmNode.position.set(0, -0.26, 0);
    this.rightUpperArmNode.add(this.rightForearmNode);
    const rightForearmMesh = new THREE.Mesh(forearmGeo, this.camoMaterial);
    rightForearmMesh.position.y = -0.12;
    rightForearmMesh.castShadow = true;
    this.rightForearmNode.add(rightForearmMesh);

    // Right Elbow pad
    const rightElbowPad = new THREE.Mesh(elbowPadGeo, this.gearBlackMaterial);
    rightElbowPad.position.set(0, 0, -0.04);
    this.rightForearmNode.add(rightElbowPad);

    this.rightHandNode = new THREE.Group();
    this.rightHandNode.position.set(0, -0.24, 0);
    this.rightForearmNode.add(this.rightHandNode);
    const rightHandMesh = new THREE.Mesh(handGeo, this.gearBlackMaterial);
    rightHandMesh.position.y = -0.04;
    this.rightHandNode.add(rightHandMesh);

    // 5. Tactical Assault Rifle attached to Right Hand
    this.weaponNode = new THREE.Group();
    this.weaponNode.position.set(0, -0.08, 0.1);
    this.weaponNode.rotation.set(0.1, 0, 0);
    this.rightHandNode.add(this.weaponNode);

    this.buildAssaultRifle();

    // 6. Legs & Boots
    this.leftHipNode = new THREE.Group();
    this.leftHipNode.position.set(-0.12, -0.05, 0);
    this.pelvisNode.add(this.leftHipNode);

    this.leftThighNode = new THREE.Group();
    this.leftHipNode.add(this.leftThighNode);
    const thighGeo = new THREE.CylinderGeometry(0.085, 0.075, 0.38, 8);
    const leftThighMesh = new THREE.Mesh(thighGeo, this.camoMaterial);
    leftThighMesh.position.y = -0.19;
    leftThighMesh.castShadow = true;
    this.leftThighNode.add(leftThighMesh);

    this.leftShinNode = new THREE.Group();
    this.leftShinNode.position.set(0, -0.38, 0);
    this.leftThighNode.add(this.leftShinNode);
    const shinGeo = new THREE.CylinderGeometry(0.07, 0.062, 0.38, 8);
    const leftShinMesh = new THREE.Mesh(shinGeo, this.camoMaterial);
    leftShinMesh.position.y = -0.19;
    leftShinMesh.castShadow = true;
    this.leftShinNode.add(leftShinMesh);

    // Knee Pad
    const kneePadGeo = new THREE.BoxGeometry(0.1, 0.12, 0.06);
    const leftKneePad = new THREE.Mesh(kneePadGeo, this.gearBlackMaterial);
    leftKneePad.position.set(0, 0, 0.07);
    this.leftShinNode.add(leftKneePad);

    this.leftFootNode = new THREE.Group();
    this.leftFootNode.position.set(0, -0.38, 0);
    this.leftShinNode.add(this.leftFootNode);
    const bootGeo = new THREE.BoxGeometry(0.1, 0.12, 0.22);
    const leftBootMesh = new THREE.Mesh(bootGeo, this.gearBlackMaterial);
    leftBootMesh.position.set(0, -0.05, 0.04);
    leftBootMesh.castShadow = true;
    this.leftFootNode.add(leftBootMesh);

    // Right Leg
    this.rightHipNode = new THREE.Group();
    this.rightHipNode.position.set(0.12, -0.05, 0);
    this.pelvisNode.add(this.rightHipNode);

    this.rightThighNode = new THREE.Group();
    this.rightHipNode.add(this.rightThighNode);
    const rightThighMesh = new THREE.Mesh(thighGeo, this.camoMaterial);
    rightThighMesh.position.y = -0.19;
    rightThighMesh.castShadow = true;
    this.rightThighNode.add(rightThighMesh);

    this.rightShinNode = new THREE.Group();
    this.rightShinNode.position.set(0, -0.38, 0);
    this.rightThighNode.add(this.rightShinNode);
    const rightShinMesh = new THREE.Mesh(shinGeo, this.camoMaterial);
    rightShinMesh.position.y = -0.19;
    rightShinMesh.castShadow = true;
    this.rightShinNode.add(rightShinMesh);

    // Right Knee Pad
    const rightKneePad = new THREE.Mesh(kneePadGeo, this.gearBlackMaterial);
    rightKneePad.position.set(0, 0, 0.07);
    this.rightShinNode.add(rightKneePad);

    this.rightFootNode = new THREE.Group();
    this.rightFootNode.position.set(0, -0.38, 0);
    this.rightShinNode.add(this.rightFootNode);
    const rightBootMesh = new THREE.Mesh(bootGeo, this.gearBlackMaterial);
    rightBootMesh.position.set(0, -0.05, 0.04);
    rightBootMesh.castShadow = true;
    this.rightFootNode.add(rightBootMesh);
  }

  /**
   * Builds the tactical assault rifle model with receiver, optics, mag, stock, and muzzle point
   */
  private buildAssaultRifle(): void {
    // Receiver & Barrel Handguard
    const receiverGeo = new THREE.BoxGeometry(0.05, 0.09, 0.32);
    const receiverMesh = new THREE.Mesh(receiverGeo, this.weaponMaterial);
    receiverMesh.position.set(0, 0, 0.1);
    this.weaponNode.add(receiverMesh);

    const barrelGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.35, 8);
    barrelGeo.rotateX(Math.PI / 2);
    const barrelMesh = new THREE.Mesh(barrelGeo, this.weaponMaterial);
    barrelMesh.position.set(0, 0.01, 0.38);
    this.weaponNode.add(barrelMesh);

    // Muzzle Brake
    const muzzleBrakeGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.06, 6);
    muzzleBrakeGeo.rotateX(Math.PI / 2);
    const muzzleBrakeMesh = new THREE.Mesh(muzzleBrakeGeo, this.weaponMaterial);
    muzzleBrakeMesh.position.set(0, 0.01, 0.58);
    this.weaponNode.add(muzzleBrakeMesh);

    // Curved Magazine
    const magGeo = new THREE.BoxGeometry(0.038, 0.18, 0.08);
    const magMesh = new THREE.Mesh(magGeo, this.gearBlackMaterial);
    magMesh.position.set(0, -0.11, 0.12);
    magMesh.rotation.x = -0.25;
    this.weaponNode.add(magMesh);

    // Holographic Sight
    const opticBaseGeo = new THREE.BoxGeometry(0.045, 0.045, 0.09);
    const opticMesh = new THREE.Mesh(opticBaseGeo, this.gearBlackMaterial);
    opticMesh.position.set(0, 0.07, 0.08);
    this.weaponNode.add(opticMesh);

    const opticLensGeo = new THREE.PlaneGeometry(0.03, 0.03);
    const opticLens = new THREE.Mesh(opticLensGeo, this.eyeLensMaterial);
    opticLens.position.set(0, 0.075, 0.126);
    this.weaponNode.add(opticLens);

    // Foregrip
    const gripGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.1, 8);
    const gripMesh = new THREE.Mesh(gripGeo, this.gearBlackMaterial);
    gripMesh.position.set(0, -0.06, 0.28);
    this.weaponNode.add(gripMesh);

    // Stock
    const stockGeo = new THREE.BoxGeometry(0.04, 0.1, 0.18);
    const stockMesh = new THREE.Mesh(stockGeo, this.gearBlackMaterial);
    stockMesh.position.set(0, -0.01, -0.15);
    this.weaponNode.add(stockMesh);

    // Muzzle Point Node for tracers, casings, and flash positioning
    this.muzzlePointNode = new THREE.Group();
    this.muzzlePointNode.position.set(0, 0.01, 0.62);
    this.weaponNode.add(this.muzzlePointNode);
  }

  /**
   * Builds distinct hitbox volumes with critical multiplier tags
   */
  private buildHitboxes(): void {
    const hitboxMat = new THREE.MeshBasicMaterial({
      visible: false, // Invisible to rendering, active for raycasting
      wireframe: true
    });

    // 1. Head Hitbox (2.5x Critical)
    const headHitboxGeo = new THREE.SphereGeometry(0.2, 8, 8);
    this.headHitboxMesh = new THREE.Mesh(headHitboxGeo, hitboxMat);
    this.headHitboxMesh.name = `hitbox_head_${this.id}`;
    this.headHitboxMesh.userData = {
      soldier: this,
      zone: 'head' as HitboxZone,
      multiplier: HITBOX_MULTIPLIERS.head
    };
    this.headNode.add(this.headHitboxMesh);
    this.hitboxMeshes.push(this.headHitboxMesh);

    // 2. Torso Hitbox (1.0x Baseline)
    const torsoHitboxGeo = new THREE.BoxGeometry(0.46, 0.44, 0.34);
    this.torsoHitboxMesh = new THREE.Mesh(torsoHitboxGeo, hitboxMat);
    this.torsoHitboxMesh.name = `hitbox_torso_${this.id}`;
    this.torsoHitboxMesh.userData = {
      soldier: this,
      zone: 'torso' as HitboxZone,
      multiplier: HITBOX_MULTIPLIERS.torso
    };
    this.chestNode.add(this.torsoHitboxMesh);
    this.hitboxMeshes.push(this.torsoHitboxMesh);

    // 3. Limbs Hitbox (0.7x Reduced)
    // Left Arm Hitbox
    const armHitboxGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.52, 6);
    const leftArmHitbox = new THREE.Mesh(armHitboxGeo, hitboxMat);
    leftArmHitbox.position.y = -0.24;
    leftArmHitbox.userData = {
      soldier: this,
      zone: 'limbs' as HitboxZone,
      multiplier: HITBOX_MULTIPLIERS.limbs
    };
    this.leftShoulderNode.add(leftArmHitbox);
    this.hitboxMeshes.push(leftArmHitbox);

    // Right Arm Hitbox
    const rightArmHitbox = new THREE.Mesh(armHitboxGeo, hitboxMat);
    rightArmHitbox.position.y = -0.24;
    rightArmHitbox.userData = {
      soldier: this,
      zone: 'limbs' as HitboxZone,
      multiplier: HITBOX_MULTIPLIERS.limbs
    };
    this.rightShoulderNode.add(rightArmHitbox);
    this.hitboxMeshes.push(rightArmHitbox);

    // Legs Hitboxes
    const legHitboxGeo = new THREE.CylinderGeometry(0.11, 0.1, 0.82, 6);
    const leftLegHitbox = new THREE.Mesh(legHitboxGeo, hitboxMat);
    leftLegHitbox.position.y = -0.42;
    leftLegHitbox.userData = {
      soldier: this,
      zone: 'limbs' as HitboxZone,
      multiplier: HITBOX_MULTIPLIERS.limbs
    };
    this.leftHipNode.add(leftLegHitbox);
    this.hitboxMeshes.push(leftLegHitbox);

    const rightLegHitbox = new THREE.Mesh(legHitboxGeo, hitboxMat);
    rightLegHitbox.position.y = -0.42;
    rightLegHitbox.userData = {
      soldier: this,
      zone: 'limbs' as HitboxZone,
      multiplier: HITBOX_MULTIPLIERS.limbs
    };
    this.rightHipNode.add(rightLegHitbox);
    this.hitboxMeshes.push(rightLegHitbox);
  }

  /**
   * Weapon Muzzle Flash and Dynamic Point Light
   */
  private buildWeaponAttachments(scene: THREE.Scene): void {
    const fxManager = CombatFXManager.getInstance(scene);
    this.muzzleFlashSprite = fxManager.createMuzzleFlashSprite();
    this.muzzlePointNode.add(this.muzzleFlashSprite);

    this.muzzleLight = new THREE.PointLight(0xffaa33, 0, 8, 2);
    this.muzzlePointNode.add(this.muzzleLight);

    // Laser pointer (Active during Aim / Push)
    const laserMat = new THREE.LineBasicMaterial({
      color: 0xff0022,
      linewidth: 1,
      transparent: true,
      opacity: 0.65
    });
    const laserGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.01, 0.25),
      new THREE.Vector3(0, 0.01, 15.0)
    ]);
    this.laserPointerMesh = new THREE.Line(laserGeo, laserMat);
    this.laserPointerMesh.visible = false;
    this.weaponNode.add(this.laserPointerMesh);
  }

  /**
   * Damage handling with localized hit zones, armor absorption, and stagger
   */
  public takeDamage(
    rawDamage: number,
    hitZone: HitboxZone,
    hitPoint: THREE.Vector3,
    hitNormal: THREE.Vector3,
    shooterName: string = 'Player'
  ): HitResult {
    if (!this.isAlive) {
      return {
        hit: false,
        damage: 0,
        rawDamage,
        hitZone,
        multiplier: 0,
        hitPoint,
        hitNormal,
        isKill: false,
        isHeadshot: false,
        soldierId: this.id,
        remainingHealth: 0,
        armorAbsorbed: 0,
        shooterName
      };
    }

    const multiplier = HITBOX_MULTIPLIERS[hitZone];
    let damage = rawDamage * multiplier;
    let armorAbsorbed = 0;

    // Armor absorption on torso hits
    if (hitZone === 'torso' && this.armor > 0) {
      armorAbsorbed = Math.min(this.armor, damage * 0.35);
      this.armor -= armorAbsorbed;
      damage -= armorAbsorbed;

      // Armor spark effect
      CombatFXManager.getInstance().spawnSparks(hitPoint, hitNormal, 8);
    }

    // Apply Health Loss
    this.health = Math.max(0, this.health - damage);
    const isHeadshot = hitZone === 'head';
    const isKill = this.health <= 0;

    // Trigger Blood Burst
    BloodFXManager.getInstance().spawnBloodBurst(hitPoint, hitNormal, multiplier, isHeadshot);

    // Trigger Localized Hit Stagger
    if (!isKill) {
      this.triggerHitStagger(hitZone, hitNormal);
      TacticalVoiceAudio.getInstance().playCallout('TAKING_FIRE', this.group.position, this.id);
    } else {
      this.triggerDeath(hitPoint, hitNormal, isHeadshot);
    }

    return {
      hit: true,
      damage,
      rawDamage,
      hitZone,
      multiplier,
      hitPoint,
      hitNormal,
      isKill,
      isHeadshot,
      soldierId: this.id,
      remainingHealth: this.health,
      armorAbsorbed,
      shooterName
    };
  }

  /**
   * Localized hit stagger reaction physics
   */
  private triggerHitStagger(zone: HitboxZone, hitNormal: THREE.Vector3): void {
    if (zone === 'head') {
      // Violent head snap backward and torque
      this.flinchHead.set(
        -0.6 - Math.random() * 0.4,
        (Math.random() - 0.5) * 0.8,
        (Math.random() - 0.5) * 0.5
      );
      this.flinchTorso.set(-0.25, 0, 0);
    } else if (zone === 'torso') {
      // Deep chest flinch & shudder
      this.flinchTorso.set(
        -0.45,
        hitNormal.x * 0.3,
        (Math.random() - 0.5) * 0.2
      );
      this.flinchHead.set(-0.2, 0, 0);
    } else {
      // Limb / Leg stumble
      this.flinchLegs = 0.55;
      this.flinchTorso.set(-0.15, 0, 0);
    }
  }

  /**
   * Death initialization & ragdoll-style collapse
   */
  private triggerDeath(hitPoint: THREE.Vector3, hitNormal: THREE.Vector3, isHeadshot: boolean): void {
    this.isAlive = false;
    this.isDying = true;
    this.state = 'DEAD';
    this.deathTime = performance.now();

    // Disable hitboxes for raycasting
    for (const hb of this.hitboxMeshes) {
      hb.userData.multiplier = 0;
    }

    // Callout on death
    TacticalVoiceAudio.getInstance().playCallout('MAN_DOWN', this.group.position, this.id);

    // Spawn floor blood pool
    BloodFXManager.getInstance().spawnFloorBloodDecal(this.group.position, isHeadshot ? 1.2 : 0.8);

    // Initial death collapse impulse based on bullet impact
    const impactDir = hitNormal.clone().negate();
    this.deathVelocity.set(
      impactDir.x * (isHeadshot ? 3.0 : 1.8),
      -1.5,
      impactDir.z * (isHeadshot ? 3.0 : 1.8)
    );

    this.deathAngularVel.set(
      (Math.random() - 0.5) * 4.0 + (isHeadshot ? -3.0 : 1.5),
      (Math.random() - 0.5) * 3.0,
      (Math.random() - 0.5) * 2.0
    );

    // Turn off weapon attachments
    this.laserPointerMesh.visible = false;
    this.muzzleFlashSprite.visible = false;
    this.muzzleLight.intensity = 0;
  }

  /**
   * Weapon Firing Logic
   */
  public fireWeapon(targetPoint: THREE.Vector3): boolean {
    if (!this.isAlive || this.isDying) return false;

    const muzzleWorldPos = new THREE.Vector3();
    this.muzzlePointNode.getWorldPosition(muzzleWorldPos);

    // Accuracy Spread
    const dist = muzzleWorldPos.distanceTo(targetPoint);
    const spreadAngle = this.stats.accuracy + dist * 0.0012 + (this.state === 'PUSH' ? 0.025 : 0);

    const spreadOffset = new THREE.Vector3(
      (Math.random() - 0.5) * spreadAngle * dist,
      (Math.random() - 0.5) * spreadAngle * dist,
      (Math.random() - 0.5) * spreadAngle * dist
    );

    const finalTarget = targetPoint.clone().add(spreadOffset);

    // Muzzle Flash & Light
    this.muzzleFlashSprite.visible = true;
    this.muzzleFlashSprite.rotation.z = Math.random() * Math.PI * 2;
    this.muzzleFlashSprite.scale.set(0.45 + Math.random() * 0.2, 0.45 + Math.random() * 0.2, 1);
    this.muzzleLight.intensity = 3.5;
    this.flashDuration = 0.06;

    // Recoil impulse
    this.fireRecoil = 0.28;

    // Bullet Tracer & Ejected Shell Casing
    const fx = CombatFXManager.getInstance();
    fx.spawnTracer(muzzleWorldPos, finalTarget);

    const rightVec = new THREE.Vector3(1, 0, 0).applyQuaternion(this.weaponNode.quaternion);
    const upVec = new THREE.Vector3(0, 1, 0).applyQuaternion(this.weaponNode.quaternion);
    fx.spawnEjectedCasing(muzzleWorldPos, rightVec, upVec);

    // Gunshot Audio
    TacticalVoiceAudio.getInstance().playGunshot(muzzleWorldPos, true);

    return true;
  }

  /**
   * Set combat aim stance
   */
  public setAim(aiming: boolean): void {
    this.isAiming = aiming;
    this.laserPointerMesh.visible = aiming && this.isAlive && this.state !== 'PATROL';
  }

  /**
   * Procedural Kinematic Joint Updates
   */
  public update(delta: number, playerPos?: THREE.Vector3): void {
    this.animTimer += delta;

    // Handle Death Ragdoll Collapse
    if (this.isDying) {
      this.updateDeathCollapse(delta);
      return;
    }

    // Flash duration decay
    if (this.flashDuration > 0) {
      this.flashDuration -= delta;
      if (this.flashDuration <= 0) {
        this.muzzleFlashSprite.visible = false;
        this.muzzleLight.intensity = 0;
      }
    }

    // Recoil recovery spring
    this.fireRecoil = THREE.MathUtils.lerp(this.fireRecoil, 0, delta * 18.0);

    // Stagger decay springs
    this.flinchHead.lerp(new THREE.Vector3(0, 0, 0), delta * 12.0);
    this.flinchTorso.lerp(new THREE.Vector3(0, 0, 0), delta * 10.0);
    this.flinchLegs = THREE.MathUtils.lerp(this.flinchLegs, 0, delta * 8.0);

    // Aim stance blend
    const targetAimBlend = this.isAiming ? 1.0 : 0.0;
    this.aimBlend = THREE.MathUtils.lerp(this.aimBlend, targetAimBlend, delta * 8.0);

    // Face player if alerted/aiming
    if (playerPos && (this.isAiming || this.state !== 'PATROL')) {
      const dir = playerPos.clone().sub(this.group.position);
      dir.y = 0;
      if (dir.lengthSq() > 0.01) {
        const targetRotY = Math.atan2(dir.x, dir.z);
        // Smooth yaw rotation
        const currentRotY = this.group.rotation.y;
        let diff = (targetRotY - currentRotY) % (Math.PI * 2);
        if (diff > Math.PI) diff -= Math.PI * 2;
        if (diff < -Math.PI) diff += Math.PI * 2;
        this.group.rotation.y += diff * Math.min(1.0, delta * 8.0);
      }
    }

    // Animation States
    switch (this.state) {
      case 'PATROL':
        this.animatePatrolWalk(delta);
        break;
      case 'ALERT':
      case 'SEEK_COVER':
      case 'FLANK':
      case 'PUSH':
      case 'RETREAT':
        this.animateCombatMovement(delta);
        break;
      case 'SUPPRESSIVE_FIRE':
      default:
        this.animateCombatIdle(delta);
        break;
    }
  }

  /**
   * Idle Breathing & Scanning
   */
  private animateCombatIdle(delta: number): void {
    const breath = Math.sin(this.animTimer * 2.8) * 0.03;

    this.pelvisNode.position.y = 0.95 + breath * 0.2 - this.flinchLegs * 0.15;
    this.spineNode.rotation.x = 0.06 + breath + this.flinchTorso.x;
    this.spineNode.rotation.y = this.flinchTorso.y;
    this.spineNode.rotation.z = this.flinchTorso.z;

    this.chestNode.rotation.x = 0.05 + breath * 1.5;

    // Head subtle scanning
    this.headNode.rotation.x = this.flinchHead.x;
    this.headNode.rotation.y = Math.sin(this.animTimer * 0.8) * 0.15 + this.flinchHead.y;
    this.headNode.rotation.z = this.flinchHead.z;

    // Arms in shooting or high-ready stance
    this.applyArmKinematics();

    // Neutral Legs
    this.leftThighNode.rotation.set(0.04, 0, 0.05);
    this.rightThighNode.rotation.set(0.04, 0, -0.05);
    this.leftShinNode.rotation.set(0, 0, 0);
    this.rightShinNode.rotation.set(0, 0, 0);
  }

  /**
   * Patrol Walk Cycle (1.2 m/s)
   */
  private animatePatrolWalk(delta: number): void {
    const walkSpeed = 3.5;
    this.walkPhase += delta * walkSpeed;

    const legSwing = Math.sin(this.walkPhase);
    const bounce = Math.abs(Math.cos(this.walkPhase)) * 0.04;

    this.pelvisNode.position.y = 0.95 - bounce;
    this.spineNode.rotation.x = 0.08 + this.flinchTorso.x;
    this.spineNode.rotation.y = Math.sin(this.walkPhase * 0.5) * 0.06 + this.flinchTorso.y;

    // Legs
    this.leftThighNode.rotation.x = legSwing * 0.45;
    this.rightThighNode.rotation.x = -legSwing * 0.45;
    this.leftShinNode.rotation.x = Math.max(0, -legSwing * 0.6);
    this.rightShinNode.rotation.x = Math.max(0, legSwing * 0.6);

    // Weapon held at low ready patrol
    this.applyArmKinematics(legSwing * 0.1);
  }

  /**
   * Tactical Combat Sprint / Advance (4.8 m/s)
   */
  private animateCombatMovement(delta: number): void {
    const runSpeed = 7.5;
    this.walkPhase += delta * runSpeed;

    const legSwing = Math.sin(this.walkPhase);
    const bounce = Math.abs(Math.cos(this.walkPhase)) * 0.08;

    // Forward aggressive torso lean
    this.pelvisNode.position.y = 0.92 - bounce - this.flinchLegs * 0.2;
    this.spineNode.rotation.x = 0.22 + this.flinchTorso.x; // 12 deg forward lean
    this.spineNode.rotation.y = Math.sin(this.walkPhase * 0.5) * 0.1 + this.flinchTorso.y;

    // High knee strides
    this.leftThighNode.rotation.x = legSwing * 0.85;
    this.rightThighNode.rotation.x = -legSwing * 0.85;
    this.leftShinNode.rotation.x = Math.max(0, -legSwing * 1.1);
    this.rightShinNode.rotation.x = Math.max(0, legSwing * 1.1);

    this.applyArmKinematics(legSwing * 0.25);
  }

  /**
   * Two-handed weapon grip and ADS procedural arm kinematics
   */
  private applyArmKinematics(sprintBob: number = 0): void {
    const b = this.aimBlend;

    // Right Arm (Trigger hand & shoulder socket)
    const rShoulderPitch = THREE.MathUtils.lerp(-0.45, -1.35, b) + this.fireRecoil * 0.4 + sprintBob;
    const rShoulderYaw = THREE.MathUtils.lerp(0.1, -0.35, b);
    const rForearmPitch = THREE.MathUtils.lerp(-0.7, -1.15, b) - this.fireRecoil * 0.2;

    this.rightShoulderNode.rotation.set(rShoulderPitch, rShoulderYaw, 0.1);
    this.rightForearmNode.rotation.set(rForearmPitch, 0, 0.2);
    this.rightHandNode.rotation.set(-0.2, 0.1, 0);

    // Left Arm (Foregrip support hand)
    const lShoulderPitch = THREE.MathUtils.lerp(-0.35, -1.2, b) + sprintBob * 0.5;
    const lShoulderYaw = THREE.MathUtils.lerp(-0.15, 0.55, b);
    const lForearmPitch = THREE.MathUtils.lerp(-0.8, -1.35, b);

    this.leftShoulderNode.rotation.set(lShoulderPitch, lShoulderYaw, -0.2);
    this.leftForearmNode.rotation.set(lForearmPitch, 0.3, -0.4);
    this.leftHandNode.rotation.set(0.1, -0.3, 0);

    // Weapon local recoil & alignment
    this.weaponNode.position.z = 0.1 - this.fireRecoil * 0.15;
    this.weaponNode.rotation.x = 0.1 + this.fireRecoil * 0.35;
  }

  /**
   * Procedural ragdoll collapse simulation on death
   */
  private updateDeathCollapse(delta: number): void {
    this.deathPhase += delta * 3.5;

    // Physics translation & gravity
    this.deathVelocity.y -= 9.8 * delta;
    this.group.position.addScaledVector(this.deathVelocity, delta);

    // Floor collision
    if (this.group.position.y <= 0.05) {
      this.group.position.y = 0.05;
      this.deathVelocity.set(0, 0, 0);
      this.deathAngularVel.multiplyScalar(0.7);
    }

    // Spine and joint collapse
    const collapseT = Math.min(1.0, this.deathPhase);

    this.pelvisNode.position.y = THREE.MathUtils.lerp(0.95, 0.22, collapseT);
    this.spineNode.rotation.x = THREE.MathUtils.lerp(this.spineNode.rotation.x, 1.45, collapseT);
    this.headNode.rotation.x = THREE.MathUtils.lerp(this.headNode.rotation.x, 0.8, collapseT);
    this.headNode.rotation.z = THREE.MathUtils.lerp(this.headNode.rotation.z, 0.6, collapseT);

    // Limbs splay out
    this.leftThighNode.rotation.set(0.7, 0.4, 0.5);
    this.rightThighNode.rotation.set(0.9, -0.5, -0.4);
    this.leftShinNode.rotation.set(1.2, 0, 0);
    this.rightShinNode.rotation.set(0.8, 0, 0);

    this.leftShoulderNode.rotation.set(0.5, 0.8, 0.6);
    this.rightShoulderNode.rotation.set(0.6, -0.7, -0.5);
  }

  /**
   * Complete memory cleanup and GPU resource disposal
   */
  public dispose(scene: THREE.Scene): void {
    scene.remove(this.group);

    this.group.traverse(obj => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    });

    this.camoMaterial.dispose();
    this.vestMaterial.dispose();
    this.helmetMaterial.dispose();
    this.weaponMaterial.dispose();
    this.skinMaterial.dispose();
    this.gearBlackMaterial.dispose();
    this.eyeLensMaterial.dispose();

    this.hitboxMeshes = [];
  }
}
