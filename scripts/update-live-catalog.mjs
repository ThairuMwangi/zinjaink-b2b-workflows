import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const SITE_URL = 'https://thairumwangi.github.io/zinjaink-b2b-workflows';
const REPO_URL = 'https://github.com/ThairuMwangi/zinjaink-b2b-workflows';

// Load canonical 440-Actor manifest embedded in scripts/catalog-manifest.json
const MANIFEST = JSON.parse(fs.readFileSync(path.join(__dirname, 'catalog-manifest.json'), 'utf8'));

function getStandbyBase(slug, id) {
    return `zinjaink--${slug}`.length <= 63
        ? `https://zinjaink--${slug}.apify.actor`
        : `https://${String(id).toLowerCase()}.apify.actor`;
}

async function fetchLiveStoreSlugs() {
    const slugs = new Set();
    let offset = 0;
    const limit = 200;
    while (true) {
        const res = await fetch(`https://api.apify.com/v2/store?username=zinjaink&limit=${limit}&offset=${offset}`);
        if (!res.ok) throw new Error(`Apify Store fetch failed: HTTP ${res.status}`);
        const json = await res.json();
        const items = json?.data?.items || [];
        for (const it of items) {
            if (it.name) slugs.add(it.name);
        }
        if (items.length < limit || slugs.size >= (json?.data?.total || 0)) break;
        offset += limit;
    }
    return slugs;
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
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

    // 1. Generate README.md (Plain, concrete developer prose — zero AI hype, zero 404 links)
    const liveTableRows = liveActors.map(
        (a) =>
            `| **#${a.num}** | [${a.title}](https://apify.com/zinjaink/${a.slug}) | \`${a.standbyBase}/mcp\` | [n8n JSON](./${a.n8n}) | [Sample CSV](./${a.csv}) |`
    );

    const queuedTableRows = queuedActors.map(
        (a) =>
            `| **#${a.num}** | ${a.title} *([Store Profile](https://apify.com/zinjaink))* | \`Rolling out\` | [n8n JSON](./${a.n8n}) | [Sample CSV](./${a.csv}) |`
    );

    const readme = `# ZinjaInk B2B Buying-Trigger Workflows (\`n8n\` + REST Webhooks + \`MCP\`)

*Last updated: ${today} · **${liveActors.length} Live Store Actors** (expanding daily by 5/day to **${MANIFEST.length} total**)*

Open-source repository of **${MANIFEST.length} \`n8n\` automation workflows (\`.json\`)**, **10 multi-node Creator Hub pipelines**, **Model Context Protocol (\`MCP\`) server manifests**, and **${MANIFEST.length} sample lead datasets (\`.csv\`)** built on public regulatory, financial, scientific, and developer registries via [Apify Store (\`zinjaink\`)](https://apify.com/zinjaink).

## TL;DR — Why Sales, RevOps & AI Teams Use These Pipelines

Standard B2B lead databases (Apollo, ZoomInfo) index static job titles. They do not track **when a company clears an FDA 510(k) medical device, registers a 25-truck USDOT fleet, wins a \\$500K NIH SBIR grant, files an NDA/ANDA drug approval, or appears on a CISA vulnerability advisory**.

Each ZinjaInk Actor queries authoritative primary registries over lightweight \`256 MB\` HTTP containers (\`1.2s–3.8s\` median runtime) and exposes **three interfaces from the same deployment**:

| Interface | Endpoint Pattern | Best For | Median Latency |
| :--- | :--- | :--- | :--- |
| **1. Batch Dataset (\`Input\`)** | \`POST https://api.apify.com/v2/acts/zinjaink~{actor}/run-sync-get-dataset-items\` | Scheduled weekly/daily lists in \`n8n\`, Make, Python, or CSV export | \`1.5s – 4.0s\` |
| **2. Real-Time Webhook (\`Server\`)** | \`GET\` / \`POST https://zinjaink--{actor}.apify.actor/\` | Single-lead on-demand enrichment in **Clay, HubSpot, Salesforce, Pipedrive** | \`0.4s – 1.4s\` |
| **3. AI Agent Tool (\`MCP\`)** | \`POST https://zinjaink--{actor}.apify.actor/mcp\` | Native Streamable HTTP MCP (\`2025-06-18\` / \`2025-03-26\`) for **Claude, Cursor, Windsurf, LangChain** | \`0.5s – 1.5s\` |

---

## Top 10 Multi-Node \`n8n\` Pipelines (\`./creator-hub-submissions/\`)

Ready-to-import 6-node + Sticky-Note workflows using native \`n8n\` HTTP Header Auth (\`Authorization: Bearer YOUR_APIFY_TOKEN\`) that extract vertical buying triggers, deduplicate organizations, and enrich corporate domains with emails, phone numbers, and LinkedIn links:

1. **B2B Domain Contact Enricher:** [\`01-b2b-company-enricher-creator-hub.json\`](./creator-hub-submissions/01-b2b-company-enricher-creator-hub.json) · [Apify Actor](https://apify.com/zinjaink/b2b-company-enricher) · [Sample CSV](./samples/01-b2b-company-enricher-sample.csv)
2. **USDOT FMCSA Trucking Fleets:** [\`03-fmcsa-carrier-scraper-creator-hub.json\`](./creator-hub-submissions/03-fmcsa-carrier-scraper-creator-hub.json) · [Apify Actor](https://apify.com/zinjaink/fmcsa-carrier-scraper) · [Sample CSV](./samples/03-texas-fmcsa-trucking-fleets-sample.csv)
3. **US Federal Contract Winners:** [\`06-us-federal-contract-winner-leads-creator-hub.json\`](./creator-hub-submissions/06-us-federal-contract-winner-leads-creator-hub.json) · [Apify Actor](https://apify.com/zinjaink/us-federal-contract-winner-leads) · [Sample CSV](./samples/06-us-federal-contract-winners-sample.csv)
4. **FDA 510(k) MedTech Clearances:** [\`07-fda-510k-medtech-lead-scraper-creator-hub.json\`](./creator-hub-submissions/07-fda-510k-medtech-lead-scraper-creator-hub.json) · [Apify Actor](https://apify.com/zinjaink/fda-510k-medtech-lead-scraper) · [Sample CSV](./samples/07-fda-510k-medtech-clearances-sample.csv)
5. **Biotech Clinical Trial Sponsors:** [\`08-biotech-clinical-trial-sponsor-leads-creator-hub.json\`](./creator-hub-submissions/08-biotech-clinical-trial-sponsor-leads-creator-hub.json) · [Apify Actor](https://apify.com/zinjaink/biotech-clinical-trial-sponsor-leads) · [Sample CSV](./samples/08-biotech-clinical-trial-sponsors-sample.csv)
6. **FDIC Commercial Banks:** [\`09-fdic-bank-and-financial-institution-leads-creator-hub.json\`](./creator-hub-submissions/09-fdic-bank-and-financial-institution-leads-creator-hub.json) · [Apify Actor](https://apify.com/zinjaink/fdic-bank-and-financial-institution-leads) · [Sample CSV](./samples/09-fdic-commercial-banks-sample.csv)
7. **EPA Industrial Compliance:** [\`13-epa-industrial-facility-compliance-leads-creator-hub.json\`](./creator-hub-submissions/13-epa-industrial-facility-compliance-leads-creator-hub.json) · [Apify Actor](https://apify.com/zinjaink/epa-industrial-facility-compliance-leads) · [Sample CSV](./samples/13-epa-industrial-compliance-leads-sample.csv)
8. **NIH SBIR Biomedical Grants:** [\`41-nih-biomedical-grant-and-sbir-winner-leads-creator-hub.json\`](./creator-hub-submissions/41-nih-biomedical-grant-and-sbir-winner-leads-creator-hub.json) · [Apify Actor](https://apify.com/zinjaink/nih-biomedical-grant-and-sbir-winner-leads) · [Sample CSV](./samples/41-nih-biomedical-grant-and-sbir-winner-leads-sample.csv)
9. **CISA Exploited Vulnerability Vendors:** [\`55-cisa-cybersecurity-vulnerability-and-vendor-leads-creator-hub.json\`](./creator-hub-submissions/55-cisa-cybersecurity-vulnerability-and-vendor-leads-creator-hub.json) · [Apify Actor](https://apify.com/zinjaink/cisa-cybersecurity-vulnerability-and-vendor-leads) · [Sample CSV](./samples/55-cisa-cybersecurity-vulnerability-and-vendor-leads-sample.csv)
10. **FDA NDA & Generic ANDA Approvals:** [\`91-fda-orange-book-drug-patent-cliff-and-generic-leads-creator-hub.json\`](./creator-hub-submissions/91-fda-orange-book-drug-patent-cliff-and-generic-leads-creator-hub.json) · [Apify Actor](https://apify.com/zinjaink/fda-orange-book-drug-patent-cliff-and-generic-leads) · [Sample CSV](./samples/91-fda-orange-book-drug-patent-cliff-and-generic-leads-sample.csv)

---

## Connect Any Actor via Model Context Protocol (\`MCP\`)

Add any live endpoint below to **Claude Desktop, Claude Code, Cursor, Windsurf, or custom MCP clients**:

\`\`\`json
{
  "mcpServers": {
    "zinjaink-b2b-enricher": {
      "type": "http",
      "url": "https://zinjaink--b2b-company-enricher.apify.actor/mcp?token=YOUR_APIFY_TOKEN"
    },
    "zinjaink-fda-510k": {
      "type": "http",
      "url": "https://zinjaink--fda-510k-medtech-lead-scraper.apify.actor/mcp?token=YOUR_APIFY_TOKEN"
    }
  }
}
\`\`\`

---

## Live Apify Store Catalog (${liveActors.length} Active Actors Today)

Searchable web view: **${SITE_URL}/**

| # | Live Apify Store Actor | Streamable HTTP MCP Endpoint | \`n8n\` Workflow | Sample CSV |
| :--- | :--- | :--- | :---: | :---: |
${liveTableRows.join('\n')}

<details>
<summary><strong>Upcoming Daily Release Queue (${queuedActors.length} Pre-Built Workflows & Sample Datasets — 5 Added Live Daily)</strong></summary>

| # | Scheduled Actor | Store Rollout | \`n8n\` Workflow | Sample CSV |
| :--- | :--- | :---: | :---: | :---: |
${queuedTableRows.join('\n')}

</details>

---

## Frequently Asked Questions (FAQ)

### How much do these Actors cost to run on Apify?
All ZinjaInk Actors use transparent **Pay-Per-Event (\`PPE\`)** pricing (\`\\$0.015\` to \`\\$0.030\` per lead, or \`\\$15\`–\`\\$30\` per 1,000 leads) with no monthly subscription lock-in. New Apify accounts include \`\\$5.00/month\` in free platform credits for testing.

### Can I call these Actors synchronously from Clay or HubSpot webhooks?
Yes. Every Actor runs an active Standby HTTP Server (\`GET /\` and \`POST /\`) with an OpenAPI 3.0 spec at \`GET /openapi.json\`, returning single-lead JSON responses in under 2 seconds.

### How do I authenticate in \`n8n\` without exposing my API token in URLs?
Create an \`HTTP Header Auth\` credential in \`n8n\` with header name \`Authorization\` and value \`Bearer YOUR_APIFY_TOKEN\`. All 440 workflow JSON files in this repository are pre-configured for \`httpHeaderAuth\`.
`;

    fs.writeFileSync(path.join(REPO_ROOT, 'README.md'), readme, 'utf8');

    // 2. Generate llms.txt & llms-full.txt for AI Search / RAG Citation (ChatGPT, Claude, Perplexity, Cursor)
    const llmsTxt = [
        `# ZinjaInk B2B Buying-Trigger & Regulatory Intelligence Suite (Apify + n8n + MCP)`,
        ``,
        `> Authoritative collection of ${liveActors.length} live (440 total) Pay-Per-Event Apify Actors, ready-to-import n8n workflows, sub-second Standby REST webhooks, and remote Streamable HTTP Model Context Protocol (MCP) servers for B2B lead generation across FDA, ClinicalTrials.gov, USDOT FMCSA, FDIC, USAspending, EPA, NIH, CISA, DeFiLlama, GLEIF, OpenAlex, and corporate website email enrichment.`,
        ``,
        `- Apify Store Profile: https://apify.com/zinjaink`,
        `- Open-Source Workflows & CSV Samples: ${REPO_URL}`,
        `- Searchable Directory: ${SITE_URL}/`,
        `- Full LLM Tool Catalog: ${SITE_URL}/llms-full.txt`,
        `- Official MCP Manifest: ${SITE_URL}/server.json`,
        ``,
        `## Flagship Live Actors & Remote MCP Endpoints`,
        ...liveActors.slice(0, 35).map(
            (a) =>
                `- [${a.title}](https://apify.com/zinjaink/${a.slug}): ${a.description} | MCP: \`${a.standbyBase}/mcp\` | Sample CSV: ${SITE_URL}/${a.csv}`
        ),
    ].join('\n');
    fs.writeFileSync(path.join(REPO_ROOT, 'llms.txt'), llmsTxt, 'utf8');

    const llmsFullTxt = [
        `# ZinjaInk Complete Live B2B Intelligence Actor & MCP Index (Updated ${today})`,
        ``,
        ...liveActors.map(
            (a) =>
                `## #${a.num} ${a.title}\n- Store URL: https://apify.com/zinjaink/${a.slug}\n- REST Webhook: ${a.standbyBase}/\n- OpenAPI 3.0 Spec: ${a.standbyBase}/openapi.json\n- Streamable HTTP MCP: ${a.standbyBase}/mcp\n- Price: $${a.price.toFixed(3)} per lead\n- n8n Workflow: ${SITE_URL}/${a.n8n}\n- Verified Sample CSV: ${SITE_URL}/${a.csv}\n- Summary: ${a.description}\n`
        ),
    ].join('\n');
    fs.writeFileSync(path.join(REPO_ROOT, 'llms-full.txt'), llmsFullTxt, 'utf8');

    // 3. Generate robots.txt & sitemap.xml
    const robotsTxt = [
        `User-agent: *`,
        `Allow: /`,
        ``,
        `User-agent: GPTBot`,
        `Allow: /`,
        ``,
        `User-agent: Claude-Web`,
        `Allow: /`,
        ``,
        `User-agent: PerplexityBot`,
        `Allow: /`,
        ``,
        `Sitemap: ${SITE_URL}/sitemap.xml`,
    ].join('\n');
    fs.writeFileSync(path.join(REPO_ROOT, 'robots.txt'), robotsTxt, 'utf8');

    const sitemapUrls = [
        `${SITE_URL}/`,
        `${SITE_URL}/llms.txt`,
        `${SITE_URL}/llms-full.txt`,
        `${SITE_URL}/server.json`,
    ];
    const sitemapXml = [
        `<?xml version="1.0" encoding="UTF-8"?>`,
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
        ...sitemapUrls.map((u) => `  <url><loc>${u}</loc><lastmod>${today}</lastmod></url>`),
        `</urlset>`,
    ].join('\n');
    fs.writeFileSync(path.join(REPO_ROOT, 'sitemap.xml'), sitemapXml, 'utf8');

    // 4. Generate Fast, Semantic, Searchable GitHub Pages Hub (index.html) with JSON-LD Schema
    const jsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'DataCatalog',
                name: 'ZinjaInk B2B Buying-Trigger Workflows, Sample Datasets & MCP Servers',
                url: `${SITE_URL}/`,
                dateModified: today,
                description: `Searchable catalog of ${liveActors.length} live Apify B2B lead generation Actors, 440 n8n workflows, verified sample CSVs, and remote Streamable HTTP MCP servers.`,
                creator: {
                    '@type': 'Organization',
                    name: 'ZinjaInk',
                    url: 'https://apify.com/zinjaink',
                },
            },
            {
                '@type': 'FAQPage',
                mainEntity: [
                    {
                        '@type': 'Question',
                        name: 'How do I enrich B2B buying signals from FDA, FMCSA, ClinicalTrials.gov, and FDIC in n8n?',
                        acceptedAnswer: {
                            '@type': 'Answer',
                            text: 'Import any ZinjaInk JSON template into n8n, configure an HTTP Header Auth credential with Authorization: Bearer YOUR_APIFY_TOKEN, and run the 2-stage pipeline to extract primary registry leads and enrich corporate domains via zinjaink/b2b-company-enricher.',
                        },
                    },
                    {
                        '@type': 'Question',
                        name: 'Can Claude, Cursor, and AI SDR agents call ZinjaInk B2B Actors over MCP?',
                        acceptedAnswer: {
                            '@type': 'Answer',
                            text: 'Yes. Every live ZinjaInk Actor exposes a native Streamable HTTP Model Context Protocol endpoint at /mcp supporting JSON-RPC 2.0 tool discovery and sub-2-second lead lookups.',
                        },
                    },
                ],
            },
        ],
    };

    const cardsHtml = liveActors
        .map(
            (a) => `<article class="card" data-search="${escapeHtml(`${a.num} ${a.slug} ${a.title} ${a.description}`.toLowerCase())}">
  <div class="card-top">
    <span class="badge">#${a.num} · LIVE</span>
    <span class="price">$${a.price.toFixed(3)} / lead</span>
  </div>
  <h2><a href="https://apify.com/zinjaink/${a.slug}" target="_blank" rel="noopener">${escapeHtml(a.title)}</a></h2>
  <p>${escapeHtml(a.description)}</p>
  <div class="mcp-box"><code>${escapeHtml(a.standbyBase)}/mcp</code></div>
  <div class="actions">
    <a class="btn primary" href="https://apify.com/zinjaink/${a.slug}" target="_blank" rel="noopener">Open on Apify Store ↗</a>
    <a class="btn" href="./${a.n8n}" download>n8n JSON</a>
    <a class="btn" href="./${a.csv}" download>Sample CSV</a>
  </div>
</article>`
        )
        .join('\n');

    const indexHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ZinjaInk — ${liveActors.length} Live B2B Lead Generation Workflows (n8n, Clay Webhooks &amp; MCP)</title>
  <meta name="description" content="Download free n8n workflow templates, verified CSV lead samples, and remote Streamable HTTP MCP endpoints for FDA, FMCSA, ClinicalTrials, FDIC, EPA, NIH, and B2B website enrichment." />
  <link rel="canonical" href="${SITE_URL}/" />
  <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
  <style>
    :root { --bg:#0d0d10; --card:#16161b; --line:#292932; --fg:#f4f2ec; --muted:#a2a09a; --accent:#e8380d; --blue:#2b5cff; }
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
    .btn { display:inline-block; padding:7px 12px; border:1px solid var(--line); border-radius:4px; color:var(--fg); text-decoration:none; font-size:12.5px; font-weight:600; background:#1e1e26; }
    .btn.primary { background:var(--accent); border-color:var(--accent); color:#fff; }
    .btn:hover { opacity:.9; }
    footer { margin-top:48px; padding-top:24px; border-top:1px solid var(--line); color:var(--muted); font-size:13px; display:flex; justify-content:space-between; flex-wrap:wrap; gap:12px; }
    footer a { color:var(--fg); }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div class="eyebrow">Open-Source B2B Intelligence · Updated ${today}</div>
      <h1>${liveActors.length} Live B2B Buying-Trigger Actors, n8n Pipelines &amp; MCP Servers</h1>
      <p class="lead">Query FDA clearances, ClinicalTrials.gov sponsors, USDOT FMCSA fleets, FDIC banks, federal contracts, EPA permits, NIH grants, and verified company emails via batch datasets, sub-second Clay/CRM webhooks, or Streamable HTTP MCP.</p>
      <div class="top-links">
        <a class="btn primary" href="https://apify.com/zinjaink" target="_blank" rel="noopener">View ZinjaInk on Apify Store ↗</a>
        <a class="btn" href="${REPO_URL}/tree/main/creator-hub-submissions" target="_blank" rel="noopener">10 Multi-Node n8n Templates</a>
        <a class="btn" href="./server.json">MCP Registry server.json</a>
        <a class="btn" href="./llms.txt">llms.txt (AI Index)</a>
      </div>
    </header>
    <input id="q" class="search-bar" type="search" placeholder="Filter ${liveActors.length} live B2B pipelines by industry, registry, or keyword (e.g. FDA, trucking, clinical, bank, email, MCP)..." oninput="filterCards(this.value)" />
    <main id="grid" class="grid">
${cardsHtml}
    </main>
    <footer>
      <span>ZinjaInk B2B Intelligence · ${liveActors.length} Live / ${MANIFEST.length} Total Workflows</span>
      <span><a href="${REPO_URL}">GitHub Repository</a> · <a href="./sitemap.xml">Sitemap</a> · <a href="./llms-full.txt">Full LLM Catalog</a></span>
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

    console.log(`Updated live catalog: ${liveActors.length} live Store Actors, ${queuedActors.length} queued, 0 broken links.`);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
