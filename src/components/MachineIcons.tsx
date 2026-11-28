import type { ReactNode, SVGProps } from 'react';
import type { Equipment, ExerciseKind } from '../api';

type P = SVGProps<SVGSVGElement>;

function Icon({ children, ...props }: P & { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true" {...props}>
      {children}
    </svg>
  );
}

// ---------- Weights, by muscle group ----------
export const LegsIcon = (p: P) => (
  <Icon {...p}>
    <path d="M7.5 2.5h5l-.8 7.2 2.8 3.6-1.2 6.2h4v2h-6.8l1.1-7.4-4.4-4.6z" />
  </Icon>
);
export const ChestIcon = (p: P) => (
  <Icon {...p}>
    <path d="M4 16h16M7 16v4M17 16v4" />
    <path d="M5 8h14" />
    <path d="M5 5.5v5M3.5 6.5v3M19 5.5v5M20.5 6.5v3" />
    <path d="M9 8v3.5M15 8v3.5" />
  </Icon>
);
export const BackIcon = (p: P) => (
  <Icon {...p}>
    <path d="M12 2.5v5" />
    <path d="M3.5 10c1-2 15.5-2 17 0" />
    <path d="M7.5 13c1.5 1 1.5 6 4.5 8.5 3-2.5 3-7.5 4.5-8.5" />
  </Icon>
);
export const ShouldersIcon = (p: P) => (
  <Icon {...p}>
    <path d="M3.5 21c0-4.5 3.5-7.5 8.5-7.5s8.5 3 8.5 7.5" />
    <path d="M12 10.5V3M9 6l3-3 3 3" />
  </Icon>
);
export const ArmsIcon = (p: P) => (
  <Icon {...p}>
    <path d="M3.5 16h7a3.5 3.5 0 0 0 3.5-3.5V7.5" />
    <path d="M3.5 20h8.5a6 6 0 0 0 6-6V7.5" />
    <path d="M10.5 5h11M12 3v4M20 3v4" />
  </Icon>
);
export const CoreIcon = (p: P) => (
  <Icon {...p}>
    <rect x="6.5" y="3" width="11" height="18" rx="4.5" />
    <path d="M12 3v18M6.5 9h11M6.5 15h11" />
  </Icon>
);
export const DumbbellIcon = (p: P) => (
  <Icon {...p}><path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" /></Icon>
);

// ---------- Free weights, by equipment ----------
export const BarbellIcon = (p: P) => (
  <Icon {...p}>
    <path d="M1.5 12h21" />
    <path d="M5 7v10M7.5 8.5v7M16.5 8.5v7M19 7v10" />
  </Icon>
);
export const KettlebellIcon = (p: P) => (
  <Icon {...p}>
    <path d="M9 9.5V7.5a3 3 0 0 1 6 0v2" />
    <path d="M7.3 10.5h9.4a7 7 0 1 1-9.4 0z" />
  </Icon>
);
export const BodyweightIcon = (p: P) => (
  <Icon {...p}>
    <circle cx="12" cy="4.5" r="2" />
    <path d="M12 8v6.5M7 10.5l5-1.5 5 1.5M12 14.5l-3.5 6.5M12 14.5l3.5 6.5" />
  </Icon>
);
const EQUIPMENT: Record<Equipment, (p: P) => ReactNode> = {
  barbell: BarbellIcon, dumbbell: DumbbellIcon, kettlebell: KettlebellIcon, bodyweight: BodyweightIcon,
};
export const EQUIPMENT_LABEL: Record<Equipment, string> = {
  barbell: 'Barbell', dumbbell: 'Dumbbell', kettlebell: 'Kettlebell', bodyweight: 'Bodyweight',
};

export const HeartPulseIcon = (p: P) => (
  <Icon {...p}>
    <path d="M12 20s-7.5-4.5-8.8-9.6C2.4 7.2 4.4 4.5 7.3 4.5c2 0 3.5 1.2 4.7 2.8 1.2-1.6 2.7-2.8 4.7-2.8 2.9 0 4.9 2.7 4.1 5.9C19.5 15.5 12 20 12 20z" />
    <path d="M3.5 12h4l1.5-2.5 2.5 5 1.5-2.5h7.5" />
  </Icon>
);

const STRENGTH: Record<string, (p: P) => ReactNode> = {
  Legs: LegsIcon, Chest: ChestIcon, Back: BackIcon, Shoulders: ShouldersIcon, Arms: ArmsIcon, Core: CoreIcon,
};

