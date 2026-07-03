/* =============================================================================
   TIFO — facets.js
   AJAX collection filtering, sorting, history sync, infinite scroll.
   Loaded on collection and search templates.
============================================================================= */

const debounce = (fn, wait) => {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
};

/* ---------------------------------------------------------------------------
   <facets-form>
--------------------------------------------------------------------------- */
class FacetsForm extends HTMLElement {
  connectedCallback() {
    this.form = this.querySelector('form');
    this.sectionId = this.dataset.sectionId;
    if (!this.form) return;

    this.debouncedSubmit = debounce(() => this.applyFilters(), 450);

    this.form.addEventListener('input', (e) => {
      if (e.target.matches('input[type="number"], input[type="text"]')) {
        this.debouncedSubmit();
      } else {
        this.applyFilters();
      }
    });

    this.form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.applyFilters();
    });

    // Active facet chips + pagination links inside the results region
    document.addEventListener('click', (e) => {
      const link = e.target.closest('[data-facet-link]');
      if (!link) return;
      e.preventDefault();
      this.renderFromUrl(new URL(link.href).search, true);
    });

    window.addEventListener('popstate', () => this.renderFromUrl(window.location.search, false));
  }

  applyFilters() {
    const params = new URLSearchParams(new FormData(this.form));
    // Drop empty price bounds so URLs stay clean
    [...params.entries()].forEach(([key, value]) => {
      if (value === '') params.delete(key);
    });
    this.renderFromUrl(`?${params.toString()}`, true);
  }

  async renderFromUrl(search, push) {
    const region = document.querySelector('[data-collection-region]');
    if (!region) return;
    region.classList.add('is-loading');
    region.style.opacity = '0.4';

    try {
      const url = `${window.location.pathname}${search}${search.includes('?') ? '&' : '?'}section_id=${this.sectionId}`;
      const res = await fetch(url);
      const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
      const fresh = doc.querySelector('[data-collection-region]');
      if (fresh) {
        region.replaceWith(fresh);
        window.TifoMotion?.refresh();
      }
      if (push) window.history.pushState({}, '', `${window.location.pathname}${search}`);
      const toolbar = document.querySelector('.collection-toolbar');
      if (toolbar) {
        const top = toolbar.getBoundingClientRect().top + window.scrollY - 120;
        if (window.scrollY > top) window.scrollTo({ top, behavior: 'smooth' });
      }
    } catch {
      region.style.opacity = '';
      region.classList.remove('is-loading');
    }
  }
}
customElements.define('facets-form', FacetsForm);

/* ---------------------------------------------------------------------------
   <infinite-scroll> — appends next page's grid items at the sentinel
--------------------------------------------------------------------------- */
class InfiniteScroll extends HTMLElement {
  connectedCallback() {
    this.loading = false;
    this.observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) this.loadNext();
      },
      { rootMargin: '600px 0px' }
    );
    this.observer.observe(this);
  }

  disconnectedCallback() {
    this.observer?.disconnect();
  }

  async loadNext() {
    if (this.loading) return;
    const region = this.closest('[data-collection-region]');
    const nextLink = region?.querySelector('[data-next-url]');
    const grid = region?.querySelector('[data-product-grid]');
    if (!nextLink || !grid) return;

    this.loading = true;
    this.innerHTML = '<div class="loading-spinner" aria-hidden="true"></div>';

    try {
      const url = new URL(nextLink.dataset.nextUrl, window.location.origin);
      url.searchParams.set('section_id', region.dataset.sectionId);
      const res = await fetch(url.toString());
      const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
      const freshGrid = doc.querySelector('[data-product-grid]');
      const freshNext = doc.querySelector('[data-next-url]');

      freshGrid?.querySelectorAll(':scope > *').forEach((item) => grid.appendChild(item));

      if (freshNext) {
        nextLink.dataset.nextUrl = freshNext.dataset.nextUrl;
      } else {
        nextLink.remove();
        this.observer.disconnect();
      }
      window.TifoMotion?.refresh();
    } catch {
      /* leave sentinel for retry on next intersection */
    } finally {
      this.innerHTML = '';
      this.loading = false;
    }
  }
}
customElements.define('infinite-scroll', InfiniteScroll);
