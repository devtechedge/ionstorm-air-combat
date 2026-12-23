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
  const w = 320;
  const h = 224;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;

  const CY = "#7ee9ff";
  const DIMC = "rgba(126,233,255,0.58)";
  const AMB = "#ffb45c";
  const GRN = "#5ef2a0";
  const VIO = "#c39bff";
  const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

  // phosphor background with a soft centre glow
  const bg = g.createRadialGradient(w / 2, h / 2, 18, w / 2, h / 2, w * 0.72);
  bg.addColorStop(0, "#092434");
  bg.addColorStop(1, "#030a12");
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);

  // CRT scanlines
  g.fillStyle = "rgba(86,231,255,0.05)";
  for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);

  // header bar
  g.fillStyle = "rgba(86,231,255,0.17)";
  g.fillRect(5, 5, w - 10, 24);
  g.textBaseline = "middle";
  g.font = `700 13px ${MONO}`;
  g.fillStyle = CY;
  const title = variant === "radar" ? "RDR // 40KM" : variant === "systems" ? "SYS // VX-9" : "WPN // VX-9";
  g.fillText(title, 13, 18);
  g.fillStyle = GRN;
  g.textAlign = "right";
  g.fillText("LIVE ●", w - 12, 18);
  g.textAlign = "left";

  if (variant === "radar") {
    const cxr = w / 2;
    const cyr = 128;
    const maxR = 80;
    g.strokeStyle = "rgba(86,231,255,0.3)";
    g.lineWidth = 1;
    for (let r = 27; r <= maxR; r += 27) {
      g.beginPath();
      g.arc(cxr, cyr, r, 0, Math.PI * 2);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(cxr - maxR, cyr);
    g.lineTo(cxr + maxR, cyr);
    g.moveTo(cxr, cyr - maxR);
    g.lineTo(cxr, cyr + maxR);
    g.stroke();
    // sweep wedge
    g.save();
    g.beginPath();
    g.arc(cxr, cyr, maxR, -Math.PI * 0.8, -Math.PI * 0.22);
    g.lineTo(cxr, cyr);
    g.closePath();
    const sweep = g.createRadialGradient(cxr, cyr, 4, cxr, cyr, maxR);
    sweep.addColorStop(0, "rgba(86,231,255,0.58)");
    sweep.addColorStop(1, "rgba(86,231,255,0)");
    g.fillStyle = sweep;
    g.fill();
    g.strokeStyle = "rgba(126,233,255,0.9)";
    g.beginPath();
    g.moveTo(cxr, cyr);
    g.lineTo(cxr + Math.cos(-Math.PI * 0.22) * maxR, cyr + Math.sin(-Math.PI * 0.22) * maxR);
    g.stroke();
    g.restore();
    // contacts
    g.fillStyle = AMB;
    g.fillRect(cxr + 32, cyr - 32, 6, 6);
    g.fillRect(cxr - 50, cyr + 14, 6, 6);
    g.fillRect(cxr + 12, cyr + 46, 6, 6);
    g.fillRect(cxr - 34, cyr - 52, 6, 6);
    g.fillStyle = GRN;
    g.fillRect(cxr - 20, cyr + 28, 6, 6);
    // ownship chevron
    g.fillStyle = CY;
    g.beginPath();
    g.moveTo(cxr, cyr - 8);
    g.lineTo(cxr + 6, cyr + 6);
    g.lineTo(cxr, cyr + 3);
    g.lineTo(cxr - 6, cyr + 6);
    g.closePath();
    g.fill();
    g.font = `700 11px ${MONO}`;
    g.fillStyle = DIMC;
    g.fillText("N", cxr - 4, 46);
  } else if (variant === "systems") {
    // shield row
    g.font = `700 13px ${MONO}`;
    g.fillStyle = DIMC;
    g.fillText("SHIELD", 14, 50);
    g.fillStyle = CY;
    g.textAlign = "right";
    g.fillText("84%", w - 14, 50);
    g.textAlign = "left";
    for (let i = 0; i < 11; i++) {
      g.fillStyle = i < 9 ? CY : "rgba(126,233,255,0.2)";
      g.fillRect(14 + i * 27, 62, 21, 7);
    }
    // engine row
    g.fillStyle = DIMC;
    g.fillText("ENGINE", 14, 92);
    g.fillStyle = GRN;
    g.textAlign = "right";
    g.fillText("NOMINAL", w - 14, 92);
    g.textAlign = "left";
    // bar graph
    const bars = [34, 52, 44, 62, 56, 70, 48, 58, 40, 50];
    for (let i = 0; i < bars.length; i++) {
      const bh = bars[i];
      g.fillStyle = i === 5 ? AMB : "rgba(94,242,160,0.78)";
      g.fillRect(14 + i * 29.5, 166 - bh, 20, bh);
      g.fillStyle = "rgba(94,242,160,0.16)";
      g.fillRect(14 + i * 29.5, 167, 20, 2);
    }
    // footer
    g.fillStyle = "rgba(86,231,255,0.1)";
    g.fillRect(5, 180, w - 10, 1);
    g.font = `700 12px ${MONO}`;
    g.fillStyle = CY;
    g.fillText("VX-9 // LINK OK", 14, 200);
    g.fillStyle = GRN;
    g.textAlign = "right";
    g.fillText("HYD 1.2K", w - 14, 200);
    g.textAlign = "left";
  } else {
    const row = (y: number, name: string, value: string, color: string) => {
      g.font = `700 13px ${MONO}`;
      g.fillStyle = DIMC;
      g.fillText(name, 14, y);
      g.fillStyle = color;
      g.textAlign = "right";
      g.fillText(value, 196, y);
      g.textAlign = "left";
      g.fillStyle = "rgba(86,231,255,0.09)";
      g.fillRect(14, y + 11, 184, 1);
    };
    row(48, "CANNON", "1200", CY);
    row(74, "MISSILE", "04", AMB);
    row(100, "ION", "READY", VIO);
    // loadout pips (missiles) and flares
    for (let i = 0; i < 4; i++) {
      g.fillStyle = AMB;
      g.fillRect(208 + i * 14, 62, 8, 13);
    }
    for (let i = 0; i < 6; i++) {
      g.fillStyle = GRN;
      g.beginPath();
      g.arc(212 + i * 14, 90, 3.4, 0, Math.PI * 2);
      g.fill();
    }
    // lock reticle panel
    g.strokeStyle = "rgba(255,180,92,0.85)";
    g.lineWidth = 2;
    const bx = 212;
    const by = 104;
    const bw = 92;
    const bh = 78;
    const k = 14;
    const corner = (x: number, y: number, dx: number, dy: number) => {
      g.beginPath();
      g.moveTo(x + dx * k, y);
      g.lineTo(x, y);
      g.lineTo(x, y + dy * k);
      g.stroke();
    };
    corner(bx, by, 1, 1);
    corner(bx + bw, by, -1, 1);
    corner(bx, by + bh, 1, -1);
    corner(bx + bw, by + bh, -1, -1);
    g.beginPath();
    g.arc(bx + bw / 2, by + bh / 2, 15, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.moveTo(bx + bw / 2 - 24, by + bh / 2);
    g.lineTo(bx + bw / 2 + 24, by + bh / 2);
    g.moveTo(bx + bw / 2, by + bh / 2 - 24);
    g.lineTo(bx + bw / 2, by + bh / 2 + 24);
    g.stroke();
    g.font = `700 11px ${MONO}`;
    g.fillStyle = AMB;
    g.textAlign = "center";
    g.fillText("TGT LOCK", bx + bw / 2, by + bh + 12);
    g.textAlign = "left";
    g.font = `700 12px ${MONO}`;
    g.fillStyle = DIMC;
    g.fillText("HOSTILE x3", 14, 200);
    g.fillStyle = GRN;
    g.textAlign = "right";
    g.fillText("RNG 2.4KM", 196, 200);
    g.textAlign = "left";
  }

  // hairline frame
  g.strokeStyle = "rgba(126,233,255,0.55)";
  g.lineWidth = 2;
  g.strokeRect(3, 3, w - 6, h - 6);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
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
