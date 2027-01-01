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
    const latestMatch = raw.match(/## Daily Snapshot Log[^\n]*\n\n(### (\d{4}-\d{2}-\d{2})\n(?:- \*\*([^\n*]+)\*\*[^\n]+\n)+\n?)/);
    assert.ok(latestMatch, 'Expected a latest Daily Snapshot Log date section in CHANGELOG.md');
    const [ , latestSection, latestDate, firstVendor ] = latestMatch;
    const withoutLatest = raw.replace(latestSection, '');
    fs.writeFileSync(changelogPath, withoutLatest);
    const res = validateDataset(dir);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('CHANGELOG.md: latest Daily Snapshot Log date')));
    assert.ok(res.errors.some((e) => e.includes(`${latestDate}|${firstVendor}`)));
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

/**
 * Minimal zero-dependency JSON Schema Draft 2020-12 evaluator covering the
 * keywords used in data/*.schema.json.
 */
function evaluateSchema(value, schema, rootSchema = schema, pointer = '$') {
  const errors = [];
  let node = schema;
  if (node.$ref) {
    const match = node.$ref.match(/^#\/\$defs\/(.+)$/);
    if (!match || !rootSchema.$defs?.[match[1]]) {
      errors.push(`${pointer}: unresolved $ref ${node.$ref}`);
      return errors;
    }
    node = rootSchema.$defs[match[1]];
  }

  const allowedTypes = Array.isArray(node.type) ? node.type : node.type ? [node.type] : null;
  if (allowedTypes) {
    const matchesType = allowedTypes.some((t) => {
      if (t === 'null') return value === null;
      if (t === 'array') return Array.isArray(value);
      if (t === 'object') return value !== null && typeof value === 'object' && !Array.isArray(value);
      if (t === 'integer') return typeof value === 'number' && Number.isInteger(value);
      if (t === 'number') return typeof value === 'number' && Number.isFinite(value);
      return typeof value === t;
    });
    if (!matchesType) {
      errors.push(`${pointer}: expected type ${allowedTypes.join('|')}, got ${value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value}`);
      return errors;
    }
  }

  if (value === null) return errors;

  if (node.enum && !node.enum.includes(value)) {
    errors.push(`${pointer}: value "${value}" not in enum`);
  }
  if (typeof value === 'string') {
    if (node.minLength !== undefined && value.length < node.minLength) {
      errors.push(`${pointer}: string length ${value.length} < minLength ${node.minLength}`);
    }
    if (node.pattern && !new RegExp(node.pattern).test(value)) {
      errors.push(`${pointer}: string "${value}" failed pattern ${node.pattern}`);
    }
  }
  if (typeof value === 'number') {
    if (node.minimum !== undefined && value < node.minimum) {
      errors.push(`${pointer}: number ${value} < minimum ${node.minimum}`);
    }
    if (node.maximum !== undefined && value > node.maximum) {
      errors.push(`${pointer}: number ${value} > maximum ${node.maximum}`);
    }
  }
  if (Array.isArray(value)) {
    if (node.minItems !== undefined && value.length < node.minItems) {
      errors.push(`${pointer}: array length ${value.length} < minItems ${node.minItems}`);
    }
    if (node.items) {
      value.forEach((item, idx) => {
        errors.push(...evaluateSchema(item, node.items, rootSchema, `${pointer}[${idx}]`));
      });
    }
  } else if (typeof value === 'object') {
    for (const reqKey of node.required || []) {
      if (!(reqKey in value)) {
        errors.push(`${pointer}: missing required property "${reqKey}"`);
      }
    }
    const props = node.properties || {};
    for (const [k, v] of Object.entries(value)) {
      if (k in props) {
        errors.push(...evaluateSchema(v, props[k], rootSchema, `${pointer}.${k}`));
      } else if (node.additionalProperties === false) {
        errors.push(`${pointer}: unexpected additional property "${k}"`);
      } else if (node.additionalProperties && typeof node.additionalProperties === 'object') {
        errors.push(...evaluateSchema(v, node.additionalProperties, rootSchema, `${pointer}.${k}`));
      }
    }
  }
  return errors;
}

test('JSON Schema Draft 2020-12 files validate live data/*.json and reject malformed records', () => {
  const pairs = [
    ['vendors.json', 'vendors.schema.json'],
    ['price-changes.json', 'price-changes.schema.json'],
    ['summary.json', 'summary.schema.json'],
  ];

  for (const [dataFile, schemaFile] of pairs) {
    const schema = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data', schemaFile), 'utf8'));
    const data = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data', dataFile), 'utf8'));
    assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema', `${schemaFile} must declare Draft 2020-12`);
    const errs = evaluateSchema(data, schema);
    assert.deepEqual(errs, [], `${dataFile} failed ${schemaFile}: ${errs.slice(0, 5).join('; ')}`);
  }

  // Negative checks: invalid mutations must fail each schema
  const vendorsSchema = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data', 'vendors.schema.json'), 'utf8'));
  const vendors = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data', 'vendors.json'), 'utf8'));
  const badVendor = [{ ...vendors[0], last_checked: 'not-a-date', unknown_field: 1 }];
  const vendorErrs = evaluateSchema(badVendor, vendorsSchema);
  assert.ok(vendorErrs.some((e) => e.includes('last_checked')));
  assert.ok(vendorErrs.some((e) => e.includes('unknown_field')));

  const changesSchema = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data', 'price-changes.schema.json'), 'utf8'));
  const changes = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data', 'price-changes.json'), 'utf8'));
  const badChange = [{ ...changes[0], changes: { ...changes[0].changes, added: [123] } }];
  assert.ok(evaluateSchema(badChange, changesSchema).some((e) => e.includes('.changes.added[0]')));

  const summarySchema = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data', 'summary.schema.json'), 'utf8'));
  const summary = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data', 'summary.json'), 'utf8'));
  const badSummary = { ...summary, headline_metrics: { ...summary.headline_metrics, vendors_tracked: '73' } };
  assert.ok(evaluateSchema(badSummary, summarySchema).some((e) => e.includes('vendors_tracked')));
});

test('package.json and validate.yml expose validate and test commands cleanly', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.private, false);
  assert.equal(pkg.scripts.validate, 'node scripts/validate.mjs');
  assert.equal(pkg.scripts.test, 'node --test scripts/validate.test.mjs');

  const wf = fs.readFileSync(path.join(REPO_ROOT, '.github/workflows/validate.yml'), 'utf8');
  assert.match(wf, /contents:\s*read/);
  assert.match(wf, /node scripts\/validate\.mjs/);
  assert.match(wf, /node --test scripts\/validate\.test\.mjs/);
});

