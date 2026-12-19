# Yearleaf · Year-in-Review Analyst

PromptWars Raipur warm-up. [Open the app](https://yearleaf-seven.vercel.app/) (live Gemini, no key needed) · [GitHub Pages mirror](https://umashankar21.github.io/promptwars-raipur-warmup/)

## Try it

1. Explore the fictional sample to see the flow. The guided walkthrough is prewritten. Choose an AI engine to analyze the sample live or add your own dated entries.
2. Paste one entry per line or import text, a spreadsheet export or calendar. Mark sensitive entries private before analysis.
3. Use an installed browser Prompt API model or supply your own temporary, restricted Gemini API key for Gemini Flash. Alternatively choose **Use my AI chat**, select Analyze my year, inspect the generated prompt, paste it into a fresh chat and paste the complete JSON response back for validation. This manual route needs no API key. Never include private context from an earlier chat in the share step.
4. Inspect a source. Ask “Which months drained me most?” or challenge a claim. The plan uses the latest response. The shareable story starts fresh with public entries only. Check the text before copying or downloading.

## How it works

1. **Import** · data.mjs parses journals and retrospectives (dated headings apply to the lines below), quote-aware CSV/TSV with header mapping (date, category, note columns), and ICS calendars (folded lines, descriptions, recurring events flagged). Exact duplicates are skipped and reported.
2. **Deterministic facts first** · Each entry gets a normalized date (ISO, `06 Jan 2026`, `Jan 6, 2026`, `13/04/2026`; ambiguous numeric dates read day-first and flagged), a category and a keyword tone score. A year profile counts entries per month, empty months, tone shifts, undated entries and mixed years. The **Year at a glance** timeline shows this before any AI call; selecting a month filters the evidence.
3. **AI interprets** · core.mjs sends the computed facts plus dated records and asks for typed items (pattern, turning point, blind spot, conflict, answer, experiment, story, highlight, tile, chapter, pulse) with supporting ids, counter-evidence ids, an uncertainty note and up to three follow-up questions. Gemini receives a `responseSchema`; on-device models receive a `responseConstraint`.
4. **Verify** · Every cited id must exist in the records the model was given. A reply that fails gets one automatic repair attempt with the exact reason, then a recoverable error card (retry or switch to your AI chat). Repeated citations count once; fewer than two sources downgrades to limited evidence. This checks provenance, not factual entailment. Open **Show evidence** to read the quoted entries.
5. **Connected editorial workspace** · One shared state links `rows` (evidence) -> `approvedInsights` -> **Animated Year Wrapped**, **Insight Explorer**, **Ask & revise**, **Vision Board Studio** (modular collage with custom SVG motifs, local photo replacement, inline edit and tile-to-goal conversion), **Vision Book** (5 editable chapters + Markdown export), **Planner** (quarterly/monthly/weekly/cadence/trigger structure), **Goal & Activity Tracker** (progress sliders, commitment status, activity logging), **Growth Pulse** (optimistic self-comparison against your own H1/H2 baseline—never external benchmarks), and **Story Studio** (themeable, editable stories strictly from public entries with real-time `leaks()` privacy verification).

The guided example is prewritten and always labelled as such. Live analysis never falls back to it.

## Requirement Traceability Checklist

| Requirement | Implementation | Verification |
| :--- | :--- | :--- |
| Evidence ingestion (notes, CSV/TSV, ICS, dedupe) | `data.mjs` (`table`, `delimited`, `calendar`, `journal`, `annotate`), `core.mjs` (`parse`) | `test.mjs` + `e2e.mjs` (`import reports duplicates`) |
| Genuine GenAI analysis + repair + hosted key safety | `ai.mjs` (`generate`, `gemini`, `hosted`, `onDevice`), `api/analyze.js` (`POST`, `readBody`) | `test.mjs` (mocked Gemini, 400/403/429/503, repair) + `e2e.mjs` |
| Patterns, turning points, blind spots, counter-evidence, uncertainty | `core.mjs` (`GOALS`, `SCHEMA`, `check`), `app.mjs` (`timeline`, `evidence`, `toggleApprove`) | `test.mjs` + `e2e.mjs` (`sample`, `manual AI chat`) |
| Arbitrary questions & challenges with thread memory | `core.mjs` (`promptParts` `ask`), `app.mjs` (`askBox`, `results.thread`) | `test.mjs` + `e2e.mjs` (`challenge pre-fills Ask`) |
| Animated Year Wrapped | `wrapped.mjs` + `app.mjs` (`renderWrapped`), `data.mjs` (`profile`), `style.css` (`prefers-reduced-motion`) | `e2e.mjs` (`connected editorial experiences`) |
| Vision Board Studio (editorial collage, SVG/photo, edit, tile→goal) | `vision.mjs` + `app.mjs` (`renderVision`, `convertToGoal`), `studio.mjs` (`motifArt`, `readPhotoFile`) | `test.mjs` + `e2e.mjs` (`Vision Board Studio`) |
| Vision Book (5 interactive editable chapters + export) | `book.mjs` + `app.mjs` (`renderBook`, `syncBookFromItems`), `core.mjs` (`CHAPTERS`) | `test.mjs` + `e2e.mjs` (`Vision Book`) |
| Planner & Goal/Activity Tracker | `tracker.mjs` + `app.mjs` (`render`, `renderTracker`, `convertToGoal`), `core.mjs` (`plan` metadata) | `test.mjs` + `e2e.mjs` (`Planner -> Tracker`) |
| Growth Pulse (self-comparison only, no invented benchmarks) | `data.mjs` (`growthMetrics`), `core.mjs` (`pulse` goal), `pulse.mjs` + `app.mjs` (`renderPulse`) | `test.mjs` + `e2e.mjs` (`Growth Pulse`) |
| Privacy-controlled Story Studio + leak check | `core.mjs` (`eligible`), `data.mjs` (`leaks`), `api/analyze.js`, `storystudio.mjs` + `app.mjs` (`renderStoryStudio`) | `test.mjs` + `e2e.mjs` (`story prompt excludes private`, `Story Studio`) |
| Encrypted opt-in persistence, accessibility & 375px mobile | `vault.mjs` (`AES-GCM` / `PBKDF2`), `index.html` (CSP, ARIA), `style.css` | `test.mjs` (`notebook round trip`) + `e2e.mjs` (`keyboard`, `notebook`, `mobile 375px`) |

## Privacy and assumptions

Private means excluded from the story always, and from AI requests unless you opt in. Gemini requests send included entries to Google; private entries only when you opt in. Use on-device mode for offline analysis. The app uses no database or analytics. Browser keys are visible to the browser user, so never use a shared production credential. Google quotas and fees may apply. Use only records you are authorized to process.

Assumes one year per batch, at most 150 entries and 32,000 characters. CSV files need a header row; other text is read line by line. Calendar import reads event starts, summaries and descriptions without expanding recurrence. Keyword tone is a word count, not sentiment analysis. Sparse data can distort comparisons. Model access varies by browser and region.

## Development

No dependencies or build. Run **python3 -m http.server 8000** and open http://localhost:8000. Run **node --test test.mjs** for parsing, statistics, citation, privacy, mocked Gemini and notebook tests. Run **node e2e.mjs** for the browser journey in headless Chrome (sample, month filter, evidence, manual AI chat, challenge, story privacy, import, error recovery, keyboard, notebook and 375 px layout). Set CHROME to the browser path if needed, or BASE to test the deployed site. Deploy the repository root on main with GitHub Pages.

## Hosted AI (Vercel)

`api/analyze.js` is a serverless function that keeps `GEMINI_API_KEY` on the server, so visitors get live Gemini analysis without a key. It accepts structured records only (never a free-form prompt), recomputes dates and facts itself, applies the same citation validation, rate-limits each visitor (6 per minute, 40 per hour per instance) and only answers browsers from its own origin or `ALLOWED_ORIGINS` (GitHub Pages is allowed by default). Errors never echo the key.

Deploy: `vercel login`, `vercel link`, `vercel env add GEMINI_API_KEY production` (type the key at the prompt; never commit it), then `vercel deploy --prod`. Optional: `GEMINI_MODEL` to pin a model, `ALLOWED_ORIGINS` as a comma list. To let the GitHub Pages copy use it, put the endpoint URL in the `yearleaf-api` meta tag in index.html and add its origin to the CSP `connect-src`. Use a key restricted to the Generative Language API with a budget or free-tier quota.

Private entries are excluded from every AI request unless **Include private entries in AI analysis** is ticked, and always excluded from the story.

## Notebook and UI

The landing recap uses fictional data only. Start as a guest or choose My notebook to create a local passphrase-protected notebook. Save explicitly before locking. Unlock restores the last saved entries, draft and results in the same browser. There is no cloud identity, sync or recovery. Clearing site storage deletes the notebook. The browser stores only ciphertext, salt and IV for the notebook (Web Crypto AES-GCM, PBKDF2 SHA-256, 600,000 iterations). Use a unique long passphrase. Other scripts on the same origin may access storage. Avoid shared devices. Start over clears the working session. Save an empty session to replace a previous save.

The dependency-free UI uses shared CSS variables and components in style.css for glass surfaces, buttons, fields, source cards, navigation and dialogs.

### Release checks

- [x] Yearweave hero with pause, background-tab suspension and reduced motion.
- [x] Story source approval filters records before transport. Story requests omit conversation, goals and prior findings. A flagged edit blocks story and booklet exports. Word matching can miss paraphrases, so read the preview before sharing.
- [x] Browser smoke check with fictional data across nine tabs at 375 px. Verify a tile becomes a commitment, edit its weekly action, log an activity and inspect Growth Pulse. Lock or delete an unlocked notebook from the notebook controls.
- [ ] Verify production Gemini with fictional records after deployment. Mock responses only establish request and validation behavior.

### Performance

Run `node perf.mjs` for 20 warm-ups and 200 timed iterations of annotation, profiling and fact extraction. A local Node 26.13 run measured median / p95 of 0.097 / 0.220 ms for 25 synthetic notes and 0.537 / 0.809 ms for 150. This excludes AI latency and rendering. A separate 72-switch browser sample measured 2.4 ms p95 for synchronous tab handling through layout, excluding paint. Results vary by device.

The controller indexes evidence by ID, caches one profile per evidence array and reuses the source list until records or month change. It replaces the array when evidence changes. No AI answers are cached across notebooks.
