import type { EnemyKind } from "@/game/core/types";

export type SpawnKind = EnemyKind | "pod";

export type Trigger =
  | { kind: "time"; at: number }
  | { kind: "objective"; id: string }
  | { kind: "kills"; tag: string; count: number };

export interface SpawnDef {
  kind: SpawnKind;
  tag: string;
  count: number;
  position: [number, number, number];
  spread?: number;
  heading?: number;
  striker?: boolean;
  /** For pods: which side of the boss (-1 left, +1 right). */
  side?: number;
}

export interface WaveDef {
  id: string;
  trigger: Trigger;
  spawns: SpawnDef[];
  callout?: string;
  calloutKind?: "info" | "warn" | "good";
}

export type ObjectiveKind =
  | "destroy"
  | "disable"
  | "reach"
  | "protect"
  | "survive"
  | "accuracy";

export interface ObjectiveDef {
  id: string;
  label: string;
  kind: ObjectiveKind;
  target: number;
  optional?: boolean;
  tag?: string;
  waypoint?: [number, number, number];
  radius?: number;
  protectId?: string;
  /** For optional protect objectives: required hull fraction at mission end. */
  minFraction?: number;
  requires?: string[];
}

export interface StructureDef {
  id: string;
  name: string;
  kind: "platform" | "harvester" | "rig" | "ally" | "tether" | "beacon";
  team: "ally" | "hostile";
  position: [number, number, number];
  radius: number;
  hp: number;
  shield?: number;
  targetable: boolean;
  essential?: boolean;
  patrol?: { center: [number, number, number]; radius: number; height: number };
}

export type Weather = "clear" | "storm" | "ion" | "eclipse";

export interface MissionDef {
  id: string;
  number: number;
  name: string;
  codename: string;
  tagline: string;
  brief: string;
  intel: string[];
  location: string;
  clock: string;
  objectives: ObjectiveDef[];
  structures: StructureDef[];
  waves: WaveDef[];
  start: { position: [number, number, number]; heading: number; speed: number; throttle: number };
  timeLimit: number;
  arena: { center: [number, number, number]; radius: number; floor: number; ceiling: number };
  weather: Weather;
  lightning: boolean;
  enemySummary: string;
  medalScore: { bronze: number; silver: number; gold: number };
}

const ARENA = {
  center: [0, 4300, -2600] as [number, number, number],
  radius: 7200,
  floor: 900,
  ceiling: 11000,
};

