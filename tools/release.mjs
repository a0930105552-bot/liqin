// 發布新版本：更新版本號、重新產生離線快取清單
// 用法：node tools/release.mjs 1.0.1
// 之後把整個資料夾上傳到 GitHub（覆蓋舊檔），使用者下次開啟 App 會看到「有新版本」提示。
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version || '')) { console.error('請提供版本號，例如：node tools/release.mjs 1.0.1'); process.exit(1); }

// 1) 收集要離線快取的檔案
const SKIP = new Set(['tools', 'docs', 'tests', 'push-server', 'test-output', 'qrcode', '.git', '.github', '.claude', 'node_modules']);
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name.startsWith('.') || SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (!/\.(md|txt)$/i.test(name) && name !== 'sw.js') files.push('./' + relative(root, p).split('\\').join('/'));
  }
})(root);
files.sort();
const list = ["  './',", ...files.map((f) => `  '${f}',`)].join('\n');

// 2) 更新 sw.js
const swPath = join(root, 'sw.js');
let sw = readFileSync(swPath, 'utf8');
sw = sw.replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`);
sw = sw.replace(/(\/\/ ASSETS-START[^\n]*\nconst ASSETS = \[\n)[\s\S]*?(\n\];\n\/\/ ASSETS-END)/, `$1${list}$2`);
writeFileSync(swPath, sw);

// 3) 更新 js/version.js
const today = new Date();
const d = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
writeFileSync(join(root, 'js/version.js'), `// 由 tools/release.mjs 自動更新\nexport const APP_VERSION = '${version}';\nexport const RELEASE_DATE = '${d}';\n`);

console.log(`禮勤 v${version} 準備完成，離線快取 ${files.length + 1} 個檔案。\n下一步：把資料夾內容上傳到 GitHub 儲存庫（覆蓋舊檔）。`);
