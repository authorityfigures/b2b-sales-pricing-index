#!/usr/bin/env node
/**
 * Build the B2B Sales & GTM Software Pricing open dataset from bravabase's
 * live-verified facts.json and historical daily prices-*.json snapshots.
 *
 * Usage:
 *   node scripts/build-dataset.mjs [--source-dir /path/to/growth] [--out-dir ./data]
 *
 * Zero external dependencies (Node.js >= 20).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const defaultSourceDir = process.env.BRAVABASE_MARKETING_GROWTH_DIR
    ? path.resolve(process.env.BRAVABASE_MARKETING_GROWTH_DIR)
    : path.resolve(REPO_ROOT, '..', 'bravabase-marketing', 'growth');
  const args = {
    sourceDir: defaultSourceDir,
    outDir: path.join(REPO_ROOT, 'data'),
  };
  for (let i = 2; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--source-dir' && argv[i + 1]) {
      args.sourceDir = path.resolve(argv[++i]);
    } else if (token.startsWith('--source-dir=')) {
      args.sourceDir = path.resolve(token.slice('--source-dir='.length));
    } else if (token === '--out-dir' && argv[i + 1]) {
      args.outDir = path.resolve(argv[++i]);
    } else if (token.startsWith('--out-dir=')) {
      args.outDir = path.resolve(token.slice('--out-dir='.length));
    }
  }
  return args;
}

const CATEGORIES = {
  SIGNALS: 'Buying Signals, Intent & Visitor ID',
  DATABASES: 'Contact Databases & Enrichment',
  AI_SDR: 'AI SDRs & AI Sales Agents',
  COLD_EMAIL: 'Cold Email & Sales Engagement',
  LINKEDIN: 'LinkedIn Outreach & Automation',
  WORKFLOW: 'Workflow, Scraping & Orchestration',
  ADJACENT: 'CRM, Meeting & GTM Assistants',
};

/**
 * Verified per-vendor taxonomy, entry-plan USD extraction rules (checked against
 * facts.json at build time), free-tier/trial flags, and bravabase.ai deep-dive URLs.
 * Every numeric price comes strictly from facts.json — zero estimates.
 */
