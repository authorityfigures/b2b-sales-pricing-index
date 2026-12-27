#!/usr/bin/env node
/**
 * Automated dataset validator for authorityfigures/b2b-sales-pricing-index.
 * Validates JSON schemas, RFC-4180 CSV row parity, valid HTTPS URLs, ISO dates,
 * absence of NaN/undefined sentinel values in structured JSON/CSV fields,
 * non-empty facts, all computed summary.json aggregates, README.md vendor table
 * parity, and CHANGELOG.md latest event parity.
 *
 * Usage:
 *   node scripts/validate.mjs [--root /path/to/repo]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO_ROOT = path.resolve(__dirname, '..');

const ADJACENT_CATEGORY = 'CRM, Meeting & GTM Assistants';
const ALLOWED_CATEGORIES = new Set([
  'Buying Signals, Intent & Visitor ID',
  'Contact Databases & Enrichment',
  'AI SDRs & AI Sales Agents',
  'Cold Email & Sales Engagement',
  'LinkedIn Outreach & Automation',
  'Workflow, Scraping & Orchestration',
  ADJACENT_CATEGORY,
]);

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EXACT_SENTINEL_RE = /^(?:NaN|undefined|Infinity|-Infinity)$/;
const STRUCTURED_FORBIDDEN_RE = /\b(?:NaN|undefined|Infinity)\b/;
const INTERPOLATION_FORBIDDEN_RE =
  /(?:[$€£]|(?<![A-Za-z0-9])[+-])\s*(?:NaN|undefined|Infinity)\b|\b(?:NaN|undefined|Infinity)\s*(?:%|\/(?:mo|yr|seat|user|month|year)\b)/;

const JSON_PROSE_KEYS = new Set([
  'summary_fact',
  'note',
  'raw_summary',
  'components',
  'max_base_plan_vendor',
]);

const CSV_PROSE_COLUMNS = new Set(['summary_fact']);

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

function median(sortedNums) {
  if (sortedNums.length === 0) return null;
  const mid = Math.floor(sortedNums.length / 2);
  if (sortedNums.length % 2 === 1) return sortedNums[mid];
  return (sortedNums[mid - 1] + sortedNums[mid]) / 2;
}

/**
 * RFC-4180 compliant CSV parser supporting quoted fields, escaped quotes (""),
 * and embedded commas/newlines.
 */
export function parseCsv(text) {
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

/**
 * Recursively inspect parsed JSON values for serialized NaN/undefined/Infinity
 * sentinels without false-failing on legitimate English prose in prose keys.
 */
function checkJsonNoForbiddenLiterals(assert, fileName, value, fieldPath = '', keyName = '') {
  if (typeof value === 'number') {
    assert(Number.isFinite(value), `${fileName}${fieldPath}: contains non-finite number`);
    return;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    const loc = fieldPath ? `${fileName}${fieldPath}` : fileName;
    assert(
      !EXACT_SENTINEL_RE.test(trimmed),
      `${loc}: contains forbidden sentinel literal "${trimmed}"`
    );
    if (JSON_PROSE_KEYS.has(keyName)) {
      assert(
        !INTERPOLATION_FORBIDDEN_RE.test(value),
        `${loc}: contains broken numeric/currency interpolation (NaN/undefined/Infinity)`
      );
    } else {
      assert(
        !STRUCTURED_FORBIDDEN_RE.test(value),
        `${loc}: contains forbidden literal (NaN/undefined/Infinity) in structured value "${value}"`
      );
    }
    return;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      checkJsonNoForbiddenLiterals(assert, fileName, value[i], `${fieldPath}[${i}]`, keyName);
    }
    return;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      const nextPath = fieldPath ? `${fieldPath}.${k}` : `.${k}`;
      checkJsonNoForbiddenLiterals(assert, fileName, v, nextPath, k);
    }
  }
}

/**
 * Inspect parsed CSV fields individually so legitimate English prose in
 * summary_fact does not false-fail while structured columns and broken
 * numeric interpolations are rejected.
 */
function checkCsvNoForbiddenLiterals(assert, fileName, rows, header) {
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      const colName = header[c] || `col_${c}`;
      const cell = row[c];
      const trimmed = cell.trim();
      const loc = `${fileName} row ${r + 1} (${colName})`;
      assert(
        !EXACT_SENTINEL_RE.test(trimmed),
        `${loc}: contains forbidden sentinel literal "${trimmed}"`
      );
      if (CSV_PROSE_COLUMNS.has(colName)) {
        assert(
          !INTERPOLATION_FORBIDDEN_RE.test(cell),
          `${loc}: contains broken numeric/currency interpolation (NaN/undefined/Infinity)`
        );
      } else {
        assert(
          !STRUCTURED_FORBIDDEN_RE.test(cell),
          `${loc}: contains forbidden literal (NaN/undefined/Infinity) in structured field "${cell}"`
        );
      }
    }
  }
}

