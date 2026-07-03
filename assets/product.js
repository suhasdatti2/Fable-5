/* =============================================================================
   TIFO — product.js
   Variant picking, luxury gallery behavior, lightbox, sticky add-to-cart.
   Loaded only where product forms render (main product, quick view).
============================================================================= */

import { formatMoney } from './theme.js';

/* ---------------------------------------------------------------------------
   <variant-picker>
   Works entirely from embedded variant JSON, so it behaves identically on
   the product page and inside the quick-view modal.
--------------------------------------------------------------------------- */
class VariantPicker extends HTMLElement {
  connectedCallback() {
    const json = this.querySelector('script[data-variants]');
    if (!json) return;
    try {
      this.variants = JSON.parse(json.textContent);
    } catch {
      return;
    }
    this.sectionId = this.dataset.sectionId;
    this.updateUrl = this.dataset.updateUrl === 'true';
    this.optionCount = parseInt(this.dataset.optionCount, 10) || 1;
    this.addEventListener('change', () => this.onChange());
    this.markAvailability();
  }

  selectedOptions() {
    const options = [];
    for (let i = 1; i <= this.optionCount; i += 1) {
      // Names are prefixed with the section id to avoid cross-component
      // radio-group collisions (e.g. quick view on a product page).
      const checked = this.querySelector(`[name$="option-${i}"]:checked, select[name$="option-${i}"]`);
      options.push(checked ? checked.value : null);
    }
    return options;
  }

  currentVariant() {
    const selected = this.selectedOptions();
    return this.variants.find((variant) =>
      variant.options.every((value, index) => value === selected[index])
    );
  }

  onChange() {
    const variant = this.currentVariant();
    this.markAvailability();
    this.updateLabels();
    this.dispatchEvent(
      new CustomEvent('tifo:variant:change', {
        bubbles: true,
        detail: { variant, sectionId: this.sectionId }
      })
    );

    const scope = this.closest('[data-product-scope]') || document;

    // Hidden id input(s)
    scope.querySelectorAll('form [name="id"]').forEach((input) => {
      if (variant) input.value = variant.id;
    });

    // Price
    const priceWrap = scope.querySelector('[data-price]');
    if (priceWrap) {
      if (!variant) {
        priceWrap.innerHTML = '';
      } else {
        const onSale = variant.compare_at_price > variant.price;
        priceWrap.classList.toggle('price--sale', onSale);
        priceWrap.innerHTML = `
          <span class="price__current">${formatMoney(variant.price)}</span>
          ${onSale ? `<s class="price__compare">${formatMoney(variant.compare_at_price)}</s>` : ''}
        `;
      }
    }

    // SKU
    const sku = scope.querySelector('[data-sku]');
    if (sku) {
      sku.textContent = variant?.sku || '';
      sku.closest('[data-sku-wrap]')?.toggleAttribute('hidden', !variant?.sku);
    }

    // Buy button state
    scope.querySelectorAll('[data-atc-button]').forEach((button) => {
      const label = button.querySelector('[data-atc-text]');
      if (!variant) {
        button.setAttribute('aria-disabled', 'true');
        if (label) label.textContent = window.theme?.strings?.unavailable || 'Unavailable';
      } else if (!variant.available) {
        button.setAttribute('aria-disabled', 'true');
        if (label) label.textContent = window.theme?.strings?.soldOut || 'Sold out';
      } else {
        button.removeAttribute('aria-disabled');
        if (label) label.textContent = window.theme?.strings?.addToCart || 'Add to cart';
      }
    });

    // Media swap
    if (variant?.featured_media?.id) {
      scope
        .querySelector(`media-gallery`)
        ?.activate(String(variant.featured_media.id));
    }

    // URL (?variant=) on full product pages only
    if (this.updateUrl && variant) {
      const url = new URL(window.location.href);
      url.searchParams.set('variant', variant.id);
      window.history.replaceState({}, '', url.toString());
    }
  }

  updateLabels() {
    const selected = this.selectedOptions();
    this.querySelectorAll('[data-option-value-label]').forEach((label, index) => {
      label.textContent = selected[index] ?? '';
    });
  }

