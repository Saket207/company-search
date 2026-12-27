// Draws one company in full, and several side by side.
import { action, copy, date, el, number, rupees, STATUS_HELP } from './dom.js';
import { readNumber } from './search.js';

const TYPES = { PTC: 'Private', PLC: 'Public' };
const cell = (code, meaning) => el('div', {}, el('dt', {}, meaning), el('dd', {}, code));
const fact = (label, value, more) => el('div', {}, el('dt', {}, label), el('dd', {}, value), more ? el('dd', { class: 'more' }, more) : null);

// The full record: what the number says, and which companies it is easily confused with.
export function record(company, { search, onTogether, onCompare }) {
  const parts = readNumber(company.number);
  const { query, list } = search.lookalikes(company);
  const heading = (text) => el('h3', {}, text);
  const link = `${location.origin}${location.pathname}?q=${company.number}`;

  return el('article', { class: 'card' },
    el('p', { class: 'stamp', 'data-status': company.status }, company.status),
    el('p', { class: 'title' }, company.name),
    company.oldName ? el('p', { class: 'old' }, `Earlier called ${company.oldName}`) : null,
    el('p', { class: 'help' }, STATUS_HELP[company.status] ?? ''),
    el('dl', { class: 'pair' },
      fact('Registered on', date(company.incorporated), company.state),
      fact('Paid-up capital', rupees(company.capital), `Higher than ${search.capitalRank(company)}% of this list`)),
    heading('Company number'),
    el('p', { class: 'full' }, company.number),
    parts ? el('dl', { class: 'parts' },
      cell(parts.listed, parts.listed === 'L' ? 'Listed' : 'Unlisted'),
      cell(parts.industry, 'Industry code'),
      cell(parts.state, company.state),
      cell(parts.year, 'Year'),
      cell(parts.type, TYPES[parts.type] ?? 'Type'),
      cell(parts.serial, 'Serial number')) : null,
    el('div', { class: 'actions' },
      action('Copy number', (event) => copy(event.currentTarget, company.number)),
      action('Copy link', (event) => copy(event.currentTarget, link))),
    list.length ? heading('Easily confused with') : null,
    list.length ? el('ul', { class: 'alike' }, ...list.slice(0, 3).map((other) => el('li', {},
      el('span', {}, other.name),
      el('span', {}, `${other.state}, ${other.incorporated.slice(0, 4)}`),
      el('span', { class: 'status', 'data-status': other.status }, other.status)))) : null,
    list.length ? el('div', { class: 'actions' },
      action('Compare side by side', () => onCompare([company, ...list.slice(0, 2)]), { class: 'button main' }),
      action(`List all ${list.length + 1}`, () => onTogether(query))) : null);
}

export const blankRecord = () => el('div', { class: 'card blank', 'aria-hidden': 'true' },
  el('p', { class: 'stamp' }, 'Not found'), ...Array.from({ length: 6 }, () => el('i')));

// A table with one column per company. Rows where they differ are marked, because that is the question.
export function comparison(companies) {
  const rows = [
    ['Status', (c) => c.status],
    ['State', (c) => c.state],
    ['Registered on', (c) => date(c.incorporated)],
    ['Paid-up capital', (c) => rupees(c.capital)],
    ['Type', (c) => TYPES[readNumber(c.number)?.type] ?? 'Not known'],
    ['Old name', (c) => c.oldName || 'None on record'],
    ['Company number', (c) => c.number],
  ];
  const drawn = rows.map(([label, read]) => {
    const values = companies.map(read);
    const differs = new Set(values).size > 1;
    return { differs, row: el('tr', { class: differs ? 'differs' : undefined },
      el('th', { scope: 'row' }, label),
      ...values.map((value) => el('td', { 'data-status': label === 'Status' ? value : undefined, class: label === 'Company number' ? 'number' : undefined }, value))) };
  });
  const count = drawn.filter(({ differs }) => differs).length;
  return [
    el('p', { class: 'note' }, count ? `${number.format(count)} of ${rows.length} details differ. They are highlighted.` : 'Every detail is the same.'),
    el('div', { class: 'scroll', tabindex: '0', role: 'group', 'aria-label': 'Comparison' }, el('table', {},
      el('thead', {}, el('tr', {}, el('td', {}), ...companies.map((c) => el('th', { scope: 'col' }, c.name)))),
      el('tbody', {}, ...drawn.map(({ row }) => row)))),
  ];
}
