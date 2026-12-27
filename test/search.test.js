import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv, toCompanies, toCsv } from '../src/csv.js';
import { createSearch, MAX_QUERY, readNumber } from '../src/search.js';
import { editDistance, words } from '../src/text.js';

const companies = toCompanies(readFileSync(new URL('../data/companies.csv', import.meta.url), 'utf8'));
const search = createSearch(companies);
const run = (query, filters = {}) => search.run({ query, ...filters });
const first = (query) => run(query).results[0]?.company;

test('the list loads completely', () => {
  assert.equal(companies.length, 600);
  assert.ok(companies.every((c) => c.number.length === 21 && c.name && c.state && c.status && c.capital > 0));
});

test('CSV fields may contain commas, quotes and Windows line ends', () => {
  assert.deepEqual(parseCsv('a,b\r\n"x, y","say ""hi"""\r\n'), [{ a: 'x, y', b: 'say "hi"' }]);
});

test('every company is found first by its exact name, or by a namesake', () => {
  for (const c of companies) assert.equal(first(c.name).name, c.name);
});

test('every old name leads to its company', () => {
  for (const c of companies.filter((x) => x.oldName)) {
    const hit = run(c.oldName).results.find((r) => r.company === c);
    assert.ok(hit, `${c.oldName} should find ${c.name}`);
  }
});

test('every company number works in full, in lower case, and by its last 6 digits', () => {
  for (const c of companies) {
    for (const typed of [c.number, c.number.toLowerCase(), c.number.slice(-6)]) assert.equal(first(typed), c);
  }
});

test('a number copied with O for 0, or one wrong digit, still finds the company', () => {
  assert.equal(first('U63241UP2O23PTC1OOOOO').number, 'U63241UP2023PTC100000');
  const slip = run('U63241UP2023PTC100009');
  assert.equal(slip.results[0].company.number, 'U63241UP2023PTC100000');
  assert.equal(slip.corrected, true);
});

for (const [typed, expected] of [
  ['blue peek infra', 'Bluepeak Infra'],
  ['bluepeakinfra', 'Bluepeak Infra'],
  ['blupik', 'Bluepeak'],
  ['wasundara packging', 'Vasundhra Packaging'],
  ['zefirus logistics', 'Zephyrus Logistics'],
  ['yashodip steel', 'Yashodeep Steels'],
  ['lotus field health care', 'Lotusfield Healthcare'],
  ['MANTHAN STEELS (INDIA) LTD.', 'Manthan Steels India'],
]) {
  test(`"${typed}" finds ${expected}`, () => assert.ok(first(typed).name.startsWith(expected)));
}

test('near-twins: the exact legal form comes first', () => {
  assert.equal(first('Udayan Healthcare Limited').name, 'Udayan Healthcare Limited');
  assert.equal(first('Udayan Healthcare Pvt Ltd').name, 'Udayan Healthcare Private Limited');
});

test('one typing slip in any name keeps the right name in the top 3', () => {
  const slips = {
    missing: (w, i) => w.slice(0, i) + w.slice(i + 1),
    doubled: (w, i) => w.slice(0, i) + w[i] + w.slice(i),
    swapped: (w, i) => w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2),
    wrong: (w, i) => w.slice(0, i) + 'x' + w.slice(i + 1),
  };
  const failures = [];
  let total = 0;
  for (const name of new Set(companies.map((c) => c.name))) {
    const [brand, ...rest] = name.split(' ');
    for (const [kind, slip] of Object.entries(slips)) {
      for (let i = 1; i < brand.length - 1; i++) {
        const typed = [slip(brand, i), ...rest].join(' ');
        total++;
        if (!run(typed).results.slice(0, 3).some((r) => r.company.name === name)) failures.push(`${kind}: ${typed}`);
      }
    }
  }
  assert.ok(failures.length / total < 0.005, `${failures.length} of ${total} failed: ${failures.slice(0, 10).join(' | ')}`);
});

test('unrelated names match nothing, and suggestions always lead somewhere', () => {
  for (const typed of ['reliance industries', 'tata motors', 'zomato', 'infosys', 'xyz', 'qwertyuiop']) {
    assert.equal(run(typed).results.length, 0, typed);
  }
  const found = run('zomato foods');
  assert.deepEqual(found.missing, ['zomato']);
  for (const idea of search.suggestions(found)) assert.equal(run(idea.query).results.length, idea.count);
});

