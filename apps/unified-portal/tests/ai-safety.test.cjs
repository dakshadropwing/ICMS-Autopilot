const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const ts = require(require.resolve('typescript', { paths: [path.dirname(require.resolve('next/package.json'))] }));
const vm = require('node:vm');

const utilsPath = path.resolve(__dirname, '../../../packages/tenant-config/src/utils.ts');
const transpiled = ts.transpileModule(readFileSync(utilsPath, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const exportsObj = {};
vm.runInNewContext(transpiled, {
  exports: exportsObj,
  RegExp,
  Set,
  process: { env: {} },
  require: () => ({}),
});
const { sanitizeThemeCss } = exportsObj;

test('sanitizeThemeCss strips XSS vectors, url(), comments, and layout-breaking CSS rules', () => {
  assert.equal(sanitizeThemeCss('<script>alert(1)</script>'), '');
  assert.equal(sanitizeThemeCss('--brand-primary: javascript:alert(1);'), '');
  assert.equal(sanitizeThemeCss('/* bypass */ body { position: fixed; z-index: 9999; display: none; }'), '');
  assert.equal(sanitizeThemeCss('@import url(https://evil.test/x.css);'), '');
  assert.equal(sanitizeThemeCss('--brand-primary: url(https://evil.test/x);'), '');
  assert.equal(
    sanitizeThemeCss(':root { --brand-primary: #1F7A3D; --color-bg: #ffffff; }'),
    ':root { --brand-primary: #1F7A3D; --color-bg: #ffffff; }',
  );
});

test('unified-portal and shippysoft-portal sanitiseThemeCss delegate to @uniex/tenant-config', () => {
  const unifiedHelper = readFileSync(path.resolve(__dirname, '../src/lib/sanitiseThemeCss.ts'), 'utf8');
  const shippyHelper = readFileSync(path.resolve(__dirname, '../../shippysoft-portal/src/lib/sanitiseThemeCss.ts'), 'utf8');
  assert.match(unifiedHelper, /from '@uniex\/tenant-config'/);
  assert.match(shippyHelper, /from '@uniex\/tenant-config'/);
});

test('FeatureFlagsContext fails closed on ai_agent in unified-portal, shippysoft-portal, and admin', () => {
  const unifiedCtx = readFileSync(path.resolve(__dirname, '../src/contexts/FeatureFlagsContext.tsx'), 'utf8');
  const shippyCtx = readFileSync(path.resolve(__dirname, '../../shippysoft-portal/src/contexts/FeatureFlagsContext.tsx'), 'utf8');
  const adminCtx = readFileSync(path.resolve(__dirname, '../../admin/src/contexts/FeatureFlagsContext.tsx'), 'utf8');
  assert.match(unifiedCtx, /key === 'ai_agent'/);
  assert.match(shippyCtx, /key === 'ai_agent'/);
  assert.match(adminCtx, /key === 'ai_agent'/);
});
