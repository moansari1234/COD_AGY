import * as THREE from 'three';
import {
  EnemySoldier,
  SoldierConfig
} from './EnemySoldier';
import {
  EnemyFaction,
  EnemyState,
  HitboxZone,
  HitResult,
  CoverPoint,
  TacticalSpawnPoint,
  WaveConfig,
  IHUDController,
  IKillfeed
} from '../types/combat';
import { TacticalVoiceAudio } from '../audio/TacticalVoiceAudio';
import { CombatFXManager } from '../effects/CombatFX';
import { BloodFXManager } from '../effects/BloodFX';
import { HUDController, EnemyRadarData } from '../ui/HUDController';

import { SpatialGrid } from '../core/SpatialGrid';
import { SpatialEntity, EntityHitbox } from '../types/index';

export interface EnemyManagerConfig {
  scene: THREE.Scene;
  spatialGrid?: SpatialGrid;
  environmentColliders?: THREE.Box3[];
  hudController?: HUDController | IHUDController;
  killfeed?: IKillfeed;
  onPlayerDamage?: (damage: number, damageDirection?: THREE.Vector3) => void;
}

/**
 * Tactical Enemy AI Behavior Coordinator.
 * Manages wave spawning, multi-agent squad tactics (Flanking, Suppressive Fire, Cover Seeking),
 * Line-of-sight raycasting, reaction delays, accuracy spread, tactical voice callouts,
 * and seamless scoring/killfeed reporting to HUDController.
 */
export class EnemyManager {
  private scene: THREE.Scene;
  private spatialGrid?: SpatialGrid;
  private colliders: THREE.Box3[] = [];
  private hudController?: HUDController | IHUDController;
  private killfeed?: IKillfeed;
  private onPlayerDamageCallback?: (damage: number, damageDirection?: THREE.Vector3) => void;

  // Active Combatants
  private enemies: EnemySoldier[] = [];
  private spatialEntities = new Map<string, SpatialEntity>();
  private enemyIdCounter = 1;

  // Wave & Spawn Management
  public currentWave = 1;
  public totalEnemiesInWave = 4;
  public enemiesRemaining = 4;
  public waveInProgress = false;
  private spawnTimer = 0;
  private enemiesSpawnedThisWave = 0;
  private waveConfigs: WaveConfig[] = [];

  // Tactical Spawn Points across the Tactical Compound Map
  private spawnPoints: TacticalSpawnPoint[] = [
    {
      id: 'spawn_courtyard_north',
      position: new THREE.Vector3(0, 0, -28),
      rotation: 0,
      faction: 'SHADOW_COMPANY',
      patrolRoute: [new THREE.Vector3(-10, 0, -20), new THREE.Vector3(10, 0, -20), new THREE.Vector3(0, 0, -28)]
    },
    {
      id: 'spawn_warehouse_catwalk',
      position: new THREE.Vector3(-18, 0, -12),
      rotation: Math.PI / 4,
      faction: 'SPETSNAZ',
      patrolRoute: [new THREE.Vector3(-22, 0, -5), new THREE.Vector3(-15, 0, -18)]
    },
    {
      id: 'spawn_east_sandbags',
      position: new THREE.Vector3(22, 0, -8),
      rotation: -Math.PI / 3,
      faction: 'SHADOW_COMPANY',
      patrolRoute: [new THREE.Vector3(20, 0, 5), new THREE.Vector3(25, 0, -15)]
    },
    {
      id: 'spawn_containers_west',
      position: new THREE.Vector3(-24, 0, 14),
      rotation: Math.PI / 2,
      faction: 'URBAN_MERC',
      patrolRoute: [new THREE.Vector3(-18, 0, 8), new THREE.Vector3(-26, 0, 20)]
    },
    {
      id: 'spawn_south_perimeter',
      position: new THREE.Vector3(12, 0, 26),
      rotation: Math.PI,
      faction: 'SPETSNAZ',
      patrolRoute: [new THREE.Vector3(0, 0, 24), new THREE.Vector3(18, 0, 22)]
    },
    {
      id: 'spawn_north_alley',
      position: new THREE.Vector3(18, 0, -32),
      rotation: -Math.PI / 2,
      faction: 'SHADOW_COMPANY',
      patrolRoute: [new THREE.Vector3(22, 0, -25), new THREE.Vector3(10, 0, -30)]
    },
    {
      id: 'spawn_warehouse_interior',
      position: new THREE.Vector3(-26, 0, -26),
      rotation: 0.3,
      faction: 'SPETSNAZ',
      patrolRoute: [new THREE.Vector3(-20, 0, -22), new THREE.Vector3(-30, 0, -30)]
    },
    {
      id: 'spawn_container_stack',
      position: new THREE.Vector3(8, 0, -10),
      rotation: -0.5,
      faction: 'SHADOW_COMPANY',
      patrolRoute: [new THREE.Vector3(5, 0, 0), new THREE.Vector3(12, 0, -16)]
    }
  ];

