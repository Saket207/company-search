// Reads the company list. Handles quoted fields, so a comma in a name is safe.
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const endField = () => { row.push(field); field = ''; };
  const endRow = () => { endField(); if (row.some(Boolean)) rows.push(row); row = []; };

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ',') endField();
    else if (char === '\n') endRow();
    else if (char !== '\r') field += char;
  }
  endRow();

  const [header, ...body] = rows;
  return body.map((cells) => Object.fromEntries(header.map((key, i) => [key.trim(), (cells[i] ?? '').trim()])));
}

export function toCompanies(csvText) {
  return parseCsv(csvText).map((row) => ({
    number: row.company_number,
    name: row.name,
    oldName: row.old_name,
    state: row.state,
    incorporated: row.incorporated,
    status: row.status,
    capital: Number(row.paid_up_capital_inr),
  }));
}

// Writes companies back out in the same columns as the original list.
export function toCsv(companies) {
  const safe = (value) => (/[",\n]/.test(value) ? `"${String(value).replaceAll('"', '""')}"` : String(value));
  const lines = companies.map((c) => [c.number, c.name, c.oldName, c.state, c.incorporated, c.status, c.capital].map(safe).join(','));
  return ['company_number,name,old_name,state,incorporated,status,paid_up_capital_inr', ...lines].join('\n') + '\n';
}
