/* =============================================================================
   TIFO — theme.js
   Global interactive layer: header, drawers, AJAX cart, quick view,
   wishlist, recently viewed, predictive search, countdown, sliders.
   Modern JS only. No dependencies. Web-component based lifecycle.
============================================================================= */

const routes = window.theme?.routes || {};
const strings = window.theme?.strings || {};

/* ---------------------------------------------------------------------------
   Utilities
--------------------------------------------------------------------------- */
const escapeHtml = (value = '') =>
  String(value).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

export function formatMoney(cents, format = window.theme?.moneyFormat || '${{amount}}') {
  if (typeof cents === 'string') cents = cents.replace('.', '');
  const value = parseInt(cents, 10) || 0;
  const placeholder = /\{\{\s*(\w+)\s*\}\}/;

  const withDelimiters = (number, precision = 2, thousands = ',', decimal = '.') => {
    const fixed = (number / 100).toFixed(precision);
    const [units, dec] = fixed.split('.');
    const grouped = units.replace(/(\d)(?=(\d{3})+(?!\d))/g, `$1${thousands}`);
    return dec ? `${grouped}${decimal}${dec}` : grouped;
  };

  let formatted = '0';
  switch ((format.match(placeholder) || [])[1]) {
    case 'amount': formatted = withDelimiters(value, 2); break;
    case 'amount_no_decimals': formatted = withDelimiters(value, 0); break;
    case 'amount_with_comma_separator': formatted = withDelimiters(value, 2, '.', ','); break;
    case 'amount_no_decimals_with_comma_separator': formatted = withDelimiters(value, 0, '.', ','); break;
    default: formatted = withDelimiters(value, 2);
  }
  return format.replace(placeholder, formatted);
}

const debounce = (fn, wait) => {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
};

export function toast(message, type = 'success') {
  const stack = document.querySelector('[data-toast-stack]');
  if (!stack) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  const icon = type === 'error'
    ? '<svg class="icon icon--error" width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.5"/><path d="M12 7.5V13m0 3.4v.1" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>'
    : '<svg class="icon icon--success" width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.5"/><path d="m8.2 12.4 2.6 2.6 5-5.4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  el.innerHTML = `${icon}<span>${escapeHtml(message)}</span>`;
  stack.appendChild(el);
  setTimeout(() => {
    el.classList.add('toast--leaving');
    el.addEventListener('animationend', () => el.remove(), { once: true });
  }, 3200);
}

/* ---------------------------------------------------------------------------
   Drawer manager
--------------------------------------------------------------------------- */
const DrawerManager = {
  active: null,
  lastTrigger: null,

  open(id, trigger) {
    const drawer = document.getElementById(id);
    if (!drawer) return;
    if (this.active && this.active !== drawer) this.close();
    this.active = drawer;
    this.lastTrigger = trigger || document.activeElement;
    drawer.classList.add('is-open');
    drawer.removeAttribute('aria-hidden');
    document.body.classList.add('scroll-locked');
    const focusable = drawer.querySelector(
      '[data-autofocus], input:not([type="hidden"]), button:not([data-drawer-close]), a[href]'
    );
    requestAnimationFrame(() => (focusable || drawer.querySelector('.drawer__panel'))?.focus?.({ preventScroll: true }));
    document.dispatchEvent(new CustomEvent('tifo:drawer:open', { detail: { id } }));
  },

  close() {
    if (!this.active) return;
    this.active.classList.remove('is-open');
    this.active.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('scroll-locked');
    this.lastTrigger?.focus?.({ preventScroll: true });
    this.active = null;
  }
};

document.addEventListener('click', (e) => {
  const opener = e.target.closest('[data-drawer-open]');
  if (opener) {
    e.preventDefault();
    DrawerManager.open(opener.dataset.drawerOpen, opener);
    return;
  }
  if (e.target.closest('[data-drawer-close]') || e.target.classList.contains('drawer__overlay')) {
    DrawerManager.close();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  DrawerManager.close();
  document.querySelector('quick-view-modal:not([hidden])')?.close?.();
});

// Simple focus containment for the active drawer
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab' || !DrawerManager.active) return;
  const focusables = DrawerManager.active.querySelectorAll(
    'a[href], button:not([disabled]), input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])'
  );
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
});

