/* Product page add-ons: smart Complete the look, Bundle the fit, Keep shopping tabs + quick filters.
   Loaded only on product templates (layout/theme.liquid). Relies on window.theme.cart / drawers / formatMoney
   from global.js, and on global.js's delegated [data-quick-add] handler for card size buttons. */
(() => {
  const qs = (s, c = document) => c.querySelector(s);
  const qsa = (s, c = document) => Array.from(c.querySelectorAll(s));
  const money = (cents) => (window.theme && window.theme.formatMoney) ? window.theme.formatMoney(cents) : (cents / 100).toFixed(2);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fetchHtml = (url) => fetch(url, { credentials: 'same-origin' }).then(r => { if (!r.ok) throw new Error(r.status); return r.text(); });
  const parse = (html, sel) => { const d = document.createElement('div'); d.innerHTML = html; return qs(sel, d); };
  const openCart = (trigger) => {
    const t = window.theme || {};
    if (t.settings && t.settings.cartType === 'page') { window.location.href = t.routes.cart; return; }
    if (t.drawers && t.drawers.open) t.drawers.open('CartDrawer', trigger);
  };

  /* ---------- Complete the look: merchant picks first, related top-up ---------- */
  qsa('[data-ctl]').forEach(async (wrap) => {
    const track = qs('[data-ctl-track]', wrap);
    if (!track) return;
    const max = parseInt(wrap.dataset.max || '12', 10);
    const min = parseInt(wrap.dataset.min || '8', 10);
    const have = () => new Set(qsa('[data-rec-item]', track).map(el => el.getAttribute('data-rec-item')));
    const merge = (html, prepend) => {
      const box = parse(html, '[data-rec-cards]');
      if (!box) return 0;
      const seen = have();
      const items = qsa('[data-rec-item]', box).filter(el => !seen.has(el.getAttribute('data-rec-item')));
      const room = Math.max(0, max - seen.size);
      const take = prepend ? items : items.slice(0, room);
      if (prepend) take.slice().reverse().forEach(el => track.prepend(el)); else take.forEach(el => track.append(el));
      if (prepend) { const all = qsa('[data-rec-item]', track); all.slice(max).forEach(el => el.remove()); }
      return take.length;
    };
    try { merge(await fetchHtml(wrap.dataset.compUrl), true); } catch (e) { /* no complementary picks set up */ }
    if (have().size < min) { try { merge(await fetchHtml(wrap.dataset.relUrl), false); } catch (e) { /* ignore */ } }
    // don't repeat the pieces already offered in Bundle the fit, as long as the row stays full enough
    const inBundle = new Set(qsa('[data-fbt] [data-product-id]').map(el => el.getAttribute('data-product-id')));
    const dupes = qsa('[data-rec-item]', track).filter(el => inBundle.has(el.getAttribute('data-rec-item')));
    if (have().size - dupes.length >= 4) dupes.forEach(el => el.remove());
    if (have().size === 0) { wrap.hidden = true; return; }
    track.dispatchEvent(new Event('scroll'));
    qsa('.reveal, .reveal-stagger', wrap).forEach(el => el.classList.add('is-visible'));
  });

  /* ---------- Bundle the fit ---------- */
  qsa('[data-fbt]').forEach((box) => {
    const mainItem = qs('[data-fbt-main]', box);
    const mainForm = qs('form[data-product-form]');
    const variantsEl = qs('[data-variants-json]');
    const variants = variantsEl ? JSON.parse(variantsEl.textContent || '[]') : [];
    const totalEl = qs('[data-fbt-total]', box);
    const btn = qs('[data-fbt-add]', box);
    const errEl = qs('[data-fbt-error]', box);
    const label = btn.getAttribute('data-label') || btn.textContent;
    const items = () => qsa('[data-fbt-item]', box);
    const included = (item) => item.hasAttribute('data-fbt-main') || (qs('[data-fbt-toggle]', item) || {}).checked;

    const syncMain = () => {
      const id = mainForm && qs('[name="id"]', mainForm) ? qs('[name="id"]', mainForm).value : '';
      const v = variants.find(x => String(x.id) === String(id));
      if (v && mainItem) { mainItem.dataset.price = v.price; qs('[data-fbt-price]', mainItem).textContent = money(v.price); }
    };
    const update = () => {
      let total = 0; let count = 0;
      items().forEach(item => {
        const sel = qs('select[data-fbt-variant]', item);
        if (sel) { const o = sel.selectedOptions[0]; if (o) { item.dataset.price = o.dataset.price; qs('[data-fbt-price]', item).textContent = money(o.dataset.price); } }
        item.classList.toggle('is-off', !included(item));
        if (included(item)) { total += parseInt(item.dataset.price || '0', 10); count += 1; }
      });
      totalEl.textContent = money(total);
      btn.textContent = label.replace('[count]', count);
      btn.disabled = count < 1;
    };
    box.addEventListener('change', update);
    // the buy panel sets the variant id without a change event, so re-read it after any interaction there
    if (mainForm) ['click', 'change'].forEach(ev => mainForm.addEventListener(ev, () => setTimeout(() => { syncMain(); update(); }, 0)));
    syncMain(); update();

    btn.addEventListener('click', async () => {
      errEl.hidden = true;
      const mainId = mainForm && qs('[name="id"]', mainForm) ? qs('[name="id"]', mainForm).value : '';
      if (!mainId) {
        errEl.textContent = (mainForm && mainForm.dataset.chooseSize) || 'Choose a size above first';
        errEl.hidden = false;
        const picker = qs('[data-variant-picker]');
        if (picker) picker.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
        return;
      }
      const payload = [{ id: Number(mainId), quantity: 1 }];
      items().forEach(item => {
        if (item.hasAttribute('data-fbt-main') || !included(item)) return;
        const v = qs('[data-fbt-variant]', item);
        if (v && v.value) payload.push({ id: Number(v.value), quantity: 1 });
      });
      btn.classList.add('btn--loading'); btn.setAttribute('aria-busy', 'true');
      try {
        const res = await fetch(window.theme.routes.cartAdd + '.js', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ items: payload }) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.description || data.message || 'Could not add to basket');
        if (window.theme.cart && window.theme.cart.refresh) await window.theme.cart.refresh();
        document.dispatchEvent(new CustomEvent('cart:added', { detail: { bundle: true } }));
        openCart(btn);
      } catch (err) {
        errEl.textContent = err.message; errEl.hidden = false;
      } finally {
        btn.classList.remove('btn--loading'); btn.removeAttribute('aria-busy');
      }
    });
  });

  /* ---------- Keep shopping: tabs, quick filters, sort ---------- */
  qsa('[data-sm]').forEach((sec) => {
    const tabs = qsa('[data-sm-tab]', sec);
    const panel = qs('[data-sm-panel]', sec);
    const grid = qs('[data-sm-grid]', sec);
    const empty = qs('[data-sm-empty]', sec);
    const countEl = qs('[data-sm-count]', sec);
    const sortSel = qs('[data-sm-sort]', sec);
    const allLink = qs('[data-sm-all]', sec);
    const allLabel = qs('[data-sm-all-label]', sec);
    const clearBtns = qsa('[data-sm-clear]', sec);
    const exclude = sec.getAttribute('data-exclude');
    const cache = new Map();
    const state = { new: false, sale: false, sizes: new Set() };
    const norm = (s) => s.toUpperCase().replace(/^XXXL$/, '3XL').replace(/^XXL$/, '2XL');

    if (tabs[0]) cache.set(tabs[0].dataset.url, grid.innerHTML);

    const apply = () => {
      const cards = qsa('[data-sm-item]', grid);
      let shown = 0;
      cards.forEach(c => {
        const sizes = (c.dataset.sizes || '').split('|').filter(Boolean).map(norm);
        let ok = true;
        if (state.new && c.dataset.new !== '1') ok = false;
        if (state.sale && c.dataset.sale !== '1') ok = false;
        if (ok && state.sizes.size) ok = [...state.sizes].some(sz => sizes.includes(norm(sz)));
        c.hidden = !ok;
        if (ok) shown += 1;
      });
      const mode = sortSel ? sortSel.value : 'featured';
      const key = (c) => mode === 'featured' ? parseInt(c.dataset.index, 10) : parseInt(c.dataset.price, 10);
      cards.sort((a, b) => mode === 'price-desc' ? key(b) - key(a) : key(a) - key(b)).forEach(c => grid.append(c));
      const filtering = state.new || state.sale || state.sizes.size > 0;
      clearBtns.forEach(b => { if (!b.closest('[data-sm-empty]')) b.hidden = !filtering; });
      empty.hidden = shown > 0;
      countEl.textContent = cards.length ? `${shown} ${shown === 1 ? 'piece' : 'pieces'}` : '';
    };

    const load = async (tab) => {
      const url = tab.dataset.url;
      tabs.forEach(t => { const on = t === tab; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; });
      panel.setAttribute('aria-labelledby', tab.id);
      if (allLink) allLink.href = tab.dataset.all;
      if (allLabel) allLabel.textContent = tab.dataset.label;
      if (!cache.has(url)) {
        panel.classList.add('is-loading'); panel.setAttribute('aria-busy', 'true');
        try {
          const box = parse(await fetchHtml(url + (url.includes('?') ? '&' : '?') + 'section_id=shop-panel'), '[data-sm-cards]');
          if (box && exclude) qsa('[data-product-id="' + exclude + '"]', box).forEach(card => card.closest('[data-sm-item]')?.remove());
          cache.set(url, box ? box.innerHTML : '');
        } catch (e) { cache.set(url, ''); }
        panel.classList.remove('is-loading'); panel.removeAttribute('aria-busy');
      }
      grid.innerHTML = cache.get(url);
      apply();
    };

    tabs.forEach((tab, i) => {
      tab.addEventListener('click', () => load(tab));
      tab.addEventListener('keydown', (e) => {
        const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!dir) return;
        e.preventDefault();
        const next = tabs[(i + dir + tabs.length) % tabs.length];
        next.focus(); load(next);
      });
    });

    sec.addEventListener('click', (e) => {
      const f = e.target.closest('[data-sm-filter]');
      const sz = e.target.closest('[data-sm-size]');
      const clr = e.target.closest('[data-sm-clear]');
      if (f) { const k = f.dataset.smFilter; state[k] = !state[k]; f.setAttribute('aria-pressed', state[k]); apply(); }
      if (sz) { const v = sz.dataset.smSize; state.sizes.has(v) ? state.sizes.delete(v) : state.sizes.add(v); sz.setAttribute('aria-pressed', state.sizes.has(v)); apply(); }
      if (clr) { state.new = false; state.sale = false; state.sizes.clear(); qsa('[aria-pressed]', sec).forEach(b => b.setAttribute('aria-pressed', 'false')); apply(); }
    });
    sortSel?.addEventListener('change', apply);
    apply();
  });
})();
