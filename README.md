# TIFO — World Cup Jersey Theme for Shopify

A premium, cinematic Shopify Online Store 2.0 theme purpose-built for selling
football / soccer jerseys. Dark, editorial, motion-first — scrolling **is** the
experience.

## Packaging & installation

The repository root **is** the theme. To create an importable theme zip:

```bash
zip -r tifo-theme.zip assets config layout locales sections snippets templates
```

Then in Shopify admin: **Online Store → Themes → Add theme → Upload zip file.**

No build step. No dependencies. No admin API access required.

## Architecture

```
assets/       motion.js (scroll engine) · theme.js (global UI) · product.js · facets.js
              base.css (design system) · components.css · sections.css
config/       settings_schema.json · settings_data.json
layout/       theme.liquid · password.liquid
locales/      en.default.json
sections/     28 premium sections + section groups (header-group, footer-group)
snippets/     product-card, price, variant-picker, buy-buttons, facets, image, icon…
templates/    all OS 2.0 JSON templates incl. customers/, gift_card.liquid
```

## The motion engine (`assets/motion.js`)

A dependency-free scroll/animation framework (no GSAP, no Lenis, no jQuery):

| System | Declarative API |
| --- | --- |
| Smooth inertia scrolling | global (`data-smooth` on `<html>`, wheel-lerped, native scrollbar) |
| Scroll-linked progress | `data-progress` → `--progress` custom property |
| Layered parallax | `data-parallax="0.4"` |
| Slow image zoom | `data-zoom` → `--zoom` |
| Pinned horizontal scroll | `data-h-scroll` + `data-h-track` |
| Reveals + stagger | `data-reveal="fade-up|fade|scale|blur|clip|lines"`, `data-stagger="80"` |
| Masked line reveals | `data-split` on headings |
| Count-up numbers | `data-counter-to="1930"` |
| Infinite velocity-aware marquee | `data-marquee`, `data-marquee-speed` |
| 3D tilt + glare | `data-tilt` |
| Magnetic buttons | `data-magnetic` |
| Velocity skew | `data-velocity-skew` |
| Mouse parallax layers | `data-mouse-parallax` + `data-mouse-depth="20"` |

Everything is lifecycle-aware (Shopify editor `section:load/unload`), fully
destroyed on teardown, GPU-transform only, and disabled automatically for
`prefers-reduced-motion` or via the **Motion** theme settings.

## Feature checklist

- AJAX slide-out cart with free-shipping progress bar, order notes, cross-sell rail
- Quick view (Section Rendering API) + one-tap quick add
- Wishlist + recently viewed (localStorage architecture, zero backend)
- Predictive search drawer, AJAX collection filtering, sorting, infinite scroll
- Mega menu with promo cards, glassmorphism sticky header (hide-on-scroll)
- Variant picker with cross-out unavailable combos, sticky add-to-cart bar
- Full customer account suite, gift card, password, 404, search templates
- Multi-currency + multi-language selectors, currency-code toggle
- JSON-LD structured data (product + article), semantic HTML, keyboard support

## Theme settings

Colors (8 tokens) · typography (fonts + scales) · layout (page width, section
spacing) · style (radius, button shape, glass blur, glow) · motion (on/off,
smooth scroll, speed, reveal style, parallax strength) · cart type · product
card behavior · social links — all editable in the Theme Editor.

## Suggested setup after import

1. Assign menus: `main-menu` (header) and `footer`.
2. Create a page with template **page.wishlist** and link it in the header settings.
3. Create a page with template **page.contact**.
4. Pick collections for *Featured jerseys*, *Horizontal products*, and the
   cart drawer cross-sell.
5. Upload a transparent-PNG jersey to the hero's *Floating jersey* setting.
