# quiza

A small multiple-choice practice site. Upload or paste your own questions (plain text, JSON or CSV), work through them, and pick up where you left off. Progress is saved in your browser's localStorage. Nothing is sent to a server.

**Live:** https://unblonded.github.io/quiza/

## Features

- Import by dropping files, picking them, using the paste box, or pressing Ctrl+V anywhere on the library page
- Instant feedback with explanations, or answers revealed at the end
- Keyboard controls: A–D / 1–4 to answer, arrow keys to move
- Results with a full review, retakes, shuffling, and "practice only the ones I missed"
- Back up and restore your library and progress as a JSON file
- Rename quizzes, and share them with a link (up to 300 questions). Whoever opens the link can save their own copy.
- Edit a quiz without losing it: change questions, options, the correct answer and explanations one by one, edit the whole quiz as text, or upload/paste a file to add to it or replace its questions. Progress on unchanged questions is kept, and the quiz's short link updates to the new version.
- Discover (Node server only): when sharing a short link you can list the quiz publicly, and anyone can search public quizzes by title or question text and save a copy
- Trim a quiz: tick the questions to remove, or pick the ones you got right, duplicates, or keep the first/random N. Remove them in place (progress is kept) or save a trimmed copy.
- Dashboard with a daily goal, day streak, accuracy and a year of activity as a heatmap
- Search, filter (starred, new, in progress, finished) and sort the library; star favorites to pin them to the top
- Mix & practice: build a new quiz from random questions across several quizzes, optionally favoring ones you missed
- During a quiz: auto-next after a right answer, a timer, "in a row" streaks, flagging questions for review (<kbd>F</kbd>), and a 50/50 hint (<kbd>H</kbd>)
- Results show time taken, hints used, a "new personal best" badge, a flagged-only review filter and confetti for great scores
- Light, dark or system theme; optional sounds; a settings panel and a shortcuts sheet (<kbd>?</kbd>)
- Download any quiz as a text file in the import format

## Question formats

See [`samples/`](samples/) for working examples.

**Text:** one question per block, with a blank line between blocks. Mark the answer with `Answer: B` (or the option text), or put `*` before the right option.

```
# Geography Basics

1. What is the capital of France?
A) Berlin
B) Paris
C) Madrid
Answer: B
Explanation: Optional.
```

**JSON:** `[{ "question", "options": [...], "answer" }]` or `{ "title", "questions": [...] }`. `answer` is a 0-based index, a letter, or the option text.

**CSV:** `question,a,b,c,d,answer[,explanation]`, with an optional header row.

## Two ways to run it

**Local-only (static).** The `public/` folder is a complete static site. Everything is saved in the browser's localStorage. This is what runs on GitHub Pages (deployed by `.github/workflows/pages.yml`).

**With optional accounts (Node + Express).** The server hosts the same site plus a small API. Anyone can keep using it without an account. Signing up with an email and password syncs their quizzes and progress to the server, so they follow them between devices.

```
npm install
npm start          # http://localhost:3000
npm run dev        # same, restarts on file changes
```

Requires Node 22.13 or newer (it uses the built-in `node:sqlite`, so Express is the only dependency). Settings are environment variables, listed in `.env.example`: `PORT`, `DATA_DIR` (where `quiza.db` is stored), `NODE_ENV=production` (secure cookies over HTTPS) and `TRUST_PROXY`.

### How accounts work

- Passwords are hashed with scrypt and a per-user salt. Sessions are random tokens in an httpOnly, SameSite=Lax cookie, and only a SHA-256 hash of each token is stored. Sessions last 30 days.
- Sign-up and login are rate-limited per IP. The API accepts only JSON bodies, which blocks cross-site form posts.
- Each user's library is a single JSON document with a version number. Clients send the version they last saw; if another device saved first, the server returns 409 with its copy. The client merges the two (quizzes from both sides, deletions win, the most recently updated progress wins) and retries.
- On first sign-in, quizzes already saved in that browser can be copied into the account.

### Sharing without filling up storage

- **Full links (`#q=…`)** pack the compressed quiz into the URL fragment. Nothing is stored anywhere, and the fragment never reaches a server. These work everywhere, including GitHub Pages.
- **Short links (`#s=…`)** are available on the Node server when signed in. The id starts as a hash of the quiz's contents, so sharing the same quiz again stores nothing new. A quiz remembers its short link, and editing the quiz updates what that link shows (only the account that made a link can change it). Full links can't change after they're sent, since the quiz is inside the link.
- **Public quizzes** are short links their owner has switched on for Discover. They're searchable by title and question text, don't expire while listed, and can be unlisted at any time without breaking the link. Limits: 300 questions, 256 KB per quiz, 100 shared quizzes per account and 60 shares an hour. Links nobody has opened for 180 days are deleted automatically.
- Only questions are shared, never progress. Shared data is checked field by field on the server and in the browser before it's used.

### API

| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/api/health` | | `{ ok, accounts }`. The client uses this to decide whether to show sign-in. |
| GET | `/api/me` | | `{ user }` or `{ user: null }` |
| POST | `/api/auth/register` | `{ email, password }` | Password must be at least 8 characters. |
| POST | `/api/auth/login` | `{ email, password }` | |
| POST | `/api/auth/logout` | `{}` | |
| GET | `/api/data` | | `{ data, version }` |
| PUT | `/api/data` | `{ data, baseVersion }` | Returns 409 with the server copy if `baseVersion` is stale. |
| POST | `/api/shares` | `{ quiz }` | Signed in only. Returns `{ id }` for a short link. |
| GET | `/api/shares/:id` | | Public. `{ quiz }` |
| PUT | `/api/shares/:id` | `{ quiz }` | Owner only. Replaces the quiz behind the link. |
| POST | `/api/shares/lookup` | `{ quiz }` | Owner only. Finds the link made from this exact content, for quizzes shared before links were remembered. |
| PUT | `/api/shares/:id/public` | `{ public }` | Owner only. Lists or unlists the quiz in Discover. |
| GET | `/api/public?q=&sort=recent\|popular&page=` | | Public search. `{ results, more }` |
