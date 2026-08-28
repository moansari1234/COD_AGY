/**
 * Modern Warfare Tactical Pause & Settings Menu Controller
 * Manages game pause state, FOV, sensitivity, audio mixing, graphics presets,
 * crosshair styles, and mission restart callbacks.
 */

import { soundManager } from '../audio/SoundManager';
import { HUDController } from './HUDController';

export interface GameSettings {
  fov: number;
  sensitivity: number;
  invertY: boolean;
  crosshairStyle: 'classic' | 'dot' | 'circle';
  crosshairColor: string;
  graphicsQuality: 'low' | 'medium' | 'ultra';
  scanlinesEnabled: boolean;
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
}

export class PauseMenu {
  private menuRoot: HTMLElement | null = null;
  private isPaused: boolean = false;
  private hudController: HUDController;

  // Settings State
  public settings: GameSettings = {
    fov: 85,
    sensitivity: 1.5,
    invertY: false,
    crosshairStyle: 'classic',
    crosshairColor: '#ffffff',
    graphicsQuality: 'medium',
    scanlinesEnabled: true,
    masterVolume: 80,
    sfxVolume: 90,
    musicVolume: 50,
  };

  // Callbacks
  public onResumeCallbacks: (() => void)[] = [];
  public onPauseCallbacks: (() => void)[] = [];
  public onRestartCallbacks: (() => void)[] = [];
  public onFovChangeCallbacks: ((fov: number) => void)[] = [];
  public onGraphicsChangeCallbacks: ((quality: 'low' | 'medium' | 'ultra') => void)[] = [];

  constructor(hudController: HUDController) {
    this.hudController = hudController;
    this.initElements();
    this.bindEvents();
  }

  private initElements(): void {
    this.menuRoot = document.getElementById('pause-menu-root');
  }

