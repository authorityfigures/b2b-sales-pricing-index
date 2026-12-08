#!/usr/bin/env node
/**
 * Automated dataset validator for authorityfigures/b2b-sales-pricing-index.
 * Validates JSON schemas, RFC-4180 CSV row parity, valid HTTPS URLs, ISO dates,
 * absence of NaN/undefined values, non-empty facts, and summary metric consistency.
 *
 * Usage:
 *   node scripts/validate.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', 'data');

const ALLOWED_CATEGORIES = new Set([
  'Buying Signals, Intent & Visitor ID',
  'Contact Databases & Enrichment',
  'AI SDRs & AI Sales Agents',
  'Cold Email & Sales Engagement',
  'LinkedIn Outreach & Automation',
  'Workflow, Scraping & Orchestration',
  'CRM, Meeting & GTM Assistants',
]);

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const errors = [];
const checks = [];

function assert(condition, message) {
  if (!condition) {
    errors.push(message);
  }
}

function isValidHttpsUrl(str) {
  if (typeof str !== 'string') return false;
  try {
    const u = new URL(str);
    return u.protocol === 'https:' && Boolean(u.hostname);
  } catch {
    return false;
  }
}

function isFinitePositiveNumber(val) {
  return typeof val === 'number' && Number.isFinite(val) && val > 0;
}

/**
 * RFC-4180 compliant CSV parser supporting quoted fields, escaped quotes (""),
 * and embedded commas/newlines.
 */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (inQuotes) {
    throw new Error('Unterminated quoted field in CSV');
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function checkNoForbiddenLiterals(fileName, raw) {
  assert(!/\bNaN\b/.test(raw), `${fileName}: contains forbidden literal "NaN"`);
  assert(!/\bundefined\b/.test(raw), `${fileName}: contains forbidden literal "undefined"`);
}

function validateVendorsJson() {
  const filePath = path.join(DATA_DIR, 'vendors.json');
  const raw = fs.readFileSync(filePath, 'utf8');
  checkNoForbiddenLiterals('vendors.json', raw);
  const vendors = JSON.parse(raw);

  assert(Array.isArray(vendors), 'vendors.json: root must be an array');
  assert(vendors.length >= 70, `vendors.json: expected >= 70 vendors, got ${vendors.length}`);

  const seenNames = new Set();
  for (let i = 0; i < vendors.length; i++) {
    const v = vendors[i];
    const tag = `vendors.json[${i}] (${v?.name || 'unknown'})`;

    assert(typeof v.name === 'string' && v.name.trim().length > 0, `${tag}: invalid name`);
    assert(!seenNames.has(v.name), `${tag}: duplicate vendor name`);
    seenNames.add(v.name);

    assert(ALLOWED_CATEGORIES.has(v.category), `${tag}: unknown category "${v.category}"`);
    assert(isValidHttpsUrl(v.pricing_url), `${tag}: invalid pricing_url "${v.pricing_url}"`);
    assert(ISO_DATE_RE.test(v.last_checked), `${tag}: invalid last_checked "${v.last_checked}"`);
    assert(typeof v.quote_only === 'boolean', `${tag}: quote_only must be boolean`);
    assert(typeof v.has_free_plan_or_trial === 'boolean', `${tag}: has_free_plan_or_trial must be boolean`);
    assert(
      typeof v.summary_fact === 'string' && v.summary_fact.trim().length >= 15,
      `${tag}: summary_fact must be non-empty (>= 15 chars)`
    );

    assert(
      v.extracted_monthly_usd === null || isFinitePositiveNumber(v.extracted_monthly_usd),
      `${tag}: invalid extracted_monthly_usd "${v.extracted_monthly_usd}"`
    );
    assert(
      v.extracted_annual_monthly_usd === null || isFinitePositiveNumber(v.extracted_annual_monthly_usd),
      `${tag}: invalid extracted_annual_monthly_usd "${v.extracted_annual_monthly_usd}"`
    );
    assert(
      v.monthly_tax_pct === null || (typeof v.monthly_tax_pct === 'number' && Number.isFinite(v.monthly_tax_pct)),
      `${tag}: invalid monthly_tax_pct "${v.monthly_tax_pct}"`
    );

    if (v.quote_only) {
      assert(
        v.extracted_monthly_usd === null &&
          v.extracted_annual_monthly_usd === null &&
          v.monthly_tax_pct === null,
        `${tag}: quote_only vendor must have null extracted prices`
      );
    }

    if (v.extracted_monthly_usd !== null && v.extracted_annual_monthly_usd !== null) {
      const expectedTax = Number(
        (((v.extracted_monthly_usd - v.extracted_annual_monthly_usd) / v.extracted_annual_monthly_usd) * 100).toFixed(1)
      );
      assert(
        v.monthly_tax_pct !== null && Math.abs(v.monthly_tax_pct - expectedTax) <= 0.15,
        `${tag}: monthly_tax_pct (${v.monthly_tax_pct}) does not match computed (${expectedTax})`
      );
    } else {
      assert(v.monthly_tax_pct === null, `${tag}: monthly_tax_pct must be null when one billing rate is null`);
    }

    assert(
      v.bravabase_analysis_url === null ||
        (isValidHttpsUrl(v.bravabase_analysis_url) && v.bravabase_analysis_url.startsWith('https://bravabase.ai/')),
      `${tag}: invalid bravabase_analysis_url "${v.bravabase_analysis_url}"`
    );
  }

  checks.push(`vendors.json: ${vendors.length} vendors valid (unique names, valid URLs, valid dates, non-empty facts)`);
  return vendors;
}

function validateVendorsCsv(vendors) {
  const filePath = path.join(DATA_DIR, 'vendors.csv');
  const raw = fs.readFileSync(filePath, 'utf8');
  checkNoForbiddenLiterals('vendors.csv', raw);

  const rows = parseCsv(raw);
  const expectedHeader = [
    'name',
    'category',
    'pricing_url',
    'last_checked',
    'quote_only',
    'has_free_plan_or_trial',
    'extracted_monthly_usd',
    'extracted_annual_monthly_usd',
    'monthly_tax_pct',
    'bravabase_analysis_url',
    'summary_fact',
  ];

  assert(rows.length === vendors.length + 1, `vendors.csv: row count (${rows.length - 1}) != vendors.json (${vendors.length})`);
  assert(
    JSON.stringify(rows[0]) === JSON.stringify(expectedHeader),
    `vendors.csv: header mismatch (${JSON.stringify(rows[0])})`
  );

  for (let i = 0; i < vendors.length; i++) {
    const csvRow = rows[i + 1];
    const v = vendors[i];
    assert(csvRow.length === expectedHeader.length, `vendors.csv row ${i + 2}: column count mismatch`);
    assert(csvRow[0] === v.name, `vendors.csv row ${i + 2}: name "${csvRow[0]}" != "${v.name}"`);
    assert(csvRow[1] === v.category, `vendors.csv row ${i + 2}: category mismatch`);
    assert(csvRow[2] === v.pricing_url, `vendors.csv row ${i + 2}: pricing_url mismatch`);
    assert(csvRow[3] === v.last_checked, `vendors.csv row ${i + 2}: last_checked mismatch`);
    assert(csvRow[4] === String(v.quote_only), `vendors.csv row ${i + 2}: quote_only mismatch`);
    assert(csvRow[5] === String(v.has_free_plan_or_trial), `vendors.csv row ${i + 2}: has_free_plan_or_trial mismatch`);
    assert(
      csvRow[6] === (v.extracted_monthly_usd === null ? '' : String(v.extracted_monthly_usd)),
      `vendors.csv row ${i + 2}: extracted_monthly_usd mismatch`
    );
    assert(
      csvRow[7] === (v.extracted_annual_monthly_usd === null ? '' : String(v.extracted_annual_monthly_usd)),
      `vendors.csv row ${i + 2}: extracted_annual_monthly_usd mismatch`
    );
    assert(
      csvRow[8] === (v.monthly_tax_pct === null ? '' : String(v.monthly_tax_pct)),
      `vendors.csv row ${i + 2}: monthly_tax_pct mismatch`
    );
    assert(
      csvRow[9] === (v.bravabase_analysis_url === null ? '' : v.bravabase_analysis_url),
      `vendors.csv row ${i + 2}: bravabase_analysis_url mismatch`
    );
    assert(csvRow[10] === v.summary_fact, `vendors.csv row ${i + 2}: summary_fact mismatch`);
  }

  checks.push(`vendors.csv: 100% RFC-4180 parity across ${vendors.length} rows and ${expectedHeader.length} columns`);
}

function validatePriceChangesJson() {
  const filePath = path.join(DATA_DIR, 'price-changes.json');
  const raw = fs.readFileSync(filePath, 'utf8');
  checkNoForbiddenLiterals('price-changes.json', raw);
  const events = JSON.parse(raw);

  assert(Array.isArray(events) && events.length > 0, 'price-changes.json: must be a non-empty array');

  let prevDate = '';
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    const tag = `price-changes.json[${i}]`;
    assert(ISO_DATE_RE.test(e.date), `${tag}: invalid date "${e.date}"`);
    assert(e.date >= prevDate, `${tag}: not chronologically sorted (${e.date} < ${prevDate})`);
    prevDate = e.date;
    assert(typeof e.vendor === 'string' && e.vendor.trim().length > 0, `${tag}: invalid vendor`);
    assert(isValidHttpsUrl(e.pricing_url), `${tag}: invalid pricing_url "${e.pricing_url}"`);
    assert(e.changes && typeof e.changes === 'object', `${tag}: missing changes object`);
    for (const k of ['added', 'removed', 'units_added', 'units_removed']) {
      assert(Array.isArray(e.changes[k]), `${tag}: changes.${k} must be an array`);
    }
    assert(typeof e.note === 'string' && e.note.trim().length >= 10, `${tag}: note must be non-empty`);
  }

  checks.push(`price-changes.json: ${events.length} chronological price-change events valid`);
  return events;
}

