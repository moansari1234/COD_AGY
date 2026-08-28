# AAA Call of Duty First-Person Shooter in Three.js - Implementation Plan (Updated with GMI Cloud MiniMax Music 3.0)

Building an authentic, AAA-quality Call of Duty style first-person shooter directly in Three.js and WebGL. The project features authentic Modern Warfare-style tactical gunplay (ADS, recoil kick, sprint/slide, weapon sway, ballistics), a multi-tier tactical combat compound map (PBR materials, volumetric dust, dynamic lighting, destruction), intelligent tactical combat AI, **GMI Cloud MiniMax Music 3.0 AI-generated epic tactical soundtracks**, procedural Web Audio sound synthesis (gunshot punch, hitmarker crunch, spatial acoustics), custom post-processing (SSAO, bloom, ACES tonemapping, MW color grading, lens distortion, blood vignettes), authentic Call of Duty HUD (tactical compass, minimap radar, killfeed, XP score popups, killstreaks), and a dedicated harsh visual critic subagent loop to evaluate and refine every component to AAA standards.

---

## User Review Required

> [!IMPORTANT]
> **GMI Cloud MiniMax Music 3.0 Integration**:
> We have replaced ElevenLabs with the **GMI Cloud MiniMax Music 3.0 API** (`minimax-music-3.0`) for generating dynamic Call of Duty combat and menu soundtracks:
> - Endpoint: `https://console.gmicloud.ai/api/v1/ie/requestqueue/apikey/requests`
> - Model: `minimax-music-3.0`
> - Supports API key via `GMI_API_KEY` / `GMICLOUD_API_KEY` environment variable or `.env` file.
> - We will include a dedicated Python script `scripts/generate_gmicloud_music.py` and automatic audio loader in Three.js.
> - In parallel, procedural Web Audio synthesis provides instantaneous 0-latency gunshots, bullet snaps, hitmarker ticks, and spatial audio effects.

---

## Architecture & Subsystems Overview

```mermaid
graph TD
    subgraph Core Engine
        Loop[Game Loop & Physics Tick]
        Renderer[WebGL2 Renderer + PMREM Env]
        Input[PointerLock & Input Controller]
        Spatial[Spatial Partitioning & Collision Grid]
    end

    subgraph Gunplay & Weapons
        GunRig[Procedural Weapon Models M4A1 / Pistol / Knife]
        Recoil[Spring Recoil & Procedural Breath Sway]
        ADS[Aim Down Sights & Dual-Stage FOV]
        Ballistics[Bullet Raycast + Tracers + Impact Decals]
    end

    subgraph World & Atmosphere
        Map[Tactical Compound / Killhouse Arena]
        PBR[Procedural PBR Materials & Detail Maps]
        Lighting[Directional Sun + Spotlights + Contact Shadows]
        VFX[Muzzle Flash, Smoke, Bullet Sparks, God Rays]
    end

    subgraph Combat AI
        AIState[Tactical State Machine: Patrol / Cover / Flank]
        LOS[Line of Sight & Suppressive Fire]
        Ragdoll[Procedural Hit Reactions & Collapse]
    end

    subgraph Audio & Music Engine
        GMI[GMI Cloud MiniMax Music 3.0 Soundtrack]
        AudioSyn[Procedural Web Audio Gunshot & Acoustic Synth]
        SpatialAudio[3D Panning, Bullet Whiz-bys, Footsteps]
        PostFX[SSAO + UnrealBloom + ACES Grade + Blood Vignette]
    end

    subgraph HUD & Game UI
        HUD[MW-Style Tactical Compass & Minimap Radar]
        Hitmarkers[Hitmarker Crunch & Headshot Popups]
        Killfeed[Live Combat Killfeed & Score XP Banners]
        Streaks[Killstreak System: UAV Radar & Airstrike]
    end

    Loop --> Renderer
    Renderer --> PostFX
    Input --> GunRig
    GunRig --> Recoil
    Recoil --> ADS
    GunRig --> Ballistics
    Ballistics --> VFX
    Ballistics --> AudioSyn
    GMI --> SpatialAudio
    Spatial --> Map
    AIState --> LOS
    LOS --> Combat AI
    Combat AI --> Ballistics
    Ballistics --> Hitmarkers
    Hitmarkers --> Killfeed
```

