// Turns text into comparable words, and measures how alike two words are.

// Different spellings of the same legal or filler word.
const ALIASES = { pvt: 'private', pte: 'private', ltd: 'limited', infrastructure: 'infra' };
const IGNORED = new Set(['and', 'the', 'of', 'ms', 'm', 's', 'co', 'company']);

export function words(text) {
  const all = text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((word) => ALIASES[word] ?? word);
  const useful = all.filter((word) => !IGNORED.has(word));
  return useful.length ? useful : all;
}

// Indian names have no single English spelling: Vasundhra / Vasundhara / Wasundra.
// Folding gives those spellings the same shape before we count typing mistakes.
export function fold(word) {
  return word
    .replace(/ph/g, 'f')
    .replace(/([bcdgjkpst])h/g, '$1')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/ck|q/g, 'k')
    .replace(/ee|y/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/(.)\1+/g, '$1');
}

// Number of single-letter slips between two words. Swapped neighbours count as one.
export function editDistance(a, b) {
  let beforeLast = [];
  let last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j], beforeLast[j - 2] + 1);
      }
    }
    beforeLast = last;
    last = row;
  }
  return last[b.length];
}

// Longer words may contain more mistakes before they stop being the same word.
function allowedSlips(length) {
  if (length < 4) return 0;
  if (length < 6) return 1;
  if (length < 10) return 2;
  return 3;
}

function fuzzy(typed, known) {
  const slips = editDistance(typed, known);
  if (slips > allowedSlips(Math.min(typed.length, known.length))) return 0;
  return 1 - slips / Math.max(typed.length, known.length);
}

// 1 = identical, 0 = unrelated. Finished words beat half-typed ones, which beat misspelt ones.
export function similarity(typed, known) {
  if (typed === known) return 1;
  if (known.startsWith(typed)) return 0.9 + 0.09 * (typed.length / known.length);
  const best = Math.max(fuzzy(typed, known), 0.98 * fuzzy(fold(typed), fold(known)));
  return best * 0.9;
}
