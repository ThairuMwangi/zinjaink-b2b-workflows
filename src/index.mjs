#!/usr/bin/env node
/**
 * ZinjaInk B2B Buying-Trigger & Regulatory Intelligence MCP Server (stdio)
 * Exposes 10 live Apify B2B Intelligence Actors over standard Model Context Protocol (JSON-RPC 2.0 stdio).
 * Requires APIFY_API_TOKEN environment variable when invoking tools.
 */
import readline from 'node:readline';

const SERVER_INFO = {
    name: 'zinjaink-b2b-intelligence',
    version: '1.0.0',
};

const TOOLS = [
    {
        name: 'enrich_b2b_company_domains',
        actorSlug: 'b2b-company-enricher',
        description:
            'Crawl corporate websites to extract verified public emails (including Cloudflare-obfuscated emails), phone numbers, LinkedIn URLs, hiring/pricing signals, and tech stack.',
        inputSchema: {
            type: 'object',
            properties: {
                urls: {
                    type: 'array',
                    items: { type: 'string' },
                    description: 'List of company URLs or domains to enrich (e.g. ["https://apify.com", "https://linear.app"]).',
                },
                maxPagesPerDomain: {
                    type: 'integer',
                    default: 3,
                    description: 'Maximum pages to crawl per domain (homepage, contact, about, pricing).',
                },
            },
            required: ['urls'],
        },
    },
    {
        name: 'search_fmcsa_trucking_fleets',
        actorSlug: 'fmcsa-carrier-scraper',
        description:
            'Extract active USDOT/FMCSA motor carrier trucking fleets filtered by US state and fleet power units, returning DOT/MC numbers, officer names, carrier emails, phones, and safety ratings.',
        inputSchema: {
            type: 'object',
            properties: {
                states: {
                    type: 'array',
                    items: { type: 'string' },
                    description: 'Two-letter US state codes (e.g. ["TX", "FL"]).',
                },
                minPowerUnits: { type: 'integer', default: 5, description: 'Minimum fleet power units.' },
                maxPowerUnits: { type: 'integer', default: 150, description: 'Maximum fleet power units.' },
                maxResults: { type: 'integer', default: 20, description: 'Maximum carrier leads to return.' },
            },
        },
    },
    {
        name: 'search_fda_510k_medtech_clearances',
        actorSlug: 'fda-510k-medtech-lead-scraper',
        description:
            'Query newly cleared FDA 510(k) medical device submissions including applicant company, K-number, device class, medical specialty, contact person, and clearance decision date.',
        inputSchema: {
            type: 'object',
            properties: {
                medicalSpecialty: { type: 'string', description: 'Optional specialty filter (e.g. Cardiovascular, Dental, Orthopedic).' },
                maxResults: { type: 'integer', default: 20, description: 'Maximum cleared device leads to return.' },
            },
        },
    },
    {
        name: 'search_biotech_clinical_trial_sponsors',
        actorSlug: 'biotech-clinical-trial-sponsor-leads',
        description:
            'Find recruiting Phase 1-3 biotech and pharma clinical trial sponsors from ClinicalTrials.gov v2 with NCT ID, lead sponsor, therapeutic condition, principal investigator, and study contact email/phone.',
        inputSchema: {
            type: 'object',
            properties: {
                condition: { type: 'string', description: 'Disease or therapeutic area (e.g. Oncology, Immunology).' },
                maxResults: { type: 'integer', default: 20, description: 'Maximum trial sponsor records to return.' },
            },
        },
    },
    {
        name: 'search_us_federal_contract_winners',
        actorSlug: 'us-federal-contract-winner-leads',
        description:
            'Extract recent US Federal prime contract award winners from USAspending with recipient company, award dollar amount, awarding agency, and NAICS description.',
        inputSchema: {
            type: 'object',
            properties: {
                minAwardAmount: { type: 'number', default: 100000, description: 'Minimum contract award value in USD.' },
                maxResults: { type: 'integer', default: 20, description: 'Maximum contract award winners to return.' },
            },
        },
    },
    {
        name: 'search_fdic_commercial_banks',
        actorSlug: 'fdic-bank-and-financial-institution-leads',
        description:
            'Segment US FDIC-insured commercial banks by asset size and state, returning official bank web domain, total assets, deposits, headquarters, and regulatory identifiers.',
        inputSchema: {
            type: 'object',
            properties: {
                state: { type: 'string', description: 'Optional US state name or two-letter code.' },
                minAssetsMillions: { type: 'number', default: 250, description: 'Minimum bank total assets in millions USD.' },
                maxResults: { type: 'integer', default: 20, description: 'Maximum bank records to return.' },
            },
        },
    },
    {
        name: 'search_epa_industrial_facilities',
        actorSlug: 'epa-industrial-facility-compliance-leads',
        description:
            'Query EPA regulated manufacturing and industrial facilities with permit status, compliance history, and plant location details.',
        inputSchema: {
            type: 'object',
            properties: {
                state: { type: 'string', description: 'Two-letter US state code (e.g. TX, OH).' },
                maxResults: { type: 'integer', default: 20, description: 'Maximum facility leads to return.' },
            },
        },
    },
    {
        name: 'search_nih_sbir_biomedical_grants',
        actorSlug: 'nih-biomedical-grant-and-sbir-winner-leads',
        description:
            'Retrieve active NIH RePORTER biomedical and SBIR/STTR grant awardees with organization name, principal investigator, project title, and funding amount.',
        inputSchema: {
            type: 'object',
            properties: {
                maxResults: { type: 'integer', default: 20, description: 'Maximum grant winner leads to return.' },
            },
        },
    },
    {
        name: 'search_cisa_exploited_cve_vendors',
        actorSlug: 'cisa-cybersecurity-vulnerability-and-vendor-leads',
        description:
            'Monitor CISA Known Exploited Vulnerabilities (KEV) with affected software vendor, product, CVE ID, remediation due date, and ransomware campaign status.',
        inputSchema: {
            type: 'object',
            properties: {
                maxResults: { type: 'integer', default: 20, description: 'Maximum CVE vendor advisories to return.' },
            },
        },
    },
    {
        name: 'search_fda_nda_anda_drug_approvals',
        actorSlug: 'fda-orange-book-drug-patent-cliff-and-generic-leads',
        description:
            'Extract OpenFDA Drugs@FDA NDA, BLA, and generic ANDA pharmaceutical sponsors with active ingredient, dosage form, urgency score, target executive role, and CDMO outreach angle.',
        inputSchema: {
            type: 'object',
            properties: {
                dosageForm: { type: 'string', default: 'INJECTABLE', description: 'Dosage form (e.g. INJECTABLE, TABLET, CAPSULE).' },
                maxResults: { type: 'integer', default: 15, description: 'Maximum pharma sponsor records to return.' },
            },
        },
    },
];

