import {
  decorateButtons,
  decorateIcons,
  decorateSections,
  decorateBlocks,
  decorateTemplateAndTheme,
  getMetadata,
  loadSections,
  loadCSS,
  sampleRUM,
} from './aem.js';

/**
 * Decorates the main element for DA-authored AEM Edge Delivery Services pages.
 */
export function decorateMain(main) {
  decorateButtons(main);
  decorateIcons(main);
  decorateSections(main);
  decorateBlocks(main);
}

async function loadEager(doc) {
  document.documentElement.lang = 'en';
  decorateTemplateAndTheme();

  const brand = (getMetadata('brand') || '').toLowerCase();
  if (brand) document.body.dataset.brand = brand;

  const main = doc.querySelector('main');
  if (main) {
    decorateMain(main);
    document.body.classList.add('appear');
    await loadSections(main);
  }
}

async function loadLazy(doc) {
  const main = doc.querySelector('main');
  if (main) await loadSections(main);
  sampleRUM('lazy');
  loadCSS(`${window.hlx.codeBasePath}/blocks/a2ui-surface/a2ui-surface.css`);
}

async function loadPage() {
  await loadEager(document);
  await loadLazy(document);
}

loadPage();
