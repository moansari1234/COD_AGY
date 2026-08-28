/**
 * Modern Warfare Authentic HUD Controller
 * Controls Compass, Minimap Radar, Dynamic Crosshair, Hitmarkers, XP Popups,
 * Killfeed, Weapon Status, Damage Arcs, and Killstreaks.
 */

import { soundManager } from '../audio/SoundManager';

export interface EnemyRadarData {
  id: string;
  x: number; // World X
  z: number; // World Z
  y: number; // World Y
  isAlive: boolean;
  lastFiredTime?: number;
}

export interface ObjectiveData {
  id: string;
  label: string;
  x: number;
  z: number;
}

export type HitmarkerType = 'body' | 'headshot' | 'armor' | 'kill';
export type WeaponType = 'm4a1' | 'pistol' | 'knife' | 'grenade' | 'airstrike';

export class HUDController {
  // DOM Elements
  private compassTape: HTMLElement | null = null;
  private compassBearing: HTMLElement | null = null;
  private compassThreatsLayer: HTMLElement | null = null;
  private minimapCanvas: HTMLCanvasElement | null = null;
  private minimapCtx: CanvasRenderingContext2D | null = null;
  private crosshairContainer: HTMLElement | null = null;
  private hitmarkerContainer: HTMLElement | null = null;
  private scoreXpContainer: HTMLElement | null = null;
  private killfeedContainer: HTMLElement | null = null;
  private bloodVignette: HTMLElement | null = null;
  private flashbangOverlay: HTMLElement | null = null;
  private damageIndicatorsLayer: HTMLElement | null = null;
  private airstrikeOverlay: HTMLElement | null = null;

  // Weapon HUD Elements
  private weaponNameEl: HTMLElement | null = null;
  private weaponCaliberEl: HTMLElement | null = null;
  private ammoCurrentEl: HTMLElement | null = null;
  private ammoReserveEl: HTMLElement | null = null;
  private reloadPromptEl: HTMLElement | null = null;
  private lethalCountEl: HTMLElement | null = null;
  private tacticalCountEl: HTMLElement | null = null;
  private healthBarFill: HTMLElement | null = null;
  private healthText: HTMLElement | null = null;
  private healthContainer: HTMLElement | null = null;
  private stanceLabel: HTMLElement | null = null;
  private speedLabel: HTMLElement | null = null;

  // Killstreak Elements
  private streakUavEl: HTMLElement | null = null;
  private streakAirstrikeEl: HTMLElement | null = null;

  // Compass state
  private compassPixelsPerDegree = 4.0; // 4px per degree spacing
  private lastCompassYaw = 0;

  // Crosshair state
  private baseSpread = 16;
  private currentSpread = 16;
  private targetSpread = 16;
  private isAds = false;

  // Minimap radar state
  private radarRadiusMeters = 40; // 40m radar radius
  private uavActive = false;
  private uavTimer = 0;
  private uavSweepAngle = 0;

  // Objectives
  public objectives: ObjectiveData[] = [
    { id: 'obj-a', label: 'A', x: 25, z: 0 },
    { id: 'obj-b', label: 'B', x: 0, z: -35 },
    { id: 'obj-c', label: 'C', x: -25, z: 15 }
  ];

  constructor() {
    this.initElements();
    this.buildCompassTape();
  }

