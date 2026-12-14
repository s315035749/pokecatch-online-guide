import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const cache = process.env.LOCAL_GAME_CACHE_DIR
  ? resolve(process.env.LOCAL_GAME_CACHE_DIR)
  : fileURLToPath(new URL('../../cache/', import.meta.url));
const snapshotFile = new URL('../docs/.vitepress/data/local-game-version.json', import.meta.url);

export function readLocalGameVersion() {
  const source = resolve(cache, 'app.js');
  if (!existsSync(source)) return null;
  // The native CONFIG.VERSION getter extracts v<version> from the first CHANGELOG title.
  const app = readFileSync(source, 'utf8');
  const firstTitle = app.match(/\.CHANGELOG\s*=\s*\[\s*\{\s*date\s*:\s*"[^"]+"\s*,\s*title\s*:\s*"([^"]+)"/)?.[1];
  const gameVersion = firstTitle?.match(/v(\d+(?:\.\d+)+)/)?.[1];
  if (!gameVersion) throw new Error('Local source exists, but its native CHANGELOG version could not be read.');
  return { gameVersion };
}

export function resolveGameVersion() {
  return (readLocalGameVersion() || JSON.parse(readFileSync(snapshotFile, 'utf8'))).gameVersion;
}

// Refresh the checked-in fallback before publishing from a cache-free CI checkout.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv.includes('--write')) {
  const current = readLocalGameVersion();
  if (!current) throw new Error('A local game cache is required to refresh the version snapshot.');
  writeFileSync(snapshotFile, JSON.stringify(current, null, 2) + '\n');
}

export { snapshotFile };
