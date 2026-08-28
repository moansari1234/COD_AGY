/**
 * Modern Warfare Weapon & Ballistics System
 * Manages 3D weapon models, ADS transitions, recoil, firing, reloading, and grenade projectiles.
 */

import * as THREE from 'three';
import { soundManager } from '../audio/SoundManager';
import { HUDController, WeaponType } from '../ui/HUDController';

export interface WeaponDef {
  id: WeaponType;
  name: string;
  caliber: string;
  maxMag: number;
  fireRate: number; // rounds per second
  damage: number;
  isAutomatic: boolean;
  reloadTime: number; // in seconds
  recoilKick: number;
  hipPos: THREE.Vector3;
  adsPos: THREE.Vector3;
}

export const WEAPON_REGISTRY: Record<string, WeaponDef> = {
  m4a1: {
    id: 'm4a1',
    name: 'M4A1',
    caliber: '5.56 × 45MM NATO',
    maxMag: 30,
    fireRate: 12.5, // ~750 RPM
    damage: 34,
    isAutomatic: true,
    reloadTime: 1.8,
    recoilKick: 0.04,
    hipPos: new THREE.Vector3(0.18, -0.16, -0.38),
    adsPos: new THREE.Vector3(0.0, -0.115, -0.28),
  },
  pistol: {
    id: 'pistol',
    name: '9MM PISTOL',
    caliber: '9 × 19MM PARABELLUM',
    maxMag: 15,
    fireRate: 6.0,
    damage: 28,
    isAutomatic: false,
    reloadTime: 1.3,
    recoilKick: 0.06,
    hipPos: new THREE.Vector3(0.16, -0.15, -0.32),
    adsPos: new THREE.Vector3(0.0, -0.11, -0.24),
  },
  knife: {
    id: 'knife',
    name: 'COMBAT KNIFE',
    caliber: 'TACTICAL CARBON STEEL',
    maxMag: 1,
    fireRate: 2.0,
    damage: 100,
    isAutomatic: false,
    reloadTime: 0.1,
    recoilKick: 0.02,
    hipPos: new THREE.Vector3(0.2, -0.18, -0.35),
    adsPos: new THREE.Vector3(0.1, -0.14, -0.3),
  }
};

export class WeaponManager {
  private camera: THREE.Camera;
  private scene: THREE.Scene;
  private hud: HUDController;

  public activeWeaponIndex: number = 0;
  public weaponKeys: string[] = ['m4a1', 'pistol', 'knife'];
  public ammoMag: Record<string, number> = { m4a1: 30, pistol: 15, knife: 1 };
  public ammoReserve: Record<string, number> = { m4a1: 120, pistol: 60, knife: 1 };
  public lethalCount: number = 2;
  public tacticalCount: number = 2;

  // Weapon 3D Objects
  public gunPivot: THREE.Group;
  private weaponMeshGroup: THREE.Group;
  private muzzleFlashLight: THREE.PointLight;
  private muzzleFlashMesh: THREE.Mesh;

  // State
  public isAds: boolean = false;
  public isReloading: boolean = false;
  public reloadTimer: number = 0;
  private lastFireTime: number = 0;
  public currentSpreadKick: number = 0;

  // Recoil offsets
  private recoilOffset = new THREE.Vector3();
  private recoilRotation = new THREE.Euler();

