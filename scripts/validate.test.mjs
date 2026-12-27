#!/usr/bin/env node
/**
 * Behavioral regression tests for scripts/validate.mjs and scripts/build-dataset.mjs.
 * Zero external dependencies (Node.js >= 20 built-in node:test).
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { validateDataset } from './validate.mjs';
import { parseArgs } from './build-dataset.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

function makeTempRepoCopy() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pricing-index-val-'));
  fs.mkdirSync(path.join(tmpDir, 'data'), { recursive: true });
  for (const name of ['vendors.json', 'vendors.csv', 'price-changes.json', 'summary.json']) {
    fs.copyFileSync(path.join(REPO_ROOT, 'data', name), path.join(tmpDir, 'data', name));
  }
  for (const name of ['README.md', 'CHANGELOG.md']) {
    fs.copyFileSync(path.join(REPO_ROOT, name), path.join(tmpDir, name));
  }
  return tmpDir;
}

function mutateJson(filePath, mutator) {
  const obj = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  mutator(obj);
  fs.writeFileSync(filePath, JSON.stringify(obj, null, 2) + '\n');
}

function withTempRepo(fn) {
  const tmpDir = makeTempRepoCopy();
  try {
    return fn(tmpDir);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

test('live repository dataset passes validateDataset cleanly', () => {
  const result = validateDataset(REPO_ROOT);
  assert.equal(result.ok, true, `Unexpected errors: ${result.errors.join('; ')}`);
  assert.equal(result.errors.length, 0);
  assert.ok(result.checks.length >= 6);
});

test('summary.json rejects corrupted monthly_tax, usd_entry_range, and category aggregates', () => {
  // 1. monthly_tax.median_markup_pct
  withTempRepo((dir) => {
    mutateJson(path.join(dir, 'data', 'summary.json'), (s) => {
      s.headline_metrics.monthly_tax.median_markup_pct += 1;
    });
    const res = validateDataset(dir);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('monthly_tax.median_markup_pct')));
  });

  // 2. monthly_tax.mean_markup_pct
  withTempRepo((dir) => {
    mutateJson(path.join(dir, 'data', 'summary.json'), (s) => {
      s.headline_metrics.monthly_tax.mean_markup_pct += 2.5;
    });
    const res = validateDataset(dir);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('monthly_tax.mean_markup_pct')));
  });

  // 3. monthly_tax.lowest_markup & highest_markup
  withTempRepo((dir) => {
    mutateJson(path.join(dir, 'data', 'summary.json'), (s) => {
      s.headline_metrics.monthly_tax.lowest_markup.vendor = 'Apollo';
      s.headline_metrics.monthly_tax.highest_markup.markup_pct = 99.9;
    });
    const res = validateDataset(dir);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('monthly_tax.lowest_markup.vendor')));
    assert.ok(res.errors.some((e) => e.includes('monthly_tax.highest_markup.markup_pct')));
  });

  // 4. usd_entry_range_monthly_equiv
  withTempRepo((dir) => {
    mutateJson(path.join(dir, 'data', 'summary.json'), (s) => {
      s.headline_metrics.usd_entry_range_monthly_equiv.min_usd = 5;
      s.headline_metrics.usd_entry_range_monthly_equiv.max_usd = 4000;
    });
    const res = validateDataset(dir);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('usd_entry_range_monthly_equiv.min_usd')));
    assert.ok(res.errors.some((e) => e.includes('usd_entry_range_monthly_equiv.max_usd')));
  });

  // 5. categories.* stats
  withTempRepo((dir) => {
    mutateJson(path.join(dir, 'data', 'summary.json'), (s) => {
      s.categories['AI SDRs & AI Sales Agents'].median_lowest_entry_usd = 123.45;
      s.categories['Contact Databases & Enrichment'].quote_only_pct = 99.9;
    });
    const res = validateDataset(dir);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('categories["AI SDRs & AI Sales Agents"].median_lowest_entry_usd')));
    assert.ok(res.errors.some((e) => e.includes('categories["Contact Databases & Enrichment"].quote_only_pct')));
  });
});

test('README.md vendor row count and parity checks detect missing or renamed rows', () => {
  withTempRepo((dir) => {
    const readmePath = path.join(dir, 'README.md');
    const raw = fs.readFileSync(readmePath, 'utf8');
    const withoutApollo = raw.replace(/^\| \*\*Apollo\*\* \|[^\n]+\n/m, '');
    fs.writeFileSync(readmePath, withoutApollo);
    const res = validateDataset(dir);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('README.md: vendor table row count')));
    assert.ok(res.errors.some((e) => e.includes('README.md: missing vendors from tables: Apollo')));
  });
});

test('CHANGELOG.md latest event parity detects stale top date or missing event', () => {
  withTempRepo((dir) => {
    const changelogPath = path.join(dir, 'CHANGELOG.md');
    const raw = fs.readFileSync(changelogPath, 'utf8');
    const withoutLatest = raw.replace(/### 2026-12-26\n- \*\*Reply\.io\*\*[^\n]+\n\n/, '');
    fs.writeFileSync(changelogPath, withoutLatest);
    const res = validateDataset(dir);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('CHANGELOG.md: latest Daily Snapshot Log date')));
    assert.ok(res.errors.some((e) => e.includes('2026-12-26|Reply.io')));
  });
});

test('forbidden literal checks allow legitimate English prose while rejecting structured sentinels and broken interpolations', () => {
  // Legitimate English prose mentioning "undefined" and "NaN" passes in both JSON and CSV
  withTempRepo((dir) => {
    const proseSuffix = ' Tier pricing is undefined on enterprise forms and third-party calculators show NaN in spreadsheets.';
    mutateJson(path.join(dir, 'data', 'vendors.json'), (vendors) => {
      vendors[0].summary_fact += proseSuffix;
    });
    const csvPath = path.join(dir, 'data', 'vendors.csv');
    const csvRaw = fs.readFileSync(csvPath, 'utf8');
    const vendors = JSON.parse(fs.readFileSync(path.join(dir, 'data', 'vendors.json'), 'utf8'));
    const oldFact = vendors[0].summary_fact.slice(0, -proseSuffix.length);
    const csvEscapedOld = `"${oldFact.replace(/"/g, '""')}"`;
    const csvEscapedNew = `"${vendors[0].summary_fact.replace(/"/g, '""')}"`;
    assert.ok(csvRaw.includes(csvEscapedOld), 'Expected to locate quoted summary_fact in vendors.csv');
    fs.writeFileSync(csvPath, csvRaw.replace(csvEscapedOld, csvEscapedNew));

    mutateJson(path.join(dir, 'data', 'price-changes.json'), (events) => {
      events[0].note += ' Contract floor remains undefined for custom seats.';
    });

    const res = validateDataset(dir);
    assert.equal(res.ok, true, `Prose should not false-fail: ${res.errors.join('; ')}`);
  });

  // Broken interpolation inside prose ($undefined / +NaN%) MUST fail
  withTempRepo((dir) => {
    mutateJson(path.join(dir, 'data', 'price-changes.json'), (events) => {
      events[0].note = 'Plan changed to $undefined/mo with +NaN% markup.';
    });
    const res = validateDataset(dir);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('broken numeric/currency interpolation')));
  });

  // Structured JSON field containing "undefined" or "NaN" MUST fail
  withTempRepo((dir) => {
    mutateJson(path.join(dir, 'data', 'price-changes.json'), (events) => {
      events[0].changes.added.push('$NaN');
    });
    const res = validateDataset(dir);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('forbidden literal (NaN/undefined/Infinity)')));
  });

  // Structured CSV column containing "NaN" MUST fail
  withTempRepo((dir) => {
    const csvPath = path.join(dir, 'data', 'vendors.csv');
    const csvRaw = fs.readFileSync(csvPath, 'utf8');
    fs.writeFileSync(csvPath, csvRaw.replace(',65,49,32.7,', ',NaN,49,32.7,'));
    const res = validateDataset(dir);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('vendors.csv') && e.includes('extracted_monthly_usd')));
  });
});

test('build-dataset.mjs parseArgs resolves BRAVABASE_MARKETING_GROWTH_DIR env var and sibling fallback', () => {
  const prev = process.env.BRAVABASE_MARKETING_GROWTH_DIR;
  try {
    delete process.env.BRAVABASE_MARKETING_GROWTH_DIR;
    const fallbackArgs = parseArgs(['node', 'scripts/build-dataset.mjs']);
    assert.equal(fallbackArgs.sourceDir, path.resolve(REPO_ROOT, '..', 'bravabase-marketing', 'growth'));

    process.env.BRAVABASE_MARKETING_GROWTH_DIR = '/tmp/custom-growth-dir';
    const envArgs = parseArgs(['node', 'scripts/build-dataset.mjs']);
    assert.equal(envArgs.sourceDir, path.resolve('/tmp/custom-growth-dir'));

    const cliArgs = parseArgs(['node', 'scripts/build-dataset.mjs', '--source-dir', '/tmp/cli-override']);
    assert.equal(cliArgs.sourceDir, path.resolve('/tmp/cli-override'));
  } finally {
    if (prev === undefined) {
      delete process.env.BRAVABASE_MARKETING_GROWTH_DIR;
    } else {
      process.env.BRAVABASE_MARKETING_GROWTH_DIR = prev;
    }
  }
});
