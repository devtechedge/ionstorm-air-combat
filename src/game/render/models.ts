import * as THREE from "three";
import { VX9, ENEMY_DEFS } from "@/game/data/aircraft";
import { TAU } from "@/game/core/math";
import { mfdTexture } from "./materials";

/* ------------------------------------------------------------------ */
/*  Geometry helpers                                                    */
/* ------------------------------------------------------------------ */

/** Planform slab: points are [x, z] in aircraft space, extruded in Y. */
function wingGeo(points: [number, number][], thickness: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  points.forEach(([x, z], i) => {
    if (i === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  });
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, steps: 1 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -thickness / 2, 0);
  geo.computeVertexNormals();
  return geo;
}

/** Symmetric wing: mirrors the positive-X planform to the left side. */
function addWings(
  add: AddFn,
  mat: THREE.Material,
  points: [number, number][],
  thickness: number,
  y = 0,
): void {
  add(wingGeo(points, thickness), mat, 0, y, 0);
  add(
    wingGeo(
      points.map(([x, z]) => [-x, z]),
      thickness,
    ),
    mat,
    0,
    y,
    0,
  );
}

/** Vertical surface: points are [z, y] in aircraft space, extruded in X. */
function finGeo(points: [number, number][], thickness: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  points.forEach(([z, y], i) => {
    if (i === 0) shape.moveTo(z, y);
    else shape.lineTo(z, y);
  });
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, steps: 1 });
  geo.rotateY(-Math.PI / 2);
  geo.translate(thickness / 2, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

/** Cone with apex pointing +Z (aft), base at local z = 0. */
function flameGeo(radius: number, length: number, seg = 8): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(radius, length, seg, 1, true);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0, length / 2);
  return geo;
}

/** Cone with apex pointing -Z (nose), base at local z = 0. */
function noseGeo(radius: number, length: number, seg = 8): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(radius, length, seg, 1, false);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -length / 2);
  return geo;
}

/** Cylinder aligned to the Z axis (axis length along Z). */
function tubeGeo(rBack: number, rFront: number, length: number, seg = 10, open = false): THREE.BufferGeometry {
  // Cylinder top (+Y) becomes +Z (aft) after rotateX(PI/2).
  const geo = new THREE.CylinderGeometry(rBack, rFront, length, seg, 1, open);
  geo.rotateX(Math.PI / 2);
  return geo;
}

type AddFn = (
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x?: number,
  y?: number,
  z?: number,
  rx?: number,
  ry?: number,
  rz?: number,
) => THREE.Mesh;

type Kind = "player" | "ally" | "scout" | "interceptor" | "lance" | "shield" | "phantom" | "guardian" | "boss" | "pod";

interface Palette {
  body: number;
  accent: number;
  emissive: number;
}

function paletteFor(kind: Kind): Palette {
  if (kind === "player") return { body: VX9.body, accent: VX9.accent, emissive: VX9.emissive };
  if (kind === "ally") return { body: 0x263c34, accent: 0x5ef2a0, emissive: 0x2fe08a };
  if (kind === "pod") return { body: 0x3a1724, accent: 0xff4d7a, emissive: 0xff2f6a };
  const d = ENEMY_DEFS[kind];
  return { body: d.body, accent: d.accent, emissive: d.emissive };
}

export interface VisualState {
  throttle?: number;
  afterburner?: boolean;
  cloak?: number;
  shieldFrac?: number;
  coreShield?: number;
}

/**
 * Procedural aircraft visual shared by the player and every hostile archetype.
 * Geometry is built once per instance with shared per-instance materials so
 * hit flashes, engine glow and phantom cloaking stay local to the aircraft.
 */
export class AircraftVisual {
  readonly group = new THREE.Group();
  readonly kind: Kind;
  readonly palette: Palette;
  flames: { mesh: THREE.Mesh; base: number }[] = [];
  shieldDome: THREE.Mesh | null = null;
  coreShield: THREE.Mesh | null = null;
  core: THREE.Mesh | null = null;
  rings: { mesh: THREE.Mesh; speed: number }[] = [];
  cloakShell: THREE.Mesh | null = null;
  canopyMesh: THREE.Mesh | null = null;
  hitFlash = 0;
  private mats: THREE.MeshStandardMaterial[] = [];
  private matBase = new Map<THREE.MeshStandardMaterial, number>();
  private flameMat: THREE.MeshBasicMaterial;
  private glowFlames: THREE.MeshBasicMaterial[] = [];
  private time = 0;

