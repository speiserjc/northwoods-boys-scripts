// ==UserScript==
// @name         GEC Inventory Monitor
// @namespace    gec-inventory-monitor
// @version      2.26.0
// @updateURL    https://raw.githubusercontent.com/speiserjc/northwoods-boys-scripts/main/gec-inventory-monitor.user.js
// @downloadURL  https://raw.githubusercontent.com/speiserjc/northwoods-boys-scripts/main/gec-inventory-monitor.user.js
// @description  Watches Great Eastern Cutlery listings across shops, sends phone alerts via ntfy, and keeps a history dashboard.
// @match        https://example.com/*
// @match        https://circleaknives.com/*
// @match        https://collectorknives.net/*
// @match        https://www.dlttrading.com/*
// @match        https://www.knivesshipfree.com/*
// @match        https://franksclassicknives.com/*
// @match        https://stores.jsrsportsandmore.com/*
// @match        https://www.gpknives.com/*
// @match        https://northwestknifecompany.com/*
// @match        https://www.bladehq.com/*
// @match        https://oldetownecutlery.com/*
// @match        https://www.newriverknifeworks.com/*
// @match        https://www.traditionalpocketknives.com/*
// @match        https://theknifeconnection.com/*
// @connect      circleaknives.com
// @connect      collectorknives.net
// @connect      dlttrading.com
// @connect      knivesshipfree.com
// @connect      franksclassicknives.com
// @connect      jsrsportsandmore.com
// @connect      gpknives.com
// @connect      northwestknifecompany.com
// @connect      bladehq.com
// @connect      oldetownecutlery.com
// @connect      greateasterncutlery.com
// @connect      newriverknifeworks.com
// @connect      traditionalpocketknives.com
// @connect      theknifeconnection.com
// @connect      mysimplestore.com
// @connect      ebay.com
// @connect      tsaknives.com
// @connect      bladeforums.com
// @connect      ntfy.sh
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_notification
// @run-at       document-idle
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  /* ------------------------------------------------------------------
   * SITES
   * mode:
   *   'shopify' – reads the store's product feed (most reliable, sees stock)
   *   'simplestore' – GoDaddy Online Store shops: reads the store's JSON feed
   *   'bigcommerce' – BigCommerce shops: uses the store's own product API for
   *               accurate stock (needs bcCategory), falls back to the page
   * everySec: optional; checks this shop less often than the others (seconds)
   * priceLast / inStockSel: optional tweaks for how a shop shows sale prices
   *        and its "Add to cart" button
   * priceSel: optional; read the price from this element in each product card
   * headers: optional; extra request headers (e.g. to ask for just the product grid)
   * silent: true records a shop in History without ever sending alerts
   * seedHistory: true fills History with the shop's current and sold listings on its first check
   * cardSel / linkSel: optional; read listings from these product-card elements directly
   * purgeOnBv: with bv, also clears that shop's earlier History entries when it re-records
   * buyNow: optional; adds Buy now buttons (needs the separate Buy Now helper script)
   * bv: bump this number to make a shop quietly re-record its listings
   * brand: optional; skips non-GEC items (like display stands) when the shop
   *        labels each product's brand
   *   'ebay'    – an eBay seller search; keywords limits alerts to matching titles
   *   'forum'   – a forum section's RSS feed (newest threads); keywords is matched on the
   *               title and the start of the first post
   *   'woo'     – WooCommerce shops: reads the store's product feed, falls
   *               back to reading the page if the feed is unavailable
   *   'html'    – fetches the page in the background and reads listings
   *   'tab'     – for sites that build listings with JavaScript; keep the
   *               site's page open in its own tab and it reports back
   * If a site shows "Found 0 listings" on the dashboard, try switching it
   * to 'tab' and keeping that page open.
   * ------------------------------------------------------------------ */
  const SITES = [
    { id: 'circlea',   name: 'Circle A Knives',           mode: 'simplestore', feed: 'https://b8d12e03-f58f-4a0f-8f7c-f49a823ab3a7.mysimplestore.com/api/v2/products?app=vnext&page_fallback=true&taxon_permalink=great-eastern-cutlery&q%5Bdescend_by_created_at%5D=true', url: 'https://circleaknives.com/shop/ols/categories/great-eastern-cutlery?page=1&sortOption=descend_by_created_at' },
    // He often posts new GECs only in "New arrivals" (shown on his home page), not in his GEC collection.
    { id: 'collector', name: 'CollectorKnives.net',       mode: 'shopify', bv: 2, url: 'https://collectorknives.net/collections/great-eastern-cutlery',
      extra: ['https://collectorknives.net/collections/new-arrivals'],
      keywords: /\bgecs?\b|great\s*eastern|tidioute|northfield|northwoods|farm\s*(?:&|and|-?n-?)\s*field/i },
    { id: 'dlt',       name: 'DLT Trading',               mode: 'bigcommerce', bcCategory: 758, url: 'https://www.dlttrading.com/great-eastern-cutlery?sort=newest' },
    { id: 'ksf',       name: 'Knives Ship Free',          mode: 'html',    buyNow: 'https://www.knivesshipfree.com/?nwbbuy=', headers: { 'stencil-config': '{}', 'stencil-options': '{"render_with":"category/product-listing"}', 'x-requested-with': 'XMLHttpRequest' }, url: 'https://www.knivesshipfree.com/great-eastern-cutlery/?sort=newest' },
    { id: 'franks',    name: "Frank's Classic Knives",    mode: 'shopify', url: 'https://franksclassicknives.com/collections/great-eastern-cutlery' },
    { id: 'jsr',       name: 'JSR Sports & More',         mode: 'html',    bv: 2, everySec: 120, priceLast: true, inStockSel: '.ProductActionAdd a', url: 'https://stores.jsrsportsandmore.com/brands/Great-Eastern-Cutlery.html?sort=newest' },
    { id: 'gp',        name: 'GP Knives',                 mode: 'html',    url: 'https://www.gpknives.com/great-eastern-cutlery?product_list_order=date' },
    { id: 'nwk',       name: 'Northwest Knife Co.',       mode: 'bigcommerce', bcCategory: 24, brand: 'Great Eastern Cutlery', url: 'https://northwestknifecompany.com/great-eastern-cutlery/?sort=newest' },
    { id: 'bladehq',   name: 'Blade HQ',                  mode: 'html',    bv: 2, purgeOnBv: true, cardSel: '.item-card', linkSel: 'a[href*="/item--"]', url: 'https://www.bladehq.com/cat--Great-Eastern-Cutlery--2250?sort=newest&per_page=100' },
    { id: 'oldetowne', name: 'Olde Towne Cutlery',        mode: 'woo',     url: 'https://oldetownecutlery.com/brand/great-eastern-cutlery/?orderby=date' },
    // GEC's own factory store: everything there is GEC, so it's read by category, not by name.
    { id: 'gecstore',  name: 'Great Eastern Cutlery (factory store)', mode: 'woo', url: 'https://www.greateasterncutlery.com/product-category/pocket-knives/' },
    { id: 'newriver',  name: 'New River Knife Works',     mode: 'html',    parser: 'blocks', url: 'https://www.newriverknifeworks.com/knives/greateasterncutlery.html' },
    { id: 'ebay-kincaid', name: 'Kincaid Brothers (eBay)', mode: 'ebay', everySec: 30, bv: 2, keywords: /\bGEC\b|great eastern|northfield|tidioute/i,
      url: 'https://www.ebay.com/sch/i.html?_dkr=1&iconV2Request=true&_blrs=recall_filtering&_ssn=wk1965&store_cat=0&store_name=kincaidbrotherstradecenter&_oac=1&_nkw=gec&_sop=10&_ipg=240',
      storeUrl: 'https://www.ebay.com/str/kincaidbrotherstradecenter?_sop=10' },
    { id: 'bf-trad', name: 'BladeForums: Traditionals for sale', mode: 'forum', everySec: 60,
      keywords: /\bgecs?\b|great\s*eastern|tidioute|northfield|northwoods|scagel|farm\s*(?:&|and|-?n-?)\s*field/i,
      url: 'https://www.bladeforums.com/forums/for-sale-traditionals-slipjoints-old-timey.875/index.rss',
      page: 'https://www.bladeforums.com/forums/for-sale-traditionals-slipjoints-old-timey.875/' },
    { id: 'tsa', name: 'TSA Knives', mode: 'tsa', silent: true, seedHistory: true, bv: 3, everySec: 120,
      list: 'https://tsaknives.com/brands/great-eastern-cutlery/filter/plain_query/tsak_include_oos:1/pagenum/',
      dateSearches: ['Great Eastern', 'GEC', 'Northwoods', 'Tidioute'],
      url: 'https://tsaknives.com/brands/great-eastern-cutlery/' },
    { id: 'tpk',       name: 'Traditional Pocket Knives', mode: 'shopify', url: 'https://www.traditionalpocketknives.com/collections/greateasterncutlery-html' },
    { id: 'tkc',       name: 'The Knife Connection',      mode: 'html',    priceSel: '.price--withoutTax', inStockSel: 'a[data-button-type="add-cart"]', buyNow: 'https://theknifeconnection.com/?nwbbuy=', url: 'https://theknifeconnection.com/great-eastern-cutlery-knives/?sort=newest' },
  ];

  const DEFAULTS = { topic: '', intervalSec: 60, desktop: true, notifyRestock: true, notifyMissed: true, role: 'primary', device: '' };
  const MIN_INTERVAL_SEC = 30;
  const HISTORY_MAX = 3000;

  /* ---------------- helpers ---------------- */
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function settings() {
    const st = Object.assign({}, DEFAULTS, GM_getValue('settings', {}));
    if (st.intervalMin && !GM_getValue('settings', {}).intervalSec) st.intervalSec = st.intervalMin * 60; // carry over old setting
    st.intervalSec = Math.max(MIN_INTERVAL_SEC, st.intervalSec);
    return st;
  }
  const intervalMs = () => settings().intervalSec * 1000;
  const fmtInterval = sec => sec < 60 ? sec + ' sec' : (sec % 60 ? (sec / 60).toFixed(1) : sec / 60) + ' min';
  const getMeta = id => GM_getValue('meta:' + id, {});
  const setMeta = (id, m) => GM_setValue('meta:' + id, m);
  const getItems = id => GM_getValue('items:' + id, {});
  const setItems = (id, v) => GM_setValue('items:' + id, v);
  const hostOf = u => new URL(u).hostname.replace(/^www\./, '');
  const normPath = p => (p || '/').toLowerCase().replace(/\/+$/, '') || '/';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Title search: every word typed must appear somewhere in the title, in any order,
  // and partial words count ("44 osage" finds "441126 ... Osage Orange").
  const matchesQuery = (title, q) => {
    const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
    const t = String(title || '').toLowerCase();
    return words.every(w => t.includes(w));
  };
  const fmt = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  function ago(t) {
    const s = Math.round((Date.now() - t) / 1000);
    if (s < 60) return 'just now';
    const m = Math.round(s / 60);
    if (m < 60) return m + ' min ago';
    const h = Math.round(m / 60);
    if (h < 24) return h + ' hr ago';
    return fmt(t);
  }

  function httpRaw(url, extraHeaders) {
    return new Promise(resolve => {
      GM_xmlhttpRequest({
        method: 'GET', url, timeout: 30000,
        headers: Object.assign({ Accept: 'text/html,application/json;q=0.9,*/*;q=0.8' }, extraHeaders),
        onload: r => resolve({ status: r.status, text: r.responseText || '', finalUrl: r.finalUrl || url }),
        onerror: () => resolve({ status: 0, text: '', error: 'Network error (blocked or unreachable)' }),
        ontimeout: () => resolve({ status: 0, text: '', error: 'Timed out' }),
      });
    });
  }
  async function httpGet(url, extraHeaders) {
    const r = await httpRaw(url, extraHeaders);
    if (r.error) throw new Error(r.error);
    if (r.status < 200 || r.status >= 300) throw new Error('Site returned HTTP ' + r.status);
    return r.text;
  }
  function httpPost(url, body, headers) {
    return new Promise((resolve, reject) => GM_xmlhttpRequest({
      method: 'POST', url, timeout: 30000, data: JSON.stringify(body),
      headers: Object.assign({ 'Content-Type': 'application/json', Accept: 'application/json' }, headers),
      onload: r => (r.status >= 200 && r.status < 300) ? resolve(r.responseText) : reject(new Error('API returned HTTP ' + r.status)),
      onerror: () => reject(new Error('API network error')), ontimeout: () => reject(new Error('API timed out')),
    }));
  }
  const decode = h => new DOMParser().parseFromString(String(h || ''), 'text/html').documentElement.textContent.trim();

  /* ---------------- listing extraction ---------------- */
  const SELECTORS = [
    '.ProductDetails strong a', 'a.woocommerce-LoopProduct-link', '.card-title a', '.product-item-link', '.product-item-name a', '.product-title a',
    '.product-name a', '.productitem--title a', '.product-card a', '[data-product-id] a',
    'a[href*="/products/"]', 'a[href*="/product/"]', '.product a', '.item a',
  ];
  const SKIP_PATH = /\/(cart|account|login|register|checkout|wishlist|compare|search|blogs?|pages|policies|contact|about|gift-?cards?)(\/|$)/i;

  function extract(doc, pageUrl, site) {
    const brand = site && site.brand ? site.brand.toLowerCase() : null;
    const page = new URL(pageUrl);
    const host = hostOf(pageUrl);
    const pagePath = normPath(page.pathname);

    function collect(anchors) {
      const map = new Map();
      for (const a of anchors) {
        const href = a.getAttribute('href');
        if (!href || href.startsWith('#') || /^(javascript|mailto|tel):/i.test(href)) continue;
        if (a.closest('nav, header, footer')) continue;
        const brandEl = brand && a.closest('[data-product-brand]');
        if (brandEl && !brandEl.getAttribute('data-product-brand').toLowerCase().includes(brand)) continue;
        let u; try { u = new URL(href, pageUrl); } catch { continue; }
        if (u.hostname.replace(/^www\./, '') !== host) continue;
        const path = normPath(u.pathname);
        if (path === '/' || path === pagePath || SKIP_PATH.test(path) || /\/collections\/[^/]+$/.test(path)) continue;

        const img = a.querySelector('img');
        const title = (a.textContent || '').replace(/\s+/g, ' ').trim() || (img && img.alt) || a.title || '';
        const card = a.closest('[data-entity-id], [data-product-id], .card, .product-item, .product, article, li');
        const cardText = card && card.textContent.length < 800 ? card.textContent : '';
        const prices = cardText.match(/\$\s?\d[\d,]*(?:\.\d{2})?/g) || [];
        let price = (site && site.priceLast ? prices[prices.length - 1] || '' : prices[0] || '').replace(/\s/g, '');
        const priceEl = site && site.priceSel && card && card.querySelector(site.priceSel);
        if (priceEl) price = ((priceEl.textContent.match(/\$\s?\d[\d,]*(?:\.\d{2})?/) || [''])[0]).replace(/\s/g, '') || price;
        let soldOut = /sold out|out of stock|unavailable/i.test(cardText);
        if (site && site.inStockSel && card) {
          const b = card.querySelector(site.inStockSel);
          soldOut = !(b && /add to cart|choose options|buy/i.test(b.textContent));
        }

        const prev = map.get(path);
        if (!prev || title.length > prev.title.length) {
          const pidEl = a.closest('[data-entity-id], [data-product-id]');
          const pid = pidEl ? (pidEl.getAttribute('data-entity-id') || pidEl.getAttribute('data-product-id')) : '';
          map.set(path, { key: path, title: title || (prev && prev.title) || path, url: u.origin + u.pathname, price: price || (prev && prev.price) || '', available: !soldOut, pid: /^\d+$/.test(pid || '') ? pid : (prev && prev.pid) || '' });
        }
      }
      return [...map.values()].filter(i => i.title.length > 2);
    }

    // Prefer the first pattern that finds a few listings; for shops with only one
    // or two GEC knives listed, fall back to the first pattern that found any.
    let firstHit = null;
    for (const sel of SELECTORS) {
      const items = collect(doc.querySelectorAll(sel));
      if (items.length >= 3) return items;
      if (items.length && !firstHit) firstHit = items;
    }
    return firstHit || collect([...doc.querySelectorAll('a[href]')].filter(a => a.querySelector('img')));
  }

  // Text shops show when a category is genuinely empty right now.
  const EMPTY_TEXT = /no products listed under this category|no products were found|no products found|there are no products|no products in this (category|collection)|this collection is empty|0 products|no results found/i;

  // For simple shops that list every knife on one page without product links
  // (e.g. New River Knife Works): each listing is the smallest table cell or
  // block that contains a price.
  function extractBlocks(doc, pageUrl) {
    const cells = [...doc.querySelectorAll('td, li, article, .product')].filter(el => /\$\s?\d/.test(el.textContent));
    const leaves = cells.filter(el => !cells.some(o => o !== el && el.contains(o)));
    const map = new Map();
    for (const el of leaves) {
      const text = el.textContent.replace(/\s+/g, ' ').trim();
      if (text.length > 600) continue;
      const bolds = [...el.querySelectorAll('b, strong, h3, h4')].map(b => b.textContent.replace(/\s+/g, ' ').trim())
        .filter(t => t && !/^\$/.test(t) && !/out of stock|sold out/i.test(t));
      const title = bolds.join(' ') || text.split(/\$/)[0].trim().slice(0, 120);
      if (title.length < 3) continue;
      const price = ((text.match(/\$\s?\d[\d,]*(?:\.\d{2})?/) || [''])[0]).replace(/\s/g, '');
      const link = el.querySelector('a[href]');
      let url = pageUrl;
      if (link) { try { url = new URL(link.getAttribute('href'), pageUrl).href; } catch {} }
      const key = 'b:' + title.toLowerCase();
      if (!map.has(key)) map.set(key, { key, title, url, price, available: !/out of stock|sold out/i.test(text) });
    }
    return [...map.values()];
  }

  // GoDaddy Online Store feed (found for Circle A). Uses in_stock, not "available".
  async function fetchSimpleStore(site) {
    const origin = new URL(site.url).origin;
    const items = [];
    for (let p = 1; p <= 10; p++) {
      const data = JSON.parse(await httpGet(`${site.feed}&per_page=50&page=${p}&timestamp=${Date.now()}`));
      const prods = data.products || [];
      for (const pr of prods) {
        const pz = pr.price || {};
        items.push({
          key: 's' + pr.id, title: decode(pr.name), url: origin + (pr.relative_url || ''),
          price: pz.display || (pz.numeric != null ? '$' + Number(pz.numeric).toFixed(2) : ''),
          available: pr.in_stock === true && !(pr.track_inventory && Number(pr.total_on_hand) <= 0 && !pr.backorderable),
        });
      }
      if (!prods.length || p >= (data.pages || 1)) break;
    }
    return { items, complete: true, empty: items.length === 0 };
  }

  // eBay seller search, sorted newly listed. If eBay shows a bot check, pauses briefly
  // (1, 2, 5, 10, then 20 minutes if it keeps happening), resetting after a good check.
  //
  // If eBay blocks the search itself (HTTP 403/429 or a bot check), the search pauses
  // (2, 5, 10, 20, then 30 minutes) and the seller's own store page is read instead: newest
  // listings first, about 40 per page. That's a partial look, so it never marks anything as gone.
  // Only if the store page is blocked too does the whole seller pause.
  async function fetchEbay(site) {
    const m0 = getMeta(site.id);
    if (!(m0.searchUntil && Date.now() < m0.searchUntil)) {
      const r = await httpRaw(site.url);
      if (r.error) throw new Error(r.error);
      const bot = /pardon our interruption|captcha|verify you(?:'| a)re (?:a )?human/i.test(r.text) && !/data-listingid/.test(r.text);
      if (r.status !== 403 && r.status !== 429 && !bot) {
        if (r.status < 200 || r.status >= 300) throw new Error('Site returned HTTP ' + r.status);
        const res = ebaySearchResult(site, r.text);
        const mOk = getMeta(site.id);
        if (mOk.blocks || mOk.searchBlocks || mOk.searchUntil) { mOk.blocks = 0; mOk.searchBlocks = 0; mOk.searchUntil = 0; setMeta(site.id, mOk); }
        return res;
      }
      const mb = getMeta(site.id);
      mb.searchBlocks = (mb.searchBlocks || 0) + 1;
      mb.searchUntil = Date.now() + [2, 5, 10, 20, 30][Math.min(mb.searchBlocks, 5) - 1] * 60000;
      setMeta(site.id, mb);
    }
    const until = new Date(getMeta(site.id).searchUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (site.storeUrl) {
      const r2 = await httpRaw(site.storeUrl);
      if (!r2.error && r2.status >= 200 && r2.status < 300 && /str-item-card/.test(r2.text)) {
        const d2 = new DOMParser().parseFromString(r2.text, 'text/html');
        const items = [];
        for (const card of d2.querySelectorAll('.str-item-card')) {
          const a = card.querySelector('a[href*="/itm/"]');
          const id = a && (a.getAttribute('href').match(/\/itm\/(\d{12})/) || [])[1];
          if (!id) continue;
          const title = a.textContent.replace(/\s+/g, ' ').trim();
          if (!title || (site.keywords && !site.keywords.test(title))) continue;
          const price = (card.textContent.match(/\$\s?\d[\d,]*(?:\.\d{2})?/) || [''])[0].replace(/\s/g, '');
          items.push({ key: 'e' + id, title, url: 'https://www.ebay.com/itm/' + id, price, available: true });
        }
        const mOk = getMeta(site.id); if (mOk.blocks) { mOk.blocks = 0; setMeta(site.id, mOk); }
        return { items, complete: false, empty: false, partial: true, via: `store page (eBay search blocked; trying again at ${until})` };
      }
    }
    const m = getMeta(site.id);
    m.blocks = (m.blocks || 0) + 1;
    const mins = [1, 2, 5, 10, 20][Math.min(m.blocks, 5) - 1];
    m.backoffUntil = Date.now() + mins * 60000; setMeta(site.id, m);
    const err = new Error(`eBay is blocking checks right now. Pausing this seller for ${mins} min.`);
    err.noRetry = true;
    throw err;
  }
  function ebaySearchResult(site, html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const items = [];
    for (const card of doc.querySelectorAll('li.s-card[data-listingid]')) {
      const id = card.getAttribute('data-listingid');
      if (!/^\d{12}$/.test(id)) continue;
      const span = card.querySelector('.s-card__title span.su-styled-text');
      const title = ((span || card.querySelector('.s-card__title') || {}).textContent || '').replace(/opens in a new window or tab/i, '').replace(/\s+/g, ' ').trim();
      if (!title || (site.keywords && !site.keywords.test(title))) continue;
      const price = ((card.querySelector('.s-card__price') || {}).textContent || '').replace(/\s+/g, ' ').trim();
      const rows = [...card.querySelectorAll('.s-card__attribute-row')].map(r => r.textContent.replace(/\s+/g, ' ').trim()).join(' ');
      const bids = rows.match(/\d+ bids?/i);
      const kind = bids ? 'Auction, ' + bids[0] : /best offer/i.test(rows) ? 'Buy It Now or Best Offer' : 'Buy It Now';
      items.push({ key: 'e' + id, title, url: 'https://www.ebay.com/itm/' + id, price: price ? `${price} (${kind})` : kind, available: true });
    }
    const empty = !items.length && /0 results|no exact matches/i.test(doc.body ? doc.body.textContent : '');
    return { items, complete: true, empty };
  }

  // Forum "for sale" section, read from its RSS feed: the 20 threads with the latest activity.
  // Old threads get bumped back into the feed by replies, so only threads newer than any seen
  // before count as new listings (thread numbers only go up). A title saying SOLD marks it sold.
  async function fetchForum(site) {
    const r = await httpRaw(site.url);
    if (r.error) throw new Error(r.error);
    if (/just a moment|attention required|verify you are human/i.test(r.text) && !/<rss/i.test(r.text)) throw new Error('Forum showed a bot check (Cloudflare). Will retry next round.');
    if (r.status < 200 || r.status >= 300) throw new Error('Site returned HTTP ' + r.status);
    const xml = new DOMParser().parseFromString(r.text, 'text/xml');
    const m = getMeta(site.id), prevMax = m.maxThread || 0;
    let max = prevMax;
    const items = [];
    for (const it of xml.querySelectorAll('item')) {
      const get = tag => ((it.getElementsByTagName(tag)[0] || {}).textContent || '').trim();
      const link = get('link');
      const id = Number((get('guid').match(/thread:(\d+)/) || link.match(/\.(\d+)\/?$/) || [])[1]);
      if (!id) continue;
      if (id > max) max = id;
      const title = get('title').replace(/\s+/g, ' ');
      const body = get('content:encoded').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
      if (!site.keywords.test(title + ' ' + body)) continue;
      const price = ((title + ' ' + body).match(/\$\s?\d[\d,]*(?:\.\d{2})?/) || [''])[0].replace(/\s/g, '');
      items.push({ key: 't' + id, title, url: link.replace(/unread$/, ''), price, available: !/\bsold\b/i.test(title), bump: !!prevMax && id <= prevMax });
    }
    if (max > prevMax) { m.maxThread = max; setMeta(site.id, m); }
    return { items, complete: false, empty: false, partial: true, via: 'forum feed' };
  }

  // TSA Knives: reads the store's own GEC brand list with sold-out items included
  // (24 per page, newest first; sold items keep their place with a Sold Out button).
  // Normal checks read pages 1-2. A full pass over every page runs on the first check
  // and once a day, spaced out. The Coming Soon strip comes from page 1.
  function tsaCards(doc, base) {
    return [...doc.querySelectorAll('.tsak-product_card')].filter(c => !c.closest('.tsak-upcoming')).map(c => {
      const links = [...c.querySelectorAll('a[href*="/product/"]')];
      if (!links.length) return null;
      const u = new URL(links[0].getAttribute('href'), base);
      const title = links.map(x => x.textContent.replace(/\s+/g, ' ').trim()).find(Boolean) || '';
      const pEl = c.querySelector('ins .woocommerce-Price-amount') || c.querySelector('.woocommerce-Price-amount');
      const sold = !!c.querySelector('button.sold-out') || (!/add to cart/i.test(c.textContent) && /sold out/i.test(c.textContent));
      return { key: normPath(u.pathname), title: decode(title), url: u.origin + u.pathname, price: pEl ? pEl.textContent.replace(/\s+/g, '').trim() : '', available: !sold };
    }).filter(x => x && x.title);
  }

  async function fetchTsa(site, full, withDates) {
    const map = new Map();
    let upcoming = [];
    const maxPages = full ? 100 : 2;
    for (let n = 1; n <= maxPages; n++) {
      const url = `${site.list}${n}/`;
      const r = await httpRaw(url);
      if (r.error) throw new Error(r.error);
      if (r.status >= 400) throw new Error('Site returned HTTP ' + r.status);
      if (n > 1 && r.finalUrl && !r.finalUrl.includes('/pagenum/' + n)) break; // past the last page
      const doc = new DOMParser().parseFromString(r.text, 'text/html');
      const cards = tsaCards(doc, url);
      if (!cards.length) {
        if (n === 1 && /just a moment|attention required|verify you are human/i.test(r.text)) throw new Error('Shop showed a bot check. Will retry next round.');
        break;
      }
      cards.forEach(c => { if (!map.has(c.key)) map.set(c.key, c); });
      if (n === 1) {
        upcoming = [...doc.querySelectorAll('.tsak-upcoming')].map(b => {
          const a = [...b.querySelectorAll('a[href*="/product/"]')].find(x => x.textContent.trim());
          if (!a) return null;
          const u = new URL(a.getAttribute('href'), url);
          const tsEl = b.querySelector('span.scheduled-date[data-timestamp]');
          const pEl = b.querySelector('.woocommerce-Price-amount');
          return { key: normPath(u.pathname), title: decode(a.textContent.replace(/\s+/g, ' ').trim()), url: u.origin + u.pathname,
            price: pEl ? pEl.textContent.replace(/\s+/g, '').trim() : '', liveTs: tsEl ? (parseInt(tsEl.getAttribute('data-timestamp'), 10) || 0) * 1000 : 0 };
        }).filter(Boolean);
      }
      if (cards.length < 24) break;
      if (full) await sleep(1500);
    }
    // On a first check, look up when products were listed, so History can be dated.
    if (withDates && map.size) {
      const wp = new URL(site.list).origin + '/wp-json/wp/v2/product';
      for (const term of site.dateSearches) {
        for (let p = 1; p <= 15; p++) {
          let list;
          try { list = JSON.parse(await httpGet(`${wp}?search=${encodeURIComponent(term)}&per_page=100&page=${p}&_fields=date_gmt,link`)); } catch { break; }
          if (!Array.isArray(list)) break;
          for (const x of list) {
            try { const it = map.get(normPath(new URL(x.link).pathname)); if (it && x.date_gmt && !it.listedTs) it.listedTs = Date.parse(x.date_gmt + 'Z') || 0; } catch {}
          }
          if (list.length < 100) break;
          await sleep(1000);
        }
      }
    }
    return { items: [...map.values()], complete: !!full, empty: false, upcoming, via: full ? 'full list' : 'newest pages' };
  }

  // Records each Coming Soon item once, as an "announced" history entry.
  function recordUpcoming(site, upcoming) {
    const m = getMeta(site.id), known = getItems(site.id), events = [];
    m.announced = m.announced || {};
    for (const u of upcoming) {
      if (m.announced[u.key] || known[u.key]) continue;
      m.announced[u.key] = u.liveTs || Date.now();
      events.push({ ts: Date.now(), type: 'announced', site: site.id, title: u.title, url: u.url,
        price: (u.price || '') + (u.liveTs ? ` · goes live ${fmt(u.liveTs)}` : '') });
    }
    setMeta(site.id, m);
    return events;
  }

  async function fetchShopify(site) {
    const base = site.url.split('?')[0].replace(/\/+$/, '');
    const origin = new URL(base).origin;
    const items = [];
    for (let p = 1; p <= 8; p++) {
      const data = JSON.parse(await httpGet(`${base}/products.json?limit=250&page=${p}`));
      const prods = data.products || [];
      for (const pr of prods) {
        const v = pr.variants || [];
        const prices = v.map(x => parseFloat(x.price)).filter(n => !isNaN(n));
        items.push({
          key: 'p' + pr.id, title: pr.title, url: `${origin}/products/${pr.handle}`,
          price: prices.length ? '$' + Math.min(...prices).toFixed(2) : '',
          available: v.some(x => x.available),
        });
      }
      if (prods.length < 250) break;
      await sleep(1500);
    }
    // Extra collections (like a shop's "New arrivals"): only the GEC items from their newest 250.
    // That's a partial look, so the shop as a whole can't say something was taken down.
    for (const ex of site.extra || []) {
      const data = JSON.parse(await httpGet(`${ex.split('?')[0].replace(/\/+$/, '')}/products.json?limit=250`));
      for (const pr of data.products || []) {
        if (items.some(i => i.key === 'p' + pr.id)) continue;
        if (!(site.keywords.test(pr.title) || site.keywords.test(pr.vendor || ''))) continue;
        const v = pr.variants || [];
        const prices = v.map(x => parseFloat(x.price)).filter(n => !isNaN(n));
        items.push({
          key: 'p' + pr.id, title: pr.title, url: `${origin}/products/${pr.handle}`,
          price: prices.length ? '$' + Math.min(...prices).toFixed(2) : '',
          available: v.some(x => x.available),
        });
      }
    }
    return { items, complete: !(site.extra && site.extra.length) };
  }

  // WooCommerce Store API (public, no key needed on most shops).
  async function wooProducts(site) {
    const origin = new URL(site.url).origin;
    const slug = normPath(new URL(site.url).pathname).split('/').filter(Boolean).pop();
    const api = origin + '/wp-json/wc/store/v1/products';
    let query = null, how = 'brand';
    // A /product-category/<slug>/ page: read that category straight from the feed.
    if (/\/product-category\//.test(new URL(site.url).pathname)) {
      const cats = JSON.parse(await httpGet(api + '/categories?per_page=100'));
      const c = Array.isArray(cats) && cats.find(x => x.slug === slug);
      if (!c) throw new Error('Category not found in feed');
      query = 'category=' + c.id; how = 'category';
    }
    if (!query) try {
      const brands = JSON.parse(await httpGet(api + '/brands?per_page=100'));
      const b = Array.isArray(brands) && brands.find(x => x.slug === slug);
      if (b) query = 'brand=' + b.id;
    } catch {}
    const filterByName = !query;
    if (!query) query = 'search=' + encodeURIComponent('great eastern');
    const items = [];
    for (let p = 1; p <= 5; p++) {
      const list = JSON.parse(await httpGet(`${api}?${query}&per_page=100&page=${p}&orderby=date&order=desc`));
      if (!Array.isArray(list)) throw new Error('Unexpected product feed');
      for (const pr of list) {
        const title = decode(pr.name);
        if (filterByName && !/great eastern|\bgec\b|tidioute|northfield|farm & field/i.test(title)) continue;
        const pz = pr.prices || {};
        const price = pz.price ? '$' + (parseInt(pz.price, 10) / Math.pow(10, pz.currency_minor_unit ?? 2)).toFixed(2) : '';
        items.push({ key: 'w' + pr.id, title, url: pr.permalink, price, available: pr.is_in_stock !== false });
      }
      if (list.length < 100) break;
    }
    return { items, complete: true, empty: items.length === 0, via: filterByName ? 'feed (name search)' : `feed (${how})` };
  }
  async function fetchWoo(site) {
    try { return await wooProducts(site); }
    catch (e) { return fetchHtml(site); }
  }

  // BigCommerce storefront API. The public token is embedded in every page and
  // expires after 48 hours, so it's read fresh from the page on each check.
  const BC_QUERY = `query($id:Int!,$after:String){site{category(entityId:$id){products(first:50,after:$after,sortBy:NEWEST){
    pageInfo{hasNextPage endCursor} edges{node{entityId name path brand{name} prices{price{value}} inventory{isInStock}}}}}}}`;
  async function fetchBigCommerce(site) {
    const html = await httpGet(site.url);
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const token = (html.match(/\\?"storefront_api\\?"\s*:\s*\{\s*\\?"token\\?"\s*:\s*\\?"([^"\\]+)/) || [])[1];
    if (token && site.bcCategory) {
      try {
        const origin = new URL(site.url).origin, items = [];
        let after = null;
        for (let p = 0; p < 6; p++) {
          const j = JSON.parse(await httpPost(origin + '/graphql', { query: BC_QUERY, variables: { id: site.bcCategory, after } },
            { Authorization: 'Bearer ' + token, Origin: origin, Referer: site.url }));
          const prods = j && j.data && j.data.site && j.data.site.category && j.data.site.category.products;
          if (!prods) throw new Error((j.errors && j.errors[0] && j.errors[0].message) || 'Unexpected API reply');
          for (const { node: n } of prods.edges) {
            if (site.brand && n.brand && n.brand.name && !n.brand.name.toLowerCase().includes(site.brand.toLowerCase())) continue;
            const v = n.prices && n.prices.price && n.prices.price.value;
            items.push({ key: normPath(n.path), title: decode(n.name), url: origin + n.path,
              price: v != null ? '$' + Number(v).toFixed(2) : '', available: !(n.inventory && n.inventory.isInStock === false) });
          }
          if (!prods.pageInfo.hasNextPage) break;
          after = prods.pageInfo.endCursor;
        }
        return { items, complete: true, empty: items.length === 0, via: 'API' };
      } catch (e) { /* fall back to reading the page below */ }
    }
    return pageResult(site, doc);
  }

  async function fetchHtml(site) {
    return pageResult(site, new DOMParser().parseFromString(await httpGet(site.url, site.headers), 'text/html'));
  }
  // Shops with a known product-card element: read each card on its own, so stock text can't
  // be mixed up between neighbouring knives.
  function extractCards(doc, pageUrl, site) {
    const map = new Map();
    for (const card of doc.querySelectorAll(site.cardSel)) {
      const links = [...card.querySelectorAll(site.linkSel || 'a[href]')];
      if (!links.length) continue;
      let u; try { u = new URL(links[0].getAttribute('href'), pageUrl); } catch { continue; }
      const img = card.querySelector('img');
      const title = links.map(a => a.textContent.replace(/\s+/g, ' ').trim()).find(Boolean) || (img && img.alt) || '';
      if (title.length < 3) continue;
      const text = card.textContent.replace(/\s+/g, ' ');
      const price = ((text.match(/\$\s?\d[\d,]*(?:\.\d{2})?/) || [''])[0]).replace(/\s/g, '');
      const key = normPath(u.pathname);
      if (!map.has(key)) map.set(key, { key, title, url: u.origin + u.pathname, price, available: !/out of stock|sold out|notify me/i.test(text) });
    }
    return [...map.values()];
  }

  function pageResult(site, doc) {
    const items = site.parser === 'blocks' ? extractBlocks(doc, site.url) : site.cardSel ? extractCards(doc, site.url, site) : extract(doc, site.url, site);
    const pageText = (doc.title || '') + ' ' + (doc.body ? doc.body.textContent.slice(0, 3000) : '');
    if (!items.length && /just a moment|attention required|verify you are human|checking your browser/i.test(pageText)) {
      throw new Error('Shop showed a bot check (Cloudflare) instead of listings. Will retry next round.');
    }
    const empty = !items.length && EMPTY_TEXT.test(doc.body ? doc.body.textContent : '');
    // A one-page shop or an empty category is a complete picture of the shop's stock.
    return { items, complete: site.parser === 'blocks' || empty, empty, via: 'page' };
  }

  /* ---------------- change detection ---------------- */
  function processSite(site, items, complete, emptyOk, partial) {
    const now = Date.now(), m = getMeta(site.id);
    let known = getItems(site.id);
    // If a shop's reading method changed, start a fresh baseline so old entries don't trigger false alerts.
    if ((m.mode !== site.mode && (m.mode || site.mode === 'simplestore')) || (m.bv || 1) !== (site.bv || 1)) { m.baselined = false; known = {}; }
    m.mode = site.mode; m.bv = site.bv || 1;
    m.lastCheck = now;
    if (!items.length && emptyOk) {
      for (const key in known) known[key].present = false;
      setItems(site.id, known);
      Object.assign(m, { baselined: true, status: 'ok', msg: 'No GEC listings in this shop right now. Anything added will alert.', count: 0, inStock: 0 });
      setMeta(site.id, m);
      return [];
    }
    if (!items.length && partial) {
      Object.assign(m, { status: 'ok', msg: site.mode === 'forum' ? 'No matching listings among the newest threads right now.' : 'No GEC listings among the newest on the store page.' });
      setMeta(site.id, m);
      return [];
    }
    if (!items.length) {
      m.status = 'warn';
      m.msg = 'Found 0 listings. This site may need tuning or tab mode.';
      setMeta(site.id, m);
      return [];
    }
    const first = !m.baselined, events = [], seen = new Set();
    const ev = (type, it, ts) => events.push({ ts: ts || now, type, site: site.id, title: it.title, url: it.url, price: it.price || '', pid: it.pid || '' });

    for (const it of items) {
      seen.add(it.key);
      const k = known[it.key];
      if (!k) {
        known[it.key] = { ...it, firstSeen: now, lastSeen: now, present: true };
        if (!first && !it.bump) ev(it.available === false ? 'new-soldout' : 'new', it);
        // History-seeding shops: record what's already there on the first check, dated by when it was listed.
        else if (site.seedHistory) ev(it.available === false ? 'sold-prior' : 'listed', it, it.listedTs);
        continue;
      }
      if (!first) {
        if (k.available === false && it.available !== false) ev('restock', it);
        else if (k.available !== false && it.available === false) ev('soldout', it);
        else if (complete && !k.present && it.available !== false) ev('restock', it);
      }
      if (it.pid) k.pid = it.pid;
      Object.assign(k, { title: it.title || k.title, url: it.url || k.url, price: it.price || k.price, available: it.available, lastSeen: now, present: true });
    }
    // Only a complete look at a shop can say something is gone. A partial look (just the
    // newest pages, or a fallback page read) says nothing about items it didn't reach, so it
    // mustn't mark them absent; otherwise the next full look reports them as "back in stock".
    if (complete) {
      for (const key in known) {
        if (!seen.has(key) && known[key].present) {
          known[key].present = false;
          if (!first) ev('removed', known[key]);
        }
      }
    }
    setItems(site.id, known);
    Object.assign(m, {
      baselined: true, status: 'ok', msg: first ? 'Baseline saved. Alerts start next check.' : '',
      count: items.length, inStock: items.filter(i => i.available !== false).length,
    });
    setMeta(site.id, m);
    return events;
  }

  async function checkSite(site) {
    let res;
    const mb = getMeta(site.id);
    if (site.purgeOnBv && mb.baselined && (mb.bv || 1) !== (site.bv || 1)) {
      // This shop's earlier entries were unreliable, so clear them before it re-records.
      GM_setValue('history', GM_getValue('history', []).filter(h => h.site !== site.id || h.type === 'announced'));
    }
    if (site.mode === 'tab') {
      const rep = GM_getValue('tab:' + site.id, null);
      const m = getMeta(site.id);
      if (!rep || Date.now() - rep.ts > Math.max(intervalMs() * 3, 180000)) {
        m.status = 'warn'; m.msg = 'Needs its own open tab. Click the site name to open it.'; m.lastCheck = Date.now();
        setMeta(site.id, m);
        return [];
      }
      if (rep.ts === m.lastTabTs) return [];
      m.lastTabTs = rep.ts; setMeta(site.id, m);
      res = { items: rep.items, complete: false };
    } else if (site.mode === 'shopify') {
      res = await fetchShopify(site);
    } else if (site.mode === 'woo') {
      res = await fetchWoo(site);
    } else if (site.mode === 'simplestore') {
      res = await fetchSimpleStore(site);
    } else if (site.mode === 'bigcommerce') {
      res = await fetchBigCommerce(site);
    } else if (site.mode === 'ebay') {
      res = await fetchEbay(site);
    } else if (site.mode === 'forum') {
      res = await fetchForum(site);
    } else if (site.mode === 'tsa') {
      const mt = getMeta(site.id);
      const reseed = !mt.baselined || (mt.bv || 1) !== (site.bv || 1);
      const full = reseed || Date.now() - (mt.lastFull || 0) > 24 * 3600000;
      res = await fetchTsa(site, full, reseed);
      // Starting over: clear this shop's earlier entries (except Coming Soon) so the fresh fill doesn't duplicate them.
      if (reseed) GM_setValue('history', GM_getValue('history', []).filter(h => h.site !== site.id || h.type === 'announced'));
      if (full) { const m = getMeta(site.id); m.lastFull = Date.now(); setMeta(site.id, m); }
    } else {
      res = await fetchHtml(site);
    }
    const m0 = getMeta(site.id); m0.via = res.via || ''; setMeta(site.id, m0);
    const events = processSite(site, res.items, res.complete, res.empty, res.partial);
    if (res.upcoming && res.upcoming.length) events.push(...recordUpcoming(site, res.upcoming));
    return events;
  }

  function addHistory(events) {
    const h = GM_getValue('history', []);
    GM_setValue('history', events.slice().reverse().concat(h).slice(0, HISTORY_MAX));
  }

  /* ---------------- notifications ---------------- */
  function sendPush(title, message, click, opts = {}) {
    const st = Object.assign(settings(), opts);
    if (st.desktop) GM_notification({ title, text: message, onclick: () => window.open(click, '_blank') });
    if (!st.topic) return Promise.resolve(false);
    return new Promise(resolve => GM_xmlhttpRequest({
      method: 'POST', url: 'https://ntfy.sh/', timeout: 15000,
      headers: { 'Content-Type': 'application/json' },
      data: JSON.stringify(Object.assign({ topic: st.topic, title, message, click, priority: 5, tags: ['knife'] }, opts.actions ? { actions: opts.actions } : {})),
      onload: r => resolve(r.status >= 200 && r.status < 300),
      onerror: () => resolve(false), ontimeout: () => resolve(false),
    }));
  }

  // Turns change events into phone messages, one per shop.
  function buildMessages(events) {
    const st = settings();
    const want = events.filter(e => !(SITES.find(x => x.id === e.site) || {}).silent).filter(e => e.type === 'new' || (st.notifyRestock && e.type === 'restock') || (st.notifyMissed && e.type === 'new-soldout'));
    const label = e => e.type === 'new' ? 'New: ' : e.type === 'restock' ? 'Back in stock: ' : 'Listed & already sold: ';
    const bySite = {}, msgs = [];
    want.forEach(e => (bySite[e.site] = bySite[e.site] || []).push(e));
    for (const id in bySite) {
      const site = SITES.find(s => s.id === id), list = bySite[id];
      if (list.length === 1) {
        const e = list[0];
        const buy = site.buyNow && e.pid && e.type !== 'new-soldout' ? [{ action: 'view', label: 'Buy now', url: site.buyNow + e.pid, clear: true }] : undefined;
        msgs.push({ title: label(e) + e.title, message: site.name + (e.price ? ', ' + e.price : '') + (e.type === 'new-soldout' ? '\nIt sold out before the next check.' : ''), click: e.url, titles: [e.title], actions: buy });
      } else {
        const shown = list.slice(0, 15);
        const lines = shown.map(e => label(e) + e.title + (e.price ? ', ' + e.price : ''));
        if (list.length > 15) lines.push(`and ${list.length - 15} more`);
        msgs.push({ title: `${list.length} updates at ${site.name}`, message: lines.join('\n'), click: site.url, titles: shown.map(e => e.title) });
      }
    }
    return msgs;
  }

  /* ---------------- primary / backup devices ----------------
   * Primary: alerts right away and checks in on ntfy every 30 minutes.
   * Backups: show desktop notices right away, but hold phone alerts for a
   * while, then send only the ones the primary didn't. They also warn you
   * if the primary stops checking in.
   * --------------------------------------------------------------- */
  const BEAT_EVERY = 30 * 60000;   // primary check-in
  const BEAT_LATE = 70 * 60000;    // how long without a check-in counts as offline
  let pendingAlerts = [];
  const backupNum = st => st.role === 'primary' ? 0 : parseInt(String(st.role).replace(/\D/g, ''), 10) || 1;
  const deviceName = st => st.device || (st.role === 'primary' ? 'Primary' : 'Backup ' + backupNum(st));
  const statusTopic = st => st.topic + '-status';
  // Backups wait long enough for the primary's slowest shop check to come around.
  const backupWaitSec = st => backupNum(st) * (Math.max(st.intervalSec, ...SITES.filter(x => !x.silent).map(x => x.everySec || 0)) + 45);

  function ntfyPoll(topic, sinceMs) {
    return new Promise((resolve, reject) => GM_xmlhttpRequest({
      method: 'GET', timeout: 20000,
      url: `https://ntfy.sh/${encodeURIComponent(topic)}/json?poll=1&since=${Math.max(0, Math.floor(sinceMs / 1000))}`,
      onload: r => {
        if (r.status < 200 || r.status >= 300) return reject(new Error('ntfy HTTP ' + r.status));
        resolve((r.responseText || '').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } })
          .filter(m => m && m.event === 'message'));
      },
      onerror: () => reject(new Error('ntfy unreachable')), ontimeout: () => reject(new Error('ntfy timed out')),
    }));
  }

  function notify(events) {
    const st = settings();
    const msgs = buildMessages(events);
    if (!msgs.length) return;
    if (st.role === 'primary') { msgs.forEach(m => sendPush(m.title, m.message, m.click, { actions: m.actions })); return; }
    // Backup: local desktop notice now, phone alert later only if the primary didn't send it.
    if (st.desktop) msgs.forEach(m => GM_notification({ title: m.title, text: m.message, onclick: () => window.open(m.click, '_blank') }));
    const wait = backupWaitSec(st) * 1000;
    msgs.forEach(m => pendingAlerts.push({ ...m, createdAt: Date.now(), dueAt: Date.now() + wait }));
  }

  async function processPending() {
    const now = Date.now(), due = pendingAlerts.filter(p => p.dueAt <= now);
    if (!due.length) return;
    pendingAlerts = pendingAlerts.filter(p => p.dueAt > now);
    const st = settings();
    if (!st.topic) return;
    let sent = null;
    try { sent = await ntfyPoll(st.topic, Math.min(...due.map(p => p.createdAt)) - 15 * 60000); } catch { sent = null; }
    let steppedIn = false;
    for (const p of due) {
      const already = sent && p.titles.every(t => sent.some(m => (m.title || '').includes(t) || (m.message || '').includes(t)));
      if (already) continue;
      steppedIn = true;
      sendPush('[Backup] ' + p.title,
        p.message + `\n\n⚠️ Sent by ${deviceName(st)} because the primary didn't send this alert. Your primary dashboard may be offline.`,
        p.click, { desktop: false, actions: p.actions });
    }
    if (steppedIn) GM_setValue('steppedIn', now);
  }

  async function primaryHeartbeat(force) {
    const st = settings();
    if (st.role !== 'primary' || !st.topic) return;
    const last = GM_getValue('lastBeatSent', 0);
    if (!force && Date.now() - last < BEAT_EVERY) return;
    GM_setValue('lastBeatSent', Date.now());
    GM_xmlhttpRequest({ method: 'POST', url: 'https://ntfy.sh/', headers: { 'Content-Type': 'application/json' },
      data: JSON.stringify({ topic: statusTopic(st), title: deviceName(st), message: 'Primary monitor is online', priority: 1 }) });
  }

  async function backupWatchPrimary() {
    const st = settings();
    if (st.role === 'primary' || !st.topic) return;
    if (Date.now() - GM_getValue('lastHealthCheck', 0) < 5 * 60000) return;
    GM_setValue('lastHealthCheck', Date.now());
    let beats;
    try { beats = await ntfyPoll(statusTopic(st), Date.now() - 12 * 3600000); } catch { return; }
    const polled = Math.max(0, ...beats.map(m => (m.time || 0) * 1000));
    const lastBeat = Math.max(GM_getValue('lastBeatSeen', 0), polled);
    if (!lastBeat) return; // primary hasn't checked in yet, so nothing to compare against
    GM_setValue('lastBeatSeen', lastBeat);
    const downSince = GM_getValue('primaryDownAlerted', 0);
    const lateBy = BEAT_LATE + (backupNum(st) - 1) * 10 * 60000; // Backup 2 waits longer than Backup 1
    const recentMain = async () => { try { return await ntfyPoll(st.topic, lastBeat); } catch { return []; } };

    if (Date.now() - lastBeat > lateBy && downSince < lastBeat) {
      const posted = (await recentMain()).some(m => /primary monitor may be offline/i.test(m.title || ''));
      GM_setValue('primaryDownAlerted', Date.now());
      if (!posted) sendPush('⚠️ Primary monitor may be offline',
        `The primary dashboard hasn't checked in since ${fmt(lastBeat)}. ${deviceName(st)} is still watching the shops and will send alerts.`,
        'https://example.com/', { desktop: true });
    } else if (downSince && lastBeat > downSince) {
      const posted = (await recentMain()).some(m => /primary monitor is back online/i.test(m.title || '') && m.time * 1000 > downSince);
      GM_setValue('primaryDownAlerted', 0);
      if (!posted) sendPush('✅ Primary monitor is back online', `The primary dashboard checked in at ${fmt(lastBeat)}. Alerts are back to normal.`, 'https://example.com/', { desktop: true });
    }
  }

  /* ---------------- tab mode (runs on the shop's own page) ---------------- */
  async function runTabMode(site) {
    let items = [], last = -1;
    for (let i = 0; i < 20; i++) {
      await sleep(2000);
      items = extract(document, location.href);
      if (items.length && items.length === last) break;
      last = items.length;
    }
    GM_setValue('tab:' + site.id, { ts: Date.now(), items });
    const b = document.createElement('div');
    b.textContent = `GEC monitor: read ${items.length} listings. Reloads every ${fmtInterval(settings().intervalSec)}.`;
    b.style.cssText = 'position:fixed;bottom:10px;left:10px;z-index:2147483647;background:#24302f;color:#fff;font:12px system-ui,sans-serif;padding:6px 10px;border-radius:6px;opacity:.9';
    document.body.appendChild(b);
    setTimeout(() => location.reload(), intervalMs() * (1 + Math.random() * 0.15));
  }

  /* ---------------- dashboard (runs on https://example.com/) ---------------- */
  const CSS = `
    :root{--bg:#f2f4f3;--panel:#fff;--ink:#1f2a2a;--muted:#5d6b6a;--line:#d6dcdb;--steel:#3c4f4e;--brass:#9a7a2f;--new:#2c7a4b;--warn:#a86a12;--err:#b23b3b;color-scheme:light}
    @media (prefers-color-scheme:dark){:root{--bg:#161c1c;--panel:#1f2727;--ink:#e6ecea;--muted:#9aa8a6;--line:#334040;--steel:#a9bdbb;--brass:#d2b062;--new:#5cc28a;--warn:#e2a34a;--err:#e07272;color-scheme:dark}}
    *{box-sizing:border-box}
    body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
    #app{max-width:1100px;margin:0 auto;padding:24px 16px 60px}
    h1{font:600 28px/1.2 Georgia,"Iowan Old Style",serif;margin:0;letter-spacing:-.01em}
    h2{font:600 18px/1.3 Georgia,serif;margin:0 0 12px;display:flex;align-items:center;gap:12px;flex-wrap:wrap}
    .top{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap;border-bottom:2px solid var(--steel);padding-bottom:14px;margin-bottom:20px}
    .status{color:var(--muted);margin-top:4px}
    section{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:16px;margin-bottom:18px}
    .scroll{overflow-x:auto}
    table{width:100%;border-collapse:collapse}
    th,td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}
    th{font-weight:600;color:var(--muted);font-size:13px}
    tr:last-child td{border-bottom:0}
    a{color:var(--steel)} a:hover{color:var(--brass)}
    button{font:inherit;font-size:13px;padding:5px 11px;border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:5px;cursor:pointer}
    button:hover{border-color:var(--steel)} button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--brass);outline-offset:2px}
    button.primary{background:var(--steel);color:var(--panel);border-color:var(--steel)}
    button{transition:transform .08s ease,background-color .15s,border-color .15s,color .15s,box-shadow .15s;min-width:96px}
    button:not(:disabled):active{transform:scale(.94);background:var(--line);box-shadow:inset 0 2px 4px rgba(0,0,0,.18)}
    button.primary:not(:disabled):active{background:var(--brass);border-color:var(--brass)}
    button:disabled{cursor:default;opacity:.6}
    button.on{border-color:var(--steel);background:var(--bg);font-weight:600}
    button.done{border-color:var(--new);color:var(--new);background:var(--panel);opacity:1}
    button.fail{border-color:var(--err);color:var(--err);background:var(--panel);opacity:1}
    button.spin{opacity:1}
    button.spin::before{content:"";display:inline-block;width:10px;height:10px;margin-right:7px;vertical-align:-1px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:gecspin .7s linear infinite}
    @keyframes gecspin{to{transform:rotate(360deg)}}
    @keyframes gecpop{0%{transform:scale(.94)}60%{transform:scale(1.04)}100%{transform:scale(1)}}
    button.done,button.fail{animation:gecpop .25s ease-out}
    @media (prefers-reduced-motion:reduce){button,button.done,button.fail{transition:none;animation:none}button:not(:disabled):active{transform:none}}
    .act{white-space:nowrap} .act button+button{margin-left:6px}
    .b{display:inline-block;font-size:12px;font-weight:600;padding:1px 8px;border-radius:10px;border:1px solid currentColor}
    .ok{color:var(--new)} .warn{color:var(--warn)} .err{color:var(--err)} .pend{color:var(--muted)}
    .msg{color:var(--muted);font-size:12px;margin-top:3px}
    .t-new{color:var(--new)} .t-restock{color:var(--brass)} .t-soldout,.t-removed{color:var(--err)} .t-new-soldout{color:var(--muted)} .t-announced,.t-listed{color:var(--steel)} .t-sold-prior{color:var(--err)}
    .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;margin-bottom:14px}
    label{display:block;font-size:13px;color:var(--muted)}
    input[type=text],input[type=number],select{font:inherit;width:100%;margin-top:4px;padding:6px 8px;border:1px solid var(--line);border-radius:5px;background:var(--bg);color:var(--ink)}
    .check{display:flex;align-items:center;gap:8px;color:var(--ink)}
    .note{color:var(--muted);font-size:13px;margin:0 0 12px}
    .empty{color:var(--muted);padding:12px 0}
    .pager{display:flex;gap:8px;align-items:center;justify-content:center;flex-wrap:wrap;margin-top:12px}
    .pager button{min-width:0}
    a.buy{display:inline-block;margin-left:8px;padding:1px 8px;border-radius:10px;background:var(--steel);color:var(--panel);font-size:12px;font-weight:600;text-decoration:none;white-space:nowrap} a.buy:hover{background:var(--brass);color:var(--panel)}
    .pager span{color:var(--muted);font-size:13px;padding:0 6px}
    pre.diag{white-space:pre-wrap;word-break:break-word;font:12px/1.5 ui-monospace,Menlo,Consolas,monospace;background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:12px;margin:0;max-height:420px;overflow:auto}
  `;
  const LABEL = { new: 'New listing', 'new-soldout': 'Listed & sold out', restock: 'Back in stock', soldout: 'Sold out', removed: 'Sold / ended', announced: 'Coming soon', listed: 'Listed', 'sold-prior': 'Sold before tracking' };


  /* ---------------- eBay sold prices (market history) ----------------
   * Records sold GEC listings across eBay's Knives, Swords & Blades category.
   * Goes slowly on purpose: one results page at a time, at least 75 seconds
   * apart, and a fresh check every 30 minutes. Runs on the primary device only,
   * using your normal eBay login in this browser.
   * --------------------------------------------------------------------- */
  const MARKET = {
    url: 'https://www.ebay.com/sch/1401/i.html?_nkw=%28GEC%2C%22Great+Eastern%22%2CNorthfield%2CTidioute%2C%22Farm+and+Field%22%2C%22Farm+%26+Field%22%29&LH_Sold=1&LH_Complete=1&_sop=13&_ipg=240',
    keywords: /\bgec\b|great\s+eastern|northfield|tidioute|farm\s*(?:&|and|-?n-?)\s*field/i,
    refreshMin: 30, pageGapSec: 75, maxPages: 12, keep: 15000,
  };
  const getMarket = () => GM_getValue('market', { items: {}, next: 1, lastRun: 0, lastPageAt: 0 });
  const setMarket = v => GM_setValue('market', v);
  let marketBusy = false;

  function parseSold(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const out = [];
    for (const li of doc.querySelectorAll('ul.srp-results > li')) {
      const a = li.querySelector('a[href*="/itm/"]');
      if (!a) continue;
      const id = li.getAttribute('data-listingid') || ((a.getAttribute('href').match(/\/itm\/(\d+)/) || [])[1]);
      if (!id || !/^\d{9,15}$/.test(id)) continue;
      const tEl = li.querySelector('.s-card__title');
      const title = (tEl ? tEl.textContent : '').replace(/opens in a new window or tab/i, '').replace(/\s+/g, ' ').trim();
      if (!title || !MARKET.keywords.test(title)) continue;
      const pEl = li.querySelector('.s-card__price');
      const price = (pEl ? pEl.textContent : '').replace(/\s+/g, ' ').trim();
      const priceNum = parseFloat(((price.match(/[\d,]+(?:\.\d{2})?/) || ['0'])[0]).replace(/,/g, '')) || null;
      const text = li.textContent.replace(/\s+/g, ' ');
      // Read sale date and bid count from their own small elements, so neighbouring text can't run together.
      const bits = [...li.querySelectorAll('span, div')].map(e => e.textContent.replace(/\s+/g, ' ').trim()).filter(t => t.length < 40);
      const sold = ((bits.find(t => /^Sold\s+[A-Z][a-z]{2}\s+\d{1,2},\s+\d{4}/.test(t)) || '').match(/[A-Z][a-z]{2}\s+\d{1,2},\s+\d{4}/) || [''])[0];
      const bids = ((bits.find(t => /^\d+\s+bids?$/i.test(t)) || '').match(/^\d+/) || [])[0];
      out.push({ id, title, price, priceNum, offer: /best offer accepted/i.test(text), sold, soldTs: sold ? (Date.parse(sold) || 0) : 0,
        kind: bids ? `Auction, ${bids} bid${bids === '1' ? '' : 's'}` : /best offer accepted/i.test(text) ? 'Best Offer' : 'Buy It Now' });
    }
    const blocked = !out.length && /pardon our interruption|something went wrong on our end|captcha|verify you(?:'| a)re (?:a )?human/i.test(html);
    return { items: out, blocked };
  }

  // Seller names aren't on eBay's search results, only on each listing's own page. So the
  // script looks them up slowly in the background: one listing every 90 seconds, newest sales
  // first, only after the 90-day load is finished, and never while eBay is pausing searches.
  // If the Kincaid Brothers check errored in the last 5 minutes, eBay is probably limiting us,
  // so the lower-priority eBay work (sold prices, seller lookups) waits and Kincaid gets priority.
  const ebayStrained = () => {
    const m = GM_getValue('meta:ebay-kincaid', {});
    return (m.status === 'error' && Date.now() - (m.lastCheck || 0) < 5 * 60000) || (m.searchUntil && Date.now() < m.searchUntil);
  };
  let sellerBusy = false;
  async function sellerTick() {
    if (sellerBusy || marketBusy || settings().role !== 'primary' || ebayStrained()) return;
    const mk = getMarket(), now = Date.now();
    if (mk.next || (mk.backoffUntil && now < mk.backoffUntil) || now - (mk.lastSellerAt || 0) < 90000) return;
    const todo = Object.values(mk.items).filter(i => !i.seller && (i.sellerTries || 0) < 2)
      .sort((a, b) => (b.soldTs || 0) - (a.soldTs || 0) || (b.seenAt || 0) - (a.seenAt || 0))[0];
    if (!todo) return;
    sellerBusy = true;
    try {
      const r = await httpRaw('https://www.ebay.com/itm/' + todo.id);
      const m = getMarket();
      m.lastSellerAt = Date.now();
      const it = m.items[todo.id];
      if (!it) { setMarket(m); return; }
      if (!r.error && /pardon our interruption|something went wrong on our end|captcha/i.test(r.text || '') && !/x-sellercard-atf/.test(r.text || '')) {
        m.blocks = (m.blocks || 0) + 1;
        const mins = [30, 60, 120, 240][Math.min(m.blocks, 4) - 1];
        m.backoffUntil = Date.now() + mins * 60000;
        m.status = 'warn'; m.msg = `eBay is limiting requests, so sold-price updates are paused for ${mins} min.`;
        setMarket(m); return;
      }
      const doc = new DOMParser().parseFromString(r.text || '', 'text/html');
      const card = doc.querySelector('.x-sellercard-atf');
      const link = card && (card.querySelector('a[href*="/str/"], a[href*="/usr/"]') || card.querySelector('a'));
      const name = ((link && link.textContent) || (card && card.textContent) || '').replace(/\s+/g, ' ').trim().match(/^[^\s(]+/);
      if (name) it.seller = name[0];
      else it.sellerTries = (it.sellerTries || 0) + 1;
      setMarket(m);
    } catch { const m = getMarket(); const it = m.items[todo.id]; if (it) it.sellerTries = (it.sellerTries || 0) + 1; m.lastSellerAt = Date.now(); setMarket(m); }
    finally { sellerBusy = false; }
  }

  async function marketTick(force) {
    if (marketBusy || settings().role !== 'primary' || (!force && ebayStrained())) return;
    const mk = getMarket(), now = Date.now();
    if (!force && mk.backoffUntil && now < mk.backoffUntil) return;
    let page = null;
    if (mk.next && (force || now - (mk.lastPageAt || 0) >= MARKET.pageGapSec * 1000)) page = mk.next;
    else if (!mk.next && (force || now - (mk.lastRun || 0) >= MARKET.refreshMin * 60000)) page = 1;
    if (!page) return;
    marketBusy = true;
    try {
      const r = await httpRaw(MARKET.url + (page > 1 ? '&_pgn=' + page : ''));
      const m = getMarket();
      m.lastPageAt = Date.now();
      if (page === 1) m.lastRun = Date.now();
      const res = parseSold(r.text || '');
      if (res.blocked) {
        m.blocks = (m.blocks || 0) + 1;
        const mins = [30, 60, 120, 240][Math.min(m.blocks, 4) - 1];
        m.backoffUntil = Date.now() + mins * 60000;
        m.status = 'warn'; m.msg = `eBay is limiting searches, so sold-price updates are paused for ${mins} min.`;
        setMarket(m); return;
      }
      if (r.error || r.status >= 400) {
        m.backoffUntil = Date.now() + 10 * 60000;
        m.status = 'error'; m.msg = (r.error || 'eBay returned HTTP ' + r.status) + '. Trying again in 10 min.';
        setMarket(m); return;
      }
      m.blocks = 0;
      let fresh = 0;
      for (const it of res.items) if (!m.items[it.id]) { m.items[it.id] = { ...it, seenAt: Date.now() }; fresh++; }
      const initial = !m.backfilled;
      // First run: walk back through every page. Later runs: keep going only while every sale on a page is new.
      const stop = !res.items.length || page >= MARKET.maxPages || (initial ? fresh === 0 : fresh < res.items.length);
      if (stop) { m.next = null; m.backfilled = true; } else m.next = page + 1;
      const ids = Object.keys(m.items);
      if (ids.length > MARKET.keep) ids.sort((a, b) => (m.items[b].soldTs || 0) - (m.items[a].soldTs || 0)).slice(MARKET.keep).forEach(id => delete m.items[id]);
      m.status = 'ok';
      m.msg = `${fresh} new sale${fresh === 1 ? '' : 's'} on the last update.` + (m.next ? ` Loading older sales, page ${m.next} next.` : '');
      setMarket(m);
    } catch (e) {
      const m = getMarket(); m.status = 'error'; m.msg = e.message; m.backoffUntil = Date.now() + 10 * 60000; setMarket(m);
    } finally { marketBusy = false; }
  }

  /* ---------------- diagnostics ---------------- */
  async function diagnose(site) {
    const L = [];
    const m = getMeta(site.id);
    L.push(`Shop: ${site.name}`, `Mode: ${site.mode}${site.parser ? ' / ' + site.parser : ''}`, `URL: ${site.url}`,
      `Script version: ${GM_info.script.version}`, `Dashboard status: ${m.status || 'none'}${m.msg ? ' – ' + m.msg : ''}`,
      `Listings last seen: ${m.count ?? 'none'}`, '');
    const probe = async (label, url, hdrs) => {
      const r = await httpRaw(url, hdrs);
      L.push(`[${label}] ${url}`, `  HTTP: ${r.status || r.error}${r.finalUrl && r.finalUrl !== url ? '  (redirected to ' + r.finalUrl + ')' : ''}`, `  Size: ${r.text.length} chars`);
      if (/just a moment|cf-chl|captcha|access denied|attention required|are you a robot/i.test(r.text)) L.push('  Looks like a bot-protection page');
      return r;
    };
    try {
      if (site.mode === 'tab') {
        const rep = GM_getValue('tab:' + site.id, null);
        L.push(rep ? `Tab report: ${rep.items.length} listings, ${Math.round((Date.now() - rep.ts) / 1000)} sec ago` : 'Tab report: none yet (is the shop tab open?)');
        if (rep) rep.items.slice(0, 5).forEach(i => L.push('  - ' + i.title + ' ' + (i.price || '')));
      }
      if (site.mode === 'shopify') {
        const r = await probe('product feed', site.url.split('?')[0].replace(/\/+$/, '') + '/products.json?limit=5');
        try { const j = JSON.parse(r.text); L.push(`  Products in sample: ${(j.products || []).length}`); (j.products || []).forEach(p => L.push('  - ' + p.title)); }
        catch { L.push('  Not valid JSON. Start: ' + r.text.slice(0, 200).replace(/\s+/g, ' ')); }
      }
      if (site.mode === 'woo') {
        const api = new URL(site.url).origin + '/wp-json/wc/store/v1/products';
        const b = await probe('brand list', api + '/brands?per_page=100');
        try { const j = JSON.parse(b.text); L.push(`  Brands: ${Array.isArray(j) ? j.length : 'not a list'}`); if (Array.isArray(j)) { const g = j.find(x => /great/i.test(x.slug || '')); L.push('  GEC brand: ' + (g ? `${g.slug} (id ${g.id}, ${g.count ?? '?'} products)` : 'not found')); } }
        catch { L.push('  Not valid JSON. Start: ' + b.text.slice(0, 200).replace(/\s+/g, ' ')); }
        const f = await probe('product search', api + '?search=great%20eastern&per_page=5&orderby=date&order=desc');
        try { const j = JSON.parse(f.text); L.push(`  Results: ${Array.isArray(j) ? j.length : 'not a list'}`); if (Array.isArray(j)) j.forEach(p => L.push('  - ' + decode(p.name) + (p.is_in_stock === false ? ' (out of stock)' : ''))); }
        catch { L.push('  Not valid JSON. Start: ' + f.text.slice(0, 200).replace(/\s+/g, ' ')); }
      }
      if (site.mode === 'simplestore') {
        const r = await probe('product feed', site.feed + '&per_page=10&page=1');
        try { const j = JSON.parse(r.text); L.push(`  Total in category: ${j.total_count ?? '?'}`); (j.products || []).forEach(p => L.push(`  - ${decode(p.name)} | ${(p.price || {}).display || ''} | ${p.in_stock ? 'in stock' : 'sold out'} | added ${p.created_at || '?'}`)); }
        catch { L.push('  Not valid JSON. Start: ' + r.text.slice(0, 200).replace(/\s+/g, ' ')); }
      }
      if (site.mode === 'bigcommerce') {
        try { const r = await fetchBigCommerce(site); L.push(`[store API] read via: ${r.via}${r.via === 'page' ? ' (API not usable, so the page was read instead)' : ''}`, `  Listings: ${r.items.length}, in stock: ${r.items.filter(i => i.available !== false).length}`); r.items.slice(0, 5).forEach(i => L.push(`  - ${i.title} | ${i.price} | ${i.available === false ? 'sold out' : 'in stock'}`)); }
        catch (e) { L.push('[store API] error: ' + e.message); }
      }
      if (site.mode === 'tsa') {
        try { const r = await fetchTsa(site, false, false); L.push(`[TSA newest pages] listings: ${r.items.length}, in stock: ${r.items.filter(i => i.available).length}, coming soon: ${r.upcoming.length}`);
          r.items.slice(0, 5).forEach(i => L.push(`  - ${i.title} | ${i.price} | ${i.available ? 'in stock' : 'sold out'}`));
          r.upcoming.slice(0, 5).forEach(u => L.push(`  - (coming soon) ${u.title} | ${u.price} | live ${u.liveTs ? fmt(u.liveTs) : '?'}`)); }
        catch (e) { L.push('[TSA newest pages] error: ' + e.message); }
      }
      if (site.mode === 'ebay') {
        try { const r = await fetchEbay(site); L.push(`[eBay search] matching listings: ${r.items.length}`); r.items.slice(0, 8).forEach(i => L.push(`  - ${i.title} | ${i.price}`)); }
        catch (e) { L.push('[eBay search] error: ' + e.message); }
      }
      if (site.mode === 'forum') {
        try { const r = await fetchForum(site); L.push(`[forum feed] matching threads: ${r.items.length}`); r.items.slice(0, 8).forEach(i => L.push(`  - ${i.title} | ${i.price || 'no price'} | ${i.available ? 'for sale' : 'sold'}`)); }
        catch (e) { L.push('[forum feed] error: ' + e.message); }
      }
      if (!['shopify', 'simplestore', 'ebay', 'tsa', 'forum'].includes(site.mode)) {
        const r = await probe(site.headers ? 'product grid' : 'page', site.url, site.headers);
        const doc = new DOMParser().parseFromString(r.text, 'text/html');
        const items = site.parser === 'blocks' ? extractBlocks(doc, site.url) : site.cardSel ? extractCards(doc, site.url, site) : extract(doc, site.url, site);
        L.push(`  Page title: ${(doc.title || '').trim()}`, `  Links on page: ${doc.querySelectorAll('a[href]').length}`,
          `  Prices on page: ${(r.text.match(/\$\s?\d[\d,]*\.\d{2}/g) || []).length}`,
          `  Listings the reader found: ${items.length}`, `  "Empty shop" message found: ${EMPTY_TEXT.test(doc.body ? doc.body.textContent : '') ? 'yes' : 'no'}`);
        items.slice(0, 8).forEach(i => L.push(`  - ${i.title} | ${i.price || 'no price'} | ${i.available === false ? 'sold out' : 'in stock'}`));
        const sel = SELECTORS.map(x => `${x}: ${doc.querySelectorAll(x).length}`).filter(x => !x.endsWith(': 0'));
        L.push('  Matching selectors: ' + (sel.join(', ') || 'none'));
        const body = (doc.body ? doc.body.textContent : '').replace(/\s+/g, ' ').trim();
        const at = body.search(/\$\s?\d/);
        L.push('  Text near first price: ' + (at >= 0 ? body.slice(Math.max(0, at - 250), at + 150) : 'no prices found'));
      }
    } catch (e) { L.push('Diagnosis error: ' + e.message); }
    return L.join('\n');
  }

  function startDashboard() {
    const tabId = Math.random().toString(36).slice(2);
    let busy = false, progress = '', openSite = null, histFilter = 'all', histType = 'all', settingsOpen = false, isLeader = false;
    let checking = null, draft = null, scrollToItems = false, diag = null;
    const bgBusy = {};
    const mkFilter = { q: '', min: 0, max: 0, offers: false };
    const PER_PAGE = 20;
    // Buy now: only for shops set up for it, only for items that are in stock right now.
    const buyLink = h => {
      const site = SITES.find(x => x.id === h.site);
      if (!site || !site.buyNow || !h.pid) return '';
      const cur = Object.values(getItems(h.site)).find(i => i.pid === h.pid);
      if (!cur || cur.available === false) return '';
      return ` <a class="buy" href="${esc(site.buyNow + h.pid)}" target="_blank" rel="noopener">Buy now</a>`;
    };
    let histPage = 1, mkPage = 1, scrollToSection = null;
    const hf = { q: '', min: 0, max: 0, sort: 'new' };   // History filters
    let mkSort = 'new';
    const priceOf = str => { const m = String(str || '').match(/[\d,]+(?:\.\d{2})?/); return m ? parseFloat(m[0].replace(/,/g, '')) || 0 : 0; };
    const sortOpts = cur => [['new', 'Newest first'], ['old', 'Oldest first'], ['low', 'Price: low to high'], ['high', 'Price: high to low']]
      .map(([v, l]) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${l}</option>`).join('');
    const statsLine = (n, prices, extra) => {
      const p = prices.filter(x => x > 0).sort((a, b) => a - b);
      const money = x => '$' + x.toFixed(2);
      const med = p.length ? (p.length % 2 ? p[(p.length - 1) / 2] : (p[p.length / 2 - 1] + p[p.length / 2]) / 2) : null;
      return `<p class="note"><strong>${n}</strong> item${n === 1 ? '' : 's'}${p.length ? ` · median ${money(med)} · low ${money(p[0])} · high ${money(p[p.length - 1])}` : ''}${extra || ''}</p>`;
    };
    function pager(key, page, pages, total) {
      if (pages <= 1) return '';
      const b = (to, label, off) => `<button data-pg="${key}" data-to="${to}"${off ? ' disabled' : ''}>${label}</button>`;
      return `<div class="pager">${b(1, '« First', page <= 1)}${b(page - 1, '‹ Prev', page <= 1)}
        <span>Page ${page} of ${pages} · ${total} items</span>${b(page + 1, 'Next ›', page >= pages)}${b(pages, 'Last »', page >= pages)}</div>`;
    }
    const flashes = {};
    function flash(key, text, cls = 'done', ms = 2200) {
      flashes[key] = { text, cls, until: Date.now() + ms };
      render();
      setTimeout(() => { if (flashes[key] && flashes[key].until <= Date.now()) { delete flashes[key]; if (!busy) render(); } }, ms + 30);
    }
    function btn(key, label, attrs = '', cls = '') {
      const f = flashes[key];
      return `<button ${attrs} class="${f ? f.cls : cls}"${f && f.cls === 'spin' ? ' disabled' : ''}>${esc(f ? f.text : label)}</button>`;
    }
    function readForm() {
      return {
        topic: document.getElementById('s-topic').value.trim(),
        intervalSec: Math.max(MIN_INTERVAL_SEC, parseInt(document.getElementById('s-int').value, 10) || 60),
        desktop: document.getElementById('s-desk').checked,
        notifyRestock: document.getElementById('s-rest').checked,
        notifyMissed: document.getElementById('s-miss').checked,
        role: document.getElementById('s-role').value,
        device: document.getElementById('s-dev').value.trim(),
      };
    }

    // Rebuild the page head first, then set the title, so the title isn't wiped out.
    document.head.innerHTML = '<meta name="viewport" content="width=device-width, initial-scale=1">';
    document.title = 'Northwoods Boys';
    // Tab icon: crossed ebony slipjoint knives on a brass badge.
    const icon = document.createElement('link');
    icon.rel = 'icon';
    icon.href = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><g id="bl"><path d="M15.2 14.9 L25 14.9 Q28.5 15.1 30.3 16 Q24 17.6 15.2 17.3 Z" fill="#d6dde0" stroke="#1d2b28" stroke-width="0.3"/><path d="M16.2 16.45 Q22 16.7 28.7 16" fill="none" stroke="#97a2a6" stroke-width="0.3"/><path d="M17.3 15.35 L18.7 15.35" fill="none" stroke="#7f898d" stroke-width="0.4" stroke-linecap="round"/></g><g id="k"><rect x="1.6" y="14.6" width="13.6" height="3" rx="1.5" fill="#2a2320" stroke="#0e0b0a" stroke-width="0.3"/><path d="M4 15.4 Q8 15.1 12 15.5" fill="none" stroke="#4a3f39" stroke-width="0.3"/><path d="M4 16.8 Q8 17.1 12 16.7" fill="none" stroke="#4a3f39" stroke-width="0.3"/><ellipse cx="8.2" cy="16.1" rx="0.9" ry="0.45" fill="#d9b85c"/><rect x="12.8" y="14.6" width="2.4" height="3" fill="#d9b85c" stroke="#0e0b0a" stroke-width="0.3"/><path d="M1.6 16.1 a1.5 1.5 0 0 1 1.5 -1.5 h0.9 v3 h-0.9 a1.5 1.5 0 0 1 -1.5 -1.5 Z" fill="#d9b85c" stroke="#0e0b0a" stroke-width="0.3"/><circle cx="14" cy="16.1" r="0.35" fill="#6b5420"/><circle cx="3.2" cy="16.1" r="0.35" fill="#6b5420"/><use href="#bl"/></g></defs><rect width="32" height="32" rx="7" fill="#b08d3c"/><use href="#k" transform="rotate(-45 16 16)"/><use href="#k" transform="translate(32 0) scale(-1 1) rotate(-45 16 16)"/></svg>');
    document.head.appendChild(icon);
    const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
    document.body.innerHTML = '<div id="app"></div><div id="nwb-watermark" aria-hidden="true"></div>';
    // See-through photo over the whole dashboard; clicks pass straight through it.
    // The photo is picked in Settings, shrunk on this device, and saved in this browser only.
    function applyWatermark() {
      const wm = GM_getValue('watermark', null), el = document.getElementById('nwb-watermark');
      Object.assign(el.style, {
        position: 'fixed', inset: '0', zIndex: '9999', pointerEvents: 'none',
        backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat',
        backgroundImage: wm && wm.img ? `url("${wm.img}")` : 'none',
        opacity: String(wm && wm.opacity != null ? wm.opacity : 0.12),
      });
    }
    applyWatermark();
    function shrinkPhoto(file) {
      return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file), img = new Image();
        img.onload = () => {
          const k = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
          const c = document.createElement('canvas');
          c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          URL.revokeObjectURL(url);
          resolve(c.toDataURL('image/jpeg', 0.7));
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('This browser can\'t open that photo. Try a JPG or PNG.')); };
        img.src = url;
      });
    }
    document.addEventListener('change', async e => {
      if (e.target.id !== 's-wm' || !e.target.files || !e.target.files[0]) return;
      const msg = document.getElementById('s-wm-msg');
      try {
        if (msg) msg.textContent = 'Converting…';
        const img = await shrinkPhoto(e.target.files[0]);
        const old = GM_getValue('watermark', null);
        GM_setValue('watermark', { img, opacity: old && old.opacity != null ? old.opacity : 0.12 });
        applyWatermark();
        if (msg) msg.textContent = 'Watermark set ✓';
      } catch (err) { if (msg) msg.textContent = err.message; }
    });
    document.addEventListener('input', e => {
      if (e.target.id !== 's-wmop') return;
      const wm = GM_getValue('watermark', null) || {};
      wm.opacity = Number(e.target.value) / 100;
      GM_setValue('watermark', wm); applyWatermark();
    });
    const app = document.getElementById('app');

    function takeLock() {
      const l = GM_getValue('lock', null);
      if (!l || l.id === tabId || Date.now() - l.ts > 30000) { GM_setValue('lock', { id: tabId, ts: Date.now() }); return true; }
      return false;
    }

    async function runCycle(only, manual) {
      if (busy) return;
      busy = true;
      checking = only || 'all';
      // Shops with their own slower schedule (everySec) are skipped until they're due.
      const list = only ? SITES.filter(s => s.id === only)
        : SITES.filter(s => {
            const m = getMeta(s.id);
            if (m.backoffUntil && Date.now() < m.backoffUntil) return false;
            // Slower shops get a little randomness so checks don't land like clockwork.
            return !s.everySec || Date.now() - (m.lastCheck || 0) >= s.everySec * 1000 * (0.85 + Math.random() * 0.3);
          });
      if (!only) GM_setValue('lastCycle', Date.now());
      progress = only ? `Checking ${list[0].name}` : `Checking all ${list.length} shops`;
      render();
      // All shops at once: each shop still gets just one request per round.
      // History-only shops (like TSA's daily full pass, which takes a few minutes) run in the
      // background so they never hold up checks on the shops that send alerts.
      if (!only) list.filter(s => s.silent).forEach(s => {
        if (bgBusy[s.id]) return;
        bgBusy[s.id] = true;
        checkSite(s).then(ev => { if (ev.length) addHistory(ev); })
          .catch(e => { const m = getMeta(s.id); m.lastCheck = Date.now(); m.status = 'error'; m.msg = e.message; setMeta(s.id, m); })
          .finally(() => { bgBusy[s.id] = false; });
      });
      const results = await Promise.all(list.filter(s => only || !s.silent).map(async s => {
        try { return await checkSite(s); }
        catch (e) {
          // Brief hiccups (a dropped request, a momentary error) usually clear within seconds,
          // so try once more after 10 seconds before reporting an error.
          if (!e.noRetry) {
            await sleep(10000);
            try { return await checkSite(s); } catch (e2) { e = e2; }
          }
          const m = getMeta(s.id); m.lastCheck = Date.now(); m.status = 'error'; m.msg = e.message; setMeta(s.id, m); return [];
        }
      }));
      const all = results.flat();
      busy = false; progress = ''; checking = null;
      if (all.length) { addHistory(all); notify(all); }
      const failed = list.filter(s => getMeta(s.id).status === 'error').length;
      if (manual) {
        const key = only ? 'check:' + only : 'checkall';
        if (failed && only) flash(key, 'Error', 'fail');
        else flash(key, all.length ? `${all.length} update${all.length > 1 ? 's' : ''} found` : (failed ? `Done, ${failed} with errors` : 'Up to date ✓'), failed ? 'fail' : 'done');
      } else render();
    }

    function render() {
      if (settingsOpen && document.getElementById('s-topic')) draft = readForm();
      const focusId = document.activeElement && document.activeElement.id;
      let caret = null; try { caret = document.activeElement.selectionStart; } catch {}
      const st = settings();
      const sv = draft || st;
      const next = GM_getValue('lastCycle', 0) + st.intervalSec * 1000;
      const status = busy ? progress
        : GM_getValue('paused', false) ? 'Paused. No automatic checks are running. Press Resume to start again (Check now still works).'
        : !isLeader ? 'Another dashboard tab is running the checks. This one is view-only.'
        : roleNote(st) + `Checks all shops every ${fmtInterval(st.intervalSec)}. Next check ${next <= Date.now() ? 'shortly' : 'at ' + new Date(next).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}.` + (st.topic ? '' : ' Phone alerts are off until you add an ntfy topic in Settings.');

      const rows = SITES.map(s => {
        const m = getMeta(s.id);
        const badge = { ok: '<span class="b ok">Working</span>', warn: '<span class="b warn">Needs attention</span>', error: '<span class="b err">Error</span>' }[m.status] || '<span class="b pend">Not checked yet</span>';
        return `<tr><td><a href="${esc(s.page || s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a></td><td>${s.mode}${m.via && m.via !== s.mode ? `<div class="msg">via ${esc(m.via)}</div>` : ''}</td>
          <td>${m.count ?? '–'}</td><td>${m.inStock ?? '–'}</td><td>${m.lastCheck ? ago(m.lastCheck) : '–'}</td>
          <td>${badge}${m.msg ? `<div class="msg">${esc(m.msg)}</div>` : ''}</td>
          <td class="act">${(checking === s.id || checking === 'all')
            ? '<button class="spin" disabled>Checking…</button>'
            : btn('check:' + s.id, 'Check now', `data-check="${s.id}"${busy || !isLeader ? ' disabled' : ''}`)}<button data-items="${s.id}" aria-pressed="${openSite === s.id}" class="${openSite === s.id ? 'on' : ''}">${openSite === s.id ? 'Hide listings' : 'View listings'}</button>${diag && diag.site === s.id && !diag.text ? '<button class="spin" disabled>Testing…</button>' : `<button data-diag="${s.id}" class="${diag && diag.site === s.id ? 'on' : ''}">Diagnose</button>`}</td></tr>`;
      }).join('');

      let itemsHtml = '';
      if (diag && diag.text) {
        const s = SITES.find(x => x.id === diag.site);
        itemsHtml += `<section id="diag-panel"><h2>Diagnosis: ${esc(s.name)} ${btn('copy', 'Copy report', 'data-copy', 'primary')} <button data-closediag>Close</button></h2>
          <p class="note">Copy this report and paste it to Claude to get this shop fixed.</p><pre class="diag">${esc(diag.text)}</pre></section>`;
      }
      if (openSite) {
        const s = SITES.find(x => x.id === openSite);
        const list = Object.values(getItems(openSite)).sort((a, b) => b.firstSeen - a.firstSeen);
        itemsHtml = `<section id="items-panel"><h2>${esc(s.name)}: ${list.length} known listings <button data-close>Close</button></h2>
          ${list.length ? `<div class="scroll"><table><thead><tr><th>Listing</th><th>Price</th><th>Stock</th><th>First seen</th><th>On page now</th></tr></thead><tbody>
          ${list.map(i => `<tr><td><a href="${esc(i.url)}" target="_blank" rel="noopener">${esc(i.title)}</a></td><td>${esc(i.price)}</td>
            <td>${i.available === false ? '<span class="err">Sold out</span>' : 'In stock'}</td><td>${fmt(i.firstSeen)}</td><td>${i.present ? 'Yes' : 'No'}</td></tr>`).join('')}
          </tbody></table></div>` : '<p class="empty">No listings recorded for this site yet.</p>'}</section>`;
      }

      // History: "Available" = new listings and restocks; "Sold" = sell-outs, listings that
      // disappeared from a full feed, and listings that sold before the next check.
      // A shop selling the same knife again at the same price is shown only once.
      const AVAIL = ['new', 'restock', 'announced', 'listed'], SOLD = ['soldout', 'removed', 'new-soldout', 'sold-prior'];
      const seenSold = new Set();
      const hist = GM_getValue('history', []).filter(h => {
        if (histFilter !== 'all' && h.site !== histFilter) return false;
        if (!matchesQuery(h.title, hf.q)) return false;
        if (hf.min && priceOf(h.price) < hf.min) return false;
        if (hf.max && priceOf(h.price) > hf.max) return false;
        const sold = SOLD.includes(h.type);
        if (histType === 'available' ? !AVAIL.includes(h.type) : histType === 'sold' ? !sold : !(sold || AVAIL.includes(h.type))) return false;
        if (sold) {
          const k = h.site + '|' + String(h.title).toLowerCase() + '|' + (h.price || '');
          if (seenSold.has(k)) return false;
          seenSold.add(k);
        }
        return true;
      });
      if (hf.sort === 'new') hist.sort((a, b) => b.ts - a.ts);
      else if (hf.sort === 'old') hist.sort((a, b) => a.ts - b.ts);
      else if (hf.sort === 'low') hist.sort((a, b) => priceOf(a.price) - priceOf(b.price));
      else if (hf.sort === 'high') hist.sort((a, b) => priceOf(b.price) - priceOf(a.price));
      const histPages = Math.max(1, Math.ceil(hist.length / PER_PAGE));
      histPage = Math.min(Math.max(1, histPage), histPages);
      const histShown = hist.slice((histPage - 1) * PER_PAGE, histPage * PER_PAGE);
      const histHtml = hist.length ? `<div class="scroll"><table><thead><tr><th>When</th><th>Change</th><th>Site</th><th>Listing</th><th>Price</th></tr></thead><tbody>
        ${histShown.map(h => `<tr><td>${fmt(h.ts)}</td><td class="t-${h.type}">${LABEL[h.type] || h.type}</td><td>${esc((SITES.find(s => s.id === h.site) || {}).name || h.site)}</td>
          <td><a href="${esc(h.url)}" target="_blank" rel="noopener">${esc(h.title)}</a></td><td>${esc(h.price)}</td></tr>`).join('')}
        </tbody></table></div>${pager('hist', histPage, histPages, hist.length)}` : '<p class="empty">Nothing here yet. The first check records what each shop has now; new listings, restocks, and sales after that show up here.</p>';

      const settingsHtml = settingsOpen ? `<section><h2>Settings</h2>
        <div class="grid">
          <label>ntfy topic for phone alerts<input type="text" id="s-topic" value="${esc(sv.topic)}" placeholder="e.g. gec-alerts-7kq29x"></label>
          <label>Check every (seconds, ${MIN_INTERVAL_SEC} minimum)<input type="number" id="s-int" min="${MIN_INTERVAL_SEC}" step="5" value="${sv.intervalSec}"></label>
          <label class="check"><input type="checkbox" id="s-desk" ${sv.desktop ? 'checked' : ''}> Also show desktop notifications</label>
          <label class="check"><input type="checkbox" id="s-rest" ${sv.notifyRestock ? 'checked' : ''}> Alert me when items come back in stock</label>
          <label class="check"><input type="checkbox" id="s-miss" ${sv.notifyMissed !== false ? 'checked' : ''}> Alert me about new listings that sold out before the next check</label>
          <label>This device's role<select id="s-role">${['primary', 'backup1', 'backup2', 'backup3'].map(r => `<option value="${r}" ${sv.role === r ? 'selected' : ''}>${r === 'primary' ? 'Primary (alerts right away)' : 'Backup ' + r.slice(-1) + ' (steps in if primary misses)'}</option>`).join('')}</select></label>
          <label>Device name (shown in backup alerts)<input type="text" id="s-dev" value="${esc(sv.device)}" placeholder="e.g. Office desktop"></label>
          <label>Watermark photo (stays on this device)<input type="file" id="s-wm" accept="image/*"><span id="s-wm-msg" class="muted">${(GM_getValue('watermark', null) || {}).img ? 'A photo is set.' : 'No photo set.'}</span></label>
          <label>Watermark strength<input type="range" id="s-wmop" min="3" max="40" step="1" value="${Math.round(((GM_getValue('watermark', null) || {}).opacity ?? 0.12) * 100)}"></label>
        </div>
        <p><button data-wmremove>Remove watermark</button></p>
        <button class="primary" data-save>Save settings</button> ${btn('test', 'Send test alert', 'data-test')} <button data-cancel>Cancel</button></section>` : '';


      const mk = getMarket(), q = mkFilter.q.trim().toLowerCase();
      const mkRows = Object.values(mk.items).filter(i =>
        matchesQuery(i.title + ' ' + (i.seller || ''), q) && (mkFilter.offers || !i.offer) &&
        (!mkFilter.min || (i.priceNum || 0) >= mkFilter.min) && (!mkFilter.max || (i.priceNum || 0) <= mkFilter.max))
        .sort((a, b) => (b.soldTs || 0) - (a.soldTs || 0) || (b.seenAt || 0) - (a.seenAt || 0));
      if (mkSort === 'old') mkRows.reverse();
      else if (mkSort === 'low') mkRows.sort((a, b) => (a.priceNum || 0) - (b.priceNum || 0));
      else if (mkSort === 'high') mkRows.sort((a, b) => (b.priceNum || 0) - (a.priceNum || 0));
      const real = mkRows.filter(i => !i.offer && i.priceNum).map(i => i.priceNum).sort((a, b) => a - b);
      const med = real.length ? (real.length % 2 ? real[(real.length - 1) / 2] : (real[real.length / 2 - 1] + real[real.length / 2]) / 2) : null;
      const money = n => '$' + n.toFixed(2);
      const mkStatus = settings().role !== 'primary' ? 'Sold prices are collected by the primary device only.'
        : !mk.lastRun ? 'Starting soon. The first run loads the last 90 days slowly, one page every ~75 seconds.'
        : `Updated ${ago(mk.lastRun)}. ${mk.msg || ''}${mk.backoffUntil && Date.now() < mk.backoffUntil ? ' Paused until ' + new Date(mk.backoffUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + '.' : ''}`;
      const mkPages = Math.max(1, Math.ceil(mkRows.length / PER_PAGE));
      mkPage = Math.min(Math.max(1, mkPage), mkPages);
      const mkShown = mkRows.slice((mkPage - 1) * PER_PAGE, mkPage * PER_PAGE);
      const marketHtml = `<section id="mk-section"><h2>eBay sold prices
          ${marketBusy ? '<button class="spin" disabled>Updating…</button>' : btn('mkrefresh', 'Update now', `data-mkrefresh${settings().role !== 'primary' ? ' disabled' : ''}`)}</h2>
        <p class="note">${esc(mkStatus)} Category: Knives, Swords &amp; Blades.</p>
        <div class="grid">
          <label>Search titles or sellers<input type="text" id="mk-q" value="${esc(mkFilter.q)}" placeholder="e.g. 73 Bullet, Tidioute"></label>
          <label>Min price<input type="number" id="mk-min" min="0" value="${mkFilter.min || ''}"></label>
          <label>Max price<input type="number" id="mk-max" min="0" value="${mkFilter.max || ''}"></label>
          <label>Sort<select id="mk-sort">${sortOpts(mkSort)}</select></label>
          <label class="check"><input type="checkbox" id="mk-offers" ${mkFilter.offers ? 'checked' : ''}> Include accepted Best Offers (real price unknown)</label>
        </div>
        <p class="note"><strong>${mkRows.length}</strong> sale${mkRows.length === 1 ? '' : 's'}${real.length ? ` · median ${money(med)} · low ${money(real[0])} · high ${money(real[real.length - 1])}` : ''}${mkFilter.offers ? ' (stats exclude accepted offers)' : ''}</p>
        ${mkRows.length ? `<div class="scroll"><table><thead><tr><th>Sold</th><th>Listing</th><th>Price</th><th>Type</th><th>Seller</th></tr></thead><tbody>
          ${mkShown.map(i => `<tr><td>${esc(i.sold || fmt(i.seenAt))}</td><td><a href="https://www.ebay.com/itm/${i.id}" target="_blank" rel="noopener">${esc(i.title)}</a></td>
            <td>${i.offer ? `<span class="t-soldout">Offer accepted</span><div class="msg">asked ${esc(i.price)}</div>` : esc(i.price)}</td><td>${esc(i.kind)}</td><td>${i.seller ? `<a href="https://www.ebay.com/usr/${encodeURIComponent(i.seller)}" target="_blank" rel="noopener">${esc(i.seller)}</a>` : (i.sellerTries >= 2 ? '<span class="msg">not found</span>' : '<span class="msg">looking up…</span>')}</td></tr>`).join('')}
        </tbody></table></div>${pager('mk', mkPage, mkPages, mkRows.length)}` : '<p class="empty">No sold listings recorded yet.</p>'}
      </section>`;
      // Keep your place while redrawing: remember which section is at the top of the screen and
      // where it sits, then put it back in the same spot after the page is rebuilt.
      const blocks = [...app.children];
      const anchorIdx = blocks.findIndex(el => el.getBoundingClientRect().bottom > 0);
      const anchorTop = anchorIdx >= 0 ? blocks[anchorIdx].getBoundingClientRect().top : 0;
      const keepHeight = app.offsetHeight;
      app.style.minHeight = keepHeight + 'px'; // stop the page briefly collapsing mid-redraw
      app.innerHTML = `
        <div class="top"><div><h1>Northwoods Boys</h1><div class="status">${esc(status)}</div></div>
          <div class="act">${checking === 'all' ? '<button class="primary spin" disabled>Checking…</button>' : btn('checkall', 'Check all now', `data-checkall${busy || !isLeader ? ' disabled' : ''}`, 'primary')}${btn('pause', GM_getValue('paused', false) ? 'Resume' : 'Pause', `data-pause aria-pressed="${GM_getValue('paused', false)}"`, GM_getValue('paused', false) ? 'on' : '')}${btn('settings', settingsOpen ? 'Close settings' : 'Settings', `data-settings aria-pressed="${settingsOpen}"`, settingsOpen ? 'on' : '')}</div></div>
        ${settingsHtml}
        <section><h2>Shops</h2><div class="scroll"><table><thead><tr><th>Shop</th><th>Mode</th><th>Listings</th><th>In stock</th><th>Last check</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></section>
        ${itemsHtml}
        <section id="hist-section"><h2>History
          <select id="h-type" style="width:auto;margin:0"><option value="all" ${histType === 'all' ? 'selected' : ''}>Available &amp; sold</option><option value="available" ${histType === 'available' ? 'selected' : ''}>Available</option><option value="sold" ${histType === 'sold' ? 'selected' : ''}>Sold</option></select>
          <select id="h-filter" style="width:auto;margin:0"><option value="all">All shops</option>${SITES.map(s => `<option value="${s.id}" ${histFilter === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
          ${btn('clearhist', 'Clear history', 'data-clearhist')}</h2>
        <div class="grid">
          <label>Search titles<input type="text" id="h-q" value="${esc(hf.q)}" placeholder="e.g. 73 Bullet"></label>
          <label>Min price<input type="number" id="h-min" min="0" value="${hf.min || ''}"></label>
          <label>Max price<input type="number" id="h-max" min="0" value="${hf.max || ''}"></label>
          <label>Sort<select id="h-sort">${sortOpts(hf.sort)}</select></label>
        </div>
        ${hist.length ? statsLine(hist.length, hist.map(h => priceOf(h.price))) : ''}${histHtml}</section>
        ${marketHtml}`;
      app.style.minHeight = '';
      if (anchorIdx >= 0 && !scrollToSection && !scrollToItems) {
        const again = app.children[anchorIdx];
        if (again) { const shift = again.getBoundingClientRect().top - anchorTop; if (Math.abs(shift) > 0.5) window.scrollBy(0, shift); }
      }
      if (focusId) { const el = document.getElementById(focusId); if (el) { el.focus({ preventScroll: true }); if (caret != null) { try { el.setSelectionRange(caret, caret); } catch {} } } }
      if (scrollToSection) { const sec = document.getElementById(scrollToSection); scrollToSection = null; if (sec) sec.scrollIntoView({ block: 'start' }); }
      if (scrollToItems) { scrollToItems = false; const p = document.getElementById('items-panel'); if (p) p.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    }

    app.addEventListener('click', async e => {
      const t = e.target.closest('button'); if (!t || t.disabled) return;
      const d = t.dataset;
      if (d.check !== undefined) { if (isLeader) runCycle(d.check, true); }
      else if (d.checkall !== undefined) { if (isLeader) runCycle(null, true); }
      else if (d.pause !== undefined) {
        const now = !GM_getValue('paused', false);
        GM_setValue('paused', now);
        if (!now) GM_setValue('lastCycle', 0); // resuming: check right away
        render();
      }
      else if (d.items !== undefined) {
        if (openSite === d.items) openSite = null; else { openSite = d.items; scrollToItems = true; }
        render();
      }
      else if (d.close !== undefined) { openSite = null; render(); }
      else if (d.diag !== undefined) {
        diag = { site: d.diag, text: null }; render();
        const text = await diagnose(SITES.find(x => x.id === d.diag));
        diag = { site: d.diag, text }; render();
        const p = document.getElementById('diag-panel'); if (p) p.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      else if (d.pg !== undefined) {
        const to = parseInt(d.to, 10) || 1;
        if (d.pg === 'hist') histPage = to; else mkPage = to;
        scrollToSection = d.pg === 'hist' ? 'hist-section' : 'mk-section';
        render();
      }
      else if (d.closediag !== undefined) { diag = null; render(); }
      else if (d.mkrefresh !== undefined) {
        const before = Object.keys(getMarket().items).length;
        const p = marketTick(true); render(); await p;
        const added = Object.keys(getMarket().items).length - before;
        flash('mkrefresh', getMarket().status === 'ok' ? (added ? `${added} new ✓` : 'Up to date ✓') : 'See message', getMarket().status === 'ok' ? 'done' : 'fail');
      }
      else if (d.copy !== undefined && diag) {
        try { await navigator.clipboard.writeText(diag.text); flash('copy', 'Copied ✓', 'done'); }
        catch { flash('copy', 'Select the text and copy it', 'fail', 3000); }
      }
      else if (d.settings !== undefined) { settingsOpen = !settingsOpen; draft = null; render(); }
      else if (d.cancel !== undefined) { settingsOpen = false; draft = null; render(); }
      else if (d.wmremove !== undefined) { GM_setValue('watermark', null); applyWatermark(); const m = document.getElementById('s-wm-msg'); if (m) m.textContent = 'No photo set.'; }
      else if (d.save !== undefined) {
        GM_setValue('settings', readForm());
        settingsOpen = false; draft = null;
        flash('settings', 'Saved ✓');
      }
      else if (d.test !== undefined) {
        const f = readForm();
        if (!f.topic) { flash('test', 'Add a topic first', 'fail'); return; }
        flash('test', 'Sending…', 'spin', 20000);
        const ok = await sendPush('Test from GEC monitor', 'Alerts are working.', location.href, { topic: f.topic, desktop: f.desktop });
        flash('test', ok ? 'Sent ✓ check your phone' : 'Failed to send', ok ? 'done' : 'fail', 3000);
      }
      else if (d.clearhist !== undefined) {
        if (confirm('Clear the change history? Known listings are kept.')) { GM_setValue('history', []); flash('clearhist', 'Cleared ✓'); }
      }
    });
    app.addEventListener('input', e => {
      const id = e.target.id;
      if (id === 'h-q') { hf.q = e.target.value; histPage = 1; render(); }
      if (id === 'h-min') { hf.min = parseFloat(e.target.value) || 0; histPage = 1; render(); }
      if (id === 'h-max') { hf.max = parseFloat(e.target.value) || 0; histPage = 1; render(); }
      if (id === 'mk-q') { mkFilter.q = e.target.value; mkPage = 1; render(); }
      if (id === 'mk-min') { mkFilter.min = parseFloat(e.target.value) || 0; mkPage = 1; render(); }
      if (id === 'mk-max') { mkFilter.max = parseFloat(e.target.value) || 0; mkPage = 1; render(); }
    });
    app.addEventListener('change', e => {
      if (e.target.id === 'h-filter') { histFilter = e.target.value; histPage = 1; render(); }
      if (e.target.id === 'h-type') { histType = e.target.value; histPage = 1; render(); }
      if (e.target.id === 'h-sort') { hf.sort = e.target.value; histPage = 1; render(); }
      if (e.target.id === 'mk-sort') { mkSort = e.target.value; mkPage = 1; render(); }
      if (e.target.id === 'mk-offers') { mkFilter.offers = e.target.checked; mkPage = 1; render(); }
    });

    function roleNote(st) {
      if (st.role === 'primary') return `${deviceName(st)} (primary). `;
      const lb = GM_getValue('lastBeatSeen', 0), si = GM_getValue('steppedIn', 0);
      return `${deviceName(st)}: holds phone alerts ${fmtInterval(backupWaitSec(st))} for the primary. ` +
        (lb ? `Primary last checked in ${ago(lb)}. ` : 'Waiting for the primary to check in. ') +
        (si && Date.now() - si < 24 * 3600000 ? `Stepped in for the primary ${ago(si)}. ` : '');
    }

    async function tick() {
      isLeader = takeLock();
      const paused = GM_getValue('paused', false);
      if (isLeader) { primaryHeartbeat(); processPending(); backupWatchPrimary(); if (!paused) { if (!marketBusy) marketTick().then(() => { if (!settingsOpen && !busy) render(); }); sellerTick(); } }
      if (isLeader && !paused && !busy && Date.now() >= GM_getValue('lastCycle', 0) + intervalMs()) await runCycle();
      else if (!settingsOpen && !busy) render();
    }
    // One-time cleanup: remove TSA "back in stock" entries created by the partial-check bug.
    if (!GM_getValue('fix:tsaRestock1', false)) {
      GM_setValue('history', GM_getValue('history', []).filter(h => !(h.site === 'tsa' && h.type === 'restock')));
      GM_setValue('fix:tsaRestock1', true);
    }
    render();
    tick();
    setInterval(tick, 5000);
  }

  /* ---------------- routing ---------------- */
  const here = location.hostname.replace(/^www\./, '');
  if (here === 'example.com') { startDashboard(); return; }
  const tabSite = SITES.find(s => s.mode === 'tab' && hostOf(s.url) === here &&
    location.pathname.toLowerCase().startsWith(normPath(new URL(s.url).pathname)));
  if (tabSite) runTabMode(tabSite);
})();