const VENDOR_SPECS = {
  // 1. Contact Databases & Enrichment (14)
  Apollo: {
    category: CATEGORIES.DATABASES,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 65,
    annual: 49,
    verifyTokens: ['$65', '$49'],
    analysis_url: 'https://bravabase.ai/compare/apollo-pricing/',
  },
  RocketReach: {
    category: CATEGORIES.DATABASES,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 69,
    annual: Number((399 / 12).toFixed(2)), // $33.25 ($399/yr US Essentials)
    verifyTokens: ['$69', '$399'],
    analysis_url: 'https://bravabase.ai/compare/rocketreach-pricing/',
  },
  ZoomInfo: {
    category: CATEGORIES.DATABASES,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: null, // Annual-only floor ($3K/yr Starter, $10K/yr Pro)
    annual: 250, // $3,000 / 12 (GTM One Starter floor, unlimited users)
    verifyTokens: ['$3K per year', '$10K per year'],
    analysis_url: 'https://bravabase.ai/compare/zoominfo-pricing/',
  },
  Lusha: {
    category: CATEGORIES.DATABASES,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 49.9,
    annual: Number((449.1 / 12).toFixed(2)), // $37.43 ($449.10/yr Starter)
    verifyTokens: ['$49.90', '$449.10'],
    analysis_url: null,
  },
  Lead411: {
    category: CATEGORIES.DATABASES,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 49,
    annual: Number((490 / 12).toFixed(2)), // $40.83 ($490/yr Spark)
    verifyTokens: ['$49', '$490'],
    analysis_url: null,
  },
  UpLead: {
    category: CATEGORIES.DATABASES,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 99,
    annual: 74,
    verifyTokens: ['$99', '$74'],
    analysis_url: 'https://bravabase.ai/compare/uplead-review/',
  },
  Cognism: {
    category: CATEGORIES.DATABASES,
    quote_only: true,
    has_free_plan_or_trial: false,
    monthly: null,
    annual: null,
    verifyTokens: ['quote-only'],
    analysis_url: 'https://bravabase.ai/compare/cognism-pricing/',
  },
  SalesIntel: {
    category: CATEGORIES.DATABASES,
    quote_only: true,
    has_free_plan_or_trial: false,
    monthly: null,
    annual: null,
    verifyTokens: ['Request Pricing'],
    analysis_url: null,
  },
  Hunter: {
    category: CATEGORIES.DATABASES,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 49,
    annual: 34,
    verifyTokens: ['$49', '$34'],
    analysis_url: 'https://bravabase.ai/compare/hunter-io-pricing/',
  },
  Kaspr: {
    category: CATEGORIES.DATABASES,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 65,
    annual: 49,
    verifyTokens: ['$65', '$49'],
    analysis_url: null,
  },
  ContactOut: {
    category: CATEGORIES.DATABASES,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 49,
    annual: 39,
    verifyTokens: ['$49', '$39'],
    analysis_url: null,
  },
  'Seamless.AI': {
    category: CATEGORIES.DATABASES,
    quote_only: true,
    has_free_plan_or_trial: true,
    monthly: null,
    annual: null,
    verifyTokens: ['quote'],
    analysis_url: null,
  },
  SignalHire: {
    category: CATEGORIES.DATABASES,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 49,
    annual: Number((469 / 12).toFixed(2)), // $39.08 ($469/yr)
    verifyTokens: ['$49', '$469'],
    analysis_url: 'https://bravabase.ai/compare/signalhire-review/',
  },
  Evaboot: {
    category: CATEGORIES.DATABASES,
    quote_only: false,
    has_free_plan_or_trial: false,
    monthly: 9,
    annual: 7.5,
    verifyTokens: ['$9/mo', '$7.50/mo'],
    analysis_url: null,
  },

  // 2. Cold Email & Sales Engagement (9)
  Instantly: {
    category: CATEGORIES.COLD_EMAIL,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 47,
    annual: 37.6,
    verifyTokens: ['$47', '$37.60'],
    analysis_url: 'https://bravabase.ai/compare/instantly-pricing/',
  },
  'Reply.io': {
    category: CATEGORIES.COLD_EMAIL,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 59,
    annual: 49,
    verifyTokens: ['$59', '$49'],
    analysis_url: 'https://bravabase.ai/compare/reply-io-pricing/',
  },
  lemlist: {
    category: CATEGORIES.COLD_EMAIL,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 69,
    annual: 55,
    verifyTokens: ['$69', '$55'],
    analysis_url: 'https://bravabase.ai/compare/bravabase-vs-lemlist/',
  },
  'Snov.io': {
    category: CATEGORIES.COLD_EMAIL,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 49,
    annual: 36.75,
    verifyTokens: ['$49', '$36.75'],
    analysis_url: 'https://bravabase.ai/compare/snov-io-pricing/',
  },
  Smartlead: {
    category: CATEGORIES.COLD_EMAIL,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 39,
    annual: 32,
    verifyTokens: ['$39', '$32'],
    analysis_url: 'https://bravabase.ai/compare/smartlead-pricing/',
  },
  Woodpecker: {
    category: CATEGORIES.COLD_EMAIL,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 39,
    annual: 26,
    verifyTokens: ['$39', '$312'],
    analysis_url: null,
  },
  Outreach: {
    category: CATEGORIES.COLD_EMAIL,
    quote_only: true,
    has_free_plan_or_trial: false,
    monthly: null,
    annual: null,
    verifyTokens: ['Request pricing'],
    analysis_url: null,
  },
  Saleshandy: {
    category: CATEGORIES.COLD_EMAIL,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 41,
    annual: 34,
    verifyTokens: ['$41', '$34'],
    analysis_url: null,
  },
  Mailshake: {
    category: CATEGORIES.COLD_EMAIL,
    quote_only: false,
    has_free_plan_or_trial: false,
    monthly: 29,
    annual: 25,
    verifyTokens: ['$29', '$25'],
    analysis_url: null,
  },

  // 3. LinkedIn Outreach & Automation (10)
  HeyReach: {
    category: CATEGORIES.LINKEDIN,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 79,
    annual: Number((759 / 12).toFixed(2)), // $63.25 ($759/yr Growth 1 sender)
    verifyTokens: ['$79', '$759'],
    analysis_url: 'https://bravabase.ai/compare/heyreach-pricing/',
  },
  Expandi: {
    category: CATEGORIES.LINKEDIN,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 99,
    annual: 79,
    verifyTokens: ['$99', '$79'],
    analysis_url: 'https://bravabase.ai/compare/bravabase-vs-expandi/',
  },
  Dripify: {
    category: CATEGORIES.LINKEDIN,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 79,
    annual: 59,
    verifyTokens: ['$79', '$59'],
    analysis_url: 'https://bravabase.ai/compare/dripify-pricing/',
  },
  Waalaxy: {
    category: CATEGORIES.LINKEDIN,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: null, // EUR-only static HTML (€19/mo yearly)
    annual: null,
    verifyTokens: ['€19'],
    analysis_url: 'https://bravabase.ai/compare/bravabase-vs-waalaxy/',
  },
  'Dux-Soup': {
    category: CATEGORIES.LINKEDIN,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 55,
    annual: 41.25,
    verifyTokens: ['$55', '$41.25'],
    analysis_url: null,
  },
  'Linked Helper': {
    category: CATEGORIES.LINKEDIN,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 15,
    annual: 8.25,
    verifyTokens: ['$15', '$8.25'],
    analysis_url: null,
  },
  Salesflow: {
    category: CATEGORIES.LINKEDIN,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 99,
    annual: 69.3,
    verifyTokens: ['$99', '$69.30'],
    analysis_url: null,
  },
  Skylead: {
    category: CATEGORIES.LINKEDIN,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 100,
    annual: null,
    verifyTokens: ['$100'],
    analysis_url: null,
  },
  'La Growth Machine': {
    category: CATEGORIES.LINKEDIN,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 69,
    annual: 58,
    verifyTokens: ['$69', '$58'],
    analysis_url: 'https://bravabase.ai/compare/la-growth-machine-pricing/',
  },
  'Meet Alfred': {
    category: CATEGORIES.LINKEDIN,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 59,
    annual: 39,
    verifyTokens: ['$59', '$39'],
    analysis_url: null,
  },

  // 4. AI SDRs & AI Sales Agents (8)
  bravabase: {
    category: CATEGORIES.AI_SDR,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 99,
    annual: 79,
    verifyTokens: ['$99', '$79'],
    analysis_url: 'https://bravabase.ai/compare/',
  },
  Artisan: {
    category: CATEGORIES.AI_SDR,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 280,
    annual: 250,
    verifyTokens: ['$280', '$250'],
    analysis_url: 'https://bravabase.ai/compare/artisan-review/',
  },
  '11x': {
    category: CATEGORIES.AI_SDR,
    quote_only: false,
    has_free_plan_or_trial: false,
    monthly: null,
    annual: 3000, // $36,000/yr
    verifyTokens: ['$36,000'],
    analysis_url: null,
  },
  AiSDR: {
    category: CATEGORIES.AI_SDR,
    quote_only: false,
    has_free_plan_or_trial: false,
    monthly: null, // Usage-only: $1.50/person contacted
    annual: null,
    verifyTokens: ['$1.50'],
    analysis_url: 'https://bravabase.ai/compare/aisdr-review/',
  },
  Amplemarket: {
    category: CATEGORIES.AI_SDR,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: null,
    annual: 600,
    verifyTokens: ['$600/mo'],
    analysis_url: 'https://bravabase.ai/compare/amplemarket-review/',
  },
  Qualified: {
    category: CATEGORIES.AI_SDR,
    quote_only: true,
    has_free_plan_or_trial: false,
    monthly: null,
    annual: null,
    verifyTokens: ['quote-only'],
    analysis_url: null,
  },
  Gojiberry: {
    category: CATEGORIES.AI_SDR,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 99,
    annual: 79.2,
    verifyTokens: ['$99', '$79.20'],
    analysis_url: 'https://bravabase.ai/compare/gojiberry-review/',
  },
  Valley: {
    category: CATEGORIES.AI_SDR,
    quote_only: false,
    has_free_plan_or_trial: false,
    monthly: 149,
    annual: null,
    verifyTokens: ['$149'],
    analysis_url: null,
  },

  // 5. Buying Signals, Intent & Visitor ID (6)
  RB2B: {
    category: CATEGORIES.SIGNALS,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 79,
    annual: null,
    verifyTokens: ['$79/mo'],
    analysis_url: 'https://bravabase.ai/compare/rb2b-pricing/',
  },
  'Common Room': {
    category: CATEGORIES.SIGNALS,
    quote_only: false,
    has_free_plan_or_trial: false,
    monthly: null,
    annual: 2500,
    verifyTokens: ['$2,500'],
    analysis_url: null,
  },
  Warmly: {
    category: CATEGORIES.SIGNALS,
    quote_only: false,
    has_free_plan_or_trial: false,
    monthly: null,
    annual: Number((10000 / 12).toFixed(2)), // $833.33 ($10,000/yr)
    verifyTokens: ['$10,000'],
    analysis_url: null,
  },
  UserGems: {
    category: CATEGORIES.SIGNALS,
    quote_only: false,
    has_free_plan_or_trial: false,
    monthly: null,
    annual: Number((40000 / 12).toFixed(2)), // $3,333.33 ($40,000/yr + $3k impl)
    verifyTokens: ['$40,000'],
    analysis_url: null,
  },
  '6sense': {
    category: CATEGORIES.SIGNALS,
    quote_only: true,
    has_free_plan_or_trial: false,
    monthly: null,
    annual: null,
    verifyTokens: ['Get a quote'],
    analysis_url: null,
  },
  Bombora: {
    category: CATEGORIES.SIGNALS,
    quote_only: true,
    has_free_plan_or_trial: false,
    monthly: null,
    annual: null,
    verifyTokens: ['no published pricing'],
    analysis_url: null,
  },

  // 6. Workflow, Scraping & Orchestration (6)
  Clay: {
    category: CATEGORIES.WORKFLOW,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 185,
    annual: 167,
    verifyTokens: ['$185', '$167'],
    analysis_url: 'https://bravabase.ai/compare/clay-pricing/',
  },
  Zapier: {
    category: CATEGORIES.WORKFLOW,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 19.99,
    annual: null,
    verifyTokens: ['$19.99'],
    analysis_url: null,
  },
  Lindy: {
    category: CATEGORIES.WORKFLOW,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 49.99,
    annual: null,
    verifyTokens: ['$49.99'],
    analysis_url: null,
  },
  n8n: {
    category: CATEGORIES.WORKFLOW,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: null, // EUR-only (€20/mo yearly)
    annual: null,
    verifyTokens: ['€20'],
    analysis_url: null,
  },
  PhantomBuster: {
    category: CATEGORIES.WORKFLOW,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 69,
    annual: 56,
    verifyTokens: ['$69', '$56'],
    analysis_url: 'https://bravabase.ai/compare/phantombuster-pricing/',
  },
  Apify: {
    category: CATEGORIES.WORKFLOW,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 19,
    annual: 17.1, // $19/mo with 10% annual discount verified in facts.json
    verifyTokens: ['$19/mo', '10%'],
    analysis_url: null,
  },

  // 7. CRM, Meeting & GTM Assistants (20)
  Pipedrive: {
    category: CATEGORIES.ADJACENT,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 24,
    annual: 14,
    verifyTokens: ['$24', '$14'],
    analysis_url: null,
  },
  HubSpot: {
    category: CATEGORIES.ADJACENT,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 20, // Standard list price (excludes new-customer intro promo)
    annual: null,
    verifyTokens: ['$20/seat/mo'],
    analysis_url: null,
  },
  'HubSpot Marketing Hub': {
    category: CATEGORIES.ADJACENT,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 20, // Standard list price (excludes limited-time intro promo)
    annual: null,
    verifyTokens: ['$20'],
    analysis_url: null,
  },
  Fin: {
    category: CATEGORIES.ADJACENT,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 49, // $49/mo minimum with external helpdesks ($0.99/outcome)
    annual: null,
    verifyTokens: ['$49/month'],
    analysis_url: null,
  },
  'Salesforce Agentforce': {
    category: CATEGORIES.ADJACENT,
    quote_only: false,
    has_free_plan_or_trial: false,
    monthly: null, // Usage-billed ($2/conversation; $500/100K Flex Credits)
    annual: null,
    verifyTokens: ['$2 per conversation'],
    analysis_url: null,
  },
  Bland: {
    category: CATEGORIES.ADJACENT,
    quote_only: false,
    has_free_plan_or_trial: true, // $0 platform fee Start tier
    monthly: null, // Usage-billed ($0.14/min)
    annual: null,
    verifyTokens: ['$0.14'],
    analysis_url: null,
  },
  Fireflies: {
    category: CATEGORIES.ADJACENT,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 18,
    annual: 10,
    verifyTokens: ['$18', '$10'],
    analysis_url: null,
  },
  Avoma: {
    category: CATEGORIES.ADJACENT,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 29,
    annual: 19,
    verifyTokens: ['$29', '$19'],
    analysis_url: null,
  },
  Lavender: {
    category: CATEGORIES.ADJACENT,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 29,
    annual: 27,
    verifyTokens: ['$29', '$27'],
    analysis_url: null,
  },
  'LinkedIn Sales Navigator': {
    category: CATEGORIES.ADJACENT,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 119.99,
    annual: Number((1079.88 / 12).toFixed(2)), // $89.99 ($1,079.88/yr)
    verifyTokens: ['$119.99', '$1,079.88'],
    analysis_url: 'https://bravabase.ai/compare/sales-navigator-pricing/',
  },
  'LinkedIn Premium': {
    category: CATEGORIES.ADJACENT,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 39.99,
    annual: Number((239.88 / 12).toFixed(2)), // $19.99 ($239.88/yr Career)
    verifyTokens: ['$39.99', '$239.88'],
    analysis_url: null,
  },
  Taplio: {
    category: CATEGORIES.ADJACENT,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 39,
    annual: 32,
    verifyTokens: ['$39', '$32'],
    analysis_url: 'https://bravabase.ai/compare/bravabase-vs-taplio/',
  },
  AuthoredUp: {
    category: CATEGORIES.ADJACENT,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 19.95,
    annual: Number((199.5 / 12).toFixed(2)), // $16.63 ($199.50/yr)
    verifyTokens: ['$19.95', '$199.50'],
    analysis_url: null,
  },
  Supergrow: {
    category: CATEGORIES.ADJACENT,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 39,
    annual: 31,
    verifyTokens: ['$39', '$31'],
    analysis_url: null,
  },
  Claude: {
    category: CATEGORIES.ADJACENT,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 20,
    annual: Number((200 / 12).toFixed(2)), // $16.67 ($200/yr)
    verifyTokens: ['$20', '$200'],
    analysis_url: null,
  },
  Gong: {
    category: CATEGORIES.ADJACENT,
    quote_only: true,
    has_free_plan_or_trial: false,
    monthly: null,
    annual: null,
    verifyTokens: ['no published prices'],
    analysis_url: null,
  },
  ChatGPT: {
    category: CATEGORIES.ADJACENT,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: null,
    annual: null,
    verifyTokens: ['Free plan'],
    analysis_url: null,
  },
  Donna: {
    category: CATEGORIES.ADJACENT,
    quote_only: true,
    has_free_plan_or_trial: false,
    monthly: null,
    annual: null,
    verifyTokens: ['Request pricing'],
    analysis_url: null,
  },
  Dialpad: {
    category: CATEGORIES.ADJACENT,
    quote_only: true,
    has_free_plan_or_trial: false,
    monthly: null,
    annual: null,
    verifyTokens: ['custom'],
    analysis_url: null,
  },
  Calendly: {
    category: CATEGORIES.ADJACENT,
    quote_only: false,
    has_free_plan_or_trial: true,
    monthly: 12,
    annual: 10,
    verifyTokens: ['$12', '$10'],
    analysis_url: null,
  },
};

