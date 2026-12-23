import * as THREE from "three";
import { clamp01, TAU } from "@/game/core/math";
import type { CombatSystem, Missile, Projectile } from "@/game/combat/combat";

const MAX_PARTICLES = 900;
const MAX_PROJ = 320;
const MAX_MISSILE_MESHES = 16;
const MAX_RINGS = 10;

const PARTICLE_VERT = /* glsl */ `
  attribute float aSize;
  attribute vec4 aColor;
  uniform float uScale;
  varying vec4 vColor;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSize * uScale / max(1.0, -mv.z), 1.0, 520.0);
    vColor = aColor;
  }
`;

const PARTICLE_FRAG = /* glsl */ `
  varying vec4 vColor;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r = length(d);
    float a = smoothstep(0.5, 0.0, r);
    a = a * a;
    float alpha = vColor.a * a;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(vColor.rgb, alpha);
  }
`;

interface Puff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  r: number;
  g: number;
  b: number;
  alpha: number;
  drag: number;
  gravity: number;
  grow: number;
}

interface RingFx {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
  from: number;
  to: number;
  alpha: number;
  active: boolean;
}

const _c = new THREE.Color();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _fwd = new THREE.Vector3(0, 0, -1);

/**
 * Pooled combat effects: additive particles, projectile tracers and heads,
 * shockwave rings and missile bodies. Everything lives in a handful of draw
 * calls so mobile GPUs are not asked to do much per frame.
 */
export class Effects {
  readonly group = new THREE.Group();
  private mat: THREE.ShaderMaterial;
  private puffs: Puff[] = [];
  private cursor = 0;

  private pGeo: THREE.BufferGeometry;
  private pPos: Float32Array;
  private pCol: Float32Array;
  private pSize: Float32Array;

  private tracerGeo: THREE.BufferGeometry;
  private tracerPos: Float32Array;
  private tracerCol: Float32Array;
  private tracers: THREE.LineSegments;

  private headsGeo: THREE.BufferGeometry;
  private headsPos: Float32Array;
  private headsCol: Float32Array;
  private headsSize: Float32Array;
  private heads: THREE.Points;

  private rings: RingFx[] = [];
  private missiles: {
    group: THREE.Group;
    body: THREE.MeshStandardMaterial;
    tip: THREE.MeshBasicMaterial;
    flame: THREE.MeshBasicMaterial;
  }[] = [];

  private trailTimer = 0;
  private sparkTimer = 0;
  private disposables: (THREE.BufferGeometry | THREE.Material)[] = [];

