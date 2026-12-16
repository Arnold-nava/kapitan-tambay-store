const pathname = window.location.pathname.replace(/\/+$/, "") || "/";

if (pathname === "/checkout") {
  await import("./features/checkout/checkout-page.js");
} else {
  await import("./features/storefront/storefront-flow.js");
  await import("./features/storefront/storefront-page.js");
}
