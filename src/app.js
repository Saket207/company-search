// The page: reads the form, asks the search engine, draws the answer.
// What is searched lives in the address bar, so any result can be shared or reloaded.
import { toCompanies } from './csv.js';
import { createSearch, MAX_QUERY } from './search.js';

const PAGE = 20;
const STATUS_HELP = {
  Active: 'Registered and in business.',
  Amalgamated: 'Merged into another company.',
  'Strike Off': 'Removed from the register.',
  'Under Liquidation': 'Being closed down, with its assets sold to pay what it owes.',
};

const $ = (id) => document.getElementById(id);
const form = $('form');
const input = $('query');
const stateSelect = $('state');
const statusGroup = $('status');
let search;
let shown = PAGE;

// Builds elements from text, never from HTML, so nothing typed or listed can run as code.
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (value !== undefined) node.setAttribute(key, value);
  }
  node.append(...children.filter((child) => child !== null && child !== undefined));
  return node;
}

const number = new Intl.NumberFormat('en-IN');
const plural = (count, one, many) => `${number.format(count)} ${count === 1 ? one : many}`;
const companiesText = (count) => plural(count, 'company', 'companies');
const date = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
function rupees(amount) {
  const short = (value) => value.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  if (amount >= 1e7) return `₹${short(amount / 1e7)} crore`;
  if (amount >= 1e5) return `₹${short(amount / 1e5)} lakh`;
  return `₹${number.format(amount)}`;
}

const current = () => ({
  query: input.value,
  state: stateSelect.value,
  status: form.elements.status?.value ?? '',
});

function setForm({ query = input.value, state = stateSelect.value, status = current().status }) {
  input.value = query;
  stateSelect.value = search.states.includes(state) ? state : '';
  form.elements.status.value = search.statuses.includes(status) ? status : '';
}

function go(change) {
  setForm(change);
  update();
  scrollTo({ top: 0 });
}

function update({ keepPage = false } = {}) {
  if (!keepPage) shown = PAGE;
  const asked = current();
  const found = search.run(asked);

  const params = new URLSearchParams();
  if (asked.query.trim()) params.set('q', asked.query.trim().slice(0, 200));
  if (asked.state) params.set('state', asked.state);
  if (asked.status) params.set('status', asked.status);
  try {
    history.replaceState(null, '', params.size ? `?${params}` : location.pathname);
  } catch { /* Safari refuses very frequent updates. The search itself still works. */ }

  $('clear').hidden = !asked.query;
  $('examples').hidden = Boolean(asked.query.trim());
  drawCounts(found);
  $('summary').replaceChildren(...(found.results.length ? summary(found, asked) : nothing(found, asked)));
  $('list').replaceChildren(...found.results.slice(0, shown).map((hit) => row(hit, asked)));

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
  if (found.stateInQuery && found.kind === 'name') notes.push(`Showing only companies in ${found.stateInQuery}, because you typed the state.`);
  if (asked.status) notes.push(`${asked.status}: ${STATUS_HELP[asked.status] ?? ''}`);
  return [...lines, ...notes.map((note) => el('p', { class: 'note' }, note))];
}

const action = (text, onclick) => el('button', { type: 'button', class: 'button', onclick }, text);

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
  const why = found.missing.length
    ? `No company on this list has a word like ${[...new Set(found.missing)].slice(0, 3).map((word) => `“${word.slice(0, 40)}”`).join(' or ')}.`
    : found.stateInQuery ? `Nothing with that name is registered in ${found.stateInQuery}.` : 'Those words appear in different companies, but never together.';
  const next = ideas.length
    ? 'You can search for part of it instead:'
    : 'Try the first word of the name only, a name the company used before, or its company number.';
  return box(`No company matches “${shownQuery}”`, `${cut}${why} ${next}`,
    ...ideas.map(({ query, count }) => action(`${query} (${number.format(count)})`, () => go({ query, state: '', status: '' }))), startAgain);
}

function row({ company, viaOldName }, asked) {
  const twins = search.namesakes(company);
  const fact = (label, value) => el('div', {}, el('dt', {}, label), el('dd', {}, value));
  const alreadyNarrowed = asked.query.trim().toLowerCase() === company.name.toLowerCase();

  return el('li', {},
    el('div', { class: 'name' },
      el('h2', {}, company.name),
      company.oldName ? el('p', { class: viaOldName ? 'old found' : 'old' }, 'Earlier called ', el('span', {}, company.oldName)) : null,
      el('p', { class: 'number' }, el('span', {}, company.number), copyButton(company.number))),
    el('p', { class: 'status', 'data-status': company.status, title: STATUS_HELP[company.status] }, company.status),
    el('dl', {},
      fact('State', company.state),
      fact('Registered on', date(company.incorporated)),
      fact('Paid-up capital', rupees(company.capital))),
    twins && !alreadyNarrowed
      ? el('p', { class: 'twins' }, `${plural(twins, 'other company has', 'other companies have')} the same name. `,
        el('button', { type: 'button', class: 'link', onclick: () => go({ query: company.name, state: '', status: '' }) }, 'Compare them'))
      : null);
}

function copyButton(text) {
  const button = el('button', { type: 'button', class: 'link', 'aria-label': `Copy company number ${text}` }, 'Copy');
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = 'Copied';
    } catch {
      getSelection().selectAllChildren(button.previousElementSibling);
      button.textContent = 'Selected';
    }
    setTimeout(() => { button.textContent = 'Copy'; }, 1500);
  });
  return button;
}

function buildFilters() {
  stateSelect.append(...search.states.map((state) => el('option', { value: state }, state)));
  statusGroup.append(...['', ...search.statuses].map((status) => {
    const radio = el('input', { type: 'radio', name: 'status', value: status });
    radio.checked = !status;
    return el('label', {}, radio, el('span', {}, status || 'Any'), el('span', { class: 'n' }));
  }));
}

function readAddress() {
  const params = new URLSearchParams(location.search);
  setForm({ query: params.get('q') ?? '', state: params.get('state') ?? '', status: params.get('status') ?? '' });
}

async function start() {
  try {
    const response = await fetch('data/companies.csv');
    if (!response.ok) throw new Error(`The company list answered ${response.status}`);
    search = createSearch(toCompanies(await response.text()));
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

  input.addEventListener('input', () => update());
  form.addEventListener('change', (event) => { if (event.target !== input) update(); });
  form.addEventListener('submit', (event) => { event.preventDefault(); input.blur(); });
  $('clear').addEventListener('click', () => { go({ query: '' }); input.focus(); });
  $('examples').addEventListener('click', (event) => {
    const link = event.target.closest('a');
    if (!link) return;
    event.preventDefault();
    go({ query: link.dataset.query });
  });
  $('more').addEventListener('click', () => {
    const firstNew = shown;
    shown += PAGE;
    update({ keepPage: true });
    const item = $('list').children[firstNew];
    item.tabIndex = -1;
    item.focus({ preventScroll: true });
  });
}

start();
