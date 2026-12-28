# Verity - Legal Document Analyzer

A local-first Next.js application for reviewing legal PDF documents. PDF parsing, clause-graph indexing, local embeddings, and session storage stay on your machine; only redacted text is sent to OpenRouter for AI summarization and grounded Q&A, then restored to original names before display.

## Features

- **Local-First Session Workspace**: PDFs, extracted text, clause metadata, summaries, and chat history are stored in browser IndexedDB and restored across reloads. Session library supports open, rename, delete, and clear-all local data.
- **Privacy Redaction Layer**: Every OpenRouter request passes through a fail-closed privacy gate that replaces sensitive entities (organizations, people, addresses, contact details, IDs, accounts, codenames, custom terms) with consistent invented aliases. Streamed responses are rehydrated back to original names. Includes Standard/Strict profiles and a local privacy preview panel.
- **Optional Enhanced Redaction (Rehydra)**: A home-screen toggle enables local Rehydra NER (~265 MB one-time model download) for free-form names, organizations, and addresses, merged with built-in legal rules. Off by default; falls back to built-in redaction if unavailable.
- **Local PDF Ingestion**: Server-side text extraction for text-selectable PDFs (scans need OCR first); the pdf.js worker is self-hosted for offline use.
- **Per-Document Clause Graph & Hybrid RAG**: Atomic section/clause chunking (never merged across section boundaries), local Transformers.js embeddings, BM25 + dense hybrid retrieval with defined-term and section-number boosts, and 1-hop cross-reference expansion.
- **AI Legal Summarization**: Key obligations, rights, liabilities, deadlines, payment terms, and termination clauses powered by OpenRouter LLMs.
- **Grounded Interactive Q&A**: Chat interface with a persistent Verity legal-assistant system prompt, legal-form citations (`§2.1, p.1`), hover/focus excerpt previews, source cards, and persistent clause highlighting. The context engine supplies the full labeled clause graph when it fits the budget, with document outline plus retrieved excerpts for large documents; model-identity and greeting questions are handled locally to keep the assistant in scope.
- **Full Context Engine**: Builds every request from the Verity identity guard, session summary, full document clause context (or outline plus hybrid-retrieved excerpts for large files), trimmed conversation history, and the privacy-redacted question.
- **Structured Brief and Document-Aware Suggestions**: Summaries live in a persistent Brief tab with editorial typography, collapse/copy controls, and `Back to summary` navigation. Chat suggests document-specific questions and follow-ups derived from section titles and defined terms.
- **Polished Viewer and Workspace**: Responsive mobile Chat/Document panes, virtualized PDF pages with page jumping, multi-word search with match count and cycling, PDF/Text view switching, keyboard shortcuts, help dialog, recoverable errors, and accessible focus/live-region support.
- **Free AI Models**: Chat and summarization routed through the OpenRouter Free Models Router (`openrouter/free`); embeddings run locally in-process with `Xenova/all-MiniLM-L6-v2` via Transformers.js (zero API cost).

---

## Getting Started

### 1. Prerequisites

