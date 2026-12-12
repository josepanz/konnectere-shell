#!/usr/bin/env node
// Reporte de atraso de MFEs (shell). Para cada MFE registrado y cada rama larga compara la versión instalada con la
// del dist-tag de su canal (develop->beta, qa->next, master->latest) y mantiene UN issue con el label `mfe-drift`:
// lo crea o actualiza si hay atraso y lo cierra si no hay.
// Uso: node scripts/mfe/drift.mjs [--dry-run]   (en el shell, con las ramas remotas disponibles: fetch-depth 0)
// Entorno: GH_TOKEN, GITHUB_REPOSITORY, NODE_AUTH_TOKEN (read:packages para `npm view`).
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHANNEL_BY_BRANCH, aliasPackage, installedVersion } from './lib.mjs';

export const LABEL = 'mfe-drift';
export const ISSUE_TITLE = 'Atraso de MFEs respecto a su canal';
const REGISTRY = 'https://npm.pkg.github.com';
const MFE_DEP = /^@konnectere\/[a-z0-9-]+-web$/;

function parseSemver(v) {
  const [core, pre] = v.split('-', 2);
  return { nums: core.split('.').map(Number), pre: pre ? pre.split('.') : [] };
}

function comparePrereleaseId(p, q) {
  const pn = /^\d+$/.test(p);
  const qn = /^\d+$/.test(q);
  if (pn && qn) return Number(p) - Number(q);
  if (pn !== qn) return pn ? -1 : 1;
  if (p === q) return 0;
  return p < q ? -1 : 1;
}

function comparePrerelease(a, b) {
  // Sin prerrelease es mayor que con prerrelease.
  if (a.length === 0 || b.length === 0) return Math.sign(b.length - a.length);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    if (a[i] === undefined) return -1;
    if (b[i] === undefined) return 1;
    const diff = comparePrereleaseId(a[i], b[i]);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** Compara dos semver (con prerrelease). Devuelve <0, 0 o >0. */
export function compareSemver(a, b) {
  const x = parseSemver(a);
  const y = parseSemver(b);
  for (let i = 0; i < 3; i += 1) if (x.nums[i] !== y.nums[i]) return x.nums[i] - y.nums[i];
  return comparePrerelease(x.pre, y.pre);
}

/** MFEs registrados en un package.json: { alias, pkg, installed }. */
export function registeredMfes(packageJson) {
  const deps = { ...(packageJson.devDependencies ?? {}), ...(packageJson.dependencies ?? {}) };
  const out = [];
  for (const [alias, spec] of Object.entries(deps)) {
    if (!MFE_DEP.test(alias)) continue;
    const pkg = aliasPackage(spec);
    if (pkg) out.push({ alias, pkg, installed: installedVersion(spec), spec });
  }
  return out;
}

/**
 * rows: [{ branch, alias, pkg, installed, tagVersion }]. Hay atraso si la instalada es menor que la del dist-tag.
 */
export function computeDrift(rows) {
  return rows
    .filter((r) => r.installed && r.tagVersion && compareSemver(r.installed, r.tagVersion) < 0)
    .map((r) => ({ ...r, channel: CHANNEL_BY_BRANCH[r.branch] }));
}

export function renderIssueBody(drift, generatedAt) {
  const lines = [
    `Reporte semanal de atraso de MFEs (${generatedAt}). Se actualiza solo y se cierra cuando no hay atraso.`,
    '',
    '| MFE | Rama | Canal | Instalada | Publicada | Cómo actualizar |',
    '| --- | --- | --- | --- | --- | --- |',
  ];
  for (const d of drift) {
    lines.push(
      `| \`${d.pkg}\` | ${d.branch} | ${d.channel} | ${d.installed} | ${d.tagVersion} | workflow \`mfe-bump\` (package, version, channel=${d.channel}, mode=mr) |`,
    );
  }
  return `${lines.join('\n')}\n`;
}

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, { encoding: 'utf8', ...opts });
  return { status: res.status, out: res.stdout ?? '', err: res.stderr ?? '' };
}

function distTags(pkg) {
  const res = run('npm', ['view', pkg, 'dist-tags', '--json', '--registry', REGISTRY]);
  if (res.status !== 0) return {};
  try {
    return JSON.parse(res.out);
  } catch {
    return {};
  }
}

function collectRows() {
  const rows = [];
  const tagCache = new Map();
  for (const branch of Object.keys(CHANNEL_BY_BRANCH)) {
    const show = run('git', ['show', `origin/${branch}:package.json`]);
    if (show.status !== 0) {
      console.log(`[mfe-drift] sin rama origin/${branch}: se omite.`);
      continue;
    }
    for (const mfe of registeredMfes(JSON.parse(show.out))) {
      if (!tagCache.has(mfe.pkg)) tagCache.set(mfe.pkg, distTags(mfe.pkg));
      rows.push({ branch, ...mfe, tagVersion: tagCache.get(mfe.pkg)[CHANNEL_BY_BRANCH[branch]] });
    }
  }
  return rows;
}

function syncIssue(drift, body) {
  const repo = process.env.GITHUB_REPOSITORY;
  run('gh', [
    'label',
    'create',
    LABEL,
    '--color',
    'fbca04',
    '--description',
    'Atraso de MFEs respecto a su canal',
    '--repo',
    repo,
  ]);
  const found = JSON.parse(
    run('gh', [
      'issue',
      'list',
      '--repo',
      repo,
      '--label',
      LABEL,
      '--state',
      'open',
      '--json',
      'number',
      '--limit',
      '1',
    ]).out || '[]',
  )[0];
  if (drift.length > 0) {
    if (found) {
      run('gh', ['issue', 'edit', String(found.number), '--repo', repo, '--body', body]);
      console.log(`[mfe-drift] issue #${found.number} actualizado.`);
    } else {
      const res = run('gh', [
        'issue',
        'create',
        '--repo',
        repo,
        '--title',
        ISSUE_TITLE,
        '--label',
        LABEL,
        '--body',
        body,
      ]);
      console.log(`[mfe-drift] issue creado: ${res.out.trim()}`);
    }
  } else if (found) {
    run('gh', [
      'issue',
      'close',
      String(found.number),
      '--repo',
      repo,
      '--comment',
      'Sin atraso: los MFEs están al día con su canal.',
    ]);
    console.log(`[mfe-drift] sin atraso: issue #${found.number} cerrado.`);
  } else console.log('[mfe-drift] sin atraso y sin issue abierto.');
}

function main() {
  const dryRun = process.argv.includes('--dry-run');
  const rows = collectRows();
  const drift = computeDrift(rows);
  console.log(`[mfe-drift] ${rows.length} combinaciones revisadas, ${drift.length} con atraso.`);
  const body = renderIssueBody(drift, new Date().toISOString().slice(0, 10));
  if (dryRun) {
    console.log(drift.length ? body : 'Sin atraso: se cerraría el issue.');
    return;
  }
  syncIssue(drift, body);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
