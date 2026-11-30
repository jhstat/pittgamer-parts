// Small display helpers shared by the pages.

export const money = (n) => '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const wholeMoney = (n) => '$' + Math.round(Number(n)).toLocaleString('en-US');
export const whole = (n) => Number(n).toLocaleString('en-US');

// $128.4K, $1.25M: for the big figures on the reports page.
export function compactMoney(n) {
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e4) return '$' + (n / 1e3).toFixed(1) + 'K';
  return wholeMoney(n);
}

export const dateLabel = (iso) => new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
export const shortDate = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

// There are no product photos, so each card shows a short code for its type.
const TYPE_CODES = {
  CPU: 'CPU', Motherboard: 'MB', Memory: 'RAM', Storage: 'SSD', 'Graphics card': 'GPU',
  'Power supply': 'PSU', Case: 'CASE', Cooling: 'COOL', Peripherals: 'PERI',
};
export const typeCode = (productType) => TYPE_CODES[productType] || 'PART';

// Stock wording: the label always carries the meaning, the color only supports it.
export function stockInfo(inventoryAmount) {
  if (inventoryAmount <= 0) return { label: 'Out of stock', tone: 'out' };
  if (inventoryAmount <= 5) return { label: `Low stock: ${inventoryAmount} left`, tone: 'low' };
  return { label: `In stock: ${inventoryAmount}`, tone: '' };
}
