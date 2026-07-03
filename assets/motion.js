/* =============================================================================
   TIFO MOTION — scroll & animation engine
   -----------------------------------------------------------------------------
   A dependency-free, GPU-friendly animation framework powering the theme.

   Systems:
     • SmoothScroll        lerped wheel scrolling (Lenis-style, native scrollbar)
     • ScrollManager       rAF loop, velocity, direction, subscriber bus
     • ProgressSystem      scroll-linked 0→1 progress (--progress custom prop)
     • Parallax            layered translate driven by scroll progress
     • HorizontalScroll    pinned sections that scroll sideways
     • Reveal              IntersectionObserver reveals + stagger groups
     • SplitText           word-level splitting for masked line reveals
     • Counter             eased count-up numbers
     • Marquee             infinite velocity-aware tickers
     • Tilt                pointer-driven 3D card tilt with glare
     • Magnetic            cursor-attracted buttons
     • Lifecycle           Shopify section load/unload aware, full destroy()

   Declarative API (data attributes):
     data-reveal="fade-up|fade|scale|blur|clip|lines"  data-reveal-delay="120"
     data-stagger="80"           stagger children [data-reveal]
     data-progress               exposes --progress (0..1) on the element
     data-parallax="0.4"         parallax speed (negative allowed)
     data-zoom                   exposes --zoom for slow image zoom
     data-h-scroll               horizontal pinned track (see sections.css)
     data-split="words"          split heading text into animatable words
     data-counter-to="1930"      count-up when revealed
     data-marquee data-marquee-speed="60" data-marquee-reverse
     data-tilt data-tilt-max="8"
     data-magnetic data-magnetic-strength="0.35"
     data-velocity-skew          sets --skew from scroll velocity
============================================================================= */

const html = document.documentElement;
const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

const motionOff = () => html.dataset.motion === 'off' || reducedMotionQuery.matches;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const lerp = (a, b, t) => a + (b - a) * t;

/* ---------------------------------------------------------------------------
   ScrollManager — single rAF loop, scroll state, subscriber bus
--------------------------------------------------------------------------- */
class ScrollManager {
  constructor() {
    this.y = window.scrollY;
    this.lastY = this.y;
    this.velocity = 0;
    this.direction = 1;
    this.subscribers = new Set();
    this.running = false;
    this.lastTime = performance.now();

    // Smooth scroll state
    this.smooth =
      html.dataset.smooth === 'on' &&
      !motionOff() &&
      window.matchMedia('(pointer: fine)').matches;
    this.target = this.y;
    this.current = this.y;
    this.animating = false;

    window.addEventListener('scroll', () => this.onNativeScroll(), { passive: true });
    if (this.smooth) {
      window.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    }
    reducedMotionQuery.addEventListener('change', () => {
      if (motionOff()) this.smooth = false;
    });

    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
    this.running = true;
  }

  get maxScroll() {
    return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  }

  onNativeScroll() {
    if (!this.animating) {
      this.current = this.target = window.scrollY;
    }
  }

  onWheel(e) {
    if (!this.smooth || motionOff()) return;
    if (e.ctrlKey) return; // browser zoom
    if (document.body.classList.contains('scroll-locked')) return;
    if (e.target.closest('[data-native-scroll], dialog, .drawer, textarea, select')) return;

    e.preventDefault();
    const factor = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? window.innerHeight : 1;
    this.target = clamp(this.target + e.deltaY * factor, 0, this.maxScroll);
    this.animating = true;
  }

  scrollTo(y, instant = false) {
    const value = clamp(y, 0, this.maxScroll);
    if (instant || !this.smooth || motionOff()) {
      window.scrollTo({ top: value, behavior: instant ? 'auto' : 'smooth' });
      this.target = this.current = value;
      return;
    }
    this.target = value;
    this.animating = true;
  }

  subscribe(fn) {
    this.subscribers.add(fn);
    return () => this.subscribers.delete(fn);
  }

  loop(time) {
    const dt = clamp((time - this.lastTime) / 1000, 0.001, 0.05);
    this.lastTime = time;

    if (this.animating) {
      const ease = 1 - Math.exp(-8.5 * dt); // frame-rate independent lerp
      this.current = lerp(this.current, this.target, ease);
      if (Math.abs(this.target - this.current) < 0.4) {
        this.current = this.target;
        this.animating = false;
      }
      window.scrollTo(0, this.current);
    }

    this.lastY = this.y;
    this.y = window.scrollY;
    const rawVelocity = (this.y - this.lastY) / dt / 1000; // px per ms
    this.velocity = lerp(this.velocity, rawVelocity, 0.14);
    if (this.y !== this.lastY) this.direction = this.y > this.lastY ? 1 : -1;

    html.dataset.scrollDir = this.direction === 1 ? 'down' : 'up';

    this.subscribers.forEach((fn) => fn(this));
    requestAnimationFrame(this.loop);
  }
}

