"use client";

import { useState } from "react";
import { LocalSessionSummary } from "@/lib/types";
import {
  CheckIcon,
  LockIcon,
  PencilIcon,
  PlusIcon,
  ShieldIcon,
  MessageSquareIcon,
  TrashIcon,
  XIcon,
  PanelLeftIcon,
} from "./icons";

interface AppSidebarProps {
  sessions: LocalSessionSummary[];
  currentSessionId: string | null;
  open: boolean;
  documentLoaded: boolean;
  privacyEntityCount: number;
  storageWarning?: string;
  onToggle: () => void;
  onNewChat: () => void;
  onOpen: (id: string) => void;
  onRename: (id: string, title: string) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
  onClearAll: () => void | Promise<void>;
  onOpenPrivacy: () => void;
}

export default function AppSidebar({
  sessions,
  currentSessionId,
  open,
  documentLoaded,
  privacyEntityCount,
  storageWarning,
  onToggle,
  onNewChat,
  onOpen,
  onRename,
  onDelete,
  onClearAll,
  onOpenPrivacy,
}: AppSidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");

  const startRename = (session: LocalSessionSummary) => {
    setEditingId(session.id);
    setEditTitle(session.title);
  };

  const saveRename = (id: string) => {
    const title = editTitle.trim() || "Untitled document";
    setEditingId(null);
    void onRename(id, title);
  };

  const labelClass = (openState: boolean) =>
    `sidebar-label inline-block overflow-hidden whitespace-nowrap ${
      openState
        ? "max-w-[180px] translate-x-0 opacity-100"
        : "pointer-events-none max-w-0 -translate-x-2 opacity-0"
    }`;

  return (
    <aside
      aria-label="Sessions sidebar"
      style={{ width: open ? 272 : 56 }}
      className={`sidebar-spring relative z-20 flex h-full shrink-0 flex-col overflow-hidden border-r border-border bg-sidebar ${
        open
          ? "max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:z-40 max-lg:shadow-modal"
          : "max-lg:static"
      }`}
    >
      <div className="flex h-14 shrink-0 items-center justify-between px-2.5">
        {open && (
          <span className="cursor-default select-none pl-1 text-[17px] font-semibold tracking-tight text-text-main">
            Verity
          </span>
        )}
        <button
          type="button"
          onClick={onToggle}
          aria-label={open ? "Collapse sidebar" : "Expand sidebar"}
          title={open ? "Collapse sidebar" : "Expand sidebar"}
          className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-hover hover:text-text-main cursor-pointer ${
            open ? "" : "mx-auto"
          }`}
        >
          <PanelLeftIcon
            size={18}
            style={{
              transform: open ? "rotate(0deg)" : "rotate(180deg)",
              transition: "transform 380ms var(--spring-snappy)",
            }}
          />
        </button>
      </div>

      <div className="shrink-0 px-2.5 pb-2">
        <button
          type="button"
          onClick={onNewChat}
          aria-label="New chat"
          title="Start a new document"
          className={`flex h-10 w-full items-center rounded-xl border border-border bg-surface-elevated text-sm font-medium text-text-main shadow-sm transition-colors hover:bg-hover cursor-pointer ${
            open ? "gap-2.5 px-3" : "justify-center px-0"
          }`}
        >
          <PlusIcon size={17} className="shrink-0" />
          <span className={labelClass(open)}>New chat</span>
        </button>
      </div>

      {open ? (
        <div className="flex shrink-0 items-center justify-between px-4 pb-1.5 pt-2 text-meta font-medium uppercase tracking-[0.08em] text-text-muted">
          <span>Sessions</span>
          <span className="font-mono normal-case tracking-normal">
            {sessions.length}
          </span>
        </div>
      ) : (
        <div className="h-2 shrink-0" />
      )}

      <div className="scroll-area min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2.5 pb-2">
        {sessions.length === 0 ? (
          open ? (
            <p className="px-2.5 py-3 text-xs leading-relaxed text-text-muted">
              No sessions yet. Upload a PDF to start a local session.
            </p>
          ) : null
        ) : (
          <div className="space-y-1">
            {sessions.map((session, index) => {
              const isCurrent = session.id === currentSessionId;
              const isEditing = open && editingId === session.id;
              return (
                <div
                  key={session.id}
                  style={{
                    animationDelay: `${Math.min(index, 7) * 35}ms`,
                  }}
                  className={`session-item-enter group relative flex items-center rounded-lg transition-colors ${
                    isCurrent
                      ? "bg-surface-elevated text-text-main shadow-sm"
                      : "text-text-secondary hover:bg-hover hover:text-text-main"
                  }`}
                >
                  {isEditing ? (
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        saveRename(session.id);
                      }}
                      className="flex w-full items-center gap-1 px-1.5 py-1"
                    >
                      <input
                        value={editTitle}
                        onChange={(event) => setEditTitle(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Escape") setEditingId(null);
                        }}
                        aria-label="Session title"
                        autoFocus
                        className="min-w-0 flex-1 rounded-md border border-border-strong bg-bg px-2 py-1 text-[13px] text-text-main"
                      />
                      <button
                        type="submit"
                        aria-label="Save session title"
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-text-secondary hover:bg-surface hover:text-text-main cursor-pointer"
                      >
                        <CheckIcon size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label="Cancel rename"
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-text-muted hover:bg-surface hover:text-text-main cursor-pointer"
                      >
                        <XIcon size={14} />
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpen(session.id)}
                        title={session.title}
                        aria-label={session.title}
                        className={`flex min-w-0 flex-1 items-center py-2 text-left text-[13px] cursor-pointer ${
                          open ? "gap-2.5 px-2.5" : "justify-center px-0"
                        }`}
                      >
                        <MessageSquareIcon
                          size={15}
                          className={`shrink-0 ${
                            isCurrent ? "text-accent" : "text-text-muted"
                          }`}
                        />
                        <span
                          className={`sidebar-label inline-block overflow-hidden text-ellipsis whitespace-nowrap ${
                            open
                              ? "min-w-0 flex-1 translate-x-0 opacity-100"
                              : "pointer-events-none max-w-0 flex-none -translate-x-2 opacity-0"
                          }`}
                          title={session.title}
                        >
                          {session.title}
                        </span>
                      </button>
                      {open && (
                        <div className="pointer-events-none absolute right-1 top-1/2 flex -translate-y-1/2 items-center gap-0.5 rounded-md bg-hover pl-1 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 max-lg:pointer-events-auto max-lg:opacity-100">
                          <button
                            type="button"
                            onClick={() => startRename(session)}
                            aria-label={`Rename ${session.title}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-text-muted hover:bg-surface hover:text-text-main cursor-pointer"
                          >
                            <PencilIcon size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Delete "${session.title}" from this browser? This cannot be undone.`
                                )
                              ) {
                                void onDelete(session.id);
                              }
                            }}
                            aria-label={`Delete ${session.title}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-text-muted hover:bg-surface hover:text-danger cursor-pointer"
                          >
                            <TrashIcon size={14} />
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="shrink-0 space-y-2 border-t border-border px-2.5 py-3">
        {storageWarning && open && (
          <p className="rounded-md border border-evidence-line bg-evidence/10 px-2 py-1.5 text-meta leading-snug text-evidence">
            {storageWarning}
          </p>
        )}

        {documentLoaded && (
          <button
            type="button"
            onClick={onOpenPrivacy}
            aria-label="Privacy preview"
            title="Privacy preview"
            className={`flex w-full items-center rounded-lg py-1.5 text-xs text-text-secondary transition-colors hover:bg-hover hover:text-text-main cursor-pointer ${
              open ? "justify-between px-2" : "justify-center px-0"
            }`}
          >
            <span className={`flex items-center ${open ? "gap-2" : ""}`}>
              <ShieldIcon size={15} className="shrink-0 text-accent" />
              <span className={labelClass(open)}>Privacy preview</span>
            </span>
            {open && privacyEntityCount > 0 && (
              <span className="rounded-full border border-border bg-surface px-1.5 py-0.5 font-mono text-meta text-text-muted">
                {privacyEntityCount}
              </span>
            )}
          </button>
        )}

        {open ? (
          <>
            <div className="flex items-start gap-2 px-2 text-meta leading-snug text-text-muted">
              <LockIcon size={13} className="mt-0.5 shrink-0" />
              <span>
                Files stay in this browser. Only redacted text is sent for AI
                analysis.
              </span>
            </div>
            {sessions.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      "Clear all local session data from this browser? This cannot be undone."
                    )
                  ) {
                    void onClearAll();
                  }
                }}
                className="w-full rounded-lg px-2 py-1 text-left text-meta text-text-muted transition-colors hover:bg-hover hover:text-danger cursor-pointer"
              >
                Clear local data
              </button>
            )}
          </>
        ) : (
          <div
            className="flex justify-center py-1 text-text-muted"
            title="Files stay in this browser. Only redacted text is sent for AI analysis."
          >
            <LockIcon size={14} />
          </div>
        )}
      </div>
    </aside>
  );
}
