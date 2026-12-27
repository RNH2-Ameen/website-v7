# Circuit Clash — complete source export

**IEEE Circuits and Systems Society · TKM College of Engineering**

This archive contains the tracked source files of the latest deployed Circuit Clash website, plus this guide. No live competition database, access codes, account credentials, Git credentials, local runtime state, installed dependencies, or generated builds are included.

- Source commit: `1c7c1840a22f86014ce203b3e53be1f630d08eb0`
- Published site version: 7
- Existing private site: https://circuit-clash-live.shrewd-ibex-9604.chatgpt.site

## What is included

- Responsive light-mode UI and the supplied CAS logo
- Quizmaster dashboard and table/volunteer code generation
- Volunteer question-wise score entry and cumulative live scoreboard
- Per-question timer (including decimal minutes or no timer), manual question advancement, and timer override/restart
- Round-wise qualification and elimination, including top-N ties and manual selection
- Final combined results, round-wise scores, and CSV exports
- Question preparation studio: create, select, reorder, save or clear a round plan; preview and test answer reveal privately
- Question bank with built-in waveform and logic diagrams, raster image upload, CSV/JSON import, and ChatGPT prompt generation
- Question-first projector: options, visuals, animated correct-answer highlight and logo reveal, top-five/top-ten live leaderboard
- Custom event-logo upload (CAS logo is the default)
- Explicit close-question/reveal action; volunteers finish scoring before quizmaster manually advances
- Practice-score reset that keeps teams and codes
- Server APIs, D1 schema and migrations, package lockfile, build scripts, and the original platform README

## Run locally (Windows, macOS or Linux)

You'll need Node.js 22.13 or newer, npm, and internet access for installing dependencies. Extract the archive, open a terminal in the `Circuit_Clash` folder, and run:

```bash
npm run install:ci
npm run build
```

The build creates `dist/server/wrangler.json`. Apply the two included migrations to the **fresh local database** (run each only once):

```bash
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_gray_quicksilver.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0001_optimal_warbound.sql
npm run dev
```

Open the loopback URL printed by the dev server (normally http://localhost:5173). The portable development profile provides a **mock local sign-in**, not production authentication. If prompted, visit `/signin-with-chatgpt?return_to=/coordinator` on your local server, then initialize the competition as quizmaster.

## Main routes

| Route | Purpose |
|---|---|
| `/` | Live leaderboard |
| `/coordinator` | Quizmaster controls |
| `/coordinator/teams` | Table names and volunteer codes |
| `/coordinator/questions` | Private question preparation, order, preview, creation, file import and ChatGPT |
| `/coordinator/bank` | Alias of question preparation |
| `/volunteer` | Assigned-table score entry |
| `/projector` | Question-first display, animation, timer and compact live leaderboard |
| `/results` | Combined and round-wise results |

## Quick rehearsal
1. Open `/coordinator/teams` and generate two practice tables; keep their private codes.
2. Open `/coordinator/questions`, choose Round 1, and add two questions from the bank (or import one of the sample files in `sample-question-imports/`). Save the round plan. Use Test reveal to check each answer and illustration without affecting the live event. The question count is determined by the saved plan.
3. Open the projector and a volunteer page in separate tabs; enter a table code.
4. In Quizmaster Control start Round 1 with a 0.5-minute timer for a 30-second countdown (or choose no timer). Timer expiry never advances a question automatically.
5. Click Close question & reveal answer. The correct option highlights, the CAS/event logo appears, and volunteers can still submit the question's marks.
6. Confirm the leaderboard updates, click Next question manually, and repeat. Close the round and choose the elimination rule; review final round-wise and combined results.
7. Reset practice scores to start fresh without removing the teams, codes or saved question plans.

## Importing and generating questions
- CSV and JSON examples are included in `sample-question-imports/`. The CSV template supports four MCQ options, with A–D as answer letters. JSON MCQs accept 2–6 options and use an answer letter A–F or exact option text. Use the question prep form for custom circuit images.
- ChatGPT generation opens ChatGPT with a prepared prompt based on the selected topic, difficulty, and count. Copy or paste the returned JSON into the site and verify the answers before saving the round. There is no embedded OpenAI API integration or API key requirement.
- Use PNG, JPEG, or WebP images (up to 2 MB); a custom Kairos/event logo replaces the default CAS reveal logo. Uploading to local preview uses the emulated R2 bucket. The source export includes the original CAS logo and built-in waveform diagrams, not images uploaded into a live event.
- An empty round plan retains the previous offline marks-only workflow. A started round's question order is locked; reset practice scores before editing that round again.

## Source map

| File or folder | Purpose |
|---|---|
| `app/score-ui.tsx` | Quizmaster, volunteer, results and projector interfaces |
| `app/score.css` | Main site styling, projector and animation |
| `app/question-prep.tsx` | Private preparation studio and imports |
| `app/question-display.tsx`, `app/diagram.tsx` | Projected question, circuit diagrams and reveal |
| `app/api/question-image/route.ts` | Quizmaster-authenticated R2 image upload and current question image access |
| `lib/question-prep.ts` | Question validation, presentation data and saved plans |
| `app/api/scoreboard/route.ts` | Authorized server actions, scores, timers, rounds and qualification |
| `lib/competition.ts` | Ranking, advancement and timer utilities |
| `lib/bank.ts`, `lib/question-csv.ts` | Seed questions and CSV parsing |
| `db/schema.ts`, `drizzle/` | Database schema and migrations |
| `public/` | CAS logo, fonts and static assets |
| `worker/index.ts`, `vite.config.ts` | Worker runtime and build configuration |
| `.openai/hosting.json` | Sites deployment manifest |

## Hosting and security

The original published site runs on ChatGPT Sites using Vinext, Cloudflare Workers, and a Cloudflare D1 database, and R2 image storage. It relies on the Sites platform for trusted sign-in identity headers and access policy; the local mock identity is for testing only.

If deploying a separate copy on your own infrastructure, configure a fresh D1 database bound as `DB`, an R2 bucket bound as `BUCKET`, and a trusted authentication layer that strips any client-supplied identity headers and supplies verified quizmaster identity. Restrict initial event claiming to the authorized quizmaster before opening access to volunteers. Do not expose the loopback mock sign-in to the internet or use the existing project's hosting ID for a different site. The included manifest describes the original Site, not a standalone account or credential.

## Verification and event-day checks

The source commit matches the deployed version 7. TypeScript and production build passed; an isolated backend test used 80 simultaneous simulated volunteer score submissions after answer reveal, verified private answer handling, image authorization, and reset behavior. A browser preview confirmed the displayed circuit, answer highlight, logo, and top-five/top-ten toggle. Actual venue Wi-Fi, device coverage, and the production question-preparation workflow should be rehearsed before event day.

The published Site and its private data/access settings were not changed by this export. See the original `README.md` for the framework and build details.
