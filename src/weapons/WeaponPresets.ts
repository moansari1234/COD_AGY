import * as THREE from 'three';
import { Weapon } from './Weapon.js';
import { WeaponConfig } from '../types/index.js';

/**
 * Creates a procedural PBR mesh model for the M4A1 Assault Rifle.
 */
export function buildM4A1Model(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'M4A1_Model';

  const gunMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1f2124,
    roughness: 0.45,
    metalness: 0.85,
  });

  const darkPolymerMat = new THREE.MeshStandardMaterial({
    color: 0x141517,
    roughness: 0.75,
    metalness: 0.2,
  });

  const opticGlassMat = new THREE.MeshStandardMaterial({
    color: 0x88ccff,
    roughness: 0.1,
    metalness: 0.9,
    transparent: true,
    opacity: 0.4,
  });

  const dotMat = new THREE.MeshBasicMaterial({
    color: 0xff1100,
  });

  // 1. Lower & Upper Receiver
  const receiverGeo = new THREE.BoxGeometry(0.045, 0.075, 0.24);
  const receiverMesh = new THREE.Mesh(receiverGeo, gunMetalMat);
  receiverMesh.position.set(0, 0, -0.08);
  receiverMesh.castShadow = true;
  group.add(receiverMesh);

  // 2. Handguard / Rail System
  const handguardGeo = new THREE.BoxGeometry(0.042, 0.055, 0.26);
  const handguardMesh = new THREE.Mesh(handguardGeo, darkPolymerMat);
  handguardMesh.position.set(0, 0.005, -0.32);
  handguardMesh.castShadow = true;
  group.add(handguardMesh);

  // 3. Barrel & Flash Hider
  const barrelGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.22, 12);
  barrelGeo.rotateX(Math.PI * 0.5);
  const barrelMesh = new THREE.Mesh(barrelGeo, gunMetalMat);
  barrelMesh.position.set(0, 0.01, -0.52);
  barrelMesh.castShadow = true;
  group.add(barrelMesh);

  const muzzleBrakeGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.045, 8);
  muzzleBrakeGeo.rotateX(Math.PI * 0.5);
  const muzzleBrakeMesh = new THREE.Mesh(muzzleBrakeGeo, gunMetalMat);
  muzzleBrakeMesh.position.set(0, 0.01, -0.63);
  group.add(muzzleBrakeMesh);

  // 4. Curved Magazine (STANAG 30-round)
  const magGeo = new THREE.BoxGeometry(0.03, 0.16, 0.065);
  const magMesh = new THREE.Mesh(magGeo, gunMetalMat);
  magMesh.position.set(0, -0.09, -0.12);
  magMesh.rotation.x = 0.18; // Slight forward curve
  magMesh.castShadow = true;
  group.add(magMesh);

  // 5. Pistol Grip
  const gripGeo = new THREE.BoxGeometry(0.035, 0.12, 0.045);
  const gripMesh = new THREE.Mesh(gripGeo, darkPolymerMat);
  gripMesh.position.set(0, -0.075, 0.02);
  gripMesh.rotation.x = -0.35; // Angled backward
  gripMesh.castShadow = true;
  group.add(gripMesh);

  // 6. Tactical Stock (Buffer Tube & Stock)
  const bufferTubeGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.16, 12);
  bufferTubeGeo.rotateX(Math.PI * 0.5);
  const bufferTubeMesh = new THREE.Mesh(bufferTubeGeo, gunMetalMat);
  bufferTubeMesh.position.set(0, 0.01, 0.12);
  group.add(bufferTubeMesh);

  const stockGeo = new THREE.BoxGeometry(0.04, 0.11, 0.14);
  const stockMesh = new THREE.Mesh(stockGeo, darkPolymerMat);
  stockMesh.position.set(0, -0.01, 0.2);
  stockMesh.castShadow = true;
  group.add(stockMesh);

  // 7. Red Dot Optic Sight (RDS)
  const opticBodyGeo = new THREE.BoxGeometry(0.038, 0.045, 0.08);
  const opticBodyMesh = new THREE.Mesh(opticBodyGeo, darkPolymerMat);
  opticBodyMesh.position.set(0, 0.065, -0.08);
  opticBodyMesh.castShadow = true;
  group.add(opticBodyMesh);

  // Optic Glass
  const glassGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.005, 16);
  glassGeo.rotateX(Math.PI * 0.5);
  const glassMesh = new THREE.Mesh(glassGeo, opticGlassMat);
  glassMesh.position.set(0, 0.068, -0.08);
  group.add(glassMesh);

  // Holographic Red Dot Reticle
  const dotGeo = new THREE.SphereGeometry(0.0018, 8, 8);
  const dotMesh = new THREE.Mesh(dotGeo, dotMat);
  dotMesh.position.set(0, 0.068, -0.081);
  group.add(dotMesh);

  return group;
}

/**
 * Creates an M4A1 Assault Rifle Weapon instance with authentic Call of Duty parameters.
 */
export function createM4A1Weapon(): Weapon {
  const config: WeaponConfig = {
    name: 'M4A1',
    fireMode: 'auto',
    rpm: 800,
    damageBase: 34,           // 3-shot kill close range
    damageMin: 20,            // 5-shot kill at max range
    effectiveRange: 35,
    maxRange: 150,
    headshotMultiplier: 2.5,
    torsoMultiplier: 1.1,
    limbsMultiplier: 0.8,
    magazineSize: 30,
    maxReserveAmmo: 180,
    reloadTimeTactical: 1.8,  // Quick tactical reload
    reloadTimeEmpty: 2.4,     // Full bolt-catch empty reload
    reloadCancelThreshold: 0.65,

    // ADS View Space Offsets
    adsTime: 0.22,
    adsFovMultiplier: 0.72,
    adsPosition: new THREE.Vector3(0.0, -0.068, -0.22), // Perfect optic alignment to screen center
    adsRotation: new THREE.Euler(0.0, 0.0, 0.0),
    hipPosition: new THREE.Vector3(0.2, -0.18, -0.38),   // Natural COD hipfire right side pose
    hipRotation: new THREE.Euler(0.04, -0.06, 0.02),

    bulletSpeed: 880,
    bulletDrop: 1.0,
    bulletPenetration: 2,
    tracerColor: 0xffbb33,

    // Recoil Spring Dynamics
    recoil: {
      pitchKickMin: 0.038,
      pitchKickMax: 0.052,
      yawKickMin: -0.016,
      yawKickMax: 0.022,
      rollKickMin: -0.012,
      rollKickMax: 0.012,

      posKickZ: 0.042,
      posKickY: 0.012,
      posKickX: 0.008,

      springStiffness: 280,
      springDamping: 24,
      posStiffness: 340,
      posDamping: 28,

      cameraRecoilFactor: 0.35,
    },

    // Dynamic Spread Bloom
    spread: {
      hipfireBase: 0.025,
      adsBase: 0.0008,
      spreadPerShot: 0.008,
      spreadDecayRate: 0.12,
      maxSpread: 0.09,
      movePenalty: 1.6,
      sprintPenalty: 2.8,
      airPenalty: 3.5,
    },
  };

  const weapon = new Weapon(config);
  const model = buildM4A1Model();
  weapon.weaponGroup.add(model);

  return weapon;
}
