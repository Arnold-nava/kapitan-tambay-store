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

/** Remembers the reference on this device. The email is not kept here. */
export function rememberOrder(reference, productName) {
  const others = getRecentOrders().filter(
    (item) => item.reference !== reference
  );

  try {
    localStorage.setItem(
      KEY,
      JSON.stringify([{ reference, productName }, ...others].slice(0, LIMIT))
    );
  } catch {
    // Private browsing can block storage. Looking up orders still works.
  }
}

const CURRENT_KEY = "kt-current-order";

/** The order being tracked, email included. Forgotten when the tab closes. */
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
