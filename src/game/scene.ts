import * as THREE from 'three';
import { RetroIceAudio } from './audio';
import { LOOP_LENGTH, LoopSample, sampleLoop } from './giethoornLoop';
import { buildGiethoornMapWorld } from './giethoornWorld';
import {
  AI_SKATER_PALETTES,
  animateSkaterRig,
  createHighBridge,
  createIceCrack,
  createKoekEnZopieMug,
  createLowBridge,
  createSkaterRig,
  createSnowdrift,
  MugVisual,
  PLAYER_PALETTE,
  SkaterRig,
} from './models';
import { createWinterPostProcessing, WinterPostPipeline } from './postprocessing';
import {
  buildHudSnapshot,
  createSimulation,
  SimulationState,
  startRun,
  stepSimulation,
} from './simulation';
import { createGameTextures, GameTextureSet } from './textures';
import { GamePhase, HudSnapshot, InputState, ObstacleEntity, WORLD } from './types';

const BEST_SCORE_STORAGE_KEY = 'giethoorn_ice_run_best_v1';
const MAX_PARTICLES = 220;
const MAX_SCUFFS = 32;
const ICE_SURFACE_Y = 0.025;

// Low-angle winter sun direction in world space (angled NE winter sun casting long crisp shadows)
const SUN_DIR = new THREE.Vector3(0.56, 0.27, -0.78).normalize();
const WORLD_SHADOW_YAW = Math.atan2(-SUN_DIR.x, -SUN_DIR.z);

interface SprayParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
}

interface IceScuff {
  mesh: THREE.Mesh;
  active: boolean;
  life: number;
  maxLife: number;
}

interface ObstacleVisual {
  group: THREE.Group;
  skaterRig?: SkaterRig;
  animPhase: number;
}

const _dummy = new THREE.Object3D();

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererStr = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return true;
  }
}

