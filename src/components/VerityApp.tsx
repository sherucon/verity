"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ChatInterface from "@/components/ChatInterface";
import DocumentViewer from "@/components/DocumentViewer";
import DocumentBrief from "@/components/DocumentBrief";
import AppSidebar from "@/components/AppSidebar";
import PrivacyPanel from "@/components/PrivacyPanel";
import HelpPanel from "@/components/HelpPanel";
import {
  FileTextIcon,
  HelpIcon,
  MessageSquareIcon,
  PanelRightIcon,
  ShieldIcon,
  XIcon,
} from "@/components/icons";
import {
  ChatMessageRecord,
  DocumentChunk,
  ExtractTextResponse,
  LocalSession,
  LocalSessionSummary,
  PrivacyModelStatus,
  PrivacySettings,
} from "@/lib/types";
import {
  clearSessions,
  deleteSession,
  getSession,
  listSessions,
  LOCAL_SESSION_SCHEMA_VERSION,
  putSession,
} from "@/lib/localStore";
import { CHUNKER_VERSION } from "@/lib/chunker";
import { buildPrivacyContext, sanitizeTerms } from "@/lib/privacy";
import {
  friendlyErrorFromException,
  friendlyErrorFromResponse,
} from "@/lib/errors";
import { formatCitationLabel } from "@/lib/citations";

const PRIVACY_ENGINE_STORAGE_KEY = "verity-privacy-engine";

const DEFAULT_PRIVACY_SETTINGS: PrivacySettings = {
  profile: "standard",
  engine: "builtin",
  customTerms: [],
  allowTerms: [],
};

function normalizePrivacySettings(
  input?: Partial<PrivacySettings> | null
): PrivacySettings {
  return {
    profile: input?.profile === "strict" ? "strict" : "standard",
    engine: input?.engine === "rehydra" ? "rehydra" : "builtin",
    customTerms: sanitizeTerms(input?.customTerms),
    allowTerms: sanitizeTerms(input?.allowTerms),
  };
}

function isMobileViewport(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(max-width: 1023px)").matches
  );
}

function parseSessionIdFromLocation(): string | null {
  if (typeof window === "undefined") return null;
  const pathname = window.location.pathname.replace(/\/+$/, "") || "/";
  const pathMatch = pathname.match(/^\/ses\/([^/]+)$/);
  if (pathMatch) return decodeURIComponent(pathMatch[1]);

  if (pathname === "/ses") {
    const rawSearch = window.location.search.replace(/^\?/, "");
    if (rawSearch.startsWith("=") && rawSearch.length > 1) {
      const value = rawSearch.slice(1).split("&")[0];
      if (value) return decodeURIComponent(value);
    }
    const params = new URLSearchParams(window.location.search);
    const known =
      params.get("id") ||
      params.get("session") ||
      params.get("session_id") ||
      params.get("sid");
    if (known) return known;
    const entries = Array.from(params.entries());
    if (entries.length === 1) {
      const [key, value] = entries[0];
      if (key === "" && value) return value;
      if (!value && key) return key;
    }
  }
  return null;
}

function sessionUrl(id: string | null): string {
  return id ? `/ses?=${encodeURIComponent(id)}` : "/";
}