/* ---------------------------------------------------------------------------
   ProgressSystem — scroll-linked values for parallax / zoom / pinned tracks
--------------------------------------------------------------------------- */
class ProgressSystem {
  constructor(scroll) {
    this.scroll = scroll;
    this.items = new Map(); // el -> record
    this.unsubscribe = scroll.subscribe(() => this.update());

    this.measureAll = this.measureAll.bind(this);
    window.addEventListener('resize', debounce(this.measureAll, 150));
    window.addEventListener('load', this.measureAll);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(this.measureAll).catch(() => {});
    }
  }

  add(el, record) {
    this.items.set(el, record);
    this.measure(el, record);
    this.apply(el, record, this.progressFor(record));
  }

  remove(el) {
    this.items.delete(el);
  }

  measure(el, record) {
    const rect = el.getBoundingClientRect();
    record.top = rect.top + window.scrollY;
    record.height = rect.height;
    if (record.type === 'horizontal') {
      const track = el.querySelector('[data-h-track]');
      if (track) {
        record.track = track;
        record.distance = Math.max(0, track.scrollWidth - window.innerWidth);
        el.style.height = `${record.distance + window.innerHeight}px`;
        record.top = el.getBoundingClientRect().top + window.scrollY;
        record.height = el.offsetHeight;
      }
    }
  }

  measureAll() {
    this.items.forEach((record, el) => this.measure(el, record));
    this.update(true);
  }

  progressFor(record) {
    const vh = window.innerHeight;
    if (record.type === 'horizontal') {
      const traveled = this.scroll.y - record.top;
      return clamp(traveled / Math.max(1, record.height - vh), 0, 1);
    }
    // Progress of the element traveling through the viewport: 0 when its top
    // enters at the bottom, 1 when its bottom leaves at the top.
    const start = record.top - vh;
    const end = record.top + record.height;
    return clamp((this.scroll.y - start) / Math.max(1, end - start), 0, 1);
  }

  apply(el, record, progress) {
    if (Math.abs(progress - (record.last ?? -1)) < 0.0005) return;
    record.last = progress;

    switch (record.type) {
      case 'parallax': {
        const range = record.height * 0.5 * record.speed * getParallaxStrength();
        const yOffset = (progress - 0.5) * 2 * range;
        el.style.transform = `translate3d(0, ${yOffset.toFixed(2)}px, 0)`;
        break;
      }
      case 'zoom':
        el.style.setProperty('--zoom', (1 + (1 - progress) * 0.18).toFixed(4));
        break;
      case 'horizontal':
        if (record.track) {
          record.track.style.transform = `translate3d(${(-progress * record.distance).toFixed(2)}px, 0, 0)`;
        }
        el.style.setProperty('--progress', progress.toFixed(4));
        break;
      default:
        el.style.setProperty('--progress', progress.toFixed(4));
    }
  }

  update(force = false) {
    const vh = window.innerHeight;
    this.items.forEach((record, el) => {
      // Cheap visibility cull
      const visible =
        this.scroll.y + vh > record.top - vh * 0.5 &&
        this.scroll.y < record.top + record.height + vh * 0.5;
      if (!visible && !force) return;
      this.apply(el, record, this.progressFor(record));
    });
  }
}

function getParallaxStrength() {
  const raw = getComputedStyle(html).getPropertyValue('--parallax-strength');
  const value = parseFloat(raw);
  return Number.isFinite(value) ? value : 0.6;
}

/* ---------------------------------------------------------------------------
   Reveal system — IO based, once, with stagger groups
--------------------------------------------------------------------------- */
class RevealSystem {
  constructor() {
    this.observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-revealed');
          this.observer.unobserve(entry.target);
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -6% 0px' }
    );
  }

  scan(root) {
    // Stagger groups compute per-child delays before observing.
    root.querySelectorAll('[data-stagger]').forEach((group) => {
      const step = parseInt(group.dataset.stagger, 10) || 70;
      const children = group.querySelectorAll(':scope [data-reveal]');
      children.forEach((child, i) => {
        const base = parseInt(child.dataset.revealDelay, 10) || 0;
        child.style.transitionDelay = `${base + i * step}ms`;
        child.style.setProperty('--reveal-index', i);
      });
    });

    root.querySelectorAll('[data-reveal]').forEach((el) => {
      if (el.classList.contains('is-revealed')) return;
      if (motionOff()) {
        el.classList.add('is-revealed');
        el.style.transitionDelay = '0ms';
        return;
      }
      const delay = parseInt(el.dataset.revealDelay, 10);
      if (delay && !el.style.transitionDelay) el.style.transitionDelay = `${delay}ms`;
      this.observer.observe(el);
    });
  }

  release(root) {
    root.querySelectorAll('[data-reveal]').forEach((el) => this.observer.unobserve(el));
  }
}

