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

/** Remembers the reference on this device only. The email is never stored. */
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
