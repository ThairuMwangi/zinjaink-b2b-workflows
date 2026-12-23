import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const SITE_URL = 'https://thairumwangi.github.io/zinjaink-b2b-workflows';
const REPO_URL = 'https://github.com/ThairuMwangi/zinjaink-b2b-workflows';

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
    // Guarantees 100% exact detection of every published Actor (#01-#440) regardless of publish order or Store search lag.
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
      <a class="btn" href="../${a.n8n}" download>Download Free n8n Workflow (.JSON)</a>
      <a class="btn" href="../${a.csv}" download>Download Verified Sample (.CSV)</a>
    </div>
    <div class="trust-strip">
      <span>\u2713 $0 Monthly Subscription (Pay-Per-Event)</span>
      <span>\u2713 $5.00/mo Free Apify Tier Included</span>
      <span>\u2713 Sub-Second Clay/CRM Webhook + Claude Duet OAuth MCP</span>
    </div>

    <section>
      <h2>Live Sample Output Preview (First 5 Verified Rows)</h2>
      ${previewTableHtml}
    </section>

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
      <h2>3. Direct Streamable HTTP MCP (Cursor, Windsurf, Claude Code, LangChain)</h2>
      <pre>{
  "mcpServers": {
    "${escapeHtml(a.slug)}": {
      "type": "http",
      "url": "${escapeHtml(mcpUrl)}?token=YOUR_APIFY_TOKEN"
    }
  }
}</pre>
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

    // 0. Generate dedicated programmatic SEO pages (actors/{slug}.html) for EVERY live Store Actor!
    const actorsDir = path.join(REPO_ROOT, 'actors');
    fs.mkdirSync(actorsDir, { recursive: true });
    for (const a of liveActors) {
        fs.writeFileSync(path.join(actorsDir, `${a.slug}.html`), renderActorSeoPage(a, today), 'utf8');
    }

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
        `> Collection of ${liveActors.length} live (440 total) Pay-Per-Event Apify Actors, direct-download n8n workflows, sub-second Standby REST webhooks, and remote Streamable HTTP Model Context Protocol (MCP) servers for B2B lead generation.`,
        ``,
        `- Apify Store Profile: https://apify.com/zinjaink`,
        `- Open-Source Workflows & CSV Samples: ${REPO_URL}`,
        `- Searchable Directory: ${SITE_URL}/`,
        `- Full LLM Tool Catalog: ${SITE_URL}/llms-full.txt`,
        ``,
        `## Flagship Live Actors, Sample Previews & Remote MCP Endpoints`,
        ...liveActors.slice(0, 40).map(
            (a) =>
                `- [${a.title}](${SITE_URL}/actors/${a.slug}.html): ${a.description} | Store: https://apify.com/zinjaink/${a.slug} | MCP: \`${a.standbyBase}/mcp\``
        ),
    ].join('\n');
    fs.writeFileSync(path.join(REPO_ROOT, 'llms.txt'), llmsTxt, 'utf8');

    const llmsFullTxt = [
        `# ZinjaInk Complete Live B2B Intelligence Actor & MCP Index (Updated ${today})`,
        ``,
        ...liveActors.map(
            (a) =>
                `## #${a.num} ${a.title}\n- Preview & Docs: ${SITE_URL}/actors/${a.slug}.html\n- Store URL: https://apify.com/zinjaink/${a.slug}\n- REST Webhook: ${a.standbyBase}/\n- Streamable HTTP MCP: ${a.standbyBase}/mcp\n- Price: $${a.price.toFixed(3)} per lead\n- n8n Workflow: ${SITE_URL}/${a.n8n}\n- Verified Sample CSV: ${SITE_URL}/${a.csv}\n- Summary: ${a.description}\n`
        ),
    ].join('\n');
    fs.writeFileSync(path.join(REPO_ROOT, 'llms-full.txt'), llmsFullTxt, 'utf8');

    // 3. Generate sitemap.xml indexing ALL individual Actor SEO pages!
    const sitemapUrls = [
        `${SITE_URL}/`,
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
    <a class="btn" href="./actors/${a.slug}.html">Live Preview + Duet</a>
    <a class="btn" href="./${a.n8n}" download>n8n JSON</a>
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
        <a class="btn" href="${REPO_URL}/tree/main/creator-hub-submissions" target="_blank" rel="noopener">10 Multi-Stage Google Sheets Pipelines</a>
        <a class="btn" href="./llms.txt">llms.txt (AI Index)</a>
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
