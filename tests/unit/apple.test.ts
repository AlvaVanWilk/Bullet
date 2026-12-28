// The native apps (apple/BulletCore) follow the same rules as the page. This writes
// down what the rules make of journals thrown together by dice; the Swift tests
// have to come to the same. When a rule changed, this test fails: write the file anew
//   APPLE_FIXTURES=write npx vitest run tests/unit/apple.test.ts
// and then change apple/BulletCore until `swift test` passes there as well.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';

// new records are numbered, not thrown
const ids = vi.hoisted(() => ({ n: 0 }));
vi.mock('../../src/lib/ids', async (original) => ({
  ...(await original<typeof import('../../src/lib/ids')>()),
  newId: () => `neu${String(++ids.n).padStart(4, '0')}`,
}));

import { drawings, iconData, lookData } from '../apple/drawings';
import { smallRules, world } from '../apple/worlds';

const CORE = join(__dirname, '../../apple/BulletCore');
const FILE = process.env.APPLE_FIXTURES_OUT ?? join(CORE, 'Tests/BulletCoreTests/Fixtures/rules.json');
const COUNT = Number(process.env.APPLE_FIXTURES_COUNT ?? 24);
const FIRST = Number(process.env.APPLE_FIXTURES_FIRST ?? 1);

it('keeps the rules written down for the native apps up to date', () => {
  const lines = Array.from({ length: COUNT }, (_, i) => JSON.stringify(world(FIRST + i, ids)));
  same(FILE, `{"small":${JSON.stringify(smallRules())},"worlds":[\n${lines.join(',\n')}\n]}\n`);
});

it('keeps the drawings written down for the native apps up to date', () => {
  same(join(CORE, 'Sources/BulletCore/IconData.swift'), iconData());
  same(join(CORE, 'Sources/BulletCore/LookData.swift'), lookData());
  same(join(CORE, 'Tests/BulletCoreTests/Fixtures/drawings.json'), `${JSON.stringify(drawings())}\n`);
});

function same(file: string, text: string) {
  if (process.env.APPLE_FIXTURES === 'write') writeFileSync(file, text);
  // (compared as a whole: a difference shown line by line would fill pages)
  expect(existsSync(file) && readFileSync(file, 'utf8') === text, 'changed: see the top of this file').toBe(true);
}