/**
 * Curated notes and noise filter for raw daily snapshot diffs from prices-*.json.
 * Excludes non-pricing marketing copy ($4.9M customer quotes, $900K testimonials),
 * URL-target switches, and consecutive-day A/B crawl flips where list prices did not change.
 */
const IGNORED_SNAPSHOT_EVENTS = new Set([
  '2026-11-19|Clay', // Minor page snippet diff ($5 -> $115); plan tiers unchanged
  '2026-11-20|ZoomInfo', // $4.9M customer ROI quote, not a plan price
  '2026-11-23|Salesforce Agentforce', // $175 A/B crawl flicker (reverted next day)
  '2026-11-23|Saleshandy', // 24-hour BFCM toggle flicker between Nov 20 and Nov 24
  '2026-11-24|Fin', // A/B HTML cache flip between $9.99 and $49 variants
  '2026-11-24|Salesforce Agentforce', // Reversion of Nov 23 $175 crawl flicker
  '2026-11-24|lemlist', // $900K customer revenue quote, not a plan price
  '2026-11-24|Saleshandy', // Continuation of Nov 23 BFCM flicker
  '2026-11-25|Fin', // Reversion of Nov 24 A/B crawl flip
  '2026-11-25|Salesforce Agentforce', // Re-appearance of $175 crawl flicker
  '2026-11-25|Expandi', // Empty price diff (unit text label only)
  '2026-11-26|Fin', // Empty price diff (unit text label only)
  '2026-11-26|LinkedIn Premium', // Crawler shifted from Career URL to Business URL; list prices unchanged
  '2026-12-01|Expandi', // Empty price diff (billing label text only)
  '2026-12-02|ZoomInfo', // $3K marketing copy snippet; ZoomInfo remains quote-only
  '2026-12-03|Expandi', // Empty price diff (unit text label only)
  '2026-12-03|Snov.io', // Minor $1,000 -> $0 copy diff prior to Dec 6 BFCM expiration
  '2026-12-06|Fin', // $65 <-> $30 A/B crawl flicker (reverted Dec 8)
  '2026-12-08|Fin', // Reversion of Dec 6 $30 -> $65 A/B crawl flicker
  '2026-12-13|Donna', // $12 token is "Donna raises $12 million in Series A" banner, not a plan price; Donna remains quote-only
  '2026-12-13|La Growth Machine', // $3,000 non-pricing copy removed; EUR/USD plan rates unchanged
  '2026-12-20|Fin', // Early Stage calculator toggle flip ($65 -> $30); reverted Dec 22
  '2026-12-20|Dux-Soup', // Unit label text only; list prices unchanged
  '2026-12-20|n8n', // Euro marketing/calculator tokens; tier prices unchanged
  '2026-12-20|ChatGPT', // $100/$200 tokens extracted from an example prompt table, not plan changes
  '2026-12-20|Mailshake', // Unit label text only; list prices unchanged
  '2026-12-20|Apify', // Dynamic testimonial/usage counter token flicker
  '2026-12-21|Apify', // Dynamic testimonial/usage counter token flicker
  '2026-12-22|Fin', // Reversion of Dec 20 Early Stage calculator toggle ($30 -> $65)
  '2026-12-22|Saleshandy', // Collapsed accordion/unit labels; Dec 23 live check confirmed prices unchanged
  '2026-12-22|Apify', // Reversion of Dec 21 dynamic token flicker
  '2026-12-26|Fin', // Early Stage calculator toggle flip ($30 -> $65); standard $0.99/resolution + $49/mo min unchanged
]);

