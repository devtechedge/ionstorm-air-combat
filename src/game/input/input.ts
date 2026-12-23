import { clamp } from "@/game/core/math";

export type VirtualButton =
  | "cannon"
  | "missile"
  | "ion"
  | "flare"
  | "shield"
  | "afterburner";

export interface InputFrame {
  /** -1 nose down .. +1 nose up (before user invert setting). */
  pitch: number;
  /** -1 bank right .. +1 bank left (matches the flight model's roll axis). */
  roll: number;
  /** -1 nose right .. +1 nose left. */
  yaw: number;
  /** Held throttle trim keys, -1 down .. +1 up. */
  throttleAxis: number;
  /** One-frame throttle trim from the mouse wheel / gamepad d-pad. */
  throttleStep: number;
  /** Absolute throttle 0..1 from the on-screen touch lever, if engaged. */
  throttleTouch?: number | null;
  afterburner: boolean;
  cannon: boolean;
  missile: boolean;
  missilePressed: boolean;
  ion: boolean;
  flarePressed: boolean;
  shieldPressed: boolean;
  targetPressed: boolean;
  cameraPressed: boolean;
  pausePressed: boolean;
}

export interface TouchInputState {
  x: number;
  y: number;
  active: boolean;
  /** Absolute throttle 0..1 while the on-screen lever is engaged. */
  throttle: number | null;
}

interface EdgeState {
  missile: boolean;
  flare: boolean;
  shield: boolean;
  target: boolean;
  camera: boolean;
  pause: boolean;
}

const CONTROL_CODES = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "KeyQ",
  "KeyE",
  "KeyF",
  "KeyG",
  "KeyR",
  "KeyT",
  "KeyV",
  "KeyB",
  "KeyC",
  "KeyP",
  "KeyZ",
  "KeyX",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Space",
  "Tab",
  "ShiftLeft",
  "ShiftRight",
  "Escape",
]);

