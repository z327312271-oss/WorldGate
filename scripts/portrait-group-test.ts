import { strict as assert } from "node:assert";
import { test } from "node:test";
import { defaultPortraitGroup, layoutPortraitGroup, normalizePortraitGroup, withPortraitGroup } from "../src/components/gameScreen/portraitGroup";
import { normalizeFocusPanelSettings, readStoredFocusPanelSettings, saveStoredFocusPanelSettings } from "../src/components/gameScreen/focusPanelSettings";

const people = [146, 180, 160].map((heightCm, i) => Object.freeze({heightCm, scale: i === 2 ? 1.08 : 1, offsetX: i, offsetY: i ? -i : 0}));
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} vs ${b}`);

test("same move in pixels, shared zoom, personal heights and trims intact", () => {
  const layout = (offsetX = 0, offsetY = 0, scale = 1) => layoutPortraitGroup(people, {scale, offsetX, offsetY}, 300, 720);
  const initial = layout();
  const shifted = layout(16, -23);
  const zoomed = layout(0, 0, 1.15);
  for (const [i, row] of shifted.entries()) {
    near(row.shiftX, shifted[0].shiftX);
    near(row.shiftY - initial[i].shiftY, shifted[0].shiftY - initial[0].shiftY);
    near(zoomed[i].figureHeight, initial[i].figureHeight * 1.15);
    assert.ok(row.shiftX > 0 && row.shiftY < initial[i].shiftY);
    assert.deepEqual(withPortraitGroup(people[i], defaultPortraitGroup), people[i]);
  }
  for (const y of [-80, 80]) {
    const extreme = layout(0, y, 2.2);
    near(extreme[0].figureHeight / extreme[1].figureHeight, 146 / 180);
    for (const row of extreme) assert.ok(row.figureHeight - row.shiftY <= 720 * 0.94 + 0.001 && row.figureHeight > row.shiftY);
  }
});

test("old settings start neutral; local preferences exclude height and survive reopening", () => {
  const old = normalizeFocusPanelSettings({size: 1.1, opacity: 66});
  assert.deepEqual(old.portraitGroup, defaultPortraitGroup);
  const malformed = { heightCm: 200, scale: 99, offsetX: -600, offsetY: NaN };
  assert.deepEqual(normalizePortraitGroup(malformed), { scale: 2.2, offsetX: -40, offsetY: 0 });
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const settings = { ...old, portraitGroup: { scale: 1.1, offsetX: 8, offsetY: -23 } };
  const stored = new Map<string,string>();
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {localStorage: {
    setItem: (key:string, value:string) => stored.set(key, value), getItem: (key:string) => stored.get(key),
  }}});
  try {
    saveStoredFocusPanelSettings(settings);
    assert.deepEqual(readStoredFocusPanelSettings(), settings);
    assert.ok(![...stored.values()].join('').includes('heightCm'));
  } finally {
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
