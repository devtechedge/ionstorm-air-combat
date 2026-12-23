import * as THREE from "three";
import { mulberry32, TAU } from "@/game/core/math";
import { cloudTexture, hazardTexture } from "../render/materials";
import type { Weather } from "@/game/mission/missions";

type Quality = "high" | "balanced" | "performance";

interface Palette {
  top: number;
  horizon: number;
  sun: number;
  cloud: number;
  cloudAlpha: number;
  hemiSky: number;
  hemiGround: number;
  sunIntensity: number;
  ambient: number;
  fog: number;
  fogDensity: number;
  exposure: number;
}

const PALETTES: Record<Weather, Palette> = {
  clear: {
    top: 0x0a2c66,
    horizon: 0xffb268,
    sun: 0xffe4bc,
    cloud: 0xcfe0f2,
    cloudAlpha: 0.5,
    hemiSky: 0x8fc4ff,
    hemiGround: 0x3a3226,
    sunIntensity: 2.4,
    ambient: 0.55,
    fog: 0x5b86b8,
    fogDensity: 0.000038,
    exposure: 1.05,
  },
  storm: {
    top: 0x081a33,
    horizon: 0x9a6a70,
    sun: 0xffb08a,
    cloud: 0x8ea2bd,
    cloudAlpha: 0.64,
    hemiSky: 0x6f93c4,
    hemiGround: 0x25202c,
    sunIntensity: 1.7,
    ambient: 0.6,
    fog: 0x31435e,
    fogDensity: 0.00006,
    exposure: 1.0,
  },
  ion: {
    top: 0x1a0f4a,
    horizon: 0xc06bff,
    sun: 0xffc4e8,
    cloud: 0xb6a4ec,
    cloudAlpha: 0.56,
    hemiSky: 0x9c7dff,
    hemiGround: 0x241a3a,
    sunIntensity: 1.9,
    ambient: 0.7,
    fog: 0x3a2d78,
    fogDensity: 0.000052,
    exposure: 1.05,
  },
  eclipse: {
    top: 0x140720,
    horizon: 0xff5f6e,
    sun: 0xffc09a,
    cloud: 0x8e7ba6,
    cloudAlpha: 0.6,
    hemiSky: 0x8a6cc4,
    hemiGround: 0x2c1420,
    sunIntensity: 1.8,
    ambient: 0.62,
    fog: 0x371a3a,
    fogDensity: 0.00006,
    exposure: 1.0,
  },
};

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform float uTime;
  uniform float uFlash;
  uniform float uStorm;
  varying vec3 vDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  void main() {
    vec3 d = normalize(vDir);
    float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 col = mix(uHorizon, uTop, pow(h, 0.52));

    // warm horizon band
    float band = pow(1.0 - abs(d.y), 7.0);
    col += uHorizon * band * 0.55;

    // sun disc and layered bloom
    float s = max(dot(d, normalize(uSunDir)), 0.0);
    col += uSunColor * (pow(s, 900.0) * 4.0 + pow(s, 40.0) * 0.35 + pow(s, 5.0) * 0.09);

    // high-altitude cloud streaks, drifting slowly
    float streak = sin(d.x * 14.0 + uTime * 0.015) * sin(d.z * 7.0 + d.x * 3.0 + uTime * 0.008);
    col += uHorizon * smoothstep(0.55, 1.0, streak) * 0.06 * smoothstep(0.04, 0.4, d.y);

    // charged-cirrus rings during ion storms
    float ring = sin(length(d.xz) * 34.0 - uTime * 0.25) * 0.5 + 0.5;
    col += uHorizon * ring * uStorm * 0.05 * smoothstep(-0.1, 0.4, d.y);

    col += vec3(0.82, 0.9, 1.0) * uFlash * 0.75;

    gl_FragColor = vec4(col, 1.0);
  }
`;

const CLOUD_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  uniform float uScale;
  uniform float uMaxSize;
  uniform float uFlash;
  uniform float uDrift;
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    vec3 p = position;
    p.x += uDrift;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float d = max(1.0, -mv.z);
    gl_PointSize = clamp(aSize * (uScale / d), 1.0, uMaxSize);
    vAlpha = aAlpha * smoothstep(70.0, 560.0, d) * smoothstep(32000.0, 15000.0, d);
    vColor = mix(aColor, vec3(0.95, 0.97, 1.0), uFlash * 0.85);
  }
`;

