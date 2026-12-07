import type { VisualType } from '../types';

// Pictogrammes matériel dessinés dans une boîte 48×48 (trait)
const PATHS: Record<VisualType, JSX.Element> = {
  camera: (
    <>
      <rect x="5" y="16" width="27" height="18" rx="3" />
      <path d="M32 21 L43 15 V35 L32 29 Z" />
      <rect x="9" y="10" width="12" height="6" rx="1.5" />
    </>
  ),
  'camera-studio': (
    <>
      <rect x="6" y="15" width="27" height="20" rx="3" />
      <rect x="8" y="6" width="15" height="9" rx="1.5" />
      <rect x="33" y="18" width="9" height="13" rx="2" />
      <path d="M14 35 V42 M24 35 V42 M10 42 H28" />
    </>
  ),
  ptz: (
    <>
      <rect x="13" y="38" width="22" height="5" rx="2" />
      <rect x="19" y="30" width="10" height="8" />
      <circle cx="24" cy="19" r="11" />
      <circle cx="24" cy="19" r="4.5" />
    </>
  ),
  'cam-controller': (
    <>
      <rect x="5" y="26" width="38" height="14" rx="3" />
      <path d="M31 26 V13" />
      <circle cx="31" cy="10" r="4" />
      <circle cx="12" cy="33" r="2" />
      <circle cx="19" cy="33" r="2" />
    </>
  ),
  ccu: (
    <>
      <rect x="4" y="13" width="40" height="22" rx="2" />
      <path d="M9 20 H25 M9 26 H22 M9 30 H18" />
      <circle cx="35" cy="24" r="5" />
    </>
  ),
  'video-mixer': (
    <>
      <rect x="3" y="13" width="42" height="24" rx="3" />
      <rect x="8" y="18" width="4" height="4" />
      <rect x="15" y="18" width="4" height="4" />
      <rect x="22" y="18" width="4" height="4" />
      <rect x="8" y="27" width="4" height="4" />
      <rect x="15" y="27" width="4" height="4" />
      <rect x="22" y="27" width="4" height="4" />
      <path d="M36 17 V33" />
      <rect x="32" y="22" width="8" height="5" rx="1" />
    </>
  ),
  'control-surface': (
    <>
      <path d="M4 36 L8 16 H40 L44 36 Z" />
      <circle cx="14" cy="27" r="2" />
      <circle cx="21" cy="27" r="2" />
      <circle cx="28" cy="27" r="2" />
      <path d="M36 21 V32" />
    </>
  ),
  'audio-console': (
    <>
      <rect x="4" y="9" width="40" height="31" rx="3" />
      <path d="M12 15 V34 M20 15 V34 M28 15 V34 M36 15 V34" />
      <rect x="9" y="25" width="6" height="4" rx="1" />
      <rect x="17" y="19" width="6" height="4" rx="1" />
      <rect x="25" y="28" width="6" height="4" rx="1" />
      <rect x="33" y="21" width="6" height="4" rx="1" />
    </>
  ),
  stagebox: (
    <>
      <rect x="5" y="12" width="38" height="24" rx="2" />
      <circle cx="13" cy="20" r="3" />
      <circle cx="21" cy="20" r="3" />
      <circle cx="29" cy="20" r="3" />
      <circle cx="37" cy="20" r="3" />
      <circle cx="13" cy="29" r="3" />
      <circle cx="21" cy="29" r="3" />
      <circle cx="29" cy="29" r="3" />
      <circle cx="37" cy="29" r="3" />
    </>
  ),
  dsp: (
    <>
      <rect x="3" y="14" width="42" height="20" rx="2" />
      <path d="M9 24 L13 19 L17 29 L21 17 L25 31 L29 19 L33 27 L37 24 L40 24" />
    </>
  ),
  microphone: (
    <>
      <rect x="18" y="4" width="12" height="21" rx="6" />
      <path d="M11 20 A13 13 0 0 0 37 20" />
      <path d="M24 33 V42 M16 42 H32" />
    </>
  ),
  'ceiling-mic': (
    <>
      <path d="M4 9 H44" />
      <rect x="9" y="13" width="30" height="26" rx="3" />
      <circle cx="17" cy="21" r="1.6" />
      <circle cx="24" cy="21" r="1.6" />
      <circle cx="31" cy="21" r="1.6" />
      <circle cx="17" cy="28" r="1.6" />
      <circle cx="24" cy="28" r="1.6" />
      <circle cx="31" cy="28" r="1.6" />
      <circle cx="24" cy="34" r="1.6" />
    </>
  ),
  wireless: (
    <>
      <rect x="15" y="17" width="9" height="26" rx="3" />
      <circle cx="19.5" cy="12" r="6" />
      <path d="M30 7 A10 10 0 0 1 30 21" />
      <path d="M35 3 A15 15 0 0 1 35 25" />
    </>
  ),
  conference: (
    <>
      <path d="M7 41 H41 L37 31 H11 Z" />
      <path d="M24 31 C24 20 30 15 35 9" />
      <circle cx="36" cy="8" r="2.5" />
      <rect x="15" y="34" width="7" height="3" rx="1" />
    </>
  ),
  amplifier: (
    <>
      <rect x="3" y="13" width="42" height="22" rx="2" />
      <circle cx="14" cy="24" r="6" />
      <path d="M26 19 H39 M26 24 H39 M26 29 H39" />
    </>
  ),
  speaker: (
    <>
      <rect x="12" y="5" width="24" height="38" rx="3" />
      <circle cx="24" cy="30" r="7.5" />
      <circle cx="24" cy="30" r="2" />
      <circle cx="24" cy="14" r="3.5" />
    </>
  ),
  display: (
    <>
      <rect x="3" y="7" width="42" height="27" rx="2" />
      <path d="M24 34 V41 M15 41 H33" />
    </>
  ),
  projector: (
    <>
      <rect x="3" y="17" width="42" height="18" rx="4" />
      <circle cx="33" cy="26" r="6" />
      <path d="M9 23 H21 M9 28 H18" />
      <path d="M33 17 L29 9 M33 17 L37 9" />
    </>
  ),
  presentation: (
    <>
      <rect x="8" y="24" width="32" height="13" rx="3" />
      <circle cx="24" cy="12" r="5" />
      <path d="M15 7 A12 12 0 0 0 15 17 M33 7 A12 12 0 0 1 33 17" />
    </>
  ),
  recorder: (
    <>
      <rect x="3" y="14" width="42" height="20" rx="2" />
      <circle cx="13" cy="24" r="4" />
      <rect x="23" y="21" width="16" height="6" rx="1" />
    </>
  ),
  codec: (
    <>
      <rect x="3" y="19" width="42" height="11" rx="5.5" />
      <circle cx="24" cy="24.5" r="3" />
      <path d="M10 37 H38" />
    </>
  ),
  switch: (
    <>
      <rect x="3" y="15" width="42" height="18" rx="2" />
      <rect x="7" y="20" width="4" height="5" />
      <rect x="13" y="20" width="4" height="5" />
      <rect x="19" y="20" width="4" height="5" />
      <rect x="25" y="20" width="4" height="5" />
      <rect x="31" y="20" width="4" height="5" />
      <rect x="37" y="20" width="4" height="5" />
      <path d="M7 29 H41" />
    </>
  ),
  router: (
    <>
      <rect x="5" y="24" width="38" height="14" rx="3" />
      <path d="M13 24 L9 9 M35 24 L39 9" />
      <circle cx="13" cy="31" r="1.6" />
      <circle cx="19" cy="31" r="1.6" />
      <circle cx="25" cy="31" r="1.6" />
    </>
  ),
  converter: (
    <>
      <rect x="6" y="12" width="36" height="24" rx="3" />
      <path d="M12 20 H34 L30 16.5 M36 28 H14 L18 31.5" />
    </>
  ),
  matrix: (
    <>
      <rect x="6" y="6" width="36" height="36" rx="2" />
      <path d="M6 18 H42 M6 30 H42 M18 6 V42 M30 6 V42" />
      <circle cx="18" cy="18" r="2.5" />
      <circle cx="30" cy="30" r="2.5" />
    </>
  ),
  control: (
    <>
      <rect x="3" y="15" width="42" height="18" rx="2" />
      <circle cx="12" cy="24" r="4" />
      <path d="M21 20 H39 M21 24 H35 M21 28 H39" />
    </>
  ),
  touchpanel: (
    <>
      <rect x="7" y="8" width="34" height="23" rx="3" />
      <path d="M18 31 L14 40 H34 L30 31" />
      <path d="M14 15 H28 M14 21 H24" />
    </>
  ),
  intercom: (
    <>
      <path d="M9 28 A15 15 0 0 1 39 28" />
      <rect x="5" y="25" width="8" height="13" rx="2" />
      <rect x="35" y="25" width="8" height="13" rx="2" />
      <path d="M9 38 Q12 45 22 44" />
    </>
  ),
  sync: (
    <>
      <circle cx="24" cy="24" r="17" />
      <path d="M24 24 V13 M24 24 L32 28" />
    </>
  ),
  power: <path d="M27 4 L12 27 H23 L20 44 L36 19 H25 Z" />,
  monitor: (
    <>
      <rect x="5" y="9" width="38" height="25" rx="2" />
      <path d="M11 28 L17 20 L23 25 L30 15 L37 28" />
      <path d="M24 34 V40 M17 40 H31" />
    </>
  ),
  computer: (
    <>
      <rect x="8" y="8" width="32" height="22" rx="2" />
      <path d="M3 39 H45 L41 32 H7 Z" />
    </>
  ),
  streaming: (
    <>
      <circle cx="24" cy="24" r="4" />
      <path d="M16 16 A11 11 0 0 0 16 32 M32 16 A11 11 0 0 1 32 32" />
      <path d="M10 10 A19 19 0 0 0 10 38 M38 10 A19 19 0 0 1 38 38" />
    </>
  ),
  generic: <rect x="6" y="12" width="36" height="24" rx="3" />,
};

export const VISUAL_TYPES = Object.keys(PATHS) as VisualType[];

export function DeviceIcon({ type, x, y, size, color }: { type: VisualType; x: number; y: number; size: number; color: string }) {
  const s = size / 48;
  return (
    <g transform={`translate(${x},${y}) scale(${s})`} fill="none" stroke={color} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
      {PATHS[type] ?? PATHS.generic}
    </g>
  );
}