// Pictograms of each machine in use: the figure in full colour, machine parts dimmed (.mi-machine).
const PICTOGRAMS = {
  'leg-press': <><g className="mi-machine"><path d="M3.5 7.5 6 18h5"/><path d="M19.5 6.5 21.5 15"/></g><circle cx="5" cy="5" r="2" fill="currentColor" stroke="none"/><path d="M6 8.5 8.5 15.5 13.5 10.5 20 11.5"/><path d="M7 11 10 12.5"/></>,
  'leg-extension': <><g className="mi-machine"><path d="M5 4v13h7"/><circle cx="19.5" cy="13" r="1.6"/></g><circle cx="8.5" cy="4.2" r="2" fill="currentColor" stroke="none"/><path d="M8.5 7v8h5.5l5 -3.5"/></>,
  'prone-leg-curl': <><g className="mi-machine"><path d="M2.5 15.5h13M5 15.5v4M13 15.5v4"/><circle cx="13.5" cy="6.5" r="1.6"/></g><circle cx="3.8" cy="11.8" r="2" fill="currentColor" stroke="none"/><path d="M6 13h11l-3 -5.5"/></>,
  'seated-leg-curl': <><g className="mi-machine"><path d="M5 4v13h7"/><path d="M11 12.5h5"/><circle cx="15" cy="20" r="1.5"/></g><circle cx="8.5" cy="4.2" r="2" fill="currentColor" stroke="none"/><path d="M8.5 7v8h5.5l-0.5 4.5"/></>,
  'inner-thigh': <><g className="mi-machine"><path d="M8 21h8"/></g><circle cx="12" cy="4" r="2" fill="currentColor" stroke="none"/><path d="M12 6.5V13M12 13l-5 6.5M12 13l5 6.5M8 9.5h8"/><g className="mi-machine"><path d="M3 14.5l2.5 1.5-2 2.5M21 14.5l-2.5 1.5 2 2.5"/></g></>,
  'outer-thigh': <><g className="mi-machine"><path d="M8 21h8"/></g><circle cx="12" cy="4" r="2" fill="currentColor" stroke="none"/><path d="M12 6.5V13M12 13l-5 6.5M12 13l5 6.5M8 9.5h8"/><g className="mi-machine"><path d="M5 13.5 2.5 15l2 2.5M19 13.5l2.5 1.5-2 2.5"/></g></>,
  'calf': <><g className="mi-machine"><path d="M10.5 19.5H21"/><path d="M4 3v10h6"/></g><circle cx="7" cy="4" r="2" fill="currentColor" stroke="none"/><path d="M7 7v6h4.5v5l3 1.5"/><g className="mi-machine"><path d="M18.5 15.5v-5M16.8 12l1.7-1.8 1.7 1.8"/></g></>,
  'glute': <><g className="mi-machine"><path d="M13 12.5h7"/><path d="M3 7.5v5"/></g><circle cx="19.5" cy="7.5" r="2" fill="currentColor" stroke="none"/><path d="M17 9 10.5 10.5V20M10.5 10.5 5.5 8.5 3 10"/></>,
  'chest-press': <><g className="mi-machine"><path d="M4.5 4.5 5.5 17h7"/><path d="M17 7v5.5M17 9.5l4 3"/></g><circle cx="8" cy="4.2" r="2" fill="currentColor" stroke="none"/><path d="M8.2 6.8 8.6 14.5h4.5v5M8.5 9.5h8"/></>,
  'pec-fly': <><g className="mi-machine"><path d="M3.5 6v7M20.5 6v7"/></g><circle cx="12" cy="4" r="2" fill="currentColor" stroke="none"/><path d="M12 6.5v8.5M12 8.5c-3 0-6 .8-8 1.5M12 8.5c3 0 6 .8 8 1.5M10 15l-1.5 5.5M14 15l1.5 5.5"/></>,
  'lat-pulldown': <><g className="mi-machine"><path d="M4 4h16M12 1.5V4"/><path d="M8 15.5h8"/></g><circle cx="12" cy="8.8" r="2" fill="currentColor" stroke="none"/><path d="M12 11.5V16M10 12h4M10 12 6.5 4.5M14 12l3.5-7.5M10.5 16 9 20.5M13.5 16l1.5 4.5"/></>,
  'seated-row': <><g className="mi-machine"><path d="M11.5 8.5v4"/><path d="M11.5 10.5h9.5"/><path d="M3.5 4.5 4.5 17h7"/></g><circle cx="7" cy="4.2" r="2" fill="currentColor" stroke="none"/><path d="M7.2 6.8 7.6 14.5h4.5v5M7.5 9 4.5 11.5l6 -1"/></>,
  'back-extension': <><g className="mi-machine"><path d="M3 10 5.5 16.5h6"/><path d="M2.5 5.5 2 10.5"/></g><circle cx="4.6" cy="5" r="2" fill="currentColor" stroke="none"/><path d="M6.3 7 8.5 14.5h5v5M7 9.5l3.5-1"/></>,
  'rotary-torso': <><circle cx="12" cy="4" r="2" fill="currentColor" stroke="none"/><path d="M12 6.5v9M12 15.5l-3 5M12 15.5l3 5M12 8.5 8 12M12 8.5l4 3.5"/><g className="mi-machine"><path d="M5.5 10.5c-2 1.2-2 3 0 4.2 3 1.6 10 1.6 13 0 2-1.2 2-3 0-4.2"/><path d="M17 13.5l2 1.3-1.2 2"/></g></>,
  'shoulder-press': <><g className="mi-machine"><path d="M4.5 4h4M15.5 4h4"/><path d="M8 20h8"/></g><circle cx="12" cy="8.5" r="2" fill="currentColor" stroke="none"/><path d="M12 11v9M12 12.5 7 12V4.5M12 12.5l5-.5V4.5"/></>,
  'lateral-raise': <><g className="mi-machine"><path d="M4 7v3.5M20 7v3.5"/></g><circle cx="12" cy="4.5" r="2" fill="currentColor" stroke="none"/><path d="M12 7v8.5M12 15.5l-2.5 5M12 15.5l2.5 5M12 9H4.5M12 9h7.5"/><g className="mi-machine"><path d="M6.5 5.5 6.5 3M5 4.5l1.5-1.5L8 4.5M17.5 5.5V3M16 4.5 17.5 3 19 4.5"/></g></>,
  'biceps-curl': <><g className="mi-machine"><path d="M3 15.5 12.5 13"/><path d="M10 3h5.5"/></g><circle cx="3.5" cy="8" r="2" fill="currentColor" stroke="none"/><path d="M4 10.2l.6 2.4 6.4-1.9 1.5-7.2"/></>,
  'triceps-extension': <><g className="mi-machine"><path d="M3.5 12.5h9"/><path d="M17.8 14.2l-.6 4.3"/></g><circle cx="3.5" cy="6" r="2" fill="currentColor" stroke="none"/><path d="M4 8.2l.5 2.3h7.5l5.5 5.5"/></>,
  'seated-dip': <><g className="mi-machine"><path d="M4.5 16.5h4M15.5 16.5h4"/><path d="M8 21h8"/></g><circle cx="12" cy="4.5" r="2" fill="currentColor" stroke="none"/><path d="M12 7v10M12 8.5 7 9.5v7M12 8.5l5 1v7"/><g className="mi-machine"><path d="M6.5 19.5v-2.5M17.5 19.5V17"/></g></>,
  'crunch': <><g className="mi-machine"><path d="M4 17.5h9M9 17.5V21"/><path d="M15 6 17 8.5"/></g><circle cx="15" cy="8.5" r="2" fill="currentColor" stroke="none"/><path d="M6 16.5C6.3 12.5 9 9.8 12.8 9.2M6 16.5h5.5V21M9.5 11 13.5 12"/></>,
  'treadmill': <><g className="mi-machine"><path d="M2.5 19.5h15.5l2.5-2"/><path d="M18 17.5 20 7h2.5"/></g><circle cx="11" cy="3.8" r="2" fill="currentColor" stroke="none"/><path d="M10.5 6.5 9 12.5M9 12.5l2.5 3 -1 4M9 12.5 6.5 15.5 4 15M10.3 7.5 13.5 10.5 15.5 8.5M10.3 7.5 7 9.5"/></>,
  'cross-trainer': <><g className="mi-machine"><path d="M4 21h16"/><circle cx="9.5" cy="17" r="3"/><path d="M16 21 17.5 3.5"/></g><circle cx="11" cy="3.8" r="2" fill="currentColor" stroke="none"/><path d="M11 6.5 10.5 12.5M10.5 12.5l2 4.5M10.5 12.5 7.5 16M11 7.5l3.5 1.5 2.5-3"/></>,
  'upright-bike': <><g className="mi-machine"><path d="M3 21h18"/><circle cx="16.5" cy="17" r="3"/><path d="M8 21 9.5 13.5"/><path d="M17.5 14 19 7.5h2.5"/></g><circle cx="10" cy="3.5" r="2" fill="currentColor" stroke="none"/><path d="M10 6 9 12.5h3.5l3 4.5M9 12.5l2.5 3.5M9.8 7 15 8.5"/></>,
  'recumbent-bike': <><g className="mi-machine"><path d="M3 21h18"/><path d="M3.5 9.5 5.5 17h6"/><circle cx="18" cy="16.5" r="2.5"/></g><circle cx="5.5" cy="6.5" r="2" fill="currentColor" stroke="none"/><path d="M6.5 9 8 15.5h5l5 1M6.8 10.5l4.5 1.5"/></>,
  'spin-bike': <><g className="mi-machine"><path d="M3 21h18"/><circle cx="18" cy="17" r="3.2"/><path d="M8 21 9.5 13.5"/><path d="M17 9.5 18.5 6.5H21"/></g><circle cx="14" cy="5" r="2" fill="currentColor" stroke="none"/><path d="M12.5 6.5 9.5 12.5l4 1.5 3.5 3M12 7.5l5 2"/></>,
  'rowing-machine': <><g className="mi-machine"><path d="M2.5 18.5h15"/><circle cx="19.5" cy="15.5" r="2.5"/><path d="M4 18.5V21M15 18.5V21"/></g><circle cx="7.5" cy="6" r="2" fill="currentColor" stroke="none"/><path d="M7 8.5 6 15h4.5l4 1M7 9.5l4 3 5 -0.5"/></>,
  'stair-climber': <><g className="mi-machine"><path d="M5 21h4v-4h4v-4h4v-4h3"/><path d="M19 9V4.5h2.5"/></g><circle cx="12.5" cy="2.8" r="2" fill="currentColor" stroke="none"/><path d="M12.5 5.5 12 11.5l3.5 1.5V9M12 11.5 10 14.5v2.5M12.5 6.5 17 7.5"/></>,
} as const;