/* ---------------------------------------------------------------------------
   Cart API
--------------------------------------------------------------------------- */
export const Cart = {
  async get() {
    const res = await fetch(`${routes.cart}.js`);
    return res.json();
  },

  async add(body) {
    const res = await fetch(`${routes.cartAdd}.js`, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body
    });
    const data = await res.json();
    if (!res.ok) throw data;
    await this.refresh(true);
    return data;
  },

  async change(line, quantity) {
    const res = await fetch(`${routes.cartChange}.js`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ line, quantity })
    });
    const data = await res.json();
    if (!res.ok) throw data;
    await this.refresh(false);
    return data;
  },

  async updateNote(note) {
    await fetch(`${routes.cartUpdate}.js`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note })
    });
  },

  async refresh(openDrawer = false) {
    const cart = await this.get();
    document.querySelectorAll('[data-cart-count]').forEach((el) => {
      el.textContent = cart.item_count;
      el.classList.toggle('is-empty', cart.item_count === 0);
      el.classList.remove('is-bumping');
      void el.offsetWidth; // restart animation
      if (cart.item_count > 0) el.classList.add('is-bumping');
    });

    const drawer = document.querySelector('cart-drawer');
    if (drawer) await drawer.refresh();

    document.dispatchEvent(new CustomEvent('tifo:cart:updated', { detail: { cart } }));

    if (openDrawer && window.theme?.cartType === 'drawer' && drawer) {
      DrawerManager.open(drawer.id);
    } else if (openDrawer) {
      toast(strings.added || 'Added to cart');
    }
    return cart;
  }
};

/* ---------------------------------------------------------------------------
   <cart-drawer>
--------------------------------------------------------------------------- */
class CartDrawer extends HTMLElement {
  connectedCallback() {
    this.sectionId = this.dataset.sectionId || 'cart-drawer';
    this.addEventListener('change', (e) => {
      const qty = e.target.closest('.qty__input');
      if (qty) this.changeLine(qty.dataset.line, parseInt(qty.value, 10));
    });
    this.addEventListener('click', (e) => {
      const remove = e.target.closest('[data-cart-remove]');
      if (remove) {
        e.preventDefault();
        remove.closest('.cart-item')?.classList.add('is-removing');
        this.changeLine(remove.dataset.line, 0);
      }
      const upsell = e.target.closest('[data-upsell-add]');
      if (upsell) {
        e.preventDefault();
        const body = new FormData();
        body.append('id', upsell.dataset.upsellAdd);
        body.append('quantity', '1');
        upsell.classList.add('btn--loading');
        Cart.add(body)
          .catch((err) => toast(err?.description || strings.cartError, 'error'))
          .finally(() => upsell.classList.remove('btn--loading'));
      }
    });
    this.addEventListener('change', (e) => {
      const note = e.target.closest('[data-cart-note]');
      if (note) Cart.updateNote(note.value);
    });
  }

  async changeLine(line, quantity) {
    try {
      await Cart.change(parseInt(line, 10), quantity);
    } catch (err) {
      toast(err?.description || strings.cartError, 'error');
      await Cart.refresh(false);
    }
  }

  async refresh() {
    try {
      const res = await fetch(`${routes.root}?section_id=${this.sectionId}`);
      const text = await res.text();
      const doc = new DOMParser().parseFromString(text, 'text/html');
      const fresh = doc.querySelector('[data-cart-drawer-region]');
      const current = this.querySelector('[data-cart-drawer-region]');
      if (fresh && current) current.replaceWith(fresh);
    } catch (e) {
      /* network hiccup — leave current state */
    }
  }
}
customElements.define('cart-drawer', CartDrawer);