  constructor(kind: Kind) {
    this.kind = kind;
    this.palette = paletteFor(kind);
    const pal = this.palette;

    const mkMat = (
      color: number,
      rough: number,
      metal: number,
      emissive = 0x000000,
      emissiveIntensity = 0,
      extra: Partial<THREE.MeshStandardMaterialParameters> = {},
    ): THREE.MeshStandardMaterial => {
      const m = new THREE.MeshStandardMaterial({
        color,
        roughness: rough,
        metalness: metal,
        flatShading: true,
        emissive,
        emissiveIntensity,
        ...extra,
      });
      this.mats.push(m);
      this.matBase.set(m, emissiveIntensity);
      return m;
    };

    const hull = mkMat(pal.body, 0.46, 0.72, 0xffffff, 0);
    const hullLight = mkMat(new THREE.Color(pal.body).offsetHSL(0, 0, 0.09).getHex(), 0.42, 0.7, 0xffffff, 0);
    const dark = mkMat(0x14181f, 0.58, 0.68, 0xffffff, 0);
    const glow = mkMat(0x070a10, 0.35, 0.4, pal.accent, 2.2);
    const glow2 = mkMat(0x070a10, 0.35, 0.4, pal.emissive, 2.8);
    const glass = mkMat(0x0b2030, 0.08, 0.92, 0x0a3040, 0.35);

    this.flameMat = new THREE.MeshBasicMaterial({
      color: pal.accent,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.glowFlames.push(this.flameMat);

    const add: AddFn = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx, ry, rz);
      this.group.add(mesh);
      return mesh;
    };

    const addFlame = (r: number, len: number, x: number, y: number, z: number, mat: THREE.MeshBasicMaterial = this.flameMat) => {
      const mesh = add(flameGeo(r, len), mat, x, y, z);
      this.flames.push({ mesh, base: len });
      return mesh;
    };

    switch (kind) {
      case "player":
      case "ally":
        this.buildPlayer(add, hull, hullLight, dark, glow, glass, addFlame);
        break;
      case "scout":
        this.buildScout(add, hull, dark, glow, glow2, addFlame);
        break;
      case "interceptor":
        this.buildInterceptor(add, hull, hullLight, dark, glow, glass, addFlame);
        break;
      case "lance":
        this.buildLance(add, hull, dark, glow, glow2, addFlame);
        break;
      case "shield":
        this.buildShield(add, hull, hullLight, dark, glow, addFlame);
        break;
      case "phantom":
        this.buildPhantom(add, hull, dark, glow, glass, addFlame);
        break;
      case "guardian":
        this.buildGuardian(add, hull, dark, glow, glow2, glass, addFlame);
        break;
      case "pod":
        this.buildPod(add, hull, dark, glow, glow2, addFlame);
        break;
      case "boss":
        this.buildBoss(add, hull, hullLight, dark, glow, glow2, glass, addFlame);
        break;
    }
  }

  /* -------------------------- player -------------------------- */
  private buildPlayer(
    add: AddFn,
    hull: THREE.MeshStandardMaterial,
    hullLight: THREE.MeshStandardMaterial,
    dark: THREE.MeshStandardMaterial,
    glow: THREE.MeshStandardMaterial,
    glass: THREE.MeshStandardMaterial,
    addFlame: (r: number, len: number, x: number, y: number, z: number) => void,
  ): void {
    // fuselage
    const mid = add(tubeGeo(1.0, 0.92, 5.4, 12), hull, 0, 0, 0.1);
    mid.scale.set(1.22, 0.8, 1);
    const fwd = add(tubeGeo(0.92, 0.7, 3.6, 10), hull, 0, -0.02, -4.3);
    fwd.scale.set(1.12, 0.8, 1);
    add(noseGeo(0.7, 4.2, 10), hullLight, 0, -0.04, -6.05).scale.set(1.08, 0.78, 1);
    add(noseGeo(0.3, 1.3, 8), dark, 0, -0.05, -10.15).scale.set(1.05, 0.8, 1);
    add(new THREE.BoxGeometry(0.72, 0.34, 6.2), hullLight, 0, 0.62, 0.7);
    add(new THREE.BoxGeometry(0.5, 0.16, 2.4), dark, 0, 0.8, -0.4);

    // canopy
    const canopy = add(new THREE.SphereGeometry(0.52, 14, 10), glass, 0, 0.48, -3.35);
    canopy.scale.set(0.86, 0.72, 2.35);
    this.canopyMesh = canopy;

    // swept variable-geometry wings
    addWings(add, hull, [[0.95, -2.0], [6.5, 2.0], [6.5, 3.05], [0.95, 4.35]], 0.15, 0.05);
    addWings(add, hullLight, [[0.95, -1.4], [3.6, 0.75], [3.6, 1.05], [0.95, 0.1]], 0.2, 0.1);
    // wingtip rails
    for (const s of [-1, 1]) {
      add(tubeGeo(0.13, 0.13, 3.3, 6), dark, s * 6.62, 0.02, 2.35);
      add(noseGeo(0.13, 0.7, 6), glow, s * 6.62, 0.02, 0.7);
      add(new THREE.BoxGeometry(0.05, 0.09, 1.6), glow, s * 6.5, 0.12, 2.9);
    }

    // tailplanes + canted twin fins
    addWings(add, hull, [[0.85, 5.4], [3.25, 6.55], [3.25, 7.15], [0.85, 7.55]], 0.12, 0.08);
    for (const s of [-1, 1]) {
      add(finGeo([[5.0, 0.55], [7.9, 2.95], [8.55, 2.95], [7.55, 0.55]], 0.1), hull, s * 1.05, 0, 0, 0, 0, -s * 0.3);
      add(finGeo([[7.45, 2.75], [8.4, 2.75], [8.5, 2.95], [7.6, 2.95]], 0.11), glow, s * 1.05, 0, 0, 0, 0, -s * 0.3);
    }

    // intake trunks
    for (const s of [-1, 1]) {
      add(new THREE.BoxGeometry(0.5, 0.58, 2.7), dark, s * 1.18, -0.13, -1.0, 0, 0, 0);
      add(new THREE.BoxGeometry(0.54, 0.08, 2.4), glow, s * 1.18, 0.17, -1.0);
    }

    // twin engines
    for (const s of [-1, 1]) {
      add(tubeGeo(0.58, 0.5, 4.8, 10), hull, s * 0.82, 0.02, 5.25);
      add(tubeGeo(0.61, 0.58, 1.0, 10), dark, s * 0.82, 0.02, 7.7);
      add(tubeGeo(0.47, 0.47, 0.16, 10, true), glow, s * 0.82, 0.02, 8.2);
      addFlame(0.36, 2.8, s * 0.82, 0.02, 8.18);
    }
    // fuselage stripes
    for (const s of [-1, 1]) {
      add(new THREE.BoxGeometry(0.05, 0.06, 4.4), glow, s * 1.24, 0.32, 0.2);
    }
    // underwing missiles
    for (const s of [-1, 1]) {
      add(tubeGeo(0.13, 0.13, 2.5, 6), dark, s * 2.55, -0.34, 1.7);
      add(noseGeo(0.13, 0.6, 6), glow, s * 2.55, -0.34, 0.45);
    }
  }

