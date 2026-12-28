# Verity Privacy Boundary

Verity is designed as a local-first legal review workspace.

## Local-Only Processing and Storage

These stay on the user's machine and never leave it:

- Uploaded PDF bytes, extracted text, clause graph, chunk metadata, and embeddings.
- PDF parsing and clause extraction (`unpdf`), embedding generation (`Xenova/all-MiniLM-L6-v2` via Transformers.js), and vector retrieval.
- Session data stored in browser IndexedDB (`verity-local`): PDF bytes, extracted text, chunks, summary, chat messages, active citation, privacy settings, and entity map-derived preview state.
- PDF rendering assets: pdf.js worker is served from `/pdf.worker.min.mjs` in the app itself.

## Outbound Network Calls

| Destination | Data | Purpose | Required |
|---|---|---|---|
| `openrouter.ai` (or `OPENROUTER_BASE_URL` override) | Redacted prompt text only: redacted document text for summaries; redacted retrieved excerpts, redacted question, and redacted chat history for Q&A | LLM summary and Q&A via `openrouter/free` | Yes for AI features |
| Hugging Face Hub | Embedding model weights download on first run when `.cache/transformers` is empty; optional Rehydra quantized NER model (~265 MB) download when the user enables Enhanced privacy protection | Local model downloads | One-time; embedding model warmed in Docker builds; Rehydra only on opt-in |
| Localhost Next.js API routes | PDF/extracted text sent from browser to the local server that runs in the same app/container | Local PDF extraction, indexing, privacy preview, and LLM proxying | Yes |

There are no analytics or telemetry calls from the app.

## Enhanced Privacy Engine (Rehydra, opt-in)

- Off by default: Verity uses deterministic built-in legal/PII recognizers.
- When enabled from the home screen, Verity downloads Rehydra's quantized multilingual NER model (~265 MB) into the OS cache (`~/Library/Caches/rehydra/models/quantized` on macOS, `~/.cache/rehydra/models/quantized` on Linux) and runs it locally through ONNX Runtime.
- Rehydra adds local NER detection for free-form person names, organizations, and locations, merged with our built-in legal recognizers. The existing natural-alias mapping, outbound gate, and streaming rehydration remain in use.
- If the model is missing, download fails, or Rehydra inference errors, API requests fall back to built-in redaction and never send unredacted text. The `X-Privacy-Engine` response header reports `rehydra` or `builtin`.
- Remove the cached model with `DELETE /api/privacy/model` if needed.

## Redaction Gate

All OpenRouter requests are wrapped by `src/lib/openrouter.ts` (`generateChatCompletion` and `streamChatCompletion`). The gate fails closed: if a privacy context is missing or extraction/redaction throws, no request is sent.

### Outbound flow

1. Build a deterministic entity map from the full document text plus the active privacy options.
2. Replace every sensitive surface form with a consistent invented alias (for example `Harvard Corp` -> `ABC Corp`, `Helix Therapeutics LLC` -> `Cobalt Systems LLC`).
3. Redact system prompts, document context, user question, and chat history before constructing the API request.
4. Preserve citation markers (`[Chunk #N]`, `[cite:N]`) and system instructions so grounding still works.

### Inbound flow

1. Non-streaming and streaming responses pass through `PrivacyContext.rehydrate` / `createStreamRehydrator`.
2. Streaming rehydration buffers partial aliases across chunk boundaries and flushes at stream end.
3. User-visible summaries, answers, and citation labels show original names; the model never receives them.

### Default Categories (Standard Profile)

- Organizations and party names
- Individuals and signature-block names
- Postal addresses
- Email addresses
- Phone numbers
- Government IDs (SSN/EIN patterns)
- Account and routing numbers
- Project codenames
- User-defined custom terms
- Users can mark detected entities as "Keep original" (allowlist) locally

### Strict Profile

Also masks dates and monetary amounts so the model reasons over aliases instead of exact values.

### Known Limitations

- Redaction is deterministic and heuristic; unusual entity formats or names without organizational suffixes may not be detected automatically.
- Users can add custom sensitive terms in the Privacy panel before sending.
- Original documents and unredacted summaries remain in browser IndexedDB on the user's device until deleted through the session library; use "Clear all local data" to remove them.
- The privacy promise applies when Verity runs locally (localhost or a local container). A public remote deployment would send PDFs to the host for local parsing, so the UI must not claim "documents never leave your machine" without that deployment context.

## Session Storage Schema

- Database: IndexedDB `verity-local`, object store `sessions`, key `id`.
- Record fields: `schemaVersion`, `chunkerVersion`, `title`, `fileName`, timestamps, `pdfBytes`, `documentText`, `chunks`, `totalPages`, `summary`, `messages`, `activeChunkIndex`, `privacy`.
- On restore, stored browser data is the source of truth; the server clause graph is lazily re-indexed from local data via `/api/extract-text`. If re-indexing fails, the session opens read-only.
- Chunker/embedding schema mismatches update the chunk index and warn that prior citation highlights may need a fresh question.
