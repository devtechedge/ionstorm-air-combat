import * as THREE from "three";
import { clamp, clamp01, formatClock } from "@/game/core/math";

export interface HudTarget {
  id: number;
  pos: THREE.Vector3;
  hostile: boolean;
  ally: boolean;
  name: string;
  kind: string;
  hp: number; // 0..1
  shield: number; // 0..1
  selected: boolean;
  boss?: boolean;
  isObjective?: boolean;
}

export interface HudLock {
  targetId: number | null;
  progress: number;
  locked: boolean;
  inCone: boolean;
  inRange: boolean;
  range: number;
}

export interface HudState {
  time: number;
  camera: THREE.PerspectiveCamera;
  width: number;
  height: number;
  playerPos: THREE.Vector3;
  playerForward: THREE.Vector3;
  playerVel: THREE.Vector3;
  speed: number;
  altitude: number;
  heading: number;
  throttle: number;
  afterburner: boolean;
  gLoad: number;
  aoa: number;
  stalled: boolean;
  overspeed: boolean;
  hpFrac: number;
  shieldFrac: number;
  heat: number;
  overheated: boolean;
  abHeat: number;
  abLocked: boolean;
  missiles: number;
  missileMax: number;
  flares: number;
  flareMax: number;
  flareCd: number;
  flareMaxCd: number;
  ionCharge: number;
  ionCd: number;
  ionMaxCd: number;
  burstActive: number;
  burstCd: number;
  burstMaxCd: number;
  clock: number;
  timeLimit: number;
  score: number;
  targets: HudTarget[];
  lock: HudLock;
  lead: { point: THREE.Vector3; dist: number; angle: number } | null;
  incoming: number;
  hitMarker: number;
  killMarker: number;
  warnings: string[];
  boss: { name: string; hpFrac: number; shieldFrac: number; phase: number } | null;
  objectiveText: string;
  objectiveDetail: string;
  waypoints: { pos: THREE.Vector3; label: string }[];
  cameraLabel: string;
  dead: boolean;
}

const CYAN = "#56e7ff";
const CYAN_HOT = "#a6f7ff";
const AMBER = "#ffb45c";
const RED = "#ff4f6d";
const GREEN = "#5ef2a0";
const VIOLET = "#c496ff";
const INK = "#e9f5ff";
const DIM = "rgba(185, 207, 228, 0.66)";
const MONO = '"Cascadia Mono", "SF Mono", ui-monospace, Menlo, Consolas, monospace';
const DISPLAY = '"Bahnschrift", "DIN Alternate", "Arial Narrow", "Segoe UI", sans-serif';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _hdir = new THREE.Vector3();
const _hright = new THREE.Vector3();
const _cs = new THREE.Vector3();
const _wdir = new THREE.Vector3();
const _origin = new THREE.Vector3();

const DEG = Math.PI / 180;

function project(camera: THREE.PerspectiveCamera, pos: THREE.Vector3, w: number, h: number): { x: number; y: number; front: boolean } {
  _v.copy(pos).project(camera);
  const front = _v.z > -1 && _v.z < 1;
  return { x: (_v.x * 0.5 + 0.5) * w, y: (-_v.y * 0.5 + 0.5) * h, front };
}

function font(ctx: CanvasRenderingContext2D, size: number, weight = 500, family = MONO): void {
  ctx.font = `${weight} ${size}px ${family}`;
}

function label(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  align: CanvasTextAlign = "left",
  weight = 500,
  family = MONO,
  shadow = true,
): void {
  font(ctx, size, weight, family);
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  if (shadow) {
    ctx.fillStyle = "rgba(0,0,0,0.65)";
    ctx.fillText(text, x + 1, y + 1);
  }
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

/* ---------- label collision (keeps clustered contacts readable) ---------- */

interface LabelBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function labelRect(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  align: CanvasTextAlign,
  weight: number,
  family: string,
  pad = 2,
): LabelBox {
  font(ctx, size, weight, family);
  const w = ctx.measureText(text).width;
  const h = size * 1.15;
  let x0 = x;
  if (align === "center") x0 = x - w / 2;
  else if (align === "right" || align === "end") x0 = x - w;
  return { x0: x0 - pad, y0: y - h / 2 - pad, x1: x0 + w + pad, y1: y + h / 2 + pad };
}

function boxesOverlap(a: LabelBox, b: LabelBox): boolean {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
}

/**
 * Draws a world-tag label only if it does not collide with one already drawn
 * this frame; markers always stay visible, so dense formations keep their
 * diamonds while the text declutters.
 */
function placeLabel(
  ctx: CanvasRenderingContext2D,
  placed: LabelBox[],
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  align: CanvasTextAlign = "center",
  weight = 500,
  family = MONO,
): boolean {
  const rect = labelRect(ctx, text, x, y, size, align, weight, family);
  for (const b of placed) if (boxesOverlap(rect, b)) return false;
  placed.push(rect);
  label(ctx, text, x, y, size, color, align, weight, family);
  return true;
}

function panel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  cut = 6,
): void {
  ctx.beginPath();
  ctx.moveTo(x + cut, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - cut);
  ctx.lineTo(x + w - cut, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + cut);
  ctx.closePath();
  ctx.fillStyle = "rgba(4, 10, 18, 0.5)";
  ctx.fill();
  ctx.strokeStyle = "rgba(108, 196, 255, 0.22)";
  ctx.lineWidth = 1;
  ctx.stroke();
}

function bar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  frac: number,
  color: string,
  bg = "rgba(255,255,255,0.1)",
): void {
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w * clamp01(frac), h);
}