  private bindEvents(): void {
    // Tab switching
    const tabButtons = document.querySelectorAll<HTMLButtonElement>('.pause-tab-button');
    const tabContents = document.querySelectorAll<HTMLElement>('.pause-content-tab');

    tabButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        soundManager.playUiClick();
        const targetTabId = btn.getAttribute('data-tab');

        tabButtons.forEach((b) => b.classList.remove('active'));
        tabContents.forEach((c) => c.classList.remove('active'));

        btn.classList.add('active');
        if (targetTabId) {
          const targetContent = document.getElementById(targetTabId);
          if (targetContent) targetContent.classList.add('active');
        }
      });
    });

    // FOV Slider
    const fovSlider = document.getElementById('setting-fov') as HTMLInputElement;
    const fovVal = document.getElementById('val-fov');
    if (fovSlider && fovVal) {
      fovSlider.addEventListener('input', () => {
        this.settings.fov = parseInt(fovSlider.value, 10);
        fovVal.textContent = `${this.settings.fov}°`;
        this.onFovChangeCallbacks.forEach((cb) => cb(this.settings.fov));
      });
    }

    // Sensitivity Slider
    const sensSlider = document.getElementById('setting-sens') as HTMLInputElement;
    const sensVal = document.getElementById('val-sens');
    if (sensSlider && sensVal) {
      sensSlider.addEventListener('input', () => {
        this.settings.sensitivity = parseFloat(sensSlider.value);
        sensVal.textContent = this.settings.sensitivity.toFixed(1);
      });
    }

    // Invert Y Toggle
    const invertYToggle = document.getElementById('setting-invert-y') as HTMLInputElement;
    if (invertYToggle) {
      invertYToggle.addEventListener('change', () => {
        soundManager.playUiClick();
        this.settings.invertY = invertYToggle.checked;
      });
    }

    // Crosshair Style Select
    const crosshairSelect = document.getElementById('setting-crosshair-style') as HTMLSelectElement;
    if (crosshairSelect) {
      crosshairSelect.addEventListener('change', () => {
        soundManager.playUiClick();
        this.settings.crosshairStyle = crosshairSelect.value as 'classic' | 'dot' | 'circle';
        this.hudController.setCrosshairStyle(this.settings.crosshairStyle);
      });
    }

    // Crosshair Color Select
    const crosshairColorSelect = document.getElementById('setting-crosshair-color') as HTMLSelectElement;
    if (crosshairColorSelect) {
      crosshairColorSelect.addEventListener('change', () => {
        soundManager.playUiClick();
        this.settings.crosshairColor = crosshairColorSelect.value;
        this.hudController.setCrosshairColor(this.settings.crosshairColor);
      });
    }

    // Graphics Quality Preset
    const graphicsSelect = document.getElementById('setting-graphics-quality') as HTMLSelectElement;
    if (graphicsSelect) {
      graphicsSelect.addEventListener('change', () => {
        soundManager.playUiClick();
        this.settings.graphicsQuality = graphicsSelect.value as 'low' | 'medium' | 'ultra';
        this.onGraphicsChangeCallbacks.forEach((cb) => cb(this.settings.graphicsQuality));
      });
    }

    // Scanlines Toggle
    const scanlinesToggle = document.getElementById('setting-scanlines') as HTMLInputElement;
    const scanlinesEl = document.querySelector('.hud-scanlines') as HTMLElement;
    if (scanlinesToggle && scanlinesEl) {
      scanlinesToggle.addEventListener('change', () => {
        soundManager.playUiClick();
        this.settings.scanlinesEnabled = scanlinesToggle.checked;
        scanlinesEl.style.display = this.settings.scanlinesEnabled ? 'block' : 'none';
      });
    }

    // Master Volume Slider
    const masterVolSlider = document.getElementById('setting-vol-master') as HTMLInputElement;
    const masterVolVal = document.getElementById('val-vol-master');
    if (masterVolSlider && masterVolVal) {
      masterVolSlider.addEventListener('input', () => {
        this.settings.masterVolume = parseInt(masterVolSlider.value, 10);
        masterVolVal.textContent = `${this.settings.masterVolume}%`;
        soundManager.setMasterVolume(this.settings.masterVolume / 100);
      });
    }

    // SFX Volume Slider
    const sfxVolSlider = document.getElementById('setting-vol-sfx') as HTMLInputElement;
    const sfxVolVal = document.getElementById('val-vol-sfx');
    if (sfxVolSlider && sfxVolVal) {
      sfxVolSlider.addEventListener('input', () => {
        this.settings.sfxVolume = parseInt(sfxVolSlider.value, 10);
        sfxVolVal.textContent = `${this.settings.sfxVolume}%`;
        soundManager.setSfxVolume(this.settings.sfxVolume / 100);
      });
    }

    // Music Volume Slider
    const musicVolSlider = document.getElementById('setting-vol-music') as HTMLInputElement;
    const musicVolVal = document.getElementById('val-vol-music');
    if (musicVolSlider && musicVolVal) {
      musicVolSlider.addEventListener('input', () => {
        this.settings.musicVolume = parseInt(musicVolSlider.value, 10);
        musicVolVal.textContent = `${this.settings.musicVolume}%`;
        soundManager.setMusicVolume(this.settings.musicVolume / 100);
      });
    }

    // Action Buttons
    const resumeBtn = document.getElementById('btn-resume-game');
    const closeBtn = document.getElementById('pause-close-btn');
    if (resumeBtn) {
      resumeBtn.addEventListener('click', () => {
        soundManager.playUiClick();
        this.resume();
      });
    }
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        soundManager.playUiClick();
        this.resume();
      });
    }

    const restartBtn = document.getElementById('btn-restart-mission');
    if (restartBtn) {
      restartBtn.addEventListener('click', () => {
        soundManager.playUiClick();
        this.resume();
        this.onRestartCallbacks.forEach((cb) => cb());
      });
    }

    // Button Hover Sounds
    const allButtons = document.querySelectorAll('button, select, input[type="range"]');
    allButtons.forEach((btn) => {
      btn.addEventListener('mouseenter', () => soundManager.playUiHover());
    });
  }

  public toggle(): void {
    if (this.isPaused) {
      this.resume();
    } else {
      this.pause();
    }
  }

  public pause(): void {
    this.isPaused = true;
    if (this.menuRoot) this.menuRoot.classList.add('visible');
    this.onPauseCallbacks.forEach((cb) => cb());
  }

  public resume(): void {
    this.isPaused = false;
    if (this.menuRoot) this.menuRoot.classList.remove('visible');
    this.onResumeCallbacks.forEach((cb) => cb());
  }

  public getIsPaused(): boolean {
    return this.isPaused;
  }
}
