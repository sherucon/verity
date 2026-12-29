"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  CheckIcon,
} from "@/components/icons";
import BrandMark from "./BrandMark";
import LandingHero from "./LandingHero";
import styles from "./LandingPage.module.css";

type SampleQuestion = {
  id: string;
  question: string;
  answer: string;
  citation: string;
  section: string;
  sectionTitle: string;
  before: string;
  mark: string;
  after: string;
};

const SAMPLE_QUESTIONS: SampleQuestion[] = [
  {
    id: "duration",
    question: "How long do confidentiality obligations last?",
    answer:
      "The agreement runs for three years, but confidentiality survives for five years after each disclosure. Trade secrets stay protected for as long as they remain trade secrets.",
    citation: "§ 6.2 · Term and Termination",
    section: "6.2",
    sectionTitle: "Term and Termination",
    before:
      "The confidentiality and non-use obligations in this Agreement shall survive termination or expiration of this Agreement for a period of ",
    mark: "five (5) years",
    after:
      " after the date of each disclosure; provided that obligations with respect to trade secrets shall survive termination for so long as the information remains a trade secret under applicable law.",
  },
  {
    id: "ownership",
    question: "Who owns the confidential information?",
    answer:
      "The disclosing party keeps sole ownership. Nothing in the agreement grants a license beyond using the information for the stated purpose.",
    citation: "§ 5.1 · No License and Ownership",
    section: "5.1",
    sectionTitle: "No License and Ownership",
    before: "All Confidential Information ",
    mark: "remains the sole and exclusive property of the Disclosing Party",
    after:
      ". Nothing in this Agreement grants the Receiving Party any license or other right in or to the Disclosing Party's intellectual property, except the limited right to use Confidential Information for the Purpose in accordance with this Agreement.",
  },
  {
    id: "return",
    question: "What happens to copies after termination?",
    answer:
      "After a written request, copies must be returned or destroyed within 15 days, with written certification if asked. One archival copy may be kept for legal and compliance purposes.",
    citation: "§ 7 · Return or Destruction of Information",
    section: "7",
    sectionTitle: "Return or Destruction of Information",
    before: "Within ",
    mark: "fifteen (15) days",
    after:
      " after written request by the Disclosing Party following termination of this Agreement, the Receiving Party shall return or destroy all Confidential Information of the Disclosing Party, including all copies, extracts, and derivative materials, and shall certify such destruction in writing if requested. The Receiving Party may retain one archival copy solely for legal and compliance purposes, subject to the terms of this Agreement.",
  },
  {
    id: "assignment",
    question: "Can either party assign the agreement?",
    answer:
      "Not without the other party's prior written consent, except to an affiliate or in connection with a merger, acquisition, or sale of substantially all assets.",
    citation: "§ 11.1 · Miscellaneous",
    section: "11.1",
    sectionTitle: "Miscellaneous",
    before: "",
    mark:
      "Neither Party may assign this Agreement without the prior written consent of the other Party",
    after:
      ", except to an Affiliate or in connection with a merger, acquisition, or sale of substantially all of its assets.",
  },
];

const RAW_SAMPLE =
  "Helix Therapeutics LLC, located at 75 Sidney Street, Cambridge, Massachusetts, shall hold all Confidential Information in strict confidence for three (3) years.";

const REDACTED_PARTS: Array<{ text: string; token?: boolean }> = [
  { text: "[PARTY_A]", token: true },
  { text: ", located at " },
  { text: "[ADDRESS_1]", token: true },
  { text: ", " },
  { text: "[CITY_STATE]", token: true },
  {
    text: ", shall hold all Confidential Information in strict confidence for three (3) years.",
  },
];

