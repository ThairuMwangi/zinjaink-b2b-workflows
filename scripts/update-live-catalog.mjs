import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const SITE_URL = 'https://thairumwangi.github.io/zinjaink-b2b-workflows';
const REPO_URL = 'https://github.com/ThairuMwangi/zinjaink-b2b-workflows';
const X402_GATEWAY = 'https://zinjaink-x402-gateway.zinjaink-x402-gateway.workers.dev';
const EVM_RECEIVER = '0x768Eebf7d76c7D4C2fc3BAF8b75A23449D89EFDD';
const PAYPAL_EMAIL = 'zinjaink@gmail.com';

const MANIFEST = JSON.parse(fs.readFileSync(path.join(__dirname, 'catalog-manifest.json'), 'utf8'));

function getStandbyBase(slug, id) {
    return `zinjaink--${slug}`.length <= 63
        ? `https://zinjaink--${slug}.apify.actor`
        : `https://${String(id).toLowerCase()}.apify.actor`;
}

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// RFC-4180 CSV parser for rendering real 5-row HTML sample preview tables on each Actor's SEO page
function parseCsvPreview(csvPath, maxRows = 5, maxCols = 7) {
    if (!fs.existsSync(csvPath)) return { headers: [], rows: [] };
    const text = fs.readFileSync(csvPath, 'utf8').trim();
    if (!text) return { headers: [], rows: [] };

    const parsedRows = [];
    let cur = '';
    let row = [];
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (inQuotes) {
            if (ch === '"' && text[i + 1] === '"') {
                cur += '"';
                i++;
            } else if (ch === '"') {
                inQuotes = false;
            } else {
                cur += ch;
            }
        } else if (ch === '"') {
            inQuotes = true;
        } else if (ch === ',') {
            row.push(cur);
            cur = '';
        } else if (ch === '\n' || ch === '\r') {
            if (ch === '\r' && text[i + 1] === '\n') i++;
            row.push(cur);
            cur = '';
            if (row.some((cell) => cell.trim() !== '')) parsedRows.push(row);
            row = [];
            if (parsedRows.length >= maxRows + 1) break;
        } else {
            cur += ch;
        }
    }
    if (cur !== '' || row.length > 0) {
        row.push(cur);
        if (row.some((cell) => cell.trim() !== '') && parsedRows.length < maxRows + 1) parsedRows.push(row);
    }

    if (parsedRows.length < 2) return { headers: [], rows: [] };
    const allHeaders = parsedRows[0];
    const dataRows = parsedRows.slice(1, maxRows + 1);

    // Pick up to maxCols columns that have non-empty values in at least one preview row
    const pickedIndices = [];
    for (let c = 0; c < allHeaders.length && pickedIndices.length < maxCols; c++) {
        const h = allHeaders[c] || '';
        if (/scrapedAt|crawledUrls|logoUrl/i.test(h)) continue;
        if (dataRows.some((r) => String(r[c] || '').trim() !== '')) {
            pickedIndices.push(c);
        }
    }

    return {
        headers: pickedIndices.map((idx) => allHeaders[idx]),
        rows: dataRows.map((r) => pickedIndices.map((idx) => String(r[idx] || '').slice(0, 120))),
    };
}

async function fetchLiveStoreSlugs() {
    const slugs = new Set();

    // Layer A: Bulk discovery from Apify Store search endpoint (/v2/store)
    let offset = 0;
    const limit = 200;
    while (true) {
        try {
            const res = await fetch(`https://api.apify.com/v2/store?username=zinjaink&limit=${limit}&offset=${offset}`, {
                signal: AbortSignal.timeout(10000),
            });
            if (!res.ok) break;
            const json = await res.json();
            const items = json?.data?.items || [];
            for (const it of items) {
                if (it.name) slugs.add(it.name);
            }
            if (items.length < limit || slugs.size >= (json?.data?.total || 0)) break;
            offset += limit;
        } catch {
            break;
        }
    }

    // Layer B (Unlisting-Proof Fail-Safe):
    // Under Apify's Dec 2026 "Publishing vs Listing" policy, a published Actor (isPublic: true)
    // remains 100% live at its direct URL even if temporarily unlisted from internal Store search (/v2/store).
    // Preserve already-generated SEO pages AND probe candidate slugs via unauthenticated GET /v2/acts/zinjaink~{slug}
    // (returns HTTP 200 for ALL published Actors, listed or unlisted, with zero secrets needed!).
    const actorsDir = path.join(REPO_ROOT, 'actors');
    if (fs.existsSync(actorsDir)) {
        for (const fn of fs.readdirSync(actorsDir)) {
            if (fn.endsWith('.html')) slugs.add(fn.replace(/\.html$/, ''));
        }
    }

    // Probe ALL remaining unchecked MANIFEST slugs via bounded concurrency (12 workers, 2 attempts)
    // Guarantees 100% exact detection of every published Actor (#01-#500) regardless of publish order or Store search lag.
    const unchecked = MANIFEST.filter((a) => !slugs.has(a.slug));
    let cursor = 0;
    async function probeWorker() {
        while (cursor < unchecked.length) {
            const a = unchecked[cursor++];
            for (let attempt = 1; attempt <= 2; attempt++) {
                try {
                    const r = await fetch(`https://api.apify.com/v2/acts/zinjaink~${a.slug}`, {
                        signal: AbortSignal.timeout(10000),
                    });
                    if (r.ok) slugs.add(a.slug);
                    break;
                } catch {
                    if (attempt === 1) await new Promise((res) => setTimeout(res, 400));
                }
            }
        }
    }
    await Promise.all(Array.from({ length: 12 }, () => probeWorker()));

    return slugs;
}