---

## Subagent Orchestration & Iteration Plan

1. **Subagent: `gameplay-architect`**
   - Implements project scaffold, pointer-lock camera rig, tactical movement (sprint, tactical sprint, crouch, slide, jump, mantle, inertia), collision engine, weapon sway, and recoil spring mechanics.

2. **Subagent: `graphics-specialist`**
   - Implements ultra-detailed procedural M4A1 Assault Rifle with holographic sight, Picatinny rails, suppressor, laser sight; builds the multi-level tactical military compound (shipping containers, guard towers, sandbag bunkers, rusted steel, concrete barriers, volumetric dust motes, god rays); crafts custom PBR materials and GLSL post-processing shaders (SSAO, bloom, chromatic aberration, MW color grading).

3. **Subagent: `sound-designer`**
   - Implements the GMI Cloud MiniMax Music 3.0 soundtrack integration (`scripts/generate_gmicloud_music.py`) + complete procedural Web Audio sound synthesis engine: authentic multi-layer gunshot punch (transient crack, explosive mid-bass, mechanical slide action, long reverberant room/outdoor tail), metallic hitmarker crunch, footsteps on concrete/metal, bullet whiz-by doppler cracks, reload clicks, heartbeat under low health, and tactical radio announcer cues.

4. **Subagent: `ui-designer`**
   - Builds the iconic Modern Warfare HUD: top tactical compass with degree bearings, rotating minimap radar with enemy sweep pings, dynamic crosshairs that bloom with movement/spread, authentic hitmarkers (white body hit, red headshot, audio tick), killfeed with weapon kill icons, XP score popups (+100 Elimination, +50 Headshot, etc.), damage vignette, and killstreak selector.

5. **Subagent: `combat-ai-engineer`**
   - Builds the tactical enemy combatant system: realistic Spetsnaz / PMC tactical soldiers, behavior tree for alert/cover/suppress/flank, tactical voice barks, accuracy variance, localized hit stagger, and death collapse animations.

6. **Subagent: `harsh-visual-critic`**
   - Rigorously assesses the game visually and mechanically against the official 10-category Visual Scorecard and Call of Duty Modern Warfare reference standards, checking draw calls, pixel contrast, texture richness, weapon recoil snap, HUD alignment, and overall AAA feel. Drives iterative polish loops until every category achieves a top score.

---

## Proposed Changes

### 1. Project Scaffolding & Configuration

#### [NEW] [package.json](file:///c:/Users/anasj/Documents/antigravity/COD_agy/package.json)
- Sets up Vite, TypeScript, Three.js (`^0.184.0`), standard type definitions, and canvas inspection scripts.

#### [NEW] [vite.config.ts](file:///c:/Users/anasj/Documents/antigravity/COD_agy/vite.config.ts)
- Vite configuration with optimized asset handling, glsl shader loader support, and development server.

#### [NEW] [tsconfig.json](file:///c:/Users/anasj/Documents/antigravity/COD_agy/tsconfig.json)
- Strict TypeScript configuration.

#### [NEW] [index.html](file:///c:/Users/anasj/Documents/antigravity/COD_agy/index.html)
- Main HTML entry point with fullscreen viewport, tactical HUD overlays, pointer lock container, and Call of Duty modern typography styling.

---

### 2. Core Engine & Physics Systems

#### [NEW] [src/core/Renderer.ts](file:///c:/Users/anasj/Documents/antigravity/COD_agy/src/core/Renderer.ts)
- WebGL2 renderer with `ACESFilmicToneMapping`, `SRGBColorSpace`, PMREM studio environment lighting, capped DPR (1.5-2.0), shadow map pipeline (`PCFSoftShadowMap`), and resize handling.

