const KEY = "kt-recent-orders";
const LIMIT = 10;

export function getRecentOrders() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(saved) ? saved.filter((item) => item?.reference) : [];
  } catch {
    return [];
  }
}

function save(orders) {
  try {
    localStorage.setItem(KEY, JSON.stringify(orders.slice(0, LIMIT)));
  } catch {
    // Private browsing can block storage. Looking up orders still works.
  }
}

/** Keeps the private order key on this device, but never the email. */
export function rememberOrder(reference, productName, key) {
  const others = getRecentOrders().filter((item) => item.reference !== reference);
  save([{ reference, productName, key }, ...others]);
}

/** Orders that may still need the customer, newest first. */
export function getOpenOrders() {
  return getRecentOrders().filter((item) => item.key && !item.finished).slice(0, 3);
}

/** The customer has seen the final result, so stop reminding them. */
export function finishOrder(reference) {
  save(getRecentOrders().map((item) =>
    item.reference === reference ? { ...item, finished: true } : item
  ));
}

const CURRENT_KEY = "kt-current-order";

/** The order being tracked: reference plus key or email. Forgotten when the tab closes. */
export function setCurrentOrder(order) {
  try {
    sessionStorage.setItem(CURRENT_KEY, JSON.stringify(order));
  } catch {
    // Private browsing can block storage. Looking up orders still works.
  }
}

export function getCurrentOrder() {
  try {
    return JSON.parse(sessionStorage.getItem(CURRENT_KEY));
  } catch {
    return null;
  }
}
