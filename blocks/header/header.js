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
          <span class="fr-bag-pill" id="fr-bag-pill" aria-live="polite">Bag (0)</span>
        </div>
      </nav>`;
    let bagCount = 0;
    const bagEl = block.querySelector('#fr-bag-pill');
    window.addEventListener('a2ui:commerce:addToCart', (e) => {
      bagCount += Number(e.detail?.count || 0);
      if (bagEl) bagEl.textContent = `Bag (${bagCount})`;
    });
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
        <a href="/tools/a2ui-studio/studio.html?demo=1">Experience Workspace Panel</a>
        <a href="https://github.com/AEMXSC/aem-a2ui-kit" target="_blank" rel="noopener">GitHub</a>
      </div>
    </nav>`;
}
