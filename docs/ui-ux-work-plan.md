# Verity UI/UX Remediation Work Plan

Source findings: Impeccable dual-agent critique (Assessment A design review, Assessment B detector plus technical audit) and UI UX Pro Max searches (Legal Services profile, UX guidelines, Tailwind/Next.js stack rules).
Baseline scores: Defect log 34 findings (P0 1, P1 14, P2 18, P3 1); Design Health 20/40 Acceptable; Technical Audit 8/20 Poor.
Scope: fix all findings in small steps, one issue at a time, with a verification checkpoint after every step.

## Working Rules

- Execute Phase 0 (Local-First Workspace and Privacy Layer) first, in order. Phase 1 starts only after Phase 0 is verified.
- One step equals one small, reviewable change set. Do not bundle unrelated steps.
- Do not commit or push unless the user explicitly asks. Leave each completed step staged or uncommitted as a checkpoint.
- Every step must pass `npx tsc --noEmit` and `npm run lint` before moving on.
- Every UI step must be checked at 1440x900 and 390x844 with headless Chrome against the dev server (never stop the user's `npm run dev`).
- Run the three fixture PDFs (`test-docs/mutual-nda.pdf`, `test-docs/master-services-agreement.pdf`, `test-docs/commercial-lease-agreement.pdf`) through the affected flow before closing a step.
- Regression queries: NDA "what does confidential info mean", "what is excluded from confidential information"; MSA liability cap and termination notice; Lease rent escalation and security deposit.
- Accessibility checks per relevant step: keyboard tab order, Enter/Space activation, visible focus, 4.5:1 text contrast, 3:1 non-text contrast, 44px touch targets on mobile, `prefers-reduced-motion`.
- Default design direction until the user says otherwise: keep the dark shell, add legal editorial character with EB Garamond brief/document titles, warm gold/amber as the evidence accent, and one SVG icon family (Phosphor).
- Local-first promise: PDF parsing, clause extraction, embeddings, and session storage stay on the user's machine. Only redacted text is sent to OpenRouter for summaries, answers, and suggestions. The UI must state this boundary truthfully rather than claiming nothing leaves the device.

## Assumed Decisions

- Keep the dark theme; do not add a light mode unless requested later.
- Local persistence is a core feature: sessions are stored in browser IndexedDB (PDF blob, extracted text, clause metadata, summary, messages, entity map), not `localStorage` (which is too small for PDFs).
- Privacy redaction is mandatory for every OpenRouter call: documents, retrieved excerpts, questions, and chat history are redacted before egress; responses are rehydrated before display.
- Default redaction category set: organizations and party names, individuals, addresses, email addresses, phone numbers, government IDs, account numbers, signature-block names, defined confidential terms and project codenames. Dates and monetary amounts stay readable by default so the model can reason about deadlines and fees; add a Strict profile that masks those too.
- Pseudonym style follows the user's example: invented natural-looking names (`ABC Corp` instead of `Harvard Corp`) with a consistent, collision-checked per-document mapping that supports aliases and possessives. Keep the alias generator swappable for structured tokens if model distortion appears in testing.
- Restored sessions rehydrate the server clause graph from locally stored data; the browser copy remains the source of truth.
- Adopt Phosphor SVG icons and remove emoji/glyph icons.
- Adopt legal citation grammar (`§2.1, p.1`) for all user-facing citations.
- Use the clause graph already built for document-aware suggestions and source cards.
- Self-hosting the pdf.js worker and verifying offline/local asset behavior moves into Phase 0 because the local-first privacy promise cannot depend on a CDN.

## Phase 0 - Top Priority: Local-First Workspace and Privacy Layer

Status: implemented and verified with `npm run test:privacy` and `npm run test:e2e-local` (details below).

Goal: make Verity a local-first legal review workspace. Documents, clause graph, embeddings, summaries, chat history, and session metadata stay on the user's machine. Every LLM request sends only redacted text with consistent invented aliases, and every streamed response is rehydrated back to real names before the user sees it.

Architecture summary:
- Storage: browser IndexedDB per session stores PDF bytes, extracted pages/clauses, summary, messages with citations, active citation, redaction entity map, and schema version. Do not use `localStorage` for blobs or long chats.
- Restore: reopening a session restores the UI immediately from IndexedDB and lazily re-indexes the server clause graph from stored local data via a local API route; if the server is unavailable, the session opens read-only.
- Privacy gate: a single server-side privacy boundary wraps every OpenRouter call (`/api/summarize`, `/api/ask`, suggestions, retries), redacts outbound messages, buffers streamed chunks for alias rehydration, and returns rehydrated text plus local citation metadata.
- Truthful copy: the product says "processed and stored locally; only redacted text is sent for AI analysis", never "nothing leaves your machine".

### Step P01 - Define the privacy boundary and redaction policy
- Findings: new core feature; related F18, F31, F32.
- Files: new `docs/privacy-boundary.md`, `src/lib/openrouter.ts`, API routes.
- Do: inventory every outbound network call (OpenRouter, fonts, model/worker downloads, any future analytics); list every data field that can reach each destination; define a category table for redaction with default vs strict profiles and user add/allowlist rules; define what is stored locally, what is sent, log redaction rules, and the error path if redaction fails. No document-derived text may leave without passing the privacy gate.
- Acceptance: written boundary doc matches actual network calls; every OpenRouter call site is listed and owned by a single wrapper; local-first product copy is agreed before code changes.

### Step P02 - Harden local-only assets and remove runtime CDN dependency
- Findings: F31 (P2), local-first prerequisite.
- Files: `src/components/PDFCanvasViewer.tsx`, `Dockerfile`, `next.config.ts`, `public/` or bundler worker URL.
- Do: self-host/copy `pdf.worker.min.mjs` from local `pdfjs-dist`; confirm embedding model cache warming; confirm fonts are build-time only; verify no runtime request to unpkg, Hugging Face, or any telemetry endpoint during normal use; document first-run model download behavior.
- Acceptance: with external network blocked except localhost and OpenRouter, PDF rendering still works; network panel shows zero third-party asset requests; existing embedding tests still pass.

### Step P03 - Build local IndexedDB session repository
- Findings: new core feature; F29 foundation.
- Files: new `src/lib/localStore.ts`, new types in `src/lib/types.ts`, tests.
- Do: implement a versioned IndexedDB wrapper for sessions using native IndexedDB (no new dependency unless needed): keys, schema version/migration hook, PDF bytes as ArrayBuffer/Blob, pages/extracted text, clause graph snapshot, summary, messages, active citation, redaction entity map, timestamps; add quota/unavailable/private-mode error handling; expose create/list/load/update/rename/delete/clearAll.
- Acceptance: unit/integration check round-trips a fixture PDF, long chat, summary, and entity map; handles quota errors without crashing; no `localStorage` used for PDF/chat data.

### Step P04 - Auto-save and restore the active session
- Findings: new core feature; partial F29.
- Files: `src/app/page.tsx`, `src/components/ChatInterface.tsx`, `src/lib/localStore.ts`.
- Do: create a session on upload; debounce-save document, summary (including streamed partials), messages, active citation, and entity map; restore latest/selected session on load; regenerate PDF object URL from stored bytes and revoke old URLs; clear in-flight writes on reset/delete; never save raw API keys.
- Acceptance: reloading the tab restores PDF preview, summary, chat transcript, and citations; closing and reopening browser keeps session; deleting a session removes its IndexedDB data and object URLs.

### Step P05 - Rehydrate the server clause graph for restored sessions
- Findings: new core feature; F29.
- Files: new local API route (e.g. `src/app/api/restore-document/route.ts` or reuse `extract-text`), `src/lib/vectorStore.ts`, `src/app/page.tsx`.
- Do: store chunker/embedding schema version with each session; on restore send stored local text/PDF data to a localhost API that rebuilds clause nodes and embeddings in memory, returns the new `documentId`, and preserves chunk indices when schema matches; if version changed, re-chunk locally and reconcile stored citations; if indexing fails, open the session read-only with a clear status message.
- Acceptance: after a full browser reload and a Next.js server restart, opening a stored session allows asking a question; citation clicks still map to the correct page and clause; schema mismatch shows a clear re-index notice rather than wrong highlights.

### Step P06 - Build the local session library UI
- Findings: new core feature; F29, F32 partial.
- Files: `src/components/SessionLibrary.tsx`, `src/app/page.tsx`, top bar.
- Do: add a recent documents/sessions view with file name, date, page count, preview snippet; actions New document, Open, Rename, Delete, Clear all local data; show storage usage/quota warning; confirm deletion; explain "Stored only in this browser"; keyboard and mobile accessible; respect the existing layout and mobile single-pane flow.
- Acceptance: user can switch between at least two sessions; deleting one does not affect another; Clear all asks confirmation and empties IndexedDB; mobile library is usable at 390px.

### Step P07 - Add local persistence and offline regression tests
- Findings: new core feature.
- Files: new test/script in `test-docs` or `scripts`, `docs/ui-ux-work-plan.md` run notes.
- Do: automate a reload/server-restart session restore test, multi-session isolation test, quota/disabled-IndexedDB fallback test, and an offline check that the PDF viewer still renders; verify no original document text leaves the machine in these flows.
- Acceptance: tests pass against fixture docs; failures produce actionable UI states; results attached to final report.

### Step P08 - Build deterministic local sensitive-entity extractor
- Findings: new core feature; privacy layer.
- Files: new `src/lib/privacy/entities.ts`, `src/lib/privacy/policy.ts`, `src/lib/chunker.ts` metadata reuse.
- Do: extract entities locally with no network calls: party/organization names from recitals and signature blocks (suffix patterns Inc., LLC, Corp., Ltd., LP, LLP, etc.), individuals/signatories, postal addresses, emails, phone numbers, SSNs/EINs/government IDs, account/routing numbers, project codenames, defined confidential terms; collect canonical entities with all surface forms and aliases, longest-match priority; organize by category with default/strict profiles and user overrides. Optional local Transformers.js NER model can be added later if deterministic extraction misses entities; do not use an external LLM/NER API.
- Acceptance: fixture NDA/MSA/Lease extract parties, signatories, addresses, emails, and defined terms; a synthetic PII fixture extracts IDs/phones/emails; tests assert no external request occurs during extraction.

### Step P09 - Build consistent pseudonym mapping
- Findings: new core feature; privacy layer.
- Files: new `src/lib/privacy/aliases.ts`, `src/lib/types.ts`.
- Do: generate invented natural-looking per-document aliases (e.g. `Harvard Corp` -> `ABC Corp`) that preserve entity type/suffix shape; guarantee uniqueness and no collision with original document tokens or citation labels; map all surface forms/short names/possessives consistently; make generation deterministic from session/document id so summary and Q&A use the same aliases after reload; persist the mapping with the local session; include inverse lookup table for rehydration.
- Acceptance: the same entity always maps to the same alias across summary, Q&A, and restored sessions; no alias equals a real entity or citation marker; unit tests cover duplicate names, short names, possessives, and name collisions.

### Step P10 - Route all outbound LLM calls through the redaction gate
- Findings: new core feature; related F18, F14 privacy logs.
- Files: `src/lib/privacy/redact.ts`, `src/lib/openrouter.ts`, `src/app/api/summarize/route.ts`, `src/app/api/ask/route.ts`, any suggestion endpoint.
- Do: wrap `generateChatCompletion` and `streamChatCompletion` (or a single client facade) in a redaction boundary; redact full document text for summaries, retrieved context and chunk metadata labels for Q&A, user questions, and chat history; preserve `[Chunk #N]` / `[cite:N]` markers and system instructions; redact section headings/titles; scrub raw prompt/document text from error logs; fail closed (do not call OpenRouter if redaction throws); pass session/entity map context into the route so aliases are stable.
- Acceptance: captured outbound request payloads for all three fixture docs contain zero original sensitive entity strings; all routes use the wrapper (grep confirms no direct OpenRouter client calls); redaction failure returns a clear local error and makes no network request.

### Step P11 - Rehydrate streamed responses back to real names
- Findings: new core feature; partial F14/F30 streaming.
- Files: new `src/lib/privacy/rehydrate.ts`, `src/lib/openrouter.ts`, `src/components/ChatInterface.tsx`, `/api/summarize`.
- Do: reverse-map aliases to originals in both non-streaming and streaming responses; buffer trailing chunks that could be a partial alias (up to longest alias length), handle case-insensitive/possessive/plural/markdown-formatted forms, flush at end of stream, preserve citations and markdown tables; detect unresolved aliases the model altered and report locally in a privacy audit log rather than showing fake names; keep streaming latency imperceptible for normal text.
- Acceptance: synthetic responses split across chunk boundaries rehydrate exactly; multi-turn answers and summaries show real names; citations remain clickable and correct; no raw alias leaks into visible UI in test cases.

### Step P12 - Add privacy transparency and user controls
- Findings: new core feature; related F32, F18.
- Files: new `src/components/PrivacyPanel.tsx`, `src/components/ChatInterface.tsx`, `src/app/page.tsx`.
- Do: show a calm privacy status chip and "What leaves this device" preview listing outgoing redacted text/aliases (`Harvard Corp` -> `ABC Corp`) locally; let users add/remove sensitive terms, choose Standard vs Strict profile, allowlist fields, and inspect redaction counts; never send original terms in preview; keep controls accessible and keyboard usable.
- Acceptance: before sending, user can see the redacted preview; adding a custom term masks it in summary and Q&A; Strict mode masks dates/amounts; toggling does not mutate stored original document.

### Step P13 - Build adversarial privacy test suite
- Findings: new core feature.
- Files: new test fixtures, mock OpenRouter server/fetch capture tests, `src/lib/privacy/*`, `docs`.
- Do: test all fixture PDFs and synthetic PII docs (orgs, people, addresses, emails, phones, SSNs, EINs, accounts, codenames, defined terms); capture outbound request bodies via mocked fetch and assert original sensitive strings never appear; test streaming rehydration with chunk boundaries, summaries, multi-turn history, restored sessions, custom terms, Strict mode, prompt-injection text in documents, and model-altered aliases; ensure raw document data never reaches external endpoints or error logs.
- Acceptance: privacy test suite is green and wired into the normal check commands; explicit negative check proves the redaction gate fails closed if entity extraction throws.

### Step P14 - Align trust copy and docs with the local-first promise
- Findings: F18, F32, local-first core.
- Files: `README.md`, UI footer/help, `docs/privacy-boundary.md`.
- Do: update copy to accurately state "Files are processed and stored locally in your browser. Only redacted excerpts are sent to OpenRouter for AI analysis."; document where local data lives and how to clear it; reinforce "not legal advice"; remove outdated "OpenRouter RAG"/"OCR" claims; explain redaction profiles.
- Acceptance: visible footer and help copy match actual behavior; README instructions cover local sessions, clear-all, first-run embedding model cache, and privacy limits.

## Phase 0 Checkpoint

- Restored sessions survive reload and server restart with correct PDF, summary, chat, citations, and highlights.
- Outbound OpenRouter requests never contain original sensitive entity strings from any fixture or synthetic PII test.
- Streamed and non-streamed summaries/answers rehydrate original names cleanly with correct citations.
- PDF viewer works offline with no third-party CDN request.
- User can inspect aliases/redaction policy locally, add custom terms, switch policies, and clear local data.

## Phase 1 - Blocking and structural foundation

Status: implemented and verified (see Phase 1-3 run notes at the end of this file).

### Step 01 - Fix mobile workspace layout
- Findings: F1 (P0), B responsive P1.
- Files: `src/app/page.tsx`, `src/components/DocumentViewer.tsx`, `src/components/ChatInterface.tsx`.
- Do: use `h-dvh w-full` instead of `h-screen w-screen`; below `lg` render one pane at a time behind a sticky `Chat | Document` segmented switch; have citation clicks switch to Document and show a `Back to chat` control; keep file identity visible in mobile header.
- Acceptance: at 390x844 the PDF page is readable full width; chat and viewer can be switched in one tap; citation click opens the correct page with a visible return path; no horizontal overflow at 320px, 390px, 768px.

### Step 02 - Design token foundation and dead-code cleanup
- Findings: B theming P2, F16 partial, F33 partial, dead components, 163 hardcoded hex colors.
- Files: `src/app/globals.css`, all components, delete unused `src/components/PDFUpload.tsx` and `src/components/DocumentSummary.tsx`, `src/components/ErrorBoundary.tsx`.
- Do: replace raw hex utilities with semantic tokens (`bg-bg`, `bg-surface`, `text-text-main`, `text-text-muted`, `border-border`, `accent-evidence`, etc.); define one type scale and radius/shadow scale; migrate `ErrorBoundary` to tokens; remove dead light-theme duplicates.
- Acceptance: `rg '#[0-9A-Fa-f]{6}' src` shows only token definitions; UI renders pixel-identical on the dark theme except the fixed ErrorBoundary; unused imports/components removed; lint and tsc pass.

### Step 03 - Contrast and typography scale cleanup
- Findings: F24 (P2), B contrast P1, B tiny-text warnings.
- Files: `src/app/globals.css`, `src/components/ChatInterface.tsx`, `src/components/PDFCanvasViewer.tsx`, `src/app/page.tsx`.
- Do: ensure muted text is at least 4.5:1 on every surface (placeholder `#8F8F8F` on `#2F2F2F` is 4.14:1); raise minimum metadata to 12px and body/disclaimer copy to 14px; remove per-bubble timestamps or reveal on hover; fix the page badge background and text contrast.
- Acceptance: all muted/placeholder/badge pairs measure at least 4.5:1; no text under 12px remains; URL detector returns 0 `tiny-text` warnings at both viewports.

### Step 04 - Restore text selection and copy actions
- Findings: F2 (P1), F30 partial (copy/export).
- Files: `src/app/page.tsx`, `src/components/ChatInterface.tsx`, `src/components/PDFCanvasViewer.tsx`.
- Do: remove `select-none` from app root, chat, and PDF viewer; keep it only on chrome labels/buttons; allow PDF text-layer selection; add `Copy` on assistant answers and summary.
- Acceptance: user can select and copy an answer, summary paragraph, and PDF clause text; buttons have visible focus and success feedback.

### Step 05 - Restore usable scrollbars
- Findings: F3 (P1).
- Files: `src/app/globals.css`.
- Do: remove global scrollbar hiding; add slim low-contrast scrollbars for chat and PDF panes that reveal on hover/focus, scoped to scrollable regions.
- Acceptance: chat and PDF panes show scroll indicators on desktop and mobile; wheel, keyboard, and scrollbar drag all work.

### Step 06 - Fix streaming scroll behavior and markdown re-parse cost
- Findings: F4 (P1), B performance P3.
- Files: `src/components/ChatInterface.tsx`.
- Do: auto-scroll only when user is near the bottom; use instant scroll while streaming; add a `Jump to latest` pill when scrolled up; throttle or batch streamed token updates and memoize message markdown rendering.
- Acceptance: reading the top of a long summary is not interrupted by streaming; `Jump to latest` returns to bottom; typing/streaming does not repeatedly re-parse entire transcripts in a tight loop.

### Step 07 - Make document replacement safe and leak-free
- Findings: F5 (P1), F28 (P2), B object URL/AbortController P2.
- Files: `src/app/page.tsx`, `src/components/ChatInterface.tsx`.
- Do: rename `Reset Document` to `New document`; confirm before discarding a conversation; clear hidden file input value after selection/reset; revoke old object URLs on reset/replace; track an incrementing upload generation or AbortController so stale streams cannot write state after reset; allow opening another PDF via explicit replace flow.
- Acceptance: Reset asks for confirmation when chat exists; choosing the same file twice works; repeated uploads do not leak object URLs; interrupted uploads do not overwrite the next document.

### Step 08 - Isolate chat state between documents
- Findings: F6 (P1), B cross-document leakage P1.
- Files: `src/app/page.tsx`, `src/components/ChatInterface.tsx`.
- Do: key chat state by document identity or clear messages, active citation, error state, and history on every new upload/reset; block drag-drop replacement while processing or route through the confirm flow; ensure `/api/ask` history never includes another document's turns or error messages.
- Acceptance: upload NDA, ask a question, then upload MSA; MSA chat starts empty and `/api/ask` sends no NDA history; stale citation highlight is cleared.

## Phase 2 - Core legal review UX

Status: implemented and verified (see Phase 1-3 run notes at the end of this file).

### Step 09 - Promote summary to a persistent structured brief
- Findings: F7 (P1), B heading hierarchy P2.
- Files: `src/app/page.tsx`, `src/components/ChatInterface.tsx`, new `DocumentBrief` component.
- Do: separate persistent `Summary` and `Chat` workspace regions or tabs; give the brief its own type scale (18-20px title, 14-15px body, 65ch measure), section hierarchy, collapse control, and `Back to summary`; render summary headings as `h2`/`h3` not `h1`/`h3`; keep summary visible when asking questions.
- Acceptance: calling up a summary never buries it inside a chat bubble; heading order is `h1` -> `h2` -> `h3` without skips; summary remains reachable after several chat turns; desktop screenshot shows a clearly readable brief column.

### Step 10 - Replace chunk-index citations with legal citations and source cards
- Findings: F8 (P1), F9 (P1), F34 partial.
- Files: `src/components/ChatInterface.tsx`, `src/app/api/ask/route.ts`, `src/components/DocumentViewer.tsx`, `src/components/PDFCanvasViewer.tsx`.
- Do: display source metadata as `§2.1, p.1` (or `Section 4, p.2`) rather than `[7]`; add hover/focus excerpt preview and a `Sources` row under each answer with section, page, excerpt, and `Open in PDF`; convert summary `[Section 3.1]` references into the same citation component where a matching source exists; render unresolved citations explicitly as `source unavailable`; give citations unique `aria-label`s; remove the `[7] .` spacing gap.
- Acceptance: every answer citation names section and page; hover/focus reveals excerpt; clicking citation scrolls and highlights exact clause; unresolved citation is visibly marked; no internal chunk IDs visible in chat.

### Step 11 - Add live regions, landmarks, and status announcements
- Findings: F10 (P1), B live regions P2.
- Files: `src/app/page.tsx`, `src/components/ChatInterface.tsx`, `src/components/PDFCanvasViewer.tsx`.
- Do: add `role="alert"` to error banners and chat errors; add `role="status" aria-live="polite"` to upload/extraction/summary/ask status; add `aria-busy` during loading; label chat and document panes as landmarks (`aria-label`/`role="region"`); announce citation jumps (`Highlighted §2.1 on page 1`) and search result counts.
- Acceptance: screen-reader audit announces upload progress, stream completion, errors, and citation jumps; document has one `<header>`, one `<main>`, labeled regions.

### Step 12 - Restore visible keyboard focus and semantic zoom reset
- Findings: F11 (P1), F12 partial.
- Files: `src/components/ChatInterface.tsx`, `src/components/PDFCanvasViewer.tsx`, `src/app/globals.css`.
- Do: add a global `:focus-visible` ring (2px amber/white with offset) on all interactive controls; remove bare `focus:outline-none` unless replaced; convert Reset Zoom `<span onClick>` into a native `<button type="button">` with `aria-label`; verify Enter/Space on every control.
- Acceptance: full keyboard tab walk shows visible focus on every button/input/citation/suggestion; zoom reset works with keyboard; no keyboard traps.

### Step 13 - Label inputs and icon controls
- Findings: F13 (P1), F12 partial.
- Files: `src/components/ChatInterface.tsx`, `src/components/PDFCanvasViewer.tsx`, `src/app/page.tsx`.
- Do: add `sr-only` labels or `aria-label` to chat input, PDF search, send, zoom buttons, reset zoom, error dismiss, search clear; make dismiss/clear buttons at least 24x24 CSS px with `aria-label="Dismiss error"` / `aria-label="Clear search"`.
- Acceptance: accessibility tree shows meaningful names for every interactive element; no unnamed icon-only buttons; placeholder is not the only label.

### Step 14 - Enforce touch target sizes
- Findings: F12 (P1), UI UX Pro Max touch-target rule.
- Files: `src/components/ChatInterface.tsx`, `src/components/PDFCanvasViewer.tsx`, `src/app/page.tsx`.
- Do: make send, zoom, search clear, error dismiss, citation chips, and suggestion chips at least 44x44px hit areas on mobile (visual size can stay compact); add spacing between adjacent targets.
- Acceptance: measured hit boxes in headless Chrome at 390x844 are at least 44px on mobile primary controls; no overlapping targets.

### Step 15 - Build honest error recovery and retry flows
- Findings: F14 (P1), F17 partial, B server errors.
- Files: `src/app/page.tsx`, `src/components/ChatInterface.tsx`, `src/app/api/ask/route.ts`.
- Do: replace false success/rate-limit copy with explicit error state components; preserve failed question/draft and offer Retry/Regenerate; add Retry for summary; exclude error messages from conversation history; show plain-language causes without raw HTTP status strings.
- Acceptance: simulated summary 500 shows retry action and no "successfully indexed"; simulated chat 500 shows Retry without polluting history; error text has `role="alert"`.

### Step 16 - Make PDF and ErrorBoundary failures recoverable
- Findings: F16 (P2).
- Files: `src/components/PDFCanvasViewer.tsx`, `src/components/ErrorBoundary.tsx`, `src/app/layout.tsx`, `src/components/DocumentViewer.tsx`.
- Do: scope an error boundary around the viewer; show dark-themed error card with Retry viewer, Open text view, and New document; restyle global ErrorBoundary with tokens and a non-destructive recovery option; hide dev error details in production.
- Acceptance: forcing PDF load error leaves chat/session alive and offers Retry and text view; ErrorBoundary uses dark theme and offers reload/workspace recovery.

### Step 17 - Move upload errors inline and remove raw statuses
- Findings: F17 (P2).
- Files: `src/app/page.tsx`, `src/components/ChatInterface.tsx`.
- Do: show invalid-type/size/extraction errors directly below the upload CTA/drop area with `Choose another PDF`; reserve global banner for fatal errors; hide raw status codes; make dismiss button labeled and sized.
- Acceptance: upload a non-PDF/text-only error and see inline recovery action near the upload control; no `Extracting failed with status` text exposed.

### Step 18 - Add upfront scanned-PDF guidance and fix metadata
- Findings: F15 (P1), metadata OCR claim.
- Files: `src/components/ChatInterface.tsx`, `src/app/layout.tsx`, `src/lib/pdf.ts`/`src/app/api/extract-text/route.ts` error copy, `README.md`.
- Do: state before upload that text-selectable PDFs are required and scans need OCR; reword scanned-PDF rejection in plain language with next steps; correct metadata description that claims OCR; optionally add OCR fallback note or link.
- Acceptance: welcome state communicates PDF limits; scanned-PDF test returns clear actionable message; metadata no longer claims OCR support.

### Step 19 - Rewrite implementation jargon and add trust copy
- Findings: F18 (P2), F32 partial.
- Files: `src/app/page.tsx`, `src/components/ChatInterface.tsx`, `src/components/PDFCanvasViewer.tsx`, `src/components/DocumentViewer.tsx`.
- Do: replace "OpenRouter RAG", "indexing document vectors", "side-by-side clause inspector", "Visual PDF Document Inspector" with outcome language; footer becomes "AI-generated analysis. Not legal advice. Review with a licensed attorney."; add visible processing/retention statement and help entry point.
- Acceptance: no vendor/infra jargon in visible UI; disclaimer is at least 14px and readable; privacy/retention copy present.

## Phase 3 - Verification, viewer maturity, and workflow polish

Status: implemented and verified (see Phase 1-3 run notes at the end of this file).

### Step 20 - Keep citation highlight persistent and calm
- Findings: F23 (P2), F21 partial.
- Files: `src/components/PDFCanvasViewer.tsx`.
- Do: remove 7-second auto-clear; keep highlight until another citation is clicked or user dismisses it with an explicit close button; replace pulsing citation badge with a static non-pulsing chip using a Phosphor icon; announce highlight state via live region.
- Acceptance: highlight persists beyond 7s; explicit dismiss works; badge uses SVG icon and no pulse; badge presence no longer collapses filename group.

### Step 21 - Consolidate document chrome and add page navigation
- Findings: F21 (P2), F22 (P2).
- Files: `src/app/page.tsx`, `src/components/PDFCanvasViewer.tsx`.
- Do: show document identity in one place; keep toolbar filename/truncation with `title`; move page label out of PDF content into toolbar or page gaps; add `Page X of Y` input/jump; keep current page visible while scrolling.
- Acceptance: no overlay badge covers PDF header; filename remains visible with citation badge; page jump works; responsive toolbar wraps cleanly.

### Step 22 - Upgrade PDF search
- Findings: F20 (P2), B performance search re-render.
- Files: `src/components/PDFCanvasViewer.tsx`.
- Do: add match count, no-results state, next/previous via Enter/Shift+Enter, auto-scroll to first match, distinct search highlight color (not citation amber), debounce input, expose search on small viewports, label input.
- Acceptance: multi-word and single-word search shows count and cycles matches; no-results visible; typing is debounced; search works at 390px.

### Step 23 - Make text/PDF view switch reachable
- Findings: F27 (P2).
- Files: `src/components/DocumentViewer.tsx`.
- Do: add visible `PDF | Text` segmented control in viewer header; allow text fallback on PDF error; persist choice while document loaded.
- Acceptance: user can switch between rendered PDF and extracted text; selected state is accessible; PDF error state offers text view.

### Step 24 - Simplify welcome state
- Findings: F26 (P2).
- Files: `src/components/ChatInterface.tsx`, `src/app/page.tsx`.
- Do: hide disabled composer until document is loaded; collapse three repeated upload instructions into one headline, one sentence, one primary button, one helper line with PDF/size/text-selectable hint; optional "Try sample NDA" affordance if sample data is added.
- Acceptance: welcome has one clear primary action; no dead input bar; mobile layout has no clipped helper text.

### Step 25 - Make suggested questions document-aware and one-click
- Findings: F19 (P2), F30 partial.
- Files: `src/components/ChatInterface.tsx`, clause graph metadata/`src/lib/chunker.ts` or API helper.
- Do: generate 3-4 suggestions from document section titles/defined terms (e.g., "What survives termination?", "What is the governing law?"); one click sends directly or clearly labels fill action; show 2-3 follow-up chips after answers; prevent starting suggestions during active stream.
- Acceptance: NDA shows NDA-specific suggestions, MSA shows MSA-specific suggestions; clicking a suggestion runs the question in one action; max 4 choices visible.

### Step 26 - Respect reduced motion and fix layout animation
- Findings: F25 (P2), B transition P3.
- Files: `src/app/globals.css`, `src/app/page.tsx`, `src/components/ChatInterface.tsx`, `src/components/PDFCanvasViewer.tsx`.
- Do: add `@media (prefers-reduced-motion: reduce)` disabling pulse, smooth scroll, and long transitions; make loaded-file dot static; reserve animation for real loading; replace width-animating split transition with transform/opacity or motion-safe grid transition.
- Acceptance: with emulated reduced motion, no pulsing/smooth-scroll/500ms width animation; loaded dot static; split transition does not trigger layout thrash.

### Step 27 - Upgrade composer and answer actions
- Findings: F30 (P2), F14 partial, F2 copy.
- Files: `src/components/ChatInterface.tsx`.
- Do: auto-growing `<textarea>` with Enter send / Shift+Enter newline; add Stop generation via AbortController for summary/ask; keep composer usable while answering; add Copy, Retry, Regenerate actions on assistant messages; add keyboard shortcut support (`Cmd/Ctrl+Enter` send, `Esc` clear highlight/search, `/` focus PDF search).
- Acceptance: long legal question supports newlines; Stop halts stream; Copy copies clean answer; Retry/Regenerate works; shortcuts do not fire inside inputs incorrectly.

### Step 28 - Add unload guard for in-flight work
- Findings: F29 (P2), Phase 0 follow-up.
- Files: `src/app/page.tsx`, `src/components/ChatInterface.tsx`.
- Do: add `beforeunload` confirmation while a PDF is processing, a summary/answer stream is active, or unsaved local changes are pending; local session restore is delivered in Phase 0 Steps P03-P06 and must not be duplicated here.
- Acceptance: refresh during upload or streaming warns before leaving; completed sessions reopen from the local library without a warning; local data is cleared only through explicit library actions.

### Step 29 - Moved to Phase 0
- Self-hosting the pdf.js worker is required for the local-first privacy promise and is now Step P02.

### Step 30 - Virtualize PDF pages and batch rendering
- Findings: B performance eagers PDF P2.
- Files: `src/components/PDFCanvasViewer.tsx`.
- Do: render only visible/near-visible pages with IntersectionObserver or windowing; keep text layer available for citation page; avoid full re-render of all pages on search input (debounce/search separate).
- Acceptance: a 30+ page PDF loads without mounting all canvases; scrolling renders pages on demand; citation jump still loads target page and highlights correctly.

### Step 31 - Enforce server upload validation
- Findings: B integrity P2.
- Files: `src/app/api/extract-text/route.ts`.
- Do: validate base64 length/decoded byte size (20MB max), verify `%PDF-` magic header, reject malformed input with 400/413 JSON; enforce reasonable request body limit.
- Acceptance: oversized, non-base64, and non-PDF payloads return clean 4xx errors without PDF parsing or embedding work; valid test PDFs still extract.

### Step 32 - Establish legal editorial identity and icon system
- Findings: F33 (P2), F18/F34 partial.
- Files: `src/app/layout.tsx`, `src/app/globals.css`, components, `package.json` if Phosphor icons added.
- Do: add EB Garamond for brief/document titles with Geist for UI chrome; adopt one Phosphor icon set (`MagnifyingGlass`, `FileText`, `Upload`, `X`, `Plus`, `Minus`, etc.); replace emoji pin and glyph minus/plus/close; define warm gold evidence accent and restrained chrome; keep contrast ratios verified.
- Acceptance: no emoji/glyph icons remain in UI chrome; typography hierarchy uses tokens and readable measures; citation/highlight accent is consistent; visual regression screenshots reviewed at desktop and mobile.

### Step 33 - Add help, privacy, limits, and shortcut documentation
- Findings: F32 (P2), F15/F19 partial.
- Files: `src/components/ChatInterface.tsx`, `src/app/page.tsx`, new help popover/component.
- Do: add persistent `?`/How it works popover covering clickable citations, PDF search, shortcuts, processing/retention, OCR limits, and not-legal-advice guidance; keep citation help always accessible.
- Acceptance: help is keyboard accessible with focus trap/return focus; content matches actual product behavior; privacy/retention statement is visible.

### Step 34 - Final citation and micro-interaction cleanup
- Findings: F34 (P3), remaining polish.
- Files: `src/components/ChatInterface.tsx`, `src/components/PDFCanvasViewer.tsx`, `src/app/globals.css`.
- Do: remove whitespace before punctuation in citation rendering; remove `hover:scale-105` from inline citation; align citation marker baseline; check hover/focus/disabled states on all controls; remove any stale copy or dead code.
- Acceptance: rendered answer shows `§2.1, p.1.` without stray spaces or layout shift; no inline transform jitter; full regression pass clean.

### Step 35 - Final full-regression verification
- Findings: all.
- Do: run `npx tsc --noEmit`, `npm run lint`, detector source and URL scans, headless Chrome CDP flow on all three fixtures at 1440x900 and 390x844, keyboard-only walkthrough, reduced-motion check, blocked-CDN offline PDF check, server payload rejection check.
- Acceptance: detector URL scans return 0 findings; no P0/P1 from the critique remains reproducible; all fixture questions return grounded answers with correct `§section, p.page` citations and exact highlights; mobile flow complete; report results to the user.

## Finding-to-Step Coverage Map

- Core local-first sessions and privacy redaction -> Steps P01-P14 (Phase 0, execute first)
- New: local storage of PDFs, summaries, chats, restore, session library -> Steps P03-P07
- New: outbound redaction, alias mapping, streaming rehydration, privacy controls -> Steps P01, P08-P14
- F1 -> Step 01
- F2 -> Step 04
- F3 -> Step 05
- F4 -> Step 06
- F5 -> Step 07
- F6 -> Step 08
- F7 -> Step 09
- F8 -> Step 10
- F9 -> Step 10
- F10 -> Step 11
- F11 -> Step 12
- F12 -> Steps 12, 13, 14
- F13 -> Steps 13
- F14 -> Steps 15, 27
- F15 -> Step 18
- F16 -> Step 16
- F17 -> Steps 15, 17
- F18 -> Steps P14, 19
- F19 -> Step 25
- F20 -> Step 22
- F21 -> Steps 20, 21
- F22 -> Step 21
- F23 -> Step 20
- F24 -> Step 03
- F25 -> Step 26
- F26 -> Step 24
- F27 -> Step 23
- F28 -> Step 07
- F29 -> Steps P03-P07, 28
- F30 -> Steps 04, 25, 27
- F31 -> Step P02
- F32 -> Steps P12, P14, 19, 33
- F33 -> Step 32
- F34 -> Steps 10, 34
- Tokens/hex/dead components -> Step 02
- Object URL/AbortController/cross-document leak -> Steps 07, 08
- Eager PDF render/search re-render -> Steps 22, 30
- Upload payload validation -> Step 31
- Per-token markdown re-parse -> Step 06
- Metadata OCR claim -> Step 18
- UI UX Pro Max legal editorial/typography/icon guidance -> Steps 03, 19, 32
- Local-first assets/offline worker/truthful privacy copy -> Steps P01, P02, P14

## Suggested Checkpoints

- After Phase 0: local session restore across reload and server restart works; outbound OpenRouter payloads contain zero original sensitive entity strings; streamed and non-streamed responses rehydrate original names; privacy preview/controls and clear-all work; PDF viewer works offline with no CDN.
- After Phase 1: mobile usable, keyboard/focus/labels/contrast fixed, document lifecycle safe, copy/scroll/status working.
- After Phase 2: persistent brief, legal citations/source cards, error recovery, scanned-PDF guidance, plain-language trust copy.
- After Phase 3: viewer maturity, suggestions, motion, composer, offline worker verification, virtualization, server validation, legal identity, help, final regression.

## Notes

- Execution order: Phase 0 is top priority and must ship first (two core features: local-first workspace persistence and privacy redaction/rehydration). Only then work through Phase 1, Phase 2, and Phase 3 one issue at a time.
- Estimated effort: Phase 0 (Steps P01-P14) is the new core product foundation; Phase 1 (Steps 01-08) is the structural and accessibility core; Phase 2 (Steps 09-19) is the product UX core; Phase 3 (Steps 20-35, minus Step 29 moved to P02) is viewer maturity, resilience, performance, and polish.
- No product files were changed by the critique run other than saving the critique snapshot under `.impeccable/critique/`.
- The work plan assumes the user wants all findings addressed; if scope needs trimming, stop after Phase 2 and treat Phase 3 as follow-up.

## Phase 1-3 Run Notes

All Phase 1, Phase 2, and Phase 3 steps (Steps 01-08, 09-19, and 20-35, with Step 29 completed in Phase 0) are implemented and verified.

- Phase 1: mobile Chat/Document panes at below-lg with sticky segmented switch; semantic tokens and deleted dead components; contrast and typography scale cleanup (no UI text under 12px, body/disclaimer copy 14px+); text selection and copy actions; scoped slim scrollbars; throttled streaming updates with memoized markdown and near-bottom auto-scroll; safe document replacement, confirmations, URL cleanup, upload generation guards; chat state isolated by session and error messages excluded from history.
- Phase 2: persistent Brief/Chat workspace tabs with DocumentBrief, heading hierarchy, collapse/copy/Back to summary, and document-aware question suggestions; legal citation labels (`§2.1, p.1`), hover/focus excerpt chips, source cards, summary section-reference conversion, and explicit `source unavailable`; live regions, landmarks, aria-busy, and announcements; visible focus rings and native zoom controls; accessible labels and 44px mobile hit areas; plain-language errors with summary Retry, chat Retry/Regenerate, draft preservation; recoverable PDF viewer and global ErrorBoundary; inline upload errors with Choose another PDF; upfront scanned-PDF/OCR guidance and corrected metadata; plain outcome copy plus visible privacy/retention statement.
- Phase 3: persistent dismissible citation highlight with static chip; consolidated viewer toolbar with page jump and current-page tracking; debounced multi-word PDF search with count, next/previous, distinct highlight color, and no-results state; PDF/Text segmented view switch with text fallback; simplified welcome state; document-aware one-click suggestions and follow-ups; reduced-motion support and removal of width-animating layout transitions; auto-growing composer, Enter/Shift+Enter/Cmd+Enter, Stop generation for summary and answers, Copy/Retry/Regenerate, `/` and `Esc` shortcuts; beforeunload guard for in-flight work and pending local saves; virtualized PDF pages with placeholders; server upload validation (size, base64, `%PDF-` header, corrupt input); EB Garamond editorial titles with Phosphor icon family and evidence accent; accessible help dialog with focus trap; citation punctuation and micro-interaction cleanup.

### Verification Results

- `npx tsc --noEmit`: passed.
- `npm run lint`: passed.
- `npm run test:privacy`: passed (fixtures, synthetic PII, profiles, gate, streaming rehydration, fail-closed checks, Rehydra engine selection).
- `npm run test:context`: passed (identity/greeting guards, full document context, retrieval fallback, outline, history trimming).
- `npm run test:e2e-local`: passed (upload, structured brief, Q&A, IndexedDB save, reload restore, privacy panel custom term, sidebar rename/open/delete, multi-session, clear-all, self-hosted worker, zero third-party requests).
- Headless Chrome 1440x900 and 390x844 flows on all three fixture PDFs: legal citation chips (`§11.2, p.5`, `§2.1, p.1`, etc.), sources, citation highlight persistence/dismissal, mobile viewer switch and return, zero horizontal overflow at 320/390/768px, no console errors, no UI text below 12px.
- Synthetic checks: 30-page PDF virtualization mounted 2 pages initially and rendered page 20/30 on jump; server rejected missing/invalid base64, non-PDF, corrupt PDF, and oversized validation paths with clean 4xx JSON; summary retry and chat retry/regenerate preserved draft without duplicating user turns; help dialog trapped focus and returned focus on Escape; beforeunload guard active during summary and cleared after save settled; reduced-motion media disabled transitions/pulse; zero external runtime requests; source scan found hex colors only in token definitions and no emoji/glyph icons.

### Follow-up Theme Update

- Replaced the dark shell with a bright ChatGPT-style light theme at user request: white canvas, one soft warm sidebar/card surface, charcoal text, soft warm borders, fresh green accent (`#0c755b`), warm amber evidence accent for citations, soft shadows, light scrollbars, and green text selection.
- Reduced the neutral palette to a few warm tones; all text/background pairs retain at least 4.5:1 contrast and controls remain accessible.

### Follow-up Interaction Refinement

- Merged the summary directly into the chat transcript (removing the separate Summary/Chat tabs and DocumentBrief view) so upload immediately generates the summary as Verity's first message and users can ask questions below it.
- Made the header and composer float over the chat content with transparent gradient fades and floating borderless input instead of boxed bars; simplified welcome boxes.
- Added `VerityAvatar` using `public/butterfly.svg` for Verity messages and `public/blob.svg` while thinking/searching, with accent-colored masked shapes, 1.5 line-height sizing, continuous blob rotation, and a spring-based crossfade/morph.
- Swapped PDF zoom and PDF/Text view switch order so the PDF/Text switch stays at the right edge in both views.
- Restored spring motion with `@react-spring/web` for sidebar width, message/summary entrances, avatar transitions, and modal entrances, plus spring hover/press styling on interactive chips and controls.

### Summary Generation Stall Fix

- Bounded OpenRouter requests with `VERITY_LLM_TIMEOUT_MS` (default 60s) and a 35s streaming idle timeout, aborting upstream calls and returning a retryable 504 instead of leaving the brief spinner active forever.
- Added optional chaining and error-chunk handling for stream chunks so malformed provider chunks cannot throw an uncaught TypeError.
- Added a client watchdog (75s response / 45s stream idle), per-run summary IDs so cleanup cannot leave `isSummarizing` stuck, and explicit Retry summary messaging on timeout.
- Verified against a mock provider that never responds: `/api/summarize` returns 504 and the UI shows the summary error card with Retry in ~2s using a 1.5s test timeout.

### Follow-up UI Cleanup

- Sources now expand from a compact `Sources (N)` dropdown button instead of showing a list by default.
- Removed the pages/Local badge from the chat title, the PDF filename from the PDF/text pane header, the sidebar privacy preview button and lock icon, the chat retention footer line, the top-right privacy shield icon, the Guide eyebrow in the help modal, and heuristic Standard/Strict profile buttons from privacy preview.
- Added a compact enhanced strict-redaction toggle in privacy preview that uses the on-device model and notes the one-time ~265 MB download.
- Made suggestion pills smaller, turned the composer into a full-width capsule with a raised surface background, changed the placeholder to "Ask anything", and added a hover/focus pill tooltip for collapsed sidebar session icons.

### Follow-up Layout, Highlight, and Zoom Fix

- Closed the empty band above the PDF controls by moving the floating chat header into the chat pane only and letting the PDF pane use the full height; added a matching soft toolbar shadow and removed the pane title.
- Removed the paperclip from the composer and centered the textarea and send/stop controls inside the capsule.
- Citation highlights now clear automatically after three seconds; removed the dismiss X button and Escape highlight dismissal.
- Reworked trackpad/touch pinch zoom to use a compositor transform preview and commit the final scale once per gesture, eliminating canvas redraw flicker.
- Replaced the sidebar toggle with custom rounded open/closed panel icons.
- Centered the Verity avatar with the generating/no-summary summary text.

### Follow-up Ask-First Workflow

- Removed automatic brief generation on upload and the summary message UI; big documents now go straight to chat with a "document is ready" prompt and suggested questions, avoiding slow or failing summary requests on large context windows.
- Updated welcome copy to plain language and removed summary mentions and technical jargon.
- Removed the green composer focus outline while keeping the text entry usable.
- Made the PDF toolbar and text-view header sticky floating gradient bars using the same `floating-chrome-top` shadow/fade as the chat header.
- Vertically centered the Help modal title.

### Follow-up Session Management, Routing, and Background Actions

- Sidebar session hover now exposes only a 3-dot menu with "Edit session name" and "Delete session"; the sidebar footer floats over the session list with the same gradient fade/shadow as the chat composer.
- New chat now lives at `/new` (`/` redirects to it); new-document, clear-all, delete-active, and missing-session navigation all return to `/new`.
- Questions and retries continue in the background when switching sessions or starting a new chat; streaming updates are persisted to IndexedDB and reattach to the active chat when returning to the session.
