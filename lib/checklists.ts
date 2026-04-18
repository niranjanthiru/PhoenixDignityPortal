// Google Forms joins the boxes ticked on a checkbox question with ", ". These
// helpers split such answers back into items and work out, from all the
// responses, which questions were checkbox questions. Pure functions, shared
// by the server and the browser.

/**
 * Splits "Rice, Dry pasta (e.g. fideo, spaghetti), Beans" into its items.
 * Commas inside parentheses belong to an item, so they don't split.
 */
export function splitOptions(answer: string): string[] {
  const items: string[] = [];
  let depth = 0;
  let current = "";
  for (let i = 0; i < answer.length; i++) {
    const ch = answer[i];
    if (ch === "(" || ch === "[") depth++;
    else if ((ch === ")" || ch === "]") && depth > 0) depth--;
    if (ch === "," && depth === 0 && answer[i + 1] === " ") {
      items.push(current.trim());
      current = "";
      i++;
      continue;
    }
    current += ch;
  }
  items.push(current.trim());
  return items.filter(Boolean);
}

/**
 * Some options contain ", " themselves, e.g. "Snacks - applesauce, fruit
 * snacks, granola bars". Their pieces always appear together, in order, so
 * adjacent pieces that are never seen apart (in at least 3 answers) are joined
 * back into one item. Returns the joins as "first\u0000second" pairs.
 */
export function learnJoins(answers: string[]): string[] {
  const joins = new Set<string>();
  let split = answers.map((a) => a?.trim()).filter(Boolean).map((a) => splitOptions(a as string));
  for (;;) {
    const counts = new Map<string, number>();
    const pairs = new Map<string, number>();
    for (const items of split) {
      items.forEach((item, i) => {
        counts.set(item, (counts.get(item) ?? 0) + 1);
        if (i > 0) {
          const pair = `${items[i - 1]}\u0000${item}`;
          pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
        }
      });
    }
    const found = [...pairs].filter(([pair, n]) => {
      const [a, b] = pair.split("\u0000");
      return n >= 3 && n === counts.get(a) && n === counts.get(b);
    });
    if (found.length === 0) return [...joins];
    for (const [pair] of found) joins.add(pair);
    split = split.map((items) => joinItems(items, new Set(found.map(([p]) => p))));
  }
}

function joinItems(items: string[], joins: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const item of items) {
    const last = out.at(-1);
    if (last !== undefined && joins.has(`${last}\u0000${item}`)) out[out.length - 1] = `${last}, ${item}`;
    else out.push(item);
  }
  return out;
}

/** An answer's items, with learned joins applied (repeatedly, for 3+ pieces). */
export function checklistItems(answer: string, joins: ReadonlySet<string>): string[] {
  let items = splitOptions(answer);
  for (;;) {
    const next = joinItems(items, joins);
    if (next.length === items.length) return next;
    items = next;
  }
}

/** How a column's answers look, for deciding whether it's a checkbox question. */
export function columnStats(answers: string[]) {
  const filled = answers.map((a) => a?.trim()).filter(Boolean) as string[];
  const split = filled.map(splitOptions);
  const counts = new Map<string, number>();
  for (const items of split) for (const item of new Set(items)) counts.set(item, (counts.get(item) ?? 0) + 1);
  const occurrences = split.reduce((n, items) => n + items.length, 0);
  const repeated = split.reduce((n, items) => n + items.filter((i) => (counts.get(i) ?? 0) >= 3).length, 0);
  return {
    answered: filled.length,
    multi: split.filter((items) => items.length > 1).length,
    repeatedShare: occurrences ? repeated / occurrences : 0,
  };
}

/**
 * A checkbox question worth showing as a checklist: at least 15% of responses
 * ticked more than one box (so not an effectively single-choice question), and
 * most ticked items are options other people ticked too (free-text answers
 * with commas don't repeat like that).
 */
export function isChecklistColumn(answers: string[]): boolean {
  const { answered, multi, repeatedShare } = columnStats(answers);
  return multi >= 3 && multi >= answered * 0.15 && repeatedShare >= 0.6;
}
