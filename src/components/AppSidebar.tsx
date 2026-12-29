"use client";

import { useEffect, useRef, useState } from "react";
import { animated, useReducedMotion, useSpring } from "@react-spring/web";
import { LocalSessionSummary } from "@/lib/types";
import {
  CheckIcon,
  MoreIcon,
  PencilIcon,
  PlusIcon,
  MessageSquareIcon,
  TrashIcon,
  XIcon,
  SidebarOpenIcon,
  SidebarClosedIcon,
} from "./icons";
import BrandMark from "./landing/BrandMark";

interface AppSidebarProps {
  sessions: LocalSessionSummary[];
  currentSessionId: string | null;
  open: boolean;
  storageWarning?: string;
  onToggle: () => void;
  onNewChat: () => void;
  onOpen: (id: string) => void;
  onRename: (id: string, title: string) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
  onClearAll: () => void | Promise<void>;
}

export default function AppSidebar({
  sessions,
  currentSessionId,
  open,
  storageWarning,
  onToggle,
  onNewChat,
  onOpen,
  onRename,
  onDelete,
  onClearAll,
}: AppSidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [hoveredSession, setHoveredSession] = useState<{
    title: string;
    top: number;
    left: number;
  } | null>(null);
  const [menuSession, setMenuSession] = useState<{
    id: string;
    title: string;
    top: number;
    left: number;
  } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuSession) return;
    const close = () => setMenuSession(null);
    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (menuRef.current?.contains(target)) return;
      if (target?.closest("[data-session-menu-trigger]")) return;
      close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", close);
    };
  }, [menuSession]);
  const reducedMotion = useReducedMotion();
  const sidebarSpring = useSpring({
    width: open ? 272 : 56,
    config: { tension: 280, friction: 28, mass: 0.9 },
    immediate: Boolean(reducedMotion),
  });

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

  const showTooltip = (element: HTMLElement, title: string) => {
    if (open) return;
    const rect = element.getBoundingClientRect();
    setHoveredSession({
      title,
      top: rect.top + rect.height / 2,
      left: rect.right + 8,
    });
  };

  return (
    <>
    <animated.aside
      aria-label="Sessions sidebar"
      style={{ width: sidebarSpring.width }}
      className={`relative z-20 flex h-full shrink-0 flex-col overflow-hidden border-r border-border bg-sidebar ${
        open
          ? "max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:z-40 max-lg:shadow-modal"
          : "max-lg:hidden"
      }`}
    >
      <div className="flex h-14 shrink-0 items-center justify-between px-2.5">
        {open && (
          <span className="flex min-w-0 cursor-default select-none items-center gap-2 pl-1">
            <BrandMark size={21} className="shrink-0 text-accent" />
            <span className="font-serif text-[24px] font-medium leading-none tracking-tight text-text-main">
              Verity
            </span>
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
          {open ? (
            <SidebarOpenIcon size={20} />
          ) : (
            <SidebarClosedIcon size={20} />
          )}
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

      <div
        onScroll={() => {
          setHoveredSession(null);
          setMenuSession(null);
        }}
        className="scroll-area min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2.5 pb-36"
      >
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
                        title={open ? session.title : undefined}
                        aria-label={session.title}
                        onMouseEnter={(event) =>
                          showTooltip(event.currentTarget, session.title)
                        }
                        onMouseLeave={() => {
                          if (!open) setHoveredSession(null);
                        }}
                        onFocus={(event) =>
                          showTooltip(event.currentTarget, session.title)
                        }
                        onBlur={() => {
                          if (!open) setHoveredSession(null);
                        }}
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
                        <button
                          type="button"
                          data-session-menu-trigger
                          aria-label={`Session options for ${session.title}`}
                          aria-haspopup="menu"
                          aria-expanded={menuSession?.id === session.id}
                          onClick={(event) => {
                            event.stopPropagation();
                            const rect =
                              event.currentTarget.getBoundingClientRect();
                            setMenuSession((prev) =>
                              prev?.id === session.id
                                ? null
                                : {
                                    id: session.id,
                                    title: session.title,
                                    top: Math.min(
                                      rect.bottom + 4,
                                      window.innerHeight - 110
                                    ),
                                    left: Math.max(
                                      8,
                                      Math.min(
                                        rect.right - 160,
                                        window.innerWidth - 168
                                      )
                                    ),
                                  }
                            );
                          }}
                          className={`mr-1.5 inline-flex h-7 w-7 items-center justify-center rounded-md text-text-muted transition-opacity hover:bg-surface hover:text-text-main max-lg:opacity-100 cursor-pointer ${
                            menuSession?.id === session.id
                              ? "opacity-100"
                              : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100"
                          }`}
                        >
                          <MoreIcon size={16} />
                        </button>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {open && (
        <div className="floating-fade-bottom sidebar-fade pointer-events-none absolute inset-x-0 bottom-0 z-20 pt-10">
          <div className="pointer-events-auto space-y-2 px-2.5 pb-3">
            {storageWarning && (
              <p className="rounded-md border border-evidence-line bg-evidence/10 px-2 py-1.5 text-meta leading-snug text-evidence">
                {storageWarning}
              </p>
            )}
            <p className="px-2 text-meta leading-snug text-text-muted">
              Files stay in this browser. Only text with private details hidden
              is sent for AI analysis.
            </p>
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
          </div>
        </div>
      )}
    </animated.aside>
    {!open && hoveredSession && (
      <div
        role="tooltip"
        style={{ top: hoveredSession.top, left: hoveredSession.left }}
        className="badge-enter pointer-events-none fixed z-50 max-w-[280px] -translate-y-1/2 truncate rounded-full border border-border bg-surface-elevated px-3 py-1 text-meta text-text-main shadow-card"
      >
        {hoveredSession.title}
      </div>
    )}
    {menuSession && (
      <div
        ref={menuRef}
        role="menu"
        aria-label={`Options for ${menuSession.title}`}
        style={{ top: menuSession.top, left: menuSession.left }}
        className="badge-enter fixed z-50 w-40 rounded-xl border border-border bg-surface-elevated p-1.5 shadow-modal"
      >
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            const session = sessions.find((item) => item.id === menuSession.id);
            setMenuSession(null);
            if (session) startRename(session);
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-meta text-text-main transition-colors hover:bg-hover cursor-pointer"
        >
          <PencilIcon size={14} />
          Edit session name
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            const target = menuSession;
            setMenuSession(null);
            if (
              window.confirm(
                `Delete "${target.title}" from this browser? This cannot be undone.`
              )
            ) {
              void onDelete(target.id);
            }
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-meta text-danger transition-colors hover:bg-danger/10 cursor-pointer"
        >
          <TrashIcon size={14} />
          Delete session
        </button>
      </div>
    )}
    </>
  );
}
