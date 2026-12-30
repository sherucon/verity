"use client";

import { useEffect, useId, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowUpIcon,
  ArrowUpRightIcon,
  ChevronDownIcon,
} from "@/components/icons";
import BrandMark from "./BrandMark";
import styles from "./LandingHero.module.css";

type ProductQuestion = {
  id: string;
  shortLabel: string;
  question: string;
  answer: string;
  citation: string;
  section: string;
  before: string;
  mark: string;
  after: string;
  rentTable?: boolean;
};

const PRODUCT_QUESTIONS: ProductQuestion[] = [
  {
    id: "rent",
    shortLabel: "Rent escalation",
    question: "How does rent escalate over the term?",
    answer:
      "Base rent starts at $625,000 for Year 1 and rises about 3% each year, reaching $703,443 in Year 5. Payments are monthly, in advance, on the first of each month.",
    citation: "§ 2.1",
    section: "2.1 — Base Rent",
    before:
      'Tenant shall pay annual base rent ("Base Rent") for the Premises in monthly installments in advance on the first day of each calendar month, without notice, demand, deduction, or offset, ',
    mark: "according to the following schedule",
    after:
      ": Year 1 $625,000 · Year 2 $643,750 · Year 3 $663,063 · Year 4 $682,955 · Year 5 $703,443.",
    rentTable: true,
  },
  {
    id: "sublet",
    shortLabel: "Subletting",
    question: "Can the tenant sublet the space?",
    answer:
      "Not without the landlord's prior written consent, which cannot be unreasonably withheld. The landlord has 15 business days to respond. Affiliate or successor assignments after a merger or acquisition are allowed with 10 days' notice.",
    citation: "§ 10.1–10.2",
    section: "10.1 — Assignment and Subletting",
    before: "",
    mark:
      "Tenant shall not assign this Lease or sublet all or any portion of the Premises without Landlord's prior written consent, which Landlord shall not unreasonably withhold, condition, or delay.",
    after:
      " Landlord shall respond to Tenant's written request within fifteen (15) business days. Tenant may assign this Lease to an Affiliate or to a successor in connection with a merger, acquisition, or sale of substantially all of Tenant's assets without Landlord's consent, provided that Tenant gives Landlord written notice within ten (10) days after the assignment.",
  },
  {
    id: "late",
    shortLabel: "Late rent",
    question: "What happens if rent is late?",
    answer:
      "If rent is more than five days overdue, the tenant pays a 5% late charge plus interest at the lower of 10% per year or the maximum rate allowed by law.",
    citation: "§ 2.3",
    section: "2.3 — Late Charges",
    before:
      "If Tenant fails to pay any installment of Base Rent within five (5) days after its due date, Tenant shall pay a late charge equal to ",
    mark: "five percent (5%) of the overdue amount",
    after:
      ", in addition to interest on the unpaid amount at the lesser of ten percent (10%) per annum or the maximum rate permitted by law.",
  },
];

const ROTATING_DOCUMENTS = [
  "NDA",
  "rent agreement",
  "services agreement",
  "employment contract",
];

const ROTATION_INTERVAL_MS = 2800;

