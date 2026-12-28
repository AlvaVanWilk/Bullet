// The machines of the gym as small drawings: side views in one fine pen, as one
// draws a thing one knows well (on 48 × 48). The line wobbles very slightly, so it
// looks drawn, not printed. `guessIcon` picks one from the name of a machine.

import rough from 'roughjs';
import { seedOf } from './ink';

const gen = rough.generator();

const ring = (x: number, y: number, r: number) => `M${x - r} ${y} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0`;
/** a weight stack: a box of plates with a rod through */
const stack = (x: number, y: number, w: number, h: number) =>
  `M${x} ${y} h${w} v${h} h${-w} Z M${x} ${y + h * 0.25} h${w} M${x} ${y + h * 0.5} h${w} M${x} ${y + h * 0.75} h${w} M${x + w / 2} ${y - 4} v4`;

export const MACHINES: { key: string; label: string; d: string }[] = [
  {
    key: 'beinpresse', label: 'Beinpresse',
    d: `M3 43 H45 M6 19 L11 33 L20 31 M14 33 V43 M20 40 L40 16 M23 42 L42 19 M40 16 L42 19 M26 21 L34 30 M28 19 L36 28 M26 21 L28 19 M34 30 L36 28 M40 18 V43 M29 33 V43 ${ring(39, 11, 3.4)} ${ring(39, 11, 0.8)}`,
  },
  {
    key: 'latzug', label: 'Latzug',
    d: `M3 44 H45 M34 44 V5 H13 M13 5 V16 M5 16 H21 M5 16 L4 19 M21 16 L22 19 M8 34 H20 M14 34 V44 M9 27 H19 M9 27 Q8 29 10 29 H18 Q20 29 19 27 ${stack(36, 22, 7, 16)}`,
  },
  {
    key: 'rudern', label: 'Rudern',
    d: `M3 39 H45 M6 39 V43 M42 39 V43 ${ring(38, 29, 6.5)} ${ring(38, 29, 1.2)} M12 35 H20 M16 35 V39 M27 38 L31 31 M31 31 L33 33 M26 22 H31 M31 23 L36 27`,
  },
  {
    key: 'klimmzug', label: 'Klimmzug',
    d: `M3 44 H45 M10 44 V6 M38 44 V6 M6 8 H42 M15 8 Q14 13 17 14 M33 8 Q34 13 31 14 M17 31 H31 M24 31 L27 40 M24 31 Q20 35 18 40 M13 38 H18`,
  },
  {
    key: 'brustpresse', label: 'Brustpresse',
    d: `M3 44 H45 M15 10 L14 36 M14 36 H25 M19 36 V44 M14 19 H31 M31 13 V25 M15 10 Q17 9 17 12 ${stack(36, 20, 6, 16)}`,
  },
  {
    key: 'butterfly', label: 'Butterfly',
    d: `M3 44 H45 M24 9 V33 M18 33 H30 M24 33 V44 M24 12 Q15 10 9 16 M9 13 V27 M24 12 Q33 10 39 16 M39 13 V27 M20 9 H28`,
  },
  {
    key: 'beinstrecker', label: 'Beinstrecker',
    d: `M3 44 H45 M8 10 L11 30 H25 M17 30 V44 M25 30 L33 39 ${ring(35, 40, 2.6)} M25 30 L21 36 ${ring(20, 37.5, 2.2)} ${stack(37, 14, 6, 14)}`,
  },
  {
    key: 'beinbeuger', label: 'Beinbeuger',
    d: `M3 44 H45 M5 26 L33 21 M9 26 V44 M29 22 V44 M33 21 L39 11 ${ring(40, 9, 2.6)} M33 21 L38 24 ${ring(40, 25, 2.2)} M6 22 Q10 19 14 21`,
  },
  {
    key: 'schulterpresse', label: 'Schulterpresse',
    d: `M3 44 H45 M15 12 Q13 24 15 36 M15 36 H25 M20 36 V44 M15 20 H25 M25 20 V7 M21 7 H30 M30 20 V7 ${stack(36, 20, 6, 16)}`,
  },
  {
    key: 'kabelzug', label: 'Kabelzug',
    d: `M3 44 H45 M30 44 V5 M27 5 H33 ${ring(30, 8, 1.8)} M28.5 9 L12 28 M8 27 Q12 33 16 27 M8 27 H16 ${stack(33, 24, 7, 14)}`,
  },
  {
    key: 'laufband', label: 'Laufband',
    d: `M5 37 Q3 40 5 42 H38 Q40 40 38 37 Z M5 37 H38 M34 37 L38 13 M32 9 L44 13 L42 17 L31 13 Z M36 21 H26 M9 42 V44 M34 42 V44`,
  },
  {
    key: 'fahrrad', label: 'Fahrrad',
    d: `M3 44 H45 M8 44 L14 40 M40 44 L34 40 M14 40 H34 M17 40 L19 22 M15 21 H23 M19 30 L32 22 M32 22 L33 14 M30 14 H37 ${ring(31, 34, 5)} ${ring(31, 34, 1)} M31 34 L27 38`,
  },
  {
    key: 'crosstrainer', label: 'Crosstrainer',
    d: `M3 44 H45 M6 41 H41 M33 41 L30 15 M27 13 H34 L33 16 H28 Z M24 6 L16 33 M31 7 L23 35 M12 34 Q16 30 20 34 M20 35 Q25 39 29 35 ${ring(38, 33, 4)} ${ring(38, 33, 1)}`,
  },
  {
    key: 'hantel', label: 'Kurzhantel',
    d: `M14 24 H34 M9 15 V33 M13 13 V35 M9 15 H13 M9 33 H13 M35 13 V35 M39 15 V33 M35 13 H39 M35 35 H39 M5 21 V27 M5 21 H9 M5 27 H9 M43 21 V27 M39 21 H43 M39 27 H43`,
  },
  {
    key: 'bank', label: 'Bank & Langhantel',
    d: `M3 44 H45 M10 30 H34 M12 30 V44 M32 30 V44 M8 26 H26 M30 44 V12 M27 12 H33 M4 12 H44 M6 7 V17 M9 6 V18 M39 6 V18 M42 7 V17`,
  },
  {
    key: 'kettlebell', label: 'Kettlebell',
    d: `M12 30 Q12 18 24 18 Q36 18 36 30 Q36 42 24 42 Q12 42 12 30 Z M17 20 Q14 6 24 6 Q34 6 31 20 M20 19 Q18 11 24 11 Q30 11 28 19 M20 34 H28`,
  },
  {
    key: 'kniebeuge', label: 'Kniebeuge',
    d: `M3 44 H45 M10 44 V4 M38 44 V4 M6 4 H14 M34 4 H42 M10 20 H14 M38 20 H34 M4 16 H44 M6 11 V21 M42 11 V21 M10 34 H38`,
  },
  {
    key: 'bauch', label: 'Bauch',
    d: `M3 44 H45 M9 25 L38 35 M12 26 V44 M35 34 V44 M9 25 L7 21 ${ring(6, 18.5, 2.4)} M13 23 L14 20 ${ring(14, 17.5, 2.2)} M38 35 L41 33`,
  },
  {
    key: 'adduktor', label: 'Adduktor',
    d: `M3 44 H45 M24 29 V44 M16 29 H32 M24 29 V10 M20 10 H28 M24 31 L12 25 M24 31 L36 25 M10 21 V29 M38 21 V29`,
  },
  {
    key: 'matte', label: 'Matte',
    d: `M4 38 H34 M4 38 V42 H34 ${ring(34, 34, 8)} ${ring(34, 34, 5)} ${ring(34, 34, 2)} M4 38 Q2 40 4 42`,
  },
  {
    key: 'scheibe', label: 'Gewicht',
    d: `${ring(24, 24, 18)} ${ring(24, 24, 13)} ${ring(24, 24, 3)} M20 13 H28`,
  },
];