  // Tactical Cover Points Database
  private coverPoints: CoverPoint[] = [
    { id: 'cover_c1', position: new THREE.Vector3(6, 0, -6), normal: new THREE.Vector3(0, 0, 1), height: 'low', quality: 0.9 },
    { id: 'cover_c2', position: new THREE.Vector3(-6, 0, -6), normal: new THREE.Vector3(0, 0, 1), height: 'low', quality: 0.9 },
    { id: 'cover_w1', position: new THREE.Vector3(-14, 0, -8), normal: new THREE.Vector3(1, 0, 0), height: 'high', quality: 0.85 },
    { id: 'cover_e1', position: new THREE.Vector3(16, 0, -4), normal: new THREE.Vector3(-1, 0, 0), height: 'low', quality: 0.85 },
    { id: 'cover_s1', position: new THREE.Vector3(0, 0, 12), normal: new THREE.Vector3(0, 0, -1), height: 'low', quality: 0.8 },
    { id: 'cover_nw', position: new THREE.Vector3(-12, 0, -22), normal: new THREE.Vector3(0, 0, 1), height: 'high', quality: 0.95 },
    { id: 'cover_ne', position: new THREE.Vector3(14, 0, -20), normal: new THREE.Vector3(0, 0, 1), height: 'low', quality: 0.85 }
  ];

  // AI Individual Context Memory
  private aiMemory = new Map<string, {
    spottedPlayer: boolean;
    lastSeenPlayerPos: THREE.Vector3;
    lastSeenTime: number;
    reactionTimer: number;
    burstRemaining: number;
    burstTimer: number;
    stateTimer: number;
    targetCover: CoverPoint | null;
    flankAngleOffset: number;
    patrolIndex: number;
  }>();

  // Raycasting Line-of-Sight & Ballistics
  private losRaycaster = new THREE.Raycaster();
  private tempVec = new THREE.Vector3();
  private tempVec2 = new THREE.Vector3();

  // Performance Spatial Update Throttling
  private frameCount = 0;

  constructor(config: EnemyManagerConfig) {
    this.scene = config.scene;
    this.spatialGrid = config.spatialGrid;
    this.colliders = config.environmentColliders || [];
    this.hudController = config.hudController;
    this.killfeed = config.killfeed;
    this.onPlayerDamageCallback = config.onPlayerDamage;

    // Initialize Wave Configurations
    this.initWaveConfigs();

    // Initialize Combat & Audio Subsystems
    CombatFXManager.getInstance(this.scene);
    BloodFXManager.getInstance(this.scene);
    TacticalVoiceAudio.getInstance();
  }

  /**
   * Defines progressive wave configurations
   */
  private initWaveConfigs(): void {
    this.waveConfigs = [
      {
        waveNumber: 1,
        totalEnemies: 4,
        simultaneousMax: 4,
        spawnInterval: 2.5,
        spetsnazRatio: 0.25,
        shadowCompanyRatio: 0.75,
        aggressionMultiplier: 1.0,
        accuracyMultiplier: 1.0,
        healthMultiplier: 1.0
      },
      {
        waveNumber: 2,
        totalEnemies: 6,
        simultaneousMax: 5,
        spawnInterval: 2.0,
        spetsnazRatio: 0.5,
        shadowCompanyRatio: 0.5,
        aggressionMultiplier: 1.2,
        accuracyMultiplier: 1.15,
        healthMultiplier: 1.1
      },
      {
        waveNumber: 3,
        totalEnemies: 8,
        simultaneousMax: 6,
        spawnInterval: 1.6,
        spetsnazRatio: 0.6,
        shadowCompanyRatio: 0.4,
        aggressionMultiplier: 1.4,
        accuracyMultiplier: 1.3,
        healthMultiplier: 1.25
      },
      {
        waveNumber: 4,
        totalEnemies: 12,
        simultaneousMax: 8,
        spawnInterval: 1.2,
        spetsnazRatio: 0.5,
        shadowCompanyRatio: 0.5,
        aggressionMultiplier: 1.6,
        accuracyMultiplier: 1.45,
        healthMultiplier: 1.4
      }
    ];
  }

