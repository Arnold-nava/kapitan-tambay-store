
import "./storefront-flow.css";

document.addEventListener(
  "click",
  event => {
    const target = event.target instanceof Element
      ? event.target
      : event.target?.parentElement;

    const button = target?.closest("#detail-buy-now");

    if (!button) return;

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
  },
  true
);