/* ---------------------------------------------------------------------------
   <cart-items> — cart page with section re-render
--------------------------------------------------------------------------- */
class CartItems extends HTMLElement {
  connectedCallback() {
    this.sectionId = this.dataset.sectionId;
    this.addEventListener('change', (e) => {
      const qty = e.target.closest('.qty__input');
      if (qty) this.changeLine(qty.dataset.line, parseInt(qty.value, 10));
      const note = e.target.closest('[data-cart-note]');
      if (note) Cart.updateNote(note.value);
    });
    this.addEventListener('click', (e) => {
      const remove = e.target.closest('[data-cart-remove]');
      if (!remove) return;
      e.preventDefault();
      remove.closest('.cart-item')?.classList.add('is-removing');
      this.changeLine(remove.dataset.line, 0);
    });
  }

  async changeLine(line, quantity) {
    try {
      await Cart.change(parseInt(line, 10), quantity);
      const res = await fetch(`${window.location.pathname}?section_id=${this.sectionId}`);
      const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
      const fresh = doc.querySelector(`[data-cart-page-region]`);
      const current = document.querySelector('[data-cart-page-region]');
      if (fresh && current) {
        current.replaceWith(fresh);
        window.TifoMotion?.refresh();
      }
    } catch (err) {
      toast(err?.description || strings.cartError, 'error');
    }
  }
}
customElements.define('cart-items', CartItems);

/* ---------------------------------------------------------------------------
   <product-form> — AJAX add to cart with button state animation
--------------------------------------------------------------------------- */
class ProductForm extends HTMLElement {
  connectedCallback() {
    this.form = this.querySelector('form');
    if (!this.form) return;
    this.button = this.form.querySelector('[type="submit"]');
    this.form.addEventListener('submit', (e) => this.onSubmit(e));
  }

  async onSubmit(e) {
    e.preventDefault();
    if (this.button?.getAttribute('aria-disabled') === 'true') return;
    const label = this.button?.querySelector('[data-atc-text]');
    this.button?.classList.add('btn--loading');
    try {
      await Cart.add(new FormData(this.form));
      if (label) {
        label.textContent = strings.added || 'Added';
        setTimeout(() => (label.textContent = strings.addToCart || 'Add to cart'), 2400);
      }
      document.querySelector('quick-view-modal:not([hidden])')?.close?.();
    } catch (err) {
      toast(err?.description || strings.cartError, 'error');
    } finally {
      this.button?.classList.remove('btn--loading');
    }
  }
}
customElements.define('product-form', ProductForm);

/* Quick add (single-variant products, upsells) */
document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-quick-add]');
  if (!btn) return;
  e.preventDefault();
  const body = new FormData();
  body.append('id', btn.dataset.quickAdd);
  body.append('quantity', '1');
  btn.classList.add('btn--loading');
  try {
    await Cart.add(body);
  } catch (err) {
    toast(err?.description || strings.cartError, 'error');
  } finally {
    btn.classList.remove('btn--loading');
  }
});

/* ---------------------------------------------------------------------------
   <quantity-input>
--------------------------------------------------------------------------- */
class QuantityInput extends HTMLElement {
  connectedCallback() {
    this.input = this.querySelector('input');
    this.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn || !this.input) return;
      e.preventDefault();
      const step = btn.dataset.qty === 'plus' ? 1 : -1;
      const min = parseInt(this.input.min, 10) || 0;
      const next = Math.max(min, (parseInt(this.input.value, 10) || 0) + step);
      if (next !== parseInt(this.input.value, 10)) {
        this.input.value = next;
        this.input.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
  }
}
customElements.define('quantity-input', QuantityInput);

/* ---------------------------------------------------------------------------
   <sticky-header>
--------------------------------------------------------------------------- */
class StickyHeader extends HTMLElement {
  connectedCallback() {
    this.header = this.querySelector('.site-header');
    this.threshold = 40;
    this.lastY = window.scrollY;
    this.onScroll = this.onScroll.bind(this);
    window.addEventListener('scroll', this.onScroll, { passive: true });
    this.onScroll();
  }

  disconnectedCallback() {
    window.removeEventListener('scroll', this.onScroll);
  }

