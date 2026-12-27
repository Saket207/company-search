// The page: reads the form, asks the search engine, draws the answer.
// What is searched lives in the address bar, so any result can be shared or reloaded.
import { toCompanies, toCsv } from './csv.js';
import { action, companiesText, date, el, number, rupees, STATUS_HELP } from './dom.js';
import { createMap } from './map.js';
import { blankRecord, comparison, record } from './record.js';
import { createSearch, MAX_QUERY } from './search.js';

const PAGE = 20;
const MAX_COMPARE = 3;

const $ = (id) => document.getElementById(id);
const form = $('form');
const input = $('query');
const stateSelect = $('state');
const statusGroup = $('status');
const sortSelect = $('sort');
let search;
let map;
let shown = PAGE;
let results = [];
let selected = null;
let compared = [];
// Wide screens show the selected record beside the list. Narrow ones open it inside the list.
const wide = matchMedia('(min-width: 64rem)');

const current = () => ({
  query: input.value,
  state: stateSelect.value,
  status: form.elements.status?.value ?? '',
  sort: sortSelect.value,
});

function setForm({ query = input.value, state = stateSelect.value, status = current().status, sort = sortSelect.value }) {
  input.value = query;
  stateSelect.value = search.states.includes(state) ? state : '';
  form.elements.status.value = search.statuses.includes(status) ? status : '';
  sortSelect.value = sort;
  if (sortSelect.selectedIndex < 0) sortSelect.value = '';
}

function go(change) {
  setForm(change);
  update();
  scrollTo({ top: 0 });
}

function update({ keepPage = false } = {}) {
  const asked = current();
  const found = search.run(asked);

  results = found.results;
  if (!keepPage) {
    shown = PAGE;
    selected = wide.matches ? results[0]?.company ?? null : null;
  }

  const params = new URLSearchParams();
  if (asked.query.trim()) params.set('q', asked.query.trim().slice(0, 200));
  if (asked.state) params.set('state', asked.state);
  if (asked.status) params.set('status', asked.status);
  if (asked.sort) params.set('sort', asked.sort);
  try {
    history.replaceState(null, '', params.size ? `?${params}` : location.pathname);
  } catch { /* Safari refuses very frequent updates. The search itself still works. */ }

  $('clear').hidden = !asked.query;
  $('slash').hidden = Boolean(asked.query);
  document.body.classList.toggle('searching', Boolean(asked.query.trim()));
  sortSelect.options[0].textContent = asked.query.trim() ? 'Best match' : 'Name, A to Z';
  drawCounts(found);
  map.show({
    matches: results.map((hit) => hit.company),
    counts: found.stateCounts,
    state: asked.state,
    everything: results.length === found.hits.length && found.kind === 'empty',
  });
  $('download').hidden = !results.length;
  $('download').textContent = `Download ${companiesText(results.length)} as CSV`;
  $('summary').replaceChildren(...(found.results.length ? summary(found, asked) : nothing(found, asked)));
  drawList();
  drawRecord();

  const left = found.results.length - shown;
  $('more').hidden = left <= 0;
  $('more').textContent = `Show ${Math.min(left, PAGE)} more`;
}

function drawCounts(found) {
  for (const option of stateSelect.options) {
    if (option.value) option.textContent = `${option.value} (${found.stateCounts.get(option.value) ?? 0})`;
  }
  for (const label of statusGroup.querySelectorAll('label')) {
    const value = label.querySelector('input').value;
    const count = value ? found.statusCounts.get(value) ?? 0 : [...found.statusCounts.values()].reduce((a, b) => a + b, 0);
    label.querySelector('.n').textContent = number.format(count);
    label.classList.toggle('none', count === 0);
  }
}

function summary(found, asked) {
  const lines = [el('p', { class: 'count' }, companiesText(found.results.length))];
  const notes = [];
  if (found.tooLong) notes.push(`That is longer than any company name, so only the first ${MAX_QUERY} characters were used.`);
  if (found.corrections.length) {
    const fixed = found.corrections.map(({ from, to }) => `“${from}” as “${to[0].toUpperCase()}${to.slice(1)}”`).join(' and ');
    notes.push(`Nothing is spelled exactly that way, so we read ${fixed}.`);
  }
  if (found.corrected) notes.push('No company has exactly that number. These are the closest, so check every digit.');
  if (found.stateInQuery && found.kind !== 'state') notes.push(`Showing only companies in ${found.stateInQuery}, because you typed the state.`);
  if (found.statusInQuery) notes.push(`Showing only companies with status “${found.statusInQuery}”, because you typed the status.`);
  if (asked.status) notes.push(`${asked.status}: ${STATUS_HELP[asked.status] ?? ''}`);
  return [...lines, ...notes.map((note) => el('p', { class: 'note' }, note))];
}

