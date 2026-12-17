
const pathname = window.location.pathname.replace(/\/+$/, "") || "/";

function showLoading() {
  document.body.innerHTML = `<p class="page-loading" role="status">Loading...</p>`;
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
  await import("./features/storefront/storefront-flow.js");
  await import("./features/storefront/storefront-page.js");
}

loadPage().catch((error) => {
  console.error("Failed to load page:", error);
});