function validateVendorsJson(assert, checks, dataDir) {
  const filePath = path.join(dataDir, 'vendors.json');
  const raw = fs.readFileSync(filePath, 'utf8');
  const vendors = JSON.parse(raw);
  checkJsonNoForbiddenLiterals(assert, 'vendors.json', vendors);

  assert(Array.isArray(vendors), 'vendors.json: root must be an array');
  if (!Array.isArray(vendors)) return [];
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

function validateVendorsCsv(assert, checks, dataDir, vendors) {
  const filePath = path.join(dataDir, 'vendors.csv');
  const raw = fs.readFileSync(filePath, 'utf8');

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

  checkCsvNoForbiddenLiterals(assert, 'vendors.csv', rows, expectedHeader);

  assert(rows.length === vendors.length + 1, `vendors.csv: row count (${rows.length - 1}) != vendors.json (${vendors.length})`);
  assert(
    JSON.stringify(rows[0]) === JSON.stringify(expectedHeader),
    `vendors.csv: header mismatch (${JSON.stringify(rows[0])})`
  );

  for (let i = 0; i < vendors.length; i++) {
    const csvRow = rows[i + 1];
    const v = vendors[i];
    if (!csvRow) continue;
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

function validatePriceChangesJson(assert, checks, dataDir) {
  const filePath = path.join(dataDir, 'price-changes.json');
  const raw = fs.readFileSync(filePath, 'utf8');
  const events = JSON.parse(raw);
  checkJsonNoForbiddenLiterals(assert, 'price-changes.json', events);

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
      assert(Array.isArray(e.changes?.[k]), `${tag}: changes.${k} must be an array`);
    }
    assert(typeof e.note === 'string' && e.note.trim().length >= 10, `${tag}: note must be non-empty`);
  }

  checks.push(`price-changes.json: ${events.length} chronological price-change events valid`);
  return events;
}

function validateSummaryJson(assert, checks, dataDir, vendors, events) {
  const filePath = path.join(dataDir, 'summary.json');
  const raw = fs.readFileSync(filePath, 'utf8');
  const summary = JSON.parse(raw);
  checkJsonNoForbiddenLiterals(assert, 'summary.json', summary);

  assert(ISO_DATE_RE.test(summary.updated_at), `summary.json: invalid updated_at "${summary.updated_at}"`);
  assert(summary.license === 'CC-BY-4.0', 'summary.json: expected license CC-BY-4.0');
  assert(isValidHttpsUrl(summary.study_url), 'summary.json: invalid study_url');
  assert(isValidHttpsUrl(summary.interactive_index_url), 'summary.json: invalid interactive_index_url');
  assert(isValidHttpsUrl(summary.stack_calculator_url), 'summary.json: invalid stack_calculator_url');

  const latestChecked = vendors
    .map((v) => v.last_checked)
    .filter(Boolean)
    .sort()
    .pop();
  assert(
    summary.updated_at === latestChecked,
    `summary.json: updated_at (${summary.updated_at}) != max vendors.json last_checked (${latestChecked})`
  );
  assert(
    ISO_DATE_RE.test(summary.audit_window?.start) && summary.audit_window.start <= summary.audit_window.end,
    `summary.json: invalid audit_window range (${summary.audit_window?.start} .. ${summary.audit_window?.end})`
  );
  assert(
    summary.audit_window?.end === latestChecked,
    `summary.json: audit_window.end (${summary.audit_window?.end}) != max vendors.json last_checked (${latestChecked})`
  );
  assert(
    Number.isInteger(summary.audit_window?.daily_snapshots_analyzed) &&
      summary.audit_window.daily_snapshots_analyzed > 0,
    `summary.json: audit_window.daily_snapshots_analyzed must be a positive integer`
  );
  assert(
    summary.audit_window?.observed_price_change_events === events.length,
    `summary.json: observed_price_change_events (${summary.audit_window?.observed_price_change_events}) != price-changes.json (${events.length})`
  );

  const hm = summary.headline_metrics;
  assert(hm && typeof hm === 'object', 'summary.json: missing headline_metrics object');
  if (!hm || typeof hm !== 'object') return summary;
  const quoteOnlyVendors = vendors.filter((v) => v.quote_only);
  const liveQuoteCount = quoteOnlyVendors.length;
  const liveQuoteRate = Number(((liveQuoteCount / vendors.length) * 100).toFixed(1));
  const liveQuoteNames = quoteOnlyVendors.map((v) => v.name);

  assert(hm.vendors_tracked === vendors.length, `summary.json: vendors_tracked (${hm.vendors_tracked}) != ${vendors.length}`);
  assert(
    hm.quote_wall?.quote_only_count === liveQuoteCount,
    `summary.json: quote_only_count (${hm.quote_wall?.quote_only_count}) != ${liveQuoteCount}`
  );
  assert(
    hm.quote_wall?.quote_only_rate_pct === liveQuoteRate,
    `summary.json: quote_only_rate_pct (${hm.quote_wall?.quote_only_rate_pct}) != ${liveQuoteRate}`
  );
  assert(
    Array.isArray(hm.quote_wall?.quote_only_vendors) &&
      hm.quote_wall.quote_only_vendors.length === liveQuoteNames.length &&
      JSON.stringify([...hm.quote_wall.quote_only_vendors].sort()) === JSON.stringify([...liveQuoteNames].sort()),
    `summary.json: quote_wall.quote_only_vendors mismatch`
  );

  // Validate all monthly_tax aggregates
  const dualPriced = vendors.filter(
    (v) => v.extracted_monthly_usd !== null && v.extracted_annual_monthly_usd !== null
  );
  const exactMarkups = dualPriced
    .map((v) => ({
      name: v.name,
      markup: ((v.extracted_monthly_usd - v.extracted_annual_monthly_usd) / v.extracted_annual_monthly_usd) * 100,
      discount: ((v.extracted_monthly_usd - v.extracted_annual_monthly_usd) / v.extracted_monthly_usd) * 100,
    }))
    .sort((a, b) => a.markup - b.markup);

  assert(
    hm.monthly_tax?.sample_size_usd_dual_billed === exactMarkups.length,
    `summary.json: monthly_tax.sample_size_usd_dual_billed (${hm.monthly_tax?.sample_size_usd_dual_billed}) != ${exactMarkups.length}`
  );

  if (exactMarkups.length > 0) {
    const expectedMedianMarkup = Number(median(exactMarkups.map((x) => x.markup)).toFixed(1));
    const expectedMeanMarkup = Number(
      (exactMarkups.reduce((sum, x) => sum + x.markup, 0) / exactMarkups.length).toFixed(1)
    );
    const sortedDiscounts = exactMarkups.map((x) => x.discount).sort((a, b) => a - b);
    const expectedMedianDiscount = Number(median(sortedDiscounts).toFixed(1));
    const expectedLowestPct = Number(exactMarkups[0].markup.toFixed(1));
    const expectedHighestPct = Number(exactMarkups[exactMarkups.length - 1].markup.toFixed(1));
    const lowestCandidates = exactMarkups
      .filter((x) => Number(x.markup.toFixed(1)) === expectedLowestPct)
      .map((x) => x.name);
    const highestCandidates = exactMarkups
      .filter((x) => Number(x.markup.toFixed(1)) === expectedHighestPct)
      .map((x) => x.name);

    assert(
      hm.monthly_tax?.median_markup_pct === expectedMedianMarkup,
      `summary.json: monthly_tax.median_markup_pct (${hm.monthly_tax?.median_markup_pct}) != computed (${expectedMedianMarkup})`
    );
    assert(
      hm.monthly_tax?.mean_markup_pct === expectedMeanMarkup,
      `summary.json: monthly_tax.mean_markup_pct (${hm.monthly_tax?.mean_markup_pct}) != computed (${expectedMeanMarkup})`
    );
    assert(
      hm.monthly_tax?.median_annual_discount_pct === expectedMedianDiscount,
      `summary.json: monthly_tax.median_annual_discount_pct (${hm.monthly_tax?.median_annual_discount_pct}) != computed (${expectedMedianDiscount})`
    );
    assert(
      hm.monthly_tax?.lowest_markup?.markup_pct === expectedLowestPct,
      `summary.json: monthly_tax.lowest_markup.markup_pct (${hm.monthly_tax?.lowest_markup?.markup_pct}) != computed (${expectedLowestPct})`
    );
    assert(
      lowestCandidates.includes(hm.monthly_tax?.lowest_markup?.vendor),
      `summary.json: monthly_tax.lowest_markup.vendor ("${hm.monthly_tax?.lowest_markup?.vendor}") not among lowest-markup vendors [${lowestCandidates.join(', ')}]`
    );
    assert(
      hm.monthly_tax?.highest_markup?.markup_pct === expectedHighestPct,
      `summary.json: monthly_tax.highest_markup.markup_pct (${hm.monthly_tax?.highest_markup?.markup_pct}) != computed (${expectedHighestPct})`
    );
    assert(
      highestCandidates.includes(hm.monthly_tax?.highest_markup?.vendor),
      `summary.json: monthly_tax.highest_markup.vendor ("${hm.monthly_tax?.highest_markup?.vendor}") not among highest-markup vendors [${highestCandidates.join(', ')}]`
    );
  }

  // Validate per-category stats and overall usd_entry_range_monthly_equiv
  const categoriesObj = summary.categories;
  assert(categoriesObj && typeof categoriesObj === 'object', 'summary.json: missing categories object');
  const summaryCatKeys = Object.keys(categoriesObj || {});
  assert(
    summaryCatKeys.length === ALLOWED_CATEGORIES.size &&
      summaryCatKeys.every((k) => ALLOWED_CATEGORIES.has(k)),
    `summary.json: categories keys mismatch (got [${summaryCatKeys.join(', ')}])`
  );

  const allLowestUsd = [];
  for (const cat of ALLOWED_CATEGORIES) {
    const group = vendors.filter((v) => v.category === cat);
    const quoteCount = group.filter((v) => v.quote_only).length;
    const expectedQuotePct = group.length > 0 ? Number(((quoteCount / group.length) * 100).toFixed(1)) : 0;
    const lowestPrices = group
      .map((v) => {
        const candidates = [v.extracted_monthly_usd, v.extracted_annual_monthly_usd].filter(
          (n) => typeof n === 'number' && Number.isFinite(n)
        );
        return candidates.length > 0 ? Math.min(...candidates) : null;
      })
      .filter((n) => n !== null)
      .sort((a, b) => a - b);

    allLowestUsd.push(...lowestPrices);

    const expectedMedian =
      cat === ADJACENT_CATEGORY
        ? null
        : lowestPrices.length > 0
          ? Math.round(median(lowestPrices) * 100) / 100
          : null;
    const expectedMin = lowestPrices.length > 0 ? lowestPrices[0] : null;
    const expectedMax = lowestPrices.length > 0 ? lowestPrices[lowestPrices.length - 1] : null;

    const actual = categoriesObj?.[cat];
    const tag = `summary.json: categories["${cat}"]`;
    assert(actual && typeof actual === 'object', `${tag}: missing category block`);
    if (!actual) continue;

    assert(
      actual.vendors_audited === group.length,
      `${tag}.vendors_audited (${actual.vendors_audited}) != computed (${group.length})`
    );
    assert(
      actual.quote_only_count === quoteCount,
      `${tag}.quote_only_count (${actual.quote_only_count}) != computed (${quoteCount})`
    );
    assert(
      actual.quote_only_pct === expectedQuotePct,
      `${tag}.quote_only_pct (${actual.quote_only_pct}) != computed (${expectedQuotePct})`
    );
    assert(
      actual.usd_priced_count === lowestPrices.length,
      `${tag}.usd_priced_count (${actual.usd_priced_count}) != computed (${lowestPrices.length})`
    );
    assert(
      actual.median_lowest_entry_usd === expectedMedian,
      `${tag}.median_lowest_entry_usd (${actual.median_lowest_entry_usd}) != computed (${expectedMedian})`
    );
    assert(
      actual.min_entry_usd === expectedMin,
      `${tag}.min_entry_usd (${actual.min_entry_usd}) != computed (${expectedMin})`
    );
    assert(
      actual.max_entry_usd === expectedMax,
      `${tag}.max_entry_usd (${actual.max_entry_usd}) != computed (${expectedMax})`
    );
  }

  allLowestUsd.sort((a, b) => a - b);
  assert(
    hm.usd_priced_vendors === allLowestUsd.length,
    `summary.json: usd_priced_vendors (${hm.usd_priced_vendors}) != computed (${allLowestUsd.length})`
  );
  assert(
    hm.usd_entry_range_monthly_equiv?.min_usd === allLowestUsd[0],
    `summary.json: usd_entry_range_monthly_equiv.min_usd (${hm.usd_entry_range_monthly_equiv?.min_usd}) != computed (${allLowestUsd[0]})`
  );
  assert(
    hm.usd_entry_range_monthly_equiv?.max_usd === allLowestUsd[allLowestUsd.length - 1],
    `summary.json: usd_entry_range_monthly_equiv.max_usd (${hm.usd_entry_range_monthly_equiv?.max_usd}) != computed (${allLowestUsd[allLowestUsd.length - 1]})`
  );

  checks.push(
    `summary.json: all computed aggregates verified (${hm.vendors_tracked} vendors, ${hm.quote_wall.quote_only_rate_pct}% quote-only, +${hm.monthly_tax.median_markup_pct}% median / +${hm.monthly_tax.mean_markup_pct}% mean monthly tax, $${hm.usd_entry_range_monthly_equiv.min_usd}–$${hm.usd_entry_range_monthly_equiv.max_usd} entry range, ${ALLOWED_CATEGORIES.size} categories, updated ${summary.updated_at})`
  );
  return summary;
}

function validateReadme(assert, checks, repoRoot, vendors, summary) {
  const filePath = path.join(repoRoot, 'README.md');
  const raw = fs.readFileSync(filePath, 'utf8');

  const sectionMarker = '## Vendor Pricing Tables';
  const startIdx = raw.indexOf(sectionMarker);
  assert(startIdx !== -1, 'README.md: missing "## Vendor Pricing Tables" section');
  if (startIdx === -1) return;

  const afterStart = raw.slice(startIdx + sectionMarker.length);
  const nextSectionMatch = afterStart.match(/\n##\s+/);
  const tablesSection = nextSectionMatch ? afterStart.slice(0, nextSectionMatch.index) : afterStart;

  const rows = [...tablesSection.matchAll(/^\|\s*\*\*([^*]+)\*\*\s*\|([^\n]+)$/gm)];
  const readmeNames = [];
  const seenReadmeNames = new Set();
  const byVendorName = new Map(vendors.map((v) => [v.name, v]));

  for (const match of rows) {
    const name = match[1].trim();
    assert(!seenReadmeNames.has(name), `README.md: duplicate vendor row "${name}"`);
    seenReadmeNames.add(name);
    readmeNames.push(name);

    const v = byVendorName.get(name);
    if (v) {
      const cols = match[2]
        .split('|')
        .map((c) => c.trim())
        .filter((_, idx, arr) => idx < arr.length - 1);
      const checkedCol = cols[cols.length - 2];
      assert(
        checkedCol === v.last_checked,
        `README.md: vendor "${name}" Checked date (${checkedCol}) != vendors.json last_checked (${v.last_checked})`
      );
    }
  }

  assert(
    rows.length === vendors.length,
    `README.md: vendor table row count (${rows.length}) != vendors.json (${vendors.length})`
  );

  const missingInReadme = vendors.map((v) => v.name).filter((n) => !seenReadmeNames.has(n));
  const extraInReadme = readmeNames.filter((n) => !byVendorName.has(n));
  assert(
    missingInReadme.length === 0,
    `README.md: missing vendors from tables: ${missingInReadme.join(', ')}`
  );
  assert(
    extraInReadme.length === 0,
    `README.md: extra vendors not in vendors.json: ${extraInReadme.join(', ')}`
  );

  const expectedVendorsBadge = `Vendors%20Tracked-${vendors.length}-`;
  const expectedDateBadge = `Last%20Verified-${summary.updated_at.replace(/-/g, '--')}-`;
  assert(
    raw.includes(expectedVendorsBadge),
    `README.md: top badge missing expected "${expectedVendorsBadge}"`
  );
  assert(
    raw.includes(expectedDateBadge),
    `README.md: top badge missing expected "${expectedDateBadge}"`
  );

  checks.push(`README.md: ${rows.length} vendor table rows, names, checked dates, and badges match vendors.json`);
}

function validateChangelog(assert, checks, repoRoot, events) {
  if (!Array.isArray(events) || events.length === 0) return;
  const filePath = path.join(repoRoot, 'CHANGELOG.md');
  const raw = fs.readFileSync(filePath, 'utf8');

  const sectionMarker = '## Daily Snapshot Log';
  const startIdx = raw.indexOf(sectionMarker);
  assert(startIdx !== -1, 'CHANGELOG.md: missing "## Daily Snapshot Log" section');
  if (startIdx === -1) return;

  const dailySection = raw.slice(startIdx + sectionMarker.length);
  const dateGroups = [];
  let currentGroup = null;

  for (const line of dailySection.split('\n')) {
    const dateMatch = line.match(/^###\s+(\d{4}-\d{2}-\d{2})\s*$/);
    if (dateMatch) {
      currentGroup = { date: dateMatch[1], vendors: [] };
      dateGroups.push(currentGroup);
      continue;
    }
    const vendorMatch = line.match(/^-\s+\*\*([^*]+)\*\*/);
    if (vendorMatch && currentGroup) {
      currentGroup.vendors.push(vendorMatch[1].trim());
    }
  }

  assert(dateGroups.length > 0, 'CHANGELOG.md: Daily Snapshot Log contains no dated headings');
  if (dateGroups.length === 0) return;

  // Latest event parity
  const latestJsonDate = events[events.length - 1].date;
  const latestJsonVendors = events
    .filter((e) => e.date === latestJsonDate)
    .map((e) => e.vendor)
    .sort();
  const latestChangelogGroup = dateGroups[0];

  assert(
    latestChangelogGroup.date === latestJsonDate,
    `CHANGELOG.md: latest Daily Snapshot Log date (${latestChangelogGroup.date}) != price-changes.json latest date (${latestJsonDate})`
  );
  assert(
    JSON.stringify([...latestChangelogGroup.vendors].sort()) === JSON.stringify(latestJsonVendors),
    `CHANGELOG.md: latest date (${latestJsonDate}) vendors [${latestChangelogGroup.vendors.join(', ')}] != price-changes.json [${latestJsonVendors.join(', ')}]`
  );

  // Full Daily Snapshot Log event parity
  const changelogEventKeys = [];
  for (const group of dateGroups) {
    for (const vendor of group.vendors) {
      changelogEventKeys.push(`${group.date}|${vendor}`);
    }
  }
  const jsonEventKeys = events.map((e) => `${e.date}|${e.vendor}`);
  const changelogSet = new Set(changelogEventKeys);
  const jsonSet = new Set(jsonEventKeys);

  assert(
    changelogEventKeys.length === jsonEventKeys.length,
    `CHANGELOG.md: Daily Snapshot Log entry count (${changelogEventKeys.length}) != price-changes.json (${jsonEventKeys.length})`
  );
  const missingInChangelog = jsonEventKeys.filter((k) => !changelogSet.has(k));
  const extraInChangelog = changelogEventKeys.filter((k) => !jsonSet.has(k));
  assert(
    missingInChangelog.length === 0,
    `CHANGELOG.md: missing events from Daily Snapshot Log: ${missingInChangelog.join(', ')}`
  );
  assert(
    extraInChangelog.length === 0,
    `CHANGELOG.md: extra events not in price-changes.json: ${extraInChangelog.join(', ')}`
  );

  const countHeaderMatch = raw.match(/\((\d+)\s+observed snapshot events\b/);
  if (countHeaderMatch) {
    const mentionedCount = Number(countHeaderMatch[1]);
    assert(
      mentionedCount === events.length,
      `CHANGELOG.md: header mentions ${mentionedCount} observed snapshot events != price-changes.json (${events.length})`
    );
  }

  checks.push(
    `CHANGELOG.md: latest event (${latestJsonDate}: ${latestJsonVendors.join(', ')}) and all ${events.length} snapshot events match price-changes.json`
  );
}

export function validateDataset(repoRoot = DEFAULT_REPO_ROOT) {
  const errors = [];
  const checks = [];
  const assert = (condition, message) => {
    if (!condition) {
      errors.push(message);
    }
  };
  const dataDir = path.join(repoRoot, 'data');

  const vendors = validateVendorsJson(assert, checks, dataDir);
  validateVendorsCsv(assert, checks, dataDir, vendors);
  const events = validatePriceChangesJson(assert, checks, dataDir);
  const summary = validateSummaryJson(assert, checks, dataDir, vendors, events);
  validateReadme(assert, checks, repoRoot, vendors, summary);
  validateChangelog(assert, checks, repoRoot, events);

  return { ok: errors.length === 0, errors, checks };
}

function parseRootArg(argv) {
  for (let i = 2; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--root' && argv[i + 1]) {
      return path.resolve(argv[++i]);
    }
    if (token.startsWith('--root=')) {
      return path.resolve(token.slice('--root='.length));
    }
  }
  return DEFAULT_REPO_ROOT;
}

function main() {
  const repoRoot = parseRootArg(process.argv);
  const { ok, errors, checks } = validateDataset(repoRoot);

  if (!ok) {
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

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main();
}
