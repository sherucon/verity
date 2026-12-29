"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import type { PDFDocumentProxy } from "pdfjs-dist";
import {
  ArrowLeftIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  HighlighterIcon,
  MinusIcon,
  PlusIcon,
  SearchIcon,
  XIcon,
} from "./icons";
import {
  computeHighlightRanges,
  computeSearchRanges,
  escapeHtml,
  type HighlightItem,
  type HighlightRanges,
  type ItemRange,
  type SearchOccurrence,
} from "@/lib/pdfHighlight";
import "react-pdf/dist/Page/TextLayer.css";
import "react-pdf/dist/Page/AnnotationLayer.css";

// Self-hosted PDF.js worker so rendering works offline and without third-party requests.
pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

const EMPTY_RANGES: HighlightRanges = {};

interface PDFCanvasViewerProps {
  file: string; // URL, object URL, or base64
  totalPages?: number;
  activeCitation?: {
    chunkIndex: number;
    pageNumber?: number;
    snippet?: string;
  } | null;
  onClearCitation?: () => void;
  onOpenTextView?: () => void;
  onNewDocument?: () => void;
  onBackToChat?: () => void;
  viewMode?: "pdf" | "text";
  onViewModeChange?: (mode: "pdf" | "text") => void;
}

export default function PDFCanvasViewer({
  file,
  totalPages = 1,
  activeCitation,
  onClearCitation,
  onOpenTextView,
  onNewDocument,
  onBackToChat,
  viewMode = "pdf",
  onViewModeChange,
}: PDFCanvasViewerProps) {
  const [numPages, setNumPages] = useState<number>(totalPages || 1);
  const [retryKey, setRetryKey] = useState(0);
  const [scale, setScale] = useState<number>(1);
  const [fitScale, setFitScale] = useState<number>(1);
  const [containerWidth, setContainerWidth] = useState<number>(0);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [highlightData, setHighlightData] = useState<{
    chunkIndex: number;
    page: number;
    ranges: HighlightRanges;
  } | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchState, setSearchState] = useState<{
    query: string;
    rangesByPage: Record<number, HighlightRanges>;
    matches: SearchOccurrence[];
  } | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [pageAnnouncement, setPageAnnouncement] = useState("");
  const scrollRafRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [pageSize, setPageSize] = useState<{ width: number; height: number }>({
    width: 612,
    height: 792,
  });
  const [visiblePages, setVisiblePages] = useState<Set<number>>(
    () => new Set([1])
  );
  const supportsIntersectionObserver =
    typeof window !== "undefined" && "IntersectionObserver" in window;

  const activeHighlightPage = activeCitation
    ? activeCitation.pageNumber || 1
    : null;
  const highlightRanges =
    activeCitation &&
    highlightData?.chunkIndex === activeCitation.chunkIndex &&
    highlightData.page === activeHighlightPage
      ? highlightData.ranges
      : EMPTY_RANGES;

  const containerRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const documentWrapperRef = useRef<HTMLDivElement>(null);
  const [toolbarHeight, setToolbarHeight] = useState(64);
  const userZoomedRef = useRef(false);
  const scaleRef = useRef(scale);
  const onClearCitationRef = useRef(onClearCitation);

  useEffect(() => {
    onClearCitationRef.current = onClearCitation;
  }, [onClearCitation]);

  useEffect(() => {
    scaleRef.current = scale;
  }, [scale]);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const clampScale = (value: number) =>
      Math.min(2.5, Math.max(0.5, Math.round(value * 100) / 100));

    interface ZoomGesture {
      baseScale: number;
      ratio: number;
      originX: number;
      originY: number;
    }

    let wheelGesture: ZoomGesture | null = null;
    let wheelCommitTimer: number | null = null;
    let pinchGesture: ZoomGesture | null = null;
    let pinchStartDistance = 0;
    let pinchStartCenter = { x: 0, y: 0 };

    const resetWrapperTransform = () => {
      const wrapper = documentWrapperRef.current;
      if (!wrapper) return;
      wrapper.style.transform = "";
      wrapper.style.transformOrigin = "";
      wrapper.style.willChange = "";
    };

    const originFromPoint = (clientX: number, clientY: number) => {
      const wrapper = documentWrapperRef.current;
      if (!wrapper) return { originX: 0, originY: 0 };
      const rect = wrapper.getBoundingClientRect();
      return {
        originX: Math.max(0, Math.min(rect.width, clientX - rect.left)),
        originY: Math.max(0, Math.min(rect.height, clientY - rect.top)),
      };
    };

    const applyPreview = (gesture: ZoomGesture) => {
      const wrapper = documentWrapperRef.current;
      if (!wrapper) return;
      wrapper.style.transformOrigin = `${gesture.originX}px ${gesture.originY}px`;
      wrapper.style.transform = `scale(${gesture.ratio})`;
      wrapper.style.willChange = "transform";
    };

    const clampRatio = (gesture: ZoomGesture, ratio: number) => {
      const minRatio = 0.5 / gesture.baseScale;
      const maxRatio = 2.5 / gesture.baseScale;
      return Math.min(maxRatio, Math.max(minRatio, ratio));
    };

    const commitZoom = (gesture: ZoomGesture | null) => {
      resetWrapperTransform();
      if (!gesture) return;
      if (Math.abs(gesture.ratio - 1) > 0.001) {
        userZoomedRef.current = true;
        setScale(clampScale(gesture.baseScale * gesture.ratio));
      }
    };

    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      if (event.deltaY === 0) return;
      if (!wheelGesture) {
        const origin = originFromPoint(event.clientX, event.clientY);
        wheelGesture = {
          baseScale: scaleRef.current,
          ratio: 1,
          originX: origin.originX,
          originY: origin.originY,
        };
      }
      const factor = Math.exp(-event.deltaY * 0.003);
      wheelGesture.ratio = clampRatio(wheelGesture, wheelGesture.ratio * factor);
      applyPreview(wheelGesture);
      if (wheelCommitTimer !== null) window.clearTimeout(wheelCommitTimer);
      wheelCommitTimer = window.setTimeout(() => {
        wheelCommitTimer = null;
        const gesture = wheelGesture;
        wheelGesture = null;
        commitZoom(gesture);
      }, 140);
    };

    const touchDistance = (touches: TouchList) => {
      const first = touches[0];
      const second = touches[1];
      return Math.hypot(
        first.clientX - second.clientX,
        first.clientY - second.clientY
      );
    };

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 2) return;
      const first = event.touches[0];
      const second = event.touches[1];
      pinchStartDistance = touchDistance(event.touches);
      pinchStartCenter = {
        x: (first.clientX + second.clientX) / 2,
        y: (first.clientY + second.clientY) / 2,
      };
      const origin = originFromPoint(pinchStartCenter.x, pinchStartCenter.y);
      pinchGesture = {
        baseScale: scaleRef.current,
        ratio: 1,
        originX: origin.originX,
        originY: origin.originY,
      };
      element.style.touchAction = "none";
    };

    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length !== 2 || !pinchGesture) return;
      event.preventDefault();
      if (pinchStartDistance <= 0) return;
      const ratio = touchDistance(event.touches) / pinchStartDistance;
      pinchGesture.ratio = clampRatio(pinchGesture, ratio);
      applyPreview(pinchGesture);
    };

    const onTouchEnd = (event: TouchEvent) => {
      if (event.touches.length >= 2 || !pinchGesture) return;
      const gesture = pinchGesture;
      pinchGesture = null;
      pinchStartDistance = 0;
      element.style.touchAction = "pan-x pan-y";
      commitZoom(gesture);
    };

    element.addEventListener("wheel", onWheel, { passive: false });
    element.addEventListener("touchstart", onTouchStart, { passive: false });
    element.addEventListener("touchmove", onTouchMove, { passive: false });
    element.addEventListener("touchend", onTouchEnd, { passive: true });
    element.addEventListener("touchcancel", onTouchEnd, { passive: true });
    return () => {
      if (wheelCommitTimer !== null) window.clearTimeout(wheelCommitTimer);
      element.removeEventListener("wheel", onWheel);
      element.removeEventListener("touchstart", onTouchStart);
      element.removeEventListener("touchmove", onTouchMove);
      element.removeEventListener("touchend", onTouchEnd);
      element.removeEventListener("touchcancel", onTouchEnd);
      element.style.touchAction = "pan-x pan-y";
      resetWrapperTransform();
    };
  }, []);

  useEffect(() => {
    const toolbar = toolbarRef.current;
    if (!toolbar) return;
    let frame = 0;
    const update = () => {
      const next = Math.round(toolbar.getBoundingClientRect().height);
      setToolbarHeight((prev) => (prev === next ? prev : next));
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    schedule();
    if (typeof ResizeObserver === "undefined") {
      return () => cancelAnimationFrame(frame);
    }
    const observer = new ResizeObserver(schedule);
    observer.observe(toolbar);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const updateWidth = () => setContainerWidth(element.clientWidth);
    updateWidth();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(updateWidth);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    userZoomedRef.current = false;
  }, [pdfDoc]);

  useEffect(() => {
    if (!pdfDoc || containerWidth <= 0) return;
    let cancelled = false;
    pdfDoc
      .getPage(1)
      .then((page) => {
        if (cancelled) return;
        const baseViewport = page.getViewport({ scale: 1 });
        const baseWidth = baseViewport.width;
        setPageSize({ width: baseViewport.width, height: baseViewport.height });
        const horizontalPadding = containerWidth < 640 ? 32 : 48;
        const nextScale = Math.min(
          1.25,
          Math.max(0.55, (containerWidth - horizontalPadding) / baseWidth)
        );
        const rounded = Math.round(nextScale * 100) / 100;
        setFitScale(rounded);
        if (!userZoomedRef.current) setScale(rounded);
      })
      .catch(() => {
        // keep current scale when page metrics are unavailable
      });
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, containerWidth]);

  const onDocumentLoadSuccess = (doc: PDFDocumentProxy) => {
    setPdfDoc(doc);
    setNumPages(doc.numPages);
    setError(null);
  };

  const onDocumentLoadError = (err: Error) => {
    console.error("PDF load error:", err);
    setError(
      "We couldn't display this PDF. The extracted text and chat are still available."
    );
  };

  const retryViewer = () => {
    setError(null);
    setPdfDoc(null);
    setHighlightData(null);
    setRetryKey((prev) => prev + 1);
  };

  // When activeCitation arrives from chat, compute exact ranges on the target page
  useEffect(() => {
    if (!activeCitation) return;

    const pageToJump = activeCitation.pageNumber || 1;
    const chunkIndex = activeCitation.chunkIndex;
    const snippet = activeCitation.snippet || "";
    let cancelled = false;

    if (pdfDoc) {
      pdfDoc
        .getPage(pageToJump)
        .then((page) => page.getTextContent())
        .then((textContent) => {
          if (cancelled) return;
          const items: HighlightItem[] = [];
          textContent.items.forEach((item, itemIndex) => {
            if ("str" in item && typeof item.str === "string") {
              items.push({ itemIndex, str: item.str });
            }
          });
          setHighlightData({
            chunkIndex,
            page: pageToJump,
            ranges: computeHighlightRanges(snippet, items),
          });
        })
        .catch((loadErr) => {
          console.warn("Failed to compute citation highlight:", loadErr);
        });
    }

    const autoClearTimer = window.setTimeout(() => {
      if (!cancelled) onClearCitationRef.current?.();
    }, 3000);

    return () => {
      cancelled = true;
      window.clearTimeout(autoClearTimer);
    };
  }, [activeCitation, pdfDoc]);

  // Scroll the page into view, then center the first highlighted mark
  useEffect(() => {
    if (activeHighlightPage === null) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const behavior: ScrollBehavior = reducedMotion ? "auto" : "smooth";
    const pageElement = document.getElementById(`pdf-page-${activeHighlightPage}`);
    if (pageElement) {
      pageElement.scrollIntoView({ behavior, block: "start" });
    }

    const markTimer = setTimeout(() => {
      const markElement = document.querySelector(
        `#pdf-page-${activeHighlightPage} mark.citation-hit`
      );
      if (markElement) {
        markElement.scrollIntoView({ behavior, block: "center" });
      }
    }, 350);

    return () => clearTimeout(markTimer);
  }, [activeHighlightPage, highlightRanges, visiblePages]);

  // Zoom helpers
  const zoomIn = () => {
    userZoomedRef.current = true;
    setScale((prev) => Math.min(prev + 0.15, 2.5));
  };
  const zoomOut = () => {
    userZoomedRef.current = true;
    setScale((prev) => Math.max(prev - 0.15, 0.5));
  };
  const resetZoom = () => {
    userZoomedRef.current = false;
    setScale(fitScale);
  };

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  const updateCurrentPage = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const pages = container.querySelectorAll<HTMLElement>("[data-pdf-page]");
    if (pages.length === 0) return;
    const containerTop = container.getBoundingClientRect().top;
    const threshold = containerTop + Math.min(180, container.clientHeight * 0.35);
    let next = 1;
    for (const element of pages) {
      const pageNumber = Number(element.dataset.pdfPage);
      if (!Number.isFinite(pageNumber)) continue;
      const rect = element.getBoundingClientRect();
      if (rect.top <= threshold) next = pageNumber;
      else break;
    }
    setCurrentPage(next);
    if (document.activeElement?.id !== "pdf-page-jump") {
      setPageInput(String(next));
    }
  }, []);

  const handleViewerScroll = () => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      updateCurrentPage();
    });
  };

  const jumpToPage = (value?: string | number) => {
    const parsed =
      typeof value === "number" ? value : parseInt(value ?? pageInput, 10);
    if (!Number.isFinite(parsed)) {
      setPageInput(String(currentPage));
      return;
    }
    const target = Math.min(numPages, Math.max(1, parsed));
    setCurrentPage(target);
    setPageInput(String(target));
    const element = document.getElementById(`pdf-page-${target}`);
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element?.scrollIntoView({
      behavior: reducedMotion ? "auto" : "smooth",
      block: "start",
    });
    setPageAnnouncement(`Page ${target} of ${numPages}`);
  };

  // Debounced, page-wide search across the PDF text layer.
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const query = searchQuery.trim();
      if (query.length < 2 || !pdfDoc) {
        if (!cancelled) {
          setSearchState(null);
          setSearchLoading(false);
          setActiveMatchIndex(0);
        }
        return;
      }
      setSearchLoading(true);
      try {
        const rangesByPage: Record<number, HighlightRanges> = {};
        const matches: SearchOccurrence[] = [];
        for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber++) {
          const page = await pdfDoc.getPage(pageNumber);
          const textContent = await page.getTextContent();
          const items: HighlightItem[] = [];
          textContent.items.forEach((item, itemIndex) => {
            if ("str" in item && typeof item.str === "string") {
              items.push({ itemIndex, str: item.str });
            }
          });
          const result = computeSearchRanges(query, items, pageNumber);
          rangesByPage[pageNumber] = result.ranges;
          matches.push(...result.matches);
        }
        if (cancelled) return;
        setSearchState({ query, rangesByPage, matches });
        setActiveMatchIndex(0);
        setPageAnnouncement(
          matches.length > 0
            ? `Match 1 of ${matches.length}`
            : `No matches for ${query}`
        );
      } catch (searchErr) {
        if (cancelled) return;
        console.warn("PDF search failed:", searchErr);
        setSearchState({ query, rangesByPage: {}, matches: [] });
        setPageAnnouncement("Search is unavailable right now.");
      } finally {
        if (!cancelled) setSearchLoading(false);
      }
    }, 240);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, pdfDoc]);

  // Keep the active search match in view.
  useEffect(() => {
    const matches = searchState?.matches ?? [];
    if (matches.length === 0) return;
    const active = matches[activeMatchIndex];
    if (!active) return;
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const behavior: ScrollBehavior = reducedMotion ? "auto" : "smooth";
    const pageElement = document.getElementById(
      `pdf-page-${active.pageNumber}`
    );
    pageElement?.scrollIntoView({ behavior, block: "start" });
    const timer = window.setTimeout(() => {
      const markElement = document.querySelector(
        `#pdf-page-${active.pageNumber} mark.search-hit-active`
      );
      markElement?.scrollIntoView({ behavior, block: "center" });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchState, activeMatchIndex]);

  // Escape clears search/highlight; "/" focuses PDF search.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const typing =
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        Boolean(target?.isContentEditable);
      if (
        event.key === "/" &&
        !typing &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey
      ) {
        event.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (event.key === "Escape" && searchQuery) {
        setSearchQuery("");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [searchQuery]);

  const totalSearchMatches = searchState?.matches.length ?? 0;
  const searchActive = searchQuery.trim().length >= 2;

  const goToMatch = (direction: number) => {
    if (totalSearchMatches === 0) return;
    const nextIndex =
      (activeMatchIndex + direction + totalSearchMatches) %
      totalSearchMatches;
    setActiveMatchIndex(nextIndex);
    setPageAnnouncement(`Match ${nextIndex + 1} of ${totalSearchMatches}`);
  };

  // Render only the pages near the viewport; far pages stay as sized placeholders.
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !pdfDoc || !supportsIntersectionObserver) return;
    const elements = container.querySelectorAll<HTMLElement>(
      "[data-pdf-page]"
    );
    if (elements.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        setVisiblePages((prev) => {
          const next = new Set(prev);
          let changed = false;
          for (const entry of entries) {
            const pageNumber = Number(
              (entry.target as HTMLElement).dataset.pdfPage
            );
            if (!Number.isFinite(pageNumber)) continue;
            if (entry.isIntersecting) {
              if (!next.has(pageNumber)) {
                next.add(pageNumber);
                changed = true;
              }
            } else if (next.delete(pageNumber)) {
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      },
      { root: container, rootMargin: "350px 0px", threshold: 0.01 }
    );
    for (const element of elements) observer.observe(element);
    return () => observer.disconnect();
  }, [pdfDoc, supportsIntersectionObserver]);

  // In-PDF Text Layer custom renderer returning escaped HTML with precise highlights
  const renderCustomText = useCallback(
    (page: number, textItem: { str: string; itemIndex: number }): string => {
      const str = textItem.str;
      if (!str) return "";

      const citationRanges: ItemRange[] =
        activeHighlightPage === page
          ? highlightRanges[textItem.itemIndex] || []
          : [];
      const searchRanges: ItemRange[] =
        searchState?.rangesByPage?.[page]?.[textItem.itemIndex] || [];
      const activeMatch = searchState?.matches[activeMatchIndex];
      const activeFragments =
        activeMatch?.pageNumber === page
          ? activeMatch.fragments.filter(
              (fragment) => fragment.itemIndex === textItem.itemIndex
            )
          : [];

      const specs: Array<{
        start: number;
        end: number;
        classes: string[];
      }> = [];
      for (const [start, end] of citationRanges) {
        specs.push({ start, end, classes: ["citation-hit"] });
      }
      for (const [start, end] of searchRanges) {
        const isActive = activeFragments.some(
          (fragment) => fragment.start < end && fragment.end > start
        );
        specs.push({
          start,
          end,
          classes: isActive
            ? ["search-hit", "search-hit-active"]
            : ["search-hit"],
        });
      }
      if (specs.length === 0) return escapeHtml(str);

      const clampedSpecs = specs
        .map((spec) => ({
          ...spec,
          start: Math.max(0, Math.min(spec.start, str.length)),
          end: Math.max(0, Math.min(spec.end, str.length)),
        }))
        .filter((spec) => spec.end > spec.start);
      if (clampedSpecs.length === 0) return escapeHtml(str);

      const boundaries = Array.from(
        new Set([
          0,
          str.length,
          ...clampedSpecs.flatMap((spec) => [spec.start, spec.end]),
        ])
      ).sort((a, b) => a - b);

      let html = "";
      for (let index = 0; index < boundaries.length - 1; index++) {
        const start = boundaries[index];
        const end = boundaries[index + 1];
        if (end <= start) continue;
        const classes = new Set<string>();
        for (const spec of clampedSpecs) {
          if (spec.start < end && spec.end > start) {
            for (const className of spec.classes) classes.add(className);
          }
        }
        if (classes.size === 0) {
          html += escapeHtml(str.slice(start, end));
        } else {
          html += `<mark class="${Array.from(classes).join(" ")}">${escapeHtml(
            str.slice(start, end)
          )}</mark>`;
        }
      }
      return html;
    },
    [
      activeHighlightPage,
      highlightRanges,
      searchState,
      activeMatchIndex,
    ]
  );

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-bg text-text-main">
      {/* Main Canvas Scroll Area */}
      <div
        ref={containerRef}
        style={{ touchAction: "pan-x pan-y" }}
        onScroll={handleViewerScroll}
        className="scroll-area flex-1 overflow-auto bg-bg"
      >
      {/* Viewer toolbar */}
      <div
        ref={toolbarRef}
        className="floating-chrome-top sticky top-0 z-30 px-3 pb-5 pt-3"
      >
        <div role="status" aria-live="polite" className="sr-only">
          {pageAnnouncement}
        </div>
        {(onBackToChat || activeHighlightPage !== null) && (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {onBackToChat && (
              <button
                type="button"
                onClick={onBackToChat}
                className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs text-text-secondary transition-colors hover:bg-hover hover:text-text-main lg:hidden cursor-pointer"
              >
                <ArrowLeftIcon size={15} />
                Back to chat
              </button>
            )}
            {activeHighlightPage !== null && (
              <div className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-full border border-evidence-line bg-evidence/10 px-2.5 py-1 text-meta font-medium text-evidence">
                <HighlighterIcon size={13} className="shrink-0" />
                <span className="hidden sm:inline">Highlighted</span>
                <span>p.{activeHighlightPage}</span>
              </div>
            )}
          </div>
        )}
        <div
          className={`flex flex-wrap items-center gap-2 ${
            onBackToChat || activeHighlightPage !== null ? "mt-2" : ""
          }`}
        >
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-bg px-2 text-meta text-text-muted">
            <label htmlFor="pdf-page-jump" className="shrink-0">
              Page
            </label>
            <input
              id="pdf-page-jump"
              type="text"
              inputMode="numeric"
              value={pageInput}
              onChange={(event) => {
                setPageInput(event.target.value.replace(/[^0-9]/g, ""));
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  jumpToPage();
                }
                if (event.key === "Escape") {
                  setPageInput(String(currentPage));
                  event.currentTarget.blur();
                }
              }}
              onBlur={() => jumpToPage()}
              aria-label={`Page number, ${numPages} pages total`}
              title="Type a page number and press Enter"
              className="h-11 w-11 rounded border border-transparent bg-transparent text-center font-mono text-xs text-text-main focus:border-accent sm:h-8 sm:w-8"
            />
            <span className="shrink-0 whitespace-nowrap">of {numPages}</span>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="relative">
                <SearchIcon
                  size={14}
                  className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-text-muted"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      goToMatch(event.shiftKey ? -1 : 1);
                    } else if (event.key === "Escape") {
                      setSearchQuery("");
                      event.currentTarget.blur();
                    }
                  }}
                  placeholder="Find in PDF..."
                  aria-label="Find in PDF"
                  className="h-11 w-36 rounded-lg border border-border bg-bg pl-7 pr-11 text-xs text-text-main placeholder-text-muted transition-colors focus:border-accent sm:h-8 sm:pr-7"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear search"
                    className="absolute right-0 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-md text-text-muted hover:bg-surface hover:text-text-main sm:right-1 sm:h-6 sm:w-6 cursor-pointer"
                  >
                    <XIcon size={12} />
                  </button>
                )}
              </div>
              {searchActive && (
                <div
                  role="status"
                  aria-live="polite"
                  className="flex items-center gap-1 text-meta text-text-muted"
                >
                  <span
                    className={
                      !searchLoading && searchState && totalSearchMatches === 0
                        ? "text-danger"
                        : undefined
                    }
                  >
                    {searchLoading
                      ? "Searching..."
                      : searchState && totalSearchMatches === 0
                        ? "No matches"
                        : totalSearchMatches > 0
                          ? `${activeMatchIndex + 1} of ${totalSearchMatches}`
                          : ""}
                  </span>
                  {totalSearchMatches > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => goToMatch(-1)}
                        aria-label="Previous match"
                        title="Previous match (Shift+Enter)"
                        className="inline-flex h-11 w-11 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-surface hover:text-text-main sm:h-7 sm:w-7 cursor-pointer"
                      >
                        <ChevronUpIcon size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => goToMatch(1)}
                        aria-label="Next match"
                        title="Next match (Enter)"
                        className="inline-flex h-11 w-11 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-surface hover:text-text-main sm:h-7 sm:w-7 cursor-pointer"
                      >
                        <ChevronDownIcon size={14} />
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center rounded-lg border border-border bg-bg p-0.5 text-xs">
              <button
                type="button"
                onClick={zoomOut}
                disabled={scale <= 0.6}
                className="inline-flex h-11 w-11 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-surface hover:text-text-main disabled:opacity-30 sm:h-7 sm:w-7 cursor-pointer"
                title="Zoom out"
                aria-label="Zoom out"
              >
                <MinusIcon size={14} />
              </button>
              <button
                type="button"
                onClick={resetZoom}
                className="h-11 min-w-11 rounded-md px-2 text-meta text-text-main transition-colors hover:bg-surface sm:h-7 sm:min-w-0 cursor-pointer"
                title="Reset zoom"
                aria-label="Reset zoom"
              >
                {Math.round(scale * 100)}%
              </button>
              <button
                type="button"
                onClick={zoomIn}
                disabled={scale >= 2.5}
                className="inline-flex h-11 w-11 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-surface hover:text-text-main disabled:opacity-30 sm:h-7 sm:w-7 cursor-pointer"
                title="Zoom in"
                aria-label="Zoom in"
              >
                <PlusIcon size={14} />
              </button>
            </div>
            {onViewModeChange && (
              <div
                role="group"
                aria-label="Document view"
                className="ml-auto inline-flex rounded-lg border border-border bg-bg p-0.5 text-meta sm:ml-0"
              >
                <button
                  type="button"
                  onClick={() => onViewModeChange("pdf")}
                  aria-pressed={viewMode === "pdf"}
                  className={`inline-flex min-h-11 items-center rounded-md px-2.5 transition-colors sm:min-h-7 cursor-pointer ${
                    viewMode === "pdf"
                      ? "bg-surface text-text-main"
                      : "text-text-secondary hover:text-text-main"
                  }`}
                >
                  PDF
                </button>
                <button
                  type="button"
                  onClick={() => onViewModeChange("text")}
                  aria-pressed={viewMode === "text"}
                  className={`inline-flex min-h-11 items-center rounded-md px-2.5 transition-colors sm:min-h-7 cursor-pointer ${
                    viewMode === "text"
                      ? "bg-surface text-text-main"
                      : "text-text-secondary hover:text-text-main"
                  }`}
                >
                  Text
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

        {error ? (
          <div
            role="alert"
            className="mx-auto my-12 max-w-md rounded-card border border-danger/30 bg-surface p-6 text-center"
          >
            <h3 className="text-base font-semibold text-text-main">
              PDF preview unavailable
            </h3>
            <p className="mt-2 text-body leading-relaxed text-text-secondary">
              {error}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={retryViewer}
                className="inline-flex min-h-11 items-center rounded-lg bg-accent px-3 text-meta font-semibold text-accent-foreground transition-colors hover:bg-accent-strong sm:min-h-9 cursor-pointer"
              >
                Retry viewer
              </button>
              {onOpenTextView && (
                <button
                  type="button"
                  onClick={onOpenTextView}
                  className="inline-flex min-h-11 items-center rounded-lg border border-border bg-surface-elevated px-3 text-meta text-text-main transition-colors hover:bg-hover sm:min-h-9 cursor-pointer"
                >
                  Open text view
                </button>
              )}
              {onNewDocument && (
                <button
                  type="button"
                  onClick={onNewDocument}
                  className="inline-flex min-h-11 items-center rounded-lg border border-border px-3 text-meta text-text-secondary transition-colors hover:bg-hover hover:text-text-main sm:min-h-9 cursor-pointer"
                >
                  New document
                </button>
              )}
            </div>
          </div>
        ) : (
          <div ref={documentWrapperRef} className="w-full">
          <Document
            key={retryKey}
            file={file}
            onLoadSuccess={onDocumentLoadSuccess}
            onLoadError={onDocumentLoadError}
            loading={
              <div className="flex flex-col items-center justify-center space-y-3 py-20">
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-accent border-t-transparent" />
                <span className="text-xs text-text-muted">Rendering PDF pages...</span>
              </div>
            }
            className="mx-auto flex w-fit min-w-full flex-col items-center space-y-6 p-4 sm:p-6"
          >
            {Array.from(new Array(numPages), (_, index) => {
              const pageNumber = index + 1;
              const shouldRender =
                !supportsIntersectionObserver ||
                visiblePages.has(pageNumber) ||
                activeHighlightPage === pageNumber;
              const placeholderWidth = Math.round(pageSize.width * scale);
              const placeholderHeight = Math.round(pageSize.height * scale);

              return (
                <div
                  key={`pdf-page-container-${pageNumber}`}
                  id={`pdf-page-${pageNumber}`}
                  data-pdf-page={pageNumber}
                  style={{ scrollMarginTop: toolbarHeight + 12 }}
                  className="relative overflow-hidden rounded-xl shadow-card ring-1 ring-border transition-shadow hover:ring-border-strong"
                >
                  {shouldRender ? (
                    <Page
                      pageNumber={pageNumber}
                      scale={scale}
                      renderTextLayer={true}
                      renderAnnotationLayer={false}
                      customTextRenderer={(textItem) =>
                        renderCustomText(pageNumber, textItem)
                      }
                      className="bg-paper"
                    />
                  ) : (
                    <div
                      aria-hidden="true"
                      className="bg-surface"
                      style={{
                        width: placeholderWidth,
                        height: placeholderHeight,
                      }}
                    />
                  )}
                </div>
              );
            })}
          </Document>
          </div>
        )}
      </div>
    </div>
  );
}
