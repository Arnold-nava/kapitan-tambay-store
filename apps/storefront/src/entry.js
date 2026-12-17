
import { showOrderBar } from "./features/order/order-bar.js";
import { toast } from "./toast.js";

const pathname = window.location.pathname.replace(/\/+$/, "") || "/";

function showLoading() {
  document.body.innerHTML = `
    <div class="page-skeleton" role="status" aria-label="Loading page">
      <div class="skeleton"></div>
      <div class="skeleton"></div>
      <div class="skeleton"></div>
    </div>`;
  document.documentElement.classList.remove("other-page");
}

async function loadPage() {
  if (pathname === "/checkout") {
    showLoading();
    await import("./features/checkout/checkout-page.js");
    return;
  }

  if (pathname === "/order") {
    showLoading();
    await import("./features/order/order-page.js");
    return;
  }

  document.documentElement.classList.remove("other-page");
  showOrderBar();
  await import("./features/storefront/storefront-flow.js");
  await import("./features/storefront/storefront-page.js");
}

// Discord sends people back with an error when they cancel the sign-in.
const returned = new URLSearchParams(
  `${window.location.search.slice(1)}&${window.location.hash.slice(1)}`
);

if (returned.has("error_description")) {
  toast("Discord was not connected. You can try again, or continue without it.");
}

loadPage().catch((error) => {
  console.error("Failed to load page:", error);
  document.documentElement.classList.remove("other-page");
  toast("This page could not load. Check your connection and refresh.");
});