  constructor(camera: THREE.Camera, scene: THREE.Scene, hud: HUDController) {
    this.camera = camera;
    this.scene = scene;
    this.hud = hud;

    this.gunPivot = new THREE.Group();
    this.camera.add(this.gunPivot);

    this.weaponMeshGroup = new THREE.Group();
    this.gunPivot.add(this.weaponMeshGroup);

    // Muzzle Flash
    this.muzzleFlashLight = new THREE.PointLight(0xffaa33, 0, 8);
    this.muzzleFlashLight.position.set(0, 0.05, -0.6);
    this.gunPivot.add(this.muzzleFlashLight);

    const flashGeo = new THREE.SphereGeometry(0.04, 6, 6);
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0 });
    this.muzzleFlashMesh = new THREE.Mesh(flashGeo, flashMat);
    this.muzzleFlashMesh.position.copy(this.muzzleFlashLight.position);
    this.gunPivot.add(this.muzzleFlashMesh);

    this.buildCurrentWeaponModel();
    this.updateHUD();
  }

  public getActiveWeapon(): WeaponDef {
    return WEAPON_REGISTRY[this.weaponKeys[this.activeWeaponIndex]];
  }

  public switchWeapon(index: number): void {
    if (index === this.activeWeaponIndex || index < 0 || index >= this.weaponKeys.length) return;
    if (this.isReloading) return;

    this.activeWeaponIndex = index;
    soundManager.playUiClick();
    this.buildCurrentWeaponModel();
    this.updateHUD();
  }

  public nextWeapon(): void {
    const nextIndex = (this.activeWeaponIndex + 1) % this.weaponKeys.length;
    this.switchWeapon(nextIndex);
  }

  public prevWeapon(): void {
    const prevIndex = (this.activeWeaponIndex - 1 + this.weaponKeys.length) % this.weaponKeys.length;
    this.switchWeapon(prevIndex);
  }

  public setAds(active: boolean): void {
    this.isAds = active;
  }

  private buildCurrentWeaponModel(): void {
    // Clear existing mesh
    while (this.weaponMeshGroup.children.length > 0) {
      this.weaponMeshGroup.remove(this.weaponMeshGroup.children[0]);
    }

    const weapon = this.getActiveWeapon();
    const gunMat = new THREE.MeshStandardMaterial({
      color: 0x1e2229,
      roughness: 0.4,
      metalness: 0.85
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x0d0f12,
      roughness: 0.6,
      metalness: 0.5
    });
    const tanMat = new THREE.MeshStandardMaterial({
      color: 0x7c6a4d,
      roughness: 0.7,
      metalness: 0.2
    });

    if (weapon.id === 'm4a1') {
      // M4A1 Assault Rifle Procedural Model
      // Upper & Lower Receiver
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.07, 0.28), gunMat);
      body.position.set(0, 0, -0.1);
      this.weaponMeshGroup.add(body);

      // Handguard / Rail System
      const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.22), tanMat);
      handguard.position.set(0, 0.01, -0.32);
      this.weaponMeshGroup.add(handguard);

      // Barrel
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.24, 8), darkMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.01, -0.48);
      this.weaponMeshGroup.add(barrel);

      // Flash Hider / Suppressor
      const hider = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 8), darkMat);
      hider.rotation.x = Math.PI / 2;
      hider.position.set(0, 0.01, -0.6);
      this.weaponMeshGroup.add(hider);

      // Magazine (Curved Stanag 30-rnd)
      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.14, 0.06), darkMat);
      mag.position.set(0, -0.09, -0.16);
      mag.rotation.x = 0.2;
      this.weaponMeshGroup.add(mag);

      // Pistol Grip
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.1, 0.04), tanMat);
      grip.position.set(0, -0.07, -0.02);
      grip.rotation.x = -0.35;
      this.weaponMeshGroup.add(grip);

      // Tactical Stock
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.08, 0.18), darkMat);
      stock.position.set(0, 0.01, 0.1);
      this.weaponMeshGroup.add(stock);

      // Top Picatinny Rail & Optic Sight
      const optic = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.03, 0.08), darkMat);
      optic.position.set(0, 0.055, -0.12);
      this.weaponMeshGroup.add(optic);

      // Sight glass ring
      const sightRing = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.04, 12), gunMat);
      sightRing.rotation.x = Math.PI / 2;
      sightRing.position.set(0, 0.06, -0.15);
      this.weaponMeshGroup.add(sightRing);

      this.muzzleFlashLight.position.set(0, 0.01, -0.62);
      this.muzzleFlashMesh.position.copy(this.muzzleFlashLight.position);

    } else if (weapon.id === 'pistol') {
      // 9MM Tactical Pistol
      // Slide
      const slide = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.04, 0.18), darkMat);
      slide.position.set(0, 0.02, -0.1);
      this.weaponMeshGroup.add(slide);

      // Frame & Grip
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.09, 0.045), gunMat);
      grip.position.set(0, -0.04, -0.04);
      grip.rotation.x = -0.25;
      this.weaponMeshGroup.add(grip);

      this.muzzleFlashLight.position.set(0, 0.02, -0.22);
      this.muzzleFlashMesh.position.copy(this.muzzleFlashLight.position);

    } else if (weapon.id === 'knife') {
      // Tactical Combat Knife
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.04, 0.22), new THREE.MeshStandardMaterial({
        color: 0x999999,
        metalness: 0.95,
        roughness: 0.2
      }));
      blade.position.set(0, 0.02, -0.18);
      this.weaponMeshGroup.add(blade);

      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.03, 0.12), darkMat);
      handle.position.set(0, 0, -0.03);
      this.weaponMeshGroup.add(handle);
    }
  }

  public fire(now: number, onHitscan: (damage: number) => void): boolean {
    if (this.isReloading) return false;
    const weapon = this.getActiveWeapon();

    if (weapon.id === 'knife') {
      // Melee attack
      if (now - this.lastFireTime < 1000 / weapon.fireRate) return false;
      this.lastFireTime = now;
      soundManager.playKnifeSlash();
      this.currentSpreadKick = 12;

      // Melee lunging animation
      this.recoilOffset.set(0.05, 0.05, 0.12);
      this.recoilRotation.set(-0.3, 0.4, 0.2);

      onHitscan(weapon.damage);
      return true;
    }

    const currentMag = this.ammoMag[weapon.id];
    if (currentMag <= 0) {
      soundManager.playDryFire();
      return false;
    }

    if (now - this.lastFireTime < 1000 / weapon.fireRate) {
      return false;
    }

    this.lastFireTime = now;
    this.ammoMag[weapon.id]--;

    // Audio
    if (weapon.id === 'm4a1') {
      soundManager.playRifleShot();
    } else {
      soundManager.playPistolShot();
    }

    // Recoil Kick
    this.currentSpreadKick = Math.min(30, this.currentSpreadKick + 8);
    const kickZ = weapon.recoilKick * (this.isAds ? 0.4 : 1.0);
    const kickPitch = (Math.random() * 0.04 + 0.06) * (this.isAds ? 0.35 : 1.0);
    const kickYaw = (Math.random() - 0.5) * 0.03 * (this.isAds ? 0.35 : 1.0);

    this.recoilOffset.z = kickZ;
    this.recoilRotation.x = kickPitch;
    this.recoilRotation.y = kickYaw;

    // Flash light & mesh
    this.muzzleFlashLight.intensity = 4.0;
    (this.muzzleFlashMesh.material as THREE.MeshBasicMaterial).opacity = 0.9;
    setTimeout(() => {
      this.muzzleFlashLight.intensity = 0;
      (this.muzzleFlashMesh.material as THREE.MeshBasicMaterial).opacity = 0;
    }, 45);

    this.updateHUD();
    onHitscan(weapon.damage);
    return true;
  }

  public reload(): void {
    const weapon = this.getActiveWeapon();
    if (this.isReloading || weapon.id === 'knife') return;

    const currentMag = this.ammoMag[weapon.id];
    const reserve = this.ammoReserve[weapon.id];

    if (currentMag >= weapon.maxMag || reserve <= 0) return;

    this.isReloading = true;
    this.reloadTimer = weapon.reloadTime;
    soundManager.playReloadSound();

    // Reload weapon dip animation
    this.recoilOffset.set(0, -0.14, 0.08);
    this.recoilRotation.set(-0.4, 0.2, 0.1);
  }

  public update(deltaSec: number): void {
    const weapon = this.getActiveWeapon();

    // Reload completion
    if (this.isReloading) {
      this.reloadTimer -= deltaSec;
      if (this.reloadTimer <= 0) {
        this.isReloading = false;
        const needed = weapon.maxMag - this.ammoMag[weapon.id];
        const loaded = Math.min(needed, this.ammoReserve[weapon.id]);
        this.ammoMag[weapon.id] += loaded;
        this.ammoReserve[weapon.id] -= loaded;
        this.updateHUD();
      }
    }

    // Spread recovery
    this.currentSpreadKick = Math.max(0, this.currentSpreadKick - deltaSec * 45);

    // Interpolate weapon position to Hipfire vs ADS
    const targetBasePos = this.isAds ? weapon.adsPos : weapon.hipPos;

    // Recoil recovery spring
    this.recoilOffset.lerp(new THREE.Vector3(0, 0, 0), deltaSec * 14);
    this.recoilRotation.x += (0 - this.recoilRotation.x) * deltaSec * 14;
    this.recoilRotation.y += (0 - this.recoilRotation.y) * deltaSec * 14;
    this.recoilRotation.z += (0 - this.recoilRotation.z) * deltaSec * 14;

    this.gunPivot.position.set(
      targetBasePos.x + this.recoilOffset.x,
      targetBasePos.y + this.recoilOffset.y,
      targetBasePos.z + this.recoilOffset.z
    );

    this.gunPivot.rotation.set(
      this.recoilRotation.x,
      this.recoilRotation.y,
      this.recoilRotation.z
    );
  }

  public updateHUD(): void {
    const weapon = this.getActiveWeapon();
    this.hud.updateWeaponHUD(
      weapon.name,
      weapon.caliber,
      this.ammoMag[weapon.id],
      this.ammoReserve[weapon.id],
      weapon.maxMag,
      this.lethalCount,
      this.tacticalCount
    );
  }
}