  constructor() {
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 } },
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    // ---- particles ----
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.puffs.push({
        x: 0, y: -99999, z: 0, vx: 0, vy: 0, vz: 0, age: 1, life: 1, size: 0,
        r: 1, g: 1, b: 1, alpha: 0, drag: 0, gravity: 0, grow: 0,
      });
    }
    this.pPos = new Float32Array(MAX_PARTICLES * 3);
    this.pCol = new Float32Array(MAX_PARTICLES * 4);
    this.pSize = new Float32Array(MAX_PARTICLES);
    this.pGeo = new THREE.BufferGeometry();
    this.pGeo.setAttribute("position", new THREE.BufferAttribute(this.pPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.pGeo.setAttribute("aColor", new THREE.BufferAttribute(this.pCol, 4).setUsage(THREE.DynamicDrawUsage));
    this.pGeo.setAttribute("aSize", new THREE.BufferAttribute(this.pSize, 1).setUsage(THREE.DynamicDrawUsage));
    const points = new THREE.Points(this.pGeo, this.mat);
    points.frustumCulled = false;
    points.renderOrder = 12;
    this.group.add(points);
    this.disposables.push(this.pGeo);

    // ---- tracers ----
    this.tracerPos = new Float32Array(MAX_PROJ * 2 * 3);
    this.tracerCol = new Float32Array(MAX_PROJ * 2 * 3);
    this.tracerGeo = new THREE.BufferGeometry();
    this.tracerGeo.setAttribute("position", new THREE.BufferAttribute(this.tracerPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.tracerGeo.setAttribute("color", new THREE.BufferAttribute(this.tracerCol, 3).setUsage(THREE.DynamicDrawUsage));
    this.tracerGeo.setDrawRange(0, 0);
    const tracerMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.tracers = new THREE.LineSegments(this.tracerGeo, tracerMat);
    this.tracers.frustumCulled = false;
    this.tracers.renderOrder = 11;
    this.group.add(this.tracers);
    this.disposables.push(this.tracerGeo, tracerMat);

    // ---- projectile heads ----
    this.headsPos = new Float32Array(MAX_PROJ * 3);
    this.headsCol = new Float32Array(MAX_PROJ * 4);
    this.headsSize = new Float32Array(MAX_PROJ);
    this.headsGeo = new THREE.BufferGeometry();
    this.headsGeo.setAttribute("position", new THREE.BufferAttribute(this.headsPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.headsGeo.setAttribute("aColor", new THREE.BufferAttribute(this.headsCol, 4).setUsage(THREE.DynamicDrawUsage));
    this.headsGeo.setAttribute("aSize", new THREE.BufferAttribute(this.headsSize, 1).setUsage(THREE.DynamicDrawUsage));
    this.heads = new THREE.Points(this.headsGeo, this.mat);
    this.heads.frustumCulled = false;
    this.heads.renderOrder = 11;
    this.group.add(this.heads);
    this.disposables.push(this.headsGeo);

    // ---- shockwave rings ----
    const ringGeo = new THREE.RingGeometry(0.82, 1, 44);
    this.disposables.push(ringGeo);
    for (let i = 0; i < MAX_RINGS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffd9a0,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 10;
      this.group.add(mesh);
      this.rings.push({ mesh, mat, age: 0, life: 0.4, from: 1, to: 10, alpha: 0.8, active: false });
      this.disposables.push(mat);
    }

    // ---- missile bodies ----
    const bodyGeo = new THREE.CylinderGeometry(0.24, 0.24, 2.2, 6);
    bodyGeo.rotateX(Math.PI / 2);
    const noseGeo = new THREE.ConeGeometry(0.24, 0.9, 6);
    noseGeo.rotateX(-Math.PI / 2);
    noseGeo.translate(0, 0, -1.55);
    const flameGeo = new THREE.ConeGeometry(0.26, 2.2, 6, 1, true);
    flameGeo.rotateX(Math.PI / 2);
    flameGeo.translate(0, 0, 2.2);
    this.disposables.push(bodyGeo, noseGeo, flameGeo);
    for (let i = 0; i < MAX_MISSILE_MESHES; i++) {
      const group = new THREE.Group();
      const body = new THREE.MeshStandardMaterial({ color: 0x222a33, roughness: 0.5, metalness: 0.7, flatShading: true });
      const tip = new THREE.MeshBasicMaterial({ color: 0xffb45c, toneMapped: false });
      const flame = new THREE.MeshBasicMaterial({
        color: 0xffb45c,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      group.add(new THREE.Mesh(bodyGeo, body));
      group.add(new THREE.Mesh(noseGeo, tip));
      group.add(new THREE.Mesh(flameGeo, flame));
      group.visible = false;
      this.group.add(group);
      this.missiles.push({ group, body, tip, flame });
      this.disposables.push(body, tip, flame);
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Emission                                                            */
  /* ------------------------------------------------------------------ */

  emit(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    life: number, size: number,
    r: number, g: number, b: number, alpha = 1,
    drag = 1.4, gravity = 0, grow = 0,
  ): void {
    const p = this.puffs[this.cursor];
    this.cursor = (this.cursor + 1) % MAX_PARTICLES;
    p.x = x; p.y = y; p.z = z;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.age = 0; p.life = life; p.size = size;
    p.r = r; p.g = g; p.b = b; p.alpha = alpha;
    p.drag = drag; p.gravity = gravity; p.grow = grow;
  }

  explode(pos: THREE.Vector3, size: number, kind = "enemy"): void {
    const s = Math.max(2.5, size);
    const scale = s / 8;
    // core flash
    const coreColor =
      kind === "ion" ? [0.75, 0.55, 1] :
      kind === "player" ? [0.55, 0.92, 1] :
      kind === "flare-pop" ? [1, 0.95, 0.85] :
      kind === "shield" ? [0.5, 0.78, 1] :
      [1, 0.82, 0.5];
    this.emit(pos.x, pos.y, pos.z, 0, 0, 0, 0.16 + 0.02 * scale, s * 2.2, coreColor[0], coreColor[1], coreColor[2], 1, 0, 0, s * 2.4);

    const fireN = Math.round(10 + scale * 4);
    for (let i = 0; i < fireN; i++) {
      const a = Math.random() * TAU;
      const b = (Math.random() - 0.5) * Math.PI;
      const sp = (12 + Math.random() * 46) * (0.6 + scale * 0.5);
      const warm = Math.random();
      this.emit(
        pos.x + (Math.random() - 0.5) * s * 0.4,
        pos.y + (Math.random() - 0.5) * s * 0.4,
        pos.z + (Math.random() - 0.5) * s * 0.4,
        Math.cos(a) * Math.cos(b) * sp,
        Math.sin(b) * sp + 8,
        Math.sin(a) * Math.cos(b) * sp,
        0.35 + Math.random() * 0.55 * scale,
        (1.6 + Math.random() * 3.2) * (0.55 + scale * 0.55),
        1, 0.45 + warm * 0.35, 0.14 + warm * 0.18, 0.85, 2.2, -4, 2.5,
      );
    }
    const sparkN = Math.round(10 + scale * 3);
    for (let i = 0; i < sparkN; i++) {
      const a = Math.random() * TAU;
      const b = (Math.random() - 0.5) * Math.PI;
      const sp = (50 + Math.random() * 110) * (0.7 + scale * 0.35);
      this.emit(
        pos.x, pos.y, pos.z,
        Math.cos(a) * Math.cos(b) * sp,
        Math.sin(b) * sp,
        Math.sin(a) * Math.cos(b) * sp,
        0.3 + Math.random() * 0.45,
        0.55 + Math.random() * 0.7,
        1, 0.9, 0.7, 1, 0.8, 30, 0,
      );
    }
    this.ring(pos, s * 0.7, s * 5.5, 0.42, 0xffc478, 0.75);
  }

  hitSpark(pos: THREE.Vector3, color = 0xffd27a, count = 5): void {
    _c.setHex(color);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const b = (Math.random() - 0.5) * Math.PI;
      const sp = 26 + Math.random() * 70;
      this.emit(
        pos.x, pos.y, pos.z,
        Math.cos(a) * Math.cos(b) * sp,
        Math.sin(b) * sp,
        Math.sin(a) * Math.cos(b) * sp,
        0.18 + Math.random() * 0.28,
        0.7 + Math.random() * 0.8,
        _c.r * 1.2, _c.g * 1.1, _c.b, 1, 1.4, 12, 0,
      );
    }
    this.emit(pos.x, pos.y, pos.z, 0, 0, 0, 0.1, 3.2, 1, 0.9, 0.7, 0.9, 0, 0, 8);
  }

  muzzle(pos: THREE.Vector3, forward: THREE.Vector3, color = 0xffc478): void {
    this.emit(
      pos.x, pos.y, pos.z,
      forward.x * 20, forward.y * 20, forward.z * 20,
      0.07, 3.0, 1, 0.85, 0.6, 0.9, 0.5, 0, 12,
    );
  }

  ring(pos: THREE.Vector3, from: number, to: number, life: number, color = 0xffc478, alpha = 0.75): void {
    let slot: RingFx | null = null;
    for (const r of this.rings) {
      if (!r.active) {
        slot = r;
        break;
      }
    }
    if (!slot) slot = this.rings[0];
    slot.active = true;
    slot.age = 0;
    slot.life = life;
    slot.from = from;
    slot.to = to;
    slot.alpha = alpha;
    slot.mesh.position.copy(pos);
    slot.mesh.visible = true;
    (slot.mat.color as THREE.Color).setHex(color);
  }

  /* ------------------------------------------------------------------ */
  /*  Frame update                                                        */
  /* ------------------------------------------------------------------ */

  update(dt: number, time: number, camera: THREE.PerspectiveCamera, viewportHeight: number, combat: CombatSystem): void {
    const fov = (camera.fov * Math.PI) / 180;
    this.mat.uniforms.uScale.value = viewportHeight / (2 * Math.tan(fov / 2));

    // ---- projectiles: tracers + heads ----
    let seg = 0;
    let head = 0;
    for (let i = 0; i < combat.projectiles.length; i++) {
      const p: Projectile = combat.projectiles[i];
      if (!p.active) continue;
      const speed = p.vel.length();
      if (speed < 1) continue;
      let trail = 0.034;
      let headSize = 2.4;
      if (p.kind === "ion") { trail = 0.06; headSize = 5.2; }
      else if (p.kind === "bolt") { trail = 0.045; headSize = 3.0; }
      else if (p.kind === "plasma") { trail = 0.05; headSize = 4.2; }
      else if (p.kind === "flare") { trail = 0.01; headSize = 3.4; }
      const tl = Math.min(34, speed * trail);
      _c.setHex(p.color);
      const k = Math.max(1, speed / 600);
      const nx = p.pos.x - (p.vel.x / speed) * tl;
      const ny = p.pos.y - (p.vel.y / speed) * tl;
      const nz = p.pos.z - (p.vel.z / speed) * tl;
      const o = seg * 6;
      this.tracerPos[o] = nx;
      this.tracerPos[o + 1] = ny;
      this.tracerPos[o + 2] = nz;
      this.tracerPos[o + 3] = p.pos.x;
      this.tracerPos[o + 4] = p.pos.y;
      this.tracerPos[o + 5] = p.pos.z;
      this.tracerCol[o] = _c.r * 0.25;
      this.tracerCol[o + 1] = _c.g * 0.25;
      this.tracerCol[o + 2] = _c.b * 0.25;
      this.tracerCol[o + 3] = _c.r * 1.15 * k;
      this.tracerCol[o + 4] = _c.g * 1.05 * k;
      this.tracerCol[o + 5] = _c.b * k;
      seg++;

      const h = head * 3;
      this.headsPos[h] = p.pos.x;
      this.headsPos[h + 1] = p.pos.y;
      this.headsPos[h + 2] = p.pos.z;
      const hc = head * 4;
      this.headsCol[hc] = _c.r;
      this.headsCol[hc + 1] = _c.g;
      this.headsCol[hc + 2] = _c.b;
      this.headsCol[hc + 3] = p.kind === "flare" ? 0.9 : 1;
      const flicker = p.isFlare ? 0.8 + 0.3 * Math.sin(time * 37 + i * 2.1) : 1;
      this.headsSize[head] = headSize * (p.isFlare ? flicker : 1);
      head++;
    }
    this.tracerGeo.setDrawRange(0, seg * 2);
    (this.tracerGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    (this.tracerGeo.getAttribute("color") as THREE.BufferAttribute).needsUpdate = true;
    this.headsGeo.setDrawRange(0, head);
    (this.headsGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    (this.headsGeo.getAttribute("aColor") as THREE.BufferAttribute).needsUpdate = true;
    (this.headsGeo.getAttribute("aSize") as THREE.BufferAttribute).needsUpdate = true;

    // ---- flare crackle + missile trails ----
    this.sparkTimer += dt;
    if (this.sparkTimer > 0.055) {
      this.sparkTimer = 0;
      for (let i = 0; i < combat.projectiles.length; i++) {
        const p = combat.projectiles[i];
        if (!p.active || !p.isFlare) continue;
        for (let k = 0; k < 2; k++) {
          const a = Math.random() * TAU;
          const b = (Math.random() - 0.5) * Math.PI;
          const sp = 14 + Math.random() * 34;
          this.emit(
            p.pos.x, p.pos.y, p.pos.z,
            Math.cos(a) * sp, Math.sin(b) * sp + 6, Math.sin(a) * sp,
            0.16 + Math.random() * 0.2, 1.5 + Math.random() * 1.6,
            1, 0.82, 0.55, 0.95, 2.0, -2, 0,
          );
        }
      }
    }

    this.trailTimer += dt;
    const emitTrail = this.trailTimer > 0.03;
    if (emitTrail) this.trailTimer = 0;

    let meshIdx = 0;
    for (let i = 0; i < combat.missiles.length; i++) {
      const m: Missile = combat.missiles[i];
      if (!m.active) continue;
      if (meshIdx < MAX_MISSILE_MESHES) {
        const vm = this.missiles[meshIdx++];
        vm.group.visible = true;
        vm.group.position.copy(m.pos);
        _q.setFromUnitVectors(_fwd, m.dir);
        vm.group.quaternion.copy(_q);
        const c = m.kind === "player" ? 0x56e7ff : 0xff5a4a;
        vm.tip.color.setHex(c);
        vm.flame.color.setHex(c);
        vm.flame.opacity = 0.65 + Math.random() * 0.3;
        const fs = 0.8 + Math.random() * 0.45;
        vm.group.scale.set(1, 1, 1);
        vm.group.children[2].scale.set(1, 1, fs);
      }
      if (emitTrail) {
        _c.setHex(m.kind === "player" ? 0x7fe8ff : 0xff7a52);
        const back = -1.4;
        for (let k = 0; k < 2; k++) {
          this.emit(
            m.pos.x + m.dir.x * back + (Math.random() - 0.5) * 0.9,
            m.pos.y + m.dir.y * back + (Math.random() - 0.5) * 0.9,
            m.pos.z + m.dir.z * back + (Math.random() - 0.5) * 0.9,
            -m.dir.x * 12 + (Math.random() - 0.5) * 9,
            -m.dir.y * 12 + (Math.random() - 0.5) * 9,
            -m.dir.z * 12 + (Math.random() - 0.5) * 9,
            0.42 + Math.random() * 0.35,
            1.8 + Math.random() * 1.4,
            _c.r, _c.g, _c.b, k === 0 ? 0.65 : 0.35, 1.6, 0, 2.2,
          );
        }
      }
    }
    for (let i = meshIdx; i < MAX_MISSILE_MESHES; i++) this.missiles[i].group.visible = false;

    // ---- particles ----
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.puffs[i];
      const i3 = i * 3;
      const i4 = i * 4;
      if (p.age >= p.life) {
        this.pSize[i] = 0;
        this.pCol[i4 + 3] = 0;
        continue;
      }
      p.age += dt;
      const t = clamp01(p.age / p.life);
      const f = Math.exp(-p.drag * dt);
      p.vx *= f;
      p.vy = p.vy * f - p.gravity * dt;
      p.vz *= f;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.size += p.grow * dt;
      const fade = (1 - t) * (1 - t);
      this.pPos[i3] = p.x;
      this.pPos[i3 + 1] = p.y;
      this.pPos[i3 + 2] = p.z;
      this.pSize[i] = p.size;
      this.pCol[i4] = p.r;
      this.pCol[i4 + 1] = p.g;
      this.pCol[i4 + 2] = p.b;
      this.pCol[i4 + 3] = p.alpha * fade;
    }
    (this.pGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    (this.pGeo.getAttribute("aColor") as THREE.BufferAttribute).needsUpdate = true;
    (this.pGeo.getAttribute("aSize") as THREE.BufferAttribute).needsUpdate = true;

    // ---- rings ----
    for (const r of this.rings) {
      if (!r.active) continue;
      r.age += dt;
      const t = clamp01(r.age / r.life);
      if (t >= 1) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const ease = 1 - (1 - t) * (1 - t);
      const s = r.from + (r.to - r.from) * ease;
      r.mesh.scale.setScalar(s);
      r.mesh.quaternion.copy(camera.quaternion);
      r.mat.opacity = r.alpha * (1 - t) * (1 - t);
    }
    void _v;
  }

  reset(): void {
    for (const p of this.puffs) {
      p.age = 1;
      p.life = 1;
      p.size = 0;
      p.y = -99999;
    }
    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
    }
    for (const m of this.missiles) m.group.visible = false;
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