type PictogramKey = keyof typeof PICTOGRAMS;

// Machine names to pictograms, checked in order. Cardio names are only matched against cardio machines.
const STRENGTH_MATCH: [RegExp, PictogramKey][] = [
  [/leg press/i, 'leg-press'],
  [/leg extension/i, 'leg-extension'],
  [/prone|lying/i, 'prone-leg-curl'],
  [/leg curl/i, 'seated-leg-curl'],
  [/inner thigh|adduct/i, 'inner-thigh'],
  [/outer thigh|abduct/i, 'outer-thigh'],
  [/calf/i, 'calf'],
  [/glute/i, 'glute'],
  [/fly|pec deck|rear delt/i, 'pec-fly'],
  [/chest press|bench press|incline press|decline/i, 'chest-press'],
  [/pull-?down/i, 'lat-pulldown'],
  [/row/i, 'seated-row'],
  [/back extension/i, 'back-extension'],
  [/rotary|torso|twist/i, 'rotary-torso'],
  [/shoulder press|overhead press/i, 'shoulder-press'],
  [/lateral raise/i, 'lateral-raise'],
  [/tricep/i, 'triceps-extension'],
  [/bicep|curl/i, 'biceps-curl'],
  [/dip/i, 'seated-dip'],
  [/crunch|abdominal/i, 'crunch'],
];
const CARDIO_MATCH: [RegExp, PictogramKey][] = [
  [/tread|run|walk/i, 'treadmill'],
  [/cross|ellip/i, 'cross-trainer'],
  [/recumbent/i, 'recumbent-bike'],
  [/spin/i, 'spin-bike'],
  [/bike|cycl/i, 'upright-bike'],
  [/row/i, 'rowing-machine'],
  [/stair|step|climb/i, 'stair-climber'],
];

const pictogram = (key: PictogramKey) => (p: P) => <Icon {...p}>{PICTOGRAMS[key]}</Icon>;

type Iconable = { name: string; kind: ExerciseKind; category?: string | null; equipment?: Equipment | null };

export function iconFor({ name, kind, category, equipment }: Iconable) {
  if (kind === 'cardio') {
    const key = CARDIO_MATCH.find(([re]) => re.test(name))?.[1];
    return key ? pictogram(key) : HeartPulseIcon;
  }
  if (equipment) return EQUIPMENT[equipment];
  const key = STRENGTH_MATCH.find(([re]) => re.test(name))?.[1];
  return key ? pictogram(key) : (category && STRENGTH[category]) || DumbbellIcon;
}

// The icon on a small rounded tile, used beside machine and exercise names.
export function MachineIcon({ machine, size = 'md' }: { machine: Iconable; size?: 'sm' | 'md' | 'lg' }) {
  const Glyph = iconFor(machine);
  return <span className={`machine-icon ${size}`}><Glyph /></span>;
}
