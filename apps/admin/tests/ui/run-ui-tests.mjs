// Runs the component tests in this folder: each *.test.tsx is bundled with esbuild,
// its app-level imports (Next.js, @/lib/api, @/contexts, @uniex/*) are replaced by
// small stubs, and the bundle is executed against a jsdom window.
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ADMIN = path.resolve(here, '..', '..');
const SRC = path.join(ADMIN, 'src');
const outDir = fs.mkdtempSync(path.join(here, '.build-'));

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : []);

// Names imported from stubbed modules anywhere in the app, so each stub exports every one of them.
const needed = new Map();
for (const file of walk(SRC)) {
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+['"](next(?:\/[^'"]*)?|@uniex\/[^'"]*|@\/lib\/api|@\/contexts\/[^'"]*)['"]/g)) {
    const set = needed.get(m[2]) ?? new Set();
    m[1].split(',').map((s) => s.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0]).filter(Boolean).forEach((n) => set.add(n));
    needed.set(m[2], set);
  }
  for (const m of text.matchAll(/import\s+(\w+)\s+from\s+['"](next(?:\/[^'"]*)?|@uniex\/[^'"]*|@\/lib\/api|@\/contexts\/[^'"]*)['"]/g)) {
    const set = needed.get(m[2]) ?? new Set();
    set.add('default');
    needed.set(m[2], set);
  }
}

const implementations = {
  Button: "(props) => React.createElement('button', { type: props.type ?? 'button', disabled: props.disabled, onClick: props.onClick, className: props.className }, props.children)",
  cn: "(...a) => a.filter(Boolean).join(' ')",
  getApiBaseUrl: "() => 'http://test.local'",
  useAuth: "() => ({ user: { role: 'admin', email: 'admin@test.local' }, loading: false, isLoggedIn: true })",
  useTenantConfig: "() => ({ config: { company_name: 'UniEx', tenant_id: 1, branding: {} }, loading: false })",
  useFeatureFlags: "() => ({ flags: { ai_agent: true }, loading: false, loaded: true, hasFeature: (k) => k === 'ai_agent', refresh: async () => {} })",
  useRouter: "() => ({ push() {}, replace() {}, back() {} })",
  usePathname: "() => '/'",
  useSearchParams: "() => new URLSearchParams()",
  useAppTheme: "() => 'light'",
  default: 'function Stub() { return null; }',
};

const stubs = {
  name: 'app-stubs',
  setup(b) {
    b.onResolve({ filter: /^react(-dom)?(\/.*)?$/ }, (a) => ({ path: a.path, external: true }));
    b.onResolve({ filter: /^(next(\/.*)?|@uniex\/.*|@\/lib\/api|@\/contexts\/.*)$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => {
      const names = needed.get(a.path) ?? new Set();
      const lines = [...names].map((n) => (n === 'default'
        ? (a.path === 'next/link'
            ? "export default (props) => React.createElement('a', { href: props.href, 'aria-label': props['aria-label'], title: props.title, className: props.className, onClick: props.onClick }, props.children);"
            : `export default ${implementations.default};`)
        : `export const ${n} = ${implementations[n] ?? (n.endsWith('Api') ? "new Proxy({}, { get: (target, key) => (key in target ? target[key] : () => Promise.resolve([])) })" : '(...args) => undefined')};`));
      return { contents: `import React from 'react';\n${lines.join('\n') || 'export {};'}`, loader: 'js' };
    });
    b.onResolve({ filter: /^@\// }, (a) => b.resolve(path.join(SRC, a.path.slice(2)), { kind: a.kind, resolveDir: ADMIN }));
  },
};

const testFiles = fs.readdirSync(here).filter((f) => f.endsWith('.test.tsx')).map((f) => path.join(here, f));
const jsdom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
for (const key of ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'HTMLElement', 'Node', 'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  if (jsdom.window[key] !== undefined) Object.defineProperty(globalThis, key, { value: jsdom.window[key], configurable: true, writable: true });
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { cleanup } = await import('@testing-library/react');

let total = 0;
let failed = 0;
for (const file of testFiles) {
  const tests = [];
  globalThis.test = (name, fn) => tests.push({ name, fn });
  globalThis.expect = (actual) => ({
    toBe(expected) { if (actual !== expected) throw new Error(`expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`); },
    toEqual(expected) { if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`); },
    toBeTruthy() { if (!actual) throw new Error(`expected a truthy value, got ${actual}`); },
    toBeFalsy() { if (actual) throw new Error(`expected a falsy value, got ${JSON.stringify(actual)}`); },
    toContain(part) { if (!String(actual).includes(part)) throw new Error(`expected ${JSON.stringify(actual)} to contain ${JSON.stringify(part)}`); },
  });
  const outfile = path.join(outDir, `${path.basename(file, '.tsx')}.cjs`);
  await build({
    entryPoints: [file], bundle: true, outfile, platform: 'node', format: 'cjs', jsx: 'automatic',
    loader: { '.tsx': 'tsx', '.ts': 'ts' }, logLevel: 'error',
    nodePaths: [path.join(ADMIN, 'node_modules')], plugins: [stubs],
    external: ['react', 'react-dom', 'react/*', 'jsdom', '@testing-library/*'],
  });
  await import(pathToFileURL(outfile).href);
  for (const t of tests) {
    total += 1;
    try {
      await t.fn();
      console.log(`PASS ${path.basename(file)} :: ${t.name}`);
    } catch (err) {
      failed += 1;
      console.log(`FAIL ${path.basename(file)} :: ${t.name} -- ${err.message}`);
    } finally {
      cleanup();
    }
  }
}
fs.rmSync(outDir, { recursive: true, force: true });
console.log(`${total - failed} passed, ${failed} failed (${total} total)`);
process.exit(failed ? 1 : 0);
