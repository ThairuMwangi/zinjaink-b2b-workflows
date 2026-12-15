# Security Policy — ZinjaInk B2B Intelligence Suite

## Architectural Security Guarantees

All ZinjaInk B2B Buying-Trigger Actors, `n8n` workflows, Standby REST webhooks, and remote Streamable HTTP Model Context Protocol (`MCP`) servers enforce the following security controls:

1. **Sandboxed `LIMITED_PERMISSIONS` Container Execution (`440 / 440` Actors):**
   Every ZinjaInk Actor on Apify Store executes under Apify's `LIMITED_PERMISSIONS` isolation boundary. Caller full-account API tokens are never injected into the Actor runtime; each invocation only receives an ephemeral, run-scoped token restricted to that execution's output dataset.
2. **Edge-Authenticated Standby & `/mcp` Endpoints:**
   All `https://zinjaink--{actor}.apify.actor/` and `/mcp` endpoints require valid Apify API authentication at Apify's edge gateway (`HTTP 401` on unauthenticated calls) and enforce strict `1 MB` payload limits, input schema type coercion, bounded result clamps, and SSRF protection against private/loopback/cloud-metadata IP ranges.
3. **Zero Hardcoded Secrets in `n8n` Templates:**
   All `440` `.json` workflow templates in `./n8n/` and `./creator-hub-submissions/` use native `n8n` `httpHeaderAuth` credential references (`Authorization: Bearer <TOKEN>`) rather than plaintext query-string or `$env` tokens.
4. **Cryptographic OIDC Registry Publishing:**
   Official Model Context Protocol registry manifests (`io.github.ThairuMwangi/*`) are published exclusively via keyless GitHub Actions OpenID Connect (`id-token: write`) with zero long-lived registry credentials.

## Reporting a Vulnerability

If you discover a security vulnerability in any workflow template, MCP manifest, or live ZinjaInk Actor endpoint:

- Please open a **Private Vulnerability Report** via GitHub's [Security Advisories](https://github.com/ThairuMwangi/zinjaink-b2b-workflows/security/advisories/new) tab on this repository instead of filing a public issue.
- Include the Actor slug or workflow filename, reproduction steps, and impact assessment. We acknowledge reports within 48 hours.
