
const pathname = window.location.pathname.replace(/\/+$/, "") || "/";

if (pathname === "/checkout") {
  await import("./checkout.js");
} else {
  await import("./storefront-flow.js");
  await import("./main.js");
  await import("./discord-navigation.js");
}