function brackets(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  len: number,
  color: string,
  lineWidth = 1.6,
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  // TL
  ctx.moveTo(x, y + len);
  ctx.lineTo(x, y);
  ctx.lineTo(x + len, y);
  // TR
  ctx.moveTo(x + w - len, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + len);
  // BR
  ctx.moveTo(x + w, y + h - len);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w - len, y + h);
  // BL
  ctx.moveTo(x + len, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + h - len);
  ctx.stroke();
}

function glowStroke(ctx: CanvasRenderingContext2D, color: string, width: number, blur: number): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
}

function offscreenDir(state: HudState, pos: THREE.Vector3): { x: number; y: number; behind: boolean } {
  _cs.copy(pos).applyMatrix4(state.camera.matrixWorldInverse);
  const behind = _cs.z > 0;
  let dx = _cs.x;
  let dy = behind ? _cs.y : -_cs.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-3) {
    dx = 0;
    dy = 1;
  } else {
    dx /= len;
    dy /= len;
  }
  return { x: dx, y: dy, behind };
}

/* ------------------------------------------------------------------ */
/*  Main draw                                                          */
/* ------------------------------------------------------------------ */

export function drawHud(ctx: CanvasRenderingContext2D, s: HudState): void {
  const { width: w, height: h, camera } = s;
  ctx.clearRect(0, 0, w, h);
  if (s.dead) return;
  const sc = clamp(Math.min(w / 1180, h / 640), 0.62, 1.4);
  const cx = w / 2;
  const cy = h / 2;

  const placed: LabelBox[] = [];
  drawPitchLadder(ctx, s, sc, cx, cy);
  drawTapes(ctx, s, sc, cx, cy);
  drawHeading(ctx, s, sc, cx);
  drawWaypoints(ctx, s, sc, cx, cy, placed);
  drawTargets(ctx, s, sc, cx, cy, placed);
  drawReticle(ctx, s, sc, cx, cy);
  drawRadar(ctx, s, sc, cx, cy);
  drawStatus(ctx, s, sc, cx, cy);
  drawWarnings(ctx, s, sc, cx, cy);
  drawFrameLabels(ctx, s, sc);
}

/* ---------------------------- pitch ladder ---------------------------- */

function drawPitchLadder(ctx: CanvasRenderingContext2D, s: HudState, sc: number, cx: number, cy: number): void {
  const cam = s.camera;
  _fwd.set(0, 0, -1).applyQuaternion(cam.quaternion);
  _right.set(1, 0, 0).applyQuaternion(cam.quaternion);
  _up.set(0, 1, 0).applyQuaternion(cam.quaternion);

  _hdir.set(_fwd.x, 0, _fwd.z);
  if (_hdir.lengthSq() < 1e-5) _hdir.set(0, 0, -1);
  _hdir.normalize();
  _hright.set(-_hdir.z, 0, _hdir.x); // world right relative to heading

  ctx.save();
  ctx.lineCap = "butt";

  for (let deg = -35; deg <= 35; deg += 5) {
    const e = deg * DEG;
    _wdir.copy(_hdir).multiplyScalar(Math.cos(e));
    _wdir.y = Math.sin(e);
    const dist = 8000;
    _v.copy(cam.position).addScaledVector(_wdir, dist);
    const c = project(cam, _v, s.width, s.height);
    if (!c.front) continue;
    if (c.x < -w_margin(s) || c.x > s.width + w_margin(s) || c.y < -80 || c.y > s.height + 80) continue;

    const halfWorld = (deg === 0 ? 1350 : deg % 10 === 0 ? 720 : 430) * (sc > 0.8 ? 1 : 0.82);
    _v2.copy(_v).addScaledVector(_hright, halfWorld);
    _v3.copy(_v).addScaledVector(_hright, -halfWorld);
    const a = project(cam, _v2, s.width, s.height);
    const b = project(cam, _v3, s.width, s.height);
    if (!a.front || !b.front) continue;

    // gap in the middle for the label
    const gap = deg === 0 ? 0.13 : 0.2;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const lerpP = (t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

    ctx.setLineDash(deg < 0 ? [7 * sc, 5 * sc] : []);
    ctx.strokeStyle = deg === 0 ? "rgba(86, 231, 255, 0.6)" : "rgba(166, 247, 255, 0.42)";
    ctx.lineWidth = deg === 0 ? 1.6 : 1.1;
    ctx.beginPath();
    const p1 = lerpP(gap);
    const p2 = lerpP(1 - gap);
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    ctx.setLineDash([]);

    if (deg !== 0) {
      // end ticks pointing to the horizon
      const tick = 9 * sc * Math.sign(deg);
      const dirY = Math.sign(my - cy) || 1;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(a.x, a.y - tick * dirY);
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x, b.y - tick * dirY);
      ctx.stroke();
      const text = String(Math.abs(deg));
      label(ctx, text, mx, my, 10 * sc, "rgba(166, 247, 255, 0.75)", "center", 500);
    } else {
      label(ctx, "HORIZON", mx, my - 9 * sc, 8 * sc, "rgba(86, 231, 255, 0.6)", "center", 500);
    }
  }
  ctx.restore();

  // bank arc at the top
  const roll = Math.atan2(-_right.y, _up.y);
  const by = 96 * sc;
  const br = 86 * sc;
  ctx.save();
  ctx.strokeStyle = "rgba(86, 231, 255, 0.32)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(cx, by + br, br, -Math.PI / 2 - 0.62, -Math.PI / 2 + 0.62);
  ctx.stroke();
  for (const t of [-0.6, -0.3, 0, 0.3, 0.6]) {
    const a = -Math.PI / 2 + t;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (br - 5 * sc), by + br + Math.sin(a) * (br - 5 * sc));
    ctx.lineTo(cx + Math.cos(a) * (br + 4 * sc), by + br + Math.sin(a) * (br + 4 * sc));
    ctx.stroke();
  }
  // pointer
  const pa = -Math.PI / 2 - roll;
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(pa) * (br - 8 * sc), by + br + Math.sin(pa) * (br - 8 * sc));
  ctx.lineTo(cx + Math.cos(pa - 0.045) * (br - 17 * sc), by + br + Math.sin(pa - 0.045) * (br - 17 * sc));
  ctx.lineTo(cx + Math.cos(pa + 0.045) * (br - 17 * sc), by + br + Math.sin(pa + 0.045) * (br - 17 * sc));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function w_margin(s: HudState): number {
  return Math.max(120, s.width * 0.12);
}

