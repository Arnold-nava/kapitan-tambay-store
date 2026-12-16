
import './styles.css';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const products = {
  v1: {
    title: 'Kapitan Stickman Skill V1',
    price: '₱500',
    description: 'Cloud rendering · No GPU required · 720 × 1280',
  },
  v2: {
    title: 'Kapitan Stickman Skill V2',
    price: '₱800',
    description: 'GPU-powered rendering · Full HD · Cinematic effects',
  },
};


// Load public product information from Supabase.
async function loadStorefrontStats() {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) return;

  try {
    const response = await fetch(
      `${supabaseUrl}/rest/v1/products?select=id,price,currency&is_active=eq.true`,
      {
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
        },
      }
    );

    if (!response.ok) throw new Error("Could not load products.");

    const rows = await response.json();

    if (!Array.isArray(rows) || rows.length === 0) return;

    const prices = rows
      .map((product) => Number(product.price))
      .filter((price) => Number.isFinite(price) && price >= 0);

    if (!prices.length) return;

    const currency = rows[0].currency || "PHP";
    const formatter = new Intl.NumberFormat("en-PH", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    });

    $("#stat-products").textContent = rows.length;
    $("#stat-starting-price").textContent = formatter.format(Math.min(...prices));
    $("#hero-database-stats").hidden = false;
  } catch (error) {
    console.error("Storefront stats unavailable:", error);
  }
}

loadStorefrontStats();

// Checkout preview
const checkoutDialog = $('#checkout-dialog');

$$('.buy-button').forEach((button) => {
  button.addEventListener('click', () => {
    const product = products[button.dataset.product];
    if (!product || !checkoutDialog) return;

    $('#checkout-title').textContent = product.title;
    $('#checkout-price').textContent = product.price;
    $('#checkout-description').textContent = product.description;

    checkoutDialog.showModal();
  });
});

$('#close-checkout')?.addEventListener('click', () => {
  checkoutDialog?.close();
});

$('#dialog-done')?.addEventListener('click', () => {
  checkoutDialog?.close();
});

checkoutDialog?.addEventListener('click', (event) => {
  if (event.target === checkoutDialog) {
    checkoutDialog.close();
  }
});

// Sample carousel
const track = $('#sample-track');
const sampleCards = track ? $$('.sample-card', track) : [];

let activeFilter = 'all';

function visibleCards() {
  return sampleCards.filter((card) => {
    return activeFilter === 'all' || card.dataset.version === activeFilter;
  });
}

function updateSampleCount() {
  const count = visibleCards().length;
  const countElement = $('#sample-count');

  if (countElement) {
    countElement.textContent = `${count} sample ${count === 1 ? 'slot' : 'slots'}`;
  }
}

function applySampleFilter(filter) {
  activeFilter = filter;

  $$('.filter-tab').forEach((tab) => {
    const active = tab.dataset.sampleFilter === filter;

    tab.classList.toggle('active', active);
    tab.setAttribute('aria-pressed', String(active));
  });

  sampleCards.forEach((card) => {
    const show = filter === 'all' || card.dataset.version === filter;

    card.hidden = !show;

    if (!show) {
      $('video', card)?.pause();
    }
  });

  track?.scrollTo({
    left: 0,
    behavior: 'smooth',
  });

  updateSampleCount();
}

$$('.filter-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    applySampleFilter(tab.dataset.sampleFilter);
  });
});

$$('.sample-button').forEach((button) => {
  button.addEventListener('click', () => {
    applySampleFilter(button.dataset.filter);

    $('#samples')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  });
});

function scrollSamples(direction) {
  if (!track) return;

  const firstVisible = visibleCards()[0];
  if (!firstVisible) return;

  const cardWidth = firstVisible.getBoundingClientRect().width;
  const gap = 18;

  track.scrollBy({
    left: direction * (cardWidth + gap),
    behavior: 'smooth',
  });
}

$('#sample-prev')?.addEventListener('click', () => {
  scrollSamples(-1);
});

$('#sample-next')?.addEventListener('click', () => {
  scrollSamples(1);
});

// Sample video fallback
$$('.sample-card video').forEach((video) => {
  const card = video.closest('.sample-card');
  const fallback = $('.sample-fallback', card);

  video.addEventListener('loadeddata', () => {
    fallback?.classList.add('is-hidden');
  });

  video.addEventListener('error', () => {
    fallback?.classList.remove('is-hidden');
  });

  if (video.readyState >= 2) {
    fallback?.classList.add('is-hidden');
  }
});

// Pause other videos when a video starts playing
$$('.sample-card video').forEach((video) => {
  video.addEventListener('play', () => {
    $$('.sample-card video').forEach((otherVideo) => {
      if (otherVideo !== video) otherVideo.pause();
    });
  });
});

// Current year
const yearElement = $('#year');

if (yearElement) {
  yearElement.textContent = new Date().getFullYear();
}

// API health indicator only.
// This does not create orders or process payments.
const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000';

fetch(`${apiBaseUrl}/api/health`)
  .then((response) => response.ok ? response.json() : null)
  .then((data) => {
    if (data?.status) {
      document.documentElement.dataset.api = 'online';
    }
  })
  .catch(() => {
    document.documentElement.dataset.api = 'offline';
  });

updateSampleCount();
