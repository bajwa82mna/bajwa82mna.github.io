# Consolidated tool methods

## Journal Hub

Journal Hub loads the existing 22,281-row Emerging Journals 2026 ranking and its aligned OpenAlex enrichment once, then joins the Journal Timing snapshot in memory by normalized ISSN, with normalized title used only when no ISSN join is available. No large dataset is copied into the hub.

Find performs local title and ISSN filtering. Match my abstract reuses the MiniSearch 7.2.0 lexical index and preprocessing pipeline; manuscript text stays in the browser and scores indicate relative word overlap only. The combined profile shows one selected journal across OA/APC, timing, trust and trends sources; the OA/APC tray can compare up to four journals in memory. Check one journal requests current public records from Crossref, OpenAlex and DOAJ only after the user submits a public title or ISSN.

DOAJ weeks are journal-reported. Crossref medians describe only published articles with usable deposited dates and include the observation count; rejected manuscripts are absent. Acceptance rate is “Not openly available” and is never inferred. No Clarivate, Scopus, CAS, Journal Impact Factor or bundled SJR data is used.

## Publishing Toolkit

Publishing Toolkit reuses the standalone tools’ parsing, DOI normalization, duplicate detection, identifier detection and checksum modules. Local analysis accepts reference text and mixed DOI, ISSN, ISBN and ORCID input without transmitting it. Structural validity or a checksum does not prove that an identifier exists or that its metadata is correct.

## Redirect policy

The ten retired URLs are noindex static stubs with canonical links to the relevant hub. A shared external redirect script preserves safe query parameters (such as `?q=` and `?example=`) and URL fragments across trailing-slash, non-trailing-slash, and `/index.html` requests.

## Submission & Transfer Workbench

Submission & Transfer Workbench is a 100% browser-local ES-module workflow with zero server uploads (`0 bytes uploaded` by default) and an always-visible Network Ledger recording every outbound HTTP request.

- **Step 1 (Target & Transfer Journal Shortlist):** Runs local lexical matching against a curated, source-dated local rulepack of 36 real plant/life-science and multidisciplinary journals (each with `sourceUrl`, `retrievedDate`, verification badge, OA/APC declarations, DOAJ/Crossref timing + `n`, and column-width print profiles). Promoting Transfer Backup (#2) to Primary Target (#1) preserves Step 2 references and Step 3 figures while immediately recalculating APC delta, timing delta, and figure DPI pass/fail.
- **Step 2 (Reference, Identifier & Retraction Hygiene):** Parses pasted or local `.bib`, `.ris`, `.txt`, and `.json` files (rejecting `.docx`/`.pdf`, files >5 MB, or lists >500 entries) locally for duplicates, missing fields, DOI syntax, and ISO 7064 / Mod-11 ORCID and ISSN checksums. Optional Crossref DOI/retraction verification requires explicit user opt-in, sends normalized DOIs only, logs every call to the Network Ledger, and supports partial-failure retry and cache clearing.
- **Step 3 (Figure Print-Spec, DPI & Confidentiality Preflight):** Validates 1–10 local PNG/JPEG/WebP files (rejecting non-images, TIFF, >25 MB, >12,000 px, or >80 MP), inherits the active Target Journal column width, computes effective DPI without silent upscaling, strips EXIF metadata via Canvas re-encoding, and writes true PNG `pHYs` / JPEG JFIF APP0 DPI metadata bytes into exported figures.
- **Step 4 (Unified Readiness & Transfer Dossier):** Summarizes findings with explicit `Checked — No Issues Found`, `Action Needed`, and `Not Run / Unverified` states (never claiming "100% Ready"), states explicit non-claims (no forensic image-duplication AI, no acceptance prediction, no full-text quotation verification), and exports self-contained JSON, CSV, Markdown, and `@media print` reports embedding HKT timestamps, snapshot dates, network request count, and limitations.