export const MISSIONS: MissionDef[] = [
  {
    id: "redline",
    number: 1,
    name: "Redline",
    codename: "OP. 01",
    tagline: "Training sortie over the Veyra cloud deck.",
    brief:
      "You are cleared for a solo shakedown of the VX-9 Wraith above the Veyra Expanse. Fly the ridge line, clear the target drones with the nose cannon, then break the two bandit interceptors that gate the extraction corridor.",
    intel: [
      "Flight computer holds trim: steer with bank, pull to tighten the turn.",
      "Cannon rounds travel; put the reticle ahead of moving drones.",
      "Hold the missile button inside the lock cone to acquire, release or tap again to fire once locked.",
      "Flare when a launch warning sounds and break across the missile.",
    ],
    location: "Veyra Expanse / western cloud shelf",
    clock: "05:40 local",
    objectives: [
      {
        id: "wp1",
        label: "Track the shelf to checkpoint ALPHA",
        kind: "reach",
        target: 1,
        waypoint: [0, 4300, -2400],
        radius: 340,
      },
      {
        id: "drill",
        label: "Clear the training drones",
        kind: "destroy",
        target: 5,
        tag: "training",
      },
      {
        id: "bandit",
        label: "Break the bandit interceptors",
        kind: "destroy",
        target: 2,
        tag: "bandit",
      },
      {
        id: "extract",
        label: "Reach the extraction corridor",
        kind: "reach",
        target: 1,
        waypoint: [0, 4400, -7000],
        radius: 560,
        requires: ["bandit"],
      },
      {
        id: "opt-cannon",
        label: "Cannon accuracy above 45%",
        kind: "accuracy",
        target: 0.45,
        optional: true,
      },
    ],
    structures: [],
    waves: [
      {
        id: "w1",
        trigger: { kind: "time", at: 0 },
        callout: "Training drones ahead. Weapons free.",
        spawns: [
          { kind: "scout", tag: "training", count: 3, position: [-260, 4400, -3000], spread: 320 },
        ],
      },
      {
        id: "w2",
        trigger: { kind: "kills", tag: "training", count: 2 },
        callout: "Second drone flight launched.",
        spawns: [
          { kind: "scout", tag: "training", count: 2, position: [520, 4480, -3900], spread: 280 },
        ],
      },
      {
        id: "w3",
        trigger: { kind: "objective", id: "drill" },
        callout: "Bandit interceptors inbound. They will shoot back.",
        calloutKind: "warn",
        spawns: [
          {
            kind: "interceptor",
            tag: "bandit",
            count: 2,
            position: [0, 4600, -4900],
            spread: 420,
            heading: 180,
          },
        ],
      },
    ],
    start: { position: [0, 4300, 600], heading: 0, speed: 235, throttle: 0.78 },
    timeLimit: 720,
    arena: ARENA,
    weather: "clear",
    lightning: false,
    enemySummary: "5 Wisp scouts, 2 Rake interceptors",
    medalScore: { bronze: 900, silver: 1600, gold: 2400 },
  },
  {
    id: "cloudbreak",
    number: 2,
    name: "Cloudbreak",
    codename: "OP. 02",
    tagline: "Hold the Aerie transit platform against three raider waves.",
    brief:
      "A raider swarm is converging on the Aerie transit platform anchored inside a cumulonimbus tower. Keep the platform alive through three escalating waves and break the lance battery before it can gut the deck.",
    intel: [
      "Raiders fly straight for the platform. Intercept them before they settle into firing runs.",
      "The platform's point-defence cannot stop everything. Prioritise the lance battery.",
      "Lightning cells build inside the tower. Watch the storm warning and avoid charged cloud.",
    ],
    location: "Aerie Transit Platform / storm cell BR-07",
    clock: "17:12 local",
    objectives: [
      {
        id: "protect",
        label: "Keep the Aerie platform alive",
        kind: "protect",
        target: 1,
        protectId: "platform",
      },
      {
        id: "raiders",
        label: "Break all three raider waves",
        kind: "destroy",
        target: 11,
        tag: "raider",
      },
      {
        id: "opt-platform",
        label: "Finish with platform integrity above 70%",
        kind: "protect",
        target: 1,
        protectId: "platform",
        minFraction: 0.7,
        optional: true,
      },
    ],
    structures: [
      {
        id: "platform",
        name: "Aerie Transit Platform",
        kind: "platform",
        team: "ally",
        position: [0, 3820, -2800],
        radius: 120,
        hp: 4500,
        shield: 900,
        targetable: true,
        essential: true,
      },
    ],
    waves: [
      {
        id: "w1",
        trigger: { kind: "time", at: 0 },
        callout: "Wave one: scout flight. They are gunning for the platform.",
        spawns: [
          {
            kind: "scout",
            tag: "raider",
            count: 4,
            position: [-1500, 4400, -1900],
            spread: 380,
            striker: true,
          },
        ],
      },
      {
        id: "w2",
        trigger: { kind: "kills", tag: "raider", count: 4 },
        callout: "Wave two: interceptors inbound from the east.",
        calloutKind: "warn",
        spawns: [
          {
            kind: "interceptor",
            tag: "raider",
            count: 4,
            position: [1600, 4500, -3100],
            spread: 420,
            striker: true,
            heading: 90,
          },
        ],
      },
      {
        id: "w3",
        trigger: { kind: "kills", tag: "raider", count: 8 },
        callout: "Wave three: lance batteries in the cloud shadow.",
        calloutKind: "warn",
        spawns: [
          {
            kind: "lance",
            tag: "raider",
            count: 2,
            position: [-1000, 4600, -3900],
            spread: 500,
            striker: true,
          },
          {
            kind: "scout",
            tag: "raider",
            count: 1,
            position: [900, 4300, -3600],
            striker: true,
          },
        ],
      },
    ],
    start: { position: [0, 4400, 900], heading: 0, speed: 245, throttle: 0.8 },
    timeLimit: 900,
    arena: { ...ARENA, radius: 6500 },
    weather: "storm",
    lightning: true,
    enemySummary: "5 Wisp scouts, 4 Rake interceptors, 2 Lance batteries",
    medalScore: { bronze: 1400, silver: 2300, gold: 3300 },
  },
  {
    id: "iondiv",
    number: 3,
    name: "Ion Divide",
    codename: "OP. 03",
    tagline: "Disable the storm harvesters and shield Kestrel 2.",
    brief:
      "Three storm-harvesting pylons are siphoning ion charge out of the Veyra front and feeding an enemy screen. Your wingman Kestrel 2 is running overwatch. Strip the escort fighters, disable every harvester and bring Kestrel home.",
    intel: [
      "Harvesters sit on the rig below the flight lane. They are shielded: charged ion shots strip shields fast.",
      "Kestrel 2 will be targeted directly. Break strikers before they settle on her.",
      "Bulwark fighters deflect damage from the front. Hit them from the beam or six.",
      "Phantom Ciphers cloak and reposition. Keep your radar in view.",
    ],
    location: "Veyra Front / Storm Harvest Rig THETA",
    clock: "21:05 local",
    objectives: [
      {
        id: "harvesters",
        label: "Disable the three storm harvesters",
        kind: "disable",
        target: 3,
        tag: "harvester",
      },
      {
        id: "escort",
        label: "Destroy the energy fighter screen",
        kind: "destroy",
        target: 7,
        tag: "escort",
      },
      {
        id: "kestrel",
        label: "Keep Kestrel 2 alive",
        kind: "protect",
        target: 1,
        protectId: "kestrel",
      },
      {
        id: "opt-kestrel",
        label: "Kestrel 2 finishes above 60% hull",
        kind: "protect",
        target: 1,
        protectId: "kestrel",
        minFraction: 0.6,
        optional: true,
      },
    ],
    structures: [
      {
        id: "rig",
        name: "Harvest Rig THETA",
        kind: "rig",
        team: "ally",
        position: [0, 3820, -3300],
        radius: 190,
        hp: 1,
        targetable: false,
      },
      {
        id: "harvester-a",
        name: "Harvester A",
        kind: "harvester",
        team: "hostile",
        position: [460, 4040, -3260],
        radius: 48,
        hp: 260,
        shield: 80,
        targetable: true,
      },
      {
        id: "harvester-b",
        name: "Harvester B",
        kind: "harvester",
        team: "hostile",
        position: [-460, 4040, -3260],
        radius: 48,
        hp: 260,
        shield: 80,
        targetable: true,
      },
      {
        id: "harvester-c",
        name: "Harvester C",
        kind: "harvester",
        team: "hostile",
        position: [0, 4140, -3700],
        radius: 52,
        hp: 320,
        shield: 100,
        targetable: true,
      },
      {
        id: "kestrel",
        name: "Kestrel 2",
        kind: "ally",
        team: "ally",
        position: [420, 4520, 700],
        radius: 7.5,
        hp: 520,
        shield: 120,
        targetable: true,
        essential: true,
        patrol: { center: [0, 4500, -1400], radius: 1500, height: 120 },
      },
    ],
    waves: [
      {
        id: "w1",
        trigger: { kind: "time", at: 0 },
        callout: "Kestrel 2 on station. Energy screen ahead: two Bulwarks, one Phantom.",
        spawns: [
          {
            kind: "shield",
            tag: "escort",
            count: 2,
            position: [-800, 4500, -2500],
            spread: 420,
          },
          {
            kind: "phantom",
            tag: "escort",
            count: 1,
            position: [700, 4700, -2900],
            striker: true,
          },
        ],
      },
      {
        id: "w2",
        trigger: { kind: "kills", tag: "harvester", count: 2 },
        callout: "Rig alarms. Phantom and a Lance battery launching.",
        calloutKind: "warn",
        spawns: [
          {
            kind: "phantom",
            tag: "escort",
            count: 1,
            position: [1100, 4700, -3900],
          },
          {
            kind: "lance",
            tag: "escort",
            count: 1,
            position: [-1200, 4600, -3800],
            striker: true,
          },
        ],
      },
      {
        id: "w3",
        trigger: { kind: "kills", tag: "harvester", count: 3 },
        callout: "Final pair of Bulwarks rising to defend the rig.",
        calloutKind: "warn",
        spawns: [
          {
            kind: "shield",
            tag: "escort",
            count: 2,
            position: [0, 4800, -4200],
            spread: 500,
            striker: true,
          },
        ],
      },
    ],
    start: { position: [0, 4500, 1000], heading: 0, speed: 250, throttle: 0.8 },
    timeLimit: 1020,
    arena: { ...ARENA, radius: 6800 },
    weather: "ion",
    lightning: true,
    enemySummary: "7 escorts: Bulwark, Phantom and Lance craft + 3 harvesters",
    medalScore: { bronze: 1800, silver: 2900, gold: 4100 },
  },
  {
    id: "blackzenith",
    number: 4,
    name: "Black Zenith",
    codename: "OP. 04",
    tagline: "Penetrate the orbital-lift defence zone and kill SOVEREIGN.",
    brief:
      "The command carrier SOVEREIGN is holding the Veyra Tether, an orbital lift feeding the enemy energy grid. Its wing cannons shield the core. Strip both pods, then break the carrier through three escalating phases before it burns the tether down.",
    intel: [
      "The two wing cannons sit outside the core shield. Target them first.",
      "Once both cannons are gone the core is exposed. Ion shots strip its heavy shield.",
      "Below half hull SOVEREIGN enrages: faster barrages and summoned escorts.",
      "The tether fails in the final phase. Keep clear of the discharge lanes.",
    ],
    location: "Veyra Tether / orbital lift approach corridor",
    clock: "03:20 local",
    objectives: [
      {
        id: "pods",
        label: "Strip SOVEREIGN's wing cannons",
        kind: "destroy",
        target: 2,
        tag: "boss-pod",
      },
      {
        id: "boss",
        label: "Destroy SOVEREIGN",
        kind: "destroy",
        target: 1,
        tag: "boss",
      },
      {
        id: "opt-adds",
        label: "Destroy all summoned escorts",
        kind: "destroy",
        target: 4,
        tag: "adds",
        optional: true,
      },
    ],
    structures: [
      {
        id: "tether",
        name: "Veyra Tether",
        kind: "tether",
        team: "ally",
        position: [0, 3600, -4700],
        radius: 70,
        hp: 1,
        targetable: false,
      },
    ],
    waves: [
      {
        id: "w1",
        trigger: { kind: "time", at: 0 },
        callout: "SOVEREIGN on scope. Strip the wing cannons.",
        calloutKind: "warn",
        spawns: [
          { kind: "boss", tag: "boss", count: 1, position: [0, 5900, -3800], heading: 180 },
          { kind: "pod", tag: "boss-pod", count: 2, position: [0, 5900, -3800], side: -1 },
        ],
      },
      {
        id: "w2",
        trigger: { kind: "kills", tag: "boss-pod", count: 2 },
        callout: "Core exposed. SOVEREIGN is summoning escorts.",
        spawns: [
          {
            kind: "scout",
            tag: "adds",
            count: 2,
            position: [900, 6100, -4200],
            spread: 300,
          },
        ],
      },
      {
        id: "w3",
        trigger: { kind: "kills", tag: "adds", count: 2 },
        callout: "Second escort flight inbound.",
        spawns: [
          {
            kind: "scout",
            tag: "adds",
            count: 2,
            position: [-900, 6100, -4400],
            spread: 300,
          },
        ],
      },
    ],
    start: { position: [0, 4700, 1100], heading: 0, speed: 255, throttle: 0.82 },
    timeLimit: 1080,
    arena: { ...ARENA, radius: 6800, ceiling: 11000 },
    weather: "eclipse",
    lightning: true,
    enemySummary: "SOVEREIGN command carrier (3 phases, 2 wing cannons) + escorts",
    medalScore: { bronze: 2400, silver: 3800, gold: 5200 },
  },
];

export function getMission(id: string): MissionDef {
  return MISSIONS.find((m) => m.id === id) ?? MISSIONS[0];
}

export function missionIndex(id: string): number {
  return MISSIONS.findIndex((m) => m.id === id);
}