  private initElements(): void {
    this.compassTape = document.getElementById('compass-tape');
    this.compassBearing = document.getElementById('compass-bearing');
    this.compassThreatsLayer = document.getElementById('compass-threats-layer');
    this.minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
    if (this.minimapCanvas) {
      this.minimapCtx = this.minimapCanvas.getContext('2d');
    }
    this.crosshairContainer = document.getElementById('crosshair-container');
    this.hitmarkerContainer = document.getElementById('hitmarker-container');
    this.scoreXpContainer = document.getElementById('score-xp-container');
    this.killfeedContainer = document.getElementById('killfeed-container');
    this.bloodVignette = document.getElementById('blood-vignette');
    this.flashbangOverlay = document.getElementById('flashbang-overlay');
    this.damageIndicatorsLayer = document.getElementById('damage-indicators-layer');
    this.airstrikeOverlay = document.getElementById('airstrike-overlay');

    this.weaponNameEl = document.getElementById('weapon-name');
    this.weaponCaliberEl = document.getElementById('weapon-caliber');
    this.ammoCurrentEl = document.getElementById('ammo-current');
    this.ammoReserveEl = document.getElementById('ammo-reserve');
    this.reloadPromptEl = document.getElementById('reload-prompt');
    this.lethalCountEl = document.getElementById('lethal-count');
    this.tacticalCountEl = document.getElementById('tactical-count');
    this.healthBarFill = document.getElementById('health-bar-fill');
    this.healthText = document.getElementById('health-text');
    this.healthContainer = document.getElementById('health-bar-container');
    this.stanceLabel = document.getElementById('stance-label');
    this.speedLabel = document.getElementById('speed-label');

    this.streakUavEl = document.getElementById('streak-uav');
    this.streakAirstrikeEl = document.getElementById('streak-airstrike');
  }

  /* =========================================================================
     TOP TACTICAL COMPASS IMPLEMENTATION
     ========================================================================= */

  private buildCompassTape(): void {
    if (!this.compassTape) return;
    this.compassTape.innerHTML = '';

    // Create 3 full 360-degree cycles (-360 to 720) for seamless horizontal wrapping
    const cardinalMap: Record<number, string> = {
      0: 'N', 45: 'NE', 90: 'E', 135: 'SE',
      180: 'S', 225: 'SW', 270: 'W', 315: 'NW'
    };

    const containerFragment = document.createDocumentFragment();

    for (let deg = -360; deg < 720; deg += 5) {
      const normalizedDeg = ((deg % 360) + 360) % 360;
      const isMajor = deg % 15 === 0;
      const isCardinal = cardinalMap[normalizedDeg] !== undefined;

      const tickEl = document.createElement('div');
      tickEl.className = 'compass-tick';
      tickEl.style.width = `${5 * this.compassPixelsPerDegree}px`;

      const lineEl = document.createElement('div');
      lineEl.className = `compass-tick-line ${isMajor ? 'major' : ''}`;
      tickEl.appendChild(lineEl);

      if (isMajor) {
        const labelEl = document.createElement('div');
        labelEl.className = `compass-tick-label ${isCardinal ? 'cardinal' : ''}`;
        labelEl.textContent = isCardinal ? cardinalMap[normalizedDeg] : normalizedDeg.toString();
        tickEl.appendChild(labelEl);
      }

      containerFragment.appendChild(tickEl);
    }

    this.compassTape.appendChild(containerFragment);
  }

  /**
   * Update top tactical compass with player yaw (in radians) and dynamic threat pips
   */
  public updateCompass(playerYawRad: number, playerPos: { x: number; y: number; z: number }, enemies: EnemyRadarData[]): void {
    if (!this.compassTape || !this.compassBearing) return;

    // Convert player yaw to compass heading degrees (0 to 360, where 0 is North / -Z, 90 is East / +X)
    let degrees = ((-playerYawRad * 180) / Math.PI) % 360;
    if (degrees < 0) degrees += 360;

    this.lastCompassYaw = degrees;

    // Offset compass tape: center 0° at 0px
    const offsetPx = -degrees * this.compassPixelsPerDegree;
    this.compassTape.style.transform = `translateX(${offsetPx}px)`;

    // Update center bearing readout
    const roundedDeg = Math.round(degrees);
    const cardinalNames = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const cardinalIndex = Math.round(degrees / 45) % 8;
    this.compassBearing.textContent = `${roundedDeg.toString().padStart(3, '0')}° ${cardinalNames[cardinalIndex]}`;

    // Render threat indicators on compass
    this.updateCompassThreats(degrees, playerPos, enemies);
  }