  /* -------------------------- scout -------------------------- */
  private buildScout(
    add: AddFn,
    hull: THREE.MeshStandardMaterial,
    dark: THREE.MeshStandardMaterial,
    glow: THREE.MeshStandardMaterial,
    glow2: THREE.MeshStandardMaterial,
    addFlame: (r: number, len: number, x: number, y: number, z: number) => void,
  ): void {
    const body = add(new THREE.SphereGeometry(0.95, 6, 5), hull, 0, 0, 0);
    body.scale.set(0.95, 0.6, 3.5);
    add(noseGeo(0.52, 2.8, 6), hull, 0, 0, -2.9).scale.set(1, 0.72, 1);
    add(new THREE.SphereGeometry(0.26, 8, 6), glow2, 0, 0.12, -2.2);
    addWings(add, hull, [[0.35, -0.7], [3.8, 1.5], [3.8, 2.15], [0.35, 2.6]], 0.1, 0);
    for (const s of [-1, 1]) {
      add(new THREE.BoxGeometry(0.08, 0.5, 1.6), hull, s * 3.6, 0.24, 1.85, 0, 0, -s * 0.3);
      add(new THREE.BoxGeometry(1.6, 0.05, 0.12), glow, s * 1.9, 0.2, 1.5, 0, 0, -s * 0.12);
    }
    add(tubeGeo(0.48, 0.42, 1.6, 8), dark, 0, 0, 3.2);
    add(tubeGeo(0.38, 0.38, 0.14, 8, true), glow, 0, 0, 4.0);
    addFlame(0.32, 1.9, 0, 0, 3.98);
  }

  /* -------------------------- interceptor -------------------------- */
  private buildInterceptor(
    add: AddFn,
    hull: THREE.MeshStandardMaterial,
    hullLight: THREE.MeshStandardMaterial,
    dark: THREE.MeshStandardMaterial,
    glow: THREE.MeshStandardMaterial,
    glass: THREE.MeshStandardMaterial,
    addFlame: (r: number, len: number, x: number, y: number, z: number) => void,
  ): void {
    add(noseGeo(0.55, 3.8, 8), hullLight, 0, -0.02, -4.4).scale.set(1.08, 0.72, 1);
    const mid = add(tubeGeo(0.88, 0.72, 4.6, 10), hull, 0, 0, -1.8);
    mid.scale.set(1.18, 0.74, 1);
    const rear = add(tubeGeo(0.82, 0.88, 4.8, 10), hull, 0, 0, 2.6);
    rear.scale.set(1.2, 0.78, 1);
    const canopy = add(new THREE.SphereGeometry(0.42, 12, 8), glass, 0, 0.44, -3.1);
    canopy.scale.set(0.82, 0.7, 2.1);
    // forward-swept wings
    addWings(add, hull, [[0.7, 0.2], [5.5, -2.7], [5.5, -1.7], [0.7, 3.3]], 0.13, 0.04);
    addWings(add, hullLight, [[0.7, 1.2], [3.4, -0.2], [3.4, 0.2], [0.7, 2.2]], 0.17, 0.08);
    for (const s of [-1, 1]) {
      // wingtip fins point forward on the forward-swept wing
      add(finGeo([[-2.9, 0.1], [-1.9, 0.1], [-1.3, 1.25], [-1.85, 1.25]], 0.08), hull, s * 5.45, 0, 0, 0, 0, -s * 0.22);
      add(tubeGeo(0.12, 0.12, 2.7, 6), dark, s * 5.5, -0.05, -2.1);
      add(new THREE.BoxGeometry(0.06, 0.08, 2.0), glow, s * 4.1, 0.16, -0.9, 0, s * 0.45, 0);
    }
    for (const s of [-1, 1]) {
      addNacelleLike(add, hull, dark, glow, s * 0.72, 0, 5.0, 0.48, 4.2, addFlame);
      add(finGeo([[4.3, 0.5], [6.4, 2.3], [6.95, 2.3], [6.3, 0.5]], 0.09), hull, s * 0.86, 0, 0, 0, 0, -s * 0.3);
    }
  }

