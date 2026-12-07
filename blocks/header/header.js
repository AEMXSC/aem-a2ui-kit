/**
 * Brand-aware AEM EDS Header block.
 * Adapts to page metadata `brand` (frescopa | securbank | spectrum/default).
 */
export default function decorate(block) {
  const brand = (document.body.dataset.brand || 'spectrum').toLowerCase();
  block.textContent = '';

  if (brand === 'frescopa') {
    block.className = 'header block header-frescopa';
    block.innerHTML = `
      <nav class="site-nav fr-nav" aria-label="Fréscopa navigation">
        <a class="fr-logo" href="/frescopa" aria-label="Fréscopa home">
          <img src="/assets/frescopa/frescopa-logo-light.svg" alt="Fréscopa" />
        </a>
        <div class="fr-nav-links">
          <a href="/frescopa#finder">Coffee Finder</a>
          <a href="/frescopa#kind-by-design">Our Craft</a>
          <a href="/">Kit Hub</a>
          <a href="/securbank">SecurBank</a>
          <a href="/spectrum">Spectrum 2</a>
          <a href="/mobile">Mobile</a>
          <button type="button" class="fr-bag-pill" id="fr-bag-pill" aria-expanded="false" aria-controls="fr-mini-cart">Bag (0)</button>
        </div>
      </nav>
      <aside class="fr-mini-cart" id="fr-mini-cart" hidden aria-label="Shopping bag"></aside>`;

    const bagItems = new Map();
    const bagBtn = block.querySelector('#fr-bag-pill');
    const drawer = block.querySelector('#fr-mini-cart');

    const renderBag = (open = null) => {
      const list = [...bagItems.values()];
      const count = list.reduce((s, i) => s + i.quantity, 0);
      const rawTotal = list.reduce((s, i) => s + i.price * i.quantity, 0);
      const discount = list.length >= 2 ? Math.round(rawTotal * 0.15) : 0;
      const total = Math.max(0, rawTotal - discount);

      bagBtn.textContent = `Bag (${count})`;
      if (open !== null) {
        drawer.hidden = !open;
        bagBtn.setAttribute('aria-expanded', String(open));
      }

      if (!list.length) {
        drawer.innerHTML = `
          <div class="fr-cart-head"><strong>Your Fréscopa Bag</strong><button type="button" class="fr-cart-close" aria-label="Close">×</button></div>
          <p class="fr-cart-empty">Your bag is empty. Select items below and click <strong>Add bundle to bag</strong>.</p>`;
      } else {
        const rows = list.map((i) => `
          <li>
            <div><strong>${i.title}</strong><span>SKU ${i.sku} · Qty ${i.quantity}</span></div>
            <div class="fr-cart-right"><strong>$${(i.price * i.quantity).toLocaleString('en-US')}</strong></div>
          </li>`).join('');
        drawer.innerHTML = `
          <div class="fr-cart-head"><strong>Your Fréscopa Bag (${count})</strong><button type="button" class="fr-cart-close" aria-label="Close">×</button></div>
          <ul class="fr-cart-list">${rows}</ul>
          <div class="fr-cart-foot">
            ${discount > 0 ? `<div class="fr-cart-line"><span>15% Bundle savings</span><span>-$${discount.toLocaleString('en-US')}</span></div>` : ''}
            <div class="fr-cart-line fr-cart-total"><span>Total</span><strong>$${total.toLocaleString('en-US')}</strong></div>
            <div class="fr-cart-actions">
              <button type="button" class="fr-cart-clear">Clear bag</button>
              <button type="button" class="fr-cart-checkout">Checkout</button>
            </div>
          </div>`;
      }

      drawer.querySelector('.fr-cart-close')?.addEventListener('click', () => renderBag(false));
      drawer.querySelector('.fr-cart-clear')?.addEventListener('click', () => { bagItems.clear(); renderBag(true); });
      drawer.querySelector('.fr-cart-checkout')?.addEventListener('click', () => {
        drawer.innerHTML = `
          <div class="fr-cart-head"><strong>Order Confirmed (Demo)</strong><button type="button" class="fr-cart-close" aria-label="Close">×</button></div>
          <p class="fr-cart-empty">Sent ${count} item(s) ($${total.toLocaleString('en-US')}) to Adobe Commerce checkout and recorded an AEM Optel <code>convert</code> checkpoint.</p>`;
        bagItems.clear();
        bagBtn.textContent = 'Bag (0)';
        drawer.querySelector('.fr-cart-close')?.addEventListener('click', () => renderBag(false));
      });
    };

    bagBtn.addEventListener('click', () => renderBag(drawer.hidden));
    window.addEventListener('a2ui:commerce:addToCart', (e) => {
      for (const item of e.detail?.items || []) {
        const prev = bagItems.get(item.sku);
        bagItems.set(item.sku, prev ? { ...prev, quantity: prev.quantity + item.quantity } : { ...item });
      }
      renderBag(true);
    });
    renderBag(false);
    return;
  }

  if (brand === 'securbank') {
    block.className = 'header block header-securbank';
    block.innerHTML = `
      <nav class="site-nav sb-nav" aria-label="SecurBank navigation">
        <a class="sb-brand" href="/securbank" aria-label="SecurBank home">
          <img src="/assets/securbank/securbank_logo.svg" alt="SecurBank" />
        </a>
        <div class="sb-nav-links">
          <a href="/securbank" aria-current="page">Mortgages</a>
          <a href="/securbank#offers">Credit Cards</a>
          <a href="/">Kit Hub</a>
          <a href="/frescopa">Fréscopa</a>
          <a href="/spectrum">Spectrum 2</a>
          <a href="/mobile">Mobile</a>
        </div>
        <a class="sb-login" href="/tools/a2ui-studio/studio.html?demo=1&preset=securbank">Log in</a>
      </nav>`;
    return;
  }

  block.className = 'header block header-spectrum';
  block.innerHTML = `
    <nav class="site-nav s2-shell-inner" aria-label="Primary">
      <a class="s2-brand" href="/">
        <svg class="s2-adobe-mark" viewBox="0 0 30 26" aria-hidden="true">
          <polygon fill="#EB1000" points="11.5,0 0,0 0,26" />
          <polygon fill="#EB1000" points="18.5,0 30,0 30,26" />
          <polygon fill="#EB1000" points="15,9.6 22.1,26 17.5,26 15.3,20.7 10.6,20.7" />
        </svg>
        <span>Adobe Experience Manager</span>
        <span class="s2-brand-divider" aria-hidden="true"></span>
        <span class="s2-brand-sub">A2UI Starter Kit</span>
      </a>
      <div class="s2-nav">
        <a href="/frescopa">Fréscopa</a>
        <a href="/securbank">SecurBank</a>
        <a href="/spectrum">Spectrum 2</a>
        <a href="/mobile">Mobile</a>
        <a href="/tools/a2ui-studio/studio.html?demo=1">A2UI Studio</a>
        <a href="https://github.com/AEMXSC/aem-a2ui-kit" target="_blank" rel="noopener">GitHub</a>
      </div>
    </nav>`;
}
