"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import type { Assignee } from "@/lib/assignee-values";
import type { CareRequestDetail } from "@/lib/care-requests";
import type { RequestStatusOption } from "@/lib/request-status-values";

// The print view for selected requests: one request per page, its key details
// first and then every answered question. Checkbox questions' answers print as
// a checklist, one empty box per ticked item, for ticking off while packing. It's rendered into <body> and brings
// its own stylesheet, which hides it on screen and hides everything else when
// printing, so only the selected requests' details are printed. Plain CSS
// rather than Tailwind classes, so it doesn't depend on the app's stylesheet.

const PRINT_CSS = `
.print-root { display: none; }
@media print {
  @page { margin: 14mm; }
  html, body { background: #fff !important; }
  body > :not(.print-root) { display: none !important; }
  .print-root {
    display: block;
    color: #000;
    font: 10pt/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  }
  .print-root article + article { break-before: page; }
  .print-root .meta { display: flex; justify-content: space-between; gap: 1em; font-size: 8pt; color: #555; }
  .print-root h1 { margin: 2pt 0 6pt; font-size: 18pt; font-weight: 700; }
  .print-root .summary {
    display: grid; grid-template-columns: auto 1fr auto 1fr; gap: 2pt 10pt; margin: 0;
    padding-bottom: 6pt; border-bottom: 1.5pt solid #000;
  }
  .print-root .summary dt { font-weight: 600; }
  .print-root .summary dd { margin: 0; }
  .print-root .summary .wide { grid-column: span 3; white-space: pre-wrap; }
  .print-root .answers { columns: 2; column-gap: 18pt; margin: 8pt 0 0; }
  .print-root .answers div { break-inside: avoid; margin-bottom: 6pt; }
  .print-root .answers dt { font-size: 8pt; font-weight: 600; color: #555; }
  .print-root .answers dd { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  /* Long checklists may continue in the next column, between items. */
  .print-root .answers div:has(.checklist) { break-inside: auto; }
  .print-root .checklist { list-style: none; margin: 1pt 0 0; padding: 0; white-space: normal; }
  .print-root .checklist li { display: flex; gap: 5pt; align-items: flex-start; margin: 1.5pt 0; break-inside: avoid; }
  .print-root .checklist li::before {
    content: ""; flex: none; width: 8pt; height: 8pt; margin-top: 2pt; border: 0.8pt solid #000; border-radius: 1pt;
  }
}
`;

// Answers already shown in each request's summary.
const SUMMARY_QUESTIONS = [
  "Timestamp",
  "Primary Contact First Name",
  "Phone Number",
  "If you need the package delivered what is your FULL address",
];

const dateTime = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

export function PrintRequests({
  requests,
  statuses,
  assignees,
  onDone,
}: {
  requests: CareRequestDetail[];
  statuses: RequestStatusOption[] | null;
  assignees: Assignee[] | null;
  onDone: () => void;
}) {
  // Open the print dialog once the view is on the page, and clean up after.
  useEffect(() => {
    window.addEventListener("afterprint", onDone, { once: true });
    const frame = requestAnimationFrame(() => window.print());
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("afterprint", onDone);
    };
  }, [onDone]);

  const statusName = (id: number | null) => statuses?.find((s) => s.id === id)?.name ?? "—";
  const assigneeName = (id: number | null) =>
    id === null ? "Unassigned" : (assignees?.find((a) => a.id === id)?.name ?? "Unassigned");
  const printedAt = dateTime.format(new Date());

  return createPortal(
    <div className="print-root">
      <style>{PRINT_CSS}</style>
      {requests.map((r, i) => (
        <article key={r.id}>
          <div className="meta">
            <span>
              Care package request {i + 1} of {requests.length}
            </span>
            <span>Printed {printedAt}</span>
          </div>
          <h1>{r.name || "No name given"}</h1>
          <dl className="summary">
            <dt>Status</dt>
            <dd>{statusName(r.statusId)}</dd>
            <dt>Delivery</dt>
            <dd>{assigneeName(r.assigneeId)}</dd>
            <dt>Phone</dt>
            <dd>{r.phone || "—"}</dd>
            <dt>Submitted</dt>
            <dd>{r.submittedAt ? dateTime.format(new Date(r.submittedAt)) : "—"}</dd>
            <dt>Address</dt>
            <dd className="wide">{r.address || "—"}</dd>
          </dl>
          <dl className="answers">
            {r.answers
              .filter((a) => !SUMMARY_QUESTIONS.some((q) => a.question.startsWith(q)))
              .map((a, j) => (
                <div key={j}>
                  <dt>{a.question}</dt>
                  <dd>
                    {a.items ? (
                      <ul className="checklist">
                        {a.items.map((item, k) => (
                          <li key={k}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      a.answer
                    )}
                  </dd>
                </div>
              ))}
          </dl>
        </article>
      ))}
    </div>,
    document.body,
  );
}