function blank(): InputFrame {
  return {
    pitch: 0,
    roll: 0,
    yaw: 0,
    throttleAxis: 0,
    throttleStep: 0,
    afterburner: false,
    cannon: false,
    missile: false,
    missilePressed: false,
    ion: false,
    flarePressed: false,
    shieldPressed: false,
    targetPressed: false,
    cameraPressed: false,
    pausePressed: false,
  };
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

/**
 * Unified pilot input: keyboard, mouse, gamepad and the virtual touch bus.
 * Everything is polled once per frame through `sample()`. Edge actions are
 * latched so a quick tap between frames is never lost.
 */
export class InputManager {
  readonly touch: TouchInputState = { x: 0, y: 0, active: false, throttle: null };
  private keys = new Set<string>();
  private edges: EdgeState = {
    missile: false,
    flare: false,
    shield: false,
    target: false,
    camera: false,
    pause: false,
  };
  private virtualDown: Record<VirtualButton, boolean> = {
    cannon: false,
    missile: false,
    ion: false,
    flare: false,
    shield: false,
    afterburner: false,
  };
  private rightDown = false;
  private wheelStep = 0;
  private padPrev: boolean[] = [];
  private canvas: HTMLElement;
  private onKeyDown: (e: KeyboardEvent) => void;
  private onKeyUp: (e: KeyboardEvent) => void;
  private onBlur: () => void;
  private onMouseDown: (e: MouseEvent) => void;
  private onMouseUp: (e: MouseEvent) => void;
  private onContext: (e: Event) => void;
  private onWheel: (e: WheelEvent) => void;

  constructor(canvas: HTMLElement) {
    this.canvas = canvas;

    this.onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      const code = e.code;
      if (CONTROL_CODES.has(code)) e.preventDefault();
      if (code === "Tab" || code === "Space" || code.startsWith("Arrow")) e.preventDefault();
      this.keys.add(code);
      if (e.repeat) return;
      switch (code) {
        case "KeyF":
          this.edges.missile = true;
          break;
        case "KeyV":
        case "KeyB":
          this.edges.flare = true;
          break;
        case "KeyG":
          this.edges.shield = true;
          break;
        case "KeyT":
        case "Tab":
          this.edges.target = true;
          break;
        case "KeyC":
          this.edges.camera = true;
          break;
        case "Escape":
        case "KeyP":
          this.edges.pause = true;
          break;
      }
    };

    this.onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };

    this.onBlur = () => {
      this.keys.clear();
      this.rightDown = false;
      this.releaseAllVirtual();
    };

    this.onMouseDown = (e: MouseEvent) => {
      if (isTyping(e.target)) return;
      if (e.button === 2) {
        e.preventDefault();
        this.rightDown = true;
        this.edges.missile = true;
      }
    };

    this.onMouseUp = (e: MouseEvent) => {
      if (e.button === 2) this.rightDown = false;
    };

    this.onContext = (e: Event) => e.preventDefault();

    this.onWheel = (e: WheelEvent) => {
      if (isTyping(e.target)) return;
      e.preventDefault();
      // Scroll up = throttle up. Each notch moves the lever by ~6%.
      this.wheelStep = clamp(this.wheelStep + (-e.deltaY / 100) * 0.06, -0.3, 0.3);
    };

    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    this.canvas.addEventListener("mousedown", this.onMouseDown);
    window.addEventListener("mouseup", this.onMouseUp);
    this.canvas.addEventListener("contextmenu", this.onContext);
    this.canvas.addEventListener("wheel", this.onWheel, { passive: false });
  }

  /* -------------------------- virtual touch bus -------------------------- */

  pressVirtual(button: VirtualButton): void {
    this.virtualDown[button] = true;
    if (button === "missile") this.edges.missile = true;
    if (button === "flare") this.edges.flare = true;
    if (button === "shield") this.edges.shield = true;
  }

  releaseVirtual(button: VirtualButton): void {
    this.virtualDown[button] = false;
  }

  releaseAllVirtual(): void {
    for (const k of Object.keys(this.virtualDown) as VirtualButton[]) {
      this.virtualDown[k] = false;
    }
    this.touch.active = false;
    this.touch.x = 0;
    this.touch.y = 0;
  }

  setStick(x: number, y: number, active: boolean): void {
    this.touch.x = clamp(x, -1, 1);
    this.touch.y = clamp(y, -1, 1);
    this.touch.active = active;
    if (!active) {
      this.touch.x = 0;
      this.touch.y = 0;
    }
  }

  setThrottle(v: number | null): void {
    this.touch.throttle = v === null ? null : clamp(v, 0, 1);
  }

  /** Queues one of the bus-driven edge actions (used by the HUD target button). */
  queueTarget(): void {
    this.edges.target = true;
  }

  /* ------------------------------- sampling ------------------------------ */

  sample(): InputFrame {
    const f = blank();
    const k = this.keys;

    let pitch = 0;
    let roll = 0;
    let yaw = 0;

    // Keyboard (flight-stick convention: S / Down pulls the nose up).
    if (k.has("KeyS") || k.has("ArrowDown")) pitch += 1;
    if (k.has("KeyW") || k.has("ArrowUp")) pitch -= 1;
    if (k.has("KeyA") || k.has("ArrowLeft")) roll += 1;
    if (k.has("KeyD") || k.has("ArrowRight")) roll -= 1;
    if (k.has("KeyQ")) yaw += 1;
    if (k.has("KeyE")) yaw -= 1;

    // Touch stick overrides additive keyboard if active.
    if (this.touch.active) {
      const ax = Math.abs(this.touch.x) < 0.04 ? 0 : this.touch.x;
      const ay = Math.abs(this.touch.y) < 0.04 ? 0 : this.touch.y;
      if (ax !== 0) roll = -ax;
      if (ay !== 0) pitch = ay;
    }

    // Gamepad.
    let padCannon = false;
    let padMissile = false;
    let padIon = false;
    let padAb = false;
    let padThrottle = 0;
    let padMissileEdge = false;
    let padFlare = false;
    let padShield = false;
    let padTarget = false;
    let padCamera = false;
    let padPause = false;

    if (typeof navigator !== "undefined" && navigator.getGamepads) {
      let pad: Gamepad | null = null;
      try {
        const pads = navigator.getGamepads();
        for (const p of pads) {
          if (p && p.connected) {
            pad = p;
            break;
          }
        }
      } catch {
        pad = null;
      }
      if (pad) {
        const dz = (v: number) => (Math.abs(v) < 0.14 ? 0 : (v - Math.sign(v) * 0.14) / 0.86);
        const lx = dz(pad.axes[0] ?? 0);
        const ly = dz(pad.axes[1] ?? 0);
        const rx = dz(pad.axes[2] ?? 0);
        if (Math.abs(lx) > 0.01) roll = -lx;
        if (Math.abs(ly) > 0.01) pitch = ly;
        if (Math.abs(rx) > 0.01) yaw = -rx;
        if (Math.abs(lx) <= 0.01 && Math.abs(rx) <= 0.01 && pad.axes.length >= 4) {
          // fall back to a combined axis if the pad exposes only two sticks
        }
        const b = (i: number) => !!pad!.buttons[i]?.pressed;
        padCannon = b(7);
        padMissile = b(6);
        padIon = b(4);
        padAb = b(0);
        padThrottle = (b(12) ? 1 : 0) - (b(13) ? 1 : 0);
        const prev = this.padPrev;
        const nowDown = (i: number) => b(i) && !prev[i];
        padMissileEdge = nowDown(6);
        padFlare = nowDown(2);
        padShield = nowDown(1);
        padTarget = nowDown(5);
        padCamera = nowDown(3);
        padPause = nowDown(9);
        this.padPrev = pad.buttons.map((x) => x.pressed);
      } else {
        this.padPrev = [];
      }
    }

    f.pitch = clamp(pitch, -1, 1);
    f.roll = clamp(roll, -1, 1);
    f.yaw = clamp(yaw, -1, 1);

    const kThr = (k.has("KeyX") ? 1 : 0) - (k.has("KeyZ") ? 1 : 0);
    f.throttleAxis = clamp(kThr + padThrottle, -1, 1);
    f.throttleStep = this.wheelStep;
    this.wheelStep = 0;
    // Gamepad d-pad trim is applied as a frame step as well.
    if (padThrottle !== 0) f.throttleStep += padThrottle * 0.035;

    f.afterburner = k.has("ShiftLeft") || k.has("ShiftRight") || this.virtualDown.afterburner || padAb;
    f.cannon = k.has("Space") || this.virtualDown.cannon || padCannon;
    f.missile = k.has("KeyF") || this.rightDown || this.virtualDown.missile || padMissile;
    f.ion = k.has("KeyR") || this.virtualDown.ion || padIon;

    f.missilePressed = this.edges.missile || padMissileEdge;
    f.flarePressed = this.edges.flare || padFlare;
    f.shieldPressed = this.edges.shield || padShield;
    f.targetPressed = this.edges.target || padTarget;
    f.cameraPressed = this.edges.camera || padCamera;
    f.pausePressed = this.edges.pause || padPause;

    this.edges.missile = false;
    this.edges.flare = false;
    this.edges.shield = false;
    this.edges.target = false;
    this.edges.camera = false;
    this.edges.pause = false;

    return f;
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    this.canvas.removeEventListener("mousedown", this.onMouseDown);
    window.removeEventListener("mouseup", this.onMouseUp);
    this.canvas.removeEventListener("contextmenu", this.onContext);
    this.canvas.removeEventListener("wheel", this.onWheel);
    this.keys.clear();
  }
}