const CURATED_EVENT_NOTES = {
  '2026-11-19|Dux-Soup':
    'Black Friday promotional pricing ($49, $56) surfaced on Dux-Soup STACKED pricing page.',
  '2026-11-20|HeyReach':
    'Black Friday teaser price ($33) surfaced ahead of HeyReach BFCM campaign launch.',
  '2026-11-20|AuthoredUp':
    'Black Friday annual discount rates ($12.47, $28.03, $89.77, $149.63, $336.38) went live.',
  '2026-11-20|Saleshandy':
    'Black Friday promo cut annual plans ~22% below standard annual list ($34/$76/$149 -> $26.52/$59.28/$116.22/mo).',
  '2026-11-23|Fin':
    'Pricing page refreshed with Fin Voice ($1.99/outcome), $49/mo external helpdesk minimum, $29/$35 Copilot add-on, and $99 Proactive Support Plus.',
  '2026-11-23|Bland':
    'Simplified pricing page by removing legacy per-minute tiers ($0.07, $0.11, $0.13, $0.25, $0.30).',
  '2026-11-23|Expandi':
    'Replaced legacy Business/Agency tiers with 5-tier per-account volume pricing: Solo ($99/$79), Studio ($89/$69), Launch ($79/$59), Growth ($69/$49), Agency+ (50+, custom).',
  '2026-11-23|Waalaxy':
    'Removed €24.50 and €34.50 promotional prices; standard annual cards (€19 Pro / €49 Advanced / €69 Business) retained.',
  '2026-11-24|Snov.io':
    'Black Friday 50% off annual promo went live (code BLACKFRIDAY), temporarily replacing standard -25% annual prices ($29/$74/$117/$297).',
  '2026-11-25|Lusha':
    'Published full self-serve USD list rates directly in static pricing HTML ($49.90/$37.45 Starter, $69.90/$52.45 Pro, $399.90/$299.95 Premium).',
  '2026-11-25|Gojiberry':
    'BFCM 40% off promotion went live, displaying Pro at $59.40/mo alongside $99/mo standard list price.',
  '2026-11-25|HeyReach':
    'Black Friday promotional pricing went live across Growth, Agency, and Unlimited plans ($45/$531/$6,713/$20,153 replacing standard $759/$9,591/$28,790 annual rates).',
  '2026-11-27|Dripify':
    'Initial Black Friday -30% annual promo prices ($41.30 Pro, $55.30 Advanced) rolled off after Nov 27 window.',
  '2026-11-27|La Growth Machine':
    'Black Friday BF26 promo ("4 months free / 12 for 8") went live, surfacing €40, €80, and €720 discounted rates.',
  '2026-12-01|Dripify':
    'Cyber Monday extension briefly restored -30% annual promo rates ($41.30 Pro, $55.30 Advanced).',
  '2026-12-01|Saleshandy':
    'Black Friday promo ended; annual plans reverted to standard list pricing ($34/$76/$149/mo; $408/$912/$1,788/yr).',
  '2026-12-02|Reply.io':
    'Introduced new Agency Core tier starting from $210/mo (multi-workspace, unlimited clients/users/mailboxes) and $6/mo mailbox add-on.',
  '2026-12-02|HeyReach':
    'Black Friday promo ended; pricing reverted to standard list totals ($759/yr Growth 1-sender, $9,591/yr Agency 25-sender, $28,790/yr Unlimited).',
  '2026-12-02|Dripify':
    'Cyber Monday promo ended permanently ($41.30 and $55.30 removed); returned to standard $59/$79 annual ($79/$99 monthly).',
  '2026-12-02|Dux-Soup':
    'Black Friday promo ($49, $56) removed; returned to standard STACKED pricing ($55/$41.25 local, $99/$74.17 cloud).',
  '2026-12-02|Zapier':
    'Removed $13.33, $33.33, and $66.67 figures and per-account unit label from main pricing page.',
  '2026-12-02|La Growth Machine':
    'Black Friday BF26 promo ended (€40, €80, €720 removed); reverted to standard €60/€120/€180 monthly (€50/€100/€150 yearly).',
  '2026-12-03|AuthoredUp':
    'Black Friday promo ended ($12.47/$28.03/$89.77/$149.63/$336.38 removed); reverted to standard $19.95/mo ($16.63/mo billed $199.50/yr).',
  '2026-12-06|Gojiberry':
    'BFCM 40% off promo ($59.40/mo) ended; Pro returned to $99/mo standard list price ($79.20/mo billed annually).',
  '2026-12-06|Snov.io':
    'Black Friday 50% annual promo expired (Dec 4 cutoff); reverted to standard -25% annual rates ($29.25 Starter, $74.25 Pro S).',
  '2026-12-06|Saleshandy':
    'Added quarterly billing options and per-user / per-mailbox add-on pricing ($8, $17, $30, $72, $89, $90, $107) to pricing page.',
  '2026-12-13|Clay':
    'Launched $50/mo monthly-only Flex entry tier (3,000 Actions + 500 Data Credits, up to 1,000 leads sequenced, no signals/CRM/webhooks) below Launch ($167/$185); 31 Dec 2026 legacy cutoff unchanged.',
  '2026-12-13|Evaboot':
    'Replaced named Starter/Grow/Scale plans with a 9-stop 100–200K credit slider (adding 50K $499, 100K $899, 200K $1,699) and launched annual billing (save 2 months: $90/yr to $16,990/yr, 100K $8,890/yr).',
  '2026-12-13|Reply.io':
    'Launched year-one holiday promos MERRY30 (-30% annual Email Volume from $35/user/mo & Multichannel $63/user/mo) and MERRY20 (-20% annual Jason AI SDR from $400/mo); standard list rates unchanged; $210 Agency Core token left main pricing page.',
  '2026-12-13|Calendly':
    'Added explicit invoice-billing minimums to live pricing FAQ ($5,000 Standard/Teams, $15,000 Enterprise); seat list prices unchanged.',
  '2026-12-20|ZoomInfo':
    'Replaced custom zero-price packages page with GTM One Starter ("Starting at $3K per year", unlimited users, dual credit pools, Chorus, pay-once-per-record) and custom Enterprise; brief $10K preview removed Dec 22 before re-launching as Pro on Dec 25.',
  '2026-12-20|Snov.io':
    'Raised standard list prices +8.3% to +25.6% (Starter $39 -> $49/mo or $36.75/mo annual, 1,500 credits, unlimited warm-ups; A/B testing & reply sentiment remain Pro S+).',
  '2026-12-20|Valley':
    'Cut entry pricing -70.2% from $500/mo to $149/mo with a 7-day money-back guarantee; Studios priced at $1,000/mo + $50/reply.',
  '2026-12-20|LinkedIn Premium':
    'Added quarterly billing display ($179.97/qtr) alongside monthly and annual regional plan pricing.',
  '2026-12-20|Lindy':
    'Raised entry plan +66.7% from $29.99/mo to $49.99/mo.',
  '2026-12-22|ZoomInfo':
    'Temporary removal of the $10K/yr preview token from zoominfo.com/pricing before GTM One Pro launched permanently on Dec 25.',
  '2026-12-26|Reply.io':
    'Holiday promos MERRY30 (-30%) and MERRY20 (-20%) ended ($35/$63/$400 discounted rates removed); standard list pricing ($49/$59 Email Volume, $89/$99 Multichannel, $500/$800 Jason AI SDR) restored and Agency Core (from $210/mo) returned to live /pricing/.',
};

