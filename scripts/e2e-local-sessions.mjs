import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const BASE_URL = process.env.VERITY_URL || "http://localhost:3000";
const CHROME =
  process.env.CHROME_PATH ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const NDA_PDF = path.join(process.cwd(), "test-docs", "mutual-nda.pdf");
const LEASE_PDF = path.join(
  process.cwd(),
  "test-docs",
  "commercial-lease-agreement.pdf"
);
const PORT = 9231;
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "verity-e2e-"));

const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profileDir}`,
    "--no-first-run",
    "--disable-gpu",
    "--hide-scrollbars",
    "--window-size=1440,900",
    "about:blank",
  ],
  { stdio: "ignore" }
);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(fn, timeout = 30000, interval = 300) {
  const start = Date.now();
  let lastError = null;
  while (Date.now() - start < timeout) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await sleep(interval);
  }
  throw new Error(
    `timeout waiting${lastError ? `: ${lastError.message}` : ""}`
  );
}

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

async function main() {
  await waitFor(
    async () => (await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok,
    15000
  );
  const target = await (
    await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, {
      method: "PUT",
    })
  ).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });

  let nextId = 1;
  const pending = new Map();
  const consoleErrors = [];
  const networkUrls = [];

  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(JSON.stringify(message.error)));
      else resolve(message.result);
    } else if (message.method === "Runtime.exceptionThrown") {
      consoleErrors.push(JSON.stringify(message.params.exceptionDetails));
    } else if (message.method === "Runtime.consoleAPICalled") {
      const level = message.params.type;
      if (level === "error") {
        consoleErrors.push(
          message.params.args
            .map((arg) => arg.value ?? arg.description)
            .join(" ")
        );
      }
    } else if (message.method === "Network.requestWillBeSent") {
      networkUrls.push(message.params.request.url);
    }
  };

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  const evalJs = async (expression) => {
    const response = await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (response.exceptionDetails) {
      throw new Error(JSON.stringify(response.exceptionDetails));
    }
    return response.result?.value;
  };

  const uploadFile = async (selector, filePath) => {
    const doc = await send("DOM.getDocument", { depth: -1 });
    const node = await send("DOM.querySelector", {
      nodeId: doc.root.nodeId,
      selector,
    });
    await send("DOM.setFileInputFiles", {
      nodeId: node.nodeId,
      files: [filePath],
    });
  };

  const getInputByPlaceholder = async (placeholderPart, value) => {
    const result = await evalJs(`(() => {
      const inputs = [...document.querySelectorAll('input, textarea')];
      const input = inputs.find((item) => (item.placeholder || '').includes(${JSON.stringify(placeholderPart)}) || (item.getAttribute('aria-label') || '').includes(${JSON.stringify(placeholderPart)}));
      if (!input) return 'missing';
      const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
      setter.call(input, ${JSON.stringify(value)});
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return 'ok';
    })()`);
    assert(result === "ok", `input with ${placeholderPart} not found`);
  };


  await send("Page.enable");
  await send("Runtime.enable");
  await send("DOM.enable");
  await send("Network.enable");
  await send("Network.setBlockedURLs", {
    urls: [
      "https://unpkg.com/*",
      "https://huggingface.co/*",
      "https://fonts.googleapis.com/*",
    ],
  });
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send("Page.navigate", { url: `${BASE_URL}/new` });
  await waitFor(
    () =>
      evalJs(
        `document.readyState === "complete" && !!document.querySelector('input[type=file]')`
      ),
    30000
  );
  await sleep(800);
  await evalJs("window.confirm = () => true");

  // 1. Upload NDA and wait for the document-ready chat state + local save.
  await uploadFile('input[type="file"]', NDA_PDF);
  await waitFor(
    () =>
      evalJs(
        `document.body.innerText.includes("Your document is ready. Ask a question about it below")`
      ),
    30000
  );
  await waitFor(
    () =>
      evalJs(
        `!!document.querySelector('textarea[aria-label="Ask a question about this document"]') && !document.querySelector('textarea[aria-label="Ask a question about this document"]').disabled`
      ),
    10000
  );
  await sleep(1200);

  // 2. Ask a question and wait for the answer.
  await getInputByPlaceholder("Ask anything", "Who are the parties?");
  await sleep(300);
  await evalJs(`document.querySelector('button[type="submit"]')?.click()`);
  await waitFor(
    () =>
      evalJs(
        `document.querySelectorAll('button[title*="Open cited clause"]').length > 0 || document.body.innerText.includes("Sorry, I encountered")`
      ),
    90000
  );
  // Wait for streamed answer text to settle.
  let lastText = "";
  let stable = 0;
  for (let i = 0; i < 120; i++) {
    const currentText = await evalJs("document.body.innerText");
    if (currentText === lastText) stable += 1;
    else {
      stable = 0;
      lastText = currentText;
    }
    if (stable >= 5) break;
    await sleep(400);
  }
  await sleep(1600);
  const loadedText = await evalJs("document.body.innerText");
  assert(
    loadedText.includes("Helix Therapeutics LLC") &&
      loadedText.includes("Orion Ventures Partners LP"),
    "answer should contain original party names after rehydration"
  );

  // 3. Verify IndexedDB contains summary, messages, PDF bytes, and privacy settings.
  const stored = await evalJs(`(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("verity-local");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction("sessions", "readonly");
    const request = tx.objectStore("sessions").getAll();
    const sessions = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return JSON.stringify(sessions.map((session) => ({
      id: session.id,
      title: session.title,
      summaryLen: (session.summary || "").length,
      messageCount: (session.messages || []).length,
      pdfBytes: session.pdfBytes?.byteLength || 0,
      privacyProfile: session.privacy?.profile,
    })));
  })()`);
  const storedSessions = JSON.parse(stored);
  assert(storedSessions.length === 1, `expected 1 local session, got ${storedSessions.length}`);
  assert(storedSessions[0].summaryLen === 0, "summary should not be auto-generated");
  assert(storedSessions[0].messageCount >= 2, "chat messages were not saved to IndexedDB");
  assert(storedSessions[0].pdfBytes > 1000, "PDF bytes were not saved to IndexedDB");
  console.log("Saved session verified:", storedSessions[0]);

  // 4. Reload and verify restored workspace.
  await send("Page.reload", { ignoreCache: true });
  await waitFor(() => evalJs(`document.readyState === "complete"`), 20000);
  await waitFor(
    () =>
      evalJs(
        `document.body.innerText.includes("Who are the parties?") && document.querySelectorAll('.react-pdf__Page').length > 0`
      ),
    30000
  );
  await waitFor(
    () =>
      evalJs(
        `(() => { const input = document.querySelector('textarea[placeholder*="Ask anything"], textarea[aria-label="Ask a question about this document"]'); return input && !input.disabled; })()`
      ),
    30000
  );
  await sleep(1000);
  const restoredText = await evalJs("document.body.innerText");
  assert(restoredText.includes("Who are the parties?"), "restored chat message missing");
  assert(
    restoredText.includes("Helix Therapeutics LLC"),
    "restored answer missing original names"
  );
  const restoredState = await evalJs(
    `JSON.stringify({ pages: document.querySelectorAll('.react-pdf__Page').length, canvases: document.querySelectorAll('canvas').length, inputDisabled: document.querySelector('textarea[aria-label="Ask a question about this document"]')?.disabled })`
  );
  console.log("Restored state:", restoredState);

  // 5. Privacy panel + custom term control.
  await evalJs(
    `[...document.querySelectorAll('header button')].find((b) => b.innerText.startsWith('Privacy'))?.click()`
  );
  await waitFor(
    () => evalJs(`!!document.querySelector('[role="dialog"][aria-label="Privacy preview"]')`),
    5000
  );
  await sleep(400);
  const privacyPanelText = await evalJs(
    `document.querySelector('[role="dialog"][aria-label="Privacy preview"]').innerText`
  );
  assert(
    privacyPanelText.includes("Helix Therapeutics LLC") &&
      privacyPanelText.includes("Cobalt Systems LLC"),
    "privacy panel must show original and alias mappings"
  );
  await getInputByPlaceholder("Custom sensitive term", "Mutual Non-Disclosure");
  await evalJs(
    `[...document.querySelectorAll('[role="dialog"] button')].find((b) => b.innerText === 'Add term')?.click()`
  );
  await sleep(400);
  const customPanelText = await evalJs(
    `document.querySelector('[role="dialog"][aria-label="Privacy preview"]').innerText`
  );
  assert(
    customPanelText.includes("Hide: Mutual Non-Disclosure"),
    "custom term chip was not added"
  );
  await evalJs(
    `[...document.querySelectorAll('[role="dialog"] button')].find((b) => b.innerText === 'Close')?.click()`
  );
  await sleep(300);

  // 6. Sidebar sessions: 3-dot menu rename, upload second document, open first, delete, clear all.
  await evalJs(
    `document.querySelector('button[aria-label="Session options for mutual-nda.pdf"]')?.click()`
  );
  await sleep(200);
  const menuItems = await evalJs(
    `JSON.stringify([...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map((b) => b.innerText.trim()))`
  );
  assert(
    menuItems.includes("Edit session name") && menuItems.includes("Delete session"),
    `session menu should only contain rename/delete, saw ${menuItems}`
  );
  await evalJs(
    `[...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find((b) => b.innerText.includes("Edit session name"))?.click()`
  );
  await sleep(200);
  const renamed = await evalJs(`(() => {
    const input = document.querySelector('aside[aria-label="Sessions sidebar"] input[aria-label="Session title"]');
    if (!input) return 'missing';
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, 'Renamed NDA');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return 'ok';
  })()`);
  assert(renamed === "ok", "rename input missing");
  await sleep(200);
  await evalJs(
    `document.querySelector('button[aria-label="Save session title"]')?.click()`
  );
  await waitFor(
    () => evalJs(`document.body.innerText.includes("Renamed NDA")`),
    5000
  );

  // Upload a second PDF through the hidden chat file input.
  await evalJs("window.confirm = () => true");
  await uploadFile('input[type="file"]', LEASE_PDF);
  await waitFor(
    () => evalJs(`document.body.innerText.includes("commercial-lease-agreement.pdf")`),
    30000
  );
  await sleep(1600);
  const sidebarText = await evalJs(
    `document.querySelector('aside[aria-label="Sessions sidebar"]').innerText`
  );
  assert(
    sidebarText.includes("Renamed NDA") &&
      sidebarText.includes("commercial-lease-agreement.pdf"),
    "sidebar should list both sessions"
  );

  // Open the first session from the sidebar.
  await evalJs(`(() => {
    const buttons = [...document.querySelectorAll('aside[aria-label="Sessions sidebar"] button')];
    const button = buttons.find((b) => b.innerText.includes("Renamed NDA"));
    button?.click();
  })()`);
  await waitFor(
    () =>
      evalJs(
        `document.body.innerText.includes("Renamed NDA") && document.querySelectorAll('.react-pdf__Page').length > 0`
      ),
    30000
  );
  await waitFor(
    () => evalJs(`document.body.innerText.includes("Who are the parties?")`),
    15000
  );
  await sleep(800);

  // Delete the non-current session via its 3-dot menu.
  await evalJs(`window.confirm = () => true`);
  await evalJs(
    `document.querySelector('button[aria-label="Session options for commercial-lease-agreement.pdf"]')?.click()`
  );
  await sleep(200);
  await evalJs(
    `[...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find((b) => b.innerText.includes("Delete session"))?.click()`
  );
  await sleep(800);
  const afterDelete = await evalJs(
    `document.querySelector('aside[aria-label="Sessions sidebar"]').innerText`
  );
  assert(
    !afterDelete.includes("commercial-lease-agreement.pdf"),
    "deleted session should leave the sidebar"
  );

  // Clear all local data.
  await evalJs(
    `[...document.querySelectorAll('aside[aria-label="Sessions sidebar"] button')].find((b) => b.innerText === 'Clear local data')?.click()`
  );
  await sleep(600);
  const afterClearCount = await evalJs(`(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("verity-local");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction("sessions", "readonly");
    const request = tx.objectStore("sessions").count();
    return await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  })()`);
  assert(afterClearCount === 0, "clear all local data left sessions in IndexedDB");
  const clearedText = await evalJs("document.body.innerText");
  assert(
    clearedText.includes("What would you like to review today?"),
    "clear local data should return to the welcome state"
  );

  const workerRequests = networkUrls.filter((url) => url.includes("pdf.worker"));
  assert(
    workerRequests.length > 0 &&
      workerRequests.every((url) => url.startsWith(BASE_URL)),
    `pdf worker must be self-hosted, saw: ${JSON.stringify(workerRequests)}`
  );
  const thirdParty = networkUrls.filter(
    (url) =>
      !url.startsWith(BASE_URL) &&
      !url.startsWith("blob:") &&
      !url.startsWith("data:")
  );
  assert(
    thirdParty.length === 0,
    `unexpected third-party browser requests: ${JSON.stringify(thirdParty)}`
  );

  console.log(
    "Local-first E2E passed: upload, ask, IndexedDB save, reload restore, privacy panel custom term, sidebar rename/open/delete, multi-session, clear-all, self-hosted worker, zero third-party requests."
  );
  if (consoleErrors.length > 0) {
    console.log("Console errors observed:", consoleErrors);
  }

  ws.close();
  chrome.kill();
}

main()
  .catch((error) => {
    console.error(error);
    try {
      chrome.kill();
    } catch {}
    process.exit(1);
  })
  .finally(() => {
    try {
      fs.rmSync(profileDir, { recursive: true, force: true });
    } catch {}
  });