#### [NEW] [src/core/InputController.ts](file:///c:/Users/anasj/Documents/antigravity/COD_agy/src/core/InputController.ts)
- Pointer Lock API handler, smooth mouse look with sensitivity curves, keybinds for WASD, Sprint (Shift), Crouch/Slide (C), Jump (Space), Reload (R), Fire (Left Click), ADS (Right Click), Switch Weapon (1, 2, Q, Wheel), Melee (V), Lethal Grenade (G), Tactical (E), Killstreak (3, 4).

#### [NEW] [src/core/Loop.ts](file:///c:/Users/anasj/Documents/antigravity/COD_agy/src/core/Loop.ts)
- High-precision game loop with fixed-step physics accumulator (`1/60s`) and variable-rate render frame interpolation.

#### [NEW] [src/core/SpatialGrid.ts](file:///c:/Users/anasj/Documents/antigravity/COD_agy/src/core/SpatialGrid.ts)
- Fast broad-phase spatial hash grid for raycasts, bullet collisions, enemy detection, and explosion line-of-sight checks.

---

### 3. Weapon Systems & Gunplay ("Juice & Feel")

#### [NEW] [src/weapons/Weapon.ts](file:///c:/Users/anasj/Documents/antigravity/COD_agy/src/weapons/Weapon.ts)
- Weapon base class with fire rate, damage, spread bloom, magazine capacity, reserve ammo, reload timing, ADS position/rotation offsets, and recoil spring state.

#### [NEW] [src/weapons/M4A1AssaultRifle.ts](file:///c:/Users/anasj/Documents/antigravity/COD_agy/src/weapons/M4A1AssaultRifle.ts)
- Full procedural 3D model of the M4A1: gunmetal barrel, vented handguard, Picatinny top rail, holographic sight with glowing parallax reticle, tactical foregrip, magazine, ejection port, and fire selector.
- Recoil curve: snappy upward climb, slight left/right jitter, rotational pitch kick, and smooth spring recovery.

#### [NEW] [src/weapons/Pistol9mm.ts](file:///c:/Users/anasj/Documents/antigravity/COD_agy/src/weapons/Pistol9mm.ts)
- Procedural Tactical 9mm sidearm: serrated slide, polymer frame, tritium 3-dot sights, snappy ADS transition, fast single-fire cycle.

#### [NEW] [src/weapons/CombatKnife.ts](file:///c:/Users/anasj/Documents/antigravity/COD_agy/src/weapons/CombatKnife.ts)
- Procedural combat knife with carbon blade, serrated spine, tactical grip, and slash swing animation with motion blur trail.

#### [NEW] [src/weapons/BallisticsSystem.ts](file:///c:/Users/anasj/Documents/antigravity/COD_agy/src/weapons/BallisticsSystem.ts)
- Bullet tracer rendering, raycast hit detection against environment and enemies (head, torso, limbs), bullet impact sparks, concrete dust clouds, surface bullet hole decals with normal mapping, and ricochet sounds.

#### [NEW] [src/weapons/GrenadeSystem.ts](file:///c:/Users/anasj/Documents/antigravity/COD_agy/src/weapons/GrenadeSystem.ts)
- Throwable frag grenades and flashbangs with physics bounce arcs, cooking timer, explosive blast radius with screen shake and ear-ringing flashbang shader blindness.

---

### 4. Tactical Environment & World Kit

#### [NEW] [src/world/TextureGenerator.ts](file:///c:/Users/anasj/Documents/antigravity/COD_agy/src/world/TextureGenerator.ts)
- Procedural high-resolution PBR texture maps: weathered aggregate concrete, rusted corrugated shipping container metal, military stencils & hazard stripes, gunmetal steel with micro-scratches, wet asphalt with puddle specular masks.

