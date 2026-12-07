import {
  buildBlock,
  decorateBlock,
  decorateIcons,
  decorateSections,
  decorateBlocks,
  decorateTemplateAndTheme,
  getMetadata,
  loadBlock,
  loadSections,
  loadCSS,
  sampleRUM,
} from './aem.js';

export function decorateMain(main) {
  decorateIcons(main);
  decorateSections(main);
  decorateBlocks(main);
}

async function mountChrome(doc, selector, blockName) {
  const el = doc.querySelector(selector);
  if (!el) return;
  const block = buildBlock(blockName, '');
  el.replaceChildren(block);
  decorateBlock(block);
  await loadBlock(block);
}

async function loadEager(doc) {
  document.documentElement.lang = 'en';
  decorateTemplateAndTheme();

  const brand = (getMetadata('brand') || 'spectrum').toLowerCase();
  document.body.dataset.brand = brand;

  const main = doc.querySelector('main');
  if (main) {
    decorateMain(main);
    document.body.classList.add('appear');
    await Promise.all([
      mountChrome(doc, 'header', 'header'),
      loadSections(main),
    ]);
  }
}

async function loadLazy(doc) {
  const main = doc.querySelector('main');
  if (main) await loadSections(main);
  await mountChrome(doc, 'footer', 'footer');
  sampleRUM('lazy');
  loadCSS(`${window.hlx.codeBasePath}/blocks/a2ui-surface/a2ui-surface.css`);
}

async function loadPage() {
  await loadEager(document);
  await loadLazy(document);
}

loadPage();