test('state and status filters combine, and a state can be typed', () => {
  const both = run('', { state: 'Kerala', status: 'Active' }).results;
  assert.ok(both.length && both.every(({ company }) => company.state === 'Kerala' && company.status === 'Active'));
  assert.equal(both.length, companies.filter((c) => c.state === 'Kerala' && c.status === 'Active').length);
  assert.ok(run('bluepeak tamil nadu').results.every(({ company }) => company.state === 'Tamil Nadu'));
});

test('status words in the query filter by status', () => {
  const active = run('girnar active');
  assert.equal(active.statusInQuery, 'Active');
  assert.ok(active.results.length > 0 && active.results.every(({ company }) => company.status === 'Active'));

  const onlyActive = run('active');
  assert.equal(onlyActive.kind, 'status');
  assert.equal(onlyActive.statusInQuery, 'Active');
  assert.equal(onlyActive.results.length, companies.filter((c) => c.status === 'Active').length);
});

test('status aliases resolve common phrasing', () => {
  const struckOff = run('manthan struck off');
  assert.equal(struckOff.statusInQuery, 'Strike Off');
  assert.ok(struckOff.results.every(({ company }) => company.status === 'Strike Off'));

  for (const [typed, expectedStatus] of [
    ['struck off', 'Strike Off'],
    ['strikeoff', 'Strike Off'],
    ['write off', 'Strike Off'],
    ['merged', 'Amalgamated'],
    ['liquidation', 'Under Liquidation'],
  ]) {
    const found = run(typed);
    assert.equal(found.kind, 'status', typed);
    assert.equal(found.statusInQuery, expectedStatus, typed);
    assert.ok(found.results.every(({ company }) => company.status === expectedStatus), typed);
  }
});

test('a typed status that hides every match still counts the name matches', () => {
  const found = run('bluepeak infra struck off');
  assert.equal(found.statusInQuery, 'Strike Off');
  assert.equal(found.results.length, 0);
  assert.equal(found.nameHitCount, 3);
  assert.deepEqual(found.missing, []);
});

test('empty, symbol-only and very long input are safe', () => {
  assert.equal(run('   ').results.length, 600);
  assert.equal(run('???').kind, 'unreadable');
  assert.equal(run('नमस्ते').kind, 'unreadable');
  const long = run('bluepeak '.repeat(5000));
  assert.equal(long.tooLong, true);
  assert.equal(long.query.length, MAX_QUERY);
  assert.doesNotThrow(() => run('<script>alert(1)</script>'));
});

test('text helpers', () => {
  assert.equal(editDistance('girnar', 'girnra'), 1);
  assert.deepEqual(words('M/s Café Foods Pvt. Ltd.'), ['cafe', 'foods', 'private', 'limited']);
});

test('a company number is read into its parts, and agrees with the list', () => {
  assert.deepEqual(readNumber('U26441RJ1988PLC100137'), { listed: 'U', industry: '26441', state: 'RJ', year: '1988', type: 'PLC', serial: '100137' });
  assert.equal(readNumber('100137'), null);
  for (const c of companies) {
    const parts = readNumber(c.number);
    assert.equal(parts.year, c.incorporated.slice(0, 4));
    assert.equal(parts.type, c.name.includes('Private') ? 'PTC' : 'PLC');
  }
});

test('lookalikes share the main words, never include the company itself, and are found together', () => {
  const company = companies.find((c) => c.number === 'U26441RJ1988PLC100137');
  const { query, list } = search.lookalikes(company);
  assert.equal(query, 'bluepeak infra');
  assert.ok(list.length && !list.includes(company));
  const found = run(query).results.map((r) => r.company);
  assert.ok([company, ...list].every((c) => found.includes(c)));
});

test('sorting changes the order and nothing else', () => {
  const plain = run('steels').results.map((r) => r.company);
  const newest = run('steels', { sort: 'newest' }).results.map((r) => r.company);
  const largest = run('steels', { sort: 'largest' }).results.map((r) => r.company);
  assert.deepEqual(new Set(newest), new Set(plain));
  assert.ok(newest.every((c, i) => !i || newest[i - 1].incorporated >= c.incorporated));
  assert.ok(largest.every((c, i) => !i || largest[i - 1].capital >= c.capital));
  assert.deepEqual(run('steels', { sort: 'constructor' }).results.map((r) => r.company), plain);
});

test('a downloaded list reads back exactly as it was', () => {
  assert.deepEqual(toCompanies(toCsv(companies)), companies);
});