/* ---------------------------------------------------------------------------
   SplitText — wraps words for masked staggered line reveals
--------------------------------------------------------------------------- */
function splitText(el) {
  if (el.dataset.splitDone) return;
  el.dataset.splitDone = 'true';
  const text = el.textContent;
  el.setAttribute('aria-label', text.trim());
  const words = text.split(/(\s+)/);
  el.textContent = '';
  let index = 0;
  words.forEach((word) => {
    if (/^\s+$/.test(word)) {
      el.appendChild(document.createTextNode(' '));
      return;
    }
    if (!word) return;
    const mask = document.createElement('span');
    mask.className = 'split-word';
    mask.setAttribute('aria-hidden', 'true');
    const inner = document.createElement('span');
    inner.className = 'split-word__inner';
    inner.style.setProperty('--word-index', index);
    inner.textContent = word;
    mask.appendChild(inner);
    el.appendChild(mask);
    index += 1;
  });
}

/* ---------------------------------------------------------------------------
   Counter — eased count-up on reveal
--------------------------------------------------------------------------- */
function initCounter(el) {
  const to = parseFloat(el.dataset.counterTo || el.textContent.replace(/[^\d.]/g, ''));
  if (!Number.isFinite(to)) return () => {};
  const duration = (parseInt(el.dataset.counterDuration, 10) || 1600) * getMotionScale();
  const decimals = (String(el.dataset.counterTo || '').split('.')[1] || '').length;
  const prefix = el.dataset.counterPrefix || '';
  const suffix = el.dataset.counterSuffix || '';
  const format = (v) =>
    prefix + v.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + suffix;

  el.textContent = format(0);

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        if (motionOff()) {
          el.textContent = format(to);
          return;
        }
        const start = performance.now();
        const tick = (now) => {
          const t = clamp((now - start) / duration, 0, 1);
          const eased = 1 - Math.pow(1 - t, 4);
          el.textContent = format(to * eased);
          if (t < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    },
    { threshold: 0.4 }
  );
  observer.observe(el);
  return () => observer.disconnect();
}

function getMotionScale() {
  const raw = getComputedStyle(html).getPropertyValue('--motion-scale');
  const value = parseFloat(raw);
  return Number.isFinite(value) && value > 0 ? 1 / value : 1;
}

/* ---------------------------------------------------------------------------
   Marquee — infinite, velocity-aware ticker
--------------------------------------------------------------------------- */
function initMarquee(el, scroll) {
  const track = el.querySelector('[data-marquee-track]');
  if (!track) return () => {};

  const baseSpeed = parseFloat(el.dataset.marqueeSpeed) || 60; // px/s
  const reverse = el.hasAttribute('data-marquee-reverse') ? -1 : 1;
  let offset = 0;
  let unitWidth = 0;
  let paused = false;
  let rafId = null;
  let lastTime = performance.now();

  const originals = Array.from(track.children);

  function build() {
    // Remove clones, measure, then clone until track covers 2× viewport.
    track.querySelectorAll('[data-marquee-clone]').forEach((n) => n.remove());
    unitWidth = track.scrollWidth;
    if (unitWidth === 0) return;
    const needed = Math.ceil((window.innerWidth * 2) / unitWidth);
    for (let i = 0; i < Math.max(1, needed); i += 1) {
      originals.forEach((child) => {
        const clone = child.cloneNode(true);
        clone.setAttribute('data-marquee-clone', '');
        clone.setAttribute('aria-hidden', 'true');
        track.appendChild(clone);
      });
    }
  }

  function frame(now) {
    const dt = clamp((now - lastTime) / 1000, 0.001, 0.05);
    lastTime = now;
    if (!paused && unitWidth > 0) {
      const boost = motionOff() ? 0 : clamp(Math.abs(scroll.velocity) * 900, 0, baseSpeed * 3);
      const dirBoost = scroll.direction === 1 ? 1 : -0.35;
      offset -= (baseSpeed + boost * dirBoost) * reverse * dt;
      // Wrap seamlessly
      if (offset <= -unitWidth) offset += unitWidth;
      if (offset > 0) offset -= unitWidth;
      track.style.transform = `translate3d(${offset.toFixed(2)}px, 0, 0)`;
    }
    rafId = requestAnimationFrame(frame);
  }

  if (motionOff()) {
    // Static but still duplicated so the strip is full.
    build();
    return () => {};
  }

  build();
  window.addEventListener('resize', debounce(build, 200));
  if (el.hasAttribute('data-marquee-pause')) {
    el.addEventListener('mouseenter', () => (paused = true));
    el.addEventListener('mouseleave', () => (paused = false));
  }
  rafId = requestAnimationFrame(frame);

  return () => cancelAnimationFrame(rafId);
}

