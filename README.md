# CURAJ — Scholarship Directory

A searchable directory of **government scholarships** for students of **Central University of Rajasthan**
(students come from all over India, so coverage is central + every state).

## Open it

Just **double-click `index.html`** — it works offline with no build step or server
(data is embedded via `data/scholarships.js`). Or serve the folder:

```bash
python3 -m http.server 8000   # then open http://localhost:8000
```

## What it does

- **Search** by name, ministry/department, eligibility, category, state.
- **Filter** by: your category (SC/ST/OBC/EBC/EWS/DNT/General), state, central vs state, study level.
- **Group chips** for special groups: Minority, Disability (PwD), Women, Sports, Research, Defence, etc.
- **Sort** by name / provider / central-state, and **group** the list by category / state / provider.
- **Per-scholarship detail** (eligibility, income limit, benefit, deadline, documents, official sources).
- **Apply ↗** opens the official government application portal for that scheme.

### Category logic (important)
Selecting a category shows that category's scholarships **plus every scholarship that is open to all
categories** (merit/means/research/sports/disability/single-girl-child, etc.). Example: **SC → 107**
scholarships = 57 SC-specific + 50 open-to-all. Each universal scheme carries an **"Open to All"** badge.

## Data

- **`data/scholarships.json`** — canonical dataset (the source of truth).
- **`data/scholarships.js`** — same data as `window.DABLU_DATA` so the page opens via `file://`.
- **`data/raw/*.json`** — per-ministry / per-region research outputs that get merged.

Each record: `name, provider, govLevel (central|state), categories[], openToAll, states[], studyLevels[],
eligibility, incomeLimitINR, amount, gender, lastDate, applicationWindow, academicYear, applicationLink,
sourceUrls[], verified, notes`.

**Coverage:** 150 government scholarships — 76 central + 74 state across 35 states/UTs.
**Verification:** every record is backed by an official `.gov.in`/ministry source (`sourceUrls`); no commercial
aggregator is used as a fact source. Deadlines change yearly, so `lastDate` is intentionally left blank
("check portal") unless an official current date was confirmed. Some amounts/income caps are flagged in
`notes` as "confirm against current-year notification."

## Rebuild the dataset

After editing/adding files in `data/raw/`, regenerate the merged data:

```bash
# (the consolidation + normalization steps used to build scholarships.json / .js)
# see project notes — produces data/scholarships.json and data/scholarships.js
```

## Roadmap

- **Phase 1 (done):** central government scholarships.
- **Phase 2 (done):** state government scholarships.
- **Phase 3 (done):** private / corporate / NGO / PSU / funding-agency scholarships — **250 added** across two research waves (Private 174, Public/PSU 26, Funding/endowment/study-abroad 50). Filter chips Private organizations, Public institutions, Funding agencies are live. Total directory ≈ 397 scholarships.
- **Automation:** turn the one-time research into a scheduled scraper so the data self-updates (no manual edits).
- **Branding:** college logo/colours + final site name in the header (placeholder now).
