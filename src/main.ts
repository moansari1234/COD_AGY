import * as THREE from 'three';
import { Renderer } from './core/Renderer.js';
import { InputController } from './core/InputController.js';
import { Loop } from './core/Loop.js';
import { SpatialGrid } from './core/SpatialGrid.js';
import { BallisticsSystem } from './weapons/BallisticsSystem.js';
import { GrenadeSystem } from './weapons/GrenadeSystem.js';
import { PlayerController } from './player/PlayerController.js';
import { createM4A1Weapon } from './weapons/WeaponPresets.js';
import { TacticalCompound } from './world/TacticalCompound.js';
import { EnvironmentLighting } from './world/EnvironmentLighting.js';
import { PostProcessing } from './effects/PostProcessing.js';
import { ParticleSystem } from './effects/ParticleSystem.js';
import { AudioEngine } from './audio/AudioEngine.js';
import { HUDController, EnemyRadarData } from './ui/HUDController.js';
import { PauseMenu } from './ui/PauseMenu.js';
import { EnemyManager } from './entities/EnemyManager.js';
import { SoundEvent, SpatialEntity } from './types/index.js';

/**
 * Main Game Engine Bootstrapper for Call of Duty: Modern Warfare Three.js FPS.
 */
export class GameApp {
  public readonly scene = new THREE.Scene();
  public readonly renderer: Renderer;
  public readonly input: InputController;
  public readonly spatialGrid: SpatialGrid;
  public readonly loop: Loop;
  public readonly audioEngine: AudioEngine;
  public readonly ballistics: BallisticsSystem;
  public readonly grenadeSystem: GrenadeSystem;
  public readonly compound: TacticalCompound;
  public readonly lighting: EnvironmentLighting;
  public readonly postProcessing: PostProcessing;
  public readonly particleSystem: ParticleSystem;
  public readonly player: PlayerController;
  public readonly hud: HUDController;
  public readonly pauseMenu: PauseMenu;
  public readonly enemyManager: EnemyManager;

  // Combat Stats
  private playerHealth = 100;
  private kills = 0;
  private score = 0;