  /**
   * Starts a new combat wave
   */
  public startWave(waveNum: number = 1): void {
    this.currentWave = waveNum;
    const config = this.getWaveConfig(waveNum);

    this.totalEnemiesInWave = config.totalEnemies;
    this.enemiesRemaining = config.totalEnemies;
    this.enemiesSpawnedThisWave = 0;
    this.spawnTimer = 0.5;
    this.waveInProgress = true;

    // Notify HUD
    if (this.hudController) {
      if ('updateWaveInfo' in this.hudController) {
        this.hudController.updateWaveInfo(this.currentWave, this.enemiesRemaining, this.totalEnemiesInWave);
      }
      if ('showTacticalNotification' in this.hudController) {
        this.hudController.showTacticalNotification(`WAVE ${this.currentWave} - HOSTILES INBOUND`, 3000);
      }
    }

    TacticalVoiceAudio.getInstance().playCallout('CONTACT', new THREE.Vector3(0, 0, 0), 'hq');
  }

  private getWaveConfig(waveNum: number): WaveConfig {
    const idx = Math.min(waveNum - 1, this.waveConfigs.length - 1);
    const base = this.waveConfigs[idx];

    if (waveNum > this.waveConfigs.length) {
      // Dynamic scaling for high waves (Wave 5+)
      const scale = waveNum - this.waveConfigs.length;
      return {
        waveNumber: waveNum,
        totalEnemies: base.totalEnemies + scale * 3,
        simultaneousMax: Math.min(12, base.simultaneousMax + Math.floor(scale * 0.5)),
        spawnInterval: Math.max(0.8, base.spawnInterval - scale * 0.1),
        spetsnazRatio: 0.5,
        shadowCompanyRatio: 0.5,
        aggressionMultiplier: base.aggressionMultiplier + scale * 0.15,
        accuracyMultiplier: Math.min(2.0, base.accuracyMultiplier + scale * 0.1),
        healthMultiplier: base.healthMultiplier + scale * 0.15
      };
    }
    return base;
  }

  /**
   * Spawns an individual soldier at the most tactical position relative to player
   */
  public spawnEnemy(faction?: EnemyFaction, customPos?: THREE.Vector3): EnemySoldier | null {
    const waveCfg = this.getWaveConfig(this.currentWave);

    // Pick best spawn point (farthest from direct player line of sight)
    let spawnPt = this.spawnPoints[Math.floor(Math.random() * this.spawnPoints.length)];
    if (customPos) {
      spawnPt = {
        id: `custom_spawn_${this.enemyIdCounter}`,
        position: customPos,
        rotation: 0
      };
    }

    const assignedFaction: EnemyFaction =
      faction ||
      (Math.random() < waveCfg.spetsnazRatio
        ? 'SPETSNAZ'
        : Math.random() < 0.8
        ? 'SHADOW_COMPANY'
        : 'URBAN_MERC');

    const soldierId = `soldier_${this.enemyIdCounter++}`;

    const soldierConfig: SoldierConfig = {
      id: soldierId,
      faction: assignedFaction,
      position: spawnPt.position.clone().add(
        new THREE.Vector3((Math.random() - 0.5) * 2.0, 0, (Math.random() - 0.5) * 2.0)
      ),
      rotationY: spawnPt.rotation,
      stats: {
        health: 100 * waveCfg.healthMultiplier,
        armor: 50 * waveCfg.healthMultiplier,
        accuracy: Math.max(0.02, 0.045 / waveCfg.accuracyMultiplier),
        reactionTime: Math.max(0.18, 0.32 / waveCfg.aggressionMultiplier),
        moveSpeed: 2.2 * Math.min(1.3, waveCfg.aggressionMultiplier),
        sprintSpeed: 4.8 * Math.min(1.25, waveCfg.aggressionMultiplier)
      }
    };

    const soldier = new EnemySoldier(this.scene, soldierConfig);
    this.enemies.push(soldier);

    // Register in SpatialGrid for Ballistics and Raycast system
    if (this.spatialGrid) {
      const p = soldier.group.position;
      const bounds = new THREE.Box3(
        new THREE.Vector3(p.x - 0.35, p.y, p.z - 0.35),
        new THREE.Vector3(p.x + 0.35, p.y + 1.85, p.z + 0.35)
      );

      const hitboxes: EntityHitbox[] = [
        {
          type: 'head',
          multiplier: 2.5,
          bounds: new THREE.Box3(
            new THREE.Vector3(p.x - 0.2, p.y + 1.45, p.z - 0.2),
            new THREE.Vector3(p.x + 0.2, p.y + 1.85, p.z + 0.2)
          )
        },
        {
          type: 'torso',
          multiplier: 1.0,
          bounds: new THREE.Box3(
            new THREE.Vector3(p.x - 0.3, p.y + 0.85, p.z - 0.25),
            new THREE.Vector3(p.x + 0.3, p.y + 1.45, p.z + 0.25)
          )
        },
        {
          type: 'legs',
          multiplier: 0.7,
          bounds: new THREE.Box3(
            new THREE.Vector3(p.x - 0.3, p.y, p.z - 0.25),
            new THREE.Vector3(p.x + 0.3, p.y + 0.85, p.z + 0.25)
          )
        }
      ];

      const spatialEntity: SpatialEntity = {
        id: soldier.id,
        type: 'enemy',
        layer: 1 << 1,
        bounds,
        hitboxes,
        surfaceType: 'flesh',
        isSolid: true,
        blocksLineOfSight: true,
        health: soldier.health,
        maxHealth: soldier.maxHealth,
        isAlive: true,
        onDamage: (damage: number, hitRes) => {
          const zone: HitboxZone = hitRes.hitbox === 'head' ? 'head' : hitRes.hitbox === 'torso' ? 'torso' : 'limbs';
          const result = soldier.takeDamage(damage, zone, hitRes.point, hitRes.normal, 'Player');
          if (result.hit) {
            this.reportHitToHUD(result);
          }
        }
      };

      this.spatialEntities.set(soldier.id, spatialEntity);
      this.spatialGrid.addEntity(spatialEntity);
    }

    // Initialize AI Memory
    this.aiMemory.set(soldierId, {
      spottedPlayer: false,
      lastSeenPlayerPos: new THREE.Vector3(),
      lastSeenTime: 0,
      reactionTimer: soldier.stats.reactionTime,
      burstRemaining: soldier.stats.burstSize,
      burstTimer: 0,
      stateTimer: 0,
      targetCover: null,
      flankAngleOffset: (Math.random() > 0.5 ? 1 : -1) * (Math.PI / 2 + (Math.random() - 0.5) * 0.4),
      patrolIndex: 0
    });

    return soldier;
  }

