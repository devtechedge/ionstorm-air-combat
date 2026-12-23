import React from "react";

/**
 * Hand-drawn vector plate of the VX-9 WRAITH for the title and hangar screens.
 * Pure inline SVG: no network assets, crisp at any DPI, with a sweeping scan line.
 */
export default function ShipSvg({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 600 660"
      role="img"
      aria-label="VX-9 Wraith variable-geometry interceptor, top-down schematic"
    >
      <defs>
        <linearGradient id="vx-hull" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e8f5ff" />
          <stop offset="0.32" stopColor="#9fbdd4" />
          <stop offset="0.68" stopColor="#4c677e" />
          <stop offset="1" stopColor="#1a2836" />
        </linearGradient>
        <linearGradient id="vx-hull-dark" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7f9db5" />
          <stop offset="1" stopColor="#223243" />
        </linearGradient>
        <linearGradient id="vx-canopy" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d8fbff" />
          <stop offset="0.4" stopColor="#4fd4f2" />
          <stop offset="1" stopColor="#0c3a56" />
        </linearGradient>
        <linearGradient id="vx-scan" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#56e7ff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#8ff2ff" stopOpacity="0.95" />
          <stop offset="1" stopColor="#56e7ff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="vx-halo" cx="0.5" cy="0.46" r="0.5">
          <stop offset="0" stopColor="#56e7ff" stopOpacity="0.2" />
          <stop offset="0.55" stopColor="#2a6fa8" stopOpacity="0.08" />
          <stop offset="1" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="vx-ambient" cx="0.5" cy="0.55" r="0.5">
          <stop offset="0" stopColor="#0b3b5e" stopOpacity="0.65" />
          <stop offset="1" stopColor="#04070d" stopOpacity="0" />
        </radialGradient>
        <filter id="vx-glow" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="4" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id="vx-jet" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="10" stdDeviation="14" floodColor="#000000" floodOpacity="0.55" />
        </filter>
        <clipPath id="vx-clip">
          <circle cx="300" cy="330" r="252" />
        </clipPath>
      </defs>

      {/* --- ambient halo & technical dial --- */}
      <circle cx="300" cy="330" r="288" fill="url(#vx-halo)" />
      <ellipse cx="300" cy="560" rx="220" ry="52" fill="url(#vx-ambient)" />

      <g fill="none" stroke="#56e7ff" opacity="0.34">
        <circle cx="300" cy="330" r="252" strokeDasharray="2 7" strokeWidth="1" />
        <circle cx="300" cy="330" r="214" strokeWidth="0.7" opacity="0.55" />
        <circle cx="300" cy="330" r="150" strokeDasharray="26 14" strokeWidth="0.7" opacity="0.4" />
        <line x1="300" y1="42" x2="300" y2="618" strokeWidth="0.6" opacity="0.35" />
        <line x1="30" y1="330" x2="570" y2="330" strokeWidth="0.6" opacity="0.35" />
      </g>
      {/* ticks */}
      <g stroke="#56e7ff" strokeWidth="1.2" opacity="0.55">
        {Array.from({ length: 36 }).map((_, i) => {
          const a = (i * 10 - 90) * (Math.PI / 180);
          const r0 = 252;
          const r1 = i % 3 === 0 ? 268 : 260;
          return (
            <line
              key={i}
              x1={300 + Math.cos(a) * r0}
              y1={330 + Math.sin(a) * r0}
              x2={300 + Math.cos(a) * r1}
              y2={330 + Math.sin(a) * r1}
            />
          );
        })}
      </g>
      {/* amber bearing arc */}
      <path
        d="M 108 208 A 252 252 0 0 1 232 91"
        fill="none"
        stroke="#ffb45c"
        strokeWidth="2"
        opacity="0.7"
        strokeLinecap="round"
      />

      {/* --- aircraft --- */}
      <g filter="url(#vx-jet)">
        {/* twin canted fins peeking behind the wings */}
        <path d="M262 468 L212 548 L232 566 L278 500 Z" fill="url(#vx-hull-dark)" stroke="#8fb6d0" strokeWidth="1" />
        <path d="M338 468 L388 548 L368 566 L322 500 Z" fill="url(#vx-hull-dark)" stroke="#8fb6d0" strokeWidth="1" />

        {/* variable-geometry main wings */}
        <path d="M270 262 L52 470 L88 506 L272 428 Z" fill="url(#vx-hull)" stroke="#c9e6fa" strokeWidth="1.2" />
        <path d="M330 262 L548 470 L512 506 L328 428 Z" fill="url(#vx-hull)" stroke="#c9e6fa" strokeWidth="1.2" />
        {/* wing control surfaces */}
        <path d="M96 478 L258 416 L264 430 L94 492 Z" fill="#16242f" opacity="0.65" />
        <path d="M504 478 L342 416 L336 430 L506 492 Z" fill="#16242f" opacity="0.65" />

        {/* tailplanes */}
        <path d="M272 456 L150 560 L178 582 L288 498 Z" fill="url(#vx-hull-dark)" stroke="#9ec4dd" strokeWidth="1" />
        <path d="M328 456 L450 560 L422 582 L312 498 Z" fill="url(#vx-hull-dark)" stroke="#9ec4dd" strokeWidth="1" />

        {/* fuselage */}
        <path
          d="M300 28 L316 118 L330 236 L338 360 L328 470 L310 522 L300 538 L290 522 L272 470 L262 360 L270 236 L284 118 Z"
          fill="url(#vx-hull)"
          stroke="#e2f3ff"
          strokeWidth="1.4"
        />
        {/* spine shading */}
        <path d="M300 60 L309 140 L318 260 L322 380 L314 468 L300 500 L286 468 L278 380 L282 260 L291 140 Z" fill="#0c1924" opacity="0.35" />
        {/* panel seams */}
        <g stroke="#0e1b27" strokeWidth="0.9" opacity="0.55" fill="none">
          <path d="M276 244 L324 244" />
          <path d="M266 372 L334 372" />
          <path d="M272 442 L328 442" />
          <path d="M288 118 L312 118" />
        </g>

        {/* intake trunks */}
        <path d="M258 300 L244 364 L262 372 L272 306 Z" fill="#14222f" stroke="#7ea4bf" strokeWidth="0.9" />
        <path d="M342 300 L356 364 L338 372 L328 306 Z" fill="#14222f" stroke="#7ea4bf" strokeWidth="0.9" />

        {/* canopy */}
        <ellipse cx="300" cy="192" rx="20" ry="62" fill="url(#vx-canopy)" stroke="#d9fbff" strokeWidth="1.6" />
        <path d="M300 136 L300 250" stroke="#ffffff" strokeWidth="0.8" opacity="0.45" />
        <ellipse cx="293" cy="170" rx="5" ry="26" fill="#ffffff" opacity="0.32" />

        {/* engines */}
        <ellipse cx="286" cy="522" rx="11" ry="17" fill="#0b141d" stroke="#8fb6d0" strokeWidth="1" />
        <ellipse cx="314" cy="522" rx="11" ry="17" fill="#0b141d" stroke="#8fb6d0" strokeWidth="1" />
      </g>

      {/* --- emissive accents (outside shadow filter for pure glow) --- */}
      <g filter="url(#vx-glow)">
        {/* afterburner plumes */}
        <path d="M286 532 C280 560 282 584 286 612 C290 584 292 560 286 532 Z" fill="#56e7ff" opacity="0.85" />
        <path d="M314 532 C308 560 310 584 314 612 C318 584 320 560 314 532 Z" fill="#56e7ff" opacity="0.85" />
        <path d="M286 536 C283 556 283 574 286 594 C289 574 289 556 286 536 Z" fill="#e6fdff" />
        <path d="M314 536 C311 556 311 574 314 594 C317 574 317 556 314 536 Z" fill="#e6fdff" />

        {/* livery strips */}
        <path d="M264 272 L236 300 L242 310 L268 286 Z" fill="#56e7ff" opacity="0.9" />
        <path d="M336 272 L364 300 L358 310 L332 286 Z" fill="#56e7ff" opacity="0.9" />
        <path d="M276 436 L290 500 L282 498 L270 446 Z" fill="#56e7ff" opacity="0.75" />
        <path d="M324 436 L310 500 L318 498 L330 446 Z" fill="#56e7ff" opacity="0.75" />
        <path d="M300 34 L302 64 L298 64 Z" fill="#ffb45c" opacity="0.9" />

        {/* nav lights */}
        <circle cx="58" cy="478" r="4" fill="#ffb45c" />
        <circle cx="542" cy="478" r="4" fill="#56e7ff" />
        <circle cx="300" cy="118" r="3" fill="#ffb45c" />
      </g>

      {/* --- scan sweep, clipped to the dial --- */}
      <g clipPath="url(#vx-clip)">
        <g className="scan">
          <rect x="40" y="-60" width="520" height="140" fill="url(#vx-scan)" opacity="0.22" />
          <rect x="40" y="78" width="520" height="2" fill="url(#vx-scan)" />
        </g>
      </g>

      {/* --- callouts --- */}
      <g
        fontFamily='"Cascadia Mono", "SF Mono", ui-monospace, Menlo, monospace'
        fontSize="9"
        letterSpacing="2.2"
        fill="#9fc3dd"
        opacity="0.85"
      >
        <line x1="330" y1="192" x2="452" y2="132" stroke="#56e7ff" strokeWidth="0.8" opacity="0.6" />
        <circle cx="330" cy="192" r="2.4" fill="#56e7ff" />
        <text x="458" y="128">CANOPY / BWR-4</text>
        <text x="458" y="142" fill="#6f93ae">TANDEM GLASS</text>

        <line x1="520" y1="484" x2="470" y2="560" stroke="#ffb45c" strokeWidth="0.8" opacity="0.6" />
        <circle cx="520" cy="484" r="2.4" fill="#ffb45c" />
        <text x="388" y="590" fill="#ffb45c">VAR-SWEEP WING</text>
        <text x="388" y="604" fill="#9a7a56">62° SWEEP / 6.5 G</text>

        <line x1="240" y1="404" x2="128" y2="420" stroke="#56e7ff" strokeWidth="0.8" opacity="0.6" />
        <circle cx="240" cy="404" r="2.4" fill="#56e7ff" />
        <text x="52" y="410">TALON-9</text>
        <text x="52" y="424" fill="#6f93ae">TWIN FEED</text>
      </g>
    </svg>
  );
}
