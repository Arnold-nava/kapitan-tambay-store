
const pathname = window.location.pathname.replace(/\/+$/, "") || "/";

async function loadPage() {
  if (pathname === "/checkout") {
    await import("./features/checkout/checkout-page.js");
    return;
  }

  await import("./features/storefront/storefront-flow.js");
  await import("./features/storefront/storefront-page.js");
}

loadPage().catch((error) => {
  console.error("Failed to load page:", error);
});
