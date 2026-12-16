// ==UserScript==
// @name         Northwoods Boys - Buy Now
// @namespace    northwoods-ksf-buy-now
// @version      3.13.0
// @updateURL    https://raw.githubusercontent.com/speiserjc/northwoods-boys-scripts/main/nwb-buy-now.user.js
// @downloadURL  https://raw.githubusercontent.com/speiserjc/northwoods-boys-scripts/main/nwb-buy-now.user.js
// @description  Buy now buttons for Knives Ship Free, DLT Trading, Northwest Knife Co., JSR Sports & More, The Knife Connection, TSA Knives, Blade HQ, Circle A Knives, GP Knives, and the Shopify stores (Frank's, CollectorKnives, Traditional Pocket Knives). Settings (mode and card check) are saved in your own browser, never in this file, so the script is safe to share.
// @match        https://www.knivesshipfree.com/*
// @match        https://knivesshipfree.com/*
// @match        https://www.dlttrading.com/*
// @match        https://northwestknifecompany.com/*
// @match        https://stores.jsrsportsandmore.com/*
// @match        https://theknifeconnection.com/*
// @match        https://tsaknives.com/*
// @match        https://www.bladehq.com/*
// @match        https://circleaknives.com/*
// @match        https://www.gpknives.com/*
// @match        https://franksclassicknives.com/*
// @match        https://collectorknives.net/*
// @match        https://www.traditionalpocketknives.com/*
// @match        https://shop.app/checkout/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @run-at       document-idle
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  /* ------------------------------------------------------------------
   * Everything personal (mode, card, last 4 digits) is entered in the
   * "Buy now settings" panel at the top of each store page and stored in
   * this browser's Tampermonkey storage. Nothing personal is in this file.
   * ------------------------------------------------------------------ */

  const SHOPIFY_HOSTS = ['franksclassicknives.com', 'collectorknives.net', 'www.traditionalpocketknives.com'];
  const host = location.hostname;
  // BigCommerce stores share one checkout flow.
  const isKsf = /(knivesshipfree|dlttrading|northwestknifecompany|jsrsportsandmore|theknifeconnection)\.com$/.test(host);
  const isShopify = SHOPIFY_HOSTS.includes(host);
  const isShopPay = host === 'shop.app';

  const wait = ms => new Promise(r => setTimeout(r, ms));
  // Speed vs. patience: check for the next step every 40 ms, but give each step up to 90 seconds,
  // since stores slow down badly during drops. A step only "fails" if it truly never arrives.
  const POLL = 40, STEP = 90000;
  const humanPause = () => wait(20 + Math.random() * 30);
  const visible = el => !!el && el.offsetParent !== null && !el.disabled;
  async function waitFor(fn, ms = STEP) {
    const t = Date.now();
    while (Date.now() - t < ms) { const v = fn(); if (v) return v; await wait(POLL); }
    return null;
  }
  const money = s => { const m = String(s || '').replace(/,/g, '').match(/\d+(?:\.\d{2})?/); return m ? parseFloat(m[0]) : 0; };

  // ---- settings (stored per browser) ----
  const instant = () => GM_getValue('mode', 'review') === 'instant';
  const wallet = () => GM_getValue('wallet', 'google');          // 'google' or 'apple'
  const cardLast4 = () => { const d = String(GM_getValue('checkLast4', '') || '').replace(/\D/g, ''); return d.length === 4 ? d : ''; };
  // Full card details are no longer used (store card fields can't be filled by scripts),
  // so remove any that an earlier version saved, along with old diagnostic data.
  ['card', 'ksfFill', 'ksfFilled', 'frameDiag'].forEach(k => { if (GM_getValue(k, null) !== null) GM_deleteValue(k); });

  /* ---------------- banner ---------------- */
  function banner(msg, kind) {
    let b = document.getElementById('nwb-buy-banner');
    if (!b) {
      b = document.createElement('div');
      b.id = 'nwb-buy-banner';
      b.style.cssText = 'position:fixed;top:58px;left:50%;transform:translateX(-50%);z-index:2147483647;max-width:92vw;' +
        'padding:10px 16px;border-radius:8px;font:600 14px/1.4 system-ui,sans-serif;color:#fff;box-shadow:0 4px 16px rgba(0,0,0,.35)';
      document.body.appendChild(b);
    }
    b.style.background = kind === 'stop' ? '#b23b3b' : kind === 'done' ? '#2c7a4b' : '#24403a';
    b.textContent = 'Buy now: ' + msg;
  }

  /* =================================================================
   * Settings button (top center) and panel
   * ================================================================= */
  function addSettings() {
    if (document.getElementById('nwb-settings-btn')) return;
    const btn = document.createElement('button');
    btn.id = 'nwb-settings-btn';
    btn.type = 'button';
    const panel = document.createElement('div');
    panel.id = 'nwb-settings';
    panel.style.cssText = 'display:none;position:fixed;top:56px;left:50%;transform:translateX(-50%);z-index:2147483647;width:min(380px,94vw);' +
      'background:#fff;color:#1f2a2a;border:2px solid #24403a;border-radius:10px;padding:14px 16px;box-shadow:0 8px 28px rgba(0,0,0,.3);' +
      'font:14px/1.45 system-ui,sans-serif';
    document.body.append(btn, panel);

    const field = 'display:block;width:100%;box-sizing:border-box;margin:3px 0 9px;padding:7px 9px;border:1px solid #b9c3c1;border-radius:6px;font:inherit;color:#1f2a2a;background:#fff';
    const small = 'font-size:12px;color:#5d6b6a';
    const pbtn = (bg, fg) => `padding:7px 12px;border-radius:6px;border:1px solid #24403a;background:${bg};color:${fg};font:600 13px system-ui,sans-serif;cursor:pointer;margin-right:6px`;

    // Where the button sits: top center by default, or wherever it was dragged to.
    const posCss = () => {
      const p = GM_getValue('btnPos', null);
      if (!p) return 'top:10px;left:50%;transform:translateX(-50%);';
      const x = Math.min(Math.max(0, p.x), window.innerWidth - 60), y = Math.min(Math.max(0, p.y), window.innerHeight - 30);
      return `top:${y}px;left:${x}px;transform:none;`;
    };
    function placePanel() {
      const r = btn.getBoundingClientRect();
      const left = Math.min(Math.max(8, r.left + r.width / 2 - 190), window.innerWidth - 388);
      const top = r.bottom + 8 + 400 > window.innerHeight ? Math.max(8, r.top - 8 - panel.offsetHeight) : r.bottom + 8;
      panel.style.left = left + 'px';
      panel.style.top = top + 'px';
      panel.style.transform = 'none';
    }
    function paintButton() {
      const on = instant();
      btn.textContent = on ? '⚙ Buy now · ⚡ INSTANT' : '⚙ Buy now · Review';
      btn.title = 'Click for settings. Drag to move.';
      btn.style.cssText = 'position:fixed;' + posCss() + 'z-index:2147483647;padding:8px 16px;border-radius:20px;cursor:grab;touch-action:none;user-select:none;' +
        'font:700 13px/1.2 system-ui,sans-serif;box-shadow:0 3px 12px rgba(0,0,0,.3);border:2px solid ' + (on ? '#7d1f1f' : '#24403a') + ';' +
        'background:' + (on ? '#b23b3b' : '#fff') + ';color:' + (on ? '#fff' : '#24403a');
      btn.dataset.on = on ? '1' : '0';
      document.querySelectorAll('.nwb-buy-now').forEach(paintBuyButton);
    }

    function renderPanel(note) {
      const last4 = cardLast4();
      panel.innerHTML = `
        <div style="font:700 16px Georgia,serif;margin-bottom:8px">Buy now settings</div>
        <div style="margin-bottom:10px">
          <label style="display:block;margin-bottom:4px"><input type="radio" name="nwb-mode" value="review" ${instant() ? '' : 'checked'}> <b>Review first</b> <span style="${small}">stops at the final step for you</span></label>
          <label style="display:block"><input type="radio" name="nwb-mode" value="instant" ${instant() ? 'checked' : ''}> <b style="color:#b23b3b">⚡ Instant</b> <span style="${small}">pays on one press</span></label>
        </div>
        <div style="margin-bottom:10px"><div style="${small};margin-bottom:3px">Preferred wallet (Knives Ship Free)</div>
          <label style="margin-right:14px"><input type="radio" name="nwb-wallet" value="google" ${wallet() === 'google' ? 'checked' : ''}> Google Pay</label>
          <label><input type="radio" name="nwb-wallet" value="apple" ${wallet() === 'apple' ? 'checked' : ''}> Apple Pay <span style="${small}">(Safari)</span></label>
          <div style="${small}">If your choice isn't offered on a page, the other one is used.</div></div>
        <label style="${small}">Card to check (last 4 digits)
          <input id="nwb-last4" style="${field}" inputmode="numeric" maxlength="4" placeholder="e.g. 1234" value="${GM_getValue('checkLast4', '') || ''}"></label>
        <div style="${small};margin:-4px 0 10px">${last4 ? `Instant only pays with the card ending <b>${last4}</b>.` : 'No card set: Instant pays with whatever card the checkout has selected.'}</div>
        <div style="${small};border-top:1px solid #d6dcdb;padding-top:8px;margin-bottom:10px">Card details stay with Shop Pay, Google Pay, or Apple Pay. Nothing but these 4 digits is stored, and only in this browser.</div>
        <div style="margin-top:4px">
          <button id="nwb-save" type="button" style="${pbtn('#24403a', '#fff')}">Save</button>
          <button id="nwb-close" type="button" style="${pbtn('#fff', '#24403a')}">Close</button>
          ${GM_getValue('btnPos', null) ? `<button id="nwb-resetpos" type="button" style="${pbtn('#fff', '#5d6b6a')};border-color:#b9c3c1">Move button back to top</button>` : ''}
        </div>
        ${note ? `<div style="margin-top:8px;font-weight:600;color:${/^✓/.test(note) ? '#2c7a4b' : '#b23b3b'}">${note}</div>` : ''}`;

      panel.querySelectorAll('input[name="nwb-wallet"]').forEach(r => r.addEventListener('change', () => { GM_setValue('wallet', r.value); renderPanel('✓ Wallet saved.'); }));
      panel.querySelectorAll('input[name="nwb-mode"]').forEach(r => r.addEventListener('change', () => { GM_setValue('mode', r.value); paintButton(); renderPanel(); }));
      panel.querySelector('#nwb-close').onclick = () => { panel.style.display = 'none'; };
      const rp = panel.querySelector('#nwb-resetpos');
      if (rp) rp.onclick = () => { GM_deleteValue('btnPos'); paintButton(); renderPanel(); placePanel(); };
      panel.querySelector('#nwb-save').onclick = () => {
        const l4 = panel.querySelector('#nwb-last4').value.replace(/\D/g, '');
        if (l4 && l4.length !== 4) return renderPanel('Card to check needs exactly 4 digits.');
        GM_setValue('checkLast4', l4);
        renderPanel('✓ Saved.');
      };
    }

    // Drag to move (it remembers the spot); a click without dragging opens the settings.
    let drag = null, justDragged = false;
    btn.addEventListener('pointerdown', e => {
      const r = btn.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, sx: e.clientX, sy: e.clientY, moved: false };
      if (btn.setPointerCapture && e.pointerId !== undefined) btn.setPointerCapture(e.pointerId);
    });
    btn.addEventListener('pointermove', e => {
      if (!drag) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 6) return;
      drag.moved = true;
      btn.style.cursor = 'grabbing';
      btn.style.transform = 'none';
      btn.style.left = Math.min(Math.max(0, e.clientX - drag.dx), window.innerWidth - btn.offsetWidth) + 'px';
      btn.style.top = Math.min(Math.max(0, e.clientY - drag.dy), window.innerHeight - btn.offsetHeight) + 'px';
      if (panel.style.display !== 'none') placePanel();
    });
    btn.addEventListener('pointerup', () => {
      if (drag && drag.moved) {
        GM_setValue('btnPos', { x: parseFloat(btn.style.left), y: parseFloat(btn.style.top) });
        justDragged = true;
        setTimeout(() => { justDragged = false; }, 50);
      }
      btn.style.cursor = 'grab';
      drag = null;
    });
    btn.addEventListener('click', () => {
      if (justDragged) return;
      const open = panel.style.display === 'none';
      panel.style.display = open ? 'block' : 'none';
      if (open) { renderPanel(); placePanel(); }
    });
    paintButton();
    // Keep every open store tab in sync when the mode changes in another tab.
    setInterval(() => { if ((btn.dataset.on === '1') !== instant()) paintButton(); }, 1500);
  }

  function paintBuyButton(b) {
    const on = instant();
    if (!b.disabled) b.textContent = on ? '⚡ Buy now' : 'Buy now';
    b.style.background = on ? '#b23b3b' : '#24403a';
  }
  function makeBtn(onClick, small) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'nwb-buy-now';
    b.style.cssText = 'display:block;width:100%;margin:8px 0 0;padding:' + (small ? '7px 10px' : '10px 14px') + ';border:0;border-radius:6px;' +
      'cursor:pointer;color:#fff;font:700 ' + (small ? '13px' : '15px') + '/1.2 system-ui,sans-serif;letter-spacing:.02em';
    b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); if (b.disabled) return; b.disabled = true; b.textContent = 'Buying…'; onClick(); });
    paintBuyButton(b);
    return b;
  }
  function observe(fn) { fn(); new MutationObserver(() => fn()).observe(document.body, { childList: true, subtree: true }); }

  /* =================================================================
   * SHOPIFY STORES: cart link -> Shop Pay -> Pay now
   * ================================================================= */
  function startShopify(variantId, price) {
    GM_setValue('pending', { kind: 'shopify', host, variantId: String(variantId), price, instant: instant(), ts: Date.now() });
    banner('opening Shop Pay…');
    location.assign('/cart/' + variantId + ':1');
  }

  async function shopifyButtons() {
    // Pages can hold several hidden add-to-cart forms (related products); use the visible one.
    const form = [...document.querySelectorAll('form[action*="/cart/add"]')].find(f => f.offsetParent !== null);
    const addBtn = form && form.querySelector('[type="submit"], button[name="add"]');
    if (form && addBtn && !addBtn.disabled && !form.querySelector('.nwb-buy-now') && /\/products\//.test(location.pathname)) {
      const btn = makeBtn(async () => {
        const id = (form.querySelector('[name="id"]') || {}).value;
        try {
          const p = await (await fetch(location.pathname.replace(/\/$/, '') + '.js')).json();
          const v = p.variants.find(x => String(x.id) === String(id)) || p.variants.find(x => x.available);
          if (!v || !v.available) { banner('this one just sold out.', 'stop'); btn.textContent = 'Sold out'; return; }
          startShopify(v.id, v.price / 100);
        } catch { if (id) startShopify(id, 0); }
      }, false);
      addBtn.insertAdjacentElement('afterend', btn);
    }
    // Collection pages: one small Buy now per in-stock product.
    const m = location.pathname.match(/\/collections\/([^/]+)\/?$/);
    if (m && !shopifyButtons.loading) {
      if (!shopifyButtons.map) {
        shopifyButtons.loading = true;
        try {
          const j = await (await fetch(`/collections/${m[1]}/products.json?limit=250`)).json();
          shopifyButtons.map = {};
          for (const p of j.products || []) {
            const v = (p.variants || []).find(x => x.available);
            if (v) shopifyButtons.map[p.handle] = { id: v.id, price: parseFloat(v.price) };
          }
        } catch { shopifyButtons.map = {}; }
        shopifyButtons.loading = false;
      }
      const done = new Set([...document.querySelectorAll('.nwb-buy-now[data-handle]')].map(b => b.dataset.handle));
      for (const a of document.querySelectorAll('a[href*="/products/"]')) {
        const handle = (a.getAttribute('href').match(/\/products\/([^/?#]+)/) || [])[1];
        const hit = handle && shopifyButtons.map[handle];
        if (!hit || done.has(handle) || a.closest('nav, header, footer')) continue;
        const card = a.closest('li, .grid__item, .card-wrapper, .product-card, .product-item, .grid-product, article, .four, .three, .column, .columns') || a.parentElement;
        if (!card) continue;
        done.add(handle);
        const b = makeBtn(() => startShopify(hit.id, hit.price), true);
        b.dataset.handle = handle;
        // Some themes (CollectorKnives) lay a card out as a row and cover it with a full-card link.
        // Put the button in the card's text area, and keep it above that link so it can be tapped.
        const cs = getComputedStyle(card);
        const inner = cs.display.includes('flex') && !/column/.test(cs.flexDirection)
          ? card.querySelector('[class*="content"], [class*="info"], [class*="details"]') : null;
        Object.assign(b.style, { position: 'relative', zIndex: '3', height: 'auto', alignSelf: 'flex-start', flex: '0 0 auto' });
        (inner || card).appendChild(b);
      }
    }
  }

  async function shopPayCheckout() {
    const p = GM_getValue('pending', null);
    if (!p || p.kind !== 'shopify' || Date.now() - p.ts > 5 * 60000) return;
    banner('checking Shop Pay…');
    const pay = await waitFor(() => { const b = document.querySelector('#checkout-pay-button'); return visible(b) ? b : null; });
    if (!pay) { GM_setValue('pending', null); return banner("Shop Pay didn't finish loading. Finish by hand.", 'stop'); }
    await waitFor(() => /\$\s?\d/.test(pay.textContent), 15000); // the total is shown
    const pageText = document.body.innerText;
    const last4 = cardLast4();
    const shown = (pageText.match(/(?:····|••••)\s?\d{4}/g) || []).map(x => x.slice(-4));
    const cardOk = !last4 || (shown.includes(last4) && shown.every(x => x === last4));
    const total = money(pay.textContent);
    const priceOk = !p.price || pageText.includes('$' + p.price.toFixed(2)) || pageText.includes('$' + p.price.toLocaleString('en-US', { minimumFractionDigits: 2 }));
    const sane = !p.price || (total >= p.price && total <= p.price * 1.6 + 40); // allows for shipping and tax
    GM_setValue('pending', null);
    if (!p.instant) { pay.scrollIntoView({ block: 'center' }); return banner('ready. Review and tap Pay now.', 'done'); }
    if (!cardOk) return banner(`stopped: the card ending ${last4} isn't the one selected. Check it, then tap Pay now.`, 'stop');
    if (!priceOk || !sane) return banner('stopped: the price looks different from the store page. Check it, then tap Pay now.', 'stop');
    await humanPause();
    banner('paying…');
    pay.click();
  }

  /* =================================================================
   * KNIVES SHIP FREE (BigCommerce): cart API -> checkout -> Place Order
   * ================================================================= */
  const KEY = 'nwbBuyNow';
  const getState = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { return null; } };
  const setState = s => s ? sessionStorage.setItem(KEY, JSON.stringify(s)) : sessionStorage.removeItem(KEY);
  function stopKsf(msg) { setState(null); banner(msg + ' Finish the rest by hand.', 'stop'); }

  // Paid add-ons a store slips into the cart on its own, like Route's "Shipping Protection"
  // (The Knife Connection ticks it for you at checkout). These are always declined.
  const isAddOn = i => /^ROUTEINS$/i.test(i.sku || '') || /package protection|shipping protection|route protection/i.test(i.name || '');
  async function removeAddOns() {
    try {
      const carts = await (await fetch('/api/storefront/carts', { credentials: 'same-origin', headers: { Accept: 'application/json' } })).json();
      const cart = Array.isArray(carts) && carts[0];
      const extras = cart ? Object.values(cart.lineItems || {}).flat().filter(isAddOn) : [];
      for (const i of extras) await fetch(`/api/storefront/carts/${cart.id}/items/${i.id}`, { method: 'DELETE', credentials: 'same-origin' });
      return extras.length;
    } catch { return 0; }
  }

  async function startKsf(pid) {
    const prev = getState();
    if (prev && Date.now() - prev.started < 15000) return; // ignore an accidental double tap
    setState({ pid, started: Date.now(), instant: instant() });
    banner('adding to cart…');
    try {
      const opts = { credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' } };
      const carts = await (await fetch('/api/storefront/carts', opts)).json();
      const cart = Array.isArray(carts) && carts[0];
      const items = cart ? Object.values(cart.lineItems || {}).flat() : [];
      // Free gifts the store adds on its own ($0, like DLT's keychain) don't count as other items.
      if (items.some(i => String(i.productId) !== pid && Number(i.salePrice) > 0 && !isAddOn(i))) return stopKsf('Your cart has other items in it too, so I stopped to avoid buying those.');
      if (items.some(isAddOn)) await removeAddOns();
      if (!items.some(i => String(i.productId) === pid)) {
        const body = JSON.stringify({ lineItems: [{ productId: Number(pid), quantity: 1 }] });
        const r = await fetch(cart ? `/api/storefront/carts/${cart.id}/items` : '/api/storefront/carts', { ...opts, method: 'POST', body });
        if (!r.ok) throw new Error('cart API ' + r.status);
      }
      banner('heading to checkout…');
      location.assign('/checkout');
    } catch (e) {
      // Fallback: the classic add-to-cart link. Remember why, so the cart page can say so.
      const st2 = getState(); if (st2) { st2.why = String(e && e.message || e).slice(0, 60); setState(st2); }
      location.assign('/cart.php?action=add&product_id=' + pid);
    }
  }

  function ksfButtons() {
    const form = document.querySelector('form[data-cart-item-add], form.form--addToCart, form[action*="cart.php"]');
    const pidInput = form && form.querySelector('input[name="product_id"]');
    const addBtn = form && form.querySelector('#form-action-addToCart, [type="submit"]');
    if (pidInput && /^\d+$/.test(pidInput.value) && addBtn && !addBtn.disabled && !form.querySelector('.nwb-buy-now')) {
      addBtn.insertAdjacentElement('afterend', makeBtn(() => startKsf(pidInput.value), false));
    }
    for (const card of document.querySelectorAll('[data-entity-id]')) {
      const id = card.getAttribute('data-entity-id');
      if (!/^\d+$/.test(id || '') || card.querySelector('.nwb-buy-now')) continue;
      if (!/add to cart/i.test(card.textContent) || /out of stock|sold out/i.test(card.textContent)) continue;
      (card.querySelector('.card-body') || card).appendChild(makeBtn(() => startKsf(id), true));
    }
    // JSR Sports & More's older-style list: each <li> has the product id on .ProductImage[data-product]
    // and an "Add To Cart" link when it's in stock.
    for (const li of document.querySelectorAll('.ProductList > li')) {
      const img = li.querySelector('.ProductImage[data-product]');
      const id = img && img.getAttribute('data-product');
      const add = li.querySelector('.ProductActionAdd a');
      if (!/^\d+$/.test(id || '') || li.querySelector('.nwb-buy-now') || !add || !/add to cart/i.test(add.textContent)) continue;
      // JSR's product boxes have a fixed height that hides anything below Add To Cart,
      // so the button sits on the bottom edge of the product photo instead.
      const b = makeBtn(() => startKsf(id), true);
      img.style.position = 'relative';
      Object.assign(b.style, { position: 'absolute', left: '8px', right: '8px', bottom: '8px', width: 'auto', margin: '0', zIndex: '5' });
      img.appendChild(b);
    }
    // DLT Trading's grid: cards tagged data-test="card-<product id>", with "OUT OF STOCK" on sold-out ones.
    // (Only on DLT: The Knife Connection's cards use the same tag but don't say "out of stock".)
    for (const card of /dlttrading\.com$/.test(host) ? document.querySelectorAll('article.card[data-test^="card-"]') : []) {
      const id = card.getAttribute('data-test').replace('card-', '');
      if (!/^\d+$/.test(id) || card.querySelector('.nwb-buy-now')) continue;
      if (/out of stock|sold out/i.test(card.textContent)) continue;
      (card.querySelector('.card-body') || card).appendChild(makeBtn(() => startKsf(id), true));
    }
  }

  async function ksfFlow(st) {
    const path = location.pathname;
    if (path.startsWith('/cart.php')) {
      banner('checking cart…' + (st.why ? ` (quick add didn't work: ${st.why})` : ''));
      // Check the cart through the store's own cart data, which looks the same on every store,
      // instead of reading the cart page (JSR's older-style cart page is laid out differently).
      try {
        const carts = await (await fetch('/api/storefront/carts', { credentials: 'same-origin', headers: { Accept: 'application/json' } })).json();
        const items = Array.isArray(carts) && carts[0] ? Object.values(carts[0].lineItems || {}).flat() : [];
        if (!items.some(i => String(i.productId) === st.pid)) return stopKsf("Couldn't add it to the cart. It may have just sold out.");
        if (items.some(i => String(i.productId) !== st.pid && Number(i.salePrice) > 0 && !isAddOn(i))) return stopKsf('Your cart has other items in it too, so I stopped to avoid buying those.');
        if (items.some(isAddOn)) await removeAddOns();
        banner('heading to checkout…');
        location.href = '/checkout';
        return;
      } catch (e) {
        // Cart data unavailable: fall back to the page's own checkout link.
        const go = await waitFor(() => document.querySelector('a[href*="checkout.php"], a[href$="/checkout"], .cart-actions a.button--primary'), 30000);
        if (!go) return stopKsf("Couldn't find the checkout button on the cart page.");
        banner('heading to checkout…');
        location.href = go.href;
        return;
      }
    }
    if (/order-confirmation|\/checkout\/order/i.test(path)) { setState(null); return banner('order placed. Check your email for the confirmation.', 'done'); }
    if (!path.startsWith('/checkout')) return;
    banner('working through checkout…');
    const clicked = new Set();
    // Keep declining paid add-ons (Route adds itself a few seconds into the shipping step).
    let addOnsRemoved = 0;
    const addOnTimer = setInterval(async () => { const n = await removeAddOns(); if (n) { addOnsRemoved += n; banner('declined shipping protection…'); } }, 1000);
    window.addEventListener('pagehide', () => clearInterval(addOnTimer));
    const t0 = Date.now();
    while (Date.now() - t0 < 5 * 60000) {
      const guestEmail = document.querySelector('#email, input[name="email"]');
      if (visible(guestEmail) && !guestEmail.value) return stopKsf('Please sign in to your account on this store first, so your saved address and payment can be used.');
      // Signed in but no saved address: the store shows a blank address form instead of shipping options.
      const addr1 = document.querySelector('.checkout-step--shipping #addressLine1Input');
      // (Only stops if the blank form is still there 3 seconds later, so a slow-loading saved address never trips it.)
      if (visible(addr1) && !addr1.value && !document.querySelector('.checkout-step--shipping .form-checklist input[type="radio"]')) {
        window.__nwbNoAddr = window.__nwbNoAddr || Date.now();
        if (Date.now() - window.__nwbNoAddr > 3000) return stopKsf('Your account on this store has no saved shipping address. Add one under My Account > Addresses.');
      } else window.__nwbNoAddr = 0;

      // Extra questions a store adds to its checkout (like The Knife Connection's "TKC STICKER?").
      // Unanswered ones get answered: accept anything free, decline anything that costs extra.
      const shipStepQ = document.querySelector('.checkout-step--shipping');
      if (shipStepQ && visible(shipStepQ)) {
        const groups = {};
        for (const r of shipStepQ.querySelectorAll('input[type="radio"][id^="field_"]')) (groups[r.id.replace(/-\d+$/, '')] ||= []).push(r);
        for (const [gid, rs] of Object.entries(groups)) {
          if (rs.some(r => r.checked)) continue;
          const lab = r => ((document.querySelector(`label[for="${r.id}"]`) || r.parentElement).textContent || '').trim();
          const q = ((document.getElementById(gid + '-label') || {}).textContent || '');
          const costs = s => /\$\s?(?:0*[1-9]|0*\.\d*[1-9])/.test(s);
          const no = rs.find(r => /\bno\b|decline|don'?t|not needed/i.test(lab(r)));
          const yes = rs.find(r => /\byes\b|please|include|add|want/i.test(lab(r)) && !costs(lab(r)));
          const pick = costs(q) ? (no || rs.find(r => !costs(lab(r)))) : (yes || rs.find(r => !costs(lab(r)) && r !== no) || no);
          if (pick) { (document.querySelector(`label[for="${pick.id}"]`) || pick).click(); banner(`answered "${q.trim() || 'store question'}": ${lab(pick)}`); await humanPause(); }
        }
      }

      // Shipping: pick free shipping as soon as the options show. Continue stays disabled until
      // an option is chosen, so this has to happen first, then wait for the store to accept it.
      const shipStep = document.querySelector('.checkout-step--shipping');
      const shipOpts = shipStep && visible(shipStep) ? [...shipStep.querySelectorAll('.form-checklist input[type="radio"]')] : [];
      if (shipOpts.length && !clicked.has('free')) {
        // The store redraws its shipping list while loading rates, which can wipe a choice made
        // too early. So: look the option up fresh each time, click it, and only move on once the
        // choice has held for a full second (re-clicking if it gets wiped).
        // Free if offered; otherwise the cheapest option (e.g. DLT's free shipping only applies over $100).
        const shipCost = o => {
          const t = (o.closest('li, label') || o.parentElement).textContent;
          if (/\bfree\b/i.test(t)) return 0;
          const prices = t.match(/\$\s?([\d,]+(?:\.\d{2})?)/g) || [];
          return prices.length ? parseFloat(prices[prices.length - 1].replace(/[$,\s]/g, '')) : Infinity;
        };
        const findFree = () => {
          const stp = document.querySelector('.checkout-step--shipping');
          // USPS Media Mail is only allowed for books and media, never for knives, so it's skipped,
          // and so is picking up in store (The Knife Connection's "Pick Up In Store" is free too).
          const all = stp ? [...stp.querySelectorAll('.form-checklist input[type="radio"]')]
            .filter(o => !/media mail|pick\s?-?up|in store/i.test((o.closest('li, label') || o.parentElement).textContent)) : [];
          return all.length ? all.reduce((best, o) => shipCost(o) < shipCost(best) ? o : best, all[0]) : null;
        };
        // JSR only: its shipping rates can arrive a few at a time, so wait until the list has stopped
        // changing for about a second (up to 8 seconds). Other stores skip this wait.
        const listSig = () => {
          const stp = document.querySelector('.checkout-step--shipping');
          return stp ? [...stp.querySelectorAll('.form-checklist input[type="radio"]')]
            .map(o => (o.closest('li, label') || o.parentElement).textContent.replace(/\s+/g, ' ').trim()).join('|') : '';
        };
        const waitForList = false; // no list wait: the earlier JSR stall was the cart page, now fixed
        if (waitForList) banner('waiting for all shipping options…');
        let sig = listSig(), steady = 0;
        const tList = Date.now();
        while (waitForList && steady < 800 && Date.now() - tList < 20000) {
          await wait(100);
          const now = listSig();
          if (now === sig && now) steady += 100; else { sig = now; steady = 0; }
        }
        const first = findFree();
        if (!first || shipCost(first) === Infinity) return stopKsf("I couldn't read the shipping prices, so I stopped before choosing one.");
        const label = (first.closest('li, label') || first.parentElement).textContent.replace(/\s+/g, ' ').trim();
        const chosen = shipCost(first) === 0 ? 'free shipping' : `cheapest shipping ($${shipCost(first).toFixed(2)})`;
        let held = 0, tries = 0;
        const tStart = Date.now();
        // Knives Ship Free redraws its shipping list and can wipe an early choice, so there the choice
        // must hold for half a second. Everywhere else, moving on as soon as it's selected is safe.
        const HOLD = /knivesshipfree\.com$/.test(host) ? 500 : 0;
        while ((held < HOLD || !(findFree() || {}).checked) && Date.now() - tStart < STEP) {
          const f = findFree();
          if (f && !f.checked) {
            if (tries >= 10) break;
            tries++;
            await humanPause();
            (f.closest('label') || f).click();
            banner(chosen + ' selected…');
            held = 0;
            await waitFor(() => { const g = findFree(); return g && g.checked; }, 1500);
            continue;
          }
          held = f ? held + POLL : 0;
          await wait(POLL);
        }
        clicked.add('free');
        // The store may still be updating rates; wait (patiently) for Continue to enable.
        const f0 = findFree();
        const cont = (held >= HOLD && f0 && f0.checked) ? await waitFor(() => { const b = document.querySelector('#checkout-shipping-continue'); return b && !b.disabled ? b : null; }) : null;
        if (!cont) return stopKsf("The store didn't keep the shipping choice.");
        window.__nwbShipping = chosen;
      }
      for (const sel of ['#checkout-customer-continue', '#checkout-shipping-continue', '#checkout-billing-continue']) {
        const btn = document.querySelector(sel);
        if (visible(btn) && !clicked.has(sel)) {
          // Only continue past shipping once a shipping option has been chosen (on some stores the
          // button is clickable before the options load, and pressing it early stalls checkout).
          if (sel === '#checkout-shipping-continue' && !clicked.has('free')) continue;
          await humanPause();
          btn.click();
          clicked.add(sel);
          banner('continuing (' + sel.replace('#checkout-', '').replace('-continue', '') + ')…');
        }
      }

      const placeBtn = document.querySelector('#checkout-payment-continue');
      // Payment step reached (if Google Pay was already chosen, its button stands in for Place Order).
      const gpAlready = document.querySelector('#gpay-button-online-api-id');
      if (visible(placeBtn) || (gpAlready && gpAlready.offsetParent !== null)) {
        // Let the payment options finish appearing (watched closely, not a fixed pause).
        await waitFor(() => { const ps = document.querySelector('.checkout-step--payment'); return ps && ps.querySelector('input[type="radio"]') ? ps : null; }, 15000);
        const paySec = document.querySelector('.checkout-step--payment') || document.body;
        clearInterval(addOnTimer);
        // Last check: if an add-on got in after the order summary loaded, the total shown here is out of date.
        const late = await removeAddOns();
        if (late) { setState(null); return banner('declined shipping protection, but the total on this page may still include it. Check the order total before paying.', 'stop'); }
        if (addOnsRemoved) window.__nwbShipping = (window.__nwbShipping ? window.__nwbShipping + ', ' : '') + 'shipping protection declined';
        // Tick the store's "I agree with the terms and conditions" box, part of placing the order you started.
        const terms = [...paySec.querySelectorAll('input[type="checkbox"]')].find(c => visible(c) && /terms and conditions/i.test((c.closest('label, div') || c).textContent));
        if (terms && !terms.checked) { terms.click(); await humanPause(); }

        // Stored card on the store account (DLT Trading): pick the one matching your last 4 digits.
        // No wallet sheet involved, so Instant can place the order itself.
        const l4s = cardLast4();
        const ccRadio = [...paySec.querySelectorAll('input[type="radio"]')].find(r => /credit card/i.test((r.closest('li, label') || r.parentElement).textContent));
        const ccSec = ccRadio && (ccRadio.closest('li') || paySec);
        if (ccRadio && /stored credit cards/i.test(ccSec.textContent)) {
          if (!ccRadio.checked) { (ccRadio.closest('label') || ccRadio).click(); await waitFor(() => ccRadio.checked && ccSec.querySelector('.instrumentSelect-button'), 15000); }
          const pick = ccSec.querySelector('.instrumentSelect-button');
          const shownCard = () => ((pick && pick.textContent) || '').match(/ending in (\d{4})/i);
          let ok = !!shownCard() && (!l4s || shownCard()[1] === l4s);
          if (!ok && pick && l4s) {
            pick.click(); await waitFor(() => document.querySelector('.instrumentSelect-option'), 10000);
            const opt = [...document.querySelectorAll('.instrumentSelect-option')].find(o => new RegExp('ending in ' + l4s).test(o.textContent));
            if (opt) { (opt.querySelector('button, a, [role="button"]') || opt).click(); await waitFor(() => shownCard() && shownCard()[1] === l4s, 10000); }
            else pick.click();
            ok = !!shownCard() && shownCard()[1] === l4s;
          }
          if (ok) {
            setState(null);
            const which = shownCard()[1];
            if (!st.instant) { placeBtn.scrollIntoView({ block: 'center' }); return banner(`ready. ${window.__nwbShipping ? window.__nwbShipping[0].toUpperCase() + window.__nwbShipping.slice(1) + ', ' : ''}stored card ending ${which}. Review and tap Place Order.`, 'done'); }
            await humanPause();
            banner('placing order…');
            placeBtn.click();
            return;
          }
          // No matching stored card: fall through to a wallet.
        }

        // Pay with a wallet: select your preferred one (falling back to the other), then hand over
        // to you. Wallets only open their payment sheet for a real tap, so this last step is always
        // yours, in Review and Instant mode alike.
        const WALLETS = {
          google: { label: 'Google Pay', radio: /google/i, button: '#gpay-button-online-api-id, .gpay-card-info-container, .gpay-button', confirm: 'tap Pay' },
          apple: { label: 'Apple Pay', radio: /apple/i, button: '[id*="applepay" i] button, [class*="apple-pay" i], apple-pay-button, button[id*="applepay" i]', confirm: 'confirm with Touch ID or Face ID' },
          paypal: { label: 'PayPal', radio: /^radio-(paypalcommerce|braintreepaypal)\b(?!credit)/i, button: '[id^="zoid-paypal-buttons"], iframe[title^="PayPal-paypal"]', confirm: 'confirm in the PayPal window' },
        };
        const radios = [...paySec.querySelectorAll('input[type="radio"]')].filter(r => visible(r.closest('li, label') || r));
        const radioFor = w => w === 'paypal'
          ? radios.find(r => /^radio-(paypalcommerce|braintreepaypal)$/i.test(r.id))
          : radios.find(r => WALLETS[w].radio.test(r.id + ' ' + r.value + ' ' + ((r.closest('li, label') || r.parentElement).textContent)));
        const pref = wallet() === 'apple' ? 'apple' : 'google';
        // PayPal is the last resort, for stores without Google Pay or Apple Pay (Northwest Knife Co.).
        const order = pref === 'apple' ? ['apple', 'google', 'paypal'] : ['google', 'apple', 'paypal'];
        const use = order.find(w => radioFor(w));
        setState(null);
        if (!use) {
          if (placeBtn) placeBtn.scrollIntoView({ block: 'center' });
          return banner("No wallet is offered here right now. Enter your card, then tap Place Order.", 'stop');
        }
        const W = WALLETS[use], wRadio = radioFor(use);
        // Some stores ignore one kind of click, so try the label, the button itself, then its row.
        for (const el of [document.querySelector(`label[for="${wRadio.id}"]`), wRadio.closest('label'), wRadio, wRadio.closest('li')]) {
          if (wRadio.checked || !el) continue;
          el.click();
          await waitFor(() => wRadio.checked, 1500);
        }
        if (!wRadio.checked) return banner(`couldn't select ${W.label}. Select it yourself, then tap its button.`, 'stop');
        const wBtn = await waitFor(() => { const el = document.querySelector(W.button); return el && el.offsetParent !== null ? el : null; }, 30000);
        if (!wBtn) {
          // On some stores (Northwest Knife Co.) PayPal keeps the store's own Place Order button,
          // which opens PayPal's window when pressed. Point to that instead of giving up.
          const po = document.querySelector('#checkout-payment-continue');
          if (use === 'paypal' && po && po.offsetParent !== null) {
            po.scrollIntoView({ block: 'center' });
            po.style.outline = '4px solid #c9a24a';
            po.style.outlineOffset = '4px';
            return banner('ready. PayPal is selected. Tap Place Order, then confirm in the PayPal window.', 'done');
          }
          return banner(`${W.label} didn't load. Tap it yourself, or enter your card.`, 'stop');
        }
        wBtn.scrollIntoView({ block: 'center' });
        wBtn.style.outline = '4px solid #c9a24a';
        wBtn.style.outlineOffset = '4px';
        const l4 = cardLast4();
        const fell = use !== pref && use !== 'paypal' ? ` (${WALLETS[pref].label} isn't offered here)` : '';
        return banner(`ready${fell}. Tap the ${W.label} button, then ${W.confirm}.`, 'done');
      }
      await wait(POLL);
    }
    stopKsf('Checkout took longer than expected.');
  }

  /* =================================================================
   * WOOCOMMERCE STORES (TSA Knives): cart API -> checkout -> PayPal
   * ================================================================= */
  const WOO_HOSTS = ['tsaknives.com'];
  const isWoo = WOO_HOSTS.includes(host);
  const wooApi = '/wp-json/wc/store/v1/cart';

  async function startWoo(pid) {
    const prev = getState();
    if (prev && Date.now() - prev.started < 15000) return; // ignore an accidental double tap
    setState({ pid: String(pid), started: Date.now(), instant: instant(), woo: true });
    banner('adding to cart…');
    try {
      const r0 = await fetch(wooApi, { credentials: 'same-origin' });
      const nonce = r0.headers.get('Nonce') || r0.headers.get('X-WC-Store-API-Nonce');
      const cart = await r0.json();
      const items = cart.items || [];
      if (items.some(i => String(i.id) !== String(pid) && Number((i.prices || {}).price) > 0)) return stopKsf('Your cart has other items in it too, so I stopped to avoid buying those.');
      if (!items.some(i => String(i.id) === String(pid))) {
        const r = await fetch(wooApi + '/add-item', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Nonce: nonce }, body: JSON.stringify({ id: Number(pid), quantity: 1 }) });
        if (!r.ok) { const j = await r.json().catch(() => ({})); return stopKsf("Couldn't add it to the cart" + (j.message ? ` (${j.message.replace(/<[^>]+>/g, '').slice(0, 60)})` : '') + '. It may have just sold out.'); }
      }
      banner('heading to checkout…');
      location.assign('/checkout/');
    } catch (e) {
      stopKsf("Couldn't reach the store's cart.");
    }
  }

  function wooButtons() {
    // Product page: next to Add to cart.
    const form = document.querySelector('form.cart');
    const add = form && form.querySelector('button[name="add-to-cart"]');
    if (add && /^\d+$/.test(add.value) && !add.disabled && !form.querySelector('.nwb-buy-now')) {
      add.insertAdjacentElement('afterend', makeBtn(() => startWoo(add.value), false));
    }
    // Lists: TSA's product cards, skipping sold-out and Coming Soon items.
    for (const card of document.querySelectorAll('.tsak-product_card, li.product')) {
      if (card.closest('.tsak-upcoming') || card.querySelector('.nwb-buy-now') || card.querySelector('button.sold-out')) continue;
      const btn = card.querySelector('.add_to_cart_button[data-product_id]');
      const id = btn && btn.getAttribute('data-product_id');
      if (!/^\d+$/.test(id || '')) continue;
      card.appendChild(makeBtn(() => startWoo(id), true));
    }
  }

  async function wooCheckout(st) {
    const path = location.pathname;
    if (/order-received/.test(path)) { setState(null); return banner('order placed. Check your email for the confirmation.', 'done'); }
    if (!/^\/checkout\/?$/.test(path)) return;
    banner('working through checkout…');
    const form = await waitFor(() => document.querySelector('form.woocommerce-checkout'));
    if (!form) return stopKsf("The checkout page didn't load.");
    const busy = () => !!document.querySelector('.blockUI.blockOverlay');
    // After a change, WooCommerce shows an "updating" overlay. Catch it if it appears (looking for up
    // to 300 ms), then continue the instant it's gone.
    const settle = async () => { await waitFor(() => busy(), 300); await waitFor(() => !busy()); };
    await settle();
    // Signed in? The account fills the address in; empty required fields mean it didn't.
    const empty = [...form.querySelectorAll('.woocommerce-billing-fields .validate-required input, .woocommerce-billing-fields .validate-required select')]
      .filter(i => i.offsetParent !== null && !i.value);
    if (empty.length) return stopKsf('Please sign in to your account on this store (with your address saved) first.');
    // Shipping: free if offered, otherwise the cheapest (never Media Mail).
    const shipCost = r => {
      const t = (document.querySelector(`label[for="${r.id}"]`) || r.parentElement).textContent;
      if (/\bfree\b/i.test(t)) return 0;
      const pr = t.match(/\$\s?([\d,]+(?:\.\d{2})?)/g) || [];
      return pr.length ? parseFloat(pr[pr.length - 1].replace(/[$,\s]/g, '')) : Infinity;
    };
    const shipOpts = [...document.querySelectorAll('input[name^="shipping_method"]')].filter(r => r.type === 'radio' &&
      !/media mail/i.test((document.querySelector(`label[for="${r.id}"]`) || r.parentElement).textContent));
    let shipping = 'only shipping option';
    if (shipOpts.length) {
      const best = shipOpts.reduce((b, o) => shipCost(o) < shipCost(b) ? o : b, shipOpts[0]);
      if (!best.checked) { best.click(); await settle(); }
      shipping = shipCost(best) === 0 ? 'free shipping' : `cheapest shipping ($${shipCost(best).toFixed(2)})`;
    } else if (/free shipping/i.test((document.querySelector('.woocommerce-shipping-totals') || {}).textContent || '')) {
      shipping = 'free shipping';
    }
    const terms = document.querySelector('#terms');
    if (terms && !terms.checked) { terms.click(); await humanPause(); }
    // Payment: PayPal (TSA's card form is sealed, and it offers no Google Pay or Apple Pay).
    const pp = document.querySelector('input[name="payment_method"][value^="ppcp"]');
    setState(null);
    if (!pp) {
      const po = document.querySelector('#place_order');
      if (po) po.scrollIntoView({ block: 'center' });
      return banner("PayPal isn't offered here right now. Enter your card, then tap Place order.", 'stop');
    }
    for (const el of [document.querySelector(`label[for="${pp.id}"]`), pp, pp.closest('li')]) {
      if (pp.checked || !el) continue;
      el.click();
      await waitFor(() => pp.checked, 1500);
    }
    if (!pp.checked) return banner("couldn't select PayPal. Select it yourself, then tap its button.", 'stop');
    await settle();
    const ppBtn = await waitFor(() => { const el = document.querySelector('[id^="ppc-button-ppcp-gateway"], paypal-button, [id^="zoid-paypal-buttons"]'); return el && el.offsetParent !== null ? el : null; }, 30000);
    const target = ppBtn || document.querySelector('#place_order');
    if (!target) return banner('PayPal didn\'t load. Tap it yourself.', 'stop');
    target.scrollIntoView({ block: 'center' });
    target.style.outline = '4px solid #c9a24a';
    target.style.outlineOffset = '4px';
    banner(`ready. ${shipping[0].toUpperCase() + shipping.slice(1)}. Tap the PayPal button, then confirm in the PayPal window.`, 'done');
  }

  /* =================================================================
   * BLADE HQ (custom checkout): its own Add to Cart -> checkout ->
   * free/cheapest shipping -> stored card by last 4 -> Place Order
   * ================================================================= */
  const isBhq = host === 'www.bladehq.com';
  const bhqId = b => ((b && b.getAttribute('wire:click')) || '').match(/^addToCart\((\d+)\)$/);

  async function startBhq(addBtn, name) {
    const prev = getState();
    if (prev && Date.now() - prev.started < 15000) return; // ignore an accidental double tap
    setState({ bhq: true, name, started: Date.now(), instant: instant() });
    banner('adding to cart…');
    addBtn.click(); // Blade HQ's own Add to Cart
    // Its "Added to Cart" popup confirms it; move on the moment it shows.
    const ok = await waitFor(() => [...document.querySelectorAll('a[href$="/checkout"]')].find(a => a.offsetParent !== null) ||
      [...document.querySelectorAll('*')].find(e => e.offsetParent !== null && e.children.length < 3 && /^added to cart$/i.test((e.textContent || '').trim())), 30000);
    if (!ok) return stopKsf("Blade HQ didn't confirm the item was added. It may have just sold out.");
    banner('heading to checkout…');
    location.assign('/checkout');
  }

  function bhqButtons() {
    // Category pages: each in-stock card has Blade HQ's Add to Cart button.
    for (const card of document.querySelectorAll('.item-card')) {
      if (card.querySelector('.nwb-buy-now') || /out of stock|notify me/i.test(card.textContent)) continue;
      const add = [...card.querySelectorAll('button')].find(b => bhqId(b));
      if (!add) continue;
      const name = ([...card.querySelectorAll('a[href*="/item--"]')].map(a => a.textContent.trim()).find(Boolean) || '');
      card.appendChild(makeBtn(() => startBhq(add, name), true));
    }
    // Product page: the first visible Add to Cart outside a card.
    const main = [...document.querySelectorAll('button')].find(b => bhqId(b) && !b.closest('.item-card') && b.offsetParent !== null && !b.disabled);
    if (main && !(main.parentElement && main.parentElement.querySelector('.nwb-buy-now'))) {
      main.insertAdjacentElement('afterend', makeBtn(() => startBhq(main, (document.querySelector('h1') || {}).textContent || ''), false));
    }
  }

  async function bhqCheckout(st) {
    if (!location.pathname.startsWith('/checkout')) return;
    if (/thank you|order (number|confirmation)|order has been placed/i.test(document.body.innerText.slice(0, 3000)) && !document.querySelector('[wire\\:click="editAddress"]')) {
      setState(null); return banner('order placed. Check your email for the confirmation.', 'done');
    }
    banner('working through checkout…');
    const vis = e => e && e.offsetParent !== null;
    // Only this knife (plus free gifts) may be in the cart. Blade HQ's checkout doesn't link its items,
    // so read the cart page instead, in the background while shipping and payment are done.
    const mine = (st.name || '').replace(/\s+/g, ' ').trim();
    const cartCheck = fetch('/cart', { credentials: 'same-origin' }).then(r => r.text()).then(html => {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const names = [...new Set([...doc.querySelectorAll('a[href*="/item--"]')].map(a => a.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean))];
      const paid = names.filter(t => !/\bfree\b/i.test(t));
      if (!paid.length) return 'empty';
      return paid.some(t => mine && t !== mine && !mine.startsWith(t) && !t.startsWith(mine)) ? 'others' : 'ok';
    }).catch(() => 'unknown');
    // Shipping: free if offered, otherwise the cheapest.
    const opts = await waitFor(() => { const o = [...document.querySelectorAll('[wire\\:click^="selectShippingMethod"]')].filter(vis); return o.length ? o : null; });
    if (!opts) return stopKsf("Blade HQ's shipping options didn't load.");
    const cost = d => /\bfree\b/i.test(d.textContent) ? 0 : ((m => m.length ? parseFloat(m[m.length - 1].replace(/[$,\s]/g, '')) : Infinity)(d.textContent.match(/\$\s?[\d,]+(?:\.\d{2})?/g) || []));
    const best = opts.reduce((b, o) => cost(o) < cost(b) ? o : b, opts[0]);
    const shipping = cost(best) === 0 ? 'Free shipping' : `Cheapest shipping ($${cost(best).toFixed(2)})`;
    await humanPause();
    best.click();
    // Payment: the store remembers its own selection; make sure it's the card ending in your last 4.
    const editPay = await waitFor(() => { const e = document.querySelector('[wire\\:click="editPayment"]'); return vis(e) ? e : null; });
    if (!editPay) return stopKsf("Blade HQ's payment step didn't load.");
    const l4 = cardLast4();
    const current = () => { let c = document.querySelector('[wire\\:click="editPayment"]'); for (let i = 0; i < 6 && c && !/ending/i.test(c.innerText); i++) c = c.parentElement; return c ? c.innerText.replace(/\s+/g, ' ') : ''; };
    const good = () => { const t = current(); const m = t.match(/ending in\s*(\d{4})/i); return m && !/expired/i.test(t) && (!l4 || m[1] === l4) ? m[1] : null; };
    if (!good()) {
      editPay.click();
      const want = await waitFor(() => [...document.querySelectorAll('[wire\\:click^="selectCreditCard"]')].filter(vis)
        .find(e => !/expired/i.test(e.innerText) && (!l4 || new RegExp('ending in\\s*' + l4, 'i').test(e.innerText.replace(/\s+/g, ' ')))), 15000);
      if (!want) {
        setState(null);
        return banner(l4 ? `no valid stored card ending ${l4} on Blade HQ. Choose a payment method, then tap Place Order.` : 'no valid stored card on Blade HQ. Choose a payment method, then tap Place Order.', 'stop');
      }
      want.click();
      if (!await waitFor(() => good(), 15000)) return stopKsf("Blade HQ didn't switch to your card.");
    }
    const which = good();
    const place = await waitFor(() => [...document.querySelectorAll('button')].find(b => vis(b) && !b.disabled && /place order/i.test(b.textContent)));
    setState(null);
    // Tick Blade HQ's "I acknowledge ... Terms & Conditions ..." box, part of placing the order you started.
    const ack = () => document.querySelector('input[type="checkbox"][wire\\:model="termsVerification"], input[type="checkbox"][wire\\:model\\.live="termsVerification"]') ||
      [...document.querySelectorAll('input[type="checkbox"]')].find(c => /i acknowledge/i.test(((c.id && document.querySelector(`label[for="${c.id}"]`)) || c.closest('label') || c.parentElement).textContent));
    if (ack() && !ack().checked) {
      ack().click();
      if (!await waitFor(() => ack() && ack().checked, 10000)) return banner("couldn't tick the terms box. Tick it, then tap Place Order.", 'stop');
    }
    const cart = await cartCheck;
    if (cart === 'others') return banner('stopped: your cart has other items in it too. Remove them, then tap Place Order.', 'stop');
    if (cart === 'empty') return banner("stopped: your cart looks empty. The item may have just sold out.", 'stop');
    if (cart === 'unknown' && st.instant) return banner("couldn't double-check your cart, so I didn't place the order. Review it and tap Place Order.", 'stop');
    if (!place) return banner("Blade HQ's Place Order button didn't become ready. Tap it when it does.", 'stop');
    if (!st.instant) {
      place.scrollIntoView({ block: 'center' });
      place.style.outline = '4px solid #c9a24a';
      place.style.outlineOffset = '4px';
      return banner(`ready. ${shipping}, stored card ending ${which}. Review and tap Place Order.`, 'done');
    }
    await humanPause();
    banner('placing order…');
    place.click();
  }

  /* =================================================================
   * CIRCLE A KNIVES (GoDaddy store): Add to Cart -> cart panel -> Google Pay
   * (The product page's own "Buy with GPay" errors out, so the cart's Google Pay is used.)
   * No account needed: Google Pay supplies card and address.
   * ================================================================= */
  const isCircleA = host === 'circleaknives.com';
  const caCount = () => parseInt(((document.querySelector('[data-aid="CART_ICON_COUNT"]') || {}).textContent || '0').replace(/\D/g, ''), 10) || 0;
  const caCartGpay = () => [...document.querySelectorAll('button[aria-label="Google Pay"]')].find(b => b.getClientRects().length && b.closest('[data-aid="cart-drawer"]'));

  async function caBuy(fromTap) {
    const add = document.querySelector('[data-aid="ADD_TO_CART"]');
    if (!add || add.disabled) return banner('this one is out of stock.', 'stop');
    // Anything already in the cart would be bought too, so stop rather than add to it.
    if (caCount() > 0) return banner('your cart already has something in it. Remove it, then tap Buy now again.', 'stop');
    banner('adding to cart…');
    add.click();
    const g = await waitFor(() => caCartGpay(), 30000);
    if (!g) return banner("the cart didn't open. Tap the cart icon, then Google Pay.", 'stop');
    const lines = document.querySelectorAll('[data-aid="cart-drawer"] [data-aid="cart-line-item"]');
    const qty = (document.querySelector('[data-aid="cart-drawer"] [data-aid="cart-line-item"] input[aria-label^="Quantity"]') || {}).value;
    if (lines.length !== 1 || (qty && qty !== '1')) return banner('your cart has more than this one knife in it. Fix the cart, then tap Google Pay.', 'stop');
    g.scrollIntoView({ block: 'center' });
    g.style.outline = '4px solid #c9a24a';
    g.style.outlineOffset = '4px';
    if (fromTap) {
      // Still within your Buy now tap (Google allows a few seconds), so this may open Google's sheet directly.
      g.click();
      banner('opening Google Pay… If it didn\'t open, tap Google Pay in the cart. Check shipping and card on Google\'s sheet, then tap Pay.', 'done');
    } else {
      banner('ready. Tap Google Pay in the cart, check shipping and card on Google\'s sheet, then tap Pay.', 'done');
    }
  }

  function circleButtons() {
    // Product page: Buy now next to Add to Cart.
    const add = document.querySelector('[data-aid="ADD_TO_CART"]');
    if (add && !add.disabled && !document.querySelector('.nwb-buy-now[data-ca="product"]')) {
      const b = makeBtn(() => { caBuy(true).finally(() => setTimeout(() => { b.disabled = false; paintBuyButton(b); }, 1500)); }, false);
      b.dataset.ca = 'product';
      add.insertAdjacentElement('afterend', b);
    }
    // Category pages: in-stock cards open the product page and add to cart there.
    for (const a of document.querySelectorAll('a[href*="/shop/ols/products/"]')) {
      if (!/\$\d/.test(a.textContent) || /out of stock|sold out/i.test(a.textContent)) continue;
      const holder = a.parentElement;
      if (!holder || holder.querySelector('.nwb-buy-now')) continue;
      holder.appendChild(makeBtn(() => {
        GM_setValue('caReady', { path: new URL(a.href).pathname, ts: Date.now() });
        location.assign(a.href);
      }, true));
    }
  }

  async function circleProductReady() {
    const r = GM_getValue('caReady', null);
    if (!r || r.path !== location.pathname || Date.now() - r.ts > 60000) return;
    GM_setValue('caReady', null);
    await waitFor(() => { const b = document.querySelector('[data-aid="ADD_TO_CART"]'); return b && b.getClientRects().length; });
    caBuy(false); // a fresh page can't reuse your earlier tap, so Google Pay waits for yours
  }

  /* =================================================================
   * GP KNIVES (Magento): add to cart -> checkout (shipping, Next) ->
   * stored card by last 4 -> Place Order
   * ================================================================= */
  const isGp = host === 'www.gpknives.com';
  const gpCartCount = async () => {
    const j = await (await fetch('/customer/section/load/?sections=cart&force_new_section_timestamp=true&_=' + Date.now(), { credentials: 'same-origin' })).json();
    return Number((j.cart || {}).summary_count || 0);
  };

  async function startGp(form) {
    const prev = getState();
    if (prev && Date.now() - prev.started < 15000) return; // ignore an accidental double tap
    setState({ gp: true, started: Date.now(), instant: instant() });
    banner('adding to cart…');
    try {
      if (await gpCartCount() > 0) return stopKsf('Your cart already has something in it, so I stopped to avoid buying that too.');
      const fd = new FormData(form);
      const pid = (form.getAttribute('action').match(/product\/(\d+)/) || [])[1] || (form.querySelector('input[name="product"]') || {}).value;
      if (pid) fd.set('product', pid);
      fd.set('qty', '1');
      const r = await fetch(form.action, { method: 'POST', credentials: 'same-origin', body: fd, headers: { 'X-Requested-With': 'XMLHttpRequest' } });
      if (!r.ok || await gpCartCount() < 1) return stopKsf("Couldn't add it to the cart. It may have just sold out.");
      banner('heading to checkout…');
      location.assign('/checkout/');
    } catch (e) { stopKsf("Couldn't reach the store's cart."); }
  }

  function gpButtons() {
    const pf = document.querySelector('#product_addtocart_form');
    const pbtn = pf && pf.querySelector('#product-addtocart-button');
    if (pbtn && !pbtn.disabled && !pf.querySelector('.nwb-buy-now')) pbtn.insertAdjacentElement('afterend', makeBtn(() => startGp(pf), false));
    for (const li of document.querySelectorAll('li.product-item')) {
      const f = li.querySelector('form[action*="checkout/cart/add"]');
      if (!f || li.querySelector('.nwb-buy-now') || /out of stock|sold out/i.test(li.textContent)) continue;
      (f.parentElement || li).appendChild(makeBtn(() => startGp(f), true));
    }
  }

  async function gpCheckout(st) {
    const vis = e => e && e.offsetParent !== null;
    if (/\/checkout\/onepage\/success/.test(location.pathname)) { setState(null); return banner('order placed. Check your email for the confirmation.', 'done'); }
    if (!/^\/checkout\/?$/.test(location.pathname)) return;
    const busy = () => [...document.querySelectorAll('.loading-mask')].some(vis);
    banner('working through checkout…');
    // Shipping step: the account's saved address must be selected.
    const step = await waitFor(() => location.hash === '#payment' || document.querySelector('#checkout-shipping-method-load input[type="radio"], .shipping-address-item.selected-item'));
    if (!step) return stopKsf("The checkout page didn't load.");
    if (location.hash !== '#payment') {
      if (!document.querySelector('.shipping-address-item.selected-item')) {
        if (!await waitFor(() => document.querySelector('.shipping-address-item.selected-item'), 8000)) return stopKsf('Please sign in to your GP Knives account (with your address saved) first.');
      }
      const rates = await waitFor(() => { const r = [...document.querySelectorAll('#checkout-shipping-method-load input[type="radio"]')]; return r.length && !busy() ? r : null; });
      if (!rates) return stopKsf("GP Knives' shipping options didn't load.");
      const cost = r => { const row = r.closest('tr') || r.parentElement; const t = row.textContent; if (/\bfree\b/i.test(t)) return 0; const m = t.match(/\$\s?[\d,]+(?:\.\d{2})?/g) || []; return m.length ? parseFloat(m[0].replace(/[$,\s]/g, '')) : Infinity; };
      const usable = rates.filter(r => !/media mail/i.test((r.closest('tr') || r.parentElement).textContent));
      const best = usable.reduce((b, o) => cost(o) < cost(b) ? o : b, usable[0]);
      if (!best.checked) { best.click(); await waitFor(() => best.checked && !busy()); }
      st.shipping = cost(best) === 0 ? 'Free shipping' : `Cheapest shipping ($${cost(best).toFixed(2)})`;
      const next = await waitFor(() => { const b = document.querySelector('button[data-role="opc-continue"]'); return vis(b) && !b.disabled && !busy() ? b : null; });
      if (!next) return stopKsf("GP Knives' Next button didn't become ready.");
      await humanPause();
      next.click();
    }
    // Payment step. On bigger orders GP Knives also offers Sezzle, and then no method is pre-selected,
    // so choose Credit Card (the stored-card method) if it isn't already.
    await waitFor(() => location.hash === '#payment' && !busy() && document.querySelector('.payment-method'));
    const ccRadio = () => document.querySelector('.payment-method input[type="radio"][value="authnetcim"], .payment-method input#authnetcim') ||
      [...document.querySelectorAll('.payment-method input[type="radio"]')].find(r => /credit card/i.test((r.closest('.payment-method') || r.parentElement).textContent));
    if (!document.querySelector('.payment-method._active') || !(ccRadio() || {}).checked) {
      const r = await waitFor(() => ccRadio(), 15000);
      if (!r) return stopKsf("GP Knives' credit card option didn't load.");
      for (const el of [document.querySelector(`label[for="${r.id}"]`), r, r.closest('.payment-method-title')]) {
        if (r.checked || !el) continue;
        el.click();
        await waitFor(() => r.checked, 1500);
      }
      if (!r.checked) return stopKsf("Couldn't select Credit Card.");
    }
    const pay = await waitFor(() => !busy() && document.querySelector('.payment-method._active') ? document.querySelector('.payment-method._active') : null);
    if (!pay) return stopKsf("GP Knives' payment step didn't load.");
    const l4 = cardLast4();
    const sel = await waitFor(() => pay.querySelector('select[name="payment[card_id]"]'), 10000);
    setState(null);
    if (!sel) return banner('no stored card on GP Knives. Enter your card, then tap Place Order.', 'stop');
    const opt = [...sel.options].find(o => /X{2,}-?\d{4}/i.test(o.text) && (!l4 || o.text.includes(l4)));
    if (!opt) return banner(l4 ? `no stored card ending ${l4} on GP Knives. Choose a card, then tap Place Order.` : 'no stored card on GP Knives. Choose a card, then tap Place Order.', 'stop');
    if (sel.value !== opt.value) { sel.value = opt.value; sel.dispatchEvent(new Event('change', { bubbles: true })); await waitFor(() => !busy(), 15000); }
    const which = (opt.text.match(/(\d{4})\s*\(/) || opt.text.match(/(\d{4})/) || [])[1] || '';
    const place = await waitFor(() => { const b = pay.querySelector('button.action.primary.checkout, button[type="submit"].checkout'); return vis(b) && !b.disabled && !busy() ? b : null; });
    if (!place) return banner("GP Knives' Place Order button didn't become ready. Tap it when it does.", 'stop');
    const shipping = st.shipping ? st.shipping + ', ' : '';
    if (!st.instant) {
      place.scrollIntoView({ block: 'center' });
      place.style.outline = '4px solid #c9a24a';
      place.style.outlineOffset = '4px';
      return banner(`ready. ${shipping}stored card ending ${which}. Review and tap Place Order.`, 'done');
    }
    await humanPause();
    banner('placing order… (if a "prove you\'re human" check pops up, solve it and the order continues)');
    place.click();
  }

  /* ---------------- start ---------------- */
  if (isShopPay) { shopPayCheckout(); return; }

  if (isKsf) {
    const linkPid = new URLSearchParams(location.search).get('nwbbuy');   // alert links still work
    if (linkPid && /^\d+$/.test(linkPid)) { startKsf(linkPid); return; }
    const st = getState();
    if (st && Date.now() - st.started < 10 * 60000) { ksfFlow(st); return; }
    if (st) setState(null);
    if (!location.pathname.startsWith('/checkout') && !location.pathname.startsWith('/cart.php')) { addSettings(); observe(ksfButtons); }
    return;
  }

  if (isGp) {
    const st = getState();
    if (st && st.gp && Date.now() - st.started < 10 * 60000 && /^\/checkout\b/.test(location.pathname)) { gpCheckout(st); return; }
    if (st && st.gp && Date.now() - st.started > 60000) setState(null);
    if (!/^\/checkout\b/.test(location.pathname)) { addSettings(); observe(gpButtons); }
    return;
  }

  if (isCircleA) {
    if (/\/checkout|\/cart/.test(location.pathname)) return;
    addSettings();
    observe(circleButtons);
    if (/\/shop\/ols\/products\//.test(location.pathname)) circleProductReady();
    return;
  }

  if (isBhq) {
    const st = getState();
    if (st && st.bhq && Date.now() - st.started < 10 * 60000 && location.pathname.startsWith('/checkout')) { bhqCheckout(st); return; }
    if (st && !(st.bhq && Date.now() - st.started < 60000)) setState(null);
    if (!/^\/(checkout|cart)\b/.test(location.pathname)) { addSettings(); observe(bhqButtons); }
    return;
  }

  if (isWoo) {
    const st = getState();
    if (st && st.woo && Date.now() - st.started < 10 * 60000) { wooCheckout(st); return; }
    if (st) setState(null);
    if (!/^\/(checkout|cart)\b/.test(location.pathname)) { addSettings(); observe(wooButtons); }
    return;
  }

  if (isShopify) {
    if (/\/checkouts?\//.test(location.pathname) || location.pathname.startsWith('/cart')) return;
    addSettings();
    let busy = false;
    observe(() => { if (busy) return; busy = true; shopifyButtons().finally(() => { busy = false; }); });
  }
})();