function renderActorSeoPage(a, today) {
    const csvFullPath = path.join(REPO_ROOT, a.csv);
    const preview = parseCsvPreview(csvFullPath, 5, 6);
    const pageUrl = `${SITE_URL}/actors/${a.slug}.html`;
    const storeUrl = `https://apify.com/zinjaink/${a.slug}?utm_source=zinjaink_hub&utm_medium=seo_page&utm_campaign=${a.slug}`;
    const oauthMcpUrl = `https://mcp.apify.com?actors=zinjaink/${a.slug}`;
    const duetPrompt = `Every Monday at 8:00 AM, run zinjaink/${a.slug} to extract the newest verified B2B buying-trigger leads, highlight top decision-maker contacts, and draft a prioritized outbound target table.`;
    const mcpUrl = `${a.standbyBase}/mcp`;
    const restUrl = `${a.standbyBase}/`;

    const faqItems = [
        {
            q: `Can I test ${a.title} for free without a monthly subscription?`,
            a: `Yes. Every Apify account includes $5.00/month in free platform credit (covering roughly ${Math.floor(5 / a.price)} leads/month at $${a.price.toFixed(3)}/lead) with zero monthly subscription fees.`,
        },
        {
            q: `How do I schedule automated weekly reports in Claude or Claude Duet?`,
            a: `Add ${oauthMcpUrl} under Claude Settings -> Connectors, sign in with 1-click Apify OAuth (no manual API key needed), and ask Claude Duet to run your weekly B2B buying-trigger report every Monday.`,
        },
        {
            q: `Does ${a.title} work with Clay, n8n, HubSpot, and Make webhooks?`,
            a: `Yes. In addition to bulk dataset runs, this Actor runs a warm 256MB Standby HTTP Server (${restUrl}) for sub-second single-lead CRM webhooks and a free downloadable n8n JSON workflow.`,
        },
        {
            q: `Can I order a ready-to-use bulk enriched CSV or done-for-you Clay/n8n integration delivered same-day?`,
            a: `Yes. Use the Instant Order & Same-Day Setup checkout (${SITE_URL}/checkout.html?actor=${a.slug}) to purchase 1,000+ pre-enriched leads (with decoded emails & social profiles) or a 45-minute done-for-you Clay HTTP API / n8n webhook setup via USDC/USDT (Base, Polygon, Arbitrum) or PayPal.`,
        },
    ];

    const jsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'Dataset',
                name: `${a.title} \u2014 Sample B2B Dataset & Pipeline`,
                description: a.description,
                url: pageUrl,
                dateModified: today,
                license: 'https://opensource.org/licenses/MIT',
                creator: { '@type': 'Organization', name: 'ZinjaInk', url: 'https://apify.com/zinjaink' },
                distribution: [
                    {
                        '@type': 'DataDownload',
                        encodingFormat: 'text/csv',
                        contentUrl: `${SITE_URL}/${a.csv}`,
                    },
                    {
                        '@type': 'DataDownload',
                        encodingFormat: 'application/json',
                        contentUrl: `${SITE_URL}/${a.n8n}`,
                    },
                ],
            },
            {
                '@type': 'SoftwareApplication',
                name: a.title,
                applicationCategory: 'BusinessApplication',
                operatingSystem: 'Cloud, REST API, Model Context Protocol (MCP), Claude Duet, n8n, Clay',
                url: `https://apify.com/zinjaink/${a.slug}`,
                offers: {
                    '@type': 'Offer',
                    price: a.price.toFixed(3),
                    priceCurrency: 'USD',
                    description: `Free $5.00/mo tier included (~${Math.floor(5 / a.price)} free leads/mo), then Pay-Per-Event $${a.price.toFixed(3)} per verified B2B lead. Zero monthly subscription.`,
                },
            },
            {
                '@type': 'FAQPage',
                mainEntity: faqItems.map((f) => ({
                    '@type': 'Question',
                    name: f.q,
                    acceptedAnswer: { '@type': 'Answer', text: f.a },
                })),
            },
        ],
    };

    const previewTableHtml =
        preview.headers.length > 0
            ? `<div class="table-wrap">
      <table>
        <thead><tr>${preview.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
        <tbody>
          ${preview.rows.map((r) => `<tr>${r.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('\n          ')}
        </tbody>
      </table>
    </div>`
            : `<p class="muted">Download the full verified CSV sample below to inspect all fields.</p>`;

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(a.title)} \u2014 B2B Leads API, n8n Workflow, Sample CSV &amp; MCP Server</title>
  <meta name="description" content="${escapeHtml(a.description)} Download the free n8n workflow JSON, inspect live sample CSV rows, or call via sub-second REST webhook and MCP." />
  <link rel="canonical" href="${pageUrl}" />
  <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
  <style>
    :root { --bg:#0d0d10; --card:#16161b; --line:#292932; --fg:#f4f2ec; --muted:#a2a09a; --accent:#e8380d; }
    * { box-sizing:border-box; margin:0; padding:0; }
    body { background:var(--bg); color:var(--fg); font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif; line-height:1.6; padding:32px 20px 80px; }
    .wrap { max-width:1040px; margin:0 auto; }
    .crumb { font-size:13px; color:var(--muted); margin-bottom:18px; }
    .crumb a { color:var(--fg); text-decoration:none; }
    h1 { font-size:clamp(24px,3.6vw,36px); letter-spacing:-.02em; margin-bottom:12px; }
    .desc { color:var(--muted); font-size:16px; max-width:820px; margin-bottom:22px; }
    .cta-row { display:flex; gap:10px; flex-wrap:wrap; margin-bottom:14px; }
    .trust-strip { display:flex; gap:16px; flex-wrap:wrap; font-size:13px; color:#27c987; font-weight:600; margin-bottom:28px; padding:10px 14px; background:rgba(39,201,135,0.08); border:1px solid rgba(39,201,135,0.25); border-radius:6px; }
    .btn { display:inline-block; padding:11px 18px; border:1px solid var(--line); border-radius:5px; color:var(--fg); text-decoration:none; font-size:13.5px; font-weight:600; background:#1e1e26; cursor:pointer; }
    .btn.primary { background:var(--accent); border-color:var(--accent); color:#fff; font-size:14.5px; }
    .btn.instant { background:#112920; border-color:#27c987; color:#27c987; font-size:13.5px; }
    .btn.instant:hover { background:#27c987; color:#09090b; }
    .fast-track { background:linear-gradient(135deg,#131d19 0%,#16161b 100%); border:1px solid rgba(39,201,135,0.4); border-radius:8px; padding:20px 22px; margin-bottom:20px; display:flex; justify-content:space-between; align-items:center; gap:18px; flex-wrap:wrap; }
    .fast-track-copy { flex:1 1 460px; }
    .fast-track-eyebrow { color:#27c987; font-family:ui-monospace,monospace; font-size:11.5px; font-weight:700; text-transform:uppercase; letter-spacing:.08em; margin-bottom:4px; }
    .fast-track h2 { font-size:17px; margin-bottom:6px; color:#fff; }
    .fast-track-actions { display:flex; gap:10px; flex-wrap:wrap; }
    .copy-btn { float:right; padding:4px 10px; font-size:11.5px; background:#23232d; color:#f4f2ec; border:1px solid var(--line); border-radius:4px; cursor:pointer; }
    .faq-item { margin-bottom:14px; }
    .faq-item h3 { font-size:15px; margin-bottom:4px; color:#fff; }
    section { background:var(--card); border:1px solid var(--line); border-radius:8px; padding:22px; margin-bottom:20px; }
    h2 { font-size:18px; margin-bottom:12px; }
    pre { background:#09090b; border:1px solid var(--line); border-radius:5px; padding:12px; overflow-x:auto; font-size:12.5px; color:#e2e8f0; }
    .table-wrap { overflow-x:auto; }
    table { width:100%; border-collapse:collapse; font-size:12.5px; }
    th, td { border:1px solid var(--line); padding:8px 10px; text-align:left; vertical-align:top; }
    th { background:#09090b; color:#fff; font-family:ui-monospace,monospace; }
    td { color:#d4d4d8; }
    .muted { color:var(--muted); font-size:13.5px; }
  </style>
</head>
<body>
  <div class="wrap">
    <nav class="crumb"><a href="../index.html">\u2190 All ZinjaInk B2B Pipelines</a> \u00b7 Actor #${a.num} \u00b7 Updated ${today}</nav>
    <h1>${escapeHtml(a.title)}</h1>
    <p class="desc">${escapeHtml(a.description)}</p>
    <div class="cta-row">
      <a class="btn primary" href="${storeUrl}" target="_blank" rel="noopener">Try Free on Apify Store (~${Math.floor(5 / a.price)} Free Leads/Mo, Then $${a.price.toFixed(3)}/lead) \u2197</a>
      <a class="btn instant" href="../checkout.html?actor=${encodeURIComponent(a.slug)}&amp;tier=dataset">\u26a1 Instant 1,000-Lead Export or Clay Setup ($149 \u00b7 USDC / PayPal)</a>
      <a class="btn" href="../${a.n8n}" download>Download Free n8n Workflow (.JSON)</a>
      <a class="btn" href="../${a.csv}" download>Download Verified Sample (.CSV)</a>
    </div>
    <div class="trust-strip">
      <span>\u2713 $0 Monthly Subscription (Pay-Per-Event)</span>
      <span>\u2713 $5.00/mo Free Apify Tier Included</span>
      <span>\u2713 Same-Day Bulk Export &amp; Clay Wire-Up (USDC / PayPal)</span>
    </div>

    <section>
      <h2>Live Sample Output Preview (First 5 Verified Rows)</h2>
      ${previewTableHtml}
    </section>

    <div class="fast-track">
      <div class="fast-track-copy">
        <div class="fast-track-eyebrow">Skip API Setup \u00b7 Same-Day Delivery (USDC on Base/Polygon/Arbitrum or PayPal)</div>
        <h2>Want 1,000+ Fully Enriched Leads or Done-For-You Clay / CRM Wire-Up Today?</h2>
        <p class="muted">Don&rsquo;t want to configure API tokens or n8n? Order a freshly extracted, email-enriched CSV/Google Sheet or a 45-minute live Clay <code>HTTP API</code> / webhook installation straight into your workspace.</p>
      </div>
      <div class="fast-track-actions">
        <a class="btn instant" href="../checkout.html?actor=${encodeURIComponent(a.slug)}&amp;tier=dataset">1,000 Enriched Leads ($149) \u2192</a>
        <a class="btn" href="../checkout.html?actor=${encodeURIComponent(a.slug)}&amp;tier=clay">Done-For-You Clay/n8n Setup ($199) \u2192</a>
      </div>
    </div>

    <section>
      <h2>1. 1-Click Claude.ai &amp; Claude Duet Weekly Report Connector (No API Key Needed)</h2>
      <p class="muted" style="margin-bottom:10px">In <strong>Claude / Claude Duet \u2192 Settings \u2192 Connectors \u2192 Add Custom Connector</strong>, paste this dedicated OAuth URL and sign in with Apify:</p>
      <pre><button class="copy-btn" onclick="navigator.clipboard.writeText('${escapeHtml(oauthMcpUrl)}');this.textContent='Copied!'">Copy URL</button>${escapeHtml(oauthMcpUrl)}</pre>
      <p class="muted" style="margin:12px 0 8px">Then paste this recurring weekly report prompt into <strong>Claude Duet</strong>:</p>
      <pre><button class="copy-btn" onclick="navigator.clipboard.writeText('${escapeHtml(duetPrompt)}');this.textContent='Copied!'">Copy Prompt</button>${escapeHtml(duetPrompt)}</pre>
    </section>

    <section>
      <h2>2. Real-Time Webhook (Clay, HubSpot, Make, Zapier, cURL)</h2>
      <pre>curl "${escapeHtml(restUrl)}?token=YOUR_APIFY_TOKEN&amp;maxResults=5"</pre>
    </section>

    <section>
      <h2>3. Direct Streamable HTTP MCP (Cursor, Windsurf, Claude Code, LangChain &amp; x402 USDC Agents)</h2>
      <pre>{
  "mcpServers": {
    "${escapeHtml(a.slug)}": {
      "type": "http",
      "url": "${escapeHtml(mcpUrl)}?token=YOUR_APIFY_TOKEN"
    }
  }
}</pre>
      <p class="muted" style="margin-top:10px">No API key? Autonomous AI agents (Coinbase <code>awal</code>, OpenClaw, x402 clients) can call directly via Base USDC micropayments:<br/>REST: <code>${X402_GATEWAY}/v1/${escapeHtml(a.slug)}</code> &middot; MCP: <code>${X402_GATEWAY}/v1/${escapeHtml(a.slug)}/mcp</code></p>
    </section>

    <section>
      <h2>4. Automated n8n + Email Enrichment Pipeline Setup</h2>
      <p class="muted">1. Download <a href="../${a.n8n}" style="color:#fff" download>${escapeHtml(path.basename(a.n8n))}</a> and import it into n8n.<br/>2. Create an <strong>HTTP Header Auth</strong> credential with Name <code>Authorization</code> and Value <code>Bearer YOUR_APIFY_TOKEN</code>.<br/>3. Chain directly into <a href="https://apify.com/zinjaink/b2b-company-enricher?utm_source=zinjaink_hub&amp;utm_medium=n8n_chain" style="color:#fff" target="_blank" rel="noopener">zinjaink/b2b-company-enricher</a> for corporate website emails, phone lines, and LinkedIn company pages.</p>
    </section>

    <section>
      <h2>Frequently Asked Questions</h2>
      ${faqItems.map((f) => `<div class="faq-item"><h3>${escapeHtml(f.q)}</h3><p class="muted">${escapeHtml(f.a)}</p></div>`).join('\n      ')}
    </section>
  </div>
</body>
</html>`;
}

