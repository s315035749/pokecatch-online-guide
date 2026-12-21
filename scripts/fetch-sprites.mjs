// 下载站点用到的宝可梦精灵图到 docs/public/sprites，避免运行时依赖外部 CDN。
// 用法：npm run sprites（已存在的文件会跳过）
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORM_SPRITE_ID, FORM_SPRITE_SOURCE } from '../docs/.vitepress/theme/utils/sprite.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = join(root, 'docs/.vitepress/data');
const outDir = join(root, 'docs/public/sprites/pokemon');
const SOURCES = [
  'https://fastly.jsdelivr.net/gh/PokeAPI/sprites@master/sprites/pokemon/',
  'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/'
];
const MAX_DEX = 721;

const ids = new Set(Object.values(FORM_SPRITE_ID));
for (let i = 1; i <= MAX_DEX; i++) ids.add(i);

for (const file of readdirSync(dataDir).filter((f) => f.endsWith('.json'))) {
  const src = readFileSync(join(dataDir, file), 'utf8');
  for (const m of src.matchAll(/"spriteId"\s*:\s*(\d+)/g)) {
    const n = Number(m[1]);
    if (n <= MAX_DEX || n > 10000) ids.add(n);
  }
}

const jobs = [];
for (const id of ids) jobs.push({ rel: `${id}.png`, source: `${FORM_SPRITE_SOURCE[id] ?? id}.png` });
for (let i = 1; i <= MAX_DEX; i++) jobs.push({ rel: `shiny/${i}.png`, source: `shiny/${FORM_SPRITE_SOURCE[i] ?? i}.png` });
const megaGuide = JSON.parse(readFileSync(join(dataDir, 'mega-guide.json'), 'utf8'));
for (const form of megaGuide.forms) jobs.push({ rel: `shiny/${FORM_SPRITE_ID[form.id]}.png` });

mkdirSync(join(outDir, 'shiny'), { recursive: true });

async function fetchOne(source) {
  for (const base of SOURCES) {
    try {
      const res = await fetch(base + source);
      if (res.ok) return Buffer.from(await res.arrayBuffer());
    } catch {
      /* 换下一个源 */
    }
  }
  return null;
}

let done = 0;
let skipped = 0;
const missing = [];
const queue = jobs.filter((j) => {
  if (existsSync(join(outDir, j.rel))) {
    skipped++;
    return false;
  }
  return true;
});

async function worker() {
  while (queue.length) {
    const { rel, source = rel } = queue.shift();
    const buf = await fetchOne(source);
    if (buf) {
      writeFileSync(join(outDir, rel), buf);
      done++;
    } else {
      missing.push(rel);
    }
  }
}

await Promise.all(Array.from({ length: 16 }, worker));
console.log(`下载 ${done}，已存在 ${skipped}，缺失 ${missing.length}`);
if (missing.length) {
  console.log('缺失：', missing.join(', '));
  process.exitCode = 1;
}
