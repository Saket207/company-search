// Small helpers for building elements and writing values the way people in India read them.

// Builds elements from text, never from HTML, so nothing typed or listed can run as code.
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (value !== undefined && value !== null && value !== false) node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.filter((child) => child !== null && child !== undefined));
  return node;
}

export const action = (text, onclick, props = {}) => el('button', { type: 'button', class: 'button', onclick, ...props }, text);

export const number = new Intl.NumberFormat('en-IN');
export const companiesText = (count) => `${number.format(count)} ${count === 1 ? 'company' : 'companies'}`;

export const date = (iso) => new Date(`${iso}T00:00:00Z`)
  .toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function rupees(amount) {
  const short = (value) => value.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  if (amount >= 1e7) return `₹${short(amount / 1e7)} crore`;
  if (amount >= 1e5) return `₹${short(amount / 1e5)} lakh`;
  return `₹${number.format(amount)}`;
}

export const STATUS_HELP = {
  Active: 'Registered and in business.',
  Amalgamated: 'Merged into another company.',
  'Strike Off': 'Removed from the register.',
  'Under Liquidation': 'Being closed down, with its assets sold to pay what it owes.',
};

// Puts text on the clipboard and says so on the button that was pressed.
export async function copy(button, text) {
  const label = button.textContent;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = 'Copied';
  } catch {
    button.textContent = 'Copying is blocked';
  }
  setTimeout(() => { button.textContent = label; }, 1500);
}
