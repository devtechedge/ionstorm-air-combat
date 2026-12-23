import type { Damageable, HitResult } from "@/game/core/types";
import { SHIELD_BURST } from "./weapons";

export interface DamageOptions {
  /** Multiplier applied to shield absorption (ion weapons strip shields faster). */
  shieldMul?: number;
  /** Skip shields entirely. */
  bypassShield?: boolean;
  /** Reduce incoming damage (shield burst, difficulty scaling). */
  reduction?: number;
}

/**
 * Applies damage shield-first. Shields absorb `amount * shieldMul`; overflow
 * carries into the hull with the same conversion so nothing is double counted.
 */
export function applyDamage(
  target: Damageable,
  amount: number,
  opts: DamageOptions = {},
): HitResult {
  const reduction = opts.reduction ?? 0;
  let incoming = Math.max(0, amount * (1 - reduction));
  let shieldDamage = 0;
  let hpDamage = 0;

  if (!opts.bypassShield && target.shield > 0) {
    const shieldMul = opts.shieldMul ?? 1;
    // `amount` is raw damage. Shields absorb `amount * shieldMul` shield points,
    // so a multiplier above 1 strips shields faster than it hurts the hull.
    const rawToStrip = target.shield / shieldMul;
    if (incoming <= rawToStrip) {
      target.shield -= incoming * shieldMul;
      shieldDamage = incoming * shieldMul;
      incoming = 0;
    } else {
      shieldDamage = target.shield;
      incoming -= rawToStrip;
      target.shield = 0;
    }
  }

  if (incoming > 0) {
    hpDamage = Math.min(target.hp, incoming);
    target.hp -= incoming;
  }

  const killed = target.alive && (target.hp <= 0 || target.shield < 0);
  if (target.hp <= 0) {
    target.hp = 0;
    target.shield = 0;
    target.alive = false;
  }

  return {
    target,
    damage: hpDamage,
    shieldDamage,
    killed: killed && !target.alive,
  };
}

/** Damage multiplier during the player shield-burst window. */
export function shieldBurstReduction(active: boolean): number {
  return active ? SHIELD_BURST.absorb : 0;
}

export function recoverShield(target: Damageable, amountPerSec: number, dt: number, delayAfterHit: boolean, sinceHit: number, delay = 4): void {
  if (!target.alive) return;
  if (delayAfterHit && sinceHit < delay) return;
  target.shield = Math.min(target.maxShield, target.shield + amountPerSec * dt);
}
