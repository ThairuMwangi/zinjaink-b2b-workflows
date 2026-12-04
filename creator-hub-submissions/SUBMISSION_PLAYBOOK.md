# n8n Creator Hub Submission Playbook (10 Pre-Validated Templates)

Submit at **https://creators.n8n.io** -> **New Template**.
Every workflow in this directory passes n8n's review checklist:
- Top-left yellow Overview Sticky Note (`### How it works`, `### Setup`, `### Customization`).
- Stage Section Sticky Notes across all 6 functional nodes.
- Native `httpHeaderAuth` credentials (`0` hardcoded tokens, `0` private IDs, `0` pinned customer PII).
- Uses only `100%` live public Actors on `apify.com/zinjaink`.

### 01. Enrich B2B Company Domains with Verified Emails, Phones, and LinkedIn Profiles
- **JSON File to Upload:** `creator-hub-submissions/01-b2b-company-enricher-creator-hub.json`
- **Category:** `Sales & Lead Enrichment` / `Lead Generation`
- **Target Audience:** Outbound sales teams, RevOps engineers, and CRM administrators
- **Copy-Paste Portal Description:**
  > Most scraped company lists only include a company name or bare URL without verified contact emails, phone lines, or LinkedIn company pages. Accepts a batch of target corporate domains on a schedule (or swap for a Webhook/CRM trigger) and crawls homepage, contact, about, and legal pages. Qualified organizations are deduplicated and formatted into clean CRM columns (`companyOrEntity`, `website`, `emails`, `phones`, `buyingSignalAngle`) using native n8n HTTP Header Auth credentials with Apify.

### 03. Extract Active USDOT FMCSA Trucking Fleets and Enrich Carrier Contact Emails
- **JSON File to Upload:** `creator-hub-submissions/03-fmcsa-carrier-scraper-creator-hub.json`
- **Category:** `Logistics & Fleet Sales` / `Lead Generation`
- **Target Audience:** Commercial fleet insurance brokers, ELD hardware vendors, fuel card issuers, and freight brokers
- **Copy-Paste Portal Description:**
  > Commercial trucking sales teams spend hours manually searching SAFER/FMCSA filings to find mid-sized fleets with 5 to 150 trucks. Queries newly active and established USDOT motor carriers filtered by US state and power-unit fleet size. Qualified organizations are deduplicated and formatted into clean CRM columns (`companyOrEntity`, `website`, `emails`, `phones`, `buyingSignalAngle`) using native n8n HTTP Header Auth credentials with Apify.

### 06. Track New US Federal Contract Award Winners and Enrich Prime Contractor Contacts
- **JSON File to Upload:** `creator-hub-submissions/06-us-federal-contract-winner-leads-creator-hub.json`
- **Category:** `GovCon & Enterprise Sales` / `Lead Generation`
- **Target Audience:** Subcontractors, CMMC cybersecurity consultants, staffing agencies, and B2B SaaS teams selling to federal primes
- **Copy-Paste Portal Description:**
  > Companies that just won a six- or seven-figure federal contract have immediate budget and hiring needs, but SAM/USAspending records rarely include executive outreach emails. Pulls recent federal contract awards from USAspending and extracts recipient organizations, award values, and NAICS codes. Qualified organizations are deduplicated and formatted into clean CRM columns (`companyOrEntity`, `website`, `emails`, `phones`, `buyingSignalAngle`) using native n8n HTTP Header Auth credentials with Apify.

### 07. Monitor New FDA 510(k) Medical Device Clearances and Enrich MedTech Sponsors
- **JSON File to Upload:** `creator-hub-submissions/07-fda-510k-medtech-lead-scraper-creator-hub.json`
- **Category:** `Healthcare & MedTech B2B` / `Lead Generation`
- **Target Audience:** Contract manufacturers, regulatory QA consultants, medical device distributors, and life-science recruiters
- **Copy-Paste Portal Description:**
  > The 90 days right after FDA 510(k) clearance is when medical device companies hire commercial teams and lock in manufacturing partners. Fetches newly cleared FDA 510(k) medical device submissions including applicant company, device class, advisory committee, and decision date. Qualified organizations are deduplicated and formatted into clean CRM columns (`companyOrEntity`, `website`, `emails`, `phones`, `buyingSignalAngle`) using native n8n HTTP Header Auth credentials with Apify.

### 08. Find Recruiting Biotech Clinical Trial Sponsors and Enrich Trial Contacts
- **JSON File to Upload:** `creator-hub-submissions/08-biotech-clinical-trial-sponsor-leads-creator-hub.json`
- **Category:** `Biotech & Pharma B2B` / `Lead Generation`
- **Target Audience:** Clinical CROs, patient recruitment platforms, eClinical SaaS vendors, and lab supply companies
- **Copy-Paste Portal Description:**
  > Biotech sponsors launching Phase 1-3 trials actively buy CRO, patient recruitment, and cold-chain services, yet trial registries scatter contact details across nested records. Queries ClinicalTrials.gov v2 for industry-sponsored recruiting trials and extracts lead sponsor names, trial phases, conditions, and study contacts. Qualified organizations are deduplicated and formatted into clean CRM columns (`companyOrEntity`, `website`, `emails`, `phones`, `buyingSignalAngle`) using native n8n HTTP Header Auth credentials with Apify.

