/**
 * Brand-aware AEM EDS Footer block.
 */
export default function decorate(block) {
  const brand = (document.body.dataset.brand || 'spectrum').toLowerCase();
  block.textContent = '';

  if (brand === 'frescopa') {
    block.className = 'footer block footer-frescopa';
    block.innerHTML = `
      <div class="fr-footer-inner">
        <img src="/assets/frescopa/frescopa-logo-light.svg" alt="Fréscopa" />
        <span>Fréscopa is a fictitious Adobe demonstration brand · AEM Edge Delivery Services + A2UI v1.0</span>
      </div>`;
    return;
  }

  if (brand === 'securbank') {
    block.className = 'footer block footer-securbank';
    block.innerHTML = `
      <div class="sb-footer-grid">
        <div>
          <img src="/assets/securbank/securbank_logo.svg" alt="SecurBank" />
          <p class="sb-footer-note">SecurBank is a fictitious bank created by Adobe for AEM Edge Delivery Services demonstrations. No real financial products are offered.</p>
        </div>
        <div><h4>Products</h4><ul><li><a href="/securbank">Mortgages</a></li><li><a href="/securbank#offers">Credit Cards</a></li><li><a href="/securbank#offers">Savings</a></li></ul></div>
        <div><h4>Demos</h4><ul><li><a href="/">Kit Hub</a></li><li><a href="/frescopa">Fréscopa</a></li><li><a href="/spectrum">Spectrum 2</a></li></ul></div>
        <div><h4>Experience Workspace</h4><ul><li><a href="/tools/a2ui-studio/studio.html?demo=1&preset=securbank">A2UI Studio</a></li><li><a href="https://github.com/AEMXSC/aem-a2ui-kit" target="_blank" rel="noopener">GitHub</a></li></ul></div>
      </div>`;
    return;
  }

  block.className = 'footer block footer-spectrum';
  block.innerHTML = `
    <div class="s2-footer-inner">
      <span>AEM Expert Solution Consulting · Apache-2.0</span>
      <span>Fréscopa and SecurBank are fictitious Adobe demonstration brands.</span>
    </div>`;
}
