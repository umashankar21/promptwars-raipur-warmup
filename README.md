# Yearleaf · Year-in-Review Analyst

PromptWars Raipur warm-up. [Open the app](https://umashankar21.github.io/promptwars-raipur-warmup/)

## Try it

1. Explore the fictional sample to see the flow. The guided walkthrough is prewritten. Choose an AI engine to analyze the sample live or add your own dated entries.
2. Paste one entry per line or import text, a spreadsheet export or calendar. Mark sensitive entries private before analysis.
3. Use an installed browser Prompt API model or supply your own temporary, restricted Gemini API key for Gemini Flash. Alternatively choose **Use my AI chat**, select Analyze my year, inspect the generated prompt, paste it into a fresh chat and paste the complete JSON response back for validation. This manual route needs no API key. Never include private context from an earlier chat in the share step.
4. Inspect a source. Ask “Which months drained me most?” or challenge a claim. The plan uses the latest response. The shareable story starts fresh with public entries only. Check the text before copying or downloading.

## How it works

The user supplies a personal or team journal. core.mjs assigns the prompt a specific job for each stage. The model interprets the timeline, identifies patterns and gaps, reconsiders challenges and proposes measurable experiments. IDs are checked against the input and repeated citations count once. This checks provenance, not factual entailment. Verify the meaning yourself. ai.mjs uses fresh sessions and a stable Flash model discovered from Google's API. app.mjs renders plain text and invalidates results on evidence changes.

## Privacy and assumptions

Private means excluded from story generation. Other Gemini requests send included evidence to Google, including private notes. Use on-device mode for offline analysis. The app uses no database or analytics. Browser keys are visible to the browser user, so never use a shared production credential. Google quotas and fees may apply. Use only records you are authorized to process.

Assumes one year per batch, at most 150 entries and 32,000 characters. Simple CSV rows are treated as text. Calendar import extracts event starts and summaries without expanding recurrence. Sparse data can distort comparisons. Model access varies by browser and region.

## Development

No dependencies or build. Run **python3 -m http.server 8000** and open http://localhost:8000. Run **node --test test.mjs** for parsing, privacy and citation checks. Deploy the repository root on main with GitHub Pages.

## Notebook and UI

The landing recap uses fictional data only. Start as a guest or choose My notebook to create a local passphrase-protected notebook. Save explicitly before locking. Unlock restores the last saved entries, draft and results in the same browser. There is no cloud identity, sync or recovery. Clearing site storage deletes the notebook. The browser stores only ciphertext, salt and IV for the notebook (Web Crypto AES-GCM, PBKDF2 SHA-256, 600,000 iterations). Use a unique long passphrase. Other scripts on the same origin may access storage. Avoid shared devices. Start over clears the working session. Save an empty session to replace a previous save.

The dependency-free UI uses shared CSS variables and components in style.css for glass surfaces, buttons, fields, source cards, navigation and dialogs.