// Every dead end says why, then offers a way out that is known to work.
function nothing(found, asked) {
  const box = (title, text, ...actions) => [el('div', { class: 'nothing' },
    el('h2', {}, title), el('p', {}, text), actions.length ? el('div', { class: 'actions' }, ...actions) : null)];
  const startAgain = action('Clear and start again', () => { go({ query: '', state: '', status: '' }); input.focus(); });

  if (found.kind === 'unreadable') {
    return box('Type a few letters or numbers', 'There is nothing to search for yet. Use part of a company name, or its company number.', startAgain);
  }

  if (found.hits.length) {
    const filters = [asked.status && `status “${asked.status}”`, asked.state && `state “${asked.state}”`].filter(Boolean).join(' and ');
    const inStatus = found.statusCounts.size > 0;
    const inState = found.stateCounts.size > 0;
    return box('Your filters hide every match',
      `${companiesText(found.hits.length)} ${found.hits.length === 1 ? 'matches' : 'match'} your search, but none with ${filters}.`,
      asked.state && asked.status && inState ? action('Search all states', () => go({ state: '' })) : null,
      asked.state && asked.status && inStatus ? action('Show any status', () => go({ status: '' })) : null,
      action(`Remove filters and show ${number.format(found.hits.length)}`, () => go({ state: '', status: '' })));
  }

  const shownQuery = found.query.length > 60 ? `${found.query.slice(0, 60)}…` : found.query;
  if (found.kind === 'number') {
    return box(`No company number matches “${shownQuery}”`,
      'A full company number has 21 characters, like U26441RJ1988PLC100137. Check it against your document, or search by the last 6 digits or the company name.', startAgain);
  }

  const ideas = search.suggestions(found);
  const cut = found.tooLong ? `Only the first ${MAX_QUERY} characters were searched. ` : '';
  const typed = [found.stateInQuery && `in ${found.stateInQuery}`, found.statusInQuery && `with status “${found.statusInQuery}”`].filter(Boolean).join(' ');
  const why = found.missing.length
    ? `No company on this list has a word like ${[...new Set(found.missing)].slice(0, 3).map((word) => `“${word.slice(0, 40)}”`).join(' or ')}.`
    : found.nameHitCount ? `${companiesText(found.nameHitCount)} ${found.nameHitCount === 1 ? 'has' : 'have'} that name, but none ${typed}.` : 'Those words appear in different companies, but never together.';
  const next = ideas.length
    ? 'You can search for part of it instead:'
    : 'Try the first word of the name only, a name the company used before, or its company number.';
  return box(`No company matches “${shownQuery}”`, `${cut}${why} ${next}`,
    ...ideas.map(({ query, count }) => action(`${query} (${number.format(count)})`, () => go({ query, state: '', status: '' }))), startAgain);
}

function drawList() {
  $('list').replaceChildren(...results.slice(0, shown).map(row));
}

function row({ company, viaOldName }) {
  const open = company === selected;
  const button = el('button', { type: 'button', class: 'pick', 'data-number': company.number }, company.name);
  button.setAttribute(wide.matches ? 'aria-pressed' : 'aria-expanded', open);
  const tick = el('input', { type: 'checkbox', 'aria-label': `Compare ${company.name}, ${company.state}`, onchange: () => toggleCompare(company) });
  tick.checked = compared.includes(company);
  return el('li', { class: open ? 'open' : undefined },
    el('div', { class: 'row' },
      el('h2', {}, button),
      el('p', { class: 'status', 'data-status': company.status }, company.status),
      company.oldName ? el('p', { class: viaOldName ? 'old found' : 'old' }, 'Earlier called ', el('span', {}, company.oldName)) : null,
      el('p', { class: 'facts' }, ...[company.state, date(company.incorporated), `${rupees(company.capital)} capital`].map((text) => el('span', {}, text))),
      el('p', { class: 'number' }, company.number),
      el('label', { class: 'tick' }, tick, 'Compare')),
    open && !wide.matches ? fullRecord(company) : null);
}

const fullRecord = (company) => record(company, {
  search,
  onTogether: (query) => go({ query, state: '', status: '' }),
  onCompare: openCompare,
});

function select(company, { focus = true } = {}) {
  selected = company === selected && !wide.matches ? null : company;
  drawList();
  drawRecord();
  const button = $('list').querySelector(`[data-number="${company.number}"]`);
  if (focus) button?.focus({ preventScroll: true });
  return button;
}

