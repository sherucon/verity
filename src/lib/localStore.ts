import { ChatMessageRecord, LocalSession, LocalSessionSummary } from "./types";

const DB_NAME = "verity-local";
const DB_VERSION = 1;
const STORE_NAME = "sessions";

export const LOCAL_SESSION_SCHEMA_VERSION = 1;

export class LocalStorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LocalStorageError";
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;

function browserHasIndexedDb(): boolean {
  return typeof window !== "undefined" && typeof indexedDB !== "undefined";
}

function openDatabase(): Promise<IDBDatabase> {
  if (!browserHasIndexedDb()) {
    return Promise.reject(
      new LocalStorageError("IndexedDB is not available in this browser.")
    );
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (error) {
      reject(
        new LocalStorageError(
          error instanceof Error ? error.message : "Unable to open IndexedDB."
        )
      );
      return;
    }

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("updatedAt", "updatedAt");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(
        new LocalStorageError(
          request.error?.message || "Unable to open local session storage."
        )
      );
    };
    request.onblocked = () => {
      reject(new LocalStorageError("Local session storage is blocked by another tab."));
    };
  });

  return dbPromise;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        new LocalStorageError(
          request.error?.message || "Local session storage request failed."
        )
      );
  });
}

function withStore<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => Promise<T>
): Promise<T> {
  return openDatabase().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, mode);
        const store = tx.objectStore(STORE_NAME);
        let result: T;
        let resultReady = false;

        operation(store)
          .then((value) => {
            result = value;
            resultReady = true;
          })
          .catch((error) => {
            reject(error);
            try {
              tx.abort();
            } catch {
              // transaction already finished
            }
          });

        tx.oncomplete = () => {
          if (resultReady) resolve(result);
        };
        tx.onerror = () => {
          reject(
            new LocalStorageError(
              tx.error?.message || "Local session storage transaction failed."
            )
          );
        };
        tx.onabort = () => {
          reject(
            new LocalStorageError(
              tx.error?.message || "Local session storage transaction was aborted."
            )
          );
        };
      })
  );
}

function normalizeSession(record: LocalSession): LocalSession {
  return {
    ...record,
    schemaVersion: record.schemaVersion || LOCAL_SESSION_SCHEMA_VERSION,
    messages: Array.isArray(record.messages) ? record.messages : [],
    chunks: Array.isArray(record.chunks) ? record.chunks : [],
    privacy: record.privacy || {
      profile: "standard",
      engine: "builtin",
      customTerms: [],
      allowTerms: [],
    },
  };
}

export async function listSessions(): Promise<LocalSessionSummary[]> {
  const records = await withStore<LocalSession[]>("readonly", (store) =>
    requestToPromise(store.getAll())
  );
  return records
    .map((record) => {
      const session = normalizeSession(record);
      const lastMessageAt =
        session.messages.length > 0
          ? Math.max(
              ...session.messages.map((message) =>
                Number.isFinite(message.timestamp)
                  ? message.timestamp
                  : session.createdAt
              )
            )
          : session.createdAt;
      return {
        id: session.id,
        title: session.title || session.fileName || "Untitled document",
        fileName: session.fileName,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        lastMessageAt,
        totalPages: session.totalPages,
        messageCount: session.messages.length,
        summaryPreview: (session.summary || "").replace(/\s+/g, " ").trim().slice(0, 140),
      };
    })
    .sort(
      (a, b) =>
        b.lastMessageAt - a.lastMessageAt || b.createdAt - a.createdAt
    );
}

export async function getSession(id: string): Promise<LocalSession | null> {
  const record = await withStore<LocalSession | undefined>("readonly", (store) =>
    requestToPromise(store.get(id))
  );
  return record ? normalizeSession(record) : null;
}

const writeQueues = new Map<string, Promise<void>>();

function enqueueWrite(id: string, task: () => Promise<void>): Promise<void> {
  const previous = writeQueues.get(id) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  writeQueues.set(id, next);
  return next.finally(() => {
    if (writeQueues.get(id) === next) writeQueues.delete(id);
  });
}

export async function putSession(session: LocalSession): Promise<void> {
  const payload: LocalSession = normalizeSession({
    ...session,
    schemaVersion: LOCAL_SESSION_SCHEMA_VERSION,
  });
  // Ensure the payload is structured-cloneable before handing it to IndexedDB.
  const safePayload: LocalSession = {
    ...payload,
    pdfBytes:
      payload.pdfBytes instanceof ArrayBuffer
        ? payload.pdfBytes
        : new Uint8Array(payload.pdfBytes as unknown as ArrayBuffer).buffer,
    messages: JSON.parse(JSON.stringify(payload.messages)),
    chunks: JSON.parse(JSON.stringify(payload.chunks)),
    privacy: JSON.parse(JSON.stringify(payload.privacy)),
  };
  await enqueueWrite(payload.id, async () => {
    await withStore<IDBValidKey>("readwrite", (store) =>
      requestToPromise(store.put(safePayload))
    );
  });
}

export async function updateSessionMessages(
  id: string,
  messages: ChatMessageRecord[]
): Promise<void> {
  await enqueueWrite(id, async () => {
    await withStore<undefined>("readwrite", async (store) => {
      const record = await requestToPromise<LocalSession | undefined>(
        store.get(id)
      );
      if (!record) return undefined;
      const session = normalizeSession(record);
      await requestToPromise(
        store.put({
          ...session,
          messages,
          updatedAt: Date.now(),
        })
      );
      return undefined;
    });
  });
}

export async function deleteSession(id: string): Promise<void> {
  await enqueueWrite(id, async () => {
    await withStore<undefined>("readwrite", (store) =>
      requestToPromise(store.delete(id))
    );
  });
}

export async function clearSessions(): Promise<void> {
  await Promise.allSettled(Array.from(writeQueues.values()));
  await withStore<undefined>("readwrite", (store) =>
    requestToPromise(store.clear())
  );
}

export async function getStorageEstimate(): Promise<{
  usage: number;
  quota: number;
} | null> {
  if (typeof navigator === "undefined" || !navigator.storage?.estimate) {
    return null;
  }
  try {
    const estimate = await navigator.storage.estimate();
    return {
      usage: estimate.usage ?? 0,
      quota: estimate.quota ?? 0,
    };
  } catch {
    return null;
  }
}