const CLOUD_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uFlash;
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    vec4 t = texture2D(uMap, gl_PointCoord);
    float a = t.a * vAlpha;
    if (a < 0.003) discard;
    gl_FragColor = vec4(vColor * (1.0 + uFlash * 0.9), a);
  }
`;

export class Environment {
  readonly group = new THREE.Group();
  readonly sky: THREE.Mesh;
  readonly clouds: THREE.Points;
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly ambient: THREE.AmbientLight;
  readonly palette: Palette;
  readonly weather: Weather;

  onStrike: ((pos: THREE.Vector3) => void) | null = null;
  strikeInterval = 8.5;

  private skyMat: THREE.ShaderMaterial;
  private cloudMat: THREE.ShaderMaterial;
  private cloudGeo: THREE.BufferGeometry;
  private cloudCount: number;
  private cloudBaseCount: number;
  private bolt: THREE.LineSegments;
  private boltMat: THREE.LineBasicMaterial;
  private boltLife = 0;
  private strikeLight: THREE.PointLight;
  private strikeTimer = 6;
  private flash = 0;
  private rng: () => number;
  private pulse: { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; speed: number; phase: number; base: number }[] = [];
  private spin: { obj: THREE.Object3D; speed: number }[] = [];
  private ionParticles: THREE.Points | null = null;
  private ionMat: THREE.ShaderMaterial | null = null;
  private stormLevel = 0;
  private hubReveal = 0;
  private strikePos = new THREE.Vector3();
  private disposables: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[] = [];

  constructor(scene: THREE.Scene, weather: Weather) {
    this.weather = weather;
    this.palette = PALETTES[weather];
    this.rng = mulberry32(weaponSeed(weather));

    scene.fog = new THREE.FogExp2(this.palette.fog, this.palette.fogDensity);
    scene.background = new THREE.Color(this.palette.top);

    // ---- lighting ----
    this.hemi = new THREE.HemisphereLight(this.palette.hemiSky, this.palette.hemiGround, 1.05);
    scene.add(this.hemi);
    this.ambient = new THREE.AmbientLight(0xffffff, this.palette.ambient);
    scene.add(this.ambient);
    this.sun = new THREE.DirectionalLight(this.palette.sun, this.palette.sunIntensity);
    this.sun.position.set(900, 700, -2600);
    scene.add(this.sun);

    // ---- sky dome ----
    const sunDir = new THREE.Vector3(0.34, 0.2, -1).normalize();
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: {
        uTop: { value: new THREE.Color(this.palette.top) },
        uHorizon: { value: new THREE.Color(this.palette.horizon) },
        uSunColor: { value: new THREE.Color(this.palette.sun) },
        uSunDir: { value: sunDir.clone() },
        uTime: { value: 0 },
        uFlash: { value: 0 },
        uStorm: { value: weather === "ion" || weather === "eclipse" ? 0.75 : 0 },
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const skyGeo = new THREE.SphereGeometry(42000, 40, 20);
    this.sky = new THREE.Mesh(skyGeo, this.skyMat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -1000;
    scene.add(this.sky);
    this.disposables.push(skyGeo, this.skyMat);

    // ---- cloud ocean (single draw call) ----
    const built = this.buildClouds();
    this.cloudGeo = built.geometry;
    this.cloudMat = built.material;
    this.cloudBaseCount = built.count;
    this.cloudCount = built.count;
    this.clouds = new THREE.Points(this.cloudGeo, this.cloudMat);
    this.clouds.frustumCulled = false;
    this.clouds.renderOrder = -5;
    scene.add(this.clouds);
    this.disposables.push(this.cloudGeo, this.cloudMat);

    // ---- lightning bolt ----
    const boltGeo = new THREE.BufferGeometry();
    boltGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(64 * 3), 3));
    boltGeo.setDrawRange(0, 0);
    this.boltMat = new THREE.LineBasicMaterial({
      color: 0xd8ecff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.bolt = new THREE.LineSegments(boltGeo, this.boltMat);
    this.bolt.frustumCulled = false;
    scene.add(this.bolt);
    this.disposables.push(boltGeo, this.boltMat);

    this.strikeLight = new THREE.PointLight(0xbfe4ff, 0, 5200, 1.5);
    scene.add(this.strikeLight);

    if (weather === "ion" || weather === "eclipse") this.buildIonParticles(scene);
    this.strikeTimer = 4 + this.rng() * 5;
  }

  private buildClouds(): {
    geometry: THREE.BufferGeometry;
    material: THREE.ShaderMaterial;
    count: number;
  } {
    const rng = mulberry32(20261220);
    const palette = this.palette;
    const base = new THREE.Color(palette.cloud);

    type Puff = { x: number; y: number; z: number; s: number; a: number; c: THREE.Color };

    const puffs: Puff[] = [];
    const push = (x: number, y: number, z: number, s: number, a: number, tint = 0, warm = 0) => {
      const c = base.clone();
      if (tint !== 0) c.offsetHSL(0, 0, tint);
      if (warm !== 0) c.lerp(new THREE.Color(palette.horizon), warm);
      puffs.push({ x, y, z, s, a, c });
    };

    // Low cloud ocean under the flight lane.
    for (let i = 0; i < 620; i++) {
      const a = rng() * TAU;
      const r = Math.sqrt(rng()) * 15000;
      const x = Math.cos(a) * r;
      const z = -2600 + Math.sin(a) * r;
      const y = 500 + rng() * 1100;
      push(x, y, z, 620 + rng() * 900, 0.34 + rng() * 0.22, (rng() - 0.5) * 0.08, 0.1 + rng() * 0.14);
    }

    // Cumulonimbus towers anchored around the arena.
    const towers: [number, number, number, number][] = [
      [-3600, -1800, 720, 6800],
      [4200, -3600, 860, 7400],
      [-900, -5600, 900, 7900],
      [2800, 1400, 620, 6200],
      [-5200, 2000, 700, 6400],
      [1400, -7800, 820, 7600],
      [0, -3200, 520, 5600],
    ];
    for (const [tx, tz, radius, top] of towers) {
      const n = 46;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const a = rng() * TAU;
        const rr = radius * (0.25 + 0.75 * Math.pow(t, 0.8)) * (0.35 + rng() * 0.65);
        const x = tx + Math.cos(a) * rr;
        const z = tz + Math.sin(a) * rr;
        const y = 1300 + t * (top - 1300);
        const s = 520 + t * 420 + rng() * 340;
        const shade = t < 0.55 ? -0.06 - rng() * 0.06 : -0.02 + rng() * 0.07;
        push(x, y, z, s, 0.5 + rng() * 0.25, shade, t > 0.5 ? 0.16 * (t - 0.5) : 0);
      }
    }

    // High cirrus wisps.
    for (let i = 0; i < 180; i++) {
      const x = (rng() - 0.5) * 16000;
      const z = -2600 + (rng() - 0.5) * 16000;
      const y = 6600 + rng() * 1700;
      push(x, y, z, 900 + rng() * 1200, 0.12 + rng() * 0.12, 0.08 + rng() * 0.06, 0.2);
    }

    // Gentle veil of haze around the trough.
    for (let i = 0; i < 120; i++) {
      const a = rng() * TAU;
      const r = 1800 + rng() * 6000;
      push(Math.cos(a) * r, 2800 + rng() * 2100, -2600 + Math.sin(a) * r, 1300 + rng() * 900, 0.07 + rng() * 0.05, 0.02, 0.18);
    }

    const count = puffs.length;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const alpha = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const p = puffs[i];
      pos[i * 3] = p.x;
      pos[i * 3 + 1] = p.y;
      pos[i * 3 + 2] = p.z;
      col[i * 3] = p.c.r;
      col[i * 3 + 1] = p.c.g;
      col[i * 3 + 2] = p.c.b;
      size[i] = p.s;
      // Storm and eclipse skies read denser.
      const mul = this.weather === "clear" ? 1 : 1.15;
      alpha[i] = Math.min(0.92, p.a * mul * (palette.cloudAlpha / 0.5));
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    geometry.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1));

    const map = cloudTexture(11);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: map },
        uScale: { value: 600 },
        uMaxSize: { value: 720 },
        uFlash: { value: 0 },
        uDrift: { value: 0 },
      },
      vertexShader: CLOUD_VERT,
      fragmentShader: CLOUD_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
      fog: false,
    });
    this.disposables.push(map);
    return { geometry, material, count };
  }

  private buildIonParticles(scene: THREE.Scene): void {
    const rng = mulberry32(777);
    const count = 420;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rng() - 0.5) * 9000;
      pos[i * 3 + 1] = 2600 + rng() * 3600;
      pos[i * 3 + 2] = -2600 + (rng() - 0.5) * 9000;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.ionMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0xc77dff) } },
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying float vTw;
        void main() {
          vec3 p = position;
          p.y += sin(uTime * 0.4 + p.x * 0.01) * 26.0;
          p.x += cos(uTime * 0.3 + p.z * 0.01) * 26.0;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(18.0 * (420.0 / max(1.0, -mv.z)), 1.0, 16.0);
          vTw = 0.5 + 0.5 * sin(uTime * 2.2 + p.x * 0.05 + p.z * 0.03);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vTw;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d) * (0.35 + 0.65 * vTw);
          gl_FragColor = vec4(uColor * 1.4, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.ionParticles = new THREE.Points(geo, this.ionMat);
    this.ionParticles.frustumCulled = false;
    scene.add(this.ionParticles);
    this.disposables.push(geo, this.ionMat);
  }

  /* ------------------------------------------------------------------ */
  /*  Megastructure builders                                             */
  /* ------------------------------------------------------------------ */

  private metal(color: number, rough = 0.55, metal = 0.75): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, flatShading: true });
    this.disposables.push(m);
    return m;
  }

  private glowMat(color: number, intensity = 2.2): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({
      color: 0x05070c,
      emissive: color,
      emissiveIntensity: intensity,
      roughness: 0.4,
      metalness: 0.2,
    });
    this.disposables.push(m);
    return m;
  }

  private trackPulse(mesh: THREE.Mesh, mat: THREE.MeshStandardMaterial, speed: number, phase: number, base: number): void {
    this.pulse.push({ mesh, mat, speed, phase, base });
  }

  buildPlatform(): THREE.Group {
    const g = new THREE.Group();
    const hull = this.metal(0x39434f, 0.5, 0.8);
    const dark = this.metal(0x1d242d, 0.6, 0.7);
    const trim = this.glowMat(0x56e7ff, 2.4);
    const warm = this.glowMat(0xffb45c, 2.6);
    const hazard = new THREE.MeshStandardMaterial({
      map: hazardTexture("#ffb45c", "#111820"),
      roughness: 0.6,
      metalness: 0.4,
    });
    this.disposables.push(hazard);
    (hazard.map as THREE.Texture).repeat.set(8, 1);

    const deck = new THREE.Mesh(new THREE.CylinderGeometry(122, 146, 20, 28, 1), hull);
    deck.position.y = -10;
    g.add(deck);

    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(148, 148, 8, 28, 1, true), hazard);
    skirt.position.y = -22;
    g.add(skirt);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(124, 2.4, 6, 48), trim);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 1.5;
    g.add(rim);

    const tower = new THREE.Mesh(new THREE.CylinderGeometry(30, 46, 86, 8, 1), hull);
    tower.position.y = 43;
    g.add(tower);

    const towerBand = new THREE.Mesh(new THREE.CylinderGeometry(32, 34, 5, 8, 1, true), trim);
    towerBand.position.y = 62;
    g.add(towerBand);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(18, 30, 18, 8), dark);
    cap.position.y = 95;
    g.add(cap);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 4.5, 120, 6), dark);
    mast.position.y = 164;
    g.add(mast);

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(5, 12, 8), warm);
    beacon.position.y = 228;
    g.add(beacon);
    this.trackPulse(beacon, warm, 2.4, 0, 2.6);

    // Landing arms
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(86, 6, 16), dark);
      arm.position.set(Math.cos(a) * 88, 9, Math.sin(a) * 88);
      arm.rotation.y = -a;
      g.add(arm);
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(14, 16, 3, 12), hull);
      pad.position.set(Math.cos(a) * 120, 12, Math.sin(a) * 120);
      g.add(pad);
      const padLight = new THREE.Mesh(new THREE.TorusGeometry(11, 1.2, 5, 16), trim);
      padLight.rotation.x = Math.PI / 2;
      padLight.position.set(Math.cos(a) * 120, 14, Math.sin(a) * 120);
      g.add(padLight);
    }

    // Underside thruster pods
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(18, 24, 40, 10), dark);
      pod.position.set(Math.cos(a) * 64, -40, Math.sin(a) * 64);
      g.add(pod);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(15, 36, 10, 1, true), this.glowMat(0x56e7ff, 1.6));
      flame.position.set(Math.cos(a) * 64, -78, Math.sin(a) * 64);
      flame.rotation.x = Math.PI;
      g.add(flame);
    }

    return g;
  }

  buildHarvester(): THREE.Group {
    const g = new THREE.Group();
    const hull = this.metal(0x2b2338, 0.5, 0.75);
    const dark = this.metal(0x161320, 0.6, 0.6);
    const violet = this.glowMat(0xb06bff, 2.8);
    const magenta = this.glowMat(0xff3d7f, 3.0);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(38, 52, 42, 10), hull);
    base.position.y = -18;
    g.add(base);

    const ribs = new THREE.Mesh(new THREE.TorusGeometry(42, 3, 6, 20), dark);
    ribs.rotation.x = Math.PI / 2;
    ribs.position.y = -20;
    g.add(ribs);

    const tower = new THREE.Mesh(new THREE.CylinderGeometry(13, 24, 92, 8), hull);
    tower.position.y = 46;
    g.add(tower);

    const dome = new THREE.Mesh(new THREE.SphereGeometry(24, 16, 10, 0, TAU, 0, Math.PI / 2), hull);
    dome.position.y = 94;
    g.add(dome);

    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(15, 1), magenta);
    core.position.y = 104;
    g.add(core);
    this.trackPulse(core, magenta, 3.1, 0, 3.0);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(46, 3.2, 8, 28), violet);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 98;
    g.add(ring);
    this.spin.push({ obj: ring, speed: 1.1 });

    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(64, 2, 6, 28), violet);
    ring2.rotation.x = Math.PI / 2;
    ring2.position.y = 112;
    g.add(ring2);
    this.spin.push({ obj: ring2, speed: -0.7 });

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU;
      const rod = new THREE.Mesh(new THREE.ConeGeometry(3, 40, 5), dark);
      rod.position.set(Math.cos(a) * 26, 122, Math.sin(a) * 26);
      g.add(rod);
    }

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(3, 5, 900, 6, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xc77dff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    beam.position.y = 560;
    g.add(beam);

    return g;
  }

  buildRig(): THREE.Group {
    const g = new THREE.Group();
    const hull = this.metal(0x2e2a3a, 0.55, 0.75);
    const dark = this.metal(0x16141f, 0.65, 0.6);
    const violet = this.glowMat(0x9a6bff, 2.0);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(190, 22, 10, 36), hull);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -40;
    g.add(ring);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(58, 74, 46, 12), hull);
    hub.position.y = -16;
    g.add(hub);

    const core = new THREE.Mesh(new THREE.CylinderGeometry(20, 20, 110, 10), dark);
    core.position.y = 30;
    g.add(core);

    const coreGlow = new THREE.Mesh(new THREE.CylinderGeometry(21, 21, 8, 12, 1, true), violet);
    coreGlow.position.y = 70;
    g.add(coreGlow);

    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.5;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(160, 10, 26), hull);
      arm.position.set(Math.cos(a) * 108, -38, Math.sin(a) * 108);
      arm.rotation.y = -a;
      g.add(arm);
      const brace = new THREE.Mesh(new THREE.BoxGeometry(8, 62, 8), dark);
      brace.position.set(Math.cos(a) * 64, -8, Math.sin(a) * 64);
      g.add(brace);
    }

    // Cooling stacks
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.2;
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(10, 14, 72, 6), dark);
      stack.position.set(Math.cos(a) * 152, 4, Math.sin(a) * 152);
      g.add(stack);
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 4, 6), violet);
      tip.position.set(Math.cos(a) * 152, 42, Math.sin(a) * 152);
      g.add(tip);
    }
    return g;
  }

  buildTether(): THREE.Group {
    const g = new THREE.Group();
    const hull = this.metal(0x2c3140, 0.5, 0.85);
    const dark = this.metal(0x141824, 0.6, 0.7);
    const warm = this.glowMat(0xffb45c, 2.0);
    const red = this.glowMat(0xff4f6d, 2.6);

    const baseDeck = new THREE.Mesh(new THREE.CylinderGeometry(120, 150, 26, 24), hull);
    baseDeck.position.y = -40;
    g.add(baseDeck);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(46, 70, 70, 12), dark);
    collar.position.y = 8;
    g.add(collar);

    const cableMat = this.metal(0x5a6478, 0.35, 0.9);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(14, 18, 42000, 8, 1, true), cableMat);
    cable.position.y = 21000 + 40;
    g.add(cable);

    for (let i = 0; i < 16; i++) {
      const y = 220 + i * 880 + (i > 8 ? i * 240 : 0);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(26 + (i % 3) * 6, 4, 6, 20), dark);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      g.add(ring);
      if (i % 4 === 1) {
        const light = new THREE.Mesh(new THREE.TorusGeometry(34, 1.6, 4, 20), warm);
        light.rotation.x = Math.PI / 2;
        light.position.y = y;
        g.add(light);
      }
    }

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU;
      const buttress = new THREE.Mesh(new THREE.BoxGeometry(26, 120, 30), hull);
      buttress.position.set(Math.cos(a) * 104, 12, Math.sin(a) * 104);
      buttress.rotation.y = -a;
      g.add(buttress);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(4.5, 10, 8), red);
      tip.position.set(Math.cos(a) * 104, 76, Math.sin(a) * 104);
      g.add(tip);
      this.trackPulse(tip, red, 2.8, i * 0.8, 2.6);
    }

    // Counterweight ring far above
    const farRing = new THREE.Mesh(new THREE.TorusGeometry(180, 18, 8, 32), dark);
    farRing.rotation.x = Math.PI / 2;
    farRing.position.y = 7400;
    g.add(farRing);

    return g;
  }

  buildAllyMarker(): THREE.Sprite {
    // (allies are rendered as aircraft meshes; this is only a fallback beam)
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 8;
    const g = c.getContext("2d")!;
    g.fillStyle = "#5ef2a0";
    g.fillRect(0, 0, 64, 8);
    const tex = new THREE.CanvasTexture(c);
    this.disposables.push(tex);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.disposables.push(mat);
    return new THREE.Sprite(mat);
  }

  /* ------------------------------------------------------------------ */
  /*  Weather dynamics                                                   */
  /* ------------------------------------------------------------------ */

  /** Boss phase escalation: lightning tempo and storm tint rise with phase. */
  setStormLevel(level: number): void {
    this.stormLevel = level;
    if (this.skyMat.uniforms.uStorm) this.skyMat.uniforms.uStorm.value = 0.6 + level * 0.35;
    this.strikeInterval = Math.max(2.8, 8.5 - level * 2.4);
  }

  setQuality(q: Quality): void {
    const ratio = q === "high" ? 1 : q === "balanced" ? 0.82 : 0.58;
    this.cloudCount = Math.max(80, Math.floor(this.cloudBaseCount * ratio));
    this.cloudGeo.setDrawRange(0, this.cloudCount);
    this.cloudMat.uniforms.uMaxSize.value = q === "high" ? 900 : q === "balanced" ? 720 : 520;
  }

  /** Triggers a visual lightning strike; calls `onStrike` with the ground point. */
  strike(at: THREE.Vector3): void {
    const arr = this.bolt.geometry.getAttribute("position") as THREE.BufferAttribute;
    const segs = 26;
    let x = at.x + (this.rng() - 0.5) * 400;
    let z = at.z + (this.rng() - 0.5) * 400;
    const top = at.y + 2600;
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const y0 = top + (at.y - top) * t0;
      const y1 = top + (at.y - top) * t1;
      const nx = at.x + (this.rng() - 0.5) * 260 * (1 - t0 * 0.6);
      const nz = at.z + (this.rng() - 0.5) * 260 * (1 - t0 * 0.6);
      arr.setXYZ(i * 2, x, y0, z);
      arr.setXYZ(i * 2 + 1, nx, y1, nz);
      x = nx + (this.rng() - 0.5) * 180;
      z = nz + (this.rng() - 0.5) * 180;
    }
    arr.needsUpdate = true;
    this.bolt.geometry.setDrawRange(0, segs * 2);
    // Branch
    arr.setXYZ(52, at.x, at.y + 1500, at.z);
    arr.setXYZ(53, at.x + 320, at.y + 900, at.z - 180);
    arr.setXYZ(54, at.x, at.y + 1400, at.z);
    arr.setXYZ(55, at.x - 280, at.y + 760, at.z + 220);
    arr.needsUpdate = true;
    this.bolt.geometry.setDrawRange(0, 56);
    this.boltLife = 0.18;
    this.flash = 1;
    this.strikePos.copy(at);
    this.strikeLight.position.set(at.x, at.y + 260, at.z);
    this.strikeLight.intensity = 26000;
    this.onStrike?.(this.strikePos);
  }

  update(dt: number, time: number, camera: THREE.PerspectiveCamera, focus: THREE.Vector3, viewportHeight: number): void {
    // Sky follows the camera so the horizon never slides.
    this.sky.position.copy(camera.position);

    // Cloud point size scale depends on viewport height and FOV.
    const fov = (camera.fov * Math.PI) / 180;
    this.cloudMat.uniforms.uScale.value = viewportHeight / (2 * Math.tan(fov / 2));
    this.cloudMat.uniforms.uDrift.value = Math.sin(time * 0.02) * 60 + this.stormLevel * 40;

    // Lightning flash decay.
    this.flash = Math.max(0, this.flash - dt * 5.5);
    if (this.boltLife > 0) {
      this.boltLife -= dt;
      this.boltMat.opacity = Math.max(0, this.boltLife / 0.18);
    } else {
      this.boltMat.opacity = 0;
      this.bolt.geometry.setDrawRange(0, 0);
    }
    this.strikeLight.intensity *= Math.max(0, 1 - dt * 9);

    const flash = this.flash;
    this.skyMat.uniforms.uTime.value = time;
    this.skyMat.uniforms.uFlash.value = flash;
    this.cloudMat.uniforms.uFlash.value = flash;
    if (this.ionMat) this.ionMat.uniforms.uTime.value = time;

    // Sun and fill track the flash a little.
    this.sun.intensity = this.palette.sunIntensity + flash * 3.2;
    this.hemi.intensity = 1.05 + flash * 1.4;

    // Animated emissives.
    for (const p of this.pulse) {
      const v = p.base * (0.55 + 0.45 * Math.sin(time * p.speed + p.phase));
      p.mat.emissiveIntensity = v + flash * 1.5;
    }
    for (const s of this.spin) s.obj.rotation.z = time * s.speed;

    // Automatic strikes inside storm cells.
    if (this.weather !== "clear") {
      this.strikeTimer -= dt;
      if (this.strikeTimer <= 0) {
        this.strikeTimer = this.strikeInterval * (0.65 + this.rng() * 0.7);
        const a = this.rng() * TAU;
        const r = 500 + this.rng() * 2200;
        const at = new THREE.Vector3(
          focus.x + Math.cos(a) * r,
          Math.max(1200, focus.y - 1500 - this.rng() * 900),
          focus.z + Math.sin(a) * r,
        );
        this.strike(at);
      }
    }
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.group);
    scene.remove(this.sky);
    scene.remove(this.clouds);
    scene.remove(this.bolt);
    scene.remove(this.strikeLight);
    scene.remove(this.hemi);
    scene.remove(this.ambient);
    scene.remove(this.sun);
    if (this.ionParticles) scene.remove(this.ionParticles);
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
  }
}

function weaponSeed(weather: Weather): number {
  switch (weather) {
    case "clear":
      return 11;
    case "storm":
      return 23;
    case "ion":
      return 37;
    case "eclipse":
      return 53;
  }
}