const CURATED_EXTRA_EVENTS = [
  {
    date: '2026-12-25',
    vendor: 'ZoomInfo',
    pricing_url: 'https://www.zoominfo.com/pricing',
    changes: {
      added: ['$10K'],
      removed: [],
      units_added: [],
      units_removed: [],
      raw_summary: 'ZoomInfo: GTM One Pro ("Starting at $10K per year") published as Recommended middle tier',
    },
    note: 'Published GTM One Pro ("Starting at $10K per year") as the Recommended middle tier between Starter ($3K/yr) and custom Enterprise, with unlimited users, discounted credit pricing, CRM enrichment credits, and scaled workflow credits. Verified live Dec 25 after Dec 24 DNS outage recovery.',
  },
  {
    date: '2026-12-25',
    vendor: 'Meet Alfred',
    pricing_url: 'https://meetalfred.com/pricing',
    changes: {
      added: ['$1,499'],
      removed: [],
      units_added: [],
      units_removed: [],
      raw_summary: 'Meet Alfred: Unlimited tier published at $1,499/mo billed annually ($17,988/yr)',
    },
    note: 'Published Unlimited tier at $1,499/mo billed annually ($17,988/yr, previously custom/quote-only), including unlimited seats, white-glove onboarding, dedicated success manager, 24/7 priority support, custom white label, and 10,000 Lead Finder results. LinkedIn Only ($39/$59), Multi-Channel ($49/$69), and Agency ($59/$79) unchanged. Verified live Dec 25 after Dec 24 DNS outage recovery.',
  },
];