/** The lines of a machine; one that is not known is a weight plate. */
export function machineLines(icon?: string | null, seed?: string) {
  const m = MACHINES.find((x) => x.key === icon) ?? MACHINES[MACHINES.length - 1];
  return gen.toPaths(gen.path(m.d, {
    roughness: 0.35, bowing: 0.4, stroke: '#2b2b30', strokeWidth: 1.4, seed: seedOf(seed ?? m.key), disableMultiStroke: true,
  }));
}

/** A machine drawn with a fine pen, in the colour of the text around it. */
export function MachineIcon(props: { icon?: string | null; size?: number; seed?: string; class?: string }) {
  const z = props.size ?? 28;
  const drawn = machineLines(props.icon, props.seed);
  return (
    <svg class={`machine-icon ${props.class ?? ''}`} width={z} height={z} viewBox="0 0 48 48" aria-hidden="true">
      {drawn.map((d, i) => <path key={i} d={d.d} />)}
    </svg>
  );
}

/** A drawing for a machine from its name (Beinpresse, Latzug, Laufband …); none fits: a weight plate. */
export function guessIcon(name: string): string {
  const n = name.toLowerCase();
  const rules: [RegExp, string][] = [
    [/beinpresse|leg ?press/, 'beinpresse'],
    [/lat|zug nach unten|pulldown/, 'latzug'],
    [/klimm|pull.?up|chin|dip/, 'klimmzug'],
    [/brustpresse|chest|bankdr/, 'brustpresse'],
    [/butterfly|fly|pec/, 'butterfly'],
    [/beinstreck|leg ?ext/, 'beinstrecker'],
    [/beinbeug|leg ?curl/, 'beinbeuger'],
    [/schulter|shoulder|overhead/, 'schulterpresse'],
    [/kabel|seilzug|cable|tower/, 'kabelzug'],
    [/laufband|treadmill|laufen/, 'laufband'],
    [/rad|bike|ergometer|spinning/, 'fahrrad'],
    [/cross|ellip/, 'crosstrainer'],
    [/ruder|row/, 'rudern'],
    [/kettle/, 'kettlebell'],
    [/kniebeug|squat|rack/, 'kniebeuge'],
    [/langhantel|bank|barbell/, 'bank'],
    [/hantel|dumbbell|bizeps|curl/, 'hantel'],
    [/bauch|crunch|abs|sit.?up/, 'bauch'],
    [/addukt|abdukt|hüft|hip/, 'adduktor'],
    [/matte|dehn|yoga|stretch|plank|unterarmst/, 'matte'],
  ];
  return rules.find(([re]) => re.test(n))?.[1] ?? 'scheibe';
}