function navigateToSessionUrl(id: string | null, replace = false) {
  if (typeof window === "undefined") return;
  const url = sessionUrl(id);
  if (window.location.pathname + window.location.search === url) return;
  if (replace) {
    window.history.replaceState({}, "", url);
  } else {
    window.history.pushState({}, "", url);
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export default function VerityApp({
  initialSessionId,
}: {
  initialSessionId: string | null;
}) {
  const [documentId, setDocumentId] = useState<string>("");
  const [documentText, setDocumentText] = useState<string>("");
  const [chunks, setChunks] = useState<DocumentChunk[]>([]);
  const [summary, setSummary] = useState<string>("");
  const [totalPages, setTotalPages] = useState<number>(1);
  const [fileName, setFileName] = useState<string>("");
  const [pdfDataUrl, setPdfDataUrl] = useState<string>("");
  const [activeChunkIndex, setActiveChunkIndex] = useState<number | null>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [uploadError, setUploadError] = useState<string>("");
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionTitle, setSessionTitle] = useState<string>("");
  const [sessionCreatedAt, setSessionCreatedAt] = useState<number | null>(null);
  const [pdfBytes, setPdfBytes] = useState<ArrayBuffer | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessageRecord[]>([]);
  const [privacy, setPrivacy] = useState<PrivacySettings>(
    DEFAULT_PRIVACY_SETTINGS
  );
  const [enginePreference, setEnginePreference] = useState<
    "builtin" | "rehydra"
  >("builtin");
  const [modelStatus, setModelStatus] = useState<PrivacyModelStatus | null>(
    null
  );
  const [serverPrivacyCount, setServerPrivacyCount] = useState<number | null>(
    null
  );
  const [sessions, setSessions] = useState<LocalSessionSummary[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [viewerOpen, setViewerOpen] = useState<boolean>(true);
  const [mobilePane, setMobilePane] = useState<"chat" | "document">("chat");
  const [workspaceView, setWorkspaceView] = useState<"brief" | "chat">("brief");
  const [isSummarizing, setIsSummarizing] = useState<boolean>(false);
  const [summaryError, setSummaryError] = useState<string>("");
  const [announcement, setAnnouncement] = useState<string>("");
  const [isAnswering, setIsAnswering] = useState<boolean>(false);
  const [hasPendingLocalChanges, setHasPendingLocalChanges] =
    useState<boolean>(false);
  const [showPrivacy, setShowPrivacy] = useState<boolean>(false);
  const [showHelp, setShowHelp] = useState<boolean>(false);
  const [storageWarning, setStorageWarning] = useState<string>("");
  const [sessionNotice, setSessionNotice] = useState<string>("");
  const [isRestoring, setIsRestoring] = useState<boolean>(false);
  const [isReadOnly, setIsReadOnly] = useState<boolean>(false);

  const dragCounter = useRef(0);
  const pdfUrlRef = useRef<string | null>(null);
  const activeRequestRef = useRef(0);
  const summaryAbortRef = useRef<AbortController | null>(null);
  const pendingSaveRef = useRef<LocalSession | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const lastSaveRef = useRef(0);
  const enginePreferenceRef = useRef<"builtin" | "rehydra">("builtin");
  const pendingEnableRef = useRef(false);

  const revokePdfUrl = useCallback(() => {
    if (pdfUrlRef.current) {
      URL.revokeObjectURL(pdfUrlRef.current);
      pdfUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!isMobileViewport()) return;
    const timer = window.setTimeout(() => setSidebarOpen(false), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    return () => {
      revokePdfUrl();
    };
  }, [revokePdfUrl]);

  const refreshSessions = useCallback(async () => {
    try {
      const list = await listSessions();
      setSessions(list);
    } catch (err) {
      setStorageWarning(
        err instanceof Error
          ? err.message
          : "Local session storage is unavailable in this browser."
      );
    }
  }, []);

  const buildSessionRecord = useCallback((): LocalSession | null => {
    if (!sessionId || !pdfBytes || !fileName) return null;
    if (!documentText && chunks.length === 0) return null;
    const now = Date.now();
    return {
      id: sessionId,
      schemaVersion: LOCAL_SESSION_SCHEMA_VERSION,
      chunkerVersion: CHUNKER_VERSION,
      title: sessionTitle || fileName,
      fileName,
      createdAt: sessionCreatedAt || now,
      updatedAt: now,
      pdfBytes,
      documentText,
      chunks,
      totalPages,
      summary,
      messages: chatMessages,
      activeChunkIndex,
      privacy,
    };
  }, [
    sessionId,
    pdfBytes,
    fileName,
    sessionTitle,
    sessionCreatedAt,
    documentText,
    chunks,
    totalPages,
    summary,
    chatMessages,
    activeChunkIndex,
    privacy,
  ]);

  const saveSessionRecord = useCallback(async (record: LocalSession | null) => {
    if (!record) return;
    try {
      await putSession(record);
      setStorageWarning("");
      const list = await listSessions();
      setSessions(list);
    } catch (err) {
      setStorageWarning(
        err instanceof Error
          ? err.message
          : "Unable to save this session locally in this browser."
      );
    }
  }, []);

  // Throttled local auto-save for the active session: writes at most once per
  // second while streaming and flushes soon after edits stop.
  useEffect(() => {
    const record = buildSessionRecord();
    if (!record) return;
    pendingSaveRef.current = record;

    const minInterval = 1000;
    const elapsed = Date.now() - lastSaveRef.current;
    if (elapsed >= minInterval) {
      lastSaveRef.current = Date.now();
      setHasPendingLocalChanges(true);
      void saveSessionRecord(record).finally(() => {
        if (saveTimerRef.current === null) setHasPendingLocalChanges(false);
      });
      return;
    }

    if (saveTimerRef.current === null) {
      setHasPendingLocalChanges(true);
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        lastSaveRef.current = Date.now();
        const latest = pendingSaveRef.current;
        if (latest) {
          void saveSessionRecord(latest).finally(() => {
            if (saveTimerRef.current === null) setHasPendingLocalChanges(false);
          });
        } else {
          setHasPendingLocalChanges(false);
        }
      }, minInterval - elapsed);
    }
  }, [buildSessionRecord, saveSessionRecord]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const busy =
      isUploading ||
      isSummarizing ||
      isRestoring ||
      isAnswering ||
      hasPendingLocalChanges;
    if (!busy) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [
    isUploading,
    isSummarizing,
    isRestoring,
    isAnswering,
    hasPendingLocalChanges,
  ]);

  const clearWorkspace = useCallback(() => {
    activeRequestRef.current += 1;
    summaryAbortRef.current?.abort();
    summaryAbortRef.current = null;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    pendingSaveRef.current = null;
    setHasPendingLocalChanges(false);
    setIsAnswering(false);
    revokePdfUrl();
    setDocumentId("");
    setDocumentText("");
    setChunks([]);
    setSummary("");
    setTotalPages(1);
    setFileName("");
    setPdfDataUrl("");
    setActiveChunkIndex(null);
    setSessionId(null);
    setSessionTitle("");
    setSessionCreatedAt(null);
    setPdfBytes(null);
    setChatMessages([]);
    setPrivacy({
      ...DEFAULT_PRIVACY_SETTINGS,
      engine: enginePreferenceRef.current,
    });
    setShowPrivacy(false);
    setViewerOpen(true);
    setMobilePane("chat");
    setWorkspaceView("brief");
    setIsSummarizing(false);
    setSummaryError("");
    setErrorMessage("");
    setUploadError("");
    setStatusMessage("");
    setSessionNotice("");
    setIsUploading(false);
    setIsRestoring(false);
    setIsReadOnly(false);
    if (isMobileViewport()) setSidebarOpen(false);
  }, [revokePdfUrl]);

  const openSession = useCallback(
    async (id: string, options?: { updateUrl?: boolean }) => {
      const token = ++activeRequestRef.current;
      summaryAbortRef.current?.abort();
      summaryAbortRef.current = null;
      setIsAnswering(false);

      let session: LocalSession | null = null;
      try {
        session = await getSession(id);
      } catch (err) {
        if (token !== activeRequestRef.current) return;
        setStorageWarning(
          err instanceof Error
            ? err.message
            : "Unable to read the local session."
        );
        return;
      }
      if (token !== activeRequestRef.current) return;
      if (!session) {
        setSessionNotice(
          "Session not found. Start a new chat from the sidebar or upload a PDF."
        );
        navigateToSessionUrl(null, true);
        return;
      }

      if (isMobileViewport()) setSidebarOpen(false);
      setViewerOpen(true);
      setMobilePane("chat");
      setShowPrivacy(false);
      setErrorMessage("");
      setUploadError("");
      setSessionNotice("");
      setStorageWarning("");
      if (options?.updateUrl) navigateToSessionUrl(session.id);

      const bytes = session.pdfBytes;
      revokePdfUrl();
      try {
        const blob = new Blob([bytes], { type: "application/pdf" });
        const url = URL.createObjectURL(blob);
        pdfUrlRef.current = url;
        setPdfDataUrl(url);
      } catch {
        setPdfDataUrl("");
      }

      setSessionId(session.id);
      setSessionTitle(session.title || session.fileName);
      setSessionCreatedAt(session.createdAt || Date.now());
      setFileName(session.fileName);
      setPdfBytes(bytes);
      setDocumentText(session.documentText || "");
      setChunks(session.chunks || []);
      setTotalPages(session.totalPages || 1);
      setSummary(session.summary || "");
      setChatMessages(session.messages || []);
      setWorkspaceView(
        (session.messages || []).some(
          (message) =>
            message.id !== "doc-summary" &&
            message.id !== "welcome" &&
            message.text.trim().length > 0
        )
          ? "chat"
          : "brief"
      );
      setIsSummarizing(false);
      setSummaryError("");
      setPrivacy({
        ...normalizePrivacySettings(session.privacy),
        engine: enginePreferenceRef.current,
      });
      setActiveChunkIndex(session.activeChunkIndex ?? null);
      setDocumentId("");
      setIsUploading(false);
      setIsReadOnly(false);
      setIsRestoring(true);
      setStatusMessage("Reopening your saved document...");

      try {
        const fileBase64 = arrayBufferToBase64(bytes);
        const response = await fetch("/api/extract-text", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileBase64,
            fileName: session.fileName,
          }),
        });
        if (token !== activeRequestRef.current) return;
        if (!response.ok) {
          const err = await response.json().catch(() => ({}));
          throw new Error(
            err.error || `Restore failed with status: ${response.status}`
          );
        }
        const data: ExtractTextResponse = await response.json();
        if (token !== activeRequestRef.current) return;
        setDocumentId(data.documentId);
        if (
          session.chunkerVersion !== CHUNKER_VERSION ||
          !session.chunks ||
          session.chunks.length === 0
        ) {
          setChunks(data.chunks || []);
          setActiveChunkIndex(null);
          setSessionNotice(
            "The document was refreshed locally. Previous citation highlights may need a new question."
          );
        }
        setIsRestoring(false);
        setStatusMessage("");
        setAnnouncement("Session restored.");
      } catch (err) {
        if (token !== activeRequestRef.current) return;
        setIsRestoring(false);
        setIsReadOnly(true);
        setStatusMessage("");
        setSessionNotice(
          err instanceof Error && err.name === "AbortError"
            ? ""
            : "This restored session is read-only until the local server is reachable."
        );
      }
    },
    [revokePdfUrl]
  );

  // Restore the session named in the URL; "/" always opens a new chat.
  useEffect(() => {
    let cancelled = false;
    const storedEngine =
      typeof window !== "undefined" &&
      window.localStorage.getItem(PRIVACY_ENGINE_STORAGE_KEY) === "rehydra"
        ? "rehydra"
        : "builtin";
    enginePreferenceRef.current = storedEngine;
    const preferenceTimer = window.setTimeout(
      () => setEnginePreference(storedEngine),
      0
    );
    const requestedSessionId =
      initialSessionId || parseSessionIdFromLocation();
    (async () => {
      try {
        const list = await listSessions();
        if (cancelled) return;
        setSessions(list);
        if (requestedSessionId && activeRequestRef.current === 0) {
          await openSession(requestedSessionId, { updateUrl: false });
        }
      } catch (err) {
        if (!cancelled) {
          setStorageWarning(
            err instanceof Error
              ? err.message
              : "Local session storage is unavailable in this browser."
          );
        }
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(preferenceTimer);
    };
  }, [openSession, initialSessionId]);

  // Keep the workspace in sync with browser back/forward navigation.
  useEffect(() => {
    const onPopState = () => {
      const id = parseSessionIdFromLocation();
      if (id) {
        if (id !== sessionId) {
          void openSession(id, { updateUrl: false });
        }
      } else if (sessionId) {
        const record = buildSessionRecord();
        if (record) void saveSessionRecord(record);
        clearWorkspace();
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [
    openSession,
    sessionId,
    buildSessionRecord,
    saveSessionRecord,
    clearWorkspace,
  ]);

  // Check whether the optional Rehydra model is available.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/privacy/model");
        if (!response.ok) {
          throw new Error("Unable to check enhanced privacy model.");
        }
        const data: PrivacyModelStatus = await response.json();
        if (cancelled) return;
        setModelStatus(data);
        if (enginePreferenceRef.current === "rehydra") {
          if (data.downloaded) {
            setPrivacy((prev) =>
              prev.engine === "rehydra" ? prev : { ...prev, engine: "rehydra" }
            );
          } else if (data.status !== "downloading") {
            enginePreferenceRef.current = "builtin";
            setEnginePreference("builtin");
            window.localStorage.removeItem(PRIVACY_ENGINE_STORAGE_KEY);
            setPrivacy((prev) => ({ ...prev, engine: "builtin" }));
            setSessionNotice(
              "Enhanced privacy model is not downloaded; using built-in redaction."
            );
          }
        }
      } catch {
        if (!cancelled) {
          setModelStatus({
            downloaded: false,
            status: "error",
            percent: null,
            bytesDownloaded: 0,
            totalBytes: null,
            file: null,
            error: "Unable to check enhanced privacy model.",
            modelSize: "~265 MB",
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Poll while the optional Rehydra model is downloading.
  useEffect(() => {
    if (modelStatus?.status !== "downloading") return;
    let cancelled = false;
    const poll = async () => {
      try {
        const response = await fetch("/api/privacy/model");
        if (!response.ok) return;
        const data: PrivacyModelStatus = await response.json();
        if (cancelled) return;
        setModelStatus(data);
        if (data.downloaded || data.status === "ready") {
          if (pendingEnableRef.current) {
            pendingEnableRef.current = false;
            enginePreferenceRef.current = "rehydra";
            setEnginePreference("rehydra");
            window.localStorage.setItem(PRIVACY_ENGINE_STORAGE_KEY, "rehydra");
            setPrivacy((prev) => ({ ...prev, engine: "rehydra" }));
          }
        } else if (data.status === "error") {
          pendingEnableRef.current = false;
        }
      } catch {
        // keep polling; next request may succeed
      }
    };
    const interval = window.setInterval(() => {
      void poll();
    }, 700);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [modelStatus?.status]);

  // Keep the header/sidebar privacy count in sync with the Rehydra engine.
  useEffect(() => {
    if (privacy.engine !== "rehydra" || !documentText) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/privacy/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ documentText, privacy }),
        });
        if (!response.ok) return;
        const data = await response.json();
        if (!cancelled && typeof data.entityCount === "number") {
          setServerPrivacyCount(data.entityCount);
        }
      } catch {
        // Header count is best effort; the privacy panel shows any errors.
      }
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [documentText, privacy]);

  const handleMessagesChange = useCallback(
    (messages: ChatMessageRecord[]) => {
      setChatMessages(
        messages.filter(
          (message) => message.id !== "doc-summary" && message.id !== "welcome"
        )
      );
    },
    []
  );

  const generateSummary = useCallback(
    async (
      documentIdValue: string,
      textValue: string,
      privacyValue: PrivacySettings,
      token: number
    ) => {
      summaryAbortRef.current?.abort();
      const controller = new AbortController();
      summaryAbortRef.current = controller;
      setSummaryError("");
      setIsSummarizing(true);
      setStatusMessage("Generating a structured brief...");
      try {
        const summaryResponse = await fetch("/api/summarize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            documentId: documentIdValue,
            documentText: textValue,
            privacy: privacyValue,
          }),
        });

        if (token !== activeRequestRef.current) return;
        if (!summaryResponse.ok) {
          const err = await summaryResponse.json().catch(() => ({}));
          throw new Error(
            friendlyErrorFromResponse(
              summaryResponse.status,
              err.error,
              "summary"
            )
          );
        }

        const reader = summaryResponse.body?.getReader();
        let accumulatedSummary = "";
        if (reader) {
          const decoder = new TextDecoder();
          let summaryRaf: number | null = null;
          let lastSummaryFlush = 0;
          const flushSummary = () => {
            setSummary(accumulatedSummary);
            lastSummaryFlush = performance.now();
          };
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (token !== activeRequestRef.current) return;
            accumulatedSummary += decoder.decode(value, { stream: true });
            if (performance.now() - lastSummaryFlush >= 50) {
              flushSummary();
            } else if (summaryRaf === null) {
              summaryRaf = requestAnimationFrame(() => {
                summaryRaf = null;
                if (token === activeRequestRef.current) flushSummary();
              });
            }
          }
          accumulatedSummary += decoder.decode();
          if (summaryRaf !== null) cancelAnimationFrame(summaryRaf);
          if (token === activeRequestRef.current) {
            setSummary(accumulatedSummary);
          }
        } else {
          accumulatedSummary = await summaryResponse.text();
          if (token !== activeRequestRef.current) return;
          setSummary(accumulatedSummary);
        }
        setStatusMessage("");
        setAnnouncement("Document brief ready.");
      } catch (sumErr) {
        if (sumErr instanceof Error && sumErr.name === "AbortError") {
          setStatusMessage("");
          return;
        }
        if (token !== activeRequestRef.current) return;
        console.warn("Summary streaming error:", sumErr);
        setSummaryError(friendlyErrorFromException(sumErr, "summary"));
        setStatusMessage("");
      } finally {
        if (summaryAbortRef.current === controller) {
          summaryAbortRef.current = null;
        }
        if (token === activeRequestRef.current) {
          setIsSummarizing(false);
        }
      }
    },
    []
  );

  const handleRetrySummary = useCallback(() => {
    if (!documentText || isSummarizing) return;
    void generateSummary(
      documentId,
      documentText,
      privacy,
      activeRequestRef.current
    );
  }, [documentId, documentText, privacy, isSummarizing, generateSummary]);

  const handleStopSummary = useCallback(() => {
    summaryAbortRef.current?.abort();
    summaryAbortRef.current = null;
    setIsSummarizing(false);
    setStatusMessage("");
    setAnnouncement("Summary generation stopped.");
  }, []);

  const handleUploadFile = async (file: File) => {
    if (isUploading) return;
    if (
      chatMessages.length > 0 &&
      typeof window !== "undefined" &&
      !window.confirm(
        "Start a new document? Your current chat stays saved in Sessions."
      )
    ) {
      return;
    }
    if (
      file.type !== "application/pdf" &&
      !file.name.toLowerCase().endsWith(".pdf")
    ) {
      setUploadError("That file doesn't look like a PDF. Choose a PDF document.");
      return;
    }

    if (file.size > 20 * 1024 * 1024) {
      setUploadError(
        "That file is larger than 20 MB. Choose a smaller PDF document."
      );
      return;
    }

    const previousRecord = buildSessionRecord();
    if (previousRecord) void saveSessionRecord(previousRecord);

    const token = ++activeRequestRef.current;
    summaryAbortRef.current?.abort();
    summaryAbortRef.current = null;
    setIsAnswering(false);
    revokePdfUrl();

    const newSessionId = crypto.randomUUID();
    const createdAt = Date.now();
    const initialPrivacy: PrivacySettings = {
      ...DEFAULT_PRIVACY_SETTINGS,
      engine: enginePreferenceRef.current,
    };

    setSessionId(newSessionId);
    setSessionTitle(file.name);
    setSessionCreatedAt(createdAt);
    setFileName(file.name);
    setPdfBytes(null);
    setDocumentId("");
    setDocumentText("");
    setChunks([]);
    setSummary("");
    setTotalPages(1);
    setChatMessages([]);
    setActiveChunkIndex(null);
    setPrivacy(initialPrivacy);
    setShowPrivacy(false);
    setViewerOpen(true);
    setMobilePane("chat");
    setWorkspaceView("brief");
    setIsSummarizing(false);
    setSummaryError("");
    if (isMobileViewport()) setSidebarOpen(false);
    setSessionNotice("");
    setStorageWarning("");
    setIsRestoring(false);
    setIsReadOnly(false);

    try {
      setIsUploading(true);
      setErrorMessage("");
      setUploadError("");
      setStatusMessage("Reading your PDF locally...");

      // 1. Create native object URL for preview
      const objectUrl = URL.createObjectURL(file);
      pdfUrlRef.current = objectUrl;
      setPdfDataUrl(objectUrl);

      // 2. Read bytes for local storage and base64 upload to the local server
      const bytes = await file.arrayBuffer();
      if (token !== activeRequestRef.current) return;
      setPdfBytes(bytes);
      const fileBase64 = arrayBufferToBase64(bytes);

      // 3. Extract text & vectors on the local server
      const extractResponse = await fetch("/api/extract-text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileBase64, fileName: file.name }),
      });

      if (token !== activeRequestRef.current) return;
      if (!extractResponse.ok) {
        const err = await extractResponse.json().catch(() => ({}));
        throw new Error(
          friendlyErrorFromResponse(
            extractResponse.status,
            err.error,
            "upload"
          )
        );
      }

      const extractData: ExtractTextResponse = await extractResponse.json();
      if (token !== activeRequestRef.current) return;

      setDocumentId(extractData.documentId);
      setDocumentText(extractData.text);
      setAnnouncement(`Document loaded: ${file.name}.`);
      setChunks(extractData.chunks || []);
      setTotalPages(extractData.totalPages || 1);
      setSummary("");
      setIsUploading(false);
      setWorkspaceView("brief");
      navigateToSessionUrl(newSessionId);
      await generateSummary(
        extractData.documentId,
        extractData.text,
        initialPrivacy,
        token
      );
    } catch (err) {
      if (token !== activeRequestRef.current) return;
      if (err instanceof Error && err.name === "AbortError") return;
      console.error("Document upload error:", err);
      revokePdfUrl();
      setPdfDataUrl("");
      setPdfBytes(null);
      setUploadError(friendlyErrorFromException(err, "upload"));
      setStatusMessage("");
    } finally {
      if (token === activeRequestRef.current) {
        setIsUploading(false);
      }
    }
  };

  const handleResetDocument = useCallback(() => {
    if (chatMessages.length > 0) {
      if (
        typeof window !== "undefined" &&
        !window.confirm(
          "Start a new chat? Your current session stays saved in this browser."
        )
      ) {
        return;
      }
    }
    const record = buildSessionRecord();
    if (record) void saveSessionRecord(record);
    clearWorkspace();
    navigateToSessionUrl(null);
  }, [buildSessionRecord, saveSessionRecord, clearWorkspace, chatMessages]);

  const handleOpenSession = (id: string) => {
    const record = buildSessionRecord();
    if (record && record.id !== id) void saveSessionRecord(record);
    void openSession(id, { updateUrl: true });
  };

  const handleDeleteSession = async (id: string) => {
    try {
      await deleteSession(id);
      if (id === sessionId) {
        clearWorkspace();
        navigateToSessionUrl(null, true);
      }
      await refreshSessions();
    } catch (err) {
      setStorageWarning(
        err instanceof Error ? err.message : "Unable to delete local session."
      );
    }
  };

  const handleRenameSession = async (id: string, title: string) => {
    try {
      if (id === sessionId) {
        setSessionTitle(title);
      } else {
        const existing = await getSession(id);
        if (!existing) return;
        await putSession({ ...existing, title, updatedAt: Date.now() });
      }
      await refreshSessions();
    } catch (err) {
      setStorageWarning(
        err instanceof Error ? err.message : "Unable to rename local session."
      );
    }
  };

  const handleClearAllSessions = async () => {
    try {
      await clearSessions();
      clearWorkspace();
      navigateToSessionUrl(null, true);
      setSessions([]);
      setStorageWarning("");
    } catch (err) {
      setStorageWarning(
        err instanceof Error ? err.message : "Unable to clear local sessions."
      );
    }
  };

  const handleCitationClick = useCallback(
    (chunkIndex: number) => {
      setActiveChunkIndex(chunkIndex);
      setViewerOpen(true);
      if (isMobileViewport()) setMobilePane("document");
      const chunk = chunks.find((item) => item.chunkIndex === chunkIndex);
      setAnnouncement(
        chunk
          ? `Highlighted ${formatCitationLabel({
              chunkIndex: chunk.chunkIndex,
              text: chunk.text,
              pageNumber: chunk.pageNumber,
              clauseNumber: chunk.clauseNumber,
              sectionNumber: chunk.sectionNumber,
              sectionTitle: chunk.sectionTitle,
            }).replace(", p.", " on page ")}.`
          : "Highlighted citation in the document viewer."
      );
    },
    [chunks]
  );

  const setPrivacyEnginePreference = useCallback(
    (engine: "builtin" | "rehydra") => {
      enginePreferenceRef.current = engine;
      setEnginePreference(engine);
      if (engine === "rehydra") {
        window.localStorage.setItem(PRIVACY_ENGINE_STORAGE_KEY, "rehydra");
      } else {
        window.localStorage.removeItem(PRIVACY_ENGINE_STORAGE_KEY);
      }
      setPrivacy((prev) => ({ ...prev, engine }));
    },
    []
  );

  const handleToggleEnhancedPrivacy = async () => {
    if (enginePreference === "rehydra") {
      setPrivacyEnginePreference("builtin");
      return;
    }
    if (modelStatus?.downloaded || modelStatus?.status === "ready") {
      setPrivacyEnginePreference("rehydra");
      return;
    }
    if (modelStatus?.status === "downloading") {
      pendingEnableRef.current = true;
      return;
    }
    if (modelStatus === null) return;

    pendingEnableRef.current = true;
    try {
      const response = await fetch("/api/privacy/model", { method: "POST" });
      const data: (PrivacyModelStatus & { error?: string }) =
        await response.json();
      if (!response.ok || data.error) {
        throw new Error(data.error || "Unable to start model download.");
      }
      setModelStatus(data);
      if (data.downloaded || data.status === "ready") {
        pendingEnableRef.current = false;
        setPrivacyEnginePreference("rehydra");
      }
    } catch (error) {
      pendingEnableRef.current = false;
      const message =
        error instanceof Error
          ? error.message
          : "Unable to start model download.";
      setModelStatus((prev) => ({
        ...(prev ?? {
          downloaded: false,
          status: "error" as const,
          percent: null,
          bytesDownloaded: 0,
          totalBytes: null,
          file: null,
          error: null,
          modelSize: "~265 MB",
        }),
        status: "error",
        error: message,
      }));
    }
  };

  // Global Drag and Drop Handlers
  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isUploading) return;
    dragCounter.current += 1;
    if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
      setIsDraggingFile(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current -= 1;
    if (dragCounter.current <= 0) {
      dragCounter.current = 0;
      setIsDraggingFile(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current = 0;
    setIsDraggingFile(false);
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      handleUploadFile(files[0]);
    }
  };

  const isDocumentLoaded = Boolean(documentId || documentText);
  const displayName = sessionTitle || fileName;

  const builtinPrivacyEntityCount = useMemo(() => {
    if (!documentText) return 0;
    try {
      return buildPrivacyContext(documentText, privacy).entities.length;
    } catch {
      return 0;
    }
  }, [documentText, privacy]);

  const privacyEntityCount =
    privacy.engine === "rehydra" && serverPrivacyCount !== null
      ? serverPrivacyCount
      : builtinPrivacyEntityCount;

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      className="relative flex h-dvh w-full overflow-hidden bg-bg font-sans text-text-main"
    >
      {sidebarOpen && (
        <div
          className="modal-overlay-enter fixed inset-0 z-30 bg-overlay lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <AppSidebar
        sessions={sessions}
        currentSessionId={sessionId}
        open={sidebarOpen}
        documentLoaded={isDocumentLoaded}
        privacyEntityCount={privacyEntityCount}
        storageWarning={storageWarning}
        onToggle={() => setSidebarOpen((prev) => !prev)}
        onNewChat={handleResetDocument}
        onOpen={handleOpenSession}
        onRename={handleRenameSession}
        onDelete={handleDeleteSession}
        onClearAll={handleClearAllSessions}
        onOpenPrivacy={() => setShowPrivacy(true)}
      />

      <div className="flex min-w-0 flex-1 flex-col bg-bg">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-bg px-4 sm:px-5">
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2">
              <h1
                key={isDocumentLoaded ? displayName : "new-review"}
                className="title-enter truncate font-serif text-base font-medium text-text-main"
              >
                {isDocumentLoaded ? displayName : "New review"}
              </h1>
              {isDocumentLoaded && (
                <span className="hidden shrink-0 items-center gap-1 rounded-full border border-border bg-surface px-2 py-0.5 text-meta text-text-muted sm:inline-flex">
                  {totalPages} {totalPages === 1 ? "page" : "pages"}
                  <span aria-hidden="true">·</span>
                  Local
                </span>
              )}
            </div>
            {statusMessage && (
              <p
                role="status"
                aria-live="polite"
                className="truncate text-meta text-text-muted"
              >
                {statusMessage}
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowHelp(true)}
              aria-label="How Verity works"
              title="How Verity works, privacy, and shortcuts"
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-border bg-surface text-text-secondary transition-colors hover:bg-hover hover:text-text-main sm:h-8 sm:w-8 cursor-pointer"
            >
              <HelpIcon size={16} />
            </button>
            {isDocumentLoaded && (
              <>
                <button
                  type="button"
                  onClick={() => setShowPrivacy(true)}
                  title="Preview what leaves this device for AI analysis"
                  className="hidden h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-xs text-text-secondary transition-colors hover:bg-hover hover:text-text-main sm:inline-flex cursor-pointer"
                >
                  <ShieldIcon size={15} className="text-accent" />
                  Privacy{privacyEntityCount > 0 ? ` (${privacyEntityCount})` : ""}
                </button>
                <button
                  type="button"
                  onClick={() => setViewerOpen((prev) => !prev)}
                  aria-pressed={viewerOpen}
                  title={viewerOpen ? "Hide document" : "Show document"}
                  className={`hidden h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors cursor-pointer lg:inline-flex ${
                    viewerOpen
                      ? "border-border-strong bg-surface text-text-main"
                      : "border-border bg-surface text-text-secondary hover:bg-hover hover:text-text-main"
                  }`}
                >
                  <PanelRightIcon size={15} />
                  <span>Document</span>
                </button>
              </>
            )}
          </div>
        </header>

        {isDocumentLoaded && (
          <div className="flex shrink-0 justify-center border-b border-border bg-bg px-3 py-1.5 lg:hidden">
            <div
              role="tablist"
              aria-label="Workspace view"
              className="inline-flex w-full max-w-xs rounded-xl border border-border bg-surface p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mobilePane === "chat"}
                onClick={() => setMobilePane("chat")}
                className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors cursor-pointer ${
                  mobilePane === "chat"
                    ? "bg-surface-elevated text-text-main shadow-sm"
                    : "text-text-secondary hover:text-text-main"
                }`}
              >
                <MessageSquareIcon size={16} />
                Chat
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mobilePane === "document"}
                onClick={() => setMobilePane("document")}
                className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors cursor-pointer ${
                  mobilePane === "document"
                    ? "bg-surface-elevated text-text-main shadow-sm"
                    : "text-text-secondary hover:text-text-main"
                }`}
              >
                <FileTextIcon size={16} />
                Document
              </button>
            </div>
          </div>
        )}

        {sessionNotice && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-between border-b border-info/30 bg-info/10 px-4 py-2 text-xs text-info"
          >
            <span>{sessionNotice}</span>
            <button
              type="button"
              onClick={() => setSessionNotice("")}
              className="ml-4 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-info hover:bg-info/10 hover:text-text-main cursor-pointer lg:h-6 lg:w-6"
              aria-label="Dismiss session notice"
            >
              <XIcon size={14} />
            </button>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="flex items-center justify-between border-b border-danger/30 bg-danger/10 px-4 py-2 text-xs text-danger"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={() => setErrorMessage("")}
              className="ml-4 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-danger hover:bg-danger/10 hover:text-text-main cursor-pointer lg:h-6 lg:w-6"
              aria-label="Dismiss error"
            >
              <XIcon size={14} />
            </button>
          </div>
        )}

        <main className="flex min-h-0 flex-1 overflow-hidden">
          <section
            role="region"
            aria-label="Chat"
            aria-busy={isUploading || isRestoring || isSummarizing}
            className={`min-w-0 flex-1 flex-col bg-bg ${
              isDocumentLoaded && mobilePane === "document"
                ? "hidden lg:flex"
                : "flex"
            }`}
          >
            {!isDocumentLoaded ? (
              <ChatInterface
                key={sessionId || "welcome"}
                documentId={documentId}
                documentText={documentText}
                fileName={displayName}
                summary={summary}
                disabled={!isDocumentLoaded || isRestoring || isReadOnly}
                onCitationClick={handleCitationClick}
                onUploadFile={handleUploadFile}
                isUploading={isUploading}
                initialMessages={chatMessages}
                onMessagesChange={handleMessagesChange}
                privacy={privacy}
                isReadOnly={isReadOnly}
                readOnlyReason="Restored session is read-only. Reconnect the local server to ask questions."
                isRestoring={isRestoring}
                enhancedPrivacyEnabled={enginePreference === "rehydra"}
                modelStatus={modelStatus}
                onToggleEnhancedPrivacy={handleToggleEnhancedPrivacy}
                chunks={chunks}
                uploadError={uploadError}
                onDismissUploadError={() => setUploadError("")}
                onAnsweringChange={setIsAnswering}
              />
            ) : (
              <>
                <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-bg px-3 py-2 sm:px-5">
                  <div
                    role="tablist"
                    aria-label="Workspace section"
                    className="inline-flex rounded-xl border border-border bg-surface p-1"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={workspaceView === "brief"}
                      onClick={() => setWorkspaceView("brief")}
                      className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors cursor-pointer sm:min-h-9 ${
                        workspaceView === "brief"
                          ? "bg-surface-elevated text-text-main shadow-sm"
                          : "text-text-secondary hover:text-text-main"
                      }`}
                    >
                      <FileTextIcon size={15} />
                      Summary
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={workspaceView === "chat"}
                      onClick={() => setWorkspaceView("chat")}
                      className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors cursor-pointer sm:min-h-9 ${
                        workspaceView === "chat"
                          ? "bg-surface-elevated text-text-main shadow-sm"
                          : "text-text-secondary hover:text-text-main"
                      }`}
                    >
                      <MessageSquareIcon size={15} />
                      Chat
                    </button>
                  </div>
                  {workspaceView === "chat" && (
                    <button
                      type="button"
                      onClick={() => setWorkspaceView("brief")}
                      className="hidden items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-text-secondary transition-colors hover:bg-hover hover:text-text-main sm:inline-flex cursor-pointer"
                    >
                      Back to summary
                    </button>
                  )}
                </div>

                <div
                  className={`${
                    workspaceView === "brief" ? "flex" : "hidden"
                  } min-h-0 flex-1 flex-col`}
                >
                  <DocumentBrief
                    summary={summary}
                    isSummarizing={isSummarizing}
                    summaryError={summaryError}
                    fileName={displayName}
                    onAsk={() => setWorkspaceView("chat")}
                    onRetrySummary={handleRetrySummary}
                    onStopSummary={handleStopSummary}
                    chunks={chunks}
                    onCitationClick={handleCitationClick}
                  />
                </div>

                <div
                  className={`${
                    workspaceView === "chat" ? "flex" : "hidden"
                  } min-h-0 flex-1 flex-col`}
                >
                  <ChatInterface
                    key={sessionId || "welcome"}
                    documentId={documentId}
                    documentText={documentText}
                    fileName={displayName}
                    summary={summary}
                    disabled={!isDocumentLoaded || isRestoring || isReadOnly}
                    onCitationClick={handleCitationClick}
                    onUploadFile={handleUploadFile}
                    isUploading={isUploading}
                    initialMessages={chatMessages}
                    onMessagesChange={handleMessagesChange}
                    privacy={privacy}
                    isReadOnly={isReadOnly}
                    readOnlyReason="Restored session is read-only. Reconnect the local server to ask questions."
                    isRestoring={isRestoring}
                    enhancedPrivacyEnabled={enginePreference === "rehydra"}
                    modelStatus={modelStatus}
                    onToggleEnhancedPrivacy={handleToggleEnhancedPrivacy}
                    chunks={chunks}
                    uploadError={uploadError}
                    onDismissUploadError={() => setUploadError("")}
                    onAnsweringChange={setIsAnswering}
                  />
                </div>
              </>
            )}
          </section>

          {isDocumentLoaded && (
            <aside
              role="region"
              aria-label="Document viewer"
              aria-busy={isRestoring}
              className={`viewer-enter fixed inset-0 z-40 flex-col bg-sidebar lg:static lg:z-auto lg:w-[44%] lg:min-w-[380px] lg:max-w-[760px] lg:border-l lg:border-border xl:w-[46%] ${
                mobilePane === "document" ? "flex" : "max-lg:hidden"
              } ${viewerOpen ? "lg:flex" : "lg:hidden"}`}
            >
              <div className="min-h-0 flex-1">
                <DocumentViewer
                  key={pdfDataUrl || sessionId || "document-viewer"}
                  documentId={documentId}
                  documentText={documentText}
                  chunks={chunks}
                  totalPages={totalPages}
                  fileName={displayName}
                  pdfDataUrl={pdfDataUrl}
                  activeChunkIndex={activeChunkIndex}
                  onClearActiveChunk={() => setActiveChunkIndex(null)}
                  onNewDocument={handleResetDocument}
                  onBackToChat={() => setMobilePane("chat")}
                />
              </div>
            </aside>
          )}
        </main>
      </div>

      {isDraggingFile && (
        <div className="modal-overlay-enter pointer-events-none absolute inset-0 z-50 flex items-center justify-center border-4 border-dashed border-accent/50 bg-bg/90 p-4 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-surface-elevated px-8 py-7 text-center shadow-modal">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-surface-elevated text-accent">
              <ShieldIcon size={22} />
            </div>
            <p className="text-base font-semibold text-text-main">
              Drop your legal PDF anywhere
            </p>
            <p className="text-xs text-text-muted">
              Processed locally in this browser. Only redacted text is sent for AI analysis.
            </p>
          </div>
        </div>
      )}

      {showPrivacy && isDocumentLoaded && (
        <PrivacyPanel
          documentText={documentText}
          fileName={displayName}
          privacy={privacy}
          onChange={setPrivacy}
          onClose={() => setShowPrivacy(false)}
        />
      )}

      {showHelp && <HelpPanel onClose={() => setShowHelp(false)} />}

      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {announcement}
      </div>
    </div>
  );
}