### 09. Segment US FDIC Commercial Banks by Asset Size and Enrich Bank Domains
- **JSON File to Upload:** `creator-hub-submissions/09-fdic-bank-and-financial-institution-leads-creator-hub.json`
- **Category:** `FinTech & Banking B2B` / `Lead Generation`
- **Target Audience:** FinTech infrastructure vendors, core banking consultants, fraud/AML platforms, and treasury software teams
- **Copy-Paste Portal Description:**
  > Regional and community banks with $250M-$10B in assets buy modern FinTech tooling, but general B2B databases lack verified FDIC financial ratios. Extracts US FDIC-insured institutions with live balance-sheet metrics, asset tiers, headquarters locations, and official web domains. Qualified organizations are deduplicated and formatted into clean CRM columns (`companyOrEntity`, `website`, `emails`, `phones`, `buyingSignalAngle`) using native n8n HTTP Header Auth credentials with Apify.

### 13. Identify EPA Regulated Industrial Facilities and Enrich Plant Operator Domains
- **JSON File to Upload:** `creator-hub-submissions/13-epa-industrial-facility-compliance-leads-creator-hub.json`
- **Category:** `Industrial & EHS Compliance` / `Lead Generation`
- **Target Audience:** Environmental engineering firms, EHS compliance software vendors, waste remediation contractors, and industrial OEMs
- **Copy-Paste Portal Description:**
  > Environmental consultants and industrial equipment reps need live facility permit and violation signals rather than static directory lists. Queries EPA ECHO facility records to surface regulated manufacturing plants, permit statuses, and inspection signals. Qualified organizations are deduplicated and formatted into clean CRM columns (`companyOrEntity`, `website`, `emails`, `phones`, `buyingSignalAngle`) using native n8n HTTP Header Auth credentials with Apify.

### 41. Capture Newly Funded NIH SBIR Biomedical Grant Winners and Enrich Lab Contacts
- **JSON File to Upload:** `creator-hub-submissions/41-nih-biomedical-grant-and-sbir-winner-leads-creator-hub.json`
- **Category:** `Biotech & R&D Grants` / `Lead Generation`
- **Target Audience:** Lab equipment OEMs, sequencing/CRO providers, IP law firms, and R&D cloud software vendors
- **Copy-Paste Portal Description:**
  > Academic labs and biotech startups that just received non-dilutive NIH grant funding have earmarked budgets for instrumentation, reagents, and outsourced R&D. Pulls active NIH RePORTER biomedical and SBIR/STTR grant awards with principal investigators, institution names, and award funding totals. Qualified organizations are deduplicated and formatted into clean CRM columns (`companyOrEntity`, `website`, `emails`, `phones`, `buyingSignalAngle`) using native n8n HTTP Header Auth credentials with Apify.

### 55. Monitor CISA Known Exploited Vulnerabilities and Enrich Affected Software Vendors
- **JSON File to Upload:** `creator-hub-submissions/55-cisa-cybersecurity-vulnerability-and-vendor-leads-creator-hub.json`
- **Category:** `Cybersecurity & AppSec` / `Lead Generation`
- **Target Audience:** Managed security service providers (MSSPs), penetration testing firms, vCISO practices, and patch-management vendors
- **Copy-Paste Portal Description:**
  > Security advisories move fast; AppSec and incident-response teams need structured vendor records mapped directly to remediation deadlines. Extracts CISA KEV catalog advisories with vendor names, affected products, remediation due dates, and ransomware campaign flags. Qualified organizations are deduplicated and formatted into clean CRM columns (`companyOrEntity`, `website`, `emails`, `phones`, `buyingSignalAngle`) using native n8n HTTP Header Auth credentials with Apify.

### 91. Track FDA Drugs@FDA NDA and Generic ANDA Approvals with Website Contact Enrichment
- **JSON File to Upload:** `creator-hub-submissions/91-fda-orange-book-drug-patent-cliff-and-generic-leads-creator-hub.json`
- **Category:** `Pharma & CDMO Intelligence` / `Lead Generation`
- **Target Audience:** Pharmaceutical CDMOs, API chemical suppliers, serialization vendors, and pharma licensing teams
- **Copy-Paste Portal Description:**
  > Generic ANDA and specialty NDA sponsors scaling commercial manufacturing need API suppliers, packaging lines, and regulatory support immediately upon approval. Extracts recent FDA NDA and generic ANDA drug approval sponsors with dosage forms, Cause & Effect urgency scores, and commercial outreach angles. Qualified organizations are deduplicated and formatted into clean CRM columns (`companyOrEntity`, `website`, `emails`, `phones`, `buyingSignalAngle`) using native n8n HTTP Header Auth credentials with Apify.