/* ---------------------------------------------------------------------------
   Tilt — 3D card tilt with glare tracking
--------------------------------------------------------------------------- */
function initTilt(el) {
  if (motionOff() || !window.matchMedia('(pointer: fine)').matches) return () => {};
  const max = parseFloat(el.dataset.tiltMax) || 8;
  const target = el.querySelector('[data-tilt-inner]') || el;
  let raf = null;

  const onMove = (e) => {
    const rect = el.getBoundingClientRect();
    const px = clamp((e.clientX - rect.left) / rect.width, 0, 1);
    const py = clamp((e.clientY - rect.top) / rect.height, 0, 1);
    if (raf) cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      target.style.transform = `perspective(900px) rotateX(${((0.5 - py) * max).toFixed(2)}deg) rotateY(${((px - 0.5) * max).toFixed(2)}deg) translateZ(0)`;
      el.style.setProperty('--glare-x', `${(px * 100).toFixed(1)}%`);
      el.style.setProperty('--glare-y', `${(py * 100).toFixed(1)}%`);
      el.style.setProperty('--glare-o', '1');
    });
  };

  const onLeave = () => {
    if (raf) cancelAnimationFrame(raf);
    target.style.transform = 'perspective(900px) rotateX(0deg) rotateY(0deg)';
    el.style.setProperty('--glare-o', '0');
  };

  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerleave', onLeave);
  return () => {
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerleave', onLeave);
  };
}

/* ---------------------------------------------------------------------------
   Magnetic — buttons drawn toward the cursor
--------------------------------------------------------------------------- */
function initMagnetic(el) {
  if (motionOff() || !window.matchMedia('(pointer: fine)').matches) return () => {};
  const strength = parseFloat(el.dataset.magneticStrength) || 0.35;
  const inner = el.querySelector('[data-magnetic-inner]');

  const onMove = (e) => {
    const rect = el.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    el.style.transform = `translate3d(${(dx * strength).toFixed(1)}px, ${(dy * strength).toFixed(1)}px, 0)`;
    if (inner) {
      inner.style.transform = `translate3d(${(dx * strength * 0.45).toFixed(1)}px, ${(dy * strength * 0.45).toFixed(1)}px, 0)`;
    }
  };
  const onLeave = () => {
    el.style.transform = 'translate3d(0, 0, 0)';
    if (inner) inner.style.transform = 'translate3d(0, 0, 0)';
  };

  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerleave', onLeave);
  return () => {
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerleave', onLeave);
  };
}

/* ---------------------------------------------------------------------------
   Velocity skew — subtle shear on fast scroll (editorial imagery)
--------------------------------------------------------------------------- */
function initVelocitySkew(el, scroll) {
  if (motionOff()) return () => {};
  return scroll.subscribe(() => {
    const skew = clamp(scroll.velocity * 30, -6, 6);
    el.style.setProperty('--skew', `${skew.toFixed(2)}deg`);
  });
}

/* ---------------------------------------------------------------------------
   Mouse parallax — hero layers follow the pointer
--------------------------------------------------------------------------- */
function initMouseParallax(el) {
  if (motionOff() || !window.matchMedia('(pointer: fine)').matches) return () => {};
  const layers = el.querySelectorAll('[data-mouse-depth]');
  if (!layers.length) return () => {};
  let raf = null;

  const onMove = (e) => {
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    if (raf) cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      layers.forEach((layer) => {
        const depth = parseFloat(layer.dataset.mouseDepth) || 10;
        layer.style.transform = `translate3d(${(-x * depth).toFixed(1)}px, ${(-y * depth).toFixed(1)}px, 0)`;
      });
      el.style.setProperty('--pointer-x', `${((x + 0.5) * 100).toFixed(1)}%`);
      el.style.setProperty('--pointer-y', `${((y + 0.5) * 100).toFixed(1)}%`);
    });
  };
  const onLeave = () => {
    layers.forEach((layer) => (layer.style.transform = 'translate3d(0,0,0)'));
  };

  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerleave', onLeave);
  return () => {
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerleave', onLeave);
  };
}