function ArrowDownIcon({
  size = 16,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M12 4.5v14m0 0-5.5-5.5M12 18.5l5.5-5.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function LandingHero({ demoId }: { demoId?: string }) {
  const titleId = useId();
  const [activeQuestionId, setActiveQuestionId] = useState("rent");
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [documentIndex, setDocumentIndex] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const interval = window.setInterval(() => {
      setDocumentIndex((index) => (index + 1) % ROTATING_DOCUMENTS.length);
    }, ROTATION_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, []);

  const activeQuestion =
    PRODUCT_QUESTIONS.find((q) => q.id === activeQuestionId) ??
    PRODUCT_QUESTIONS[0];

  const chooseQuestion = (id: string) => {
    setActiveQuestionId(id);
    setSourcesOpen(false);
  };

  return (
    <section className={styles.hero} aria-labelledby={titleId}>
      <Image
        src="/raguel.png"
        alt=""
        aria-hidden="true"
        width={660}
        height={736}
        loading="eager"
        className={styles.heroFigure}
      />

      <h1 id={titleId} className={styles.heroTitle}>
        <span className={styles.heroLine}>Let&rsquo;s review your</span>
        <span className={styles.heroLine}>
          <span className={styles.srOnly}> legal documents.</span>
          <em
            key={documentIndex}
            aria-hidden="true"
            className={styles.heroWord}
          >
            {ROTATING_DOCUMENTS[documentIndex]}.
          </em>
        </span>
      </h1>
      <p className={styles.heroBody}>
        Verity reads any contract beside you, answers your questions in plain
        English, and shows you the exact passage it came from. Your file stays
        in your browser.
      </p>
      <div className={styles.heroActions}>
        <Link href="/new" className={styles.primaryCta}>
          Start a review
          <ArrowUpRightIcon size={16} />
        </Link>
        <a href="#demo" className={styles.secondaryCta}>
          Try the demo
          <ArrowDownIcon size={15} />
        </a>
      </div>

      <div id={demoId} className={styles.productStage}>
        <div
          className={styles.window}
          role="group"
          aria-label="Interactive Verity product demo"
        >
          <div className={styles.windowBar}>
            <div className={styles.windowDots} aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
            <div className={styles.windowTitle}>
              <BrandMark size={16} />
              <span>commercial-lease-agreement.pdf</span>
            </div>
            <div className={styles.windowBarMeta}>
              <span className={styles.privacyPill}>
                <span className={styles.privacyPillDot} />
                Privacy · 7 hidden
              </span>
              <span className={styles.windowSample}>Synthetic sample</span>
            </div>
          </div>

          <div className={styles.windowBody}>
            <div className={styles.chatPane}>
              <div className={styles.chatHead}>
                <span className={styles.chatAvatar}>
                  <BrandMark size={22} />
                </span>
                <div>
                  <p className={styles.chatTitle}>Ask about this document</p>
                  <p className={styles.chatMeta}>
                    Mutual question, local session
                  </p>
                </div>
              </div>

              <div
                className={styles.questionChips}
                role="group"
                aria-label="Sample questions"
              >
                {PRODUCT_QUESTIONS.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    aria-pressed={q.id === activeQuestion.id}
                    onClick={() => chooseQuestion(q.id)}
                    className={`${styles.questionChip} ${
                      q.id === activeQuestion.id
                        ? styles.questionChipActive
                        : ""
                    }`}
                  >
                    {q.question}
                  </button>
                ))}
              </div>

              <div className={styles.chatThread} aria-live="polite">
                <div className={styles.userBubble}>
                  {activeQuestion.question}
                </div>
                <div className={styles.assistantRow}>
                  <span className={styles.smallAvatar}>
                    <BrandMark size={18} />
                  </span>
                  <div className={styles.assistantBody}>
                    <p key={activeQuestion.id} className={styles.answerText}>
                      {activeQuestion.answer}
                    </p>
                    <div className={styles.answerTools}>
                      <span className={styles.citationChip}>
                        {activeQuestion.citation}
                      </span>
                      <button
                        type="button"
                        className={styles.sourcesButton}
                        aria-expanded={sourcesOpen}
                        onClick={() => setSourcesOpen((prev) => !prev)}
                      >
                        Sources (1)
                        <ChevronDownIcon
                          size={13}
                          className={`${styles.sourcesChevron} ${
                            sourcesOpen ? styles.sourcesChevronOpen : ""
                          }`}
                        />
                      </button>
                    </div>
                    {sourcesOpen && (
                      <div className={styles.sourcesPanel}>
                        <span className={styles.sourcesPanelLabel}>
                          Section {activeQuestion.section}
                        </span>
                        <p>
                          &ldquo;
                          {activeQuestion.before}
                          <mark>{activeQuestion.mark}</mark>
                          {activeQuestion.after}
                          &rdquo;
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className={styles.composer}>
                <span>Ask anything</span>
                <span className={styles.sendButton} aria-hidden="true">
                  <ArrowUpIcon size={14} />
                </span>
              </div>
            </div>

            <div className={styles.pdfPane}>
              <div className={styles.pdfToolbar}>
                <span className={styles.pdfPageInfo}>
                  Page <b>1</b> of 6
                </span>
                <span className={styles.pdfSearch}>Find in PDF...</span>
                <span className={styles.pdfZoom}>
                  <span>−</span>
                  <b>82%</b>
                  <span>+</span>
                </span>
              </div>
              <div className={styles.pdfCanvas}>
                <article className={styles.pdfPage}>
                  <div className={styles.pdfPageHeader}>
                    <span>COMMERCIAL LEASE AGREEMENT</span>
                    <span>Harborview / Brightline</span>
                  </div>
                  <p className={styles.pdfParties}>
                    Harborview Property Group LLC and Brightline Robotics Inc.
                  </p>
                  <div className={styles.pdfRule} />
                  <p className={styles.pdfSectionLabel}>
                    Section {activeQuestion.section}
                  </p>
                  <p key={activeQuestion.id} className={styles.pdfClause}>
                    {activeQuestion.before}
                    <mark className={styles.pdfMark}>
                      {activeQuestion.mark}
                    </mark>
                    {activeQuestion.after}
                  </p>
                  {activeQuestion.rentTable && (
                    <div className={styles.pdfTable}>
                      <div className={styles.pdfTableHead}>
                        <span>Lease Year</span>
                        <span>Period</span>
                        <span>Annual Base Rent</span>
                      </div>
                      {[
                        ["Year 1", "Jun 2026 – May 2027", "$625,000"],
                        ["Year 2", "Jun 2027 – May 2028", "$643,750"],
                        ["Year 3", "Jun 2028 – May 2029", "$663,063"],
                        ["Year 4", "Jun 2029 – May 2030", "$682,955"],
                        ["Year 5", "Jun 2030 – May 2031", "$703,443"],
                      ].map(([year, period, rent]) => (
                        <div key={year} className={styles.pdfTableRow}>
                          <span>{year}</span>
                          <span>{period}</span>
                          <span>{rent}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className={styles.pdfPageFooter}>
                    <span>Page 1 of 6</span>
                    <span>Verity preview</span>
                  </div>
                </article>
              </div>
            </div>
          </div>
        </div>
        <p className={styles.stageNote}>
          Click a suggested question to move the citation highlight.
        </p>
      </div>
    </section>
  );
}
