// The search engine. It knows nothing about the page, so it can be tested on its own.
//
//   query -> find a state and a status in it -> number search, or:
//   name search: 1. match each typed word to words that exist in the list
//                2. keep companies that contain every typed word
//                3. put the closest whole name first
import { editDistance, similarity, words } from './text.js';

export const MAX_QUERY = 100;
const LEGAL = new Set(['private', 'limited', 'llp']);
// A current name beats an equally close old one.
const OLD_NAME_FACTOR = 0.95;
const STATE_CODE = /^[lu]\d{5}/;

// Other ways people type a status, by its name in the list. A longer phrase wins over a shorter one.
const STATUS_ALIASES = {
  'Strike Off': ['struck off', 'struckoff', 'strikeoff', 'struck', 'write off', 'written off'],
  Amalgamated: ['merged'],
  'Under Liquidation': ['in liquidation', 'liquidation'],
};

// How a word sounds, for spellings with too many slips to compare by letter: "blupik" and "bluepeak" are both "blapak".
const soundOf = (word) => word
  .replace(/ph/g, 'f')
  .replace(/ck/g, 'k')
  .replace(/c(?=[eiy])/g, 's')
  .replace(/c/g, 'k')
  .replace(/qu/g, 'kw')
  .replace(/w/g, 'v')
  .replace(/(.)\1+/g, '$1')
  .replace(/[aeiou]+/g, 'a')
  .replace(/a$/, '');

const compact = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
// O/0 and I/1 are easily confused when a number is copied from paper.
const unconfuse = (text) => text.replace(/o/g, '0').replace(/[il]/g, '1');

// A company number is a code: U26441RJ1988PLC100137 says unlisted, industry, state, year, type, serial.
export function readNumber(number) {
  const [, listed, industry, state, year, type, serial] = number.match(/^([LU])(\d{5})([A-Z]{2})(\d{4})([A-Z]{3})(\d{6})$/) ?? [];
  return listed ? { listed, industry, state, year, type, serial } : null;
}

// Any other value, such as "", keeps the best match first.
const ORDERS = {
  newest: (a, b) => b.incorporated.localeCompare(a.incorporated),
  oldest: (a, b) => a.incorporated.localeCompare(b.incorporated),
  largest: (a, b) => b.capital - a.capital,
  smallest: (a, b) => a.capital - b.capital,
};
const order = (hits, sort) => (Object.hasOwn(ORDERS, sort) ? hits.toSorted((a, b) => ORDERS[sort](a.company, b.company)) : hits);

