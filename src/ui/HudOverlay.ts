import { Weapon } from '../weapons/Weapon.js';
import { PlayerController } from '../player/PlayerController.js';
import { GrenadeSystem } from '../weapons/GrenadeSystem.js';

/**
 * AAA Dynamic Call of Duty HUD & UI System.
 * Manages dynamic bloom crosshair, headshot/body hitmarkers, cooking timer radial bar,
 * ammo counts, weapon name, stance icons, and killstreak indicators.
 */
export class HudOverlay {
  private container: HTMLDivElement;
  private crosshairCenter: HTMLDivElement;
  private chTop: HTMLDivElement;
  private chBottom: HTMLDivElement;
  private chLeft: HTMLDivElement;
  private chRight: HTMLDivElement;

  private hitmarker: HTMLDivElement;
  private hitmarkerTimer = 0;

  private ammoText: HTMLDivElement;
  private weaponNameText: HTMLDivElement;
  private stanceText: HTMLDivElement;
  private grenadeText: HTMLDivElement;
  private cookBar: HTMLDivElement;
  private cookBarFill: HTMLDivElement;
  private killstreakText: HTMLDivElement;

  private pointerLockPrompt: HTMLDivElement;

  constructor() {
    this.container = document.createElement('div');
    this.container.id = 'cod-hud-root';
    this.container.style.cssText = `
      position: absolute;
      top: 0; left: 0; width: 100%; height: 100%;
      pointer-events: none;
      user-select: none;
      font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif;
      color: #ffffff;
      overflow: hidden;
    `;
    document.body.appendChild(this.container);

    // 1. Dynamic Crosshair
    this.crosshairCenter = document.createElement('div');
    this.crosshairCenter.style.cssText = `
      position: absolute;
      top: 50%; left: 50%;
      transform: translate(-50%, -50%);
      width: 0px; height: 0px;
    `;
    this.container.appendChild(this.crosshairCenter);

    const makeTick = (w: number, h: number) => {
      const el = document.createElement('div');
      el.style.cssText = `
        position: absolute;
        background: rgba(255, 255, 255, 0.88);
        box-shadow: 0 0 2px rgba(0, 0, 0, 0.8);
        width: ${w}px; height: ${h}px;
        transform: translate(-50%, -50%);
        border-radius: 1px;
      `;
      this.crosshairCenter.appendChild(el);
      return el;
    };

    this.chTop = makeTick(2, 8);
    this.chBottom = makeTick(2, 8);
    this.chLeft = makeTick(8, 2);
    this.chRight = makeTick(8, 2);

    // 2. Hitmarker (X Shape)
    this.hitmarker = document.createElement('div');
    this.hitmarker.style.cssText = `
      position: absolute;
      top: 50%; left: 50%;
      transform: translate(-50%, -50%) rotate(45deg);
      width: 20px; height: 20px;
      opacity: 0;
      transition: opacity 0.05s ease-out;
    `;
    this.hitmarker.innerHTML = `
      <div style="position: absolute; top: 0; left: 9px; width: 2px; height: 6px; background: white;"></div>
      <div style="position: absolute; bottom: 0; left: 9px; width: 2px; height: 6px; background: white;"></div>
      <div style="position: absolute; top: 9px; left: 0; width: 6px; height: 2px; background: white;"></div>
      <div style="position: absolute; top: 9px; right: 0; width: 6px; height: 2px; background: white;"></div>
    `;
    this.container.appendChild(this.hitmarker);

    // 3. Bottom-Right Weapon & Ammo HUD
    const weaponHud = document.createElement('div');
    weaponHud.style.cssText = `
      position: absolute;
      bottom: 40px; right: 50px;
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      text-shadow: 0 2px 6px rgba(0, 0, 0, 0.9);
    `;
    this.container.appendChild(weaponHud);

    this.weaponNameText = document.createElement('div');
    this.weaponNameText.style.cssText = `
      font-size: 24px;
      font-weight: 800;
      letter-spacing: 2px;
      color: #e0e6ed;
    `;
    weaponHud.appendChild(this.weaponNameText);

    this.ammoText = document.createElement('div');
    this.ammoText.style.cssText = `
      font-size: 48px;
      font-weight: 900;
      letter-spacing: 1px;
      color: #ffffff;
    `;
    weaponHud.appendChild(this.ammoText);

    // 4. Bottom-Left Grenades & Stance
    const leftHud = document.createElement('div');
    leftHud.style.cssText = `
      position: absolute;
      bottom: 40px; left: 50px;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      text-shadow: 0 2px 6px rgba(0, 0, 0, 0.9);
    `;
    this.container.appendChild(leftHud);

    this.stanceText = document.createElement('div');
    this.stanceText.style.cssText = `
      font-size: 16px;
      font-weight: 700;
      letter-spacing: 1.5px;
      color: #00d2ff;
      margin-bottom: 6px;
    `;
    leftHud.appendChild(this.stanceText);

    this.grenadeText = document.createElement('div');
    this.grenadeText.style.cssText = `
      font-size: 15px;
      font-weight: 600;
      color: #cbd5e1;
    `;
    leftHud.appendChild(this.grenadeText);

    // Cook Bar
    this.cookBar = document.createElement('div');
    this.cookBar.style.cssText = `
      width: 140px; height: 6px;
      background: rgba(0, 0, 0, 0.6);
      border: 1px solid rgba(255, 255, 255, 0.3);
      border-radius: 3px;
      margin-top: 6px;
      display: none;
      overflow: hidden;
    `;
    this.cookBarFill = document.createElement('div');
    this.cookBarFill.style.cssText = `
      width: 100%; height: 100%;
      background: #ff4757;
      transition: width 0.05s linear;
    `;
    this.cookBar.appendChild(this.cookBarFill);
    leftHud.appendChild(this.cookBar);

    // 5. Killstreaks HUD
    this.killstreakText = document.createElement('div');
    this.killstreakText.style.cssText = `
      position: absolute;
      right: 50px; bottom: 150px;
      font-size: 13px;
      font-weight: 700;
      letter-spacing: 1px;
      color: #94a3b8;
      text-align: right;
    `;
    this.killstreakText.innerHTML = `[3] UAV RADAR<br>[4] PRECISION AIRSTRIKE`;
    this.container.appendChild(this.killstreakText);

    // 6. Pointer Lock Prompt & Controls Box
    this.pointerLockPrompt = document.createElement('div');
    this.pointerLockPrompt.style.cssText = `
      position: absolute;
      top: 50%; left: 50%;
      transform: translate(-50%, -50%);
      background: rgba(15, 23, 42, 0.85);
      backdrop-filter: blur(12px);
      border: 1px solid rgba(255, 255, 255, 0.15);
      border-radius: 12px;
      padding: 28px 36px;
      text-align: center;
      box-shadow: 0 20px 40px rgba(0, 0, 0, 0.8);
      pointer-events: auto;
      cursor: pointer;
    `;
    this.pointerLockPrompt.innerHTML = `
      <div style="font-size: 26px; font-weight: 900; letter-spacing: 3px; color: #ff9f43; margin-bottom: 8px;">CALL OF DUTY THREE.JS</div>
      <div style="font-size: 16px; font-weight: 600; color: #f1f5f9; margin-bottom: 20px;">CLICK TO ENGAGE POINTER LOCK</div>
      <div style="font-size: 13px; line-height: 1.8; color: #94a3b8; text-align: left; background: rgba(0,0,0,0.35); padding: 14px; border-radius: 8px;">
        • <b>WASD</b>: Move & Strafe<br>
        • <b>SHIFT</b>: Sprint (Double Tap: Tactical Sprint)<br>
        • <b>C</b>: Crouch / Slide (while sprinting)<br>
        • <b>SPACE</b>: Jump<br>
        • <b>LEFT CLICK</b>: Fire (Full Auto)<br>
        • <b>RIGHT CLICK</b>: Aim Down Sights (ADS Zoom)<br>
        • <b>R</b>: Reload (Tactical / Empty)<br>
        • <b>G</b>: Cook & Throw Frag Grenade (Hold to Cook)<br>
        • <b>E</b>: Throw Tactical Flashbang<br>
        • <b>1 / 2 / Q / Wheel</b>: Switch Weapons<br>
        • <b>V</b>: Melee | <b>ESC / P</b>: Pause
      </div>
    `;
    this.container.appendChild(this.pointerLockPrompt);
  }