function renderCheckoutPage(allActors, today) {
    const compactCatalog = allActors.map((a) => ({
        n: a.num,
        s: a.slug,
        t: a.title,
        p: a.price,
        l: a.isLive ? 1 : 0,
    }));
    const safeCatalogJson = JSON.stringify(compactCatalog).replace(/</g, '\\u003c');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ZinjaInk Instant Checkout \u2014 Same-Day Enriched B2B Datasets &amp; Clay/n8n Webhook Setup (USDC / PayPal)</title>
  <meta name="description" content="Order 1,000+ freshly extracted, email-enriched B2B leads or same-day Clay HTTP API & n8n webhook installation. Instant non-custodial USDC/USDT checkout on Base, Polygon, Arbitrum, or PayPal." />
  <link rel="canonical" href="${SITE_URL}/checkout.html" />
  <style>
    :root { --bg:#0d0d10; --card:#16161b; --card2:#1c1c24; --line:#292932; --fg:#f4f2ec; --muted:#a2a09a; --accent:#e8380d; --ok:#27c987; }
    * { box-sizing:border-box; margin:0; padding:0; }
    body { background:var(--bg); color:var(--fg); font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif; line-height:1.55; padding:28px 18px 80px; }
    .wrap { max-width:980px; margin:0 auto; }
    .crumb { font-size:13px; color:var(--muted); margin-bottom:16px; }
    .crumb a { color:var(--fg); text-decoration:none; }
    .eyebrow { color:var(--ok); font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:12px; font-weight:700; letter-spacing:.09em; text-transform:uppercase; }
    h1 { font-size:clamp(23px,3.4vw,34px); letter-spacing:-.02em; margin:6px 0 10px; }
    .sub { color:var(--muted); font-size:15px; max-width:780px; margin-bottom:24px; }
    .layout { display:grid; grid-template-columns:1.1fr 0.9fr; gap:20px; align-items:start; }
    @media (max-width:840px) { .layout { grid-template-columns:1fr; } }
    .panel { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:22px; margin-bottom:18px; }
    .panel h2 { font-size:16.5px; margin-bottom:14px; display:flex; align-items:center; gap:8px; }
    .step-num { display:inline-flex; align-items:center; justify-content:center; width:22px; height:22px; border-radius:50%; background:var(--accent); color:#fff; font-size:12px; font-weight:700; }
    label { display:block; font-size:12.5px; font-weight:600; color:#d4d4d8; margin-bottom:6px; }
    select, input, textarea { width:100%; background:#09090b; border:1px solid var(--line); border-radius:6px; color:var(--fg); padding:11px 12px; font-size:14px; font-family:inherit; margin-bottom:14px; }
    select:focus, input:focus, textarea:focus { outline:none; border-color:var(--ok); }
    textarea { min-height:76px; resize:vertical; }
    .tiers { display:grid; gap:10px; margin-bottom:6px; }
    .tier { border:1px solid var(--line); background:#111116; border-radius:8px; padding:13px 15px; cursor:pointer; transition:border-color .15s, background .15s; display:flex; justify-content:space-between; gap:12px; align-items:flex-start; }
    .tier.active { border-color:var(--ok); background:rgba(39,201,135,0.08); }
    .tier-title { font-weight:700; font-size:14.5px; color:#fff; margin-bottom:3px; }
    .tier-desc { font-size:12.5px; color:var(--muted); }
    .tier-price { font-family:ui-monospace,monospace; font-size:17px; font-weight:800; color:var(--ok); white-space:nowrap; }
    .tabs { display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:16px; }
    .tab-btn { padding:11px 12px; border:1px solid var(--line); background:#111116; color:var(--muted); border-radius:7px; font-weight:700; font-size:13px; cursor:pointer; text-align:center; }
    .tab-btn.active { border-color:var(--ok); color:#fff; background:#152820; }
    .chains { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; margin-bottom:12px; }
    .chain-btn { padding:9px 8px; border:1px solid var(--line); background:#09090b; color:var(--fg); border-radius:6px; font-size:12.5px; font-weight:600; cursor:pointer; text-align:center; }
    .chain-btn.active { border-color:var(--ok); background:rgba(39,201,135,0.12); color:var(--ok); }
    .tokens { display:flex; gap:8px; margin-bottom:14px; }
    .tok-btn { flex:1; padding:8px; border:1px solid var(--line); background:#09090b; color:var(--fg); border-radius:6px; font-size:12.5px; font-weight:700; cursor:pointer; }
    .tok-btn.active { border-color:var(--ok); color:var(--ok); background:rgba(39,201,135,0.12); }
    .pay-btn { width:100%; padding:14px 18px; border:none; border-radius:7px; font-size:15px; font-weight:700; cursor:pointer; background:var(--ok); color:#06130d; margin-bottom:10px; }
    .pay-btn.paypal { background:#ffc439; color:#111; }
    .pay-btn:disabled { opacity:.55; cursor:not-allowed; }
    .addr-box { background:#09090b; border:1px solid var(--line); border-radius:7px; padding:12px; margin-top:12px; font-size:12.5px; }
    .mono { font-family:ui-monospace,SFMono-Regular,Consolas,monospace; word-break:break-all; color:#fff; }
    .mini-btn { padding:5px 10px; font-size:11.5px; font-weight:600; background:#23232d; color:var(--fg); border:1px solid var(--line); border-radius:4px; cursor:pointer; }
    .status-box { margin-top:12px; padding:12px 14px; border-radius:7px; font-size:13px; display:none; }
    .status-box.info { display:block; background:rgba(59,130,246,0.12); border:1px solid rgba(59,130,246,0.35); color:#bfdbfe; }
    .status-box.ok { display:block; background:rgba(39,201,135,0.12); border:1px solid rgba(39,201,135,0.45); color:#a7f3d0; }
    .status-box.err { display:block; background:rgba(239,68,68,0.12); border:1px solid rgba(239,68,68,0.4); color:#fecaca; }
    .receipt-actions { display:flex; gap:8px; flex-wrap:wrap; margin-top:10px; }
    .summary-row { display:flex; justify-content:space-between; font-size:13.5px; padding:7px 0; border-bottom:1px solid var(--line); }
    .summary-row:last-child { border-bottom:none; font-weight:700; font-size:15.5px; color:#fff; padding-top:10px; }
    .guard { font-size:12px; color:var(--muted); margin-top:10px; line-height:1.5; }
    .warn { color:#fbbf24; font-size:12px; margin-top:6px; }
  </style>
</head>
<body>
  <div class="wrap">
    <nav class="crumb"><a href="./index.html">\u2190 Back to All ${allActors.length} ZinjaInk Pipelines</a> \u00b7 <a id="actorPageLink" href="./index.html">View Actor Docs &amp; Sample Preview</a></nav>
    <div class="eyebrow">Direct Non-Custodial Settlement \u00b7 Same-Day Delivery</div>
    <h1 id="pageHeadline">Instant Enriched B2B Dataset &amp; Clay/n8n Integration Checkout</h1>
    <p class="sub">Skip API setup and monthly subscriptions. Pay instantly with <strong>USDC / USDT</strong> (Base, Polygon, or Arbitrum \u2014 0% middleman fee, instant on-chain verification) or <strong>PayPal</strong>, and receive your verified dataset or live Clay/CRM webhook installation today.</p>

    <div class="layout">
      <div>
        <div class="panel">
          <h2><span class="step-num">1</span> Select Data Pipeline &amp; Package</h2>
          <label for="actorSelect">Target ZinjaInk Intelligence Pipeline (All ${allActors.length} Available)</label>
          <select id="actorSelect"></select>

          <label>Choose Same-Day Deliverable</label>
          <div class="tiers" id="tierList">
            <div class="tier active" data-tier="dataset" data-price="149">
              <div>
                <div class="tier-title">1,000 Verified Enriched B2B Leads (CSV + Google Sheet)</div>
                <div class="tier-desc">Fresh extraction chained through <code>b2b-company-enricher</code> for decoded Cloudflare emails, direct phones, LinkedIn &amp; tech stack signals.</div>
              </div>
              <div class="tier-price">$149</div>
            </div>
            <div class="tier" data-tier="clay" data-price="199">
              <div>
                <div class="tier-title">Done-For-You Clay HTTP API / n8n Webhook Setup (45-Min Turnaround)</div>
                <div class="tier-desc">We wire this sub-second Standby webhook + JSON parser directly into your Clay table, n8n, or CRM to slash credit burn + include 500 enriched leads.</div>
              </div>
              <div class="tier-price">$199</div>
            </div>
            <div class="tier" data-tier="enterprise" data-price="299">
              <div>
                <div class="tier-title">3,500 Full-Market Enriched Export + Weekly Automated Delta Feed</div>
                <div class="tier-desc">Deep niche extraction (3,500 verified rows) plus pre-configured weekly scheduled n8n / Claude Duet buying-trigger pipeline.</div>
              </div>
              <div class="tier-price">$299</div>
            </div>
          </div>
        </div>

        <div class="panel">
          <h2><span class="step-num">2</span> Delivery Destination &amp; Target Filters</h2>
          <label for="buyerEmail">Your Delivery Email (Required \u2014 Google Sheet / Loom &amp; Receipt Sent Here)</label>
          <input id="buyerEmail" type="email" placeholder="you@agency.com" required />

          <label for="buyerHandle">Telegram / Slack / X Handle (Optional \u2014 For Instant Ping)</label>
          <input id="buyerHandle" type="text" placeholder="@yourhandle" />

          <label for="filterNotes">Target Filters / Geography / Keywords (e.g. &ldquo;Unaudited DeFi &gt;$250K TVL&rdquo;, &ldquo;Texas 10-50 trucks&rdquo;, &ldquo;Phase 2/3 Oncology&rdquo;)</label>
          <textarea id="filterNotes" placeholder="Specify any states, keywords, TVL/revenue thresholds, or Clay/n8n workspace notes..."></textarea>
        </div>
      </div>

      <div>
        <div class="panel">
          <h2><span class="step-num">3</span> Instant Payment (USDC / USDT or PayPal)</h2>

          <div style="background:#09090b;border:1px solid var(--line);border-radius:7px;padding:12px 14px;margin-bottom:16px">
            <div class="summary-row"><span>Pipeline</span><span id="sumActor" style="color:#fff;font-weight:600;text-align:right;max-width:62%">B2B Company Enricher</span></div>
            <div class="summary-row"><span>Package</span><span id="sumPkg">1,000 Enriched Leads</span></div>
            <div class="summary-row"><span>Order ID</span><span id="sumOrderId" class="mono" style="font-size:12px">ZNK-...</span></div>
            <div class="summary-row"><span>Total Due Today</span><span id="sumPrice" style="color:var(--ok)">$149.00 USD</span></div>
          </div>

          <div class="tabs">
            <button type="button" class="tab-btn active" id="tabCrypto" onclick="setPayTab('crypto')">\u26a1 Instant Crypto (USDC / USDT)</button>
            <button type="button" class="tab-btn" id="tabPaypal" onclick="setPayTab('paypal')">PayPal / Card Checkout</button>
          </div>

          <div id="cryptoPane">
            <label>1. Select EVM Network (Same Receiving Address Across All 3)</label>
            <div class="chains">
              <button type="button" class="chain-btn active" data-chain="base" onclick="setChain('base')">Base (Fastest)</button>
              <button type="button" class="chain-btn" data-chain="polygon" onclick="setChain('polygon')">Polygon PoS</button>
              <button type="button" class="chain-btn" data-chain="arbitrum" onclick="setChain('arbitrum')">Arbitrum One</button>
            </div>

            <label>2. Select Stablecoin</label>
            <div class="tokens" id="tokenRow">
              <button type="button" class="tok-btn active" data-token="USDC" onclick="setToken('USDC')">USDC (Native)</button>
              <button type="button" class="tok-btn" id="usdtBtn" data-token="USDT" onclick="setToken('USDT')" style="display:none">USDT</button>
            </div>

            <button type="button" class="pay-btn" id="walletPayBtn" onclick="payWithBrowserWallet()">Pay $149.00 USDC with MetaMask / Rabby / Coinbase Wallet</button>
            <div style="text-align:center;margin-bottom:8px">
              <a id="mmMobileLink" href="#" style="color:var(--muted);font-size:12px;text-decoration:underline">On phone? Open directly in MetaMask Mobile App \u2197</a>
            </div>

            <div class="addr-box">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                <strong style="color:#fff">Or Send Manually from Exchange / Any EVM Wallet:</strong>
                <button type="button" class="mini-btn" onclick="copyAddr(this)">Copy Address</button>
              </div>
              <div class="mono" style="font-size:12px;padding:7px;background:#14141b;border-radius:4px;border:1px solid var(--line)">${EVM_RECEIVER}</div>
              <div class="warn">\u26a0 Send ONLY <strong>USDC or USDT on Base, Polygon (PoS), or Arbitrum One</strong>. Do NOT send via Solana or Tron (TRC-20).</div>

              <div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--line)">
                <label for="manualTx" style="margin-bottom:5px">Sent manually? Paste your <code>0x...</code> Transaction Hash to auto-verify on-chain:</label>
                <div style="display:flex;gap:6px">
                  <input id="manualTx" type="text" placeholder="0x..." style="margin-bottom:0;font-size:12.5px" />
                  <button type="button" class="mini-btn" style="white-space:nowrap;padding:0 14px;background:var(--ok);color:#06130d;border-color:var(--ok);font-weight:700" onclick="verifyManualTx()">Verify Tx</button>
                </div>
              </div>
            </div>

            <div id="cryptoStatus" class="status-box"></div>
          </div>

          <div id="paypalPane" style="display:none">
            <form id="paypalForm" action="https://www.paypal.com/cgi-bin/webscr" method="post" target="_blank" onsubmit="return handlePaypalSubmit(event)">
              <input type="hidden" name="cmd" value="_xclick" />
              <input type="hidden" name="business" value="${PAYPAL_EMAIL}" />
              <input type="hidden" name="item_name" id="ppItemName" value="" />
              <input type="hidden" name="item_number" id="ppItemNumber" value="" />
              <input type="hidden" name="amount" id="ppAmount" value="149.00" />
              <input type="hidden" name="currency_code" value="USD" />
              <input type="hidden" name="no_shipping" value="1" />
              <input type="hidden" name="no_note" value="0" />
              <input type="hidden" name="on0" value="Pipeline_Slug" />
              <input type="hidden" name="os0" id="ppOs0" value="" />
              <input type="hidden" name="on1" value="Delivery_And_Filters" />
              <input type="hidden" name="os1" id="ppOs1" value="" />
              <button type="submit" class="pay-btn paypal" id="ppBtn">Pay $149.00 USD with PayPal / Debit &amp; Credit Card \u2197</button>
            </form>
            <p class="guard">Your pipeline slug, delivery email, and target filters are embedded directly into your PayPal service order to <strong>${PAYPAL_EMAIL}</strong> for immediate fulfillment.</p>
            <div id="paypalStatus" class="status-box"></div>
          </div>

          <p class="guard">\u2713 Direct developer fulfillment by ZinjaInk (<a href="mailto:${PAYPAL_EMAIL}" style="color:#fff">${PAYPAL_EMAIL}</a>) \u00b7 Prefer self-serve Pay-Per-Event API? <a id="selfServeLink" href="https://apify.com/zinjaink" target="_blank" rel="noopener" style="color:var(--ok)">Run on Apify Store \u2197</a></p>
        </div>
      </div>
    </div>
  </div>

  <script>
    const CATALOG = ${safeCatalogJson};
    const RECEIVER = '${EVM_RECEIVER}';
    const RECEIVER_PAD = RECEIVER.slice(2).toLowerCase().padStart(64, '0');
    const SUPPORT_EMAIL = '${PAYPAL_EMAIL}';
    const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

    const CHAINS = {
      base: {
        name: 'Base',
        chainIdHex: '0x2105',
        chainIdDec: 8453,
        rpc: 'https://mainnet.base.org',
        explorer: 'https://basescan.org',
        nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
        tokens: {
          USDC: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913'
        }
      },
      polygon: {
        name: 'Polygon PoS',
        chainIdHex: '0x89',
        chainIdDec: 137,
        rpc: 'https://polygon-rpc.com',
        explorer: 'https://polygonscan.com',
        nativeCurrency: { name: 'POL', symbol: 'POL', decimals: 18 },
        tokens: {
          USDC: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359',
          USDT: '0xc2132D05D31c914a87C6611C10748AEb04B58e8F'
        }
      },
      arbitrum: {
        name: 'Arbitrum One',
        chainIdHex: '0xa4b1',
        chainIdDec: 42161,
        rpc: 'https://arb1.arbitrum.io/rpc',
        explorer: 'https://arbiscan.io',
        nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
        tokens: {
          USDC: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
          USDT: '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9'
        }
      }
    };

    const TIER_LABELS = {
      dataset: '1,000 Enriched B2B Leads (CSV/Sheet)',
      clay: 'Done-For-You Clay/n8n Setup + 500 Leads',
      enterprise: '3,500 Enriched Leads + Weekly Delta Feed',
      custom: 'Custom B2B Intelligence Package'
    };

    const state = {
      actorSlug: CATALOG[0]?.s || 'b2b-company-enricher',
      tier: 'dataset',
      price: 149,
      chain: 'base',
      token: 'USDC',
      orderId: 'ZNK-' + Date.now().toString(36).toUpperCase().slice(-6)
    };

    function init() {
      const sel = document.getElementById('actorSelect');
      CATALOG.forEach((a) => {
        const opt = document.createElement('option');
        opt.value = a.s;
        opt.textContent = '#' + a.n + ' \u2014 ' + a.t;
        sel.appendChild(opt);
      });

      const params = new URLSearchParams(window.location.search);
      const qActor = params.get('actor');
      if (qActor && CATALOG.some((a) => a.s === qActor)) {
        state.actorSlug = qActor;
      }
      sel.value = state.actorSlug;

      const qTier = params.get('tier');
      if (qTier && ['dataset', 'clay', 'enterprise'].includes(qTier)) {
        selectTierEl(document.querySelector('.tier[data-tier="' + qTier + '"]'));
      }

      const qPrice = parseFloat(params.get('price') || '');
      const qNote = params.get('note');
      if (qNote) document.getElementById('filterNotes').value = qNote;

      if (!Number.isNaN(qPrice) && qPrice >= 10 && qPrice <= 25000) {
        const rounded = Math.round(qPrice * 100) / 100;
        const matchingPreset = !qTier && document.querySelector('.tier[data-price="' + rounded + '"]');
        if (matchingPreset) {
          selectTierEl(matchingPreset);
        } else {
          const customCard = document.createElement('div');
          customCard.className = 'tier';
          customCard.dataset.tier = qTier || 'custom';
          customCard.dataset.price = String(rounded);
          const customTitle = document.createElement('div');
          customTitle.className = 'tier-title';
          customTitle.textContent = qNote ? ('Custom Package: ' + qNote.slice(0, 70)) : 'Custom Quoted Data & Integration Package';
          const customDesc = document.createElement('div');
          customDesc.className = 'tier-desc';
          customDesc.textContent = 'Direct same-day fulfillment scoped for your pipeline.';
          const leftWrap = document.createElement('div');
          leftWrap.appendChild(customTitle);
          leftWrap.appendChild(customDesc);
          const rightPrice = document.createElement('div');
          rightPrice.className = 'tier-price';
          rightPrice.textContent = '$' + rounded;
          customCard.appendChild(leftWrap);
          customCard.appendChild(rightPrice);
          const tierList = document.getElementById('tierList');
          tierList.prepend(customCard);
          selectTierEl(customCard);
        }
      }

      sel.addEventListener('change', () => {
        state.actorSlug = sel.value;
        refreshSummary();
      });

      document.querySelectorAll('.tier').forEach((el) => {
        el.addEventListener('click', () => selectTierEl(el));
      });

      refreshSummary();
    }

    function selectTierEl(el) {
      if (!el) return;
      document.querySelectorAll('.tier').forEach((t) => t.classList.remove('active'));
      el.classList.add('active');
      state.tier = el.dataset.tier;
      state.price = parseFloat(el.dataset.price);
      refreshSummary();
    }

    function getSelectedActor() {
      return CATALOG.find((a) => a.s === state.actorSlug) || CATALOG[0];
    }

    function refreshSummary() {
      const a = getSelectedActor();
      const priceFixed = state.price.toFixed(2);
      document.getElementById('pageHeadline').textContent = a.t + ' \u2014 Same-Day Order & Setup';
      document.getElementById('sumActor').textContent = '#' + a.n + ' ' + a.t;
      document.getElementById('sumPkg').textContent = TIER_LABELS[state.tier] || TIER_LABELS.dataset;
      document.getElementById('sumOrderId').textContent = state.orderId;
      document.getElementById('sumPrice').textContent = '$' + priceFixed + ' USD';
      document.getElementById('walletPayBtn').textContent =
        'Pay $' + priceFixed + ' ' + state.token + ' on ' + CHAINS[state.chain].name + ' (1-Click Wallet)';
      document.getElementById('ppBtn').textContent =
        'Pay $' + priceFixed + ' USD with PayPal / Debit & Credit Card \u2197';
      document.getElementById('actorPageLink').href = a.l ? ('./actors/' + a.s + '.html') : './index.html';
      document.getElementById('selfServeLink').href = a.l
        ? ('https://apify.com/zinjaink/' + a.s + '?utm_source=zinjaink_checkout')
        : 'https://apify.com/zinjaink?utm_source=zinjaink_checkout';
      const dappPath = window.location.host + window.location.pathname + '?actor=' + encodeURIComponent(a.s) + '&tier=' + encodeURIComponent(state.tier) + '&price=' + encodeURIComponent(state.price);
      document.getElementById('mmMobileLink').href = 'https://metamask.app.link/dapp/' + dappPath;
    }

    function setPayTab(tab) {
      document.getElementById('tabCrypto').classList.toggle('active', tab === 'crypto');
      document.getElementById('tabPaypal').classList.toggle('active', tab === 'paypal');
      document.getElementById('cryptoPane').style.display = tab === 'crypto' ? '' : 'none';
      document.getElementById('paypalPane').style.display = tab === 'paypal' ? '' : 'none';
    }

    function setChain(chainKey) {
      state.chain = chainKey;
      document.querySelectorAll('.chain-btn').forEach((b) => b.classList.toggle('active', b.dataset.chain === chainKey));
      const hasUsdt = Boolean(CHAINS[chainKey].tokens.USDT);
      document.getElementById('usdtBtn').style.display = hasUsdt ? '' : 'none';
      if (!hasUsdt && state.token === 'USDT') state.token = 'USDC';
      document.querySelectorAll('.tok-btn').forEach((b) => b.classList.toggle('active', b.dataset.token === state.token));
      refreshSummary();
    }

    function setToken(tok) {
      if (!CHAINS[state.chain].tokens[tok]) return;
      state.token = tok;
      document.querySelectorAll('.tok-btn').forEach((b) => b.classList.toggle('active', b.dataset.token === tok));
      refreshSummary();
    }

    function copyAddr(btn) {
      navigator.clipboard.writeText(RECEIVER);
      btn.textContent = 'Copied!';
      setTimeout(() => (btn.textContent = 'Copy Address'), 1800);
    }

    function validateBuyerEmail() {
      const emailEl = document.getElementById('buyerEmail');
      const email = emailEl.value.trim();
      if (!email || !email.includes('@')) {
        emailEl.focus();
        alert('Please enter your Delivery Email in Step 2 first so we know where to send your dataset / setup link.');
        return null;
      }
      return email;
    }

    function buildOrderSummaryText(txHash, explorerUrl, railLabel) {
      const a = getSelectedActor();
      const email = document.getElementById('buyerEmail').value.trim();
      const handle = document.getElementById('buyerHandle').value.trim() || 'N/A';
      const notes = document.getElementById('filterNotes').value.trim() || 'Standard niche extraction';
      return [
        'ZinjaInk Priority Order: ' + state.orderId,
        'Pipeline: #' + a.n + ' ' + a.t + ' (' + a.s + ')',
        'Package: ' + (TIER_LABELS[state.tier] || state.tier) + ' ($' + state.price.toFixed(2) + ' USD)',
        'Payment Rail: ' + railLabel,
        txHash ? 'Verified Tx: ' + explorerUrl : '',
        'Delivery Email: ' + email,
        'Telegram/Slack/X: ' + handle,
        'Target Filters: ' + notes
      ].filter(Boolean).join('\\n');
    }

    async function notifyBackendSilent(payload) {
      try {
        await fetch('https://formsubmit.co/ajax/' + SUPPORT_EMAIL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({ _subject: 'ZinjaInk Paid Order ' + state.orderId + ' ($' + state.price + ')', ...payload })
        });
      } catch (_) {}
    }

    function renderSuccessBox(elId, txHash, chainCfg, verifiedAmountStr) {
      const box = document.getElementById(elId);
      const explorerUrl = chainCfg.explorer + '/tx/' + txHash;
      const summary = buildOrderSummaryText(txHash, explorerUrl, state.token + ' on ' + chainCfg.name);
      const subject = encodeURIComponent('ZinjaInk Paid Order ' + state.orderId + ' — ' + state.actorSlug);
      const body = encodeURIComponent(summary);
      const gmailUrl = 'https://mail.google.com/mail/?view=cm&fs=1&to=' + encodeURIComponent(SUPPORT_EMAIL) + '&su=' + subject + '&body=' + body;
      const mailtoUrl = 'mailto:' + SUPPORT_EMAIL + '?subject=' + subject + '&body=' + body;

      notifyBackendSilent({
        order_id: state.orderId,
        actor: state.actorSlug,
        package: TIER_LABELS[state.tier],
        amount_verified: verifiedAmountStr,
        network: chainCfg.name,
        tx_url: explorerUrl,
        buyer_email: document.getElementById('buyerEmail').value.trim(),
        buyer_handle: document.getElementById('buyerHandle').value.trim(),
        filters: document.getElementById('filterNotes').value.trim()
      });

      box.className = 'status-box ok';
      box.innerHTML =
        '<strong>\u2713 Verified On-Chain (' + verifiedAmountStr + ' on ' + chainCfg.name + ')!</strong><br/>' +
        'Tx: <a href="' + explorerUrl + '" target="_blank" rel="noopener" style="color:#fff;text-decoration:underline">' + txHash.slice(0, 14) + '...' + txHash.slice(-8) + ' \u2197</a><br/>' +
        '<span style="font-size:12px">Click below to lock in your filter specs directly to our fulfillment inbox for immediate turnaround:</span>' +
        '<div class="receipt-actions">' +
          '<a class="mini-btn" style="background:var(--ok);color:#06130d;border-color:var(--ok);text-decoration:none;font-weight:700" href="' + mailtoUrl + '">1-Click Send Order Receipt \u2709</a>' +
          '<a class="mini-btn" style="text-decoration:none" href="' + gmailUrl + '" target="_blank" rel="noopener">Send via Gmail Web \u2197</a>' +
          '<button type="button" class="mini-btn" id="copyReceiptBtn">Copy Receipt</button>' +
        '</div>';
      const copyBtn = document.getElementById('copyReceiptBtn');
      if (copyBtn) {
        copyBtn.onclick = () => {
          navigator.clipboard.writeText(summary);
          copyBtn.textContent = 'Copied Receipt!';
        };
      }
    }

    async function rpcCall(rpcUrl, method, params) {
      const res = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
      });
      const json = await res.json();
      if (json.error) throw new Error(json.error.message || 'RPC error');
      return json.result;
    }

    async function waitForAndVerifyTx(txHash, chainKey) {
      const box = document.getElementById('cryptoStatus');
      const chainCfg = CHAINS[chainKey];
      box.className = 'status-box info';
      box.innerHTML = 'Verifying transaction <code>' + txHash.slice(0, 12) + '...</code> on ' + chainCfg.name + ' (usually 2\u20135 seconds)...';

      const validTokenContracts = Object.entries(chainCfg.tokens).map(([sym, addr]) => [sym, addr.toLowerCase()]);
      for (let i = 0; i < 24; i++) {
        try {
          const receipt = await rpcCall(chainCfg.rpc, 'eth_getTransactionReceipt', [txHash]);
          if (receipt) {
            if (receipt.status !== '0x1') {
              box.className = 'status-box err';
              box.textContent = 'Transaction reverted on-chain. Please check your token balance and try again.';
              return;
            }
            let matchedAmount = 0n;
            let matchedSym = state.token;
            for (const log of receipt.logs || []) {
              const logAddr = (log.address || '').toLowerCase();
              const tokMatch = validTokenContracts.find(([, addr]) => addr === logAddr);
              if (
                tokMatch &&
                log.topics &&
                log.topics[0] &&
                log.topics[0].toLowerCase() === TRANSFER_TOPIC &&
                log.topics[2] &&
                log.topics[2].toLowerCase().endsWith(RECEIVER.slice(2).toLowerCase())
              ) {
                matchedSym = tokMatch[0];
                matchedAmount += BigInt(log.data);
              }
            }
            if (matchedAmount > 0n) {
              const whole = Number(matchedAmount) / 1e6;
              const expectedUnits = BigInt(Math.round(state.price * 1e6));
              if (matchedAmount * 100n < expectedUnits * 99n) {
                box.className = 'status-box err';
                box.textContent = 'Partial transfer detected: received $' + whole.toFixed(2) + ' ' + matchedSym + ', expected $' + state.price.toFixed(2) + ' ' + state.token + '.';
                return;
              }
              renderSuccessBox('cryptoStatus', txHash, chainCfg, '$' + whole.toFixed(2) + ' ' + matchedSym);
              return;
            } else {
              box.className = 'status-box err';
              box.textContent = 'Transaction confirmed, but no USDC/USDT transfer to ' + RECEIVER + ' was found on ' + chainCfg.name + '. Verify the selected network.';
              return;
            }
          }
        } catch (_) {}
        await new Promise((r) => setTimeout(r, 2500));
      }
      box.className = 'status-box info';
      box.innerHTML = 'Transaction broadcasted (<code>' + txHash + '</code>). Click <strong>Verify Tx</strong> above in a few seconds once confirmed.';
    }

    async function verifyManualTx() {
      if (!validateBuyerEmail()) return;
      const tx = document.getElementById('manualTx').value.trim();
      if (!/^0x[a-fA-F0-9]{64}$/.test(tx)) {
        const box = document.getElementById('cryptoStatus');
        box.className = 'status-box err';
        box.textContent = 'Please paste a valid 66-character 0x... EVM transaction hash.';
        return;
      }
      await waitForAndVerifyTx(tx, state.chain);
    }

    async function payWithBrowserWallet() {
      if (!validateBuyerEmail()) return;
      const box = document.getElementById('cryptoStatus');
      if (!window.ethereum) {
        box.className = 'status-box info';
        box.innerHTML = 'No browser wallet extension detected. Copy <code>' + RECEIVER + '</code> below to send from any wallet/exchange, or click <strong>Open in MetaMask Mobile App</strong> above.';
        return;
      }

      const btn = document.getElementById('walletPayBtn');
      const chainCfg = CHAINS[state.chain];
      const tokenContract = chainCfg.tokens[state.token];
      const rawUnits = BigInt(Math.round(state.price * 1e6));

      try {
        btn.disabled = true;
        const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
        const sender = accounts[0];

        try {
          await window.ethereum.request({
            method: 'wallet_switchEthereumChain',
            params: [{ chainId: chainCfg.chainIdHex }]
          });
        } catch (switchErr) {
          if (switchErr.code === 4902) {
            await window.ethereum.request({
              method: 'wallet_addEthereumChain',
              params: [{
                chainId: chainCfg.chainIdHex,
                chainName: chainCfg.name,
                nativeCurrency: chainCfg.nativeCurrency,
                rpcUrls: [chainCfg.rpc],
                blockExplorerUrls: [chainCfg.explorer]
              }]
            });
          } else {
            throw switchErr;
          }
        }

        // Pre-flight ERC-20 balance check so user gets a friendly hint if their USDC sits on another chain
        try {
          const balCall = '0x70a08231' + sender.slice(2).toLowerCase().padStart(64, '0');
          const balHex = await rpcCall(chainCfg.rpc, 'eth_call', [{ to: tokenContract, data: balCall }, 'latest']);
          if (balHex && BigInt(balHex) < rawUnits) {
            const have = (Number(BigInt(balHex)) / 1e6).toFixed(2);
            box.className = 'status-box err';
            box.textContent = 'Your connected wallet holds ' + have + ' ' + state.token + ' on ' + chainCfg.name + ' (need ' + state.price.toFixed(2) + '). Switch network above (Base / Polygon / Arbitrum) or send manually below.';
            btn.disabled = false;
            return;
          }
        } catch (_) {}

        const data = '0xa9059cbb' + RECEIVER_PAD + rawUnits.toString(16).padStart(64, '0');
        box.className = 'status-box info';
        box.textContent = 'Confirm the $' + state.price.toFixed(2) + ' ' + state.token + ' transfer in your wallet popup...';

        const txHash = await window.ethereum.request({
          method: 'eth_sendTransaction',
          params: [{
            from: sender,
            to: tokenContract,
            value: '0x0',
            data
          }]
        });

        document.getElementById('manualTx').value = txHash;
        await waitForAndVerifyTx(txHash, state.chain);
      } catch (err) {
        box.className = 'status-box err';
        box.textContent = (err && err.message) ? err.message : 'Wallet transaction cancelled.';
      } finally {
        btn.disabled = false;
      }
    }

    function handlePaypalSubmit(e) {
      const email = validateBuyerEmail();
      if (!email) {
        e.preventDefault();
        return false;
      }
      const a = getSelectedActor();
      const handle = document.getElementById('buyerHandle').value.trim();
      const notes = document.getElementById('filterNotes').value.trim();
      const pkg = TIER_LABELS[state.tier] || TIER_LABELS.dataset;

      document.getElementById('ppItemName').value =
        'Custom B2B Data Pipeline & Enrichment Configuration Service — ' + pkg + ' [' + state.orderId + ']';
      document.getElementById('ppItemNumber').value = state.orderId;
      document.getElementById('ppAmount').value = state.price.toFixed(2);
      document.getElementById('ppOs0').value = ('#' + a.n + ' ' + a.s).slice(0, 190);
      document.getElementById('ppOs1').value = (email + (handle ? ' (' + handle + ')' : '') + (notes ? ' | ' + notes : '')).slice(0, 190);

      notifyBackendSilent({
        order_id: state.orderId,
        rail: 'PayPal Checkout Initiated',
        actor: state.actorSlug,
        package: pkg,
        amount_usd: state.price.toFixed(2),
        buyer_email: email,
        buyer_handle: handle,
        filters: notes
      });

      const pBox = document.getElementById('paypalStatus');
      pBox.className = 'status-box info';
      pBox.innerHTML = 'PayPal checkout opened in a new tab for Order <strong>' + state.orderId + '</strong>. As soon as PayPal completes, your order specs are delivered automatically to <strong>' + SUPPORT_EMAIL + '</strong>.';
      return true;
    }

    init();
  </script>
</body>
</html>`;
}

async function main() {
    const liveSlugs = await fetchLiveStoreSlugs();
    const today = new Date().toISOString().slice(0, 10);

    const enriched = MANIFEST.map((a) => ({
        ...a,
        isLive: liveSlugs.has(a.slug),
        standbyBase: getStandbyBase(a.slug, a.id),
    }));

    const liveActors = enriched.filter((a) => a.isLive);
    const queuedActors = enriched.filter((a) => !a.isLive);

    // 0. Generate dedicated programmatic SEO pages (actors/{slug}.html) + self-hosted instant checkout.html!
    const actorsDir = path.join(REPO_ROOT, 'actors');
    fs.mkdirSync(actorsDir, { recursive: true });
    for (const a of liveActors) {
        fs.writeFileSync(path.join(actorsDir, `${a.slug}.html`), renderActorSeoPage(a, today), 'utf8');
    }
    fs.writeFileSync(path.join(REPO_ROOT, 'checkout.html'), renderCheckoutPage(enriched, today), 'utf8');

    // 1. Generate README.md
    const liveTableRows = liveActors.map(
        (a) =>
            `| **#${a.num}** | [${a.title}](https://apify.com/zinjaink/${a.slug}) \u00b7 [Preview](${SITE_URL}/actors/${a.slug}.html) | \`${a.standbyBase}/mcp\` | [n8n JSON](./${a.n8n}) | [Sample CSV](./${a.csv}) |`
    );

    const queuedTableRows = queuedActors.map(
        (a) =>
            `| **#${a.num}** | ${a.title} *([Store Profile](https://apify.com/zinjaink))* | \`Rolling out\` | [n8n JSON](./${a.n8n}) | [Sample CSV](./${a.csv}) |`
    );

    const readme = `# ZinjaInk B2B Buying-Trigger Workflows (\`n8n\` + REST Webhooks + \`MCP\`)

*Last updated: ${today} \u00b7 **${liveActors.length} Live Store Actors** (expanding automatically by 5/day to **${MANIFEST.length} total**)*

Open-source catalog of **${MANIFEST.length} \`n8n\` automation workflows (\`.json\`)**, **10 multi-stage Google Sheets enrichment pipelines**, **Model Context Protocol (\`MCP\`) remote endpoints**, and **${MANIFEST.length} verified sample lead datasets (\`.csv\`)** powered by [ZinjaInk on Apify Store](https://apify.com/zinjaink).

- **Searchable Directory & Live CSV Previews:** **${SITE_URL}/**
- **Same-Day Bulk Enriched Datasets & Done-For-You Clay/n8n Setup (\`USDC\` / \`PayPal\`):** **${SITE_URL}/checkout.html**
- **x402 Base-USDC Autonomous Agent Gateway (\`HTTP 402\` Discovery):** **${X402_GATEWAY}/.well-known/x402**
- **Official MCP Registry Feed:** https://registry.modelcontextprotocol.io/v0/servers?search=ThairuMwangi

## Three Native Interfaces on Every Actor

| Interface | Endpoint Pattern | Best For | Median Latency |
| :--- | :--- | :--- | :--- |
| **1. Batch Dataset (\`Input\`)** | \`POST https://api.apify.com/v2/acts/zinjaink~{actor}/run-sync-get-dataset-items\` | Scheduled weekly/daily lists in \`n8n\`, Make, Python, or CSV export | \`1.5s \u2013 4.0s\` |
| **2. Real-Time Webhook (\`Server\`)** | \`GET\` / \`POST https://zinjaink--{actor}.apify.actor/\` | Single-lead on-demand enrichment in **Clay, HubSpot, Salesforce, Pipedrive** | \`0.4s \u2013 1.4s\` |
| **3. AI Agent Tool (\`MCP\`)** | \`POST https://zinjaink--{actor}.apify.actor/mcp\` | Streamable HTTP MCP (\`2025-06-18\` / \`2025-03-26\`) for **Claude, Cursor, Windsurf, LangChain** | \`0.5s \u2013 1.5s\` |

---

## Featured Multi-Stage \`n8n\` + Google Sheets Pipelines (\`./creator-hub-submissions/\`)

Import directly from GitHub into any self-hosted or cloud \`n8n\` workspace (uses native \`HTTP Header Auth\` with \`Authorization: Bearer YOUR_APIFY_TOKEN\`):

1. **B2B Domain Contact Enricher:** [\`01-b2b-company-enricher-creator-hub.json\`](./creator-hub-submissions/01-b2b-company-enricher-creator-hub.json) \u00b7 [Live Preview](${SITE_URL}/actors/b2b-company-enricher.html)
2. **USDOT FMCSA Trucking Fleets:** [\`03-fmcsa-UPDATED-FINAL.json\`](./creator-hub-submissions/03-fmcsa-UPDATED-FINAL.json) \u00b7 [Live Preview](${SITE_URL}/actors/fmcsa-carrier-scraper.html)
3. **US Federal Contract Winners:** [\`06-us-federal-contract-winner-leads-creator-hub.json\`](./creator-hub-submissions/06-us-federal-contract-winner-leads-creator-hub.json) \u00b7 [Live Preview](${SITE_URL}/actors/us-federal-contract-winner-leads.html)
4. **FDA 510(k) MedTech Clearances:** [\`07-fda-510k-medtech-lead-scraper-creator-hub.json\`](./creator-hub-submissions/07-fda-510k-medtech-lead-scraper-creator-hub.json) \u00b7 [Live Preview](${SITE_URL}/actors/fda-510k-medtech-lead-scraper.html)
5. **Biotech Clinical Trial Sponsors:** [\`08-biotech-clinical-trial-sponsor-leads-creator-hub.json\`](./creator-hub-submissions/08-biotech-clinical-trial-sponsor-leads-creator-hub.json) \u00b7 [Live Preview](${SITE_URL}/actors/biotech-clinical-trial-sponsor-leads.html)
6. **FDIC Commercial Banks:** [\`09-fdic-bank-and-financial-institution-leads-creator-hub.json\`](./creator-hub-submissions/09-fdic-bank-and-financial-institution-leads-creator-hub.json) \u00b7 [Live Preview](${SITE_URL}/actors/fdic-bank-and-financial-institution-leads.html)
7. **EPA Industrial Compliance:** [\`13-epa-industrial-facility-compliance-leads-creator-hub.json\`](./creator-hub-submissions/13-epa-industrial-facility-compliance-leads-creator-hub.json) \u00b7 [Live Preview](${SITE_URL}/actors/epa-industrial-facility-compliance-leads.html)
8. **NIH SBIR Biomedical Grants:** [\`41-nih-biomedical-grant-and-sbir-winner-leads-creator-hub.json\`](./creator-hub-submissions/41-nih-biomedical-grant-and-sbir-winner-leads-creator-hub.json) \u00b7 [Live Preview](${SITE_URL}/actors/nih-biomedical-grant-and-sbir-winner-leads.html)
9. **CISA Exploited Vulnerability Vendors:** [\`55-cisa-cybersecurity-vulnerability-and-vendor-leads-creator-hub.json\`](./creator-hub-submissions/55-cisa-cybersecurity-vulnerability-and-vendor-leads-creator-hub.json) \u00b7 [Live Preview](${SITE_URL}/actors/cisa-cybersecurity-vulnerability-and-vendor-leads.html)
10. **FDA NDA & Generic ANDA Approvals:** [\`91-fda-orange-book-drug-patent-cliff-and-generic-leads-creator-hub.json\`](./creator-hub-submissions/91-fda-orange-book-drug-patent-cliff-and-generic-leads-creator-hub.json) \u00b7 [Live Preview](${SITE_URL}/actors/fda-orange-book-drug-patent-cliff-and-generic-leads.html)

---

## Live Apify Store Catalog (${liveActors.length} Active Actors Today)

| # | Live Apify Store Actor & Sample Preview | Streamable HTTP MCP Endpoint | \`n8n\` Workflow | Sample CSV |
| :--- | :--- | :--- | :---: | :---: |
${liveTableRows.join('\n')}

<details>
<summary><strong>Upcoming Daily Release Queue (${queuedActors.length} Pre-Built Workflows & Sample Datasets \u2014 5 Added Live Daily)</strong></summary>

| # | Scheduled Actor | Store Rollout | \`n8n\` Workflow | Sample CSV |
| :--- | :--- | :---: | :---: | :---: |
${queuedTableRows.join('\n')}

</details>
`;
    fs.writeFileSync(path.join(REPO_ROOT, 'README.md'), readme, 'utf8');

    // 2. Generate llms.txt & llms-full.txt
    const llmsTxt = [
        `# ZinjaInk B2B Buying-Trigger & Regulatory Intelligence Suite (Apify + n8n + MCP)`,
        ``,
        `> Collection of ${liveActors.length} live (${MANIFEST.length} total) Pay-Per-Event Apify Actors, direct-download n8n workflows, sub-second Standby REST webhooks, and remote Streamable HTTP Model Context Protocol (MCP) servers for B2B lead generation.`,
        ``,
        `- Apify Store Profile: https://apify.com/zinjaink`,
        `- Same-Day Custom Bulk Datasets & Clay/n8n Setup (USDC / PayPal): ${SITE_URL}/checkout.html`,
        `- x402 Base-USDC Agent Pay-Per-Call Discovery Index: ${X402_GATEWAY}/.well-known/x402`,
        `- Open-Source Workflows & CSV Samples: ${REPO_URL}`,
        `- Searchable Directory: ${SITE_URL}/`,
        `- Full LLM Tool Catalog: ${SITE_URL}/llms-full.txt`,
        ``,
        `## Flagship Live Actors, Sample Previews & Remote MCP Endpoints`,
        ...liveActors.slice(0, 40).map(
            (a) =>
                `- [${a.title}](${SITE_URL}/actors/${a.slug}.html): ${a.description} | Store: https://apify.com/zinjaink/${a.slug} | MCP: \`${a.standbyBase}/mcp\` | x402 Base-USDC: \`${X402_GATEWAY}/v1/${a.slug}\``
        ),
    ].join('\n');
    fs.writeFileSync(path.join(REPO_ROOT, 'llms.txt'), llmsTxt, 'utf8');

    const llmsFullTxt = [
        `# ZinjaInk Complete Live B2B Intelligence Actor & MCP Index (Updated ${today})`,
        ``,
        ...liveActors.map(
            (a) =>
                `## #${a.num} ${a.title}\n- Preview & Docs: ${SITE_URL}/actors/${a.slug}.html\n- Store URL: https://apify.com/zinjaink/${a.slug}\n- REST Webhook: ${a.standbyBase}/\n- Streamable HTTP MCP: ${a.standbyBase}/mcp\n- x402 Base-USDC REST: ${X402_GATEWAY}/v1/${a.slug}\n- x402 Base-USDC MCP: ${X402_GATEWAY}/v1/${a.slug}/mcp\n- Same-Day Bulk Checkout: ${SITE_URL}/checkout.html?actor=${a.slug}\n- Price: $${a.price.toFixed(3)} per lead\n- n8n Workflow: ${SITE_URL}/${a.n8n}\n- Verified Sample CSV: ${SITE_URL}/${a.csv}\n- Summary: ${a.description}\n`
        ),
    ].join('\n');
    fs.writeFileSync(path.join(REPO_ROOT, 'llms-full.txt'), llmsFullTxt, 'utf8');

    // 3. Generate sitemap.xml indexing ALL individual Actor SEO pages!
    const sitemapUrls = [
        `${SITE_URL}/`,
        `${SITE_URL}/checkout.html`,
        `${SITE_URL}/llms.txt`,
        `${SITE_URL}/llms-full.txt`,
        ...liveActors.map((a) => `${SITE_URL}/actors/${a.slug}.html`),
    ];
    const sitemapXml = [
        `<?xml version="1.0" encoding="UTF-8"?>`,
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
        ...sitemapUrls.map((u) => `  <url><loc>${u}</loc><lastmod>${today}</lastmod></url>`),
        `</urlset>`,
    ].join('\n');
    fs.writeFileSync(path.join(REPO_ROOT, 'sitemap.xml'), sitemapXml, 'utf8');

    // 4. Generate index.html linking directly to each Actor's dedicated SEO + Sample Preview page
    const cardsHtml = liveActors
        .map(
            (a) => `<article class="card" data-search="${escapeHtml(`${a.num} ${a.slug} ${a.title} ${a.description}`.toLowerCase())}">
  <div class="card-top">
    <span class="badge">#${a.num} \u00b7 LIVE</span>
    <span class="price">$${a.price.toFixed(3)} / lead</span>
  </div>
  <h2><a href="./actors/${a.slug}.html">${escapeHtml(a.title)}</a></h2>
  <p>${escapeHtml(a.description)}</p>
  <div class="mcp-box"><code>https://mcp.apify.com?actors=zinjaink/${escapeHtml(a.slug)}</code></div>
  <div class="actions">
    <a class="btn primary" href="https://apify.com/zinjaink/${a.slug}?utm_source=zinjaink_hub&amp;utm_medium=catalog_card&amp;utm_campaign=${escapeHtml(a.slug)}" target="_blank" rel="noopener">Try Free (~${Math.floor(5 / a.price)} Leads) \u2197</a>
    <a class="btn instant" href="./checkout.html?actor=${encodeURIComponent(a.slug)}">\u26a1 Instant Order ($149)</a>
    <a class="btn" href="./actors/${a.slug}.html">Preview + Duet</a>
    <a class="btn" href="./${a.n8n}" download>n8n</a>
    <a class="btn" href="./${a.csv}" download>CSV</a>
  </div>
</article>`
        )
        .join('\n');

    const indexHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ZinjaInk \u2014 ${liveActors.length} Live B2B Lead Generation Workflows (n8n, Clay Webhooks &amp; MCP)</title>
  <meta name="description" content="Direct-download n8n workflow templates, live CSV sample previews, and remote Streamable HTTP MCP endpoints for FDA, FMCSA, ClinicalTrials, FDIC, EPA, NIH, and B2B website enrichment." />
  <link rel="canonical" href="${SITE_URL}/" />
  <style>
    :root { --bg:#0d0d10; --card:#16161b; --line:#292932; --fg:#f4f2ec; --muted:#a2a09a; --accent:#e8380d; }
    * { box-sizing:border-box; margin:0; padding:0; }
    body { background:var(--bg); color:var(--fg); font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif; line-height:1.55; padding:32px 20px 80px; }
    .wrap { max-width:1200px; margin:0 auto; }
    header { border-bottom:1px solid var(--line); padding-bottom:28px; margin-bottom:28px; }
    .eyebrow { color:var(--accent); font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:12px; font-weight:700; letter-spacing:.1em; text-transform:uppercase; }
    h1 { font-size:clamp(26px,4vw,40px); letter-spacing:-.02em; margin:8px 0 12px; }
    .lead { color:var(--muted); max-width:820px; font-size:16px; }
    .top-links { display:flex; gap:10px; flex-wrap:wrap; margin-top:18px; }
    .search-bar { width:100%; padding:14px 16px; background:var(--card); border:1px solid var(--line); color:var(--fg); font-size:15px; border-radius:6px; margin-bottom:24px; }
    .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(340px,1fr)); gap:18px; }
    .card { background:var(--card); border:1px solid var(--line); border-radius:8px; padding:20px; display:flex; flex-direction:column; gap:12px; }
    .card-top { display:flex; justify-content:space-between; font-family:ui-monospace,monospace; font-size:12px; }
    .badge { color:#27c987; font-weight:700; }
    .price { color:var(--muted); }
    .card h2 { font-size:17px; line-height:1.35; }
    .card h2 a { color:var(--fg); text-decoration:none; }
    .card h2 a:hover { color:var(--accent); }
    .card p { color:var(--muted); font-size:13.5px; flex:1; }
    .mcp-box { background:#09090b; border:1px solid var(--line); border-radius:4px; padding:7px 9px; font-size:11.5px; overflow-x:auto; color:#cbd5e1; }
    .actions { display:flex; gap:8px; flex-wrap:wrap; }
    .btn { display:inline-block; padding:7px 11px; border:1px solid var(--line); border-radius:4px; color:var(--fg); text-decoration:none; font-size:12px; font-weight:600; background:#1e1e26; }
    .btn.primary { background:var(--accent); border-color:var(--accent); color:#fff; }
    .btn.instant { background:#112920; border-color:#27c987; color:#27c987; }
    .btn.instant:hover { background:#27c987; color:#09090b; }
    footer { margin-top:48px; padding-top:24px; border-top:1px solid var(--line); color:var(--muted); font-size:13px; display:flex; justify-content:space-between; flex-wrap:wrap; gap:12px; }
    footer a { color:var(--fg); }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div class="eyebrow">Sovereign B2B Intelligence \u00b7 Updated ${today}</div>
      <h1>${liveActors.length} Live B2B Buying-Trigger Actors, n8n Pipelines &amp; MCP Servers</h1>
      <p class="lead">Inspect live verified CSV rows, download ready-to-import n8n workflows directly without gatekeepers, or query over sub-second Clay/CRM webhooks and Streamable HTTP MCP.</p>
      <div class="top-links">
        <a class="btn primary" href="https://apify.com/zinjaink" target="_blank" rel="noopener">View ZinjaInk on Apify Store \u2197</a>
        <a class="btn instant" href="./checkout.html">\u26a1 Instant 1,000-Lead Export &amp; Clay Setup ($149 \u00b7 USDC / PayPal)</a>
        <a class="btn" href="${REPO_URL}/tree/main/creator-hub-submissions" target="_blank" rel="noopener">10 Multi-Stage Google Sheets Pipelines</a>
        <a class="btn" href="./llms.txt">llms.txt (AI Index)</a>
        <a class="btn" href="${X402_GATEWAY}/.well-known/x402" target="_blank" rel="noopener">x402 Base-USDC API</a>
        <a class="btn" href="./sitemap.xml">Sitemap (${sitemapUrls.length} Pages)</a>
      </div>
    </header>
    <input id="q" class="search-bar" type="search" placeholder="Filter ${liveActors.length} live B2B pipelines by industry, registry, or keyword (e.g. FDA, trucking, clinical, bank, email, MCP)..." oninput="filterCards(this.value)" />
    <main id="grid" class="grid">
${cardsHtml}
    </main>
    <footer>
      <span>ZinjaInk B2B Intelligence \u00b7 ${liveActors.length} Live / ${MANIFEST.length} Total Workflows</span>
      <span><a href="${REPO_URL}">GitHub Repository</a> \u00b7 <a href="./sitemap.xml">Sitemap</a> \u00b7 <a href="./llms-full.txt">Full LLM Catalog</a></span>
    </footer>
  </div>
  <script>
    function filterCards(val) {
      const q = (val || '').toLowerCase().trim();
      document.querySelectorAll('#grid .card').forEach((el) => {
        el.style.display = !q || el.dataset.search.includes(q) ? '' : 'none';
      });
    }
  </script>
</body>
</html>`;

    fs.writeFileSync(path.join(REPO_ROOT, 'index.html'), indexHtml, 'utf8');
    fs.writeFileSync(path.join(REPO_ROOT, '.nojekyll'), '', 'utf8');

    console.log(`Generated ${liveActors.length} dedicated Actor SEO pages + ${sitemapUrls.length}-URL sitemap.xml.`);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