export function createSearch(companies) {
  // Each company can be found through its current name and its old one.
  const entries = companies.flatMap((company) =>
    [[company.name, false], [company.oldName, true]]
      .filter(([name]) => name)
      .map(([name, isOld]) => ({ company, isOld, words: words(name) })));

  // How many names contain each word. Rare words ("Bluepeak") say more than common ones ("Limited").
  const seenIn = new Map();
  for (const entry of entries) {
    for (const word of new Set(entry.words)) seenIn.set(word, (seenIn.get(word) ?? 0) + 1);
  }
  const vocabulary = [...seenIn.keys()];
  const wordsBySound = new Map();
  for (const word of vocabulary) wordsBySound.set(soundOf(word), [...(wordsBySound.get(soundOf(word)) ?? []), word]);
  const weight = (word) => Math.log(1 + entries.length / (seenIn.get(word) ?? 1));

  const states = [...new Set(companies.map((company) => company.state))].sort();
  const statuses = [...new Set(companies.map((company) => company.status))].sort();
  const longestFirst = (phrases) => phrases.sort((a, b) => b.phrase.length - a.phrase.length);
  const statePhrases = longestFirst(states.map((state) => ({ value: state, phrase: words(state) })));
  const statusPhrases = longestFirst(statuses.flatMap((status) =>
    [status, ...(STATUS_ALIASES[status] ?? [])].map((text) => ({ value: status, phrase: words(text) }))));
  const everything = companies.map((company) => ({ company, viaOldName: false }))
    .sort((a, b) => a.company.name.localeCompare(b.company.name) || a.company.incorporated.localeCompare(b.company.incorporated));

  // Known words that a typed word could mean, as word -> similarity.
  function meanings(typed) {
    if (seenIn.has(typed)) return new Map([[typed, 1]]);
    const scored = vocabulary.map((word) => [word, similarity(typed, word)]).filter(([, score]) => score > 0);
    if (!scored.length) {
      const sound = soundOf(typed);
      return new Map((sound.length < 3 ? [] : wordsBySound.get(sound) ?? []).map((word) => [word, 0.7]));
    }
    const best = Math.max(...scored.map(([, score]) => score));
    return new Map(scored.filter(([, score]) => score >= best - 0.1));
  }
  const strength = (meaning) => Math.max(0, ...meaning.values());

  // Pairs every typed word with its meanings, repairing "blue peak" and "bluepeakinfra" on the way.
  function understand(typedWords) {
    const terms = [];
    for (let i = 0; i < typedWords.length; i++) {
      const typed = typedWords[i];
      const next = typedWords[i + 1];
      const alone = meanings(typed);

      if (next && !(seenIn.has(typed) && seenIn.has(next))) {
        const joined = meanings(typed + next);
        const apart = Math.min(strength(alone), strength(meanings(next)));
        if (strength(joined) > Math.max(0.7, apart)) {
          terms.push({ typed: `${typed} ${next}`, meaning: joined });
          i++;
          continue;
        }
      }
      if (!alone.size) {
        const halves = splitWord(typed);
        if (halves) { terms.push(...halves); continue; }
      }
      terms.push({ typed, meaning: alone });
    }
    return terms;
  }

  function splitWord(typed) {
    let best = null;
    for (let at = 3; at <= typed.length - 3; at++) {
      const halves = [typed.slice(0, at), typed.slice(at)].map((half) => ({ typed: half, meaning: meanings(half) }));
      const score = Math.min(...halves.map((half) => strength(half.meaning)));
      if (score > 0.75 && score > (best?.score ?? 0)) best = { score, halves };
    }
    return best?.halves;
  }

  function searchNames(terms, query) {
    // "Agro (India)" and "Agro India" are different companies that score the same: the one typed goes first.
    const literal = ({ company, viaOldName }) => (viaOldName ? company.oldName : company.name).toLowerCase() === query.toLowerCase();
    const best = new Map();
    for (const entry of entries) {
      const score = scoreEntry(entry, terms);
      if (score === null) continue;
      const known = best.get(entry.company);
      if (!known || score > known.score) best.set(entry.company, { company: entry.company, score, viaOldName: entry.isOld });
    }
    return [...best.values()].sort((a, b) =>
      b.score - a.score || literal(b) - literal(a) || a.company.name.localeCompare(b.company.name)
      || a.company.incorporated.localeCompare(b.company.incorporated));
  }

  // null when a word that matters is missing. "Private" and "Limited" only affect the order.
  function scoreEntry(entry, terms) {
    const unused = [...entry.words];
    let matched = 0;
    let missed = 0;
    for (const { typed, meaning } of terms) {
      let pick = -1;
      unused.forEach((word, i) => {
        if ((meaning.get(word) ?? 0) > (pick < 0 ? 0 : meaning.get(unused[pick]))) pick = i;
      });
      if (pick >= 0) {
        const [word] = unused.splice(pick, 1);
        matched += weight(word) * meaning.get(word);
      } else if (LEGAL.has(typed)) missed += weight(typed);
      else return null;
    }
    const extra = unused.reduce((sum, word) => sum + weight(word), 0);
    return (matched / (matched + missed + extra)) * (entry.isOld ? OLD_NAME_FACTOR : 1);
  }

  function searchNumbers(typed) {
    const wanted = compact(typed);
    const pick = (test) => companies.filter((company) => test(compact(company.number)));
    const found = [
      () => pick((number) => number === wanted),
      () => pick((number) => number.startsWith(wanted) || number.endsWith(wanted)),
      () => (wanted.length >= 3 ? pick((number) => number.includes(wanted)) : []),
    ].map((attempt) => attempt()).find((list) => list.length);
    if (found) return { list: found, corrected: false };

    // Nothing contains it, so look for the closest numbers with a slip or two.
    const target = unconfuse(wanted);
    const partial = wanted.length === 6 && /^[0-9oil]+$/.test(wanted);
    const limit = partial ? 1 : wanted.length >= 15 ? 3 : -1;
    const near = companies
      .map((company) => {
        const number = unconfuse(compact(company.number));
        return { company, slips: editDistance(target, partial ? number.slice(-6) : number) };
      })
      .filter(({ slips }) => slips <= limit);
    const closest = Math.min(...near.map(({ slips }) => slips));
    return { list: near.filter(({ slips }) => slips === closest).map(({ company }) => company), corrected: true };
  }

  // "bluepeak kerala", "girnar struck off": a state or status typed beside a name works as a filter.
  function takePhrase(typedWords, phrases) {
    for (const { value, phrase } of phrases) {
      if (phrase.every((word) => seenIn.has(word))) continue;
      for (let i = 0; i + phrase.length <= typedWords.length; i++) {
        if (phrase.every((word, j) => typedWords[i + j] === word)) {
          return { value, rest: [...typedWords.slice(0, i), ...typedWords.slice(i + phrase.length)] };
        }
      }
    }
    return { value: '', rest: typedWords };
  }

  const isNumber = (text) => {
    const value = compact(text);
    return /^\d+$/.test(value) || STATE_CODE.test(value) || (value.length >= 15 && (value.match(/\d/g)?.length ?? 0) >= 8);
  };

  function find(rawQuery) {
    const typed = rawQuery.trim().replace(/\s+/g, ' ');
    const query = typed.slice(0, MAX_QUERY);
    const base = { query, tooLong: typed.length > MAX_QUERY, kind: 'name', stateInQuery: '', statusInQuery: '', corrections: [], missing: [], hits: [] };

    if (!typed) return { ...base, kind: 'empty', hits: everything };
    if (!compact(query)) return { ...base, kind: 'unreadable' };
    if (isNumber(query)) {
      const { list, corrected } = searchNumbers(query);
      return { ...base, kind: 'number', corrected, hits: list.map((company) => ({ company, viaOldName: false })) };
    }

    const { value: state, rest: afterState } = takePhrase(words(query), statePhrases);
    const { value: status, rest } = takePhrase(afterState, statusPhrases);
    const typedFilters = ({ company }) => (!state || company.state === state) && (!status || company.status === status);
    if (!rest.length) {
      return { ...base, kind: state ? 'state' : 'status', stateInQuery: state, statusInQuery: status, hits: everything.filter(typedFilters) };
    }

    // A number beside a name ("bluepeak 1993") narrows by company number, which includes the year.
    const digits = rest.filter((word) => /^\d{3,}$/.test(word));
    const terms = understand(rest.filter((word) => !digits.includes(word)));
    const nameHits = (terms.length ? searchNames(terms, query) : everything)
      .filter(({ company }) => digits.every((part) => company.number.includes(part)));

    return {
      ...base,
      stateInQuery: state,
      statusInQuery: status,
      hits: nameHits.filter(typedFilters),
      nameHitCount: nameHits.length, // tells "no such name" apart from "that name, but not with that state or status"
      missing: terms.filter((term) => !term.meaning.size).map((term) => term.typed),
      understood: terms.filter((term) => term.meaning.size && !LEGAL.has(term.typed)).map((term) => term.typed),
      corrections: terms.filter((term) => term.meaning.size && !isPlain(term)).map(({ typed: from, meaning }) => ({
        from, to: [...meaning].sort((a, b) => b[1] - a[1])[0][0],
      })),
    };
  }
  const isPlain = ({ typed, meaning }) => [...meaning.keys()].some((word) => word.startsWith(typed.replace(' ', '')));

  // Filters come after the search, so the page can say how many matches a filter is hiding.
  function run({ query = '', state = '', status = '', sort = '' }) {
    const found = find(query);
    const inState = (hit) => !state || hit.company.state === state;
    const inStatus = (hit) => !status || hit.company.status === status;
    const tally = (hits, key) => hits.reduce((counts, hit) => counts.set(hit.company[key], (counts.get(hit.company[key]) ?? 0) + 1), new Map());
    return {
      ...found,
      results: order(found.hits.filter((hit) => inState(hit) && inStatus(hit)), sort),
      stateCounts: tally(found.hits.filter(inStatus), 'state'),
      statusCounts: tally(found.hits.filter(inState), 'status'),
    };
  }

  // When nothing matches: which parts of the query would find something by themselves?
  function suggestions(found) {
    return [...new Set(found.understood ?? [])]
      .map((part) => ({ query: part, count: find(part).hits.length }))
      .filter(({ count }) => count > 0)
      .sort((a, b) => a.count - b.count)
      .slice(0, 3);
  }

  // Companies that are easy to mix up: same main words, whatever the "India", "Private" or "Limited" around them.
  const mainWords = (company) => words(company.name).filter((word) => !LEGAL.has(word) && word !== 'india').join(' ');
  const families = new Map();
  for (const company of companies) families.set(mainWords(company), [...(families.get(mainWords(company)) ?? []), company]);
  const lookalikes = (company) => ({
    query: mainWords(company),
    list: families.get(mainWords(company)).filter((other) => other !== company),
  });

  const capitals = companies.map((company) => company.capital).sort((a, b) => a - b);
  const capitalRank = (company) => Math.floor((capitals.filter((capital) => capital < company.capital).length / capitals.length) * 100);

  return { run, suggestions, states, statuses, lookalikes, capitalRank };
}