function readStoredBestScore(): number {
  try {
    const raw = window.localStorage.getItem(BEST_SCORE_STORAGE_KEY);
    const parsed = raw ? parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeStoredBestScore(score: number): void {
  try {
    window.localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(Math.round(score)));
  } catch {
    // ignore storage failures
  }
}

export class GiethoornGameEngine {
  private container: HTMLElement;
  private onHudUpdate: (hud: HudSnapshot) => void;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private postPipeline: WinterPostPipeline;
  private textures: GameTextureSet;
  private audio: RetroIceAudio;
  private sim: SimulationState;
  private isSoftwareGl: boolean;

  private sunLight!: THREE.DirectionalLight;
  private skyDome!: THREE.Mesh;
  private sunSprite!: THREE.Sprite;

  private playerRig: SkaterRig;
  private obstacleVisuals = new Map<number, ObstacleVisual>();
  private mugVisuals = new Map<number, MugVisual>();

  private particleMesh: THREE.InstancedMesh;
  private particles: SprayParticle[] = [];
  private particleCursor = 0;

  private scuffs: IceScuff[] = [];
  private scuffCursor = 0;
  private scuffAccum = 0;

  private keysHeld = new Set<string>();
  private touchInput: InputState = { left: false, right: false, duck: false, stridePressed: false };
  private pendingStridePress = false;

  private frameId = 0;
  private disposed = false;
  private lastFrameMs = 0;
  private lastHudPushMs = 0;
  private lastReportedPhase: GamePhase = 'title';
  private sprayAccum = 0;

  // Reusable zero-GC scratch objects for loop projection & chase camera
  private pSample: LoopSample = sampleLoop(0);
  private camSample: LoopSample = sampleLoop(0);
  private lookSample: LoopSample = sampleLoop(0);
  private entSample: LoopSample = sampleLoop(0);

  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camRoll = 0;
  private camFov = 57;
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLElement,
    onHudUpdate: (hud: HudSnapshot) => void,
    autostart: boolean,
    startZone: 'village' | 'lake' = 'village',
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.audio = new RetroIceAudio();
    this.sim = createSimulation(readStoredBestScore());

    // 1. Renderer configured for crisp 2004 PS2 / RenderWare visuals + software-WebGL guard
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    // 2. Scene & Balanced Cold Winter Mist Fog (keeps bridges, village houses & Bovenwijde islands readable)
    this.scene = new THREE.Scene();
    const winterMistColor = 0xd2dce0;
    this.scene.background = new THREE.Color(winterMistColor);
    this.scene.fog = new THREE.Fog(winterMistColor, 58, 255);

    // 3. Camera & Three.js EffectComposer Winter Postprocessing
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(57, w / h, 0.2, 380);
    this.renderer.setSize(w, h, false);
    this.postPipeline = createWinterPostProcessing(this.renderer, this.scene, this.camera, w, h);

    // 4. Smooth 2004 PS2 / RenderWare Textures + Surface Relief Bump Maps
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createGameTextures(maxAniso);

    // 5. Angled Low-Sun Lighting Rig, Tracking Shadow Frustum, Misty Sky Dome & Sun Disc
    this.setupLightingAndSky();

    // 6. Real Giethoorn 3D Village Map World (274 real extracted houses + closed canal circuit, no satellite underlay)
    buildGiethoornMapWorld(this.scene, this.textures);

    // 7. Articulated Hero Player Skater in Red Jacket & Black Beanie
    this.playerRig = createSkaterRig(PLAYER_PALETTE, this.textures, true);
    this.scene.add(this.playerRig.group);

    // 8. Zero-GC Pooled Fine White Skate Ice-Spray Particles & Blade Scuff Trails
    const pGeo = new THREE.DodecahedronGeometry(0.056, 0);
    const pMat = new THREE.MeshBasicMaterial({
      color: 0xf4faff,
      transparent: true,
      opacity: 0.86,
    });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.4,
        scale: 0,
      });
      _dummy.position.set(0, -100, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.particleMesh);

    this.initScuffPool();

    // Snap player, camera, sun, and entities cleanly onto Dorpsgracht starting line
    this.snapCameraToPlayer();
    this.syncDynamicEntities(0);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();

    if (autostart) {
      this.startGame(startZone);
    } else {
      document.body.dataset.state = 'title';
      this.pushHud(true);
    }

    this.lastFrameMs = performance.now();
    this.tick();
  }

  private setupLightingAndSky(): void {
    // Cool overcast Dutch winter sky + snowy bounce hemisphere fill
    const hemi = new THREE.HemisphereLight(0xc8dae6, 0x7b8996, 1.08);
    this.scene.add(hemi);

    // Low-angle winter sun directional light whose shadow frustum follows the skater around the loop
    this.sunLight = new THREE.DirectionalLight(0xfff1d4, 2.3);
    this.sunLight.position.set(SUN_DIR.x * 64, SUN_DIR.y * 64, SUN_DIR.z * 64);
    this.sunLight.target.position.set(0, 0, 0);
    this.scene.add(this.sunLight.target);
    this.sunLight.castShadow = !this.isSoftwareGl;
    if (this.sunLight.castShadow) {
      this.sunLight.shadow.mapSize.width = 2048;
      this.sunLight.shadow.mapSize.height = 2048;
      this.sunLight.shadow.radius = 2.0;
      this.sunLight.shadow.camera.near = 8;
      this.sunLight.shadow.camera.far = 160;
      this.sunLight.shadow.camera.left = -42;
      this.sunLight.shadow.camera.right = 42;
      this.sunLight.shadow.camera.top = 42;
      this.sunLight.shadow.camera.bottom = -42;
      this.sunLight.shadow.bias = -0.0004;
      this.sunLight.shadow.normalBias = 0.028;
    }
    this.scene.add(this.sunLight);

    // Balanced cool rear fill so backlit brick, shutters, bridges & red jacket remain crisp from every angle
    const rim = new THREE.DirectionalLight(0xbcd0e0, 0.72);
    rim.position.set(-SUN_DIR.x * 40, 18, -SUN_DIR.z * 40);
    this.scene.add(rim);

    // Pale cold overcast winter sky dome centered dynamically on the skater
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 32;
    skyCanvas.height = 128;
    const sctx = skyCanvas.getContext('2d')!;
    const grad = sctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0.0, '#7ea4c0');
    grad.addColorStop(0.3, '#b0c7d6');
    grad.addColorStop(0.54, '#d4dfe2');
    grad.addColorStop(0.72, '#e4e8e3');
    grad.addColorStop(1.0, '#d2dce0');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 32, 128);
    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    this.skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(320, 16, 12),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false }),
    );
    this.scene.add(this.skyDome);

    // Glowing low winter sun disc + pale golden atmospheric haze halo aligned with SUN_DIR
    const sunCanvas = document.createElement('canvas');
    sunCanvas.width = 128;
    sunCanvas.height = 128;
    const gctx = sunCanvas.getContext('2d')!;
    const sgrad = gctx.createRadialGradient(64, 64, 5, 64, 64, 62);
    sgrad.addColorStop(0.0, 'rgba(255, 253, 238, 1)');
    sgrad.addColorStop(0.18, 'rgba(255, 246, 214, 0.92)');
    sgrad.addColorStop(0.45, 'rgba(248, 238, 202, 0.4)');
    sgrad.addColorStop(0.78, 'rgba(232, 234, 218, 0.12)');
    sgrad.addColorStop(1.0, 'rgba(232, 234, 218, 0)');
    gctx.fillStyle = sgrad;
    gctx.fillRect(0, 0, 128, 128);
    const sunTex = new THREE.CanvasTexture(sunCanvas);
    sunTex.colorSpace = THREE.SRGBColorSpace;
    this.sunSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: sunTex, transparent: true, fog: false, depthWrite: false }),
    );
    this.sunSprite.scale.set(62, 62, 1);
    this.scene.add(this.sunSprite);
  }

  private updateSunAndSky(wx: number, wz: number, tx: number, tz: number): void {
    const targetX = wx + tx * 20;
    const targetZ = wz + tz * 20;
    this.sunLight.target.position.set(targetX, 0, targetZ);
    this.sunLight.position.set(
      targetX + SUN_DIR.x * 64,
      SUN_DIR.y * 64,
      targetZ + SUN_DIR.z * 64,
    );
    this.skyDome.position.set(wx, 0, wz);
    this.sunSprite.position.set(
      wx + SUN_DIR.x * 245,
      SUN_DIR.y * 245 + 8,
      wz + SUN_DIR.z * 245,
    );
  }

  private snapCameraToPlayer(): void {
    const p = this.sim.player;
    sampleLoop(this.sim.distance, this.pSample);
    sampleLoop(this.sim.distance - 5.5, this.camSample);
    sampleLoop(this.sim.distance + 22, this.lookSample);

    const pwx = this.pSample.x + this.pSample.nx * p.x;
    const pwz = this.pSample.z + this.pSample.nz * p.x;
    this.playerRig.group.position.set(pwx, ICE_SURFACE_Y, pwz);
    this.playerRig.group.rotation.y = this.pSample.yaw;
    this.playerRig.longShadow.rotation.y = WORLD_SHADOW_YAW - this.pSample.yaw;

    this.camPos.set(
      this.camSample.x + this.camSample.nx * (p.x * 0.68),
      2.85,
      this.camSample.z + this.camSample.nz * (p.x * 0.68),
    );
    this.camLook.set(
      this.lookSample.x + this.lookSample.nx * (p.x * 0.36),
      1.35,
      this.lookSample.z + this.lookSample.nz * (p.x * 0.36),
    );
    this.camRoll = 0;
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.updateSunAndSky(pwx, pwz, this.pSample.tx, this.pSample.tz);
  }

  private initScuffPool(): void {
    const geo = new THREE.PlaneGeometry(0.55, 1.45);
    geo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_SCUFFS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.textures.iceScuff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.scuffs.push({
        mesh,
        active: false,
        life: 0,
        maxLife: 0.72,
      });
    }
  }

  private spawnIceScuff(wx: number, wz: number, yaw: number): void {
    const s = this.scuffs[this.scuffCursor];
    this.scuffCursor = (this.scuffCursor + 1) % MAX_SCUFFS;
    s.active = true;
    s.maxLife = 0.72;
    s.life = s.maxLife;
    s.mesh.visible = true;
    s.mesh.rotation.y = yaw;
    s.mesh.position.set(wx, ICE_SURFACE_Y + 0.014, wz);
    (s.mesh.material as THREE.MeshBasicMaterial).opacity = 0.55;
  }

  private updateScuffs(dt: number): void {
    for (const s of this.scuffs) {
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = (s.life / s.maxLife) * 0.52;
    }
  }

  private createObstacleVisual(obs: ObstacleEntity): ObstacleVisual {
    if (obs.kind === 'bridge_low') {
      return { group: createLowBridge(this.textures), animPhase: 0 };
    }
    if (obs.kind === 'bridge_pillars') {
      return { group: createHighBridge(this.textures, obs.pillarXs ?? [0]), animPhase: 0 };
    }
    if (obs.kind === 'ice_crack') {
      return { group: createIceCrack(this.textures, obs.width, obs.depth), animPhase: 0 };
    }
    if (obs.kind === 'snowdrift') {
      return { group: createSnowdrift(this.textures, obs.width, obs.depth), animPhase: 0 };
    }

    const palette = AI_SKATER_PALETTES[obs.variant % AI_SKATER_PALETTES.length];
    const rig = createSkaterRig(palette, this.textures, true);
    return { group: rig.group, skaterRig: rig, animPhase: obs.weavePhase };
  }

  private syncDynamicEntities(dt: number): void {
    const dist = this.sim.distance;

    // 1. Sync obstacles placed along the closed Giethoorn canal circuit
    const activeObsIds = new Set<number>();
    for (const obs of this.sim.obstacles) {
      activeObsIds.add(obs.id);
      let vis = this.obstacleVisuals.get(obs.id);
      if (!vis) {
        vis = this.createObstacleVisual(obs);
        this.scene.add(vis.group);
        this.obstacleVisuals.set(obs.id, vis);
      }

      // obs.z < 0 means ahead of the player -> entityS > dist
      const entityS = dist - obs.z;
      sampleLoop(entityS, this.entSample);
      const wx = this.entSample.x + this.entSample.nx * obs.x;
      const wz = this.entSample.z + this.entSample.nz * obs.x;
      vis.group.position.set(wx, ICE_SURFACE_Y, wz);

      if (vis.skaterRig) {
        const headingYaw = this.entSample.yaw + (obs.kind === 'skater_oncoming' ? Math.PI : 0);
        vis.group.rotation.y = headingYaw;
        vis.skaterRig.longShadow.rotation.y = WORLD_SHADOW_YAW - headingYaw;
        vis.animPhase += Math.max(3.5, Math.abs(obs.speed)) * dt * 0.48;
        const weaveLean =
          obs.kind === 'skater_weave'
            ? -Math.cos(this.sim.time * obs.weaveFreq + obs.weavePhase) * 0.24
            : 0;
        animateSkaterRig(vis.skaterRig, vis.animPhase, weaveLean, 0.08, 0, 1);

        // Subtle crystalline ice spray behind nearby AI skaters' blades
        if (dt > 0 && obs.z > -42 && obs.z < 4 && Math.random() < dt * 7.5) {
          this.spawnIceSpray(
            wx - this.entSample.tx * 0.22,
            wz - this.entSample.tz * 0.22,
            this.entSample.tx,
            this.entSample.tz,
            this.entSample.nx,
            this.entSample.nz,
            1,
            1.4,
            1.1,
            0,
          );
        }
      } else {
        vis.group.rotation.y = this.entSample.yaw;
      }
    }
    for (const [id, vis] of this.obstacleVisuals.entries()) {
      if (!activeObsIds.has(id)) {
        this.scene.remove(vis.group);
        this.obstacleVisuals.delete(id);
      }
    }

    // 2. Sync Koek en Zopie mugs along the closed canal loop
    const activeMugIds = new Set<number>();
    for (const mug of this.sim.mugs) {
      if (mug.collected) continue;
      activeMugIds.add(mug.id);
      let vis = this.mugVisuals.get(mug.id);
      if (!vis) {
        vis = createKoekEnZopieMug(this.textures);
        this.scene.add(vis.group);
        this.mugVisuals.set(mug.id, vis);
      }
      const mugS = dist - mug.z;
      sampleLoop(mugS, this.entSample);
      const wx = this.entSample.x + this.entSample.nx * mug.x;
      const wz = this.entSample.z + this.entSample.nz * mug.x;
      vis.group.position.set(wx, ICE_SURFACE_Y, wz);
      vis.mugBody.position.y = 0.78 + Math.sin(mug.bobPhase) * 0.1;
      vis.mugBody.rotation.y = mug.bobPhase * 0.85;

      vis.steamPuffs.forEach((puff, idx) => {
        const cycle = (this.sim.time * 1.15 + idx * 0.33) % 1;
        puff.position.y = 1.12 + cycle * 0.75;
        puff.position.x = Math.sin(this.sim.time * 3 + idx * 2) * 0.09;
        const s = Math.sin(cycle * Math.PI) * 1.15;
        puff.scale.set(s, s, s);
      });
    }
    for (const [id, vis] of this.mugVisuals.entries()) {
      if (!activeMugIds.has(id)) {
        this.scene.remove(vis.group);
        this.mugVisuals.delete(id);
      }
    }
  }

  private spawnIceSpray(
    wx: number,
    wz: number,
    tx: number,
    tz: number,
    nx: number,
    nz: number,
    count: number,
    spreadLat = 2.4,
    upVy = 2.0,
    driftLat = 0,
  ): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      p.active = true;
      const jLat = (Math.random() - 0.5) * 0.3;
      const jBack = (Math.random() - 0.5) * 0.24;
      p.x = wx + nx * jLat - tx * jBack;
      p.y = ICE_SURFACE_Y + 0.04 + Math.random() * 0.12;
      p.z = wz + nz * jLat - tz * jBack;

      const vLat = driftLat + (Math.random() - 0.5) * spreadLat;
      const vBack = 1.6 + Math.random() * 3.4;
      p.vx = nx * vLat - tx * vBack;
      p.vy = 0.45 + Math.random() * upVy;
      p.vz = nz * vLat - tz * vBack;

      p.maxLife = 0.24 + Math.random() * 0.3;
      p.life = p.maxLife;
      p.scale = 0.62 + Math.random() * 0.92;
    }
  }

  private updateParticles(dt: number): void {
    let anyChanged = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyChanged = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vy -= 7.8 * dt;
      p.x += p.vx * dt;
      p.y = Math.max(ICE_SURFACE_Y + 0.03, p.y + p.vy * dt);
      p.z += p.vz * dt;

      const t = p.life / p.maxLife;
      const s = p.scale * t;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(t * 4, t * 5, 0);
      _dummy.scale.set(s, s, s);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (anyChanged) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener('resize', this.handleResize);
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.postPipeline.resize(w, h);
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private handleWindowBlur = (): void => {
    this.keysHeld.clear();
    this.touchInput = { left: false, right: false, duck: false, stridePressed: false };
    this.pendingStridePress = false;
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.keysHeld.clear();
      this.audio.updateGlide(false, 0, 0);
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    this.audio.unlock();

    if ((this.sim.phase === 'title' || this.sim.phase === 'gameover') && (code === 'Enter' || code === 'Space')) {
      if (!e.repeat) this.startGame();
      return;
    }

    if (code === 'KeyM' && !e.repeat) {
      this.audio.toggleMute();
      return;
    }

    if ((code === 'KeyP' || code === 'Escape') && !e.repeat) {
      if (this.sim.phase === 'playing') {
        this.pauseGame();
      } else if (this.sim.phase === 'paused') {
        this.resumeGame();
      }
      return;
    }

    if (
      code === 'KeyR' &&
      !e.repeat &&
      (this.sim.phase === 'playing' || this.sim.phase === 'paused' || this.sim.phase === 'gameover')
    ) {
      this.startGame();
      return;
    }

    if ((code === 'ArrowUp' || code === 'KeyW' || code === 'Space') && !e.repeat) {
      this.pendingStridePress = true;
    }

    this.keysHeld.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keysHeld.delete(e.code);
  };

  public setTouchControl(control: 'left' | 'right' | 'duck', active: boolean): void {
    this.audio.unlock();
    this.touchInput[control] = active;
  }

  public triggerTouchStride(): void {
    this.audio.unlock();
    this.pendingStridePress = true;
  }

  public startGame(startZone: 'village' | 'lake' = 'village'): void {
    this.audio.unlock();
    this.keysHeld.clear();
    this.touchInput = { left: false, right: false, duck: false, stridePressed: false };
    this.pendingStridePress = false;
    startRun(this.sim);
    if (startZone === 'lake') {
      // Enter directly onto open Bovenwijde lake facing Hoofdeiland with lake-appropriate obstacles
      this.sim.distance = Math.round(LOOP_LENGTH * 0.44);
      this.sim.obstacles = [
        {
          id: this.sim.nextEntityId++,
          kind: 'ice_crack',
          x: -4.2,
          baseX: -4.2,
          z: -34,
          width: 6.2,
          depth: 3.0,
          height: 0.35,
          speed: 0,
          weaveAmp: 0,
          weaveFreq: 0,
          weavePhase: 0,
          variant: 0,
          passed: false,
          hit: false,
        },
        {
          id: this.sim.nextEntityId++,
          kind: 'skater_glide',
          x: 5.5,
          baseX: 5.5,
          z: -48,
          width: 0.84,
          depth: 0.84,
          height: 1.72,
          speed: 6.5,
          weaveAmp: 0,
          weaveFreq: 0,
          weavePhase: 0,
          variant: 2,
          passed: false,
          hit: false,
        },
      ];
      this.sim.mugs = [
        { id: this.sim.nextEntityId++, x: 2.2, z: -22, bobPhase: 0.3, collected: false },
        { id: this.sim.nextEntityId++, x: 4.0, z: -29, bobPhase: 1.1, collected: false },
      ];
      this.sim.nextSpawnDist = this.sim.distance + 18;
    }
    document.body.dataset.state = 'playing';
    this.lastReportedPhase = 'playing';
    this.snapCameraToPlayer();
    this.syncDynamicEntities(0);
    this.pushHud(true);
  }

  public pauseGame(): void {
    if (this.sim.phase !== 'playing') return;
    this.sim.phase = 'paused';
    document.body.dataset.state = 'paused';
    this.lastReportedPhase = 'paused';
    this.audio.updateGlide(false, 0, 0);
    this.pushHud(true);
  }

  public resumeGame(): void {
    if (this.sim.phase !== 'paused') return;
    this.sim.phase = 'playing';
    this.keysHeld.clear();
    document.body.dataset.state = 'playing';
    this.lastReportedPhase = 'playing';
    this.lastFrameMs = performance.now();
    this.pushHud(true);
  }

  public returnToTitle(): void {
    this.keysHeld.clear();
    this.sim = createSimulation(this.sim.bestScore);
    this.sim.phase = 'title';
    document.body.dataset.state = 'title';
    this.lastReportedPhase = 'title';
    this.audio.updateGlide(false, 0, 0);
    this.snapCameraToPlayer();
    this.syncDynamicEntities(0);
    this.pushHud(true);
  }

  public toggleMute(): boolean {
    this.audio.unlock();
    return this.audio.toggleMute();
  }

  public isMuted(): boolean {
    return this.audio.isMuted();
  }

  private pushHud(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastHudPushMs < 100 && this.sim.phase === this.lastReportedPhase) {
      return;
    }
    this.lastHudPushMs = now;
    this.lastReportedPhase = this.sim.phase;
    this.onHudUpdate(buildHudSnapshot(this.sim));
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (this.disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (state === gl.UNSIGNALED) {
            this.frameId = window.setTimeout(poll, 6);
          } else {
            if (sync) gl.deleteSync(sync);
            this.frameId = window.setTimeout(this.tick, 80);
          }
        };
        this.frameId = window.setTimeout(poll, 6);
        return;
      }
      this.frameId = window.setTimeout(this.tick, 80);
    } else {
      this.frameId = window.requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastFrameMs) / 1000;
    this.lastFrameMs = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    const input: InputState = {
      left: this.keysHeld.has('ArrowLeft') || this.keysHeld.has('KeyA') || this.touchInput.left,
      right: this.keysHeld.has('ArrowRight') || this.keysHeld.has('KeyD') || this.touchInput.right,
      duck: this.keysHeld.has('ArrowDown') || this.keysHeld.has('KeyS') || this.touchInput.duck,
      stridePressed: this.pendingStridePress,
    };
    this.pendingStridePress = false;

    const prevDistance = this.sim.distance;
    const events = stepSimulation(this.sim, dt, input);
    const deltaDist = this.sim.distance - prevDistance;

    // Sample hero skater's live 3D world position on the closed Giethoorn canal loop
    const p = this.sim.player;
    sampleLoop(this.sim.distance, this.pSample);
    const pwx = this.pSample.x + this.pSample.nx * p.x;
    const pwz = this.pSample.z + this.pSample.nz * p.x;
    const { tx, tz, nx, nz, yaw } = this.pSample;

    // Handle audio + world-space particle juice events
    for (const ev of events) {
      if (ev.type === 'stride_perfect') {
        this.audio.playStride(true, ev.combo ?? 1);
        this.spawnIceSpray(pwx, pwz, tx, tz, nx, nz, 12, 3.2, 2.4, 0);
        this.spawnIceScuff(pwx, pwz, yaw + p.strideSide * 0.22);
      } else if (ev.type === 'stride_normal') {
        this.audio.playStride(false, 1);
        this.spawnIceSpray(pwx, pwz, tx, tz, nx, nz, 6, 2.2, 1.8, 0);
        this.spawnIceScuff(pwx, pwz, yaw + p.strideSide * 0.16);
      } else if (ev.type === 'mug_collect') {
        this.audio.playMugPickup(ev.combo ?? 1);
        const mx = this.pSample.x + nx * (ev.x ?? p.x);
        const mz = this.pSample.z + nz * (ev.x ?? p.x);
        this.spawnIceSpray(mx, mz, tx, tz, nx, nz, 12, 3.8, 3.1, 0);
      } else if (ev.type === 'bridge_duck_bonus') {
        this.audio.playDuckBonus();
      } else if (ev.type === 'lap_complete') {
        this.audio.playLapComplete();
        this.spawnIceSpray(pwx, pwz, tx, tz, nx, nz, 22, 5.0, 3.8, 0);
      } else if (ev.type === 'hit_obstacle') {
        this.audio.playImpact(false);
        this.spawnIceSpray(pwx, pwz, tx, tz, nx, nz, 18, 5.2, 3.6, 0);
      } else if (ev.type === 'wipeout') {
        this.audio.playImpact(true);
        this.spawnIceSpray(pwx, pwz, tx, tz, nx, nz, 26, 6.2, 4.0, 0);
      } else if (ev.type === 'kerb_scrape') {
        this.audio.playKerbScrape(ev.intensity ?? 0.5);
        this.spawnIceSpray(pwx, pwz, tx, tz, nx, nz, 7, 2.4, 2.0, 0);
      } else if (ev.type === 'game_over') {
        document.body.dataset.state = 'gameover';
        writeStoredBestScore(this.sim.bestScore);
        this.pushHud(true);
      }
    }

    // Continuous ice scrape audio
    this.audio.updateGlide(
      this.sim.phase === 'playing' && p.wipeoutTimer === 0,
      p.speed,
      p.vx,
    );

    // Emit fine white ice-spray shavings & scuff trails behind skate blades while carving and striding
    if ((this.sim.phase === 'playing' || this.sim.phase === 'title') && p.wipeoutTimer === 0) {
      const carveMag = Math.abs(p.vx);
      const stridePeak = Math.abs(Math.sin(p.strideAnimPhase));
      if (carveMag > 0.85 || stridePeak > 0.84) {
        const rate = carveMag > 0.85 ? 8 + carveMag * 3.8 : 7.5;
        this.sprayAccum += dt * rate;
        if (this.sprayAccum >= 1) {
          const count = Math.min(6, Math.floor(this.sprayAccum));
          this.sprayAccum -= count;
          const carveSign =
            carveMag > 0.85 ? Math.sign(p.vx) : Math.sign(Math.sin(p.strideAnimPhase));
          const bladeLat = -carveSign * 0.14;
          const driftLat = -carveSign * (0.9 + carveMag * 0.22);
          this.spawnIceSpray(
            pwx + nx * bladeLat - tx * 0.24,
            pwz + nz * bladeLat - tz * 0.24,
            tx,
            tz,
            nx,
            nz,
            count,
            1.8,
            1.45,
            driftLat,
          );
        }
      }
      this.scuffAccum += deltaDist;
      if (this.scuffAccum >= 1.15) {
        this.scuffAccum = 0;
        const skateYaw = yaw - Math.atan2(p.vx, Math.max(6, p.speed));
        const footOff = Math.sin(p.strideAnimPhase) * 0.14;
        this.spawnIceScuff(
          pwx + nx * footOff - tx * 0.28,
          pwz + nz * footOff - tz * 0.28,
          skateYaw,
        );
      }
    }

    // Position & animate hero skater rig along the real Giethoorn canal
    this.playerRig.group.position.set(pwx, ICE_SURFACE_Y, pwz);
    this.playerRig.group.rotation.y = yaw;
    this.playerRig.longShadow.rotation.y = WORLD_SHADOW_YAW - yaw;

    const wipeoutProgress = p.wipeoutTimer > 0 ? 1 - p.wipeoutTimer / 0.55 : 0;
    animateSkaterRig(
      this.playerRig,
      p.strideAnimPhase,
      p.lean,
      p.crouch,
      p.strideKick,
      p.strideSide,
      wipeoutProgress,
    );

    if (p.hitFlashTimer > 0) {
      this.playerRig.jacketMat.emissive.setHex(0xffffff);
      this.playerRig.jacketMat.emissiveIntensity = 0.85;
    } else {
      this.playerRig.jacketMat.emissive.setHex(0x000000);
      this.playerRig.jacketMat.emissiveIntensity = 0;
    }
    this.playerRig.group.visible =
      p.invulnTimer <= 0 || Math.floor(p.invulnTimer * 14) % 2 === 0;

    this.updateSunAndSky(pwx, pwz, tx, tz);
    this.syncDynamicEntities(dt);
    this.updateParticles(dt);
    this.updateScuffs(dt);

    // Smooth cinematic third-person chase camera following the skater around the closed Giethoorn map
    const damp = 1 - Math.exp(-7.5 * dt);
    if (this.sim.phase === 'title') {
      const sway = Math.sin(this.sim.time * 0.42) * 0.9;
      sampleLoop(this.sim.distance - 6.0, this.camSample);
      sampleLoop(this.sim.distance + 24, this.lookSample);
      const tCamX = this.camSample.x + this.camSample.nx * (p.x * 0.5 + sway);
      const tCamY = 3.05 + Math.sin(this.sim.time * 0.6) * 0.18;
      const tCamZ = this.camSample.z + this.camSample.nz * (p.x * 0.5 + sway);

      const tLookX = this.lookSample.x + this.lookSample.nx * (p.x * 0.35);
      const tLookZ = this.lookSample.z + this.lookSample.nz * (p.x * 0.35);

      this.camPos.x += (tCamX - this.camPos.x) * damp;
      this.camPos.y += (tCamY - this.camPos.y) * damp;
      this.camPos.z += (tCamZ - this.camPos.z) * damp;

      this.camLook.x += (tLookX - this.camLook.x) * damp;
      this.camLook.y += (1.55 - this.camLook.y) * damp;
      this.camLook.z += (tLookZ - this.camLook.z) * damp;

      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
    } else {
      // Gently open up the chase camera & FOV when skating out onto wide open Bovenwijde lake
      const lakeWeight = Math.max(0, Math.min(1, (this.pSample.halfWidth - 7.5) / 10.0));
      const backDist = 5.35 + (p.speed - WORLD.BASE_CRUISE_SPEED) * 0.045 + lakeWeight * 1.45;
      const latFollow = 0.70 + lakeWeight * 0.16;
      const lookFollow = 0.42 + lakeWeight * 0.24;

      sampleLoop(this.sim.distance - backDist, this.camSample);
      sampleLoop(this.sim.distance + 21 + lakeWeight * 7, this.lookSample);

      const tCamX = this.camSample.x + this.camSample.nx * (p.x * latFollow);
      const tCamY = 2.82 + lakeWeight * 0.62 - p.crouch * 0.68;
      const tCamZ = this.camSample.z + this.camSample.nz * (p.x * latFollow);

      const tLookX = this.lookSample.x + this.lookSample.nx * (p.x * lookFollow);
      const tLookY = 1.32 + lakeWeight * 0.18 - p.crouch * 0.32;
      const tLookZ = this.lookSample.z + this.lookSample.nz * (p.x * lookFollow);

      const targetRoll = -p.vx * 0.008;
      const targetFov = 57 + Math.max(0, p.speed - WORLD.BASE_CRUISE_SPEED) * 0.82 + lakeWeight * 5.0;

      this.camPos.x += (tCamX - this.camPos.x) * damp;
      this.camPos.y += (tCamY - this.camPos.y) * damp;
      this.camPos.z += (tCamZ - this.camPos.z) * damp;

      this.camLook.x += (tLookX - this.camLook.x) * damp;
      this.camLook.y += (tLookY - this.camLook.y) * damp;
      this.camLook.z += (tLookZ - this.camLook.z) * damp;

      this.camRoll += (targetRoll - this.camRoll) * damp;
      this.camFov += (targetFov - this.camFov) * damp;

      if (Math.abs(this.camera.fov - this.camFov) > 0.05) {
        this.camera.fov = this.camFov;
        this.camera.updateProjectionMatrix();
      }

      const shake = this.sim.trauma * this.sim.trauma;
      const shakeX = shake * (Math.random() - 0.5) * 0.46;
      const shakeY = shake * (Math.random() - 0.5) * 0.36;

      this.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z);
      this.camera.lookAt(this.camLook);
      this.camera.rotation.z += this.camRoll + shake * (Math.random() - 0.5) * 0.06;
    }

    // Use EffectComposer postprocessing on real GPUs; direct render on CPU software WebGL
    if (this.isSoftwareGl) {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.postPipeline.composer.render();
    }
    this.pushHud(false);
    this.scheduleNextFrame();
  };

  public dispose(): void {
    this.disposed = true;
    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.resizeObserver?.disconnect();

    this.audio.dispose();
    this.textures.dispose();
    this.postPipeline.dispose();
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material?.dispose();
        }
      }
    });
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