/* ------------------------------- tapes ------------------------------- */

function drawTapes(ctx: CanvasRenderingContext2D, s: HudState, sc: number, cx: number, cy: number): void {
  const tapeH = 168 * sc;
  const w2 = 46 * sc;
  const gapX = Math.min(236 * sc, s.width * 0.3);

  // --- speed tape (left) ---
  drawTape(ctx, cx - gapX, cy, w2, tapeH, s.speed, 20, "m/s", sc, "left", AMBER);
  // --- altitude tape (right) ---
  drawTape(ctx, cx + gapX, cy, w2, tapeH, s.altitude, 100, "alt", sc, "right", CYAN);

  // --- G / throttle / AoA readouts flanking the tapes ---
  const gx = cx - gapX - w2 / 2;
  const gCol = s.gLoad > 7.5 || s.gLoad < -2 ? RED : s.gLoad > 5 ? AMBER : DIM;
  label(ctx, `G ${s.gLoad.toFixed(1)}`, gx, cy + tapeH / 2 + 16 * sc, 10 * sc, gCol, "center");
  label(ctx, `AOA ${s.aoa.toFixed(0)}`, gx, cy + tapeH / 2 + 29 * sc, 8.5 * sc, DIM, "center");

  const ax = cx + gapX + w2 / 2;
  label(ctx, `THR ${Math.round(s.throttle * 100)}%`, ax, cy + tapeH / 2 + 16 * sc, 10 * sc, s.afterburner ? AMBER : DIM, "center");
  if (s.afterburner) label(ctx, "AFTERBURNER", ax, cy + tapeH / 2 + 29 * sc, 8.5 * sc, AMBER, "center", 700);
  else label(ctx, `RPM ${Math.round(60 + s.throttle * 40)}`, ax, cy + tapeH / 2 + 29 * sc, 8.5 * sc, DIM, "center");
}

function drawTape(
  ctx: CanvasRenderingContext2D,
  x: number,
  cy: number,
  w: number,
  tapeH: number,
  value: number,
  step: number,
  unit: string,
  sc: number,
  side: "left" | "right",
  color: string,
): void {
  const half = tapeH / 2;
  const pxPerUnit = half / (step * 4.2);
  ctx.save();
  // backing
  ctx.fillStyle = "rgba(4, 10, 18, 0.42)";
  ctx.fillRect(x - w / 2, cy - half, w, tapeH);
  ctx.strokeStyle = "rgba(108, 196, 255, 0.22)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x - w / 2, cy - half, w, tapeH);

  // ticks
  const start = Math.floor((value - step * 4.4) / step) * step;
  ctx.beginPath();
  ctx.strokeStyle = "rgba(166, 247, 255, 0.55)";
  ctx.lineWidth = 1.1;
  for (let v = start; v <= value + step * 4.4; v += step) {
    if (v < 0) continue;
    const y = cy - (v - value) * pxPerUnit;
    if (y < cy - half || y > cy + half) continue;
    const major = Math.round(v / step) % 2 === 0;
    const len = major ? 11 * sc : 6 * sc;
    if (side === "left") {
      ctx.moveTo(x + w / 2 - len, y);
      ctx.lineTo(x + w / 2, y);
    } else {
      ctx.moveTo(x - w / 2, y);
      ctx.lineTo(x - w / 2 + len, y);
    }
    if (major) {
      label(
        ctx,
        String(Math.round(v)),
        side === "left" ? x - w / 2 + 4 * sc : x + w / 2 - 4 * sc,
        y,
        8.5 * sc,
        "rgba(185, 207, 228, 0.7)",
        side === "left" ? "left" : "right",
        500,
      );
    }
  }
  ctx.stroke();

  // current value box
  const bw = 58 * sc;
  const bh = 22 * sc;
  const bx = side === "left" ? x + w / 2 - 4 * sc : x - w / 2 - bw + 4 * sc;
  ctx.fillStyle = "rgba(4, 10, 18, 0.86)";
  ctx.fillRect(bx, cy - bh / 2, bw, bh);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.3;
  ctx.strokeRect(bx, cy - bh / 2, bw, bh);
  label(ctx, String(Math.round(value)), bx + bw / 2, cy + 0.5, 12.5 * sc, color, "center", 700);
  // pointer
  ctx.fillStyle = color;
  ctx.beginPath();
  if (side === "left") {
    ctx.moveTo(bx + bw, cy);
    ctx.lineTo(bx + bw + 6 * sc, cy - 4 * sc);
    ctx.lineTo(bx + bw + 6 * sc, cy + 4 * sc);
  } else {
    ctx.moveTo(bx, cy);
    ctx.lineTo(bx - 6 * sc, cy - 4 * sc);
    ctx.lineTo(bx - 6 * sc, cy + 4 * sc);
  }
  ctx.closePath();
  ctx.fill();
  // unit
  label(ctx, unit.toUpperCase(), x, cy - half - 9 * sc, 8 * sc, DIM, "center");
  ctx.restore();
}

/* ------------------------------ heading ------------------------------ */