function validateSummaryJson(vendors, events) {
  const filePath = path.join(DATA_DIR, 'summary.json');
  const raw = fs.readFileSync(filePath, 'utf8');
  checkNoForbiddenLiterals('summary.json', raw);
  const summary = JSON.parse(raw);

  assert(ISO_DATE_RE.test(summary.updated_at), `summary.json: invalid updated_at "${summary.updated_at}"`);
  assert(summary.license === 'CC-BY-4.0', `summary.json: expected license CC-BY-4.0`);
  assert(isValidHttpsUrl(summary.study_url), 'summary.json: invalid study_url');
  assert(isValidHttpsUrl(summary.interactive_index_url), 'summary.json: invalid interactive_index_url');
  assert(isValidHttpsUrl(summary.stack_calculator_url), 'summary.json: invalid stack_calculator_url');

  const hm = summary.headline_metrics;
  const liveQuoteCount = vendors.filter((v) => v.quote_only).length;
  const liveQuoteRate = Number(((liveQuoteCount / vendors.length) * 100).toFixed(1));
  const liveDualCount = vendors.filter(
    (v) => v.extracted_monthly_usd !== null && v.extracted_annual_monthly_usd !== null
  ).length;
  const liveUsdPriced = vendors.filter(
    (v) => v.extracted_monthly_usd !== null || v.extracted_annual_monthly_usd !== null
  ).length;

  assert(hm.vendors_tracked === vendors.length, 'summary.json: vendors_tracked mismatch');
  assert(hm.usd_priced_vendors === liveUsdPriced, 'summary.json: usd_priced_vendors mismatch');
  assert(hm.quote_wall.quote_only_count === liveQuoteCount, 'summary.json: quote_only_count mismatch');
  assert(hm.quote_wall.quote_only_rate_pct === liveQuoteRate, 'summary.json: quote_only_rate_pct mismatch');
  assert(hm.monthly_tax.sample_size_usd_dual_billed === liveDualCount, 'summary.json: monthly_tax sample size mismatch');
  assert(
    summary.audit_window.observed_price_change_events === events.length,
    'summary.json: observed_price_change_events mismatch'
  );

  checks.push(
    `summary.json: headline metrics verified (${hm.vendors_tracked} vendors, ${hm.quote_wall.quote_only_rate_pct}% quote-only, +${hm.monthly_tax.median_markup_pct}% median monthly tax, updated ${summary.updated_at})`
  );
}

function main() {
  const vendors = validateVendorsJson();
  validateVendorsCsv(vendors);
  const events = validatePriceChangesJson();
  validateSummaryJson(vendors, events);

  if (errors.length > 0) {
    console.error(`VALIDATION FAILED (${errors.length} error${errors.length === 1 ? '' : 's'}):`);
    for (const err of errors) {
      console.error(`  ✗ ${err}`);
    }
    process.exit(1);
  }

  console.log('VALIDATION PASSED:');
  for (const msg of checks) {
    console.log(`  ✓ ${msg}`);
  }
}

main();