export default function LandingPage() {
  const [activeId, setActiveId] = useState("duration");
  const [redactionView, setRedactionView] = useState<"original" | "redacted">(
    "redacted"
  );

  useEffect(() => {
    const { body } = document;
    const previousOverflow = body.style.overflow;
    const previousOverflowX = body.style.overflowX;
    body.style.overflow = "auto";
    body.style.overflowX = "hidden";
    return () => {
      body.style.overflow = previousOverflow;
      body.style.overflowX = previousOverflowX;
    };
  }, []);
  const active =
    SAMPLE_QUESTIONS.find((item) => item.id === activeId) ??
    SAMPLE_QUESTIONS[0];

  return (
    <div id="top" className={styles.page}>
      <nav className={styles.nav} aria-label="Primary navigation">
        <Link href="/" className={styles.brand}>
          <BrandMark size={23} />
          <span>Verity</span>
        </Link>
        <div className={styles.navLinks}>
          <a href="#demo">Try it</a>
          <a href="#how">Product</a>
          <a href="#privacy">Privacy</a>
        </div>
        <Link href="/new" className={styles.navCta}>
          Open Verity
          <ArrowUpRightIcon size={14} />
        </Link>
      </nav>

      <main>
        <LandingHero />

        <section id="demo" className={styles.demoSection} aria-labelledby="qc-demo-title">
          <div className={styles.sectionIntro}>
            <h2 id="qc-demo-title" className={styles.demoTitle}>
              Ask a question.
              <br />
              Read the receipt.
            </h2>
            <p>
              This is a synthetic mutual NDA. Pick a question and follow the
              answer back to the exact language that supports it.
            </p>
          </div>

          <div className={styles.demoSpread}>
            <div className={styles.questionColumn}>
              <p className={styles.spreadLabel}>Mutual NDA · synthetic sample</p>
              <div
                className={styles.questionList}
                role="group"
                aria-label="Sample questions"
              >
                {SAMPLE_QUESTIONS.map((item) => {
                  const selected = item.id === active.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setActiveId(item.id)}
                      className={`${styles.questionButton} ${
                        selected ? styles.questionButtonActive : ""
                      }`}
                    >
                      <span>{item.question}</span>
                      <ArrowRightIcon size={16} />
                    </button>
                  );
                })}
              </div>

              <div className={styles.answerPanel} aria-live="polite">
                <div className={styles.answerPanelTop}>
                  <span className={styles.avatarBadge}>
                    <BrandMark size={22} />
                  </span>
                  <span className={styles.answerPanelLabel}>Verity</span>
                </div>
                <p key={`answer-${active.id}`} className={styles.answerPanelText}>
                  {active.answer}
                </p>
                <div className={styles.answerPanelSource}>
                  <span className={styles.citationChip}>{active.citation}</span>
                </div>
              </div>
            </div>

            <div className={styles.documentStage}>
              <article className={styles.docSheet}>
                <div className={styles.docHeader}>
                  <span>MUTUAL NON-DISCLOSURE AGREEMENT</span>
                  <span className={styles.sampleTag}>Synthetic sample</span>
                </div>
                <p className={styles.docRecital}>
                  This Mutual Non-Disclosure Agreement is entered into as of
                  April 15, 2026, by and between Helix Therapeutics LLC and
                  Orion Ventures Partners LP.
                </p>
                <div className={styles.docRule} />
                <div className={styles.docSectionHead}>
                  Section {active.section} — {active.sectionTitle}
                </div>
                <p key={`clause-${active.id}`} className={styles.docParagraph}>
                  {active.before}
                  <mark className={styles.docMark}>{active.mark}</mark>
                  {active.after}
                </p>
                <div className={styles.docFooter}>
                  <span>Page 2 of 2</span>
                  <span>Mutual NDA</span>
                </div>
              </article>
              <div className={styles.stageCaption}>
                <span>Citation highlight</span>
                <span aria-hidden="true">↖</span>
              </div>
            </div>
          </div>
        </section>

        <section id="how" className={styles.productSection} aria-labelledby="qc-product-title">
          <div className={styles.productIntro}>
            <h2 id="qc-product-title">
              Built for the way people
              <br />
              actually read contracts.
            </h2>
          </div>

          <div className={styles.featureRows}>
            <article className={styles.featureRow}>
              <h3 className={styles.featureWord}>Read</h3>
              <p>
                The PDF stays open beside you. Zoom in, search the pages, switch
                to plain text, and jump straight to the clause a citation points
                to.
              </p>
              <div className={styles.featureVisual} aria-hidden="true">
                <div className={styles.miniViewer}>
                  <div className={styles.miniViewerBar}>
                    <span className={styles.miniPage}>Page 1 of 6</span>
                    <span className={styles.miniToggle}>
                      <b>PDF</b>
                      <span>Text</span>
                    </span>
                  </div>
                  <div className={styles.miniSheet}>
                    <span className={styles.miniSheetLineLong} />
                    <span className={styles.miniSheetLineMid} />
                    <span className={styles.miniSheetLineMark} />
                    <span className={styles.miniSheetLineLong} />
                    <span className={styles.miniSheetLineShort} />
                  </div>
                </div>
              </div>
            </article>

            <article className={styles.featureRow}>
              <h3 className={styles.featureWord}>Ask</h3>
              <p>
                No prompt engineering. Ask the question you would ask a
                colleague, in your own words, about this document.
              </p>
              <div className={styles.featureVisual} aria-hidden="true">
                <div className={styles.miniChat}>
                  <span className={styles.miniQuestionBubble}>
                    Can the tenant sublet?
                  </span>
                  <div className={styles.miniReply}>
                    <BrandMark size={18} />
                    <span>
                      Only with the landlord&apos;s prior written consent, not
                      to be unreasonably withheld.
                    </span>
                  </div>
                  <span className={styles.citationChip}>§ 10.1</span>
                </div>
              </div>
            </article>

            <article className={styles.featureRow}>
              <h3 className={styles.featureWord}>Trace</h3>
              <p>
                Every answer carries its receipts. Open the sources behind it,
                click a citation, and read the passage in context.
              </p>
              <div className={styles.featureVisual} aria-hidden="true">
                <div className={styles.miniSources}>
                  <span className={styles.miniSourcesToggle}>
                    Sources (2) <span>⌄</span>
                  </span>
                  <div className={styles.miniSourceRow}>
                    <span className={styles.miniSourceLabel}>
                      § 6.2 · Term and Termination
                    </span>
                    <span>
                      &ldquo;...shall survive termination or expiration for a
                      period of five (5) years...&rdquo;
                    </span>
                  </div>
                </div>
              </div>
            </article>
          </div>
        </section>

        <section id="privacy" className={styles.privacySection} aria-labelledby="qc-privacy-title">
          <div className={styles.privacyCopy}>
            <h2 id="qc-privacy-title">
              Only the redacted
              <br />
              version leaves
              <br />
              this browser.
            </h2>
            <p>
              Your PDF and chat history stay on this device. Before any text is
              sent for AI analysis, Verity replaces names, companies, addresses,
              and any custom terms you add. The placeholders are restored on the
              way back, so the answer still makes sense to you.
            </p>
            <ul className={styles.privacyList}>
              <li>
                <CheckIcon size={15} />
                Built-in legal redaction, on by default
              </li>
              <li>
                <CheckIcon size={15} />
                Optional on-device AI for extra entity detection
              </li>
              <li>
                <CheckIcon size={15} />
                Custom terms and an allow list you control
              </li>
            </ul>
          </div>

          <div className={styles.redactionLab}>
            <div className={styles.labHeader}>
              <span className={styles.labTitle}>Redaction preview</span>
              <div
                className={styles.segmented}
                role="group"
                aria-label="Choose redaction view"
              >
                <button
                  type="button"
                  aria-pressed={redactionView === "original"}
                  onClick={() => setRedactionView("original")}
                  className={
                    redactionView === "original" ? styles.segmentActive : ""
                  }
                >
                  Original
                </button>
                <button
                  type="button"
                  aria-pressed={redactionView === "redacted"}
                  onClick={() => setRedactionView("redacted")}
                  className={
                    redactionView === "redacted" ? styles.segmentActive : ""
                  }
                >
                  What AI sees
                </button>
              </div>
            </div>

            <div className={styles.labBody} aria-live="polite">
              <span className={styles.labLabel}>
                {redactionView === "original"
                  ? "On your device"
                  : "Sent for analysis"}
              </span>
              {redactionView === "original" ? (
                <p key="original" className={styles.labText}>
                  {RAW_SAMPLE}
                </p>
              ) : (
                <p key="redacted" className={styles.labText}>
                  {REDACTED_PARTS.map((part, index) =>
                    part.token ? (
                      <span key={index} className={styles.redactionToken}>
                        {part.text}
                      </span>
                    ) : (
                      <span key={index}>{part.text}</span>
                    )
                  )}
                </p>
              )}
            </div>

            <div className={styles.labFooter}>
              <span className={styles.labStatus}>
                <span className={styles.statusDot} />
                {redactionView === "original"
                  ? "Stays in this browser"
                  : "3 details hidden before sending"}
              </span>
              <span className={styles.labFootnote}>
                Fail-closed if redaction is unavailable
              </span>
            </div>
          </div>
        </section>

        <section className={styles.closing} aria-labelledby="qc-closing-title">
          <div className={styles.closingInner}>
            <BrandMark size={34} className={styles.closingMark} />
            <h2 id="qc-closing-title">
              The document is open.
              <br />
              Go ahead and <em>ask</em>.
            </h2>
            <p>
              Drop in a PDF, ask your first question, and read the clause behind
              the answer.
            </p>
            <div className={styles.closingActions}>
              <Link href="/new" className={styles.primaryCta}>
                Start a review
                <ArrowUpRightIcon size={16} />
              </Link>
              <a href="#how" className={styles.textLink}>
                How Verity works
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerBrand}>
          <BrandMark size={20} />
          <span>Verity</span>
        </div>
        <p>Local-first legal document review. Synthetic sample content.</p>
        <div className={styles.footerLinks}>
          <a href="#privacy">Privacy</a>
          <Link href="/new">Open Verity</Link>
        </div>
      </footer>
    </div>
  );
}
