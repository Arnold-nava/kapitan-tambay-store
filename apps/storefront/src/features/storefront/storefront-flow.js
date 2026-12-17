
import "../../styles/storefront-flow.css";

function isProductRoute() {
  return /^#product\/.+/.test(window.location.hash);
}

function restoreStorefront(targetHash = "#products") {
  const detailSection = document.querySelector("#product-detail");

  if (detailSection) {
    detailSection.hidden = true;
    detailSection.setAttribute("hidden", "");
  }

  document.querySelectorAll("main > section").forEach(section => {
    if (section.id !== "product-detail") {
      section.hidden = false;
      section.removeAttribute("hidden");
    }
  });

  const nextUrl =
    `${window.location.pathname}${window.location.search}${targetHash}`;

  window.history.pushState(null, "", nextUrl);

  const target = document.querySelector(targetHash);

  if (target) {
    requestAnimationFrame(() => {
      target.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
    });
  }
}

document.addEventListener("click", event => {
  const target = event.target instanceof Element
    ? event.target
    : event.target?.parentElement;

  if (!target) return;

  // Handle Buy Now.
  const buyButton = target.closest("#detail-buy-now, [data-buy-now]");

  if (buyButton) {
    const hashMatch = window.location.hash.match(/^#product\/(.+)$/);

    const formSlug = document.querySelector(
      '#product-checkout-form input[name="product_slug"]'
    )?.value;

    let slug = formSlug || null;

    if (hashMatch) {
      try {
        slug = decodeURIComponent(hashMatch[1]);
      } catch {
        slug = hashMatch[1];
      }
    }

    if (!slug) return;

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    window.location.assign(
      `/checkout?slug=${encodeURIComponent(slug)}`
    );

    return;
  }

  // Handle all storefront navigation links.
  const anchor = target.closest('a[href^="#"]');

  if (!anchor) return;

  const hash = anchor.getAttribute("href");

  if (!hash || hash === "#") return;

  const detailSection = document.querySelector("#product-detail");

  if (!detailSection || detailSection.hidden) return;

  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();

  restoreStorefront(hash);
}, true);

// Restore the storefront when browser Back or Forward is used.
window.addEventListener("popstate", () => {
  if (!isProductRoute()) {
    const detailSection = document.querySelector("#product-detail");

    if (detailSection) detailSection.hidden = true;

    document.querySelectorAll("main > section").forEach(section => {
      if (section.id !== "product-detail") {
        section.hidden = false;
      }
    });
  }
});

window.addEventListener("hashchange", () => {
  if (!isProductRoute()) {
    const detailSection = document.querySelector("#product-detail");

    if (detailSection) detailSection.hidden = true;

    document.querySelectorAll("main > section").forEach(section => {
      if (section.id !== "product-detail") {
        section.hidden = false;
      }
    });
  }
});
