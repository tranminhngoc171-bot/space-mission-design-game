#!/usr/bin/env node
/**
 * ABANDONN — Automated Preflight Quality Gate (Pillar 4)
 *
 * Runs a 5-stage preflight check from the repository root (zero external dependencies):
 *   Stage 1: JS Syntax Check (src/, phase2/)
 *   Stage 2: Phase 2 Deploy Path Guard (no non-comment ../src/ refs in phase2/)
 *   Stage 3: CSS Brace Balance (src/css/, phase2/)
 *   Stage 4: Engine & Data Test Suite
 *   Stage 5: Summary Table & Exit Code (0 = all pass, 1 = any fail)
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const EXCLUDED_DIRS = new Set(['dist-local', 'node_modules']);

/**
 * Recursively collect files matching given extensions under a directory.
 * @param {string} dirPath
 * @param {Set<string>} extensions
 * @returns {string[]}
 */
function collectFiles(dirPath, extensions) {
  const results = [];
  if (!fs.existsSync(dirPath)) return results;

  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      results.push(...collectFiles(path.join(dirPath, entry.name), extensions));
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (extensions.has(ext)) {
        results.push(path.join(dirPath, entry.name));
      }
    }
  }
  return results;
}

/**
 * Format a path relative to ROOT with forward slashes for readable output.
 * @param {string} absPath
 * @returns {string}
 */
function rel(absPath) {
  return path.relative(ROOT, absPath).split(path.sep).join('/');
}

/**
 * Stage 1: JS Syntax Check
 * Recursively scans all .js and .mjs files in src/ and phase2/ and runs `node --check`.
 */
function runStage1JsSyntax() {
  console.log('\n=== Stage 1: JS Syntax Check ===');
  const exts = new Set(['.js', '.mjs']);
  const files = [
    ...collectFiles(path.join(ROOT, 'src'), exts),
    ...collectFiles(path.join(ROOT, 'phase2'), exts),
  ];

  const failures = [];
  for (const file of files) {
    const res = spawnSync(process.execPath, ['--check', file], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    if (res.error || res.status !== 0) {
      const detail = (res.stderr || res.error?.message || 'Unknown syntax error').trim();
      failures.push({ file: rel(file), detail });
    }
  }

  console.log(`Checked ${files.length} JS/MJS file(s).`);
  if (failures.length > 0) {
    for (const f of failures) {
      console.log(`  [FAIL] ${f.file}`);
      console.log(`         ${f.detail.split('\n')[0]}`);
    }
  } else {
    console.log('  All JS/MJS files passed syntax check.');
  }

  return {
    stage: 'Stage 1: JS Syntax Check',
    passed: failures.length === 0 && files.length > 0,
    detail:
      failures.length === 0
        ? `${files.length} files OK`
        : `${failures.length}/${files.length} failed`,
  };
}

/**
 * Stage 2: Phase 2 Deploy Path Guard
 * Scans all .js and .css files in phase2/ for non-comment `../src/` imports/urls.
 */
function runStage2DeployPathGuard() {
  console.log('\n=== Stage 2: Phase 2 Deploy Path Guard ===');
  const exts = new Set(['.js', '.css']);
  const files = collectFiles(path.join(ROOT, 'phase2'), exts);

  const violations = [];
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    // Strip /* ... */ block comments while preserving line numbers
    const withoutBlockComments = content.replace(/\/\*[\s\S]*?\*\//g, (match) =>
      match.replace(/[^\n]/g, '')
    );
    const lines = withoutBlockComments.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i];
      const trimmed = rawLine.trim();
      if (
        !trimmed ||
        trimmed.startsWith('*') ||
        trimmed.startsWith('/*') ||
        trimmed.startsWith('//') ||
        trimmed.startsWith('-')
      ) {
        continue;
      }
      if (rawLine.includes('../src/')) {
        violations.push({
          file: rel(file),
          line: i + 1,
          text: trimmed,
        });
      }
    }
  }

  console.log(`Scanned ${files.length} Phase 2 JS/CSS file(s).`);
  if (violations.length > 0) {
    for (const v of violations) {
      console.log(`  [FAIL] ${v.file}:${v.line} -> ${v.text}`);
    }
  } else {
    console.log('  No forbidden ../src/ references found in phase2/.');
  }

  return {
    stage: 'Stage 2: Phase 2 Deploy Path Guard',
    passed: violations.length === 0,
    detail:
      violations.length === 0
        ? `${files.length} files clean`
        : `${violations.length} violation(s)`,
  };
}

/**
 * Stage 3: CSS Brace Balance
 * Scans all .css files in src/css/ and phase2/ and verifies { count === } count
 * after stripping /* ... *\/ comments.
 */