#### [NEW] [src/world/MaterialKit.ts](file:///c:/Users/anasj/Documents/antigravity/COD_agy/src/world/MaterialKit.ts)
- Shared material library with named roles: `concreteWall`, `rustyMetal`, `gunmetalDark`, `gunmetalTrim`, `holoReticle`, `woodCrate`, `camoUniform`, `bloodSplatter`, `waterPuddle`, `muzzleFlame`.

#### [NEW] [src/world/TacticalCompound.ts](file:///c:/Users/anasj/Documents/antigravity/COD_agy/src/world/TacticalCompound.ts)
- Iconic Call of Duty Killhouse / Compound map:
  - Central courtyard with abandoned military transport and cargo shipping containers
  - 2-story warehouse building with catwalks, breachable doors, sniper windows, and staircases
  - Perimeter guard towers, concrete jersey barriers, sandbag nests, explosive red fuel barrels
  - Atmospheric clutter: wooden pallets, electrical conduits, fluorescent light fixtures, caution tape, bullet-riddled steel plates.

#### [NEW] [src/world/EnvironmentLighting.ts](file:///c:/Users/anasj/Documents/antigravity/COD_agy/src/world/EnvironmentLighting.ts)
- Realistic outdoor tactical lighting: warm direct sunlight, cool ambient sky fill, volumetric light rays (god rays) shining through warehouse skylights, flickering indoor lights, and instanced airborne dust motes.

---

### 5. Enemy Tactical AI & Combatants

#### [NEW] [src/entities/EnemySoldier.ts](file:///c:/Users/anasj/Documents/antigravity/COD_agy/src/entities/EnemySoldier.ts)
- Procedural 3D model of tactical enemy soldier: ballistic helmet with goggles, tactical plate carrier, camo uniform, elbow/knee pads, assault rifle in hand, realistic animations for idle, patrol, sprint, take aim, shoot, hit stagger, and death collapse.

#### [NEW] [src/entities/EnemyManager.ts](file:///c:/Users/anasj/Documents/antigravity/COD_agy/src/entities/EnemyManager.ts)
- AI behavior coordinator: wave spawning, pathfinding, cover-seeking, suppressive firing, flanking maneuvers, tactical callouts, and difficulty escalation.

---

### 6. Music Generation & Procedural Web Audio Engine

#### [NEW] [scripts/generate_gmicloud_music.py](file:///c:/Users/anasj/Documents/antigravity/COD_agy/scripts/generate_gmicloud_music.py)
- Python script that uses GMI Cloud API (`minimax-music-3.0`) to generate Modern Warfare cinematic combat and menu music, polls generation status, and saves high-quality MP3 tracks directly into `public/audio/`.

#### [NEW] [src/audio/AudioEngine.ts](file:///c:/Users/anasj/Documents/antigravity/COD_agy/src/audio/AudioEngine.ts)
- Complete procedural Web Audio synthesizer + Music Player:
  - **MiniMax Music Stream**: background tactical combat music with dynamic volume ducking during heavy gunfire/explosions
  - **M4A1 Gunshot**: multi-oscillator burst + sub-bass punch + filtered white noise crack + convolution reverb tail with outdoor/indoor acoustic profile
  - **9mm Gunshot**: snappy high-frequency crack + tight mechanical click
  - **Hitmarker Sound**: iconic crisp high-frequency "tick/crunch" on hit, deep double-crunch on lethal headshot
  - **Bullet Whiz-By**: doppler supersonic zip when enemy bullets pass near player's ears
  - **Footsteps**: pitch-randomized footsteps for concrete, metal catwalks, and gravel
  - **Explosion & Grenade**: sub-rumble + blast transient + debris clatter + ear-ringing tinnitus filter
  - **Tactical Announcer**: synthesized radio voice announcements ("Target Down", "UAV Active", "Precision Airstrike Inbound", "Low Health").

---

### 7. Modern Warfare HUD, UI & Killstreaks