- **Node.js**: v18.18+ or v20+
- **OpenRouter API Key**: Obtain a key from [openrouter.ai](https://openrouter.ai/keys)

### 2. Installation

```bash
git clone <repository-url>
cd verity
npm install
```

### 3. Environment Configuration

Create a `.env.local` file from `.env.example`:

```bash
cp .env.example .env.local
```

Add your OpenRouter credentials:

```env
OR_API_KEY=sk-or-v1-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

### 4. Run Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Architecture

```
verity/
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── extract-text/route.ts   # Validated local PDF parsing + indexing
│   │   │   ├── privacy/                # Privacy preview, model status/download endpoints
│   │   │   ├── summarize/route.ts      # Privacy-gated legal summarizer
│   │   │   └── ask/route.ts            # Full-context grounded Q&A
│   │   ├── layout.tsx                  # Root layout (EB Garamond + Geist)
│   │   ├── page.tsx                    # New-chat route
│   │   └── ses/                        # Session routes (/ses?=<id>, /ses/<id>)
│   ├── components/
│   │   ├── VerityApp.tsx               # Workspace shell, mobile panes, session state
│   │   ├── AppSidebar.tsx              # Local session library controls
│   │   ├── ChatInterface.tsx           # Grounded Q&A, suggestions, composer actions
│   │   ├── DocumentBrief.tsx           # Persistent structured summary tab
│   │   ├── DocumentViewer.tsx          # PDF/text viewer wrapper and error recovery
│   │   ├── PDFCanvasViewer.tsx         # Virtualized pdf.js viewer, search, page jump
│   │   ├── LegalMarkdown.tsx           # Legal citation rendering in markdown
│   │   ├── CitationChip.tsx            # Legal citation chip with excerpt preview
│   │   ├── SourceCards.tsx             # Sources row under answers
│   │   ├── PrivacyPanel.tsx            # Local redaction preview and controls
│   │   ├── HelpPanel.tsx               # How-it-works, privacy, shortcuts guide
│   │   └── ErrorBoundary.tsx           # Global UI error boundary
│   └── lib/
│       ├── chunker.ts                  # Structure-aware clause-graph chunking
│       ├── citations.ts                # Legal citation labels and markup conversion
│       ├── clipboard.ts                # Clipboard copy with fallback
│       ├── contextEngine.ts            # Identity prompt, full context, local replies
│       ├── embeddings.ts               # Local Transformers.js embeddings (all-MiniLM-L6-v2)
│       ├── errors.ts                   # Plain-language error mapping
│       ├── localStore.ts               # IndexedDB session repository
│       ├── openrouter.ts               # Privacy-gated OpenRouter client
│       ├── pdfHighlight.ts             # Clause highlight and PDF search matching
│       ├── pdf.ts                      # Server-side PDF extraction
│       ├── privacy/                    # Entity extraction, aliases, streaming rehydration
│       ├── suggestions.ts              # Document-aware question suggestions
│       ├── types.ts                    # Shared TypeScript definitions
│       └── vectorStore.ts              # In-memory clause graph, hybrid retrieval
├── docs/privacy-boundary.md            # Local data and outbound redaction contract
├── public/pdf.worker.min.mjs           # Self-hosted pdf.js worker
├── Dockerfile                          # Multi-stage production container
└── package.json
```

---

## API Endpoints

- `POST /api/extract-text`: Accepts `{ fileBase64, fileName }`. Extracts text, builds atomic clause nodes, creates local vector embeddings, stores them in the in-memory clause graph, and returns `{ documentId, text, totalPages, chunkCount }`.
- `POST /api/summarize`: Accepts `{ documentId, documentText, privacy? }`. Redacts document text, generates structured legal analysis via the privacy-gated OpenRouter client, and rehydrates streamed output.
- `POST /api/ask`: Accepts `{ documentId, question, documentText?, history?, privacy? }`. Runs hybrid clause-graph retrieval, redacts outgoing context/history/question, injects relevant clause excerpts into the prompt, and returns `{ answer, sources: [...] }` with rehydrated text.

## Privacy and Local Sessions

- Browser IndexedDB (`verity-local`) stores sessions. `/` always opens a new chat; opening a session uses `/ses?=<session_id>` (and `/ses/<session_id>` also works), so reloading or sharing a session URL restores that session.
- Use the left sidebar to start a new chat and to open, rename, or delete saved sessions, or to clear local data.
- The header or sidebar **Privacy** panel previews redacted text, shows entity aliases, supports Standard/Strict profiles, custom sensitive terms, and local "Keep original" allowlisting.
- The **?** button in the header opens the guide covering citations, PDF search, shortcuts, privacy/retention, OCR limits, and not-legal-advice guidance.
- Documents are processed and stored locally in this browser; only redacted text is sent to the AI service. Use Clear local data to remove saved sessions.
- First run downloads the local embedding model into `.cache/transformers` unless already cached (Docker builds warm the cache).
- The local-first guarantee assumes you run Verity on localhost or a local container. See `docs/privacy-boundary.md` for the complete data-flow contract.

## Testing

- `npm run test:privacy`: fixture and synthetic PII redaction, Standard/Strict profiles, custom/allowlist terms, outbound payload capture against a mock OpenRouter server, streaming rehydration across chunk boundaries, multi-turn history redaction, Rehydra engine selection, and fail-closed gate checks.
- `npm run test:context`: identity/greeting guards, full document context, large-document retrieval fallback with outline, and history trimming.
- `npm run test:e2e-local`: requires the dev server running at `http://localhost:3000` and Chrome; verifies upload, structured brief, chat Q&A, legal citations, IndexedDB persistence, reload restore, privacy panel custom terms, session rename/open, clear-all, self-hosted PDF worker, and zero third-party browser requests.

## Docker Deployment

Build and run with Docker:

```bash
docker build -t verity .
docker run -p 8080:8080 -e OR_API_KEY=your_key verity
```

---

## License

MIT License
