
import "../../styles/storefront-flow.css";

function restoreStorefront() {
  const detailSection = document.querySelector("#product-detail");

  if (detailSection) {
    detailSection.hidden = true;
  }

  document.querySelectorAll("main > section").forEach(section => {
    section.hidden = false;
  });
}

document.addEventListener("click", event => {
  const target = event.target instanceof Element
    ? event.target
    : event.target?.parentElement;

  if (!target) return;

  const buyButton = target.closest("#detail-buy-now");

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

  const anchor = target.closest('a[href^="#"]');

  if (!anchor) return;

  const hash = anchor.getAttribute("href");

  if (!hash || hash === "#" || hash.startsWith("#product/")) {
    return;
  }

  const detailSection = document.querySelector("#product-detail");

  if (!detailSection || detailSection.hidden) {
    return;
  }

  restoreStorefront();
}, true);

window.addEventListener("popstate", () => {
  if (!/^#product\/.+/.test(window.location.hash)) {
    restoreStorefront();
  }
});

window.addEventListener("hashchange", () => {
  if (!/^#product\/.+/.test(window.location.hash)) {
    restoreStorefront();
  }
});