  onScroll() {
    const y = window.scrollY;
    this.header.classList.toggle('site-header--scrolled', y > this.threshold);
    const goingDown = y > this.lastY && y > 240;
    const hide = goingDown && !document.body.classList.contains('scroll-locked');
    this.header.classList.toggle('site-header--hidden', hide && this.dataset.hideOnScroll === 'true');
    this.lastY = y;
  }
}
customElements.define('sticky-header', StickyHeader);

/* ---------------------------------------------------------------------------
   <header-menu> — mega menu with hover intent + keyboard support
--------------------------------------------------------------------------- */
class HeaderMenu extends HTMLElement {
  connectedCallback() {
    this.items = this.querySelectorAll('[data-mega-item]');
    const finePointer = window.matchMedia('(pointer: fine)').matches;

    this.items.forEach((item) => {
      const trigger = item.querySelector('[data-mega-trigger]');
      if (!trigger) return;

      if (finePointer) {
        let timer;
        item.addEventListener('mouseenter', () => {
          clearTimeout(timer);
          this.closeAll(item);
          this.open(item, trigger);
        });
        item.addEventListener('mouseleave', () => {
          timer = setTimeout(() => this.close(item, trigger), 120);
        });
      }

      trigger.addEventListener('click', (e) => {
        e.preventDefault();
        const isOpen = item.classList.contains('is-open');
        this.closeAll();
        if (!isOpen) this.open(item, trigger);
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.closeAll();
    });
    document.addEventListener('click', (e) => {
      if (!this.contains(e.target)) this.closeAll();
    });
  }

  open(item, trigger) {
    item.classList.add('is-open');
    trigger.setAttribute('aria-expanded', 'true');
  }

  close(item, trigger) {
    item.classList.remove('is-open');
    trigger?.setAttribute('aria-expanded', 'false');
  }

  closeAll(except) {
    this.items.forEach((item) => {
      if (item === except) return;
      this.close(item, item.querySelector('[data-mega-trigger]'));
    });
  }
}
customElements.define('header-menu', HeaderMenu);

/* ---------------------------------------------------------------------------
   <announcement-rotator>
--------------------------------------------------------------------------- */
class AnnouncementRotator extends HTMLElement {
  connectedCallback() {
    this.slides = this.querySelectorAll('.announcement-bar__slide');
    if (this.slides.length < 2) return;
    this.index = 0;
    this.interval = parseInt(this.dataset.interval, 10) || 5000;
    this.timer = setInterval(() => this.next(), this.interval);
    this.addEventListener('mouseenter', () => clearInterval(this.timer));
    this.addEventListener('mouseleave', () => (this.timer = setInterval(() => this.next(), this.interval)));
  }

  disconnectedCallback() {
    clearInterval(this.timer);
  }

  next() {
    this.slides[this.index].classList.remove('is-active');
    this.index = (this.index + 1) % this.slides.length;
    this.slides[this.index].classList.add('is-active');
  }
}
customElements.define('announcement-rotator', AnnouncementRotator);

/* ---------------------------------------------------------------------------
   <predictive-search>
--------------------------------------------------------------------------- */
class PredictiveSearch extends HTMLElement {
  connectedCallback() {
    this.input = this.querySelector('input[type="search"]');
    this.results = this.querySelector('[data-predictive-container]');
    if (!this.input || !this.results) return;
    this.controller = null;
    this.input.addEventListener('input', debounce(() => this.search(), 220));
  }

  async search() {
    const q = this.input.value.trim();
    if (q.length < 2) {
      this.results.innerHTML = '';
      return;
    }
    this.controller?.abort();
    this.controller = new AbortController();
    try {
      const url = `${routes.predictiveSearch}?q=${encodeURIComponent(q)}&resources[type]=product,query,collection&resources[limit]=8&section_id=predictive-search`;
      const res = await fetch(url, { signal: this.controller.signal });
      const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
      const fresh = doc.querySelector('[data-predictive-results]');
      this.results.innerHTML = fresh ? fresh.innerHTML : '';
    } catch (err) {
      if (err.name !== 'AbortError') this.results.innerHTML = '';
    }
  }
}
customElements.define('predictive-search', PredictiveSearch);

/* ---------------------------------------------------------------------------
   <quick-view-modal>
--------------------------------------------------------------------------- */
class QuickViewModal extends HTMLElement {
  connectedCallback() {
    this.content = this.querySelector('[data-quick-view-content]');
    this.addEventListener('click', (e) => {
      if (e.target.closest('[data-quick-view-close]')) this.close();
    });

    document.addEventListener('click', (e) => {
      const trigger = e.target.closest('[data-quick-view]');
      if (!trigger) return;
      e.preventDefault();
      this.openFor(trigger.dataset.quickView, trigger);
    });
  }

  async openFor(url, trigger) {
    this.trigger = trigger;
    this.hidden = false;
    document.body.classList.add('scroll-locked');
    this.content.innerHTML = '<div class="quick-view__spinner" aria-hidden="true"></div>';
    try {
      const sep = url.includes('?') ? '&' : '?';
      const res = await fetch(`${url}${sep}section_id=quick-view`);
      const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
      const fresh = doc.querySelector('[data-quick-view-product]');
      if (!fresh) throw new Error('missing');
      this.content.innerHTML = '';
      this.content.appendChild(fresh);
      this.querySelector('.quick-view__panel')?.focus?.({ preventScroll: true });
    } catch (e) {
      window.location.href = url;
    }
  }

  close() {
    this.hidden = true;
    this.content.innerHTML = '';
    document.body.classList.remove('scroll-locked');
    this.trigger?.focus?.({ preventScroll: true });
  }
}
customElements.define('quick-view-modal', QuickViewModal);

/* ---------------------------------------------------------------------------
   Wishlist (localStorage architecture)
--------------------------------------------------------------------------- */
const Wishlist = {
  key: 'tifo:wishlist',

  all() {
    try {
      return JSON.parse(localStorage.getItem(this.key)) || [];
    } catch {
      return [];
    }
  },

  has(handle) {
    return this.all().includes(handle);
  },

  toggle(handle) {
    const items = this.all();
    const index = items.indexOf(handle);
    if (index === -1) items.unshift(handle);
    else items.splice(index, 1);
    localStorage.setItem(this.key, JSON.stringify(items.slice(0, 60)));
    document.dispatchEvent(new CustomEvent('tifo:wishlist:change'));
    return index === -1;
  }
};
window.TifoWishlist = Wishlist;

class WishlistButton extends HTMLElement {
  connectedCallback() {
    this.handle = this.dataset.handle;
    this.button = this.querySelector('button') || this;
    this.sync = this.sync.bind(this);
    this.button.addEventListener('click', (e) => {
      e.preventDefault();
      Wishlist.toggle(this.handle);
    });
    document.addEventListener('tifo:wishlist:change', this.sync);
    this.sync();
  }

  disconnectedCallback() {
    document.removeEventListener('tifo:wishlist:change', this.sync);
  }

  sync() {
    const active = Wishlist.has(this.handle);
    this.button.classList.toggle('is-active', active);
    this.button.setAttribute('aria-pressed', active ? 'true' : 'false');
    const on = this.querySelector('[data-heart-on]');
    const off = this.querySelector('[data-heart-off]');
    if (on) on.hidden = !active;
    if (off) off.hidden = active;
  }
}
customElements.define('wishlist-button', WishlistButton);

/* ---------------------------------------------------------------------------
   Client-rendered product grids (wishlist page / recently viewed)
--------------------------------------------------------------------------- */
async function fetchProduct(handle) {
  const res = await fetch(`${routes.root}products/${handle}.js`);
  if (!res.ok) throw new Error('not found');
  return res.json();
}

function productCardHTML(product) {
  const img = product.featured_image
    ? `${product.featured_image}${product.featured_image.includes('?') ? '&' : '?'}width=600`
    : '';
  const compare =
    product.compare_at_price > product.price
      ? `<s class="price__compare">${formatMoney(product.compare_at_price)}</s>`
      : '';
  return `
    <article class="product-card">
      <div class="product-card__media-wrap">
        <div class="media product-card__media media--hover-zoom">
          ${img ? `<img src="${escapeHtml(img)}" alt="${escapeHtml(product.title)}" loading="lazy" width="600" height="800">` : ''}
        </div>
      </div>
      <div class="product-card__info">
        <h3 class="product-card__title"><a href="${escapeHtml(product.url)}">${escapeHtml(product.title)}</a></h3>
        <div class="price ${compare ? 'price--sale' : ''}">
          <span class="price__current">${formatMoney(product.price)}</span>${compare}
        </div>
      </div>
    </article>`;
}

class JsProductGrid extends HTMLElement {
  async connectedCallback() {
    this.render = this.render.bind(this);
    if (this.dataset.source === 'wishlist') {
      document.addEventListener('tifo:wishlist:change', this.render);
    }
    this.render();
  }

  disconnectedCallback() {
    document.removeEventListener('tifo:wishlist:change', this.render);
  }

  handles() {
    if (this.dataset.source === 'wishlist') return Wishlist.all();
    try {
      return (JSON.parse(localStorage.getItem('tifo:recent')) || []).filter(
        (h) => h !== this.dataset.exclude
      );
    } catch {
      return [];
    }
  }

  async render() {
    const limit = parseInt(this.dataset.limit, 10) || 12;
    const handles = this.handles().slice(0, limit);
    const section = this.closest('.shopify-section') || this;

    if (!handles.length) {
      this.innerHTML = '';
      if (this.dataset.hideEmpty === 'true') section.style.display = 'none';
      else this.setAttribute('data-empty', this.dataset.emptyText || strings.wishlistEmpty || '');
      return;
    }

    section.style.display = '';
    this.removeAttribute('data-empty');
    const products = (
      await Promise.allSettled(handles.map((handle) => fetchProduct(handle)))
    )
      .filter((r) => r.status === 'fulfilled')
      .map((r) => r.value);

    this.innerHTML = products.map(productCardHTML).join('');
    window.TifoMotion?.refresh();
  }
}
customElements.define('js-product-grid', JsProductGrid);

/* Record recently-viewed on product pages */
if (document.body.classList.contains('template-product')) {
  const handle = document.querySelector('[data-product-handle]')?.dataset.productHandle;
  if (handle) {
    try {
      const recent = (JSON.parse(localStorage.getItem('tifo:recent')) || []).filter((h) => h !== handle);
      recent.unshift(handle);
      localStorage.setItem('tifo:recent', JSON.stringify(recent.slice(0, 24)));
    } catch {
      /* storage unavailable */
    }
  }
}

/* ---------------------------------------------------------------------------
   <countdown-timer>
--------------------------------------------------------------------------- */
class CountdownTimer extends HTMLElement {
  connectedCallback() {
    this.deadline = new Date(this.dataset.deadline).getTime();
    if (Number.isNaN(this.deadline)) return;
    this.units = {
      days: this.querySelector('[data-cd-days]'),
      hours: this.querySelector('[data-cd-hours]'),
      minutes: this.querySelector('[data-cd-minutes]'),
      seconds: this.querySelector('[data-cd-seconds]')
    };
    this.tick();
    this.timer = setInterval(() => this.tick(), 1000);
  }

  disconnectedCallback() {
    clearInterval(this.timer);
  }

  set(unit, value) {
    const el = this.units[unit];
    if (!el) return;
    const text = String(value).padStart(2, '0');
    if (el.textContent !== text) {
      el.textContent = text;
      el.classList.remove('is-flipping');
      void el.offsetWidth;
      el.classList.add('is-flipping');
    }
  }

  tick() {
    const diff = this.deadline - Date.now();
    if (diff <= 0) {
      clearInterval(this.timer);
      this.closest('[data-countdown-root]')?.classList.add('countdown--finished');
      return;
    }
    this.set('days', Math.floor(diff / 86400000));
    this.set('hours', Math.floor(diff / 3600000) % 24);
    this.set('minutes', Math.floor(diff / 60000) % 60);
    this.set('seconds', Math.floor(diff / 1000) % 60);
  }
}
customElements.define('countdown-timer', CountdownTimer);

/* ---------------------------------------------------------------------------
   <before-after-slider>
--------------------------------------------------------------------------- */
class BeforeAfterSlider extends HTMLElement {
  connectedCallback() {
    this.dragging = false;
    this.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.setPointerCapture(e.pointerId);
      this.update(e);
    });
    this.addEventListener('pointermove', (e) => this.dragging && this.update(e));
    this.addEventListener('pointerup', () => (this.dragging = false));
    this.addEventListener('pointercancel', () => (this.dragging = false));
    this.addEventListener('keydown', (e) => {
      const current = parseFloat(getComputedStyle(this).getPropertyValue('--split')) || 0.5;
      if (e.key === 'ArrowLeft') this.style.setProperty('--split', Math.max(0, current - 0.05));
      if (e.key === 'ArrowRight') this.style.setProperty('--split', Math.min(1, current + 0.05));
    });
  }