  /**
   * Main behavior update tick for all active AI combatants
   */
  public update(delta: number, playerPos: THREE.Vector3, playerVelocity?: THREE.Vector3): void {
    this.frameCount++;

    // 1. Manage Wave Spawning
    if (this.waveInProgress) {
      const waveCfg = this.getWaveConfig(this.currentWave);
      const activeCount = this.enemies.filter(e => e.isAlive).length;

      if (this.enemiesSpawnedThisWave < waveCfg.totalEnemies && activeCount < waveCfg.simultaneousMax) {
        this.spawnTimer -= delta;
        if (this.spawnTimer <= 0) {
          this.spawnEnemy();
          this.enemiesSpawnedThisWave++;
          this.spawnTimer = waveCfg.spawnInterval;
        }
      }

      // Check wave completion
      if (this.enemiesSpawnedThisWave >= waveCfg.totalEnemies && activeCount === 0) {
        this.waveInProgress = false;
        if (this.hudController && 'showTacticalNotification' in this.hudController) {
          this.hudController.showTacticalNotification(`WAVE ${this.currentWave} CLEARED!`, 4000);
        }
        TacticalVoiceAudio.getInstance().playCallout('TARGET_DOWN', new THREE.Vector3(0, 0, 0), 'hq');
      }
    }

    // 2. Update FX Subsystems
    CombatFXManager.getInstance().update(delta);
    BloodFXManager.getInstance().update(delta);

    // 3. Update Individual Enemy AI State & Behaviors
    const now = performance.now();

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const soldier = this.enemies[i];

      // Remove dead enemies after 20 seconds
      if (!soldier.isAlive) {
        soldier.update(delta);
        if (this.spatialGrid && this.spatialEntities.has(soldier.id)) {
          this.spatialGrid.removeEntity(soldier.id);
          this.spatialEntities.delete(soldier.id);
        }
        if (now - soldier.deathTime > 20000) {
          soldier.dispose(this.scene);
          this.aiMemory.delete(soldier.id);
          this.enemies.splice(i, 1);
        }
        continue;
      }

      const mem = this.aiMemory.get(soldier.id);
      if (!mem) continue;

      mem.stateTimer += delta;

      // Distance and Direction to Player
      const distToPlayer = soldier.group.position.distanceTo(playerPos);
      const dirToPlayer = this.tempVec.subVectors(playerPos, soldier.group.position).normalize();

      // Check Line of Sight (LOS)
      const hasLos = this.checkLineOfSight(soldier, playerPos, distToPlayer);

      if (hasLos) {
        if (!mem.spottedPlayer) {
          // Just spotted player!
          mem.spottedPlayer = true;
          mem.reactionTimer = soldier.stats.reactionTime;
          this.broadcastPlayerSpotted(soldier, playerPos);
        }
        mem.lastSeenPlayerPos.copy(playerPos);
        mem.lastSeenTime = now;
      } else {
        // Player lost from sight
        if (now - mem.lastSeenTime > 8000) {
          mem.spottedPlayer = false;
        }
      }

      // State Transition Logic
      this.evaluateStateTransitions(soldier, mem, distToPlayer, hasLos, playerPos);

      // Execute Behaviors based on Active State
      this.executeStateBehavior(soldier, mem, delta, playerPos, hasLos, distToPlayer);

      // Update Soldier Bones & Mesh Kinematics
      soldier.update(delta, mem.spottedPlayer ? playerPos : undefined);

      // Update SpatialGrid Entity Position
      if (this.spatialGrid) {
        const spEntity = this.spatialEntities.get(soldier.id);
        if (spEntity) {
          const p = soldier.group.position;
          spEntity.bounds.min.set(p.x - 0.35, p.y, p.z - 0.35);
          spEntity.bounds.max.set(p.x + 0.35, p.y + 1.85, p.z + 0.35);

          if (spEntity.hitboxes) {
            // Head
            spEntity.hitboxes[0].bounds.min.set(p.x - 0.2, p.y + 1.45, p.z - 0.2);
            spEntity.hitboxes[0].bounds.max.set(p.x + 0.2, p.y + 1.85, p.z + 0.2);
            // Torso
            spEntity.hitboxes[1].bounds.min.set(p.x - 0.3, p.y + 0.85, p.z - 0.25);
            spEntity.hitboxes[1].bounds.max.set(p.x + 0.3, p.y + 1.45, p.z + 0.25);
            // Legs
            spEntity.hitboxes[2].bounds.min.set(p.x - 0.3, p.y, p.z - 0.25);
            spEntity.hitboxes[2].bounds.max.set(p.x + 0.3, p.y + 0.85, p.z + 0.25);
          }
          spEntity.health = soldier.health;
          spEntity.isAlive = soldier.isAlive;
          this.spatialGrid.updateEntity(spEntity);
        }
      }
    }