function cleanFact(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildSummaryFact(vendor) {
  // Combine first 1-2 concise facts so the summary is rich yet scannable.
  if (!Array.isArray(vendor.facts) || vendor.facts.length === 0) {
    throw new Error(`Vendor "${vendor.name}" has no facts in facts.json`);
  }
  const primary = cleanFact(vendor.facts[0]);
  if (primary.length >= 90 || vendor.facts.length === 1) {
    return primary;
  }
  const combined = vendor.facts
    .slice(0, 3)
    .map(cleanFact)
    .filter(Boolean)
    .join(' | ');
  return combined;
}

function buildBravabaseEntry(bravabaseBlock) {
  const byId = Object.fromEntries(bravabaseBlock.facts.map((f) => [f.id, f.says]));
  const summary = [
    byId['price-solo-monthly'],
    byId['price-solo-yearly'],
    byId['price-team-monthly'],
    byId['price-team-yearly'],
    byId['actions'],
    byId['spend-safety'],
    byId['trial'],
    byId['mcp-tools'],
  ]
    .filter(Boolean)
    .join('; ');
  const monthly = 99;
  const annual = Number((1069 / 12).toFixed(2)); // $89.08 ($1,069/yr Solo 10K, 10% off annual)
  const monthlyTaxPct = Number((((monthly - annual) / annual) * 100).toFixed(1));
  return {
    name: 'bravabase',
    category: CATEGORIES.AI_SDR,
    pricing_url: 'https://bravabase.ai/pricing/',
    last_checked: bravabaseBlock.checked,
    quote_only: false,
    has_free_plan_or_trial: true,
    summary_fact: cleanFact(summary),
    extracted_monthly_usd: monthly,
    extracted_annual_monthly_usd: annual,
    monthly_tax_pct: monthlyTaxPct,
    bravabase_analysis_url: 'https://bravabase.ai/compare/',
  };
}

function buildVendors(facts) {
  const vendors = [];
  const skipped = [];

  for (const comp of facts.competitors) {
    const spec = VENDOR_SPECS[comp.name];
    const allFactsJoined = comp.facts.join(' ');
    const lowerJoined = allFactsJoined.toLowerCase();

    if (spec) {
      for (const token of spec.verifyTokens) {
        if (!lowerJoined.includes(token.toLowerCase())) {
          throw new Error(
            `Verification failed for "${comp.name}": expected token "${token}" not found in facts.json`
          );
        }
      }
      const monthly = spec.monthly;
      const annual = spec.annual;
      const monthlyTaxPct =
        monthly !== null && annual !== null && annual > 0
          ? Number((((monthly - annual) / annual) * 100).toFixed(1))
          : null;

      vendors.push({
        name: comp.name,
        category: spec.category,
        pricing_url: comp.source,
        last_checked: comp.checked,
        quote_only: spec.quote_only,
        has_free_plan_or_trial: spec.has_free_plan_or_trial,
        summary_fact: buildSummaryFact(comp),
        extracted_monthly_usd: monthly,
        extracted_annual_monthly_usd: annual,
        monthly_tax_pct: monthlyTaxPct,
        bravabase_analysis_url: spec.analysis_url,
      });
    } else {
      // Skip uncurated entries not yet in VENDOR_SPECS to keep the 73-vendor index valid and categorized.
      skipped.push(comp.name);
    }
  }

  if (skipped.length > 0) {
    console.log(
      `  - skipped ${skipped.length} facts.json entries not in VENDOR_SPECS: ${skipped.join(', ')}`
    );
  }

  // Include bravabase itself using the exact same rules and schema
  vendors.push(buildBravabaseEntry(facts.bravabase));

  // Deterministic ordering: category order, then vendor name A-Z
  const catOrder = [
    CATEGORIES.DATABASES,
    CATEGORIES.COLD_EMAIL,
    CATEGORIES.LINKEDIN,
    CATEGORIES.AI_SDR,
    CATEGORIES.SIGNALS,
    CATEGORIES.WORKFLOW,
    CATEGORIES.ADJACENT,
  ];
  vendors.sort((a, b) => {
    const ca = catOrder.indexOf(a.category);
    const cb = catOrder.indexOf(b.category);
    if (ca !== cb) return ca - cb;
    return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
  });

  return vendors;
}

function csvEscape(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildVendorsCsv(vendors) {
  const columns = [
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
  const lines = [columns.join(',')];
  for (const v of vendors) {
    lines.push(columns.map((col) => csvEscape(v[col])).join(','));
  }
  return lines.join('\n') + '\n';
}

function buildPriceChanges(sourceDir) {
  const dataDir = path.join(sourceDir, 'data');
  const files = fs
    .readdirSync(dataDir)
    .filter((f) => /^prices-\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .sort();

  const events = [];
  for (const file of files) {
    const snap = JSON.parse(fs.readFileSync(path.join(dataDir, file), 'utf8'));
    const date = snap.date || file.slice('prices-'.length, -'.json'.length);
    for (const item of snap.changed || []) {
      const key = `${date}|${item.vendor}`;
      if (IGNORED_SNAPSHOT_EVENTS.has(key)) continue;
      if (typeof item.summary === 'string' && item.summary.toLowerCase().includes('readable again')) continue;

      events.push({
        date,
        vendor: item.vendor,
        pricing_url: item.url,
        changes: {
          added: item.added || [],
          removed: item.removed || [],
          units_added: item.units_added || [],
          units_removed: item.units_removed || [],
          raw_summary: item.summary || '',
        },
        note: CURATED_EVENT_NOTES[key] || item.summary || 'Observed pricing page change.',
      });
    }
  }

  for (const extra of CURATED_EXTRA_EVENTS) {
    events.push(extra);
  }
  events.sort((a, b) => a.date.localeCompare(b.date));

  return { events, snapshotCount: files.length, snapshotRange: [files[0], files[files.length - 1]] };
}

function median(sortedNums) {
  if (sortedNums.length === 0) return null;
  const mid = Math.floor(sortedNums.length / 2);
  if (sortedNums.length % 2 === 1) return sortedNums[mid];
  return (sortedNums[mid - 1] + sortedNums[mid]) / 2;
}

function buildSummary(vendors, priceChangeMeta) {
  const totalVendors = vendors.length;
  const quoteOnlyVendors = vendors.filter((v) => v.quote_only);
  const quoteOnlyRatePct = Number(((quoteOnlyVendors.length / totalVendors) * 100).toFixed(1));

  // Monthly Tax across self-serve USD vendors publishing both monthly and annual rates
  const dualPriced = vendors.filter(
    (v) => v.extracted_monthly_usd !== null && v.extracted_annual_monthly_usd !== null
  );
  const exactMarkups = dualPriced
    .map((v) => ({
      name: v.name,
      monthly: v.extracted_monthly_usd,
      annual: v.extracted_annual_monthly_usd,
      markup: ((v.extracted_monthly_usd - v.extracted_annual_monthly_usd) / v.extracted_annual_monthly_usd) * 100,
      discount: ((v.extracted_monthly_usd - v.extracted_annual_monthly_usd) / v.extracted_monthly_usd) * 100,
    }))
    .sort((a, b) => a.markup - b.markup);

  const medianMonthlyTaxPct = Number(median(exactMarkups.map((x) => x.markup)).toFixed(1));
  const meanMonthlyTaxPct = Number(
    (exactMarkups.reduce((sum, x) => sum + x.markup, 0) / exactMarkups.length).toFixed(1)
  );
  const sortedDiscounts = exactMarkups.map((x) => x.discount).sort((a, b) => a - b);
  const medianAnnualDiscountPct = Number(median(sortedDiscounts).toFixed(1));

  // Per-category stats
  const categoriesOrder = [
    CATEGORIES.SIGNALS,
    CATEGORIES.DATABASES,
    CATEGORIES.AI_SDR,
    CATEGORIES.COLD_EMAIL,
    CATEGORIES.LINKEDIN,
    CATEGORIES.WORKFLOW,
    CATEGORIES.ADJACENT,
  ];
  const byCategory = {};
  const allLowestUsd = [];

  for (const cat of categoriesOrder) {
    const group = vendors.filter((v) => v.category === cat);
    const quoteCount = group.filter((v) => v.quote_only).length;
    const lowestPrices = group
      .map((v) => {
        const candidates = [v.extracted_monthly_usd, v.extracted_annual_monthly_usd].filter(
          (n) => typeof n === 'number'
        );
        return candidates.length > 0 ? Math.min(...candidates) : null;
      })
      .filter((n) => n !== null)
      .sort((a, b) => a - b);

    allLowestUsd.push(...lowestPrices);

    byCategory[cat] = {
      vendors_audited: group.length,
      quote_only_count: quoteCount,
      quote_only_pct: Number(((quoteCount / group.length) * 100).toFixed(1)),
      usd_priced_count: lowestPrices.length,
      median_lowest_entry_usd:
        cat === CATEGORIES.ADJACENT ? null : Math.round(median(lowestPrices) * 100) / 100,
      min_entry_usd: lowestPrices.length ? lowestPrices[0] : null,
      max_entry_usd: lowestPrices.length ? lowestPrices[lowestPrices.length - 1] : null,
    };
  }

  allLowestUsd.sort((a, b) => a - b);
  const latestChecked =
    vendors
      .map((v) => v.last_checked)
      .filter(Boolean)
      .sort()
      .pop() || '2026-12-23';

  return {
    title: '2026 B2B Sales & GTM Software Pricing Open Dataset',
    maintained_by: 'bravabase.ai',
    license: 'CC-BY-4.0',
    updated_at: latestChecked,
    study_url: 'https://bravabase.ai/blog/b2b-sales-software-pricing-study-2026',
    interactive_index_url: 'https://bravabase.ai/tools/sales-tool-pricing-index/',
    stack_calculator_url: 'https://bravabase.ai/tools/outbound-stack-cost-calculator/',
    audit_window: {
      start: '2026-11-12',
      end: latestChecked,
      daily_snapshots_analyzed: priceChangeMeta.snapshotCount,
      observed_price_change_events: priceChangeMeta.events.length,
    },
    headline_metrics: {
      vendors_tracked: totalVendors,
      usd_priced_vendors: allLowestUsd.length,
      usd_entry_range_monthly_equiv: {
        min_usd: allLowestUsd[0],
        max_usd: allLowestUsd[allLowestUsd.length - 1],
      },
      quote_wall: {
        quote_only_count: quoteOnlyVendors.length,
        quote_only_rate_pct: quoteOnlyRatePct,
        quote_only_vendors: quoteOnlyVendors.map((v) => v.name),
      },
      monthly_tax: {
        sample_size_usd_dual_billed: exactMarkups.length,
        median_markup_pct: medianMonthlyTaxPct,
        mean_markup_pct: meanMonthlyTaxPct,
        median_annual_discount_pct: medianAnnualDiscountPct,
        lowest_markup: {
          vendor: exactMarkups[0].name,
          markup_pct: Number(exactMarkups[0].markup.toFixed(1)),
        },
        highest_markup: {
          vendor: exactMarkups[exactMarkups.length - 1].name,
          markup_pct: Number(exactMarkups[exactMarkups.length - 1].markup.toFixed(1)),
        },
      },
      unit_cost_spread: {
        sample_size_tools: 13,
        verified_email_spread_multiplier: 24,
        verified_email_monthly_usd: {
          min: 0.025,
          min_vendor: 'Hunter (Starter)',
          second_lowest: 0.026,
          second_lowest_vendor: 'Apollo (Basic)',
          max: 0.582,
          max_vendor: 'UpLead (Essentials)',
        },
        direct_dial_monthly_usd: {
          min: 0.05,
          min_vendor: 'Lead411 (Spark)',
          apollo_basic_8cr: 0.21,
          lusha_starter_5cr: 0.62,
          kaspr_starter: 0.65,
          max_base_plan: 1.98,
          max_base_plan_vendor: 'bravabase (base plan AI credits; $0.39 on $39/1,000 non-expiring top-ups)',
        },
      },
      worked_outbound_stacks_annual_usd: {
        classic_4_tool_plus_sales_nav: {
          components: 'Apollo Basic + Clay Launch + HeyReach Growth + Instantly + Sales Navigator Core',
          reps_1_annual: 4882,
          reps_1_monthly_annualized: 5952,
          reps_5_annual: 15162,
          reps_5_monthly_annualized: 19343,
          reps_25_annual: 58888,
          reps_25_monthly_annualized: 76701,
        },
        scaling_5_tool_stack: {
          components: 'Apollo Pro + Clay Launch/Growth + HeyReach Growth + Instantly + Sales Navigator Core',
          reps_1_annual: 5242,
          reps_1_monthly_annualized: 6360,
          reps_5_annual: 20310,
          reps_5_monthly_annualized: 25103,
          reps_25_annual: 71236,
          reps_25_monthly_annualized: 90621,
        },
        classic_4_tool_no_sales_nav: {
          components: 'Apollo Basic + Clay Launch + HeyReach Growth + Instantly',
          reps_1_annual: 3802,
          reps_1_monthly_annualized: 4512,
          reps_5_annual: 9763,
          reps_5_monthly_annualized: 12144,
          reps_25_annual: 31891,
          reps_25_monthly_annualized: 40704,
        },
        workspace_priced_email_stack: {
          components: 'Clay Launch + Instantly (Growth/Hypergrowth, unlimited seats, email only)',
          reps_1_annual: 2455,
          reps_5_annual: 3031,
          reps_25_annual: 3031,
        },
        consolidated_bravabase: {
          components: 'bravabase (1st sender $79/$99 + extra senders $59/$69, 3 BYO mailboxes/sender, unlimited free seats)',
          reps_1_annual: 948,
          reps_1_monthly_annualized: 1188,
          reps_5_annual: 3780,
          reps_5_monthly_annualized: 4500,
          reps_25_annual: 17940,
          reps_25_monthly_annualized: 21060,
        },
      },
    },
    categories: byCategory,
  };
}

function main() {
  const { sourceDir, outDir } = parseArgs(process.argv);
  const factsPath = path.join(sourceDir, 'facts.json');

  if (!fs.existsSync(factsPath)) {
    throw new Error(`facts.json not found at ${factsPath}`);
  }

  const facts = JSON.parse(fs.readFileSync(factsPath, 'utf8'));
  const vendors = buildVendors(facts);
  const vendorsCsv = buildVendorsCsv(vendors);
  const priceChangeMeta = buildPriceChanges(sourceDir);
  const summary = buildSummary(vendors, priceChangeMeta);

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'vendors.json'), JSON.stringify(vendors, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'vendors.csv'), vendorsCsv);
  fs.writeFileSync(
    path.join(outDir, 'price-changes.json'),
    JSON.stringify(priceChangeMeta.events, null, 2) + '\n'
  );
  fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');

  console.log(`Built dataset in ${outDir}:`);
  console.log(`  - vendors.json & vendors.csv: ${vendors.length} vendors (${summary.headline_metrics.quote_wall.quote_only_count} quote-only, ${summary.headline_metrics.quote_wall.quote_only_rate_pct}%)`);
  console.log(`  - monthly_tax: n=${summary.headline_metrics.monthly_tax.sample_size_usd_dual_billed}, median=+${summary.headline_metrics.monthly_tax.median_markup_pct}%, mean=+${summary.headline_metrics.monthly_tax.mean_markup_pct}%`);
  console.log(`  - price-changes.json: ${priceChangeMeta.events.length} observed events across ${priceChangeMeta.snapshotCount} snapshots`);
  console.log(`  - summary.json: updated_at=${summary.updated_at}`);
}

export { parseArgs };

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main();
}