  /* -------------------------- lance -------------------------- */
  private buildLance(
    add: AddFn,
    hull: THREE.MeshStandardMaterial,
    dark: THREE.MeshStandardMaterial,
    glow: THREE.MeshStandardMaterial,
    glow2: THREE.MeshStandardMaterial,
    addFlame: (r: number, len: number, x: number, y: number, z: number) => void,
  ): void {
    const body = add(tubeGeo(0.72, 0.55, 9.0, 8), hull, 0, 0.1, -1.0);
    body.scale.set(1.3, 0.66, 1);
    add(noseGeo(0.5, 5.6, 8), hull, 0, 0.1, -5.5).scale.set(1.1, 0.62, 1);
    // long spinal rail cannon
    add(new THREE.BoxGeometry(0.46, 0.34, 11.5), dark, 0, -0.52, -1.4);
    const barrel = add(tubeGeo(0.15, 0.15, 5.2, 6), dark, 0, -0.52, -9.4);
    barrel.scale.set(1, 1, 1);
    for (let i = 0; i < 4; i++) {
      const ring = add(new THREE.TorusGeometry(0.26, 0.075, 6, 14), glow, 0, -0.52, -6.2 - i * 1.25);
      ring.scale.set(1, 0.8, 1);
    }
    add(new THREE.BoxGeometry(0.5, 0.4, 1.6), glow2, 0, -0.2, -5.2);
    // stubby rear wings
    addWings(add, hull, [[0.75, 1.6], [3.7, 3.9], [3.7, 4.8], [0.75, 5.3]], 0.15, 0.06);
    for (const s of [-1, 1]) {
      add(finGeo([[4.2, 0.4], [6.2, 2.5], [6.8, 2.5], [6.2, 0.4]], 0.09), hull, s * 1.0, 0.05, 0, 0, 0, -s * 0.32);
      add(tubeGeo(0.12, 0.12, 2.2, 6), glow, s * 3.7, 0.05, 4.3);
    }
    add(tubeGeo(0.64, 0.56, 1.8, 10), dark, 0, 0.1, 4.4);
    add(tubeGeo(0.5, 0.5, 0.16, 10, true), glow, 0, 0.1, 5.3);
    addFlame(0.4, 2.5, 0, 0.1, 5.28);
  }

