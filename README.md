# quiza

A small multiple-choice practice site. Upload or paste your own questions (plain text, JSON or CSV), work through them, and pick up where you left off. Progress is saved in your browser's localStorage. Nothing is sent to a server.

**Live:** https://unblonded.github.io/quiza/

## Features

- Import by dropping files, picking them, using the paste box, or pressing Ctrl+V anywhere on the library page
- Instant feedback with explanations, or answers revealed at the end
- Keyboard controls: A–D / 1–4 to answer, arrow keys to move
- Results with a full review, retakes, shuffling, and "practise only the ones I missed"
- Back up and restore your library and progress as a JSON file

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

## Run locally

It's static: open `index.html`, or serve the folder:

```
python -m http.server 5173
```
