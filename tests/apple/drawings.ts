// What the native apps draw by hand has to look like on the page, line for line: the
// shapes as Swift (IconData.swift), and lines the page draws, for the tests there.

import { boxLines, foldLines, frameLines, seedOf } from '../../src/ui/ink';
import { machineLines, MACHINES } from '../../src/ui/machineIcons';
import { ICONS, strokes } from '../../src/ui/ProjectIcon';

const swift = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

export function iconData(): string {
  const icons = ICONS.map((s) => `        ${swift(s.key)}: IconShape(paths: [${s.paths.map(swift).join(', ')}], fill: [${(s.fill ?? []).join(', ')}]),`);
  const machines = MACHINES.map((m) => `        ${swift(m.key)}: ${swift(m.d)},`);
  return `// Written by tests/unit/apple.test.ts from src/ui/projectIconShapes.ts and
// src/ui/machineIcons.tsx, do not edit by hand. The things among the icons are taken
// from Lucide (ISC License, Copyright (c) 2026 Lucide Icons and Contributors; the full
// text stands in projectIconShapes.ts).

enum IconData {
    static let icons: [String: IconShape] = [
${icons.join('\n')}
    ]
    static let machines: [String: String] = [
${machines.join('\n')}
    ]
}
`;
}

/** Rounded: the last digits of a sine may differ from machine to machine. */
const round = (d: string) => d.replace(/-?\d+\.\d+(e-?\d+)?/g, (n) => String(+(+n).toFixed(6)));
const lines = (list: { d: string }[]) => list.map((p) => round(p.d));

export function drawings() {
  const names = ['a1b2c3', 'd-xyz', 'e-äöü', 'chore-2026-12-28-c7'];
  return {
    seeds: names.map((n) => ({ name: n, seed: seedOf(n) })),
    boxes: names.map((name) => {
      const b = boxLines(name);
      return { name, frame: lines(b.frame), fill: lines(b.fill), arrow: lines(b.arrow), dash: lines(b.dash), glass: lines(b.glass) };
    }),
    folds: names.map((name) => ({ name, d: lines(foldLines(name)) })),
    frames: [[90, 60], [320, 215], [640, 48], [300, 900]].map(([w, h], i) => ({ name: names[i], w, h, d: lines(frameLines(names[i], w, h)) })),
    // (the hatched ones, and some of the others)
    icons: ICONS.map((s, i) => ({ icon: s.key, id: `p${i}`, d: strokes(s.key, `p${i}`).map(round) })).filter((_, i) => ICONS[i].fill || i % 9 === 0),
    machines: MACHINES.map((m) => ({ icon: m.key, d: lines(machineLines(m.key)) })),
  };
}