  /* -------------------------- shield (Bulwark) -------------------------- */
  private buildShield(
    add: AddFn,
    hull: THREE.MeshStandardMaterial,
    hullLight: THREE.MeshStandardMaterial,
    dark: THREE.MeshStandardMaterial,
    glow: THREE.MeshStandardMaterial,
    addFlame: (r: number, len: number, x: number, y: number, z: number) => void,
  ): void {
    add(new THREE.BoxGeometry(2.1, 1.15, 6.2), hull, 0, 0, 0.1);
    add(new THREE.BoxGeometry(1.55, 0.86, 2.4), hullLight, 0, -0.02, -4.0);
    add(noseGeo(0.8, 1.6, 4), dark, 0, -0.02, -5.2, 0, Math.PI / 4).scale.set(1.0, 0.62, 1);
    addWings(add, hull, [[0.95, -1.6], [5.2, 1.4], [5.2, 3.2], [0.95, 4.1]], 0.34, -0.05);
    addWings(add, hullLight, [[1.2, 0.0], [4.0, 1.55], [4.0, 2.05], [1.2, 0.8]], 0.4, 0.06);
    // armored shoulder blocks
    for (const s of [-1, 1]) {
      add(new THREE.BoxGeometry(0.85, 0.85, 3.0), dark, s * 1.35, 0.3, 0.3);
      add(new THREE.BoxGeometry(0.08, 0.55, 3.2), glow, s * 1.79, 0.3, 0.3);
      add(new THREE.BoxGeometry(0.9, 0.2, 3.2), hullLight, s * 3.2, 0.1, 2.1, 0, 0, -s * 0.08);
      addNacelleLike(add, hull, dark, glow, s * 1.55, -0.05, 4.2, 0.52, 3.4, addFlame);
    }
    add(finGeo([[3.6, 0.45], [5.6, 2.3], [6.15, 2.3], [5.5, 0.45]], 0.12), hull, 0, 0.35, 0);
    add(tubeGeo(0.09, 0.09, 1.2, 6), glow, 0, 1.3, 5.2);

    // Front deflector dome (GLOBE), visible while shields hold.
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(4.6, 20, 10, 0, TAU, 0, Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0x5b9bff,
        transparent: true,
        opacity: 0.18,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        wireframe: false,
      }),
    );
    dome.rotation.x = -Math.PI / 2;
    dome.position.set(0, 0, -1.6);
    dome.scale.set(1, 1, 0.72);
    this.group.add(dome);
    this.shieldDome = dome;
  }

  /* -------------------------- phantom -------------------------- */
  private buildPhantom(
    add: AddFn,
    hull: THREE.MeshStandardMaterial,
    dark: THREE.MeshStandardMaterial,
    glow: THREE.MeshStandardMaterial,
    glass: THREE.MeshStandardMaterial,
    addFlame: (r: number, len: number, x: number, y: number, z: number) => void,
  ): void {
    // facets: 4-sided cone flattened into a stealth dart
    const body = add(noseGeo(1.15, 8.4, 4), hull, 0, 0, -4.4, 0, Math.PI / 4);
    body.scale.set(1.15, 0.5, 1);
    const aft = add(tubeGeo(1.0, 0.92, 3.6, 4), hull, 0, 0, 1.7, 0, Math.PI / 4);
    aft.scale.set(1.15, 0.5, 1);
    addWings(add, hull, [[0.8, -0.2], [4.7, 2.5], [4.7, 3.45], [0.8, 4.3]], 0.08, 0.02);
    addWings(add, dark, [[0.8, 0.6], [3.1, 2.5], [3.1, 2.85], [0.8, 1.6]], 0.11, 0.09);
    // sensor slit
    add(new THREE.BoxGeometry(0.85, 0.08, 0.12), glow, 0, 0.14, -3.2);
    const canopy = add(new THREE.SphereGeometry(0.36, 10, 8), glass, 0, 0.36, -2.4);
    canopy.scale.set(0.84, 0.55, 2.0);
    for (const s of [-1, 1]) {
      add(finGeo([[2.4, 0.3], [4.7, 2.0], [5.3, 2.0], [4.6, 0.3]], 0.08), hull, s * 1.05, 0, 0, 0, 0, -s * 0.42);
      add(new THREE.BoxGeometry(0.08, 0.06, 1.4), glow, s * 3.3, 0.06, 2.75, 0, -s * 0.55, 0);
      add(tubeGeo(0.42, 0.36, 3.4, 8), dark, s * 0.72, 0, 4.9);
      add(tubeGeo(0.33, 0.33, 0.14, 8, true), glow, s * 0.72, 0, 6.6);
      addFlame(0.27, 2.1, s * 0.72, 0, 6.58);
    }

    // Cloak distortion shell
    const shell = new THREE.Mesh(
      new THREE.OctahedronGeometry(6.2, 1),
      new THREE.MeshBasicMaterial({
        color: 0x5ef2c4,
        transparent: true,
        opacity: 0,
        wireframe: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    shell.scale.set(1.05, 0.42, 1.45);
    shell.position.set(0, 0, 0.6);
    this.group.add(shell);
    this.cloakShell = shell;
  }

  /* -------------------------- guardian -------------------------- */
  private buildGuardian(
    add: AddFn,
    hull: THREE.MeshStandardMaterial,
    dark: THREE.MeshStandardMaterial,
    glow: THREE.MeshStandardMaterial,
    glow2: THREE.MeshStandardMaterial,
    glass: THREE.MeshStandardMaterial,
    addFlame: (r: number, len: number, x: number, y: number, z: number) => void,
  ): void {
    add(new THREE.BoxGeometry(2.6, 1.3, 8.0), hull, 0, 0, 0.6);
    add(new THREE.BoxGeometry(1.8, 0.9, 2.6), hull, 0, -0.05, -4.6, 0, Math.PI / 4);
    add(new THREE.BoxGeometry(1.2, 0.6, 1.6), dark, 0, 0.1, -5.9);
    add(new THREE.BoxGeometry(2.9, 0.35, 3.2), dark, 0, 0.72, -0.2);
    // heavy flying wing
    addWings(add, hull, [[1.2, -3.4], [8.2, 2.3], [8.2, 4.6], [1.2, 5.8]], 0.5, -0.1);
    addWings(add, dark, [[1.4, -1.8], [5.6, 2.2], [5.6, 3.2], [1.4, 1.8]], 0.6, -0.05);
    // amber sensor dome
    const dome = add(new THREE.SphereGeometry(0.62, 12, 8), glow2, 0, 1.05, -2.4);
    dome.scale.set(1, 0.6, 1.2);
    const canopy = add(new THREE.SphereGeometry(0.5, 10, 8), glass, 0, 0.62, -4.0);
    canopy.scale.set(1.0, 0.6, 1.6);
    // wing missile pods
    for (const s of [-1, 1]) {
      add(tubeGeo(0.46, 0.46, 3.8, 8), dark, s * 3.9, -0.62, 0.6);
      add(noseGeo(0.46, 1.1, 8), glow, s * 3.9, -0.62, -1.3);
      add(new THREE.BoxGeometry(0.2, 0.5, 3.2), hull, s * 3.9, -0.28, 0.6);
      add(new THREE.BoxGeometry(2.6, 0.08, 0.14), glow, s * 3.4, -0.62, 2.5);
      add(tubeGeo(0.4, 0.38, 2.8, 8), hull, s * 1.75, 0.05, 5.6);
      add(tubeGeo(0.33, 0.33, 0.14, 8, true), glow, s * 1.75, 0.05, 7.0);
      addFlame(0.28, 2.0, s * 1.75, 0.05, 6.98);
      add(tubeGeo(0.42, 0.4, 3.0, 8), hull, 0, 0.05, 5.8);
    }
    add(tubeGeo(0.3, 0.3, 0.14, 8, true), glow, 0, 0.05, 7.3);
    addFlame(0.25, 2.4, 0, 0.05, 7.28);
    // tail blade
    add(finGeo([[4.8, 0.5], [6.8, 2.6], [7.6, 2.6], [7.1, 0.5]], 0.34), hull, 0, 0, 0);
  }

  /* -------------------------- boss pod -------------------------- */
  private buildPod(
    add: AddFn,
    hull: THREE.MeshStandardMaterial,
    dark: THREE.MeshStandardMaterial,
    glow: THREE.MeshStandardMaterial,
    glow2: THREE.MeshStandardMaterial,
    addFlame: (r: number, len: number, x: number, y: number, z: number) => void,
  ): void {
    add(tubeGeo(2.2, 2.2, 9.0, 8), hull, 0, 0, 1.2);
    add(noseGeo(2.2, 5.0, 8), hull, 0, 0, -3.3);
    add(tubeGeo(2.3, 2.3, 1.4, 8), dark, 0, 0, -1.2);
    add(tubeGeo(2.3, 2.3, 1.4, 8), dark, 0, 0, 3.2);
    for (const z of [-1.2, 3.2]) add(new THREE.TorusGeometry(2.35, 0.18, 6, 18), glow, 0, 0, z);
    // twin forward cannons
    for (const s of [-1, 1]) {
      add(tubeGeo(0.5, 0.42, 9.0, 6), dark, s * 1.45, -0.3, -5.2);
      add(new THREE.TorusGeometry(0.55, 0.14, 6, 12), glow2, s * 1.45, -0.3, -8.4);
      add(new THREE.BoxGeometry(0.5, 2.2, 4.2), hull, s * 2.35, 0.2, 0.6);
    }
    add(new THREE.BoxGeometry(1.5, 0.5, 5.5), glow, 0, 2.2, 0.8);
    add(tubeGeo(1.5, 1.3, 2.2, 8), dark, 0, 0, 6.6);
    add(tubeGeo(1.2, 1.2, 0.18, 8, true), glow, 0, 0, 7.7);
    addFlame(0.95, 4.4, 0, 0, 7.68);
  }

  /* -------------------------- boss carrier -------------------------- */
  private buildBoss(
    add: AddFn,
    hull: THREE.MeshStandardMaterial,
    hullLight: THREE.MeshStandardMaterial,
    dark: THREE.MeshStandardMaterial,
    glow: THREE.MeshStandardMaterial,
    glow2: THREE.MeshStandardMaterial,
    glass: THREE.MeshStandardMaterial,
    addFlame: (r: number, len: number, x: number, y: number, z: number) => void,
  ): void {
    // central carrier hull
    const hullMesh = add(tubeGeo(11, 15, 46, 8), hull, 0, 0, 2);
    hullMesh.scale.set(1.25, 0.56, 1);
    const nose = add(noseGeo(11, 24, 4), hull, 0, 0, -21, 0, Math.PI / 4);
    nose.scale.set(1.55, 0.52, 1);
    add(new THREE.BoxGeometry(4.2, 2.4, 16), hullLight, 0, 6.2, 0);
    add(new THREE.BoxGeometry(6.0, 3.4, 9), hull, 0, 8.6, 5);
    add(new THREE.BoxGeometry(6.6, 0.5, 3.0), glass, 0, 9.4, -0.5);
    add(new THREE.BoxGeometry(0.7, 0.7, 9), dark, 0, 13, 7);
    add(new THREE.BoxGeometry(0.4, 5.5, 0.4), dark, 0, 16, 8);
    add(new THREE.SphereGeometry(0.55, 8, 6), glow2, 0, 18.9, 8);

    // great wings
    addWings(add, hull, [[10, -7], [54, 15], [56, 27], [10, 34]], 2.4, 0);
    addWings(add, dark, [[14, 2], [46, 19], [46, 24], [14, 24]], 1.1, 1.3);
    addWings(add, hullLight, [[10, -4], [30, 6.5], [30, 10], [10, 3]], 1.7, 1.0);

    // hull ribs and glowing channels
    for (let i = 0; i < 5; i++) {
      const z = -14 + i * 8.5;
      add(new THREE.BoxGeometry(34 - Math.abs(i - 2) * 4, 1.0, 1.1), dark, 0, 1.2, z);
    }
    for (const s of [-1, 1]) {
      add(new THREE.BoxGeometry(2.0, 0.55, 30), glow, s * 17.5, 1.3, 6);
      add(new THREE.BoxGeometry(0.9, 0.4, 18), glow, s * 34, 1.2, 12, 0, s * -0.32, 0);
      // mounting pylons where the wing-cannon pods sit
      add(new THREE.BoxGeometry(6, 3.2, 12), dark, s * 46, -0.4, 6);
      add(new THREE.BoxGeometry(3.4, 1.4, 8), hullLight, s * 46, 2.0, 4);
    }

    // exposed core reactor above the bow
    const core = add(new THREE.IcosahedronGeometry(7.5, 1), glow2, 0, 4.6, -15);
    this.core = core;
    const cage = add(new THREE.TorusGeometry(9.4, 0.8, 6, 26), dark, 0, 4.6, -15);
    cage.rotation.x = 0.3;
    this.rings.push({ mesh: cage, speed: 0.5 });
    const cage2 = add(new THREE.TorusGeometry(10.6, 0.5, 6, 26), glow, 0, 4.6, -15);
    cage2.rotation.y = 0.4;
    this.rings.push({ mesh: cage2, speed: -0.8 });

    // engine bank
    for (let i = -2; i <= 2; i++) {
      const x = i * 8.2 - 1;
      add(tubeGeo(3.9, 3.4, 7, 10), dark, x, 0, 27.5);
      add(tubeGeo(3.1, 3.1, 0.3, 10, true), glow, x, 0, 31.1);
      addFlame(2.5, 9.5, x, 0, 31.05);
    }
    // belly hangar glow
    add(new THREE.BoxGeometry(14, 0.4, 3.0), glow, 0, -9.2, 8);
    add(new THREE.BoxGeometry(10, 0.4, 2.0), glow2, 0, -9.0, -4);

    // energy bubble over the core while the wing cannons live
    const bubble = new THREE.Mesh(
      new THREE.SphereGeometry(15, 22, 14),
      new THREE.MeshBasicMaterial({
        color: 0xff5c7a,
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        wireframe: false,
      }),
    );
    bubble.position.set(0, 4.6, -15);
    this.group.add(bubble);
    this.coreShield = bubble;
  }

  /* -------------------------- runtime -------------------------- */

  flash(): void {
    this.hitFlash = 1;
  }

  update(dt: number, s: VisualState): void {
    this.time += dt;
    this.hitFlash = Math.max(0, this.hitFlash - dt * 6);

    const throttle = s.throttle ?? 0.6;
    const ab = s.afterburner ?? false;
    const flameLen = 0.2 + throttle * 0.55 + (ab ? 0.95 : 0);
    const flameScaleXY = 0.7 + throttle * 0.2 + (ab ? 0.22 : 0);
    for (const f of this.flames) {
      f.mesh.scale.set(flameScaleXY, flameScaleXY, flameLen * (f.base / 2.4));
      f.mesh.visible = throttle > 0.02 || ab;
    }
    this.flameMat.opacity = 0.45 + throttle * 0.35 + (ab ? 0.2 : 0);

    const flash = this.hitFlash;
    for (const m of this.mats) {
      const base = this.matBase.get(m) ?? 0;
      m.emissiveIntensity = base + flash * 2.6;
    }

    const cloak = clampOpt(s.cloak, 0, 1);
    if (this.kind === "phantom") {
      const op = 1 - cloak * 0.84;
      for (const m of this.mats) {
        m.transparent = op < 0.999;
        m.opacity = op;
        m.depthWrite = op > 0.45;
      }
      if (this.cloakShell) {
        const shellMat = this.cloakShell.material as THREE.MeshBasicMaterial;
        shellMat.opacity = cloak * 0.3;
      }
    }

    if (this.shieldDome) {
      const frac = clampOpt(s.shieldFrac ?? 0, 0, 1);
      const mat = this.shieldDome.material as THREE.MeshBasicMaterial;
      const ripple = 0.85 + 0.15 * Math.sin(this.time * 7.5);
      mat.opacity = frac > 0.001 ? (0.07 + frac * 0.2) * ripple + flash * 0.3 : 0;
      this.shieldDome.visible = frac > 0.002 || flash > 0.1;
    }

    if (this.coreShield) {
      const cs = clampOpt(s.coreShield ?? 0, 0, 1);
      const mat = this.coreShield.material as THREE.MeshBasicMaterial;
      mat.opacity = cs * (0.14 + 0.05 * Math.sin(this.time * 3.2));
      this.coreShield.visible = cs > 0.01;
    }

    if (this.core) {
      const coreMat = this.core.material as THREE.MeshStandardMaterial;
      const pulse = 0.72 + 0.28 * Math.sin(this.time * 5.0);
      coreMat.emissiveIntensity = 2.6 * pulse + flash * 2.2;
      this.core.rotation.y += dt * 0.7;
      this.core.rotation.x += dt * 0.3;
    }
    for (const r of this.rings) {
      r.mesh.rotation.z += dt * r.speed;
    }
  }

  dispose(): void {
    this.group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
    });
    for (const m of this.mats) m.dispose();
    this.flameMat.dispose();
    if (this.shieldDome) (this.shieldDome.material as THREE.Material).dispose();
    if (this.coreShield) (this.coreShield.material as THREE.Material).dispose();
    if (this.cloakShell) (this.cloakShell.material as THREE.Material).dispose();
  }
}