  constructor() {
    const container = document.getElementById('canvas-container') || document.getElementById('game-container') || document.body;

    // 1. Initialize WebGL2 Renderer
    this.renderer = new Renderer({
      container,
      fov: 80,
      minDpr: 1.0,
      maxDpr: 2.0,
      toneMappingExposure: 1.05,
      shadowMapSize: 2048,
    });

    // 2. Initialize Audio Engine & MiniMax Soundtrack Streamer
    this.audioEngine = AudioEngine.getInstance();
    this.audioEngine.init();

    // 3. Initialize Spatial Hash Grid for 3D Collisions & Raycasting
    this.spatialGrid = new SpatialGrid({ cellSize: 4.0 });

    // 4. Build Multi-Tier Tactical Compound (Killhouse 100m x 100m Map)
    this.compound = new TacticalCompound();
    this.scene.add(this.compound.group);

    // Register compound colliders in SpatialGrid
    this.compound.colliders.forEach((box, idx) => {
      const obstacleEntity: SpatialEntity = {
        id: `obstacle_${idx}`,
        type: 'wall',
        layer: 1 << 0,
        bounds: box,
        surfaceType: 'concrete',
        isSolid: true,
        blocksLineOfSight: true,
        isAlive: false,
      };
      this.spatialGrid.addEntity(obstacleEntity);
    });

    // 5. Setup Tactical Environment Lighting, God Rays, Flickering Lights & Dust Motes
    this.lighting = new EnvironmentLighting(
      this.scene,
      this.compound.skylightPositions,
      this.compound.indoorLightPositions
    );

    // 6. Initialize High Performance Particle System
    this.particleSystem = new ParticleSystem(this.scene);

    // 7. Initialize Post-Processing Pipeline (Bloom, SSAO, Modern Warfare LUT, Grain, Vignette, CA)
    this.postProcessing = new PostProcessing(
      this.renderer.renderer,
      this.scene,
      this.renderer.camera,
      window.innerWidth,
      window.innerHeight,
      false
    );

    // 8. Initialize Ballistics & Grenade Systems
    this.ballistics = new BallisticsSystem(this.scene, this.spatialGrid);
    this.grenadeSystem = new GrenadeSystem(this.scene, this.spatialGrid);

    // 9. Initialize HUD Controller & Pause Menu
    this.hud = new HUDController();
    this.pauseMenu = new PauseMenu(this.hud);

    // 10. Initialize Input Controller
    this.input = new InputController({
      domElement: this.renderer.domElement,
      mouseSensitivity: 0.0022,
      adsSensitivityMultiplier: 0.58,
    });

    // 11. Initialize Player Controller & Equip M4A1 Tactical Rifle
    this.player = new PlayerController(
      this.renderer.camera,
      this.input,
      this.ballistics,
      this.grenadeSystem
    );
    this.player.position.set(0, 1.7, 24); // Courtyard start

    const m4a1Weapon = createM4A1Weapon();
    this.player.equipWeapon(m4a1Weapon, 1);

    // 12. Connect Audio Callbacks
    const onSound = (evt: SoundEvent) => {
      this.handleSoundEvent(evt);
    };
    this.ballistics.onSoundTrigger = onSound;
    this.grenadeSystem.onSoundTrigger = onSound;
    m4a1Weapon.onSoundTrigger = onSound;

    // Connect Flashbang Blindness
    this.grenadeSystem.onFlashbangBlind = (intensity: number) => {
      this.renderer.setFlashbangIntensity(intensity);
      this.hud.triggerFlashbangEffect();
    };

    // 13. Initialize Tactical Enemy AI Combatant Coordinator
    this.enemyManager = new EnemyManager({
      scene: this.scene,
      spatialGrid: this.spatialGrid,
      environmentColliders: this.compound.colliders,
      hudController: this.hud,
      onPlayerDamage: (damage: number, damageDirection?: THREE.Vector3) => {
        this.takePlayerDamage(damage, damageDirection);
      },
    });

    // Start wave with appropriate soundtrack
    this.startWave(1);

    // 14. Setup Fixed-Step High-Precision Game Loop (60Hz physics accumulator)
    this.loop = new Loop({
      fixedDelta: 1.0 / 60.0,
      maxAccumulator: 0.2,
      autoStart: true,
    });

    this.setupGameLoop();
    this.setupEventListeners();
  }

  public startWave(waveNum: number) {
    this.enemyManager.startWave(waveNum);
    if (waveNum >= 3) {
      this.audioEngine.music.playTrack('climax');
    } else {
      this.audioEngine.music.playTrack('combat');
    }
  }

  private takePlayerDamage(damage: number, damageDirection?: THREE.Vector3) {
    this.playerHealth = Math.max(0, this.playerHealth - damage);
    this.hud.updateHealth(this.playerHealth);
    this.audioEngine.setHealth(this.playerHealth);

    if (damageDirection) {
      const attackerPos = {
        x: this.player.position.x + damageDirection.x * 10,
        z: this.player.position.z + damageDirection.z * 10,
      };
      this.hud.triggerDamageIndicator(attackerPos, { x: this.player.position.x, z: this.player.position.z }, this.input.yaw);
    }
    this.postProcessing.triggerImpactShock(0.018);
  }

  private handleSoundEvent(evt: SoundEvent) {
    if (evt.type === 'hitmarker') {
      this.hud.triggerHitmarker('body');
    } else if (evt.type === 'hitmarker_headshot') {
      this.hud.triggerHitmarker('headshot');
    }
  }

  private setupGameLoop() {
    // Fixed Update Loop (Deterministic 60Hz Physics, AI & Ballistics)
    this.loop.onFixedUpdate((fixedDelta: number) => {
      if (this.pauseMenu.getIsPaused()) return;

      // 1. Update Player Movement & Compound Collisions
      this.player.fixedUpdate(fixedDelta);
      const correctedPos = this.compound.checkPlayerCollision(this.player.position, 0.45);
      this.player.position.copy(correctedPos);

      // 2. Update Ballistics & Grenades
      this.ballistics.update(fixedDelta, this.renderer.camera.position);
      const forwardDir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.renderer.camera.quaternion);
      this.grenadeSystem.update(fixedDelta, this.renderer.camera.position, forwardDir);

      // 3. Update Tactical Enemy AI
      this.enemyManager.update(fixedDelta, this.player.position, this.player.movementState.velocity);

      // 4. Check Explosive Barrel Detonations
      this.checkExplosiveBarrels();
    });

