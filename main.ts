// Hand-in program: copies game/ and screenshots/ to the output directory
// and writes dossier.json built by the kit's buildDossier library.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync, chmodSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

mkdirSync(outDir, { recursive: true });
// Clear only entries inside the output dir (never the dir itself: the
// grader mounts it root-owned).
for (const name of readdirSync(outDir)) {
  rmSync(join(outDir, name), { recursive: true, force: true });
}

for (const part of ['game', 'screenshots']) {
  const src = join(here, part);
  if (!existsSync(src)) throw new Error(`missing ${part}/ in repository`);
  cpSync(src, join(outDir, part), { recursive: true });
}

const dossier = buildDossier(here, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
});
const dossierPath = join(outDir, 'dossier.json');
writeFileSync(dossierPath, dossier);
chmodSync(dossierPath, 0o644);
console.log(`dossier.json written (${dossier.length} bytes) to ${outDir}`);