function addNacelleLike(
  add: AddFn,
  hull: THREE.MeshStandardMaterial,
  dark: THREE.MeshStandardMaterial,
  glow: THREE.MeshStandardMaterial,
  x: number,
  y: number,
  z: number,
  r: number,
  len: number,
  addFlame: (r: number, len: number, x: number, y: number, z: number) => void,
): void {
  add(tubeGeo(r, r * 0.86, len, 8), hull, x, y, z);
  add(tubeGeo(r * 1.06, r * 1.02, len * 0.26, 8), dark, x, y, z + len * 0.42);
  add(tubeGeo(r * 0.82, r * 0.82, 0.14, 8, true), glow, x, y, z + len * 0.55);
  addFlame(r * 0.58, r * 4.2, x, y, z + len * 0.54);
}

function clampOpt(v: number | undefined, min: number, max: number): number {
  if (v === undefined || !Number.isFinite(v)) return 0;
  return Math.min(max, Math.max(min, v));
}

/* ------------------------------------------------------------------ */
/*  Cockpit                                                            */
/* ------------------------------------------------------------------ */

export interface CockpitVisual {
  group: THREE.Group;
  eye: THREE.Vector3;
  dispose(): void;
}

/**
 * The first-person office: a three-piece dash with two live MFDs, console
 * brow lights, canopy bow, side rails and a faint HUD combiner. Modelled in
 * aircraft-local coordinates (forward = -Z, up = +Y) so the camera can simply
 * follow the airframe. Laid out against a 74° vertical FOV at 16:10; the
 * runtime scales the group in X with the viewport aspect so the MFDs stay in
 * the lower corners on wide phones, 16:9 desktops and 4:3 tablets alike.
 */