function drawHeading(ctx: CanvasRenderingContext2D, s: HudState, sc: number, cx: number): void {
  const y = 68 * sc;
  const halfW = 128 * sc;
  const degPerPx = 0.55 / sc;
  const hdg = ((s.heading % 360) + 360) % 360;
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - halfW, y - 18 * sc, halfW * 2, 34 * sc);
  ctx.clip();
  ctx.strokeStyle = "rgba(108, 196, 255, 0.28)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - halfW, y + 12 * sc);
  ctx.lineTo(cx + halfW, y + 12 * sc);
  ctx.stroke();

  const start = Math.floor((hdg - (halfW / sc) * degPerPx) / 5) * 5;
  const end = hdg + (halfW / sc) * degPerPx;
  for (let d = start; d <= end; d += 5) {
    const dd = ((d % 360) + 360) % 360;
    const x = cx + (d - hdg) / degPerPx;
    const major = dd % 10 === 0;
    const card = dd % 90 === 0;
    ctx.strokeStyle = card ? CYAN : major ? "rgba(166, 247, 255, 0.65)" : "rgba(108, 196, 255, 0.35)";
    ctx.beginPath();
    ctx.moveTo(x, y + 12 * sc);
    ctx.lineTo(x, y + (card ? 0 : major ? 4 * sc : 7 * sc));
    ctx.stroke();
    if (major) {
      const names: Record<number, string> = { 0: "N", 90: "E", 180: "S", 270: "W" };
      const text = card ? names[dd] ?? String(dd) : String(dd).padStart(3, "0");
      label(ctx, text, x, y - 4 * sc, (card ? 10.5 : 8.5) * sc, card ? CYAN : "rgba(185, 207, 228, 0.75)", "center", card ? 700 : 500);
    }
  }
  ctx.restore();
  // centre caret + readout
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(cx, y + 15 * sc);
  ctx.lineTo(cx - 5 * sc, y + 22 * sc);
  ctx.lineTo(cx + 5 * sc, y + 22 * sc);
  ctx.closePath();
  ctx.fill();
  label(ctx, String(Math.round(hdg)).padStart(3, "0"), cx, y + 31 * sc, 10 * sc, AMBER, "center", 700);
}

/* ------------------------------ waypoints ------------------------------ */

function drawWaypoints(
  ctx: CanvasRenderingContext2D,
  s: HudState,
  sc: number,
  cx: number,
  cy: number,
  placed: LabelBox[],
): void {
  const ordered = s.waypoints
    .map((wp) => ({ wp, d: _v2.copy(wp.pos).sub(s.camera.position).length() }))
    .sort((a, b) => a.d - b.d);
  for (const { wp, d } of ordered) {
    const p = project(s.camera, wp.pos, s.width, s.height);
    const inView = p.front && p.x > 30 && p.x < s.width - 30 && p.y > 40 && p.y < s.height - 40;
    const tag = `${wp.label} ${Math.round(d)}m`;
    if (inView) {
      const r = 9 * sc;
      ctx.save();
      glowStroke(ctx, CYAN, 1.5, 8);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - r);
      ctx.lineTo(p.x + r, p.y);
      ctx.lineTo(p.x, p.y + r);
      ctx.lineTo(p.x - r, p.y);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
      placeLabel(ctx, placed, tag, p.x, p.y - r - 9 * sc, 9 * sc, CYAN, "center");
    } else {
      const dir = offscreenDir(s, wp.pos);
      const rx = s.width * 0.42;
      const ry = s.height * 0.38;
      const ax = cx + dir.x * rx;
      const ay = cy + dir.y * ry;
      drawArrow(ctx, ax, ay, Math.atan2(dir.y, dir.x), 9 * sc, CYAN);
      placeLabel(ctx, placed, tag, ax - dir.x * 22 * sc, ay - dir.y * 20 * sc - 8 * sc, 8.5 * sc, CYAN, "center");
    }
  }
}

function drawArrow(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, size: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.7, -size * 0.62);
  ctx.lineTo(-size * 0.35, 0);
  ctx.lineTo(-size * 0.7, size * 0.62);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/* ------------------------------- targets ------------------------------- */