  /* Cross out combinations that don't exist / aren't purchasable */
  markAvailability() {
    const selected = this.selectedOptions();
    this.querySelectorAll('[data-option-index]').forEach((optionEl) => {
      const index = parseInt(optionEl.dataset.optionIndex, 10);
      const value = optionEl.dataset.optionValue;
      const hypothetical = [...selected];
      hypothetical[index] = value;
      const match = this.variants.find((variant) =>
        variant.options.every((opt, i) => hypothetical[i] === null || opt === hypothetical[i])
      );
      optionEl.classList.toggle('is-unavailable', !match || !match.available);
    });
  }
}
customElements.define('variant-picker', VariantPicker);

/* ---------------------------------------------------------------------------
   <media-gallery>
--------------------------------------------------------------------------- */
class MediaGallery extends HTMLElement {
  connectedCallback() {
    this.items = () => this.querySelectorAll('[data-media-id]');
    this.thumbs = () => this.querySelectorAll('[data-thumb-id]');

    this.addEventListener('click', (e) => {
      const thumb = e.target.closest('[data-thumb-id]');
      if (thumb) {
        this.activate(thumb.dataset.thumbId);
        return;
      }
      const main = e.target.closest('[data-lightbox-open]');
      if (main) this.openLightbox();
    });

    this.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') this.step(1);
      if (e.key === 'ArrowLeft') this.step(-1);
    });
  }

  activeIndex() {
    const items = [...this.items()];
    return Math.max(0, items.findIndex((item) => item.classList.contains('is-active')));
  }

  step(dir) {
    const items = [...this.items()];
    if (!items.length) return;
    const next = (this.activeIndex() + dir + items.length) % items.length;
    this.activate(items[next].dataset.mediaId);
  }

  activate(mediaId) {
    let found = false;
    this.items().forEach((item) => {
      const active = item.dataset.mediaId === String(mediaId);
      item.classList.toggle('is-active', active);
      if (active) {
        found = true;
        item.querySelector('video')?.play?.().catch(() => {});
      } else {
        item.querySelector('video')?.pause?.();
      }
    });
    if (!found) return;
    this.thumbs().forEach((thumb) => {
      const active = thumb.dataset.thumbId === String(mediaId);
      thumb.classList.toggle('is-active', active);
      thumb.setAttribute('aria-current', active ? 'true' : 'false');
      if (active) thumb.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    });
  }

  openLightbox() {
    const active = this.querySelector('[data-media-id].is-active img');
    if (!active) return;
    let lightbox = document.querySelector('.lightbox');
    if (!lightbox) {
      lightbox = document.createElement('div');
      lightbox.className = 'lightbox';
      lightbox.innerHTML = `
        <button type="button" class="icon-btn lightbox__close" aria-label="Close">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
        </button>
        <img alt="">`;
      document.body.appendChild(lightbox);
      lightbox.addEventListener('click', () => {
        lightbox.hidden = true;
        document.body.classList.remove('scroll-locked');
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !lightbox.hidden) {
          lightbox.hidden = true;
          document.body.classList.remove('scroll-locked');
        }
      });
    }
    const img = lightbox.querySelector('img');
    const src = active.currentSrc || active.src;
    img.src = src.replace(/(&|\?)width=\d+/, '$1width=2048');
    img.alt = active.alt || '';
    lightbox.hidden = false;
    document.body.classList.add('scroll-locked');
  }
}
customElements.define('media-gallery', MediaGallery);

/* ---------------------------------------------------------------------------
   <sticky-atc> — bottom bar appears after the buy box scrolls away
--------------------------------------------------------------------------- */
class StickyAtc extends HTMLElement {
  connectedCallback() {
    const anchorSelector = this.dataset.anchor || '[data-buy-anchor]';
    const anchor = document.querySelector(anchorSelector);
    const bar = this.querySelector('.sticky-atc');
    if (!anchor || !bar) return;

    this.observer = new IntersectionObserver(
      ([entry]) => {
        bar.classList.toggle(
          'is-visible',
          !entry.isIntersecting && entry.boundingClientRect.top < 0
        );
      },
      { threshold: 0 }
    );
    this.observer.observe(anchor);

    bar.querySelector('[data-sticky-submit]')?.addEventListener('click', () => {
      const form = document.querySelector('[data-main-product-form] form');
      form?.requestSubmit();
    });
  }

  disconnectedCallback() {
    this.observer?.disconnect();
  }
}
customElements.define('sticky-atc', StickyAtc);