export function buildCockpit(): CockpitVisual {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];

  // Self-lit cockpit tones: the canopy frame and dash read as painted steel
  // against bright sky instead of a black silhouette, and they ignore scene
  // fog so the cockpit always frames the view.
  const basic = (color: number, extra: Partial<THREE.MeshBasicMaterialParameters> = {}) => {
    const m = new THREE.MeshBasicMaterial({ color, fog: false, toneMapped: false, ...extra });
    mats.push(m);
    return m;
  };
  const shell = basic(0x060c13); // deepest recess
  const face = basic(0x0c1621); // console bodies
  const panel = basic(0x172a3c); // console top caps
  const rim = basic(0x2b4862); // MFD bezels
  const bow = basic(0x1c3347); // canopy frame
  const cyan = basic(0x47dcff);
  const amber = basic(0xffb45c);
  const green = basic(0x5ef2a0);
  const glassMat = basic(0x56e7ff, {
    transparent: true,
    opacity: 0.024,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const add = (
    geo: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ): THREE.Mesh => {
    geos.push(geo);
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    group.add(mesh);
    return mesh;
  };
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

  // Eye point: pilot helmet reference for the cockpit camera.
  const eye = new THREE.Vector3(0, 0.78, -3.0);
  // Front plane of the instrument panel (toward the pilot).
  const ZF = -4.16;

  /* ---- side consoles (carry the MFDs) + lower centre console ---- */
  for (const s of [-1, 1]) {
    add(box(1.34, 1.25, 0.16), face, s * 1.27, -0.265, ZF - 0.08);
    add(box(1.34, 0.04, 0.14), panel, s * 1.27, 0.375, ZF - 0.045);
    // brow lights on the front face of each cap
    add(box(0.46, 0.014, 0.012), cyan, s * 0.86, 0.375, ZF + 0.031);
    add(box(0.1, 0.014, 0.012), amber, s * 1.3, 0.375, ZF + 0.031);
  }
  add(box(1.28, 1.15, 0.16), face, 0, -0.345, ZF - 0.08);
  add(box(1.28, 0.04, 0.14), panel, 0, 0.245, ZF - 0.045);
  add(box(0.5, 0.015, 0.012), cyan, 0, 0.245, ZF + 0.031);
  add(box(0.06, 0.015, 0.012), amber, -0.34, 0.245, ZF + 0.031);
  add(box(0.06, 0.015, 0.012), amber, 0.34, 0.245, ZF + 0.031);

  /* ---- flanking multi-function displays (the HUD owns the centre) ---- */
  const mfdDefs: [number, "systems" | "weapons", THREE.Material][] = [
    [-0.955, "systems", cyan],
    [0.955, "weapons", amber],
  ];
  for (const [x, variant, accent] of mfdDefs) {
    // outer bezel, recessed inner bezel, then the self-lit screen
    add(box(0.66, 0.52, 0.06), rim, x, 0.13, ZF - 0.03);
    add(box(0.6, 0.46, 0.02), shell, x, 0.13, ZF + 0.006);
    const tex = mfdTexture(variant);
    texs.push(tex);
    const mfdMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false });
    mats.push(mfdMat);
    add(new THREE.PlaneGeometry(0.52, 0.364), mfdMat, x, 0.16, ZF + 0.02);
    // accent bar + bezel push-buttons under the screen
    add(box(0.44, 0.012, 0.012), accent, x, -0.036, ZF + 0.02);
    const leds: THREE.Material[] =
      variant === "systems" ? [cyan, cyan, amber, cyan, green] : [amber, amber, cyan, green, amber];
    for (let i = 0; i < 5; i++) {
      add(box(0.044, 0.012, 0.012), leds[i], x - 0.16 + i * 0.08, -0.06, ZF + 0.02);
    }
  }

  /* ---- canopy frame: bow arch, overhead spine, side rails ---- */
  add(new THREE.TorusGeometry(1.0, 0.014, 6, 48, Math.PI), bow, 0, 0.56, -4.75);
  add(box(0.024, 0.028, 0.74), bow, 0, 1.558, -4.4);
  for (const s of [-1, 1]) {
    add(box(0.03, 0.032, 1.6), bow, s * 1.0, 0.6, -4.0, -0.05);
  }

  /* ---- faint HUD combiner pane ---- */
  const combiner = add(new THREE.PlaneGeometry(1.05, 0.66), glassMat, 0, 1.02, -4.62, -0.25);
  combiner.renderOrder = 2;

  return {
    group,
    eye,
    dispose(): void {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      for (const t of texs) t.dispose();
    },
  };
}
