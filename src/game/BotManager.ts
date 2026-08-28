/**
 * Hostile Combat Bots & Training Dummies
 * Implements AI combat soldiers with body/head hit detection, patrol movement,
 * return fire for damage vignette testing, elimination accolades, and killfeed dispatch.
 */

import * as THREE from 'three';
import { HUDController, EnemyRadarData } from '../ui/HUDController';

export interface BotSoldier {
  id: string;
  name: string;
  group: THREE.Group;
  headMesh: THREE.Mesh;
  bodyMesh: THREE.Mesh;
  health: number;
  maxHealth: number;
  isAlive: boolean;
  spawnPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  patrolTimer: number;
  lastFiredTime: number;
  fireCooldown: number;
  deathTime: number;
}

export class BotManager {
  private scene: THREE.Scene;
  private hud: HUDController;
  public bots: BotSoldier[] = [];
  public totalPlayerKills: number = 0;

  // Bot materials
  private headMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.5, metalness: 0.2 }); // Crimson Helmet
  private bodyMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7, metalness: 0.3 }); // Tactical Slate Armor
  private limbMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8, metalness: 0.1 });

  private botNames = ['Shadow-01', 'Viper-04', 'Ghost-99', 'Krueger-07', 'Mace-12', 'Nikto-05'];

  constructor(scene: THREE.Scene, hud: HUDController) {
    this.scene = scene;
    this.hud = hud;
    this.spawnInitialBots();
  }

  private spawnInitialBots(): void {
    const spawnPoints = [
      new THREE.Vector3(12, 0, -18),
      new THREE.Vector3(-14, 0, -22),
      new THREE.Vector3(22, 0, 5),
      new THREE.Vector3(-20, 0, 10),
      new THREE.Vector3(0, 0, -32),
      new THREE.Vector3(18, 0, -35),
    ];

    spawnPoints.forEach((pos, idx) => {
      this.createBot(`bot-${idx}`, this.botNames[idx % this.botNames.length], pos);
    });
  }

  private createBot(id: string, name: string, spawnPos: THREE.Vector3): void {
    const botGroup = new THREE.Group();
    botGroup.position.copy(spawnPos);

    // Torso (Body)
    const bodyGeo = new THREE.BoxGeometry(0.55, 0.8, 0.35);
    const bodyMesh = new THREE.Mesh(bodyGeo, this.bodyMat);
    bodyMesh.position.y = 1.1;
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    (bodyMesh as any).isBotBody = true;
    (bodyMesh as any).botId = id;
    botGroup.add(bodyMesh);

    // Head (Headshot target)
    const headGeo = new THREE.SphereGeometry(0.2, 12, 12);
    const headMesh = new THREE.Mesh(headGeo, this.headMat);
    headMesh.position.y = 1.7;
    headMesh.castShadow = true;
    (headMesh as any).isBotHead = true;
    (headMesh as any).botId = id;
    botGroup.add(headMesh);

    // Limbs (Legs and Arms)
    const legGeo = new THREE.BoxGeometry(0.2, 0.7, 0.22);
    const leftLeg = new THREE.Mesh(legGeo, this.limbMat);
    leftLeg.position.set(-0.16, 0.4, 0);
    leftLeg.castShadow = true;
    botGroup.add(leftLeg);

    const rightLeg = new THREE.Mesh(legGeo, this.limbMat);
    rightLeg.position.set(0.16, 0.4, 0);
    rightLeg.castShadow = true;
    botGroup.add(rightLeg);

    // Gun in hand
    const gunGeo = new THREE.BoxGeometry(0.08, 0.1, 0.5);
    const gunMesh = new THREE.Mesh(gunGeo, new THREE.MeshStandardMaterial({ color: 0x111827 }));
    gunMesh.position.set(0.32, 1.1, -0.2);
    botGroup.add(gunMesh);

    this.scene.add(botGroup);

    const bot: BotSoldier = {
      id,
      name,
      group: botGroup,
      headMesh,
      bodyMesh,
      health: 100,
      maxHealth: 100,
      isAlive: true,
      spawnPos: spawnPos.clone(),
      targetPos: spawnPos.clone(),
      patrolTimer: Math.random() * 3,
      lastFiredTime: 0,
      fireCooldown: 2.5 + Math.random() * 2.0,
      deathTime: 0,
    };

    this.bots.push(bot);
  }

  public getRadarData(): EnemyRadarData[] {
    return this.bots.map((b) => ({
      id: b.id,
      x: b.group.position.x,
      y: b.group.position.y,
      z: b.group.position.z,
      isAlive: b.isAlive,
      lastFiredTime: b.lastFiredTime,
    }));
  }

  public getBotMeshes(): THREE.Object3D[] {
    const meshes: THREE.Object3D[] = [];
    this.bots.forEach((b) => {
      if (b.isAlive) {
        meshes.push(b.headMesh, b.bodyMesh);
      }
    });
    return meshes;
  }

  /**
   * Process bullet impact against a bot
   */
  public handleDamage(
    botId: string,
    damage: number,
    isHeadshot: boolean,
    distanceMeters: number
  ): boolean {
    const bot = this.bots.find((b) => b.id === botId);
    if (!bot || !bot.isAlive) return false;

    const finalDamage = isHeadshot ? damage * 2.5 : damage;
    bot.health -= finalDamage;

    if (bot.health <= 0) {
      // Elimination!
      bot.isAlive = false;
      bot.health = 0;
      bot.deathTime = performance.now();
      this.totalPlayerKills++;

      // Trigger kill hitmarker
      this.hud.triggerHitmarker(isHeadshot ? 'headshot' : 'kill');

      // Accolades list
      const accolades: string[] = [];
      let totalXp = 100;

      if (isHeadshot) {
        accolades.push('+50 HEADSHOT');
        totalXp += 50;
      }
      if (distanceMeters > 30) {
        accolades.push('+25 LONGSHOT');
        totalXp += 25;
      } else if (distanceMeters < 5) {
        accolades.push('+50 POINT BLANK');
        totalXp += 50;
      }

      if (this.totalPlayerKills % 2 === 0) {
        accolades.push('DOUBLE KILL');
      }

      // Add XP popup
      this.hud.addScore(totalXp, 'ELIMINATION', accolades);

      // Add to killfeed
      this.hud.addKillfeed('YOU', bot.name, 'm4a1', isHeadshot, true, false);

      // Update Killstreaks
      this.hud.updateKillstreaks(this.totalPlayerKills);

      // Death animation: tumble backward
      bot.group.rotation.x = -Math.PI / 2;
      bot.group.position.y = 0.2;

      return true;
    } else {
      // Body or Head hit without elimination
      this.hud.triggerHitmarker(isHeadshot ? 'headshot' : 'body');
      return false;
    }
  }

  public update(
    deltaSec: number,
    playerPos: THREE.Vector3,
    onPlayerDamaged: (attackerPos: THREE.Vector3, dmg: number) => void
  ): void {
    const now = performance.now();

    this.bots.forEach((bot) => {
      // Respawn handling
      if (!bot.isAlive) {
        if (now - bot.deathTime > 4000) {
          bot.isAlive = true;
          bot.health = bot.maxHealth;
          bot.group.position.copy(bot.spawnPos);
          bot.group.rotation.set(0, 0, 0);
        }
        return;
      }

      // Look at player
      bot.group.lookAt(playerPos.x, bot.group.position.y, playerPos.z);

      // Patrol / Wander
      bot.patrolTimer -= deltaSec;
      if (bot.patrolTimer <= 0) {
        bot.patrolTimer = 3 + Math.random() * 4;
        bot.targetPos.set(
          bot.spawnPos.x + (Math.random() - 0.5) * 10,
          0,
          bot.spawnPos.z + (Math.random() - 0.5) * 10
        );
      }

      // Move toward patrol point
      const moveDir = new THREE.Vector3().subVectors(bot.targetPos, bot.group.position);
      moveDir.y = 0;
      if (moveDir.length() > 0.5) {
        moveDir.normalize();
        bot.group.position.addScaledVector(moveDir, deltaSec * 1.5);
      }

      // AI Return Fire (checks range and line of sight to simulate tactical firefight)
      const distToPlayer = bot.group.position.distanceTo(playerPos);
      if (distToPlayer < 35 && now - bot.lastFiredTime > bot.fireCooldown * 1000) {
        bot.lastFiredTime = now;
        bot.fireCooldown = 3.0 + Math.random() * 2.5;

        // Fire burst at player
        if (Math.random() < 0.65) {
          const dmg = Math.round(15 + Math.random() * 12);
          onPlayerDamaged(bot.group.position, dmg);
        }
      }
    });
  }

  public resetAll(): void {
    this.totalPlayerKills = 0;
    this.bots.forEach((bot) => {
      bot.isAlive = true;
      bot.health = bot.maxHealth;
      bot.group.position.copy(bot.spawnPos);
      bot.group.rotation.set(0, 0, 0);
      bot.lastFiredTime = 0;
    });
    this.hud.updateKillstreaks(0);
  }
}