  update(e) {
    const rect = this.getBoundingClientRect();
    const split = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    this.style.setProperty('--split', split.toFixed(4));
  }
}
customElements.define('before-after-slider', BeforeAfterSlider);

/* ---------------------------------------------------------------------------
   <slider-buttons> — prev/next controls for snap rails
--------------------------------------------------------------------------- */
class SliderButtons extends HTMLElement {
  connectedCallback() {
    const railId = this.dataset.target;
    this.rail = document.getElementById(railId);
    if (!this.rail) return;
    this.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      const item = this.rail.firstElementChild;
      const step = item ? item.getBoundingClientRect().width + 16 : this.rail.clientWidth * 0.8;
      this.rail.scrollBy({ left: btn.dataset.dir === 'prev' ? -step : step, behavior: 'smooth' });
    });
  }
}
customElements.define('slider-buttons', SliderButtons);

/* ---------------------------------------------------------------------------
   Accordion — animated close for <details>
--------------------------------------------------------------------------- */
document.addEventListener('click', (e) => {
  const summary = e.target.closest('.accordion > summary');
  if (!summary) return;
  const details = summary.parentElement;
  if (!details.open) return; // opening animates via CSS
  e.preventDefault();
  const wrap = details.querySelector('.accordion__content-wrap');
  if (!wrap) {
    details.open = false;
    return;
  }
  details.classList.add('is-closing');
  wrap.style.gridTemplateRows = '0fr';
  const finish = () => {
    details.open = false;
    details.classList.remove('is-closing');
    wrap.style.gridTemplateRows = '';
  };
  wrap.addEventListener('transitionend', finish, { once: true });
  setTimeout(finish, 600);
});

