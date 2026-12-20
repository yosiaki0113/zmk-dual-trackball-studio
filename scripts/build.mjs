/**
 * Zero-dependency bundler: builds standalone root index.html so the app
 * works both over file:// (double-click) and http://localhost.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const srcDir = path.join(rootDir, 'src');

const moduleOrder = [
  'i18n.js',
  'keymap/layout.js',
  'keymap/keycodes.js',
  'keymap/hidUsage.js',
  'device/zmkProto.js',
  'device/ripProto.js',
  'device/runtimeConfigProto.js',
  'device/customSettingsProto.js',
  'device/zmkStudioClient.js',
  'device/localConfigStore.js',
  'trackball/trackballConfig.js',
  'keymap/presets.js',
  'keymap/zmkGenerator.js',
  'keymap/zmkParser.js',
  'trackball/ripSetupGenerator.js',
  'ui/trackballSimulator.js',
  'ui/typingTest.js',
  'ui/app.js'
];

function stripModuleSyntax(code) {
  return code
    .replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"];\s*$/gm, '')
    .replace(/^export\s+(?=(?:async\s+)?(?:function|const|let|var|class)\b)/gm, '');
}

const css = fs.readFileSync(path.join(srcDir, 'ui/styles.css'), 'utf8');
const bundledJs = moduleOrder
  .map((rel) => {
    const raw = fs.readFileSync(path.join(srcDir, rel), 'utf8');
    return `// === ${rel} ===\n${stripModuleSyntax(raw)}`;
  })
  .join('\n\n');

const standaloneHtml = `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ZMK Dual-Trackball Studio (40-Key)</title>
  <style>
${css}
  </style>
</head>
<body>
  <div id="app"></div>
  <script>
(() => {
  'use strict';
${bundledJs}
})();
  </script>
</body>
</html>
`;

fs.writeFileSync(path.join(rootDir, 'index.html'), standaloneHtml, 'utf8');
console.log('Built standalone index.html successfully.');