    // 4. Update HUD Radar / Minimap
    this.updateHudRadar(playerPos);
  }

  /**
   * Raycast check against environment obstacles to verify Line-of-Sight
   */
  private checkLineOfSight(soldier: EnemySoldier, playerPos: THREE.Vector3, dist: number): boolean {
    if (dist > 55.0) return false; // Beyond max vision range

    // Eye position of soldier (~1.65m height)
    const eyePos = soldier.group.position.clone();
    eyePos.y += 1.65;

    // Player target chest position
    const targetPos = playerPos.clone();
    targetPos.y += 1.4;

    const dir = targetPos.clone().sub(eyePos).normalize();

    // Check soldier forward cone FOV (120 degrees forward)
    const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), soldier.group.rotation.y);
    const angle = forward.angleTo(dir);

    // If alert, 360 awareness within 12m, otherwise 120-degree cone
    if (soldier.state === 'PATROL' && angle > Math.PI * 0.38 && dist > 8.0) {
      return false;
    }

    // Raycast against environmental Box3 colliders
    const ray = new THREE.Ray(eyePos, dir);
    for (const box of this.colliders) {
      const hit = ray.intersectBox(box, this.tempVec2);
      if (hit && hit.distanceTo(eyePos) < dist - 0.5) {
        return false; // Occluded by wall/container/sandbag
      }
    }

    return true;
  }

  /**
   * Tactical State Transition Engine
   */
  private evaluateStateTransitions(
    soldier: EnemySoldier,
    mem: {
      spottedPlayer: boolean;
      stateTimer: number;
      targetCover: CoverPoint | null;
      lastSeenTime: number;
    },
    dist: number,
    hasLos: boolean,
    playerPos: THREE.Vector3
  ): void {
    // 1. Critical Health -> Retreat
    if (soldier.health <= soldier.stats.retreatHealthThreshold && soldier.state !== 'RETREAT') {
      soldier.state = 'RETREAT';
      mem.stateTimer = 0;
      mem.targetCover = this.findBestCover(soldier.group.position, playerPos, true);
      TacticalVoiceAudio.getInstance().playCallout('RETREATING', soldier.group.position, soldier.id);
      return;
    }

    // 2. Patrol -> Alert
    if (soldier.state === 'PATROL' && mem.spottedPlayer) {
      soldier.state = 'ALERT';
      mem.stateTimer = 0;
      return;
    }

    // 3. Alert Decision Engine (after reaction time)
    if (soldier.state === 'ALERT' && mem.stateTimer > 0.4) {
      // Squad role distribution
      const rand = Math.random();
      if (dist > 28.0) {
        soldier.state = 'PUSH';
      } else if (rand < 0.4) {
        soldier.state = 'FLANK';
      } else if (rand < 0.75) {
        soldier.state = 'SEEK_COVER';
        mem.targetCover = this.findBestCover(soldier.group.position, playerPos);
      } else {
        soldier.state = 'SUPPRESSIVE_FIRE';
      }
      mem.stateTimer = 0;
      return;
    }

    // 4. Seek Cover completion -> Suppress or Peek
    if (soldier.state === 'SEEK_COVER' && mem.stateTimer > 3.5) {
      soldier.state = Math.random() > 0.4 ? 'SUPPRESSIVE_FIRE' : 'FLANK';
      mem.stateTimer = 0;
      return;
    }

    // 5. Suppressive Fire cycle
    if (soldier.state === 'SUPPRESSIVE_FIRE' && mem.stateTimer > 4.5) {
      if (dist > 18.0 && Math.random() > 0.5) {
        soldier.state = 'PUSH';
      } else {
        soldier.state = 'FLANK';
      }
      mem.stateTimer = 0;
      return;
    }

    // 6. Flank cycle
    if (soldier.state === 'FLANK' && mem.stateTimer > 5.5) {
      soldier.state = hasLos ? 'SUPPRESSIVE_FIRE' : 'PUSH';
      mem.stateTimer = 0;
      return;
    }

    // 7. Push cycle
    if (soldier.state === 'PUSH' && dist < 12.0) {
      soldier.state = 'SUPPRESSIVE_FIRE';
      mem.stateTimer = 0;
    }
  }

  /**
   * Executes movement, aim, and firing logic for the active state
   */
  private executeStateBehavior(
    soldier: EnemySoldier,
    mem: {
      spottedPlayer: boolean;
      lastSeenPlayerPos: THREE.Vector3;
      reactionTimer: number;
      burstRemaining: number;
      burstTimer: number;
      stateTimer: number;
      targetCover: CoverPoint | null;
      flankAngleOffset: number;
      patrolIndex: number;
    },
    delta: number,
    playerPos: THREE.Vector3,
    hasLos: boolean,
    dist: number
  ): void {
    switch (soldier.state) {
      case 'PATROL': {
        soldier.setAim(false);
        this.executePatrolRoute(soldier, mem, delta);
        break;
      }

      case 'ALERT': {
        soldier.setAim(true);
        // Turn to player
        break;
      }

      case 'SEEK_COVER': {
        soldier.setAim(hasLos && dist < 15.0);
        if (mem.targetCover) {
          this.moveTowards(soldier, mem.targetCover.position, soldier.stats.sprintSpeed, delta);
        } else {
          // If no specific cover, back away
          const awayDir = soldier.group.position.clone().sub(playerPos).normalize();
          awayDir.y = 0;
          soldier.group.position.addScaledVector(awayDir, soldier.stats.moveSpeed * delta);
        }
        if (hasLos) this.handleWeaponFiring(soldier, mem, delta, playerPos);
        break;
      }

      case 'SUPPRESSIVE_FIRE': {
        soldier.setAim(true);
        // Stand ground, crouch behind cover, lay down fire
        this.handleWeaponFiring(soldier, mem, delta, playerPos);
        break;
      }

      case 'FLANK': {
        soldier.setAim(true);
        // Move along circular / perpendicular flanking vector relative to player
        const flankTarget = this.calculateFlankPosition(playerPos, soldier.group.position, mem.flankAngleOffset);
        this.moveTowards(soldier, flankTarget, soldier.stats.moveSpeed, delta);

        if (hasLos) this.handleWeaponFiring(soldier, mem, delta, playerPos);
        break;
      }

      case 'PUSH': {
        soldier.setAim(true);
        // Aggressive advance towards player with bounding sprint
        this.moveTowards(soldier, playerPos, soldier.stats.sprintSpeed, delta);
        if (hasLos && dist < 30.0) this.handleWeaponFiring(soldier, mem, delta, playerPos);
        break;
      }

      case 'RETREAT': {
        soldier.setAim(false);
        if (mem.targetCover) {
          this.moveTowards(soldier, mem.targetCover.position, soldier.stats.sprintSpeed, delta);
        }
        break;
      }
    }
  }

  /**
   * Weapon Firing & Burst Logic with Reaction Delays
   */
  private handleWeaponFiring(
    soldier: EnemySoldier,
    mem: {
      reactionTimer: number;
      burstRemaining: number;
      burstTimer: number;
    },
    delta: number,
    playerPos: THREE.Vector3
  ): void {
    if (mem.reactionTimer > 0) {
      mem.reactionTimer -= delta;
      return;
    }

    mem.burstTimer -= delta;

    if (mem.burstTimer <= 0) {
      // Fire shot
      const playerChest = playerPos.clone();
      playerChest.y += 1.35;

      const fired = soldier.fireWeapon(playerChest);

      if (fired) {
        mem.burstRemaining--;

        // Calculate Hit Chance on Player
        const dist = soldier.group.position.distanceTo(playerPos);
        const hitChance = Math.max(0.15, 0.65 - dist * 0.012);

        if (Math.random() < hitChance) {
          // Delivered damage to player
          const damage = Math.floor(12 + Math.random() * 8);
          const damageDir = soldier.group.position.clone().sub(playerPos).normalize();

          if (this.onPlayerDamageCallback) {
            this.onPlayerDamageCallback(damage, damageDir);
          }
          if (this.hudController && 'onPlayerDamaged' in this.hudController) {
            this.hudController.onPlayerDamaged(damage, damageDir);
          }
        }

        if (mem.burstRemaining <= 0) {
          // Finished burst, start cooldown
          mem.burstRemaining = soldier.stats.burstSize;
          mem.burstTimer = soldier.stats.burstCooldown + (Math.random() - 0.5) * 0.2;
        } else {
          // Next round in burst
          mem.burstTimer = 1.0 / soldier.stats.fireRate;
        }
      }
    }
  }

  /**
   * Simple waypoint patrol logic
   */
  private executePatrolRoute(
    soldier: EnemySoldier,
    mem: { patrolIndex: number },
    delta: number
  ): void {
    const spawnPt = this.spawnPoints.find(p => p.faction === soldier.faction) || this.spawnPoints[0];
    const route = spawnPt.patrolRoute || [soldier.group.position];

    const targetWp = route[mem.patrolIndex % route.length];
    const dist = soldier.group.position.distanceTo(targetWp);

    if (dist < 1.5) {
      mem.patrolIndex = (mem.patrolIndex + 1) % route.length;
    } else {
      this.moveTowards(soldier, targetWp, soldier.stats.moveSpeed, delta);
    }
  }

  /**
   * Movement helper with simple boundary/collision checking
   */
  private moveTowards(
    soldier: EnemySoldier,
    target: THREE.Vector3,
    speed: number,
    delta: number
  ): void {
    const dir = target.clone().sub(soldier.group.position);
    dir.y = 0;
    const len = dir.length();

    if (len < 0.2) return;

    dir.normalize();

    // Step move
    const step = dir.multiplyScalar(speed * delta);
    const newPos = soldier.group.position.clone().add(step);

    // Clamp inside compound bounds [-45, 45]
    newPos.x = Math.max(-45, Math.min(45, newPos.x));
    newPos.z = Math.max(-45, Math.min(45, newPos.z));

    soldier.group.position.copy(newPos);
  }

  /**
   * Calculates perpendicular / arc flanking vector
   */
  private calculateFlankPosition(playerPos: THREE.Vector3, soldierPos: THREE.Vector3, angleOffset: number): THREE.Vector3 {
    const toSoldier = soldierPos.clone().sub(playerPos);
    toSoldier.y = 0;
    const radius = Math.max(12, toSoldier.length());

    toSoldier.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), angleOffset);
    return playerPos.clone().addScaledVector(toSoldier, radius);
  }

  /**
   * Evaluates cover points to find the safest occluded position
   */
  private findBestCover(fromPos: THREE.Vector3, playerPos: THREE.Vector3, isRetreat: boolean = false): CoverPoint | null {
    let bestCover: CoverPoint | null = null;
    let bestScore = -9999;

    for (const cp of this.coverPoints) {
      const distFromSoldier = fromPos.distanceTo(cp.position);
      const distToPlayer = cp.position.distanceTo(playerPos);

      // Normal facing away from player
      const dirToPlayer = playerPos.clone().sub(cp.position).normalize();
      const dot = cp.normal.dot(dirToPlayer); // > 0 means cover faces player

      let score = cp.quality * 20 - distFromSoldier * 0.8 + (dot > 0 ? 15 : -10);
      if (isRetreat) {
        score += distToPlayer * 0.5; // Favor distant cover for retreat
      }

      if (score > bestScore) {
        bestScore = score;
        bestCover = cp;
      }
    }

    return bestCover;
  }

  /**
   * Broadcasts alert to nearby squadmates
   */
  private broadcastPlayerSpotted(spotter: EnemySoldier, playerPos: THREE.Vector3): void {
    TacticalVoiceAudio.getInstance().playCallout('CONTACT', spotter.group.position, spotter.id);

    // Alert squad within 25m
    for (const ally of this.enemies) {
      if (ally.id !== spotter.id && ally.isAlive && ally.group.position.distanceTo(spotter.group.position) < 25.0) {
        const mem = this.aiMemory.get(ally.id);
        if (mem && !mem.spottedPlayer) {
          mem.spottedPlayer = true;
          mem.lastSeenPlayerPos.copy(playerPos);
          mem.lastSeenTime = performance.now();
          if (ally.state === 'PATROL') {
            ally.state = 'ALERT';
          }
        }
      }
    }
  }

  /**
   * Raycasts against all active enemy hitbox volumes for bullet impact registration
   */
  public raycastHitboxes(raycaster: THREE.Raycaster, rawDamage: number, shooterName: string = 'Player'): HitResult | null {
    const allHitboxMeshes: THREE.Mesh[] = [];
    for (const enemy of this.enemies) {
      if (enemy.isAlive) {
        allHitboxMeshes.push(...enemy.hitboxMeshes);
      }
    }

    const intersects = raycaster.intersectObjects(allHitboxMeshes, false);
    if (intersects.length === 0) return null;

    const hit = intersects[0];
    const hitboxMesh = hit.object as THREE.Mesh;
    const userData = hitboxMesh.userData as { soldier?: EnemySoldier; zone?: HitboxZone; multiplier?: number };

    if (!userData.soldier || !userData.zone) return null;

    const soldier = userData.soldier;
    const hitNormal = hit.face ? hit.face.normal.clone().applyQuaternion(hitboxMesh.getWorldQuaternion(new THREE.Quaternion())) : new THREE.Vector3(0, 1, 0);

    const result = soldier.takeDamage(rawDamage, userData.zone, hit.point, hitNormal, shooterName);

    // HUD & Killfeed Reporting
    if (result.hit) {
      this.reportHitToHUD(result);
    }

    return result;
  }

  /**
   * Reports confirmed hit, headshot, or kill to HUD and Killfeed
   */
  private reportHitToHUD(result: HitResult): void {
    if (!this.hudController) return;

    // 1. Trigger Hitmarker
    if (result.isHeadshot || result.isKill) {
      if ('triggerHitmarker' in this.hudController) {
        (this.hudController as HUDController).triggerHitmarker(result.isHeadshot ? 'headshot' : 'kill');
      }
    } else if (result.armorAbsorbed > 0) {
      if ('triggerHitmarker' in this.hudController) {
        (this.hudController as HUDController).triggerHitmarker('armor');
      }
    } else {
      if ('triggerHitmarker' in this.hudController) {
        (this.hudController as HUDController).triggerHitmarker('body');
      }
    }

    // 2. Kill Event
    if (result.isKill) {
      this.enemiesRemaining = Math.max(0, this.enemiesRemaining - 1);

      const baseScore = result.isHeadshot ? 150 : 100;
      const accolades = result.isHeadshot ? ['HEADSHOT', '+50 XP CRITICAL'] : ['ONE SHOT, ONE KILL'];

      if ('addScore' in this.hudController) {
        (this.hudController as HUDController).addScore(baseScore, result.isHeadshot ? 'HEADSHOT' : 'ENEMY ELIMINATED', accolades);
      }

      if ('addKillfeed' in this.hudController) {
        (this.hudController as HUDController).addKillfeed(
          result.shooterName,
          `Hostile Soldier (${result.soldierId})`,
          'm4a1',
          result.isHeadshot,
          true,
          false
        );
      }

      // Update remaining enemies on HUD
      if ('updateWaveInfo' in this.hudController) {
        this.hudController.updateWaveInfo(this.currentWave, this.enemiesRemaining, this.totalEnemiesInWave);
      }
    }
  }

  /**
   * Updates radar and compass with live enemy blips
   */
  private updateHudRadar(playerPos: THREE.Vector3): void {
    if (!this.hudController) return;

    const radarData: EnemyRadarData[] = this.enemies.map(e => ({
      id: e.id,
      x: e.group.position.x,
      y: e.group.position.y,
      z: e.group.position.z,
      isAlive: e.isAlive
    }));

    if (this.hudController instanceof HUDController) {
      this.hudController.updateCompass(0, { x: playerPos.x, y: playerPos.y, z: playerPos.z }, radarData);
      this.hudController.updateMinimap({ x: playerPos.x, z: playerPos.z }, 0, radarData, [], 0.016);
    }
  }

  /**
   * Get list of active enemies
   */
  public getEnemies(): EnemySoldier[] {
    return this.enemies;
  }

  /**
   * Dispose all active enemies and sub-managers
   */
  public dispose(): void {
    for (const e of this.enemies) {
      e.dispose(this.scene);
      if (this.spatialGrid) {
        this.spatialGrid.removeEntity(e.id);
      }
    }
    this.enemies = [];
    this.spatialEntities.clear();
    this.aiMemory.clear();

    CombatFXManager.getInstance().dispose();
    BloodFXManager.getInstance().dispose();
    TacticalVoiceAudio.getInstance().dispose();
  }
}