  public showHitmarker(isHeadshot = false): void {
    this.hitmarkerTimer = 0.09;
    this.hitmarker.style.opacity = '1.0';

    const color = isHeadshot ? '#ff3838' : '#ffffff';
    const ticks = this.hitmarker.querySelectorAll('div');
    ticks.forEach((t) => ((t as HTMLDivElement).style.background = color));
  }

  public update(dt: number, player: PlayerController, grenadeSystem: GrenadeSystem): void {
    const isLocked = player.input.isLocked;
    this.pointerLockPrompt.style.display = isLocked ? 'none' : 'block';

    const weapon = player.currentWeapon;

    // 1. Update Dynamic Crosshair Bloom
    if (weapon) {
      const spreadPx = weapon.currentSpread * 800.0 + 8.0;
      const alpha = 1.0 - weapon.adsProgress;

      this.crosshairCenter.style.opacity = `${alpha}`;
      this.chTop.style.top = `-${spreadPx}px`;
      this.chBottom.style.top = `${spreadPx}px`;
      this.chLeft.style.left = `-${spreadPx}px`;
      this.chRight.style.left = `${spreadPx}px`;

      // 2. Weapon Name & Ammo
      this.weaponNameText.textContent = weapon.config.name.toUpperCase();

      if (weapon.state === 'reloading') {
        this.ammoText.innerHTML = `<span style="font-size: 26px; color: #ff9f43;">RELOADING</span>`;
      } else {
        const ammoColor = weapon.ammo === 0 ? '#ff4757' : weapon.ammo <= 5 ? '#ffa502' : '#ffffff';
        this.ammoText.innerHTML = `<span style="color: ${ammoColor}">${weapon.ammo}</span> <span style="font-size: 26px; color: #64748b;">/ ${weapon.reserveAmmo}</span>`;
      }
    }

    // 3. Stance & Movement Text
    let stanceStr = 'STAND';
    if (player.input.isSliding) stanceStr = 'SLIDING';
    else if (player.input.isTacticalSprinting) stanceStr = 'TAC-SPRINT';
    else if (player.input.isSprinting) stanceStr = 'SPRINT';
    else if (player.input.isCrouching) stanceStr = 'CROUCH';

    this.stanceText.textContent = `[STANCE: ${stanceStr}]`;

    // 4. Grenades & Cooking Bar
    this.grenadeText.innerHTML = `[G] FRAG GRENADE<br>[E] FLASHBANG`;

    if (grenadeSystem.isCookingInHand) {
      this.cookBar.style.display = 'block';
      const pct = (grenadeSystem.cookTimeRemaining / 3.5) * 100;
      this.cookBarFill.style.width = `${Math.max(0, pct)}%`;
    } else {
      this.cookBar.style.display = 'none';
    }

    // 5. Hitmarker Decay
    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer -= dt;
      if (this.hitmarkerTimer <= 0) {
        this.hitmarker.style.opacity = '0.0';
      }
    }
  }

  public dispose(): void {
    if (this.container.parentElement) {
      this.container.parentElement.removeChild(this.container);
    }
  }
}