  private updateCompassThreats(playerHeadingDeg: number, playerPos: { x: number; y: number; z: number }, enemies: EnemyRadarData[]): void {
    if (!this.compassThreatsLayer) return;
    this.compassThreatsLayer.innerHTML = '';

    const compassHalfWidth = 260; // 520px total container width

    enemies.forEach((enemy) => {
      if (!enemy.isAlive) return;

      const dx = enemy.x - playerPos.x;
      const dz = enemy.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 75) return; // Beyond compass range

      // Enemy angle in world degrees
      let enemyBearingDeg = (Math.atan2(dx, -dz) * 180) / Math.PI;
      if (enemyBearingDeg < 0) enemyBearingDeg += 360;

      // Relative angle to player heading (-180 to 180)
      let relAngle = enemyBearingDeg - playerHeadingDeg;
      while (relAngle > 180) relAngle -= 360;
      while (relAngle < -180) relAngle += 360;

      // Convert angle to pixel position on compass
      const xPos = compassHalfWidth + relAngle * this.compassPixelsPerDegree;

      if (xPos >= 20 && xPos <= 500) {
        const pip = document.createElement('div');
        pip.className = 'compass-threat-pip';
        pip.style.left = `${xPos}px`;

        // Elevation indicator
        const dy = enemy.y - playerPos.y;
        if (dy > 2.0) {
          pip.classList.add('elevation-up');
        } else if (dy < -2.0) {
          pip.classList.add('elevation-down');
        }

        // Distance opacity
        const opacity = Math.max(0.3, 1.0 - dist / 75);
        pip.style.opacity = opacity.toString();

        this.compassThreatsLayer?.appendChild(pip);
      }
    });