function sendJsonRpc(msg) {
    process.stdout.write(JSON.stringify(msg) + '\n');
}

async function handleToolCall(name, args) {
    const tool = TOOLS.find((t) => t.name === name);
    if (!tool) {
        return {
            isError: true,
            content: [{ type: 'text', text: `Unknown tool: ${name}` }],
        };
    }

    const token = process.env.APIFY_API_TOKEN || process.env.APIFY_TOKEN;
    if (!token) {
        return {
            isError: true,
            content: [
                {
                    type: 'text',
                    text: `Missing APIFY_API_TOKEN environment variable. Create a free or paid token at https://console.apify.com/settings/integrations to run zinjaink/${tool.actorSlug}.`,
                },
            ],
        };
    }

    const url = `https://api.apify.com/v2/acts/zinjaink~${tool.actorSlug}/run-sync-get-dataset-items`;
    const res = await fetch(url, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(args || {}),
    });

    if (!res.ok) {
        const errText = await res.text();
        return {
            isError: true,
            content: [{ type: 'text', text: `Apify HTTP ${res.status}: ${errText.slice(0, 500)}` }],
        };
    }

    const items = await res.json();
    return {
        content: [
            {
                type: 'text',
                text: JSON.stringify(items, null, 2),
            },
        ],
    };
}

async function processRequest(req) {
    if (!req || typeof req !== 'object') return;
    const { id, method, params } = req;

    if (method === 'notifications/initialized' || id === undefined) {
        return;
    }

    if (method === 'initialize') {
        const requestedVersion = params?.protocolVersion || '2024-11-05';
        const supported = ['2025-06-18', '2025-03-26', '2024-11-05'];
        const negotiated = supported.includes(requestedVersion) ? requestedVersion : '2024-11-05';
        sendJsonRpc({
            jsonrpc: '2.0',
            id,
            result: {
                protocolVersion: negotiated,
                capabilities: { tools: {} },
                serverInfo: SERVER_INFO,
            },
        });
        return;
    }

    if (method === 'ping') {
        sendJsonRpc({ jsonrpc: '2.0', id, result: {} });
        return;
    }

    if (method === 'tools/list') {
        sendJsonRpc({
            jsonrpc: '2.0',
            id,
            result: {
                tools: TOOLS.map(({ name, description, inputSchema }) => ({
                    name,
                    description,
                    inputSchema,
                })),
            },
        });
        return;
    }

    if (method === 'tools/call') {
        try {
            const out = await handleToolCall(params?.name, params?.arguments);
            sendJsonRpc({ jsonrpc: '2.0', id, result: out });
        } catch (err) {
            sendJsonRpc({
                jsonrpc: '2.0',
                id,
                result: {
                    isError: true,
                    content: [{ type: 'text', text: `Tool execution error: ${err?.message || err}` }],
                },
            });
        }
        return;
    }

    sendJsonRpc({
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
    });
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });
rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
            Promise.all(parsed.map((item) => processRequest(item))).catch(() => {});
        } else {
            processRequest(parsed).catch(() => {});
        }
    } catch {
        sendJsonRpc({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    }
});