/* ---------------------------------------------------------------------------
   Utils
--------------------------------------------------------------------------- */
function debounce(fn, wait) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
}

/* ---------------------------------------------------------------------------
   Engine — lifecycle, registry, Shopify editor integration
--------------------------------------------------------------------------- */
class MotionEngine {
  constructor() {
    this.scroll = new ScrollManager();
    this.progress = new ProgressSystem(this.scroll);
    this.reveal = new RevealSystem();
    this.destroyers = new WeakMap(); // section root -> [destroyer]
    this.customInits = []; // { selector, factory }

    this.init(document);

    document.addEventListener('shopify:section:load', (e) => this.init(e.target));
    document.addEventListener('shopify:section:unload', (e) => this.destroy(e.target));
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) this.progress.measureAll();
    });

    // Smooth anchor scrolling
    document.addEventListener('click', (e) => {
      const link = e.target.closest('a[href^="#"]');
      if (!link || link.getAttribute('href') === '#') return;
      const target = document.querySelector(link.getAttribute('href'));
      if (!target) return;
      e.preventDefault();
      this.scroll.scrollTo(target.getBoundingClientRect().top + window.scrollY - 80);
    });
  }

  register(selector, factory) {
    this.customInits.push({ selector, factory });
    document.querySelectorAll(selector).forEach((el) => {
      const destroyer = factory(el, this);
      if (typeof destroyer === 'function') this.track(el, destroyer);
    });
  }

  track(el, destroyer) {
    const root = el.closest('.shopify-section') || document.body;
    const list = this.destroyers.get(root) || [];
    list.push(destroyer);
    this.destroyers.set(root, list);
  }

  init(root) {
    root.querySelectorAll('[data-split]').forEach((el) => splitText(el));

    this.reveal.scan(root);

    root.querySelectorAll('[data-progress]').forEach((el) => {
      this.progress.add(el, { type: 'progress' });
      this.track(el, () => this.progress.remove(el));
    });
    root.querySelectorAll('[data-parallax]').forEach((el) => {
      if (motionOff()) return;
      this.progress.add(el, { type: 'parallax', speed: parseFloat(el.dataset.parallax) || 0.3 });
      this.track(el, () => this.progress.remove(el));
    });
    root.querySelectorAll('[data-zoom]').forEach((el) => {
      if (motionOff()) {
        el.style.setProperty('--zoom', 1);
        return;
      }
      this.progress.add(el, { type: 'zoom' });
      this.track(el, () => this.progress.remove(el));
    });
    root.querySelectorAll('[data-h-scroll]').forEach((el) => {
      if (motionOff() || window.matchMedia('(max-width: 749px)').matches) {
        el.classList.add('h-scroll--static');
        return;
      }
      this.progress.add(el, { type: 'horizontal' });
      this.track(el, () => this.progress.remove(el));
    });

    root.querySelectorAll('[data-counter-to]').forEach((el) => this.track(el, initCounter(el)));
    root.querySelectorAll('[data-marquee]').forEach((el) => this.track(el, initMarquee(el, this.scroll)));
    root.querySelectorAll('[data-tilt]').forEach((el) => this.track(el, initTilt(el)));
    root.querySelectorAll('[data-magnetic]').forEach((el) => this.track(el, initMagnetic(el)));
    root.querySelectorAll('[data-velocity-skew]').forEach((el) => this.track(el, initVelocitySkew(el, this.scroll)));
    root.querySelectorAll('[data-mouse-parallax]').forEach((el) => this.track(el, initMouseParallax(el)));

    this.customInits.forEach(({ selector, factory }) => {
      root.querySelectorAll(selector).forEach((el) => {
        const destroyer = factory(el, this);
        if (typeof destroyer === 'function') this.track(el, destroyer);
      });
    });

    // New content shifts layout — re-measure progress records.
    requestAnimationFrame(() => this.progress.measureAll());
  }

  destroy(root) {
    const list = this.destroyers.get(root);
    if (list) {
      list.forEach((destroyer) => destroyer());
      this.destroyers.delete(root);
    }
    this.reveal.release(root);
  }

  refresh(root = document) {
    this.reveal.scan(root);
    this.progress.measureAll();
  }
}

window.TifoMotion = new MotionEngine();
document.dispatchEvent(new CustomEvent('tifo:motion:ready'));

export default window.TifoMotion;