    // Objective markers on compass
    this.objectives.forEach((obj) => {
      const dx = obj.x - playerPos.x;
      const dz = obj.z - playerPos.z;
      let objBearingDeg = (Math.atan2(dx, -dz) * 180) / Math.PI;
      if (objBearingDeg < 0) objBearingDeg += 360;

      let relAngle = objBearingDeg - playerHeadingDeg;
      while (relAngle > 180) relAngle -= 360;
      while (relAngle < -180) relAngle += 360;

      const xPos = compassHalfWidth + relAngle * this.compassPixelsPerDegree;
      if (xPos >= 25 && xPos <= 495) {
        const objPip = document.createElement('div');
        objPip.className = 'compass-objective-pip';
        objPip.style.left = `${xPos}px`;
        objPip.textContent = obj.label;
        this.compassThreatsLayer?.appendChild(objPip);
      }
    });
  }

  /* =========================================================================
     ROTATING MINIMAP RADAR IMPLEMENTATION
     ========================================================================= */

  public updateMinimap(
    playerPos: { x: number; z: number },
    playerYawRad: number,
    enemies: EnemyRadarData[],
    walls: { x: number; z: number; width: number; depth: number }[],
    deltaSec: number
  ): void {
    if (!this.minimapCanvas || !this.minimapCtx) return;
    const ctx = this.minimapCtx;
    const size = 170;
    const center = size / 2;
    const scale = center / this.radarRadiusMeters;

    ctx.clearRect(0, 0, size, size);

    // Save context for player-centered rotating minimap
    ctx.save();
    ctx.translate(center, center);
    // Rotate canvas opposite to player yaw so top of minimap matches player forward view
    ctx.rotate(playerYawRad);

    // 1. Draw Radar Grid Lines & Concentric Range Circles
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    [10, 20, 30].forEach((r) => {
      ctx.beginPath();
      ctx.arc(0, 0, r * scale, 0, Math.PI * 2);
      ctx.stroke();
    });

    ctx.beginPath();
    ctx.moveTo(-center, 0);
    ctx.lineTo(center, 0);
    ctx.moveTo(0, -center);
    ctx.lineTo(0, center);
    ctx.stroke();

    // 2. Draw Terrain / Cover Walls on Minimap
    ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
    ctx.lineWidth = 1.5;

    walls.forEach((w) => {
      const relX = (w.x - playerPos.x) * scale;
      const relZ = (w.z - playerPos.z) * scale;
      const rw = w.width * scale;
      const rd = w.depth * scale;

      ctx.fillRect(relX - rw / 2, relZ - rd / 2, rw, rd);
      ctx.strokeRect(relX - rw / 2, relZ - rd / 2, rw, rd);
    });

    // 3. Draw Objective Markers
    this.objectives.forEach((obj) => {
      const relX = (obj.x - playerPos.x) * scale;
      const relZ = (obj.z - playerPos.z) * scale;

      // Draw objective circle
      ctx.fillStyle = 'rgba(229, 169, 59, 0.8)';
      ctx.beginPath();
      ctx.arc(relX, relZ, 7, 0, Math.PI * 2);
      ctx.fill();

      // Label
      ctx.fillStyle = '#000000';
      ctx.font = 'bold 9px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(obj.label, relX, relZ);
    });

    // 4. Draw Enemy Threat Blips
    const now = performance.now();
    enemies.forEach((enemy) => {
      if (!enemy.isAlive) return;

      const relX = (enemy.x - playerPos.x) * scale;
      const relZ = (enemy.z - playerPos.z) * scale;
      const dist = Math.hypot(relX, relZ);

      if (dist > center - 4) return; // Outside radar circle

      // Blip visibility: always shown if UAV is active, or if enemy recently fired
      const recentlyFired = enemy.lastFiredTime && now - enemy.lastFiredTime < 3000;
      const isVisible = this.uavActive || recentlyFired;

      if (isVisible) {
        // Red Pulsing Enemy Blip
        ctx.fillStyle = '#ff3344';
        ctx.shadowColor = '#ff3344';
        ctx.shadowBlur = 6;
        ctx.beginPath();
        ctx.arc(relX, relZ, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;

        // Fading expanding radar ripple for firing enemies
        if (recentlyFired) {
          const ageRatio = (now - (enemy.lastFiredTime || 0)) / 3000;
          ctx.strokeStyle = `rgba(255, 51, 68, ${1.0 - ageRatio})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(relX, relZ, 4 + ageRatio * 14, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    });

    ctx.restore();

    // UAV sweep rotation & ping sound
    if (this.uavActive) {
      this.uavTimer -= deltaSec;
      this.uavSweepAngle += deltaSec * 3.5;
      if (this.uavTimer <= 0) {
        this.uavActive = false;
        const sweepEl = document.getElementById('minimap-sweep');
        if (sweepEl) sweepEl.style.display = 'none';
      }
    }
  }

  /* =========================================================================
     CENTER DYNAMIC CROSSHAIR
     ========================================================================= */

  /**
   * Update crosshair bloom spread based on movement speed, jumping state, and firing kick
   */
  public updateCrosshair(speedRatio: number, isGrounded: boolean, firingSpreadKick: number, ads: boolean): void {
    this.isAds = ads;
    if (!this.crosshairContainer) return;

    if (ads) {
      this.crosshairContainer.classList.add('ads-hidden');
      return;
    } else {
      this.crosshairContainer.classList.remove('ads-hidden');
    }

    // Base spread 16px + up to 24px sprint bloom + 18px jump air bloom + firing kick
    let target = this.baseSpread;
    target += speedRatio * 20;
    if (!isGrounded) target += 16;
    target += firingSpreadKick;

    // Smooth spring interpolation
    this.currentSpread += (target - this.currentSpread) * 0.35;

    document.documentElement.style.setProperty('--crosshair-spread', `${Math.round(this.currentSpread)}px`);
  }

  public setCrosshairStyle(style: 'classic' | 'dot' | 'circle'): void {
    if (!this.crosshairContainer) return;
    this.crosshairContainer.classList.remove('style-dot', 'style-circle');
    if (style === 'dot') this.crosshairContainer.classList.add('style-dot');
    if (style === 'circle') this.crosshairContainer.classList.add('style-circle');
  }

  public setCrosshairColor(colorHex: string): void {
    document.documentElement.style.setProperty('--crosshair-color', colorHex);
  }

  /* =========================================================================
     ICONIC HITMARKERS (BODY / HEADSHOT / ELIMINATION)
     ========================================================================= */

  public triggerHitmarker(type: HitmarkerType = 'body'): void {
    if (!this.hitmarkerContainer) return;

    // Remove existing animation class to reset
    this.hitmarkerContainer.classList.remove('active', 'headshot', 'kill', 'armor');
    void this.hitmarkerContainer.offsetWidth; // Trigger reflow

    if (type === 'headshot') {
      this.hitmarkerContainer.classList.add('headshot', 'active');
      soundManager.playHeadshotHitmarker();
    } else if (type === 'kill') {
      this.hitmarkerContainer.classList.add('kill', 'active');
      soundManager.playHeadshotHitmarker();
    } else if (type === 'armor') {
      this.hitmarkerContainer.classList.add('armor', 'active');
      soundManager.playArmorHit();
    } else {
      this.hitmarkerContainer.classList.add('active');
      soundManager.playHitmarker();
    }
  }

  /* =========================================================================
     TACTICAL SCORE & XP POPUPS
     ========================================================================= */

  public addScore(points: number, reason: string, accolades: string[] = []): void {
    if (!this.scoreXpContainer) return;

    const popup = document.createElement('div');
    popup.className = 'xp-popup-card';

    const pointsEl = document.createElement('div');
    pointsEl.className = 'xp-popup-points';
    pointsEl.innerHTML = `<span>+${points}</span><span style="font-size:16px; color:#fff;">XP</span>`;

    const reasonEl = document.createElement('div');
    reasonEl.className = 'xp-popup-reason';
    reasonEl.textContent = reason;

    popup.appendChild(pointsEl);
    popup.appendChild(reasonEl);

    // Append multi-kill / headshot accolades
    accolades.forEach((acc) => {
      const accPill = document.createElement('div');
      accPill.className = 'xp-accolade-pill';
      accPill.textContent = acc;
      popup.appendChild(accPill);
    });

    this.scoreXpContainer.appendChild(popup);
    soundManager.playXpPopup();

    // Auto remove after animation completes
    setTimeout(() => {
      popup.remove();
    }, 1600);
  }

  /* =========================================================================
     LIVE COMBAT KILLFEED
     ========================================================================= */

  public addKillfeed(
    killer: string,
    victim: string,
    weapon: WeaponType = 'm4a1',
    isHeadshot: boolean = false,
    isPlayerKiller: boolean = false,
    isPlayerVictim: boolean = false
  ): void {
    if (!this.killfeedContainer) return;

    const item = document.createElement('div');
    item.className = 'killfeed-item';
    if (isPlayerKiller) item.classList.add('player-kill');
    if (isPlayerVictim) item.classList.add('player-death');

    // Killer text
    const killerSpan = document.createElement('span');
    killerSpan.className = `killfeed-killer ${isPlayerKiller ? 'is-player' : 'is-enemy'}`;
    killerSpan.textContent = killer;

    // Weapon Icon SVG
    const iconSpan = document.createElement('span');
    iconSpan.className = 'killfeed-icon';
    iconSpan.innerHTML = this.getWeaponSvgIcon(weapon);

    // Victim text
    const victimSpan = document.createElement('span');
    victimSpan.className = `killfeed-victim ${isPlayerVictim ? 'is-player' : 'is-enemy'}`;
    victimSpan.textContent = victim;

    item.appendChild(killerSpan);
    item.appendChild(iconSpan);

    if (isHeadshot) {
      const headshotSpan = document.createElement('span');
      headshotSpan.innerHTML = `
        <svg class="killfeed-headshot-icon" viewBox="0 0 24 24">
          <circle cx="12" cy="10" r="6" fill="#ff3344"/>
          <path d="M9 16h6v4H9z" fill="#ff3344"/>
        </svg>
      `;
      item.appendChild(headshotSpan);
    }

    item.appendChild(victimSpan);

    // Maintain max 5 items in killfeed
    if (this.killfeedContainer.children.length >= 5) {
      this.killfeedContainer.firstElementChild?.remove();
    }

    this.killfeedContainer.appendChild(item);

    // Auto dismiss after 5s
    setTimeout(() => {
      item.style.opacity = '0';
      item.style.transform = 'translateX(30px)';
      setTimeout(() => item.remove(), 400);
    }, 4500);
  }

  private getWeaponSvgIcon(weapon: WeaponType): string {
    switch (weapon) {
      case 'm4a1':
        return `<svg viewBox="0 0 32 16"><path d="M2 9h4l2-2h14l4 2v2h-2l-2 3H10l-2-2H2V9z" fill="#ffffff"/></svg>`;
      case 'pistol':
        return `<svg viewBox="0 0 24 16"><path d="M4 5h14v4h-6l-3 5H5l2-5H4V5z" fill="#ffffff"/></svg>`;
      case 'knife':
        return `<svg viewBox="0 0 24 16"><path d="M3 13l14-10 4 2-10 10H3z" fill="#ffffff"/></svg>`;
      case 'grenade':
        return `<svg viewBox="0 0 16 16"><circle cx="8" cy="9" r="6" fill="#ffffff"/><path d="M7 2h2v2H7z" fill="#ffffff"/></svg>`;
      case 'airstrike':
        return `<svg viewBox="0 0 24 24"><path d="M21 16v-2l-8-5V3.5c0-.8-.7-1.5-1.5-1.5S10 2.7 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z" fill="#ffaa00"/></svg>`;
    }
  }

  /* =========================================================================
     DIRECTIONAL DAMAGE INDICATORS & BLOOD VIGNETTE
     ========================================================================= */

  /**
   * Spawn directional red hit arc around screen pointing toward attacker
   */
  public triggerDamageIndicator(attackerPos: { x: number; z: number }, playerPos: { x: number; z: number }, playerYawRad: number): void {
    if (!this.damageIndicatorsLayer) return;

    const dx = attackerPos.x - playerPos.x;
    const dz = attackerPos.z - playerPos.z;
    const angleToAttacker = Math.atan2(dx, dz);

    // Relative angle in radians
    const relAngle = angleToAttacker - playerYawRad;
    const deg = (relAngle * 180) / Math.PI;

    const arc = document.createElement('div');
    arc.className = 'damage-arc';
    arc.style.transform = `rotate(${deg}deg)`;

    this.damageIndicatorsLayer.appendChild(arc);

    // Fade out and remove
    setTimeout(() => {
      arc.style.opacity = '0';
      setTimeout(() => arc.remove(), 1200);
    }, 100);
  }

  /**
   * Update health readout and activate critical blood vignette + heartbeat
   */
  public updateHealth(currentHealth: number, maxHealth: number = 100): void {
    const healthPercent = Math.max(0, Math.min(100, (currentHealth / maxHealth) * 100));

    if (this.healthBarFill) {
      this.healthBarFill.style.width = `${healthPercent}%`;
      if (healthPercent <= 35) {
        this.healthBarFill.classList.add('critical');
      } else {
        this.healthBarFill.classList.remove('critical');
      }
    }

    if (this.healthText) {
      this.healthText.textContent = Math.round(currentHealth).toString();
    }

    if (this.healthContainer) {
      if (healthPercent <= 35) {
        this.healthContainer.classList.add('low');
      } else {
        this.healthContainer.classList.remove('low');
      }
    }

    // Critical Blood Splatter Vignette
    if (this.bloodVignette) {
      if (healthPercent <= 35 && currentHealth > 0) {
        this.bloodVignette.classList.add('critical');
        soundManager.setLowHealthHeartbeat(true);
      } else {
        this.bloodVignette.classList.remove('critical');
        soundManager.setLowHealthHeartbeat(false);
      }
    }
  }

  /**
   * Flashbang Whiteout Screen Effect
   */
  public triggerFlashbangEffect(): void {
    if (!this.flashbangOverlay) return;
    this.flashbangOverlay.classList.add('flashed');
    soundManager.playFlashbang();

    setTimeout(() => {
      this.flashbangOverlay?.classList.remove('flashed');
    }, 150);
  }

  /* =========================================================================
     BOTTOM-RIGHT WEAPON HUD & AMMO
     ========================================================================= */

  public updateWeaponHUD(
    weaponName: string,
    caliber: string,
    currentAmmo: number,
    reserveAmmo: number,
    maxMagSize: number,
    lethalCount: number = 2,
    tacticalCount: number = 2
  ): void {
    if (this.weaponNameEl) this.weaponNameEl.textContent = weaponName;
    if (this.weaponCaliberEl) this.weaponCaliberEl.textContent = caliber;
    if (this.ammoCurrentEl) {
      this.ammoCurrentEl.textContent = currentAmmo.toString();
      // Low ammo alert when <= 25% of magazine
      if (currentAmmo <= Math.max(5, maxMagSize * 0.25)) {
        this.ammoCurrentEl.classList.add('low-ammo');
        this.reloadPromptEl?.classList.add('visible');
      } else {
        this.ammoCurrentEl.classList.remove('low-ammo');
        this.reloadPromptEl?.classList.remove('visible');
      }
    }

    if (this.ammoReserveEl) this.ammoReserveEl.textContent = reserveAmmo.toString();
    if (this.lethalCountEl) this.lethalCountEl.textContent = `x${lethalCount}`;
    if (this.tacticalCountEl) this.tacticalCountEl.textContent = `x${tacticalCount}`;
  }

  public updateMovementHUD(stance: string, speedKmh: number): void {
    if (this.stanceLabel) this.stanceLabel.textContent = stance.toUpperCase();
    if (this.speedLabel) this.speedLabel.textContent = `${speedKmh.toFixed(1)} KM/H`;
  }

  /* =========================================================================
     KILLSTREAKS (UAV & PRECISION AIRSTRIKE)
     ========================================================================= */

  public updateKillstreaks(currentKills: number): void {
    // UAV requires 3 kills
    if (this.streakUavEl) {
      if (currentKills >= 3) {
        if (!this.streakUavEl.classList.contains('ready')) {
          this.streakUavEl.classList.add('ready');
          soundManager.playStreakReady();
          this.addScore(0, 'UAV RECON READY [KEY 3]');
        }
      } else {
        this.streakUavEl.classList.remove('ready');
      }
    }

    // Airstrike requires 5 kills
    if (this.streakAirstrikeEl) {
      if (currentKills >= 5) {
        if (!this.streakAirstrikeEl.classList.contains('ready')) {
          this.streakAirstrikeEl.classList.add('ready');
          soundManager.playStreakReady();
          this.addScore(0, 'PRECISION AIRSTRIKE READY [KEY 4]');
        }
      } else {
        this.streakAirstrikeEl.classList.remove('ready');
      }
    }
  }

  public activateUavStreak(): boolean {
    this.uavActive = true;
    this.uavTimer = 25; // 25 seconds of active UAV sweep
    soundManager.playRadarSweepPing();
    this.addScore(0, 'FRIENDLY UAV ONLINE // RADAR ENHANCED');

    const sweepEl = document.getElementById('minimap-sweep');
    if (sweepEl) sweepEl.style.display = 'block';

    if (this.streakUavEl) {
      this.streakUavEl.classList.add('active-using');
      setTimeout(() => this.streakUavEl?.classList.remove('active-using'), 25000);
    }
    return true;
  }

  public setAirstrikeTargetingMode(active: boolean): void {
    if (!this.airstrikeOverlay) return;
    if (active) {
      this.airstrikeOverlay.classList.add('active');
    } else {
      this.airstrikeOverlay.classList.remove('active');
    }
  }

  public executeAirstrike(): void {
    this.setAirstrikeTargetingMode(false);
    soundManager.playAirstrikeSound();
    this.addScore(0, 'PRECISION AIRSTRIKE INBOUND');
    if (this.streakAirstrikeEl) {
      this.streakAirstrikeEl.classList.add('active-using');
      setTimeout(() => this.streakAirstrikeEl?.classList.remove('active-using'), 6000);
    }
  }
}
