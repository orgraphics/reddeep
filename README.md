# Reddeep

**Extract, structure, and summarize Reddit discussions with AI, without leaving Reddit page.**

Some Reddit threads are enormous — hundreds or thousands of comments spanning multiple nested reply chains. Reading through all of them takes forever. Reddeep solves this by extracting the full discussion, generating a clean Markdown document, and sending it to an AI (Ollama or Gemini) for a structured summary with key insights, sentiment analysis, and actionable takeaways.
---
## Credits

This project was built and vibe-coded with **OR**.
---

## Features

- **Extract** — Captures the full comment tree from any Reddit thread with a single click
- **Structure** — Generates professional Markdown preserving the reply hierarchy and metadata
- **Summarize** — Sends to AI for a structured report: executive summary, key insights, consensus, disagreements, sentiment, best comments, important quotes, risks, opportunities, and more
- **Chat** — Ask follow-up questions about the discussion using RAG-based context retrieval
- **Export** — Save discussions and reports as `.md` files
- **Local or Cloud** — Works with local Ollama or cloud Google Gemini
<img width="2485" height="1542" alt="Screenshot 2026-07-19 213745" src="https://github.com/user-attachments/assets/2f830506-556d-4d1e-afb8-b80da68d49d0" />
---


https://github.com/user-attachments/assets/fd5c987d-2ca3-4399-a09c-788d6ab4676b


---

## How It Works

1. Navigate to any Reddit discussion page
2. Click the Reddeep extension icon → **Extract**
3. The page refreshes and the full discussion is captured
4. Click **Analyze** to generate an AI report
5. A floating window opens with the report and a chat panel
6. Chat with the AI about the discussion, ask for deeper analysis, translations, or anything else

---

## Quick Start

### Build

```bash
npm install
npm run build
```

### Load in Chrome

1. Open `chrome://extensions`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked**
4. Select the `dist/` folder inside the project

### Configure

Click the extension icon → **Settings**:

- **AI tab** — Select your provider (Ollama / Gemini)
- **Ollama tab** — Set your server URL (default: `http://localhost:11434`). If you get 403 errors, restart Ollama with:  
  ```
  $env:OLLAMA_ORIGINS="*" ; ollama serve
  ```
- **Gemini tab** — Enter your API key from https://aistudio.google.com/apikey

---

## Requirements

- Chrome / Chromium browser
- Node.js 18+ (for building)
- **Ollama** (optional) — Download from https://ollama.ai
- **Gemini API key** (optional) — Get one free at https://aistudio.google.com/apikey

---

## Project Structure

```
src/
├── background/          # Service worker — handles AI requests, settings
├── popup/               # Extension popup UI
├── floatingWindow/      # AI report + chat floating window
├── content/             # Content script injected into Reddit pages
├── extractors/          # Site-specific extractors (Reddit)
├── ai/
│   └── providers/
│       ├── ollama/      # Ollama provider
│       └── gemini/      # Gemini provider
├── auth/                # Authentication manager
├── chat/                # Chat engine with RAG context retrieval
├── markdown/            # Markdown generation
├── storage/             # Chrome Storage API wrapper
├── styles/              # TailwindCSS + theme variables
├── utils/               # Logger, errors, helpers
└── icons/               # Extension icons
```

---

## Development

```bash
npm run build        # Full build (TypeScript check + Vite + esbuild)
npm run build:quick  # Quick build (skip type check)
```

---

## Known Issues

- **Gemini provider** — Streaming responses may have intermittent issues. Non-streaming analysis works. A fix is planned for a future release "maybe".
- **Ollama CORS** — Requires `OLLAMA_ORIGINS=*` environment variable when running `ollama serve`. See the Settings → Ollama panel for details.

---
## License

MIT

---

## Credits

This project was built and vibe-coded with **OR**.