function drawRecord() {
  const side = $('record');
  side.hidden = !wide.matches;
  side.replaceChildren(selected ? fullRecord(selected) : blankRecord());
  map.choose(selected);
}

// Arrow keys walk through the results without leaving the search box.
function step(by) {
  const at = results.findIndex((hit) => hit.company === selected);
  const next = results[Math.min(Math.max(at + by, 0), Math.min(shown, results.length) - 1)];
  if (next && next.company !== selected) select(next.company, { focus: false })?.closest('li').scrollIntoView({ block: 'nearest' });
}

function toggleCompare(company) {
  if (compared.includes(company)) compared = compared.filter((other) => other !== company);
  else compared = [...compared, company].slice(-MAX_COMPARE);
  for (const tick of $('list').querySelectorAll('.tick input')) {
    const wanted = tick.closest('.row').querySelector('.pick').dataset.number;
    tick.checked = compared.some((other) => other.number === wanted);
  }
  drawDock();
}

function drawDock() {
  $('dock').hidden = !compared.length;
  const text = compared.length === 1 ? '1 company picked. Pick one more.' : `${compared.length} companies picked`;
  $('dock').replaceChildren(
    el('p', { role: 'status' }, text),
    compared.length > 1 ? action('Compare', () => openCompare(compared), { class: 'button main' }) : '',
    action('Clear', () => { compared.slice().forEach(toggleCompare); input.focus({ preventScroll: true }); }));
}

function openCompare(companies) {
  $('compare-body').replaceChildren(...comparison(companies));
  $('compare').showModal();
}

function download() {
  const url = URL.createObjectURL(new Blob([toCsv(results.map((hit) => hit.company))], { type: 'text/csv' }));
  el('a', { href: url, download: 'companies.csv' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildFilters() {
  stateSelect.append(...search.states.map((state) => el('option', { value: state }, state)));
  statusGroup.append(...['', ...search.statuses].map((status) => {
    const radio = el('input', { type: 'radio', name: 'status', value: status, form: 'form' });
    radio.checked = !status;
    return el('label', {}, radio, el('span', {}, status || 'Any'), el('span', { class: 'n' }));
  }));
}

function readAddress() {
  const params = new URLSearchParams(location.search);
  setForm({ query: params.get('q') ?? '', state: params.get('state') ?? '', status: params.get('status') ?? '', sort: params.get('sort') ?? '' });
}

async function start() {
  try {
    const response = await fetch('data/companies.csv');
    if (!response.ok) throw new Error(`The company list answered ${response.status}`);
    const companies = toCompanies(await response.text());
    search = createSearch(companies);
    map = createMap($('map'), companies, (state) => {
      setForm({ state: stateSelect.value === state ? '' : state });
      update();
    });
  } catch (error) {
    console.error(error);
    $('summary').replaceChildren(el('div', { class: 'nothing' },
      el('h2', {}, 'The company list did not load'),
      el('p', {}, 'Check your internet connection, then try again.'),
      el('div', { class: 'actions' }, action('Try again', () => location.reload()))));
    return;
  }

  const typedWhileLoading = input.value;
  buildFilters();
  readAddress();
  if (typedWhileLoading) input.value = typedWhileLoading;
  update();

  $('list').addEventListener('click', (event) => {
    const box = event.target.closest('.row');
    if (!box || event.target.closest('.tick') || String(getSelection())) return;
    const { number: wanted } = box.querySelector('.pick').dataset;
    select(results.find((hit) => hit.company.number === wanted).company);
  });
  wide.addEventListener('change', () => update());
  input.addEventListener('input', () => update());
  for (const control of [stateSelect, statusGroup, sortSelect]) control.addEventListener('change', () => update());
  form.addEventListener('submit', (event) => { event.preventDefault(); input.blur(); });
  $('clear').addEventListener('click', () => { go({ query: '' }); input.focus(); });
  $('examples').addEventListener('click', (event) => {
    const link = event.target.closest('a');
    if (!link) return;
    event.preventDefault();
    go({ query: link.dataset.query });
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && input.value) go({ query: '' });
    if (!wide.matches || !['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    step(event.key === 'ArrowDown' ? 1 : -1);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || $('compare').open || event.target.matches('input:not([type=radio], [type=checkbox]), select')) return;
    event.preventDefault();
    input.focus();
    input.select();
  });
  $('compare').addEventListener('click', (event) => { if (event.target === $('compare')) $('compare').close(); });
  $('download').addEventListener('click', download);
  $('more').addEventListener('click', () => {
    const firstNew = shown;
    shown += PAGE;
    update({ keepPage: true });
    $('list').children[firstNew].querySelector('.pick').focus({ preventScroll: true });
  });
}

start();
