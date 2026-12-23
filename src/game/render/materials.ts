import * as THREE from "three";
import { mulberry32 } from "@/game/core/math";

/** Soft radial glow used for engines, tracers, flares and lenses. */
export function glowTexture(soft = 0.0): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  const inner = Math.round(255 * (1 - soft * 0.5));
  grad.addColorStop(0, `rgba(255,255,255,1)`);
  grad.addColorStop(0.18, `rgba(${inner},${inner},${inner},0.92)`);
  grad.addColorStop(0.45, "rgba(255,255,255,0.28)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Billowing cloud puff: several overlapping soft lobes, used by the cloud points. */
export function cloudTexture(seed = 7): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const rng = mulberry32(seed);
  g.clearRect(0, 0, size, size);
  for (let i = 0; i < 16; i++) {
    const a = rng() * Math.PI * 2;
    const r = rng() * size * 0.24;
    const x = size / 2 + Math.cos(a) * r;
    const y = size / 2 + Math.sin(a) * r * 0.7;
    const rad = size * (0.16 + rng() * 0.2);
    const grad = g.createRadialGradient(x, y, 0, x, y, rad);
    grad.addColorStop(0, "rgba(255,255,255,0.34)");
    grad.addColorStop(0.55, "rgba(255,255,255,0.16)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Metallic skin with deterministic panel seams, rivets and a hazard accent. */
export function panelTexture(base: string, line: string, accent = "#56e7ff", seed = 3): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const rng = mulberry32(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);

  // subtle brushed-metal gradient
  const grad = g.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, "rgba(255,255,255,0.10)");
  grad.addColorStop(0.5, "rgba(255,255,255,0)");
  grad.addColorStop(1, "rgba(0,0,0,0.18)");
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);

  g.strokeStyle = line;
  g.lineWidth = 1.2;
  for (let i = 0; i < 10; i++) {
    const horizontal = rng() > 0.5;
    const p = Math.floor(rng() * size) + 0.5;
    g.beginPath();
    if (horizontal) {
      g.moveTo(0, p);
      g.lineTo(size, p);
    } else {
      g.moveTo(p, 0);
      g.lineTo(p, size);
    }
    g.stroke();
  }
  // rectangular access hatches
  for (let i = 0; i < 5; i++) {
    const w = 26 + rng() * 38;
    const h = 16 + rng() * 24;
    const x = rng() * (size - w);
    const y = rng() * (size - h);
    g.strokeRect(x + 0.5, y + 0.5, w, h);
    g.fillStyle = "rgba(0,0,0,0.16)";
    g.fillRect(x + 2, y + 2, w - 4, h - 4);
  }
  // rivets along the seams
  g.fillStyle = line;
  for (let i = 0; i < 70; i++) {
    g.globalAlpha = 0.5;
    g.fillRect(rng() * size, rng() * size, 1.4, 1.4);
  }
  g.globalAlpha = 1;

  // accent stripe
  g.fillStyle = accent;
  g.globalAlpha = 0.85;
  g.fillRect(0, size - 10, size, 3);
  g.fillRect(0, size - 18, size * 0.35, 2);
  g.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** Emissive cockpit MFD screen: radar sweep, bars and text-like glyph blocks. */
export function mfdTexture(variant: "radar" | "systems" | "weapons"): THREE.CanvasTexture {
  const w = 256;
  const h = 192;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = "#04121c";
  g.fillRect(0, 0, w, h);

  // scanlines
  g.fillStyle = "rgba(86,231,255,0.05)";
  for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);

  g.strokeStyle = "rgba(86,231,255,0.35)";
  g.fillStyle = "rgba(86,231,255,0.85)";
  g.lineWidth = 1.5;
  g.font = "10px monospace";

  if (variant === "radar") {
    g.beginPath();
    for (let r = 24; r < 92; r += 22) {
      g.moveTo(128 + r, 104);
      g.arc(128, 104, r, 0, Math.PI * 2);
    }
    g.stroke();
    g.beginPath();
    g.moveTo(36, 104);
    g.lineTo(220, 104);
    g.moveTo(128, 12);
    g.lineTo(128, 186);
    g.stroke();
    const sweep = g.createLinearGradient(128, 104, 200, 40);
    sweep.addColorStop(0, "rgba(86,231,255,0.55)");
    sweep.addColorStop(1, "rgba(86,231,255,0)");
    g.fillStyle = sweep;
    g.beginPath();
    g.moveTo(128, 104);
    g.arc(128, 104, 92, -1.1, -0.2);
    g.closePath();
    g.fill();
    g.fillStyle = "#ffb45c";
    g.fillRect(160, 76, 4, 4);
    g.fillRect(98, 124, 4, 4);
    g.fillText("SCAN 40KM", 8, 16);
  } else if (variant === "systems") {
    g.fillText("SHIELD 84%", 12, 22);
    g.fillRect(12, 30, 160, 8);
    g.fillRect(12, 30, 134, 8);
    g.fillText("ENGINE NOMINAL", 12, 62);
    g.fillText("HYD 1.2K", 12, 84);
    for (let i = 0; i < 6; i++) {
      g.fillStyle = i < 4 ? "rgba(86,231,255,0.8)" : "rgba(86,231,255,0.2)";
      g.fillRect(12 + i * 22, 104, 14, 30);
    }
    g.fillStyle = "rgba(94,242,160,0.9)";
    g.fillRect(12, 152, 92, 6);
    g.fillStyle = "rgba(86,231,255,0.85)";
    g.fillText("VX-9 // LINK OK", 12, 180);
  } else {
    g.fillText("CANNON  1200", 12, 22);
    g.fillText("MISSILE 04", 12, 44);
    g.fillText("ION  READY", 12, 66);
    g.fillStyle = "rgba(255,180,92,0.9)";
    g.fillRect(12, 80, 210, 3);
    g.fillStyle = "rgba(86,231,255,0.85)";
    g.fillText("TGT LOCK", 12, 104);
    g.strokeStyle = "rgba(255,180,92,0.9)";
    g.strokeRect(150, 96, 76, 48);
    g.beginPath();
    g.moveTo(188, 96);
    g.lineTo(188, 144);
    g.moveTo(150, 120);
    g.lineTo(226, 120);
    g.stroke();
    g.fillText("HOSTILE x3", 12, 172);
  }

  g.strokeStyle = "rgba(86,231,255,0.6)";
  g.lineWidth = 2;
  g.strokeRect(3, 3, w - 6, h - 6);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Diagonal hazard stripes for platforms and harvesters. */
export function hazardTexture(colorA = "#ffb45c", colorB = "#0a1220"): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = colorB;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = colorA;
  g.globalAlpha = 0.85;
  for (let i = -64; i < 64; i += 16) {
    g.beginPath();
    g.moveTo(i, 64);
    g.lineTo(i + 8, 64);
    g.lineTo(i + 72, 0);
    g.lineTo(i + 64, 0);
    g.closePath();
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
