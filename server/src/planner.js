// The build planner's rule. It splits the budget across the eight part types by use, takes
// the dearest in-stock part that fits each share, then spends what is left on upgrades,
// largest share first. It looks at price and type only. Each data store hands it the parts
// that are in stock.
const SHARES = {
  gaming: { CPU: 0.17, Motherboard: 0.12, Memory: 0.07, Storage: 0.07, 'Graphics card': 0.4, 'Power supply': 0.07, Case: 0.06, Cooling: 0.04 },
  streaming: { CPU: 0.24, Motherboard: 0.13, Memory: 0.09, Storage: 0.08, 'Graphics card': 0.3, 'Power supply': 0.07, Case: 0.05, Cooling: 0.04 },
  editing: { CPU: 0.25, Motherboard: 0.12, Memory: 0.12, Storage: 0.13, 'Graphics card': 0.24, 'Power supply': 0.06, Case: 0.04, Cooling: 0.04 },
  office: { CPU: 0.26, Motherboard: 0.16, Memory: 0.12, Storage: 0.12, 'Graphics card': 0.14, 'Power supply': 0.08, Case: 0.07, Cooling: 0.05 },
};

// The part types a build needs: every product type except peripherals.
export const PLANNER_TYPES = Object.keys(SHARES.gaming);

const round2 = (n) => Math.round(n * 100) / 100;

export function planFromParts(inStock, { budget, use }) {
  const shares = SHARES[use] || SHARES.gaming;
  const types = Object.keys(shares);
  // The in-stock parts of one type, cheapest first.
  const options = (type) => inStock.filter((p) => p.productType === type).sort((a, b) => a.price - b.price || a.productID - b.productID);

  const choice = {};
  for (const type of types) {
    const list = options(type);
    if (!list.length) continue;
    choice[type] = list[0];
    for (const p of list) if (p.price <= budget * shares[type]) choice[type] = p;
  }
  const total = () => Object.values(choice).reduce((sum, p) => sum + p.price, 0);
  for (const type of types.slice().sort((a, b) => shares[b] - shares[a])) {
    if (!choice[type]) continue;
    const list = options(type);
    let i = list.indexOf(choice[type]);
    while (i < list.length - 1 && total() - choice[type].price + list[i + 1].price <= budget) {
      i += 1;
      choice[type] = list[i];
    }
  }

  return {
    budget,
    use: SHARES[use] ? use : 'gaming',
    total: round2(total()),
    overBudget: total() > budget,
    parts: types.filter((type) => choice[type]).map((type) => {
      const p = choice[type];
      return { productType: type, product: { productID: p.productID, name: p.name, productType: p.productType, price: p.price, inventoryAmount: p.inventoryAmount } };
    }),
  };
}