/* ---------------------------------------------------------------------------
   <localization-form>
--------------------------------------------------------------------------- */
class LocalizationForm extends HTMLElement {
  connectedCallback() {
    this.button = this.querySelector('.disclosure__button');
    this.list = this.querySelector('.disclosure__list');
    this.input = this.querySelector('input[name="locale_code"], input[name="country_code"]');
    if (!this.button || !this.list) return;

    this.button.addEventListener('click', () => {
      const expanded = this.button.getAttribute('aria-expanded') === 'true';
      this.button.setAttribute('aria-expanded', String(!expanded));
      this.list.hidden = expanded;
    });

    this.list.addEventListener('click', (e) => {
      const option = e.target.closest('[data-value]');
      if (!option || !this.input) return;
      this.input.value = option.dataset.value;
      this.closest('form')?.submit();
    });

    document.addEventListener('click', (e) => {
      if (!this.contains(e.target)) {
        this.list.hidden = true;
        this.button.setAttribute('aria-expanded', 'false');
      }
    });
  }
}
customElements.define('localization-form', LocalizationForm);

/* ---------------------------------------------------------------------------
   Shopify theme editor niceties
--------------------------------------------------------------------------- */
document.addEventListener('shopify:section:select', (e) => {
  if (e.target.querySelector('cart-drawer')) {
    DrawerManager.open(e.target.querySelector('cart-drawer').id);
  }
});
document.addEventListener('shopify:section:deselect', (e) => {
  if (e.target.querySelector('cart-drawer')) DrawerManager.close();
});