function runStage3CssBraceBalance() {
  console.log('\n=== Stage 3: CSS Brace Balance ===');
  const exts = new Set(['.css']);
  const files = [
    ...collectFiles(path.join(ROOT, 'src', 'css'), exts),
    ...collectFiles(path.join(ROOT, 'phase2'), exts),
  ];

  const unbalanced = [];
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const stripped = content.replace(/\/\*[\s\S]*?\*\//g, '');
    let openCount = 0;
    let closeCount = 0;
    for (let i = 0; i < stripped.length; i++) {
      const ch = stripped[i];
      if (ch === '{') openCount++;
      else if (ch === '}') closeCount++;
    }
    if (openCount !== closeCount) {
      unbalanced.push({
        file: rel(file),
        openCount,
        closeCount,
      });
    }
  }

  console.log(`Checked ${files.length} CSS file(s).`);
  if (unbalanced.length > 0) {
    for (const u of unbalanced) {
      console.log(
        `  [FAIL] ${u.file} ({ = ${u.openCount}, } = ${u.closeCount})`
      );
    }
  } else {
    console.log('  All CSS files have balanced braces.');
  }

  return {
    stage: 'Stage 3: CSS Brace Balance',
    passed: unbalanced.length === 0 && files.length > 0,
    detail:
      unbalanced.length === 0
        ? `${files.length} files balanced`
        : `${unbalanced.length}/${files.length} unbalanced`,
  };
}

/**
 * Stage 4: Engine & Data Test Suite
 * Executes the four core test scripts and checks exit code 0 for each.
 */
function runStage4TestSuite() {
  console.log('\n=== Stage 4: Engine & Data Test Suite ===');
  const testScripts = [
    'scripts/test_nasa_data.mjs',
    'scripts/test_negotiation.mjs',
    'scripts/test_mission_viz.mjs',
    'scripts/smoke_engine.mjs',
  ];

  const failures = [];
  for (const scriptRel of testScripts) {
    const absPath = path.join(ROOT, scriptRel);
    if (!fs.existsSync(absPath)) {
      console.log(`  [FAIL] ${scriptRel} (file not found)`);
      failures.push({ script: scriptRel, reason: 'file not found' });
      continue;
    }
    const res = spawnSync(process.execPath, [absPath], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    if (res.error || res.status !== 0) {
      const errOut = (res.stderr || res.stdout || res.error?.message || '').trim();
      console.log(`  [FAIL] ${scriptRel} (exit ${res.status ?? 'err'})`);
      if (errOut) {
        const snippet = errOut.split('\n').slice(0, 5).join('\n         ');
        console.log(`         ${snippet}`);
      }
      failures.push({ script: scriptRel, reason: `exit ${res.status ?? 'err'}` });
    } else {
      console.log(`  [PASS] ${scriptRel}`);
    }
  }

  return {
    stage: 'Stage 4: Engine & Data Test Suite',
    passed: failures.length === 0,
    detail: `${testScripts.length - failures.length}/${testScripts.length} passed`,
  };
}

/**
 * Stage 5: Print Clean Summary Table
 * @param {Array<{stage: string, passed: boolean, detail: string}>} results
 */
function printSummaryTable(results) {
  console.log('\n=== Stage 5: Preflight Summary ===');
  const stageWidth = Math.max(
    'Stage'.length,
    ...results.map((r) => r.stage.length)
  );
  const statusWidth = 8;
  const detailWidth = Math.max(
    'Details'.length,
    ...results.map((r) => r.detail.length)
  );

  const border = `+${'-'.repeat(stageWidth + 2)}+${'-'.repeat(statusWidth + 2)}+${'-'.repeat(detailWidth + 2)}+`;
  const row = (c1, c2, c3) =>
    `| ${c1.padEnd(stageWidth)} | ${c2.padEnd(statusWidth)} | ${c3.padEnd(detailWidth)} |`;

  console.log(border);
  console.log(row('Stage', 'Status', 'Details'));
  console.log(border);
  for (const r of results) {
    console.log(row(r.stage, r.passed ? '[PASS]' : '[FAIL]', r.detail));
  }
  console.log(border);

  const allPassed = results.every((r) => r.passed);
  console.log(
    `OVERALL: ${allPassed ? '[PASS] All preflight gates passed.' : '[FAIL] One or more preflight gates failed.'}`
  );
  return allPassed;
}

function main() {
  const results = [
    runStage1JsSyntax(),
    runStage2DeployPathGuard(),
    runStage3CssBraceBalance(),
    runStage4TestSuite(),
  ];

  const allPassed = printSummaryTable(results);
  process.exit(allPassed ? 0 : 1);
}

main();