#### [NEW] [src/ui/HUDController.ts](file:///c:/Users/anasj/Documents/antigravity/COD_agy/src/ui/HUDController.ts)
- Call of Duty tactical HUD:
  - Top Tactical Compass with dynamic heading degrees and threat dots
  - Rotating Minimap radar in top-left with terrain outline, player direction, and pulsed enemy pings
  - Bottom-right Weapon HUD: ammo counter (`30 / 120`), fire selector, grenade icons, equipment status
  - Dynamic center Crosshair with bloom expansion during movement and firing
  - Hitmarkers: 4-prong white hitmarker and red headshot hitmarker with audio sync
  - XP & Score Popups (+100 Elimination, +50 Headshot, "Double Kill", "Longshot")
  - Live Combat Killfeed in top-right
  - Damage Vignette with blood spatter and directional red damage indicators pointing toward the attacker
  - Killstreak HUD for calling in UAV radar sweep or tactical airstrikes.

#### [NEW] [src/ui/PauseMenu.ts](file:///c:/Users/anasj/Documents/antigravity/COD_agy/src/ui/PauseMenu.ts)
- In-game tactical pause and settings menu: FOV slider (60° to 110°), mouse sensitivity slider, crosshair options, audio volume sliders, graphics presets.

---

### 8. Post-Processing & Visual FX Pipeline

#### [NEW] [src/effects/PostProcessing.ts](file:///c:/Users/anasj/Documents/antigravity/COD_agy/src/effects/PostProcessing.ts)
- Custom post-processing chain via `EffectComposer`:
  - `UnrealBloomPass` for muzzle flashes, laser sights, holographic reticles, and sparks
  - `SSAO` for contact shadows and depth
  - `Vignette & Film Grain` custom shader pass
  - `ColorGradingShader` with Modern Warfare tactical LUT (ACES Filmic, gritty shadows, warm highlights)
  - `ChromaticAberration & RadialBlur` shader pass triggered during explosions or heavy damage.

#### [NEW] [src/effects/ParticleSystem.ts](file:///c:/Users/anasj/Documents/antigravity/COD_agy/src/effects/ParticleSystem.ts)
- High-performance pooled particle system: muzzle flash flames, expanding smoke rings, bullet sparks, concrete impact dust clouds, blood mist bursts, and grenade shockwave fireballs.

---

### 9. Main Game Integration & QA Testing

#### [NEW] [src/main.ts](file:///c:/Users/anasj/Documents/antigravity/COD_agy/src/main.ts)
- Application entry point initializing renderer, tactical compound, player controller, weapon manager, enemy AI manager, audio engine, HUD, and post-processing pipeline.

#### [NEW] [scripts/inspect-canvas.mjs](file:///c:/Users/anasj/Documents/antigravity/COD_agy/scripts/inspect-canvas.mjs)
- Automated verification script checking WebGL context, draw calls, triangles, color entropy, edge density, and contrast.

---

## Verification Plan

### Automated Verification
1. **Typecheck and Build**:
   ```bash
   npm.cmd run build
   ```
2. **WebGL Render Diagnostics & Canvas Pixel Inspection**:
   ```bash
   node scripts/inspect-canvas.mjs
   ```
3. **GMI Cloud Music Generation Verification**:
   ```bash
   python scripts/generate_gmicloud_music.py --check
   ```

### Harsh Visual Critic Loop & Quality Review
- Spawn a dedicated subagent critic with the Visual Scorecard rubric to evaluate:
  - Art direction and Modern Warfare aesthetic cohesion
  - Weapon modeling, holographic sight parallax, recoil punch, and ADS alignment
  - Tactical compound architecture, PBR texture richness, and lighting fidelity
  - Enemy AI soldier models, hit reactions, and combat behavior
  - Sound synthesis punch, hitmarker crunch, and spatial audio feel
  - HUD readability, compass alignment, minimap accuracy, and killfeed response
- Iterate until every category scores at the AAA tier.

### Manual Verification
- Launch local dev server (`npm.cmd run dev`), test mouse look, ADS zoom, weapon firing, recoil kickback, grenade throws, enemy AI combat encounters, hitmarker audio crunch, killstreak activation, and settings menu.
