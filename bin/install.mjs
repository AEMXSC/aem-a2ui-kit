#!/usr/bin/env node
/**
 * Zero-dependency EDS site installer for @aemxsc/aem-a2ui-kit.
 *
 * Copies the self-contained `a2ui-surface` block, core A2UI engine, catalogs,
 * and Experience Workspace chat skill into any AEM Edge Delivery Services repo
 * (following the same pattern as AEMXSC/da-content-fragments).
 *
 * Usage:
 *   node bin/install.mjs [target-dir] [--dry-run]
 *   npx github:AEMXSC/aem-a2ui-kit install [--dry-run]
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KIT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const COPY_PATHS = [
  'blocks/a2ui-surface',
  'scripts/a2ui',
  'catalogs/eds-blocks',
  'catalogs/spectrum',
  'skills/a2ui-surface',
];

async function collectFiles(srcDir, relBase) {
  const entries = await fs.readdir(srcDir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const abs = path.join(srcDir, entry.name);
    const rel = path.join(relBase, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectFiles(abs, rel)));
    } else if (entry.isFile()) {
      files.push({ src: abs, rel });
    }
  }
  return files;
}

export async function installIntoSite(targetDir, { dryRun = false } = {}) {
  const resolvedTarget = path.resolve(targetDir);
  const allFiles = [];

  for (const relPath of COPY_PATHS) {
    const srcAbs = path.join(KIT_ROOT, relPath);
    allFiles.push(...(await collectFiles(srcAbs, relPath)));
  }

  for (const file of allFiles) {
    const dest = path.join(resolvedTarget, file.rel);
    if (!dryRun) {
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.copyFile(file.src, dest);
    }
  }

  return { targetDir: resolvedTarget, dryRun, files: allFiles.map((f) => f.rel) };
}

// Run when executed directly from CLI
const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const positional = args.filter((a) => !a.startsWith('-') && a !== 'install');
  const target = positional[0] || process.cwd();

  const result = await installIntoSite(target, { dryRun });
  console.log(`${dryRun ? '[dry-run] ' : ''}aem-a2ui-kit → ${result.targetDir}`);
  for (const rel of result.files) {
    console.log(`  ${dryRun ? 'would copy' : 'copied'} ${rel}`);
  }
  console.log('\nNext steps in Experience Workspace (DA):');
  console.log('  1. Add a library row in DA config:');
  console.log('     title: A2UI Studio');
  console.log('     path:  https://aemxsc.github.io/aem-a2ui-kit/tools/a2ui-studio/studio.html');
  console.log('  2. Paste skills/a2ui-surface/SKILL.md into https://da.live/apps/skills#/{org}/{site}');
  console.log('  3. Author an "A2UI Surface" block table on any page.');
}