function drawTargets(
  ctx: CanvasRenderingContext2D,
  s: HudState,
  sc: number,
  cx: number,
  cy: number,
  placed: LabelBox[],
): void {
  const selected = s.targets.find((t) => t.selected);
  for (const t of s.targets) {
    if (t.selected) continue;
    const p = project(s.camera, t.pos, s.width, s.height);
    const inView = p.front && p.x > 16 && p.x < s.width - 16 && p.y > 26 && p.y < s.height - 26;
    if (!inView) continue;
    const dist = t.pos.distanceTo(s.playerPos);
    const col = t.ally ? GREEN : t.isObjective ? VIOLET : t.hostile ? (t.boss ? RED : AMBER) : DIM;
    const r = (t.boss ? 14 : 7) * sc + clamp(1800 / Math.max(120, dist), 0, 7) * sc;
    ctx.save();
    ctx.globalAlpha = t.hostile ? 0.85 : 0.75;
    glowStroke(ctx, col, 1.4, 4);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - r);
    ctx.lineTo(p.x + r * 0.72, p.y);
    ctx.lineTo(p.x, p.y + r);
    ctx.lineTo(p.x - r * 0.72, p.y);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
    // health pip for damaged non-boss hostiles
    if (t.hostile && !t.boss && (t.hp < 0.99 || t.shield < 0.01)) {
      const bw = 28 * sc;
      bar(ctx, p.x - bw / 2, p.y + r + 5 * sc, bw, 2.4 * sc, t.hp, t.hp < 0.3 ? RED : AMBER, "rgba(255,255,255,0.12)");
    }
    const tag = t.isObjective ? `${t.name.toUpperCase()} ${Math.round(dist)}m` : `${Math.round(dist)}m`;
    placeLabel(ctx, placed, tag, p.x, p.y + r + 14 * sc, 8.5 * sc, col, "center");
  }

  if (!selected) return;
  const dist = selected.pos.distanceTo(s.playerPos);
  const col = selected.hostile ? AMBER : selected.ally ? GREEN : VIOLET;
  const p = project(s.camera, selected.pos, s.width, s.height);
  const inView = p.front && p.x > 36 && p.x < s.width - 36 && p.y > 50 && p.y < s.height - 50;

  if (!inView) {
    const dir = offscreenDir(s, selected.pos);
    const rx = s.width * 0.44;
    const ry = s.height * 0.4;
    const ax = cx + dir.x * rx;
    const ay = cy + dir.y * ry;
    drawArrow(ctx, ax, ay, Math.atan2(dir.y, dir.x), 10 * sc, col);
    label(ctx, `${selected.name.toUpperCase()} ${Math.round(dist)}m`, ax - dir.x * 26 * sc, ay - dir.y * 24 * sc, 9 * sc, col, "center", 700);
    return;
  }

  const box = clamp(6400 / Math.max(160, dist), 30, 96) * sc * (selected.boss ? 1.7 : 1);
  const half = box / 2;
  const lockedFull = s.lock.targetId === selected.id && s.lock.locked;
  const pulse = 0.75 + 0.25 * Math.sin(s.time * 22);
  const boxCol = lockedFull ? (Math.sin(s.time * 14) > 0 ? RED : AMBER) : col;

  ctx.save();
  ctx.shadowColor = boxCol;
  ctx.shadowBlur = lockedFull ? 14 : 5;
  brackets(ctx, p.x - half, p.y - half, box, box, Math.min(14 * sc, box * 0.28), boxCol, lockedFull ? 2 : 1.6);
  ctx.restore();

  // lock ring
  const showLock = s.lock.targetId === selected.id;
  if (showLock) {
    const ringR = half + 11 * sc;
    if (s.lock.locked) {
      ctx.save();
      glowStroke(ctx, RED, 2 * sc, 12);
      ctx.globalAlpha = pulse;
      ctx.beginPath();
      ctx.arc(p.x, p.y, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      label(ctx, "LOCK", p.x, p.y - half - 36 * sc, 11 * sc, Math.sin(s.time * 16) > -0.3 ? RED : AMBER, "center", 700);
    } else {
      ctx.strokeStyle = "rgba(166, 247, 255, 0.22)";
      ctx.lineWidth = 2 * sc;
      ctx.beginPath();
      ctx.arc(p.x, p.y, ringR, 0, Math.PI * 2);
      ctx.stroke();
      if (s.lock.progress > 0.005) {
        ctx.save();
        glowStroke(ctx, CYAN, 2.4 * sc, 8);
        ctx.beginPath();
        ctx.arc(p.x, p.y, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp01(s.lock.progress));
        ctx.stroke();
        ctx.restore();
      }
      if (s.missiles > 0) {
        const status = !s.lock.inRange ? "OUT OF RANGE" : !s.lock.inCone ? "SEEK OFF CONE" : "LOCKING";
        if (!s.lock.inRange || !s.lock.inCone) {
          label(ctx, status, p.x, p.y - half - 34 * sc, 8.5 * sc, AMBER, "center");
        }
      }
    }
  }

  // name + distance + bars
  label(ctx, selected.name.toUpperCase(), p.x, p.y - half - 20 * sc, 10.5 * sc, boxCol, "center", 700);
  label(ctx, `${Math.round(dist)} m`, p.x, p.y - half - 9 * sc, 8.5 * sc, "rgba(185, 207, 228, 0.85)", "center");

  const barW = Math.max(box, 64 * sc);
  const bx = p.x - barW / 2;
  let by = p.y + half + 8 * sc;
  if (selected.shield > 0.004) {
    bar(ctx, bx, by, barW, 3 * sc, selected.shield, CYAN, "rgba(255,255,255,0.12)");
    by += 5 * sc;
  }
  bar(ctx, bx, by, barW, 3.6 * sc, selected.hp, selected.hp < 0.3 ? RED : selected.hostile ? AMBER : GREEN, "rgba(255,255,255,0.12)");
  label(ctx, `HULL ${Math.round(selected.hp * 100)}%`, p.x, by + 11 * sc, 8 * sc, "rgba(185, 207, 228, 0.8)", "center");

  // lead cue
  if (s.lead && s.lock.targetId === selected.id && selected.hostile) {
    const lp = project(s.camera, s.lead.point, s.width, s.height);
    if (lp.front) {
      const r = 8 * sc;
      ctx.save();
      glowStroke(ctx, GREEN, 1.6, 8);
      ctx.beginPath();
      ctx.arc(lp.x, lp.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(lp.x - r - 4 * sc, lp.y);
      ctx.lineTo(lp.x - r, lp.y);
      ctx.moveTo(lp.x + r, lp.y);
      ctx.lineTo(lp.x + r + 4 * sc, lp.y);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = GREEN;
      ctx.beginPath();
      ctx.arc(lp.x, lp.y, 1.8 * sc, 0, Math.PI * 2);
      ctx.fill();
      const nearReticle = Math.hypot(lp.x - cx, lp.y - cy) < 46 * sc;
      label(ctx, nearReticle && s.lead.dist < 1300 ? "SHOOT" : "LEAD", lp.x, lp.y - r - 8 * sc, 8.5 * sc, nearReticle && s.lead.dist < 1300 ? GREEN : "rgba(94, 242, 160, 0.75)", "center", nearReticle ? 700 : 500);
      if (s.lead.dist > 1350) {
        ctx.strokeStyle = "rgba(94, 242, 160, 0.35)";
        ctx.setLineDash([3 * sc, 4 * sc]);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(lp.x, lp.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }
}

/* ------------------------------- reticle ------------------------------- */

function drawReticle(ctx: CanvasRenderingContext2D, s: HudState, sc: number, cx: number, cy: number): void {
  _origin.copy(s.playerPos).addScaledVector(s.playerForward, 2500);
  const p = project(s.camera, _origin, s.width, s.height);
  const rx = p.front ? clamp(p.x, 40, s.width - 40) : cx;
  const ry = p.front ? clamp(p.y, 40, s.height - 40) : cy;

  ctx.save();
  glowStroke(ctx, CYAN_HOT, 1.5, 6);
  ctx.globalAlpha = 0.9;
  const r = 15 * sc;
  // broken circle
  for (const a0 of [0.18, Math.PI / 2 + 0.18, Math.PI + 0.18, Math.PI * 1.5 + 0.18]) {
    ctx.beginPath();
    ctx.arc(rx, ry, r, a0, a0 + Math.PI / 2 - 0.36);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(rx - r - 9 * sc, ry);
  ctx.lineTo(rx - r - 2 * sc, ry);
  ctx.moveTo(rx + r + 2 * sc, ry);
  ctx.lineTo(rx + r + 9 * sc, ry);
  ctx.moveTo(rx, ry - r - 2 * sc);
  ctx.lineTo(rx, ry - r - 8 * sc);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = CYAN_HOT;
  ctx.beginPath();
  ctx.arc(rx, ry, 1.7 * sc, 0, Math.PI * 2);
  ctx.fill();

  // flight path marker (velocity vector)
  const speed = s.playerVel.length();
  if (speed > 8) {
    _origin.copy(s.playerPos).addScaledVector(_v.copy(s.playerVel).multiplyScalar(1 / speed), 2500);
    const fp = project(s.camera, _origin, s.width, s.height);
    if (fp.front && fp.x > 0 && fp.x < s.width && fp.y > 0 && fp.y < s.height) {
      ctx.save();
      glowStroke(ctx, GREEN, 1.4, 4);
      ctx.beginPath();
      ctx.arc(fp.x, fp.y, 5.5 * sc, 0, Math.PI * 2);
      ctx.moveTo(fp.x - 15 * sc, fp.y);
      ctx.lineTo(fp.x - 5.5 * sc, fp.y);
      ctx.moveTo(fp.x + 5.5 * sc, fp.y);
      ctx.lineTo(fp.x + 15 * sc, fp.y);
      ctx.moveTo(fp.x, fp.y - 5.5 * sc);
      ctx.lineTo(fp.x, fp.y - 11 * sc);
      ctx.stroke();
      ctx.restore();
    }
  }

  // hit / kill marker
  if (s.hitMarker > 0.01 || s.killMarker > 0.01) {
    const k = s.killMarker > 0.01;
    const alpha = clamp01(k ? s.killMarker : s.hitMarker);
    const rr = (k ? 22 : 15) * sc;
    ctx.save();
    ctx.globalAlpha = alpha;
    glowStroke(ctx, k ? RED : "#ffffff", k ? 2.6 : 1.8, 8);
    const arm = (k ? 9 : 6) * sc;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      ctx.beginPath();
      ctx.moveTo(rx + sx * rr, ry + sy * rr);
      ctx.lineTo(rx + sx * (rr - arm), ry + sy * (rr - arm));
      ctx.stroke();
    }
    ctx.restore();
    if (k) label(ctx, "SPLASH", rx, ry - rr - 13 * sc, 10.5 * sc, RED, "center", 700);
  }
}

/* -------------------------------- radar -------------------------------- */

function drawRadar(ctx: CanvasRenderingContext2D, s: HudState, sc: number, cx: number, cy: number): void {
  const R = clamp(s.height * 0.085, 34, 58);
  const rx = cx;
  const ry = s.height - R - 24;
  const range = 3600;
  const hdg = s.heading * DEG;
  const cosH = Math.cos(hdg);
  const sinH = Math.sin(hdg);
  const toBlip = (pos: THREE.Vector3) => {
    const dx = pos.x - s.playerPos.x;
    const dz = pos.z - s.playerPos.z;
    const right = dx * cosH + dz * sinH;
    const fwd = dx * sinH - dz * cosH;
    const px = right / range;
    const py = fwd / range;
    const len = Math.hypot(px, py);
    if (len > 1) {
      return { x: rx + (px / len) * R * 0.94, y: ry - (py / len) * R * 0.94, edge: true, len };
    }
    return { x: rx + px * R, y: ry - py * R, edge: false, len };
  };

  ctx.save();
  // backing disc
  ctx.beginPath();
  ctx.arc(rx, ry, R + 6, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(4, 10, 18, 0.6)";
  ctx.fill();
  ctx.strokeStyle = "rgba(108, 196, 255, 0.28)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(rx, ry, R, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "rgba(108, 196, 255, 0.16)";
  ctx.beginPath();
  ctx.arc(rx, ry, R * 0.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(rx - R, ry);
  ctx.lineTo(rx + R, ry);
  ctx.moveTo(rx, ry - R);
  ctx.lineTo(rx, ry + R);
  ctx.stroke();

  // forward cone wedge
  ctx.fillStyle = "rgba(86, 231, 255, 0.07)";
  ctx.beginPath();
  ctx.moveTo(rx, ry);
  ctx.arc(rx, ry, R, -Math.PI / 2 - 0.6, -Math.PI / 2 + 0.6);
  ctx.closePath();
  ctx.fill();

  // sweep
  const sweep = s.time * 1.9;
  ctx.strokeStyle = "rgba(86, 231, 255, 0.5)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(rx, ry);
  ctx.lineTo(rx + Math.cos(sweep) * R, ry + Math.sin(sweep) * R);
  ctx.stroke();

  // blips
  for (const t of s.targets) {
    const b = toBlip(t.pos);
    const col = t.ally ? GREEN : t.hostile ? (t.selected ? CYAN_HOT : t.boss ? RED : AMBER) : DIM;
    ctx.globalAlpha = b.edge ? 0.45 : 1;
    if (t.boss) {
      ctx.fillStyle = col;
      ctx.fillRect(b.x - 3.5, b.y - 3.5, 7, 7);
    } else if (t.isObjective) {
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y - 4.5);
      ctx.lineTo(b.x + 4.5, b.y);
      ctx.lineTo(b.x, b.y + 4.5);
      ctx.lineTo(b.x - 4.5, b.y);
      ctx.closePath();
      ctx.stroke();
    } else {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(b.x, b.y, t.selected ? 3.2 : 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  // player
  ctx.fillStyle = CYAN;
  ctx.beginPath();
  ctx.moveTo(rx, ry - 5);
  ctx.lineTo(rx + 3.6, ry + 4);
  ctx.lineTo(rx, ry + 2);
  ctx.lineTo(rx - 3.6, ry + 4);
  ctx.closePath();
  ctx.fill();

  // range label
  label(ctx, "3.6KM", rx, ry + R + 12, 8 * sc, "rgba(185, 207, 228, 0.55)", "center");
  ctx.restore();
}

/* ------------------------------- status ------------------------------- */

function drawStatus(ctx: CanvasRenderingContext2D, s: HudState, sc: number, cx: number, cy: number): void {
  const R = clamp(s.height * 0.085, 34, 58);
  const ry = s.height - R - 24;
  const sideGap = R + 26 * sc;
  const barW = 108 * sc;

  // ---- left of radar: hull, shield, gun heat ----
  const lx = cx - sideGap - barW;
  let ly = ry - 31 * sc;
  // hull
  label(ctx, "HULL", lx, ly, 8.5 * sc, DIM);
  label(ctx, String(Math.round(s.hpFrac * 100)), lx + barW, ly, 8.5 * sc, s.hpFrac < 0.3 ? RED : INK, "right", 700);
  bar(ctx, lx, ly + 7 * sc, barW, 4.2 * sc, s.hpFrac, s.hpFrac < 0.3 ? RED : GREEN, "rgba(255,255,255,0.1)");
  ly += 18 * sc;
  // shield
  label(ctx, "SHIELD", lx, ly, 8.5 * sc, DIM);
  label(ctx, String(Math.round(s.shieldFrac * 100)), lx + barW, ly, 8.5 * sc, CYAN, "right", 700);
  bar(ctx, lx, ly + 7 * sc, barW, 4.2 * sc, s.shieldFrac, CYAN, "rgba(255,255,255,0.1)");
  ly += 18 * sc;
  // gun heat
  const heatCol = s.overheated ? RED : s.heat > 0.7 ? AMBER : "rgba(166, 247, 255, 0.85)";
  label(ctx, s.overheated ? "GUN OVERHEAT" : "GUN HEAT", lx, ly, 8.5 * sc, heatCol);
  bar(ctx, lx, ly + 7 * sc, barW, 4.2 * sc, s.heat, heatCol, "rgba(255,255,255,0.1)");
  ly += 18 * sc;
  const abCol = s.abLocked ? RED : s.abHeat > 0.75 ? AMBER : DIM;
  label(ctx, s.abLocked ? "AB LOCKED" : "AB HEAT", lx, ly, 8.5 * sc, abCol);
  bar(ctx, lx, ly + 7 * sc, barW, 4.2 * sc, s.abHeat, abCol, "rgba(255,255,255,0.1)");

  // ---- right of radar: weapon pips ----
  const px = cx + sideGap + 10 * sc;
  let py = ry - 50 * sc;
  const colW = 92 * sc;
  panel(ctx, px - 8 * sc, py - 12 * sc, colW + 8 * sc, 96 * sc, 5 * sc);

  // missiles
  label(ctx, "MSL", px, py, 8.5 * sc, DIM);
  for (let i = 0; i < s.missileMax; i++) {
    ctx.fillStyle = i < s.missiles ? AMBER : "rgba(255, 180, 92, 0.18)";
    ctx.fillRect(px + 30 * sc + i * 9 * sc, py - 3.5 * sc, 5 * sc, 8 * sc);
  }
  if (s.missileMax === 0) label(ctx, "EMPTY", px + 34 * sc, py, 8 * sc, RED);

  // flares
  py += 17 * sc;
  label(ctx, "FLR", px, py, 8.5 * sc, DIM);
  const flareReady = s.flareCd <= 0.001 && s.flares > 0;
  for (let i = 0; i < s.flareMax; i++) {
    ctx.fillStyle = i < s.flares ? GREEN : "rgba(94, 242, 160, 0.16)";
    ctx.beginPath();
    ctx.arc(px + 33 * sc + i * 9 * sc, py, 2.6 * sc, 0, Math.PI * 2);
    ctx.fill();
  }
  if (!flareReady && s.flares > 0) {
    bar(ctx, px + 30 * sc, py + 6 * sc, 56 * sc, 2 * sc, 1 - s.flareCd / Math.max(0.01, s.flareMaxCd), "rgba(94, 242, 160, 0.6)");
  }

  // ion
  py += 18 * sc;
  label(ctx, "ION", px, py, 8.5 * sc, s.ionCharge > 0.01 ? VIOLET : DIM);
  if (s.ionCharge > 0.01) {
    bar(ctx, px + 30 * sc, py + 3 * sc, 56 * sc, 4 * sc, s.ionCharge, VIOLET, "rgba(176,107,255,0.18)");
    if (s.ionCharge >= 1) label(ctx, "FIRE", px + 30 * sc, py - 8 * sc, 8 * sc, VIOLET, "center", 700);
  } else if (s.ionCd > 0.001) {
    bar(ctx, px + 30 * sc, py + 3 * sc, 56 * sc, 4 * sc, 1 - s.ionCd / Math.max(0.01, s.ionMaxCd), "rgba(176,107,255,0.45)", "rgba(176,107,255,0.12)");
  } else {
    label(ctx, "READY", px + 30 * sc, py, 8 * sc, VIOLET);
  }

  // shield burst
  py += 18 * sc;
  label(ctx, "AEGIS", px, py, 8.5 * sc, s.burstActive > 0 ? AMBER : DIM);
  if (s.burstActive > 0.001) {
    bar(ctx, px + 30 * sc, py + 3 * sc, 56 * sc, 4 * sc, s.burstActive / 2.2, AMBER, "rgba(255,180,92,0.15)");
  } else if (s.burstCd > 0.001) {
    bar(ctx, px + 30 * sc, py + 3 * sc, 56 * sc, 4 * sc, 1 - s.burstCd / Math.max(0.01, s.burstMaxCd), "rgba(255,180,92,0.45)", "rgba(255,180,92,0.12)");
  } else {
    label(ctx, "READY", px + 30 * sc, py, 8 * sc, AMBER);
  }

  // ---- boss bar above the radar ----
  if (s.boss) {
    const bw = Math.min(360 * sc, s.width * 0.46);
    const bx = cx - bw / 2;
    const by = ry - R - 42 * sc;
    panel(ctx, bx - 12 * sc, by - 22 * sc, bw + 24 * sc, 54 * sc, 6 * sc);
    label(ctx, s.boss.name, bx, by - 9 * sc, 10.5 * sc, RED, "left", 700, DISPLAY);
    label(ctx, `PHASE ${s.boss.phase}`, bx + bw, by - 9 * sc, 9 * sc, AMBER, "right", 700);
    if (s.boss.shieldFrac > 0.004) {
      bar(ctx, bx, by + 3 * sc, bw, 4 * sc, s.boss.shieldFrac, CYAN, "rgba(255,255,255,0.1)");
    }
    // segmented hull bar
    const segs = 24;
    const gap = 2;
    const segW = (bw - gap * (segs - 1)) / segs;
    const filled = s.boss.hpFrac * segs;
    for (let i = 0; i < segs; i++) {
      const f = clamp01(filled - i);
      ctx.fillStyle = "rgba(255,255,255,0.1)";
      ctx.fillRect(bx + i * (segW + gap), by + 10 * sc, segW, 6 * sc);
      if (f > 0) {
        ctx.fillStyle = f > 0.5 ? RED : "#ff8a5c";
        ctx.fillRect(bx + i * (segW + gap), by + 10 * sc, segW * f, 6 * sc);
      }
    }
  }
}

/* ------------------------------ warnings ------------------------------ */

function drawWarnings(ctx: CanvasRenderingContext2D, s: HudState, sc: number, cx: number, cy: number): void {
  const list: { text: string; color: string }[] = [];
  if (s.incoming > 0) {
    const blink = Math.sin(s.time * 16) > 0;
    list.push({ text: blink ? "MISSILE INBOUND  //  FLARE" : "MISSILE INBOUND", color: RED });
  }
  if (s.stalled) list.push({ text: "STALL  //  RELEASE BACK PRESSURE", color: RED });
  if (s.overspeed) list.push({ text: "OVERSPEED", color: AMBER });
  if (s.altitude < 1300 && s.playerVel.y < -8) list.push({ text: "PULL UP", color: RED });
  if (s.overheated) list.push({ text: "CANNON OVERHEAT", color: AMBER });
  for (const w of s.warnings) list.push({ text: w, color: AMBER });

  ctx.save();
  let y = cy - 96 * sc;
  for (const item of list) {
    const blink = item.color === RED ? 0.65 + 0.35 * Math.abs(Math.sin(s.time * 9)) : 1;
    ctx.globalAlpha = blink;
    label(ctx, item.text, cx, y, 13 * sc, item.color, "center", 700, DISPLAY);
    y -= 20 * sc;
  }
  ctx.restore();
}

/* --------------------------- corner readouts --------------------------- */

function drawFrameLabels(ctx: CanvasRenderingContext2D, s: HudState, sc: number): void {
  const pad = 16 * sc;

  // top-left: clock + score (kept clear of the HTML top bar on short screens)
  const tlY = Math.max(68 * sc, 62);
  panel(ctx, pad, tlY - 14 * sc, 142 * sc, 52 * sc, 5 * sc);
  const remain = s.timeLimit > 0 ? Math.max(0, s.timeLimit - s.clock) : s.clock;
  label(ctx, "MISSION CLOCK", pad + 10 * sc, tlY - 2 * sc, 7.5 * sc, DIM);
  label(ctx, formatClock(remain), pad + 10 * sc, tlY + 14 * sc, 17 * sc, remain < 30 && s.timeLimit > 0 ? RED : INK, "left", 700, DISPLAY);
  label(ctx, "SCORE", pad + 132 * sc, tlY - 2 * sc, 7.5 * sc, DIM, "right");
  label(ctx, String(Math.round(s.score)), pad + 132 * sc, tlY + 14 * sc, 13 * sc, AMBER, "right", 700);

  // top-right: objective + shield/hull mini (kept clear of the HTML pause button)
  const rx = s.width - pad;
  const ty = Math.max(68 * sc, 62);
  const obj = s.objectiveText;
  if (obj) {
    font(ctx, 9.5 * sc, 500, MONO);
    const wTxt = Math.min(250 * sc, Math.max(120 * sc, ctx.measureText(obj.toUpperCase()).width + 22 * sc));
    panel(ctx, rx - wTxt, ty - 14 * sc, wTxt, 34 * sc, 5 * sc);
    label(ctx, obj.toUpperCase(), rx - 10 * sc, ty + 1 * sc, 9.5 * sc, AMBER, "right");
    if (s.objectiveDetail) label(ctx, s.objectiveDetail.toUpperCase(), rx - 10 * sc, ty + 13 * sc, 8.5 * sc, DIM, "right");
  }

}