    // Render Update Loop (Variable Frame Interpolation, VFX, Shaders & HUD)
    this.loop.onRenderUpdate((dt: number, alpha: number) => {
      if (this.pauseMenu.getIsPaused()) return;

      // 1. Update Player Interpolation & Camera
      this.player.renderUpdate(dt, alpha);

      // 2. Update Environment Lighting, God Rays & Dust Motes
      this.lighting.update(dt);

      // 3. Update Particle VFX
      this.particleSystem.update(dt, this.renderer.camera);

      // 4. Update HUD (Compass, Minimap Radar, Dynamic Crosshairs, Killstreaks)
      this.updateHUD(dt);

      // 5. Update Audio Engine Spatial Listener
      this.audioEngine.updateFromCamera(this.renderer.camera);

      // 6. Render Scene with AAA Post-Processing Pipeline
      this.postProcessing.render(dt);

      // 7. Clear Input Transient Triggers
      this.input.update(dt);
    });
  }

  private updateHUD(dt: number) {
    const playerPos = this.player.position;
    const playerYaw = this.input.yaw;

    // Collect enemy radar data
    const activeEnemies = this.enemyManager.getEnemies();
    const enemyRadarData: EnemyRadarData[] = activeEnemies.map((e) => ({
      id: e.id,
      x: e.group.position.x,
      y: e.group.position.y,
      z: e.group.position.z,
      isAlive: e.isAlive,
    }));

    // Update Top Tactical Compass
    this.hud.updateCompass(playerYaw, playerPos, enemyRadarData);

    // Update Rotating Minimap Radar
    const walls = this.compound.colliders.map((b) => ({
      x: (b.min.x + b.max.x) / 2,
      z: (b.min.z + b.max.z) / 2,
      width: b.max.x - b.min.x,
      depth: b.max.z - b.min.z,
    }));
    this.hud.updateMinimap(playerPos, playerYaw, enemyRadarData, walls, dt);

    // Update Center Dynamic Crosshair
    const speedRatio = this.player.movementState.speed / 8.0;
    const isGrounded = this.player.movementState.isGrounded;
    const isAds = this.input.isAimingDownSights;
    const firingSpread = (this.player.currentWeapon ? this.player.currentWeapon.currentSpread : 0.02) * 140;
    this.hud.updateCrosshair(speedRatio, isGrounded, firingSpread, isAds);

    // Update Weapon HUD Ammo & Stance
    const weapon = this.player.currentWeapon;
    this.hud.updateWeaponHUD(
      weapon ? weapon.config.name : 'M4A1',
      '5.56 NATO',
      weapon ? weapon.ammo : 30,
      weapon ? weapon.reserveAmmo : 120,
      weapon ? weapon.config.magazineSize : 30,
      2,
      2
    );

    const speedKmh = this.player.movementState.speed * 3.6;
    const stance = this.player.movementState.isSliding
      ? 'SLIDE'
      : this.player.movementState.isCrouching
      ? 'CROUCH'
      : this.player.movementState.isSprinting
      ? 'SPRINT'
      : 'STAND';
    this.hud.updateMovementHUD(stance, speedKmh);
  }

  private checkExplosiveBarrels() {
    this.compound.explosiveBarrels.forEach((barrel) => {
      if (!barrel.exploded && barrel.health <= 0) {
        barrel.exploded = true;
        barrel.mesh.visible = false;

        // Trigger Explosion VFX & Audio
        this.particleSystem.emitExplosion(barrel.position, 2.5);
        this.audioEngine.playExplosion({
          position: { x: barrel.position.x, y: barrel.position.y, z: barrel.position.z },
          distance: barrel.position.distanceTo(this.player.position),
          causeTinnitus: true,
        });
        this.postProcessing.triggerImpactShock(0.04);

        // Blast Damage to nearby enemies
        const blastHits: SpatialEntity[] = [];
        this.spatialGrid.querySphere(barrel.position, 8.0, blastHits);
        blastHits.forEach((entity) => {
          if (entity.type === 'enemy' && entity.onDamage) {
            entity.onDamage(120, {
              hit: true,
              point: barrel.position,
              normal: new THREE.Vector3(0, 1, 0),
              distance: 1.0,
              hitbox: 'torso',
              surface: 'flesh',
              entityId: entity.id,
              damage: 120,
              isHeadshot: false,
              penetrated: false,
            });
          }
        });

        // Damage to player if nearby
        const distToPlayer = barrel.position.distanceTo(this.player.position);
        if (distToPlayer < 8.0) {
          const dmg = (1.0 - distToPlayer / 8.0) * 85;
          this.takePlayerDamage(dmg);
        }
      }
    });
  }

  private setupEventListeners() {
    // Window Resize Handler
    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.renderer.resize(w, h);
      this.postProcessing.setSize(w, h);
    });

    // Pause Menu FOV change callback
    this.pauseMenu.onFovChangeCallbacks.push((fov: number) => {
      this.renderer.camera.fov = fov;
      this.renderer.camera.updateProjectionMatrix();
    });

    // Pause Menu Restart Mission callback
    this.pauseMenu.onRestartCallbacks.push(() => {
      this.player.position.set(0, 1.7, 24);
      this.playerHealth = 100;
      this.hud.updateHealth(100);
      this.audioEngine.setHealth(100);
      this.startWave(1);
    });

    // Keybinds: Killstreaks (Key 3: UAV, Key 4: Airstrike), Pause (Esc/P)
    window.addEventListener('keydown', (e) => {
      if (e.key === '3') {
        if (this.kills >= 3) {
          this.hud.activateUavStreak();
          this.audioEngine.playRadioAnnouncer('uav_online');
        }
      }
      if (e.key === '4') {
        if (this.kills >= 5) {
          this.hud.executeAirstrike();
          this.audioEngine.playRadioAnnouncer('airstrike_inbound');
          this.triggerAirstrikeBarrage();
        }
      }

      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        this.pauseMenu.toggle();
        if (this.pauseMenu.getIsPaused()) {
          this.input.exitPointerLock();
        } else {
          this.input.requestPointerLock();
        }
      }
    });

    // User gesture audio unlock & initial music play
    window.addEventListener('click', () => {
      this.audioEngine.resume();
      this.audioEngine.music.playTrack('combat');
    }, { once: true });
  }

  private triggerAirstrikeBarrage() {
    // Switch music to intense Climax track during airstrike
    this.audioEngine.music.playTrack('climax', 0.5);

    // 3 Sequential Cluster Bomb Explosions across the compound courtyard
    const strikeTargets = [
      new THREE.Vector3(12, 0, -4),
      new THREE.Vector3(4, 0, 14),
      new THREE.Vector3(-8, 0, 16),
    ];

    strikeTargets.forEach((pos, idx) => {
      setTimeout(() => {
        this.particleSystem.emitExplosion(pos, 3.5);
        this.audioEngine.playExplosion({
          position: { x: pos.x, y: pos.y, z: pos.z },
          distance: pos.distanceTo(this.player.position),
          causeTinnitus: true,
        });
        this.postProcessing.triggerImpactShock(0.06);

        // Blast damage in strike zone
        const strikeHits: SpatialEntity[] = [];
        this.spatialGrid.querySphere(pos, 12.0, strikeHits);
        strikeHits.forEach((entity) => {
          if (entity.type === 'enemy' && entity.onDamage) {
            entity.onDamage(250, {
              hit: true,
              point: pos,
              normal: new THREE.Vector3(0, 1, 0),
              distance: 1.0,
              hitbox: 'torso',
              surface: 'flesh',
              entityId: entity.id,
              damage: 250,
              isHeadshot: false,
              penetrated: false,
            });
          }
        });
      }, 1200 + idx * 600);
    });
  }
}

// Bootstrap Application on DOM Ready
if (typeof window !== 'undefined') {
  window.addEventListener('DOMContentLoaded', () => {
    new GameApp();
  });
}
