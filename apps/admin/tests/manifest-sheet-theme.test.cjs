// Contract test for the Dispatch Manifest sheet colours: readable on screen in light and dark mode,
// and always the light palette when printed / saved as PDF.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../src/app/(portal)/components/ManifestSection.tsx'), 'utf8').replace(/\r\n/g, '\n');
const css = fs.readFileSync(path.join(__dirname, '../src/app/globals.css'), 'utf8').replace(/\r\n/g, '\n');

const styleBlock = src.slice(src.indexOf('<style>{`'), src.indexOf('`}</style>'));
const sheetMarkup = src.slice(src.indexOf('<div id="uniex-sheet-frame"'), src.indexOf('{/* ── Print Styles ── */}'));

const vars = (block) => Object.fromEntries([...block.matchAll(/(--sheet-[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const lightBlock = styleBlock.match(/\n        #uniex-dispatch-manifest-sheet \{([^}]*)\}/)[1];
const darkBlock = styleBlock.match(/\[data-app-theme="dark"\] #uniex-dispatch-manifest-sheet \{([^}]*)\}/)[1];
const printBlock = styleBlock.match(/@media print \{\s*#uniex-dispatch-manifest-sheet,\s*\[data-app-theme="dark"\] #uniex-dispatch-manifest-sheet \{([^}]*)\}/)[1];
const light = vars(lightBlock), dark = vars(darkBlock), print = vars(printBlock);

const tokens = (selector) => Object.fromEntries([...css.match(new RegExp(selector.replace(/[[\]"]/g, '\\$&') + ' \\{([^}]*)\\}'))[1].matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const darkTokens = tokens('[data-app-theme="dark"]');

const rgba = (v, over = [255, 255, 255]) => {
  let m = v.match(/^#([0-9a-f]{6})$/i);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  m = v.match(/^rgba?\(([^)]+)\)$/);
  const [r, g, b, a = 1] = m[1].split(',').map(Number);
  return [r, g, b].map((c, i) => Math.round(c * a + over[i] * (1 - a)));
};
const lum = ([r, g, b]) => 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
const ch = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const resolve = (mode, v, tok) => {
  const m = v.match(/^var\((--[\w-]+)\)$/);
  return m ? tok[m[1]] : v;
};
const modes = {
  light: { vars: light, tok: { '--text-primary': '#0f172a', '--bg-card': '#ffffff' } },
  dark: { vars: dark, tok: darkTokens },
  print: { vars: print, tok: { '--text-primary': '#0f172a', '--bg-card': '#ffffff' } },
};
const TEXT = ['--sheet-ink', '--sheet-strong', '--sheet-muted-strong', '--sheet-muted', '--sheet-subtle', '--sheet-accent', '--sheet-accent-strong', '--sheet-total-ink'];

test('sheet markup carries no hard-coded colours that ignore the theme', () => {
  assert.doesNotMatch(sheetMarkup, /\btext-black\b|\bborder-black\b|\bbg-white\b|\bbg-black\b|\bdark:/);
  assert.doesNotMatch(sheetMarkup, /text-(gray|slate|blue)-\d/);
});

test('every sheet variable used is defined for light, dark and print', () => {
  const used = new Set([...sheetMarkup.matchAll(/var\((--sheet-[\w-]+)\)/g)].map((m) => m[1]));
  assert.ok(used.size > 10);
  for (const [mode, { vars: v }] of Object.entries(modes)) {
    for (const name of used) assert.ok(v[name], `${name} missing in ${mode}`);
  }
});

for (const mode of ['light', 'dark', 'print']) {
  test(`${mode}: sheet text has WCAG AA contrast on its backgrounds`, () => {
    const { vars: v, tok } = modes[mode];
    const bg = rgba(resolve(mode, v['--sheet-bg'], tok));
    const head = rgba(v['--sheet-head-bg'], bg);
    const total = rgba(v['--sheet-total-bg'], bg);
    for (const name of TEXT) {
      const fg = rgba(resolve(mode, v[name], tok));
      const surfaces = name === '--sheet-total-ink' ? [total] : name === '--sheet-ink' ? [bg, head, total] : [bg];
      for (const s of surfaces) assert.ok(ratio(fg, s) >= 4.5, `${mode} ${name} ${ratio(fg, s).toFixed(2)}:1`);
    }
    assert.ok(ratio(rgba(v['--sheet-badge-ink']), rgba(v['--sheet-badge-bg'])) >= 7, `${mode} title badge`);
    assert.ok(ratio(rgba(v['--sheet-line'], bg), bg) >= 3, `${mode} table lines visible`);
  });
}

test('light mode keeps the original palette', () => {
  assert.strictEqual(light['--sheet-bg'], '#ffffff');
  assert.strictEqual(light['--sheet-ink'], '#000000');
  assert.strictEqual(light['--sheet-line'], '#000000');
  assert.strictEqual(light['--sheet-muted'], '#4b5563'); // gray-600
  assert.strictEqual(light['--sheet-accent'], '#1e3a8a'); // blue-900
  assert.strictEqual(light['--sheet-head-bg'], '#f3f4f6'); // gray-100
  assert.strictEqual(light['--sheet-badge-bg'], '#000000');
});

test('print/PDF uses the light palette whatever the app theme', () => {
  for (const name of Object.keys(light)) {
    if (name === '--sheet-row-hover' || name === '--sheet-total-ink') continue;
    assert.strictEqual(print[name], light[name], `${name} differs in print`);
  }
  assert.strictEqual(print['--sheet-bg'], '#ffffff');
  // the dark-theme rule must be overridden by an equally specific print rule that comes later
  assert.ok(styleBlock.indexOf('@media print') > styleBlock.indexOf('[data-app-theme="dark"] #uniex-dispatch-manifest-sheet {'));
});

test('dark mode is genuinely light-on-dark', () => {
  const bg = rgba(resolve('dark', dark['--sheet-bg'], darkTokens));
  assert.ok(lum(rgba(dark['--sheet-ink'])) > 0.8 && lum(bg) < 0.05);
});
