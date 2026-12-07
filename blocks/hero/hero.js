/**
 * Full-bleed photographic Hero block for DA-authored EDS pages (Fréscopa & SecurBank).
 * Authoring table:
 *   Row 1: Image URL (or picture)
 *   Row 2: Eyebrow | Headline | Copy | Optional CTA links
 */
export default function decorate(block) {
  const rows = [...block.children];
  const mediaRow = rows[0];
  const copyRow = rows[1] || rows[0];

  let imgSrc = '';
  let imgAlt = '';
  const img = mediaRow?.querySelector('img');
  if (img) {
    imgSrc = img.src;
    imgAlt = img.alt || '';
  } else if (mediaRow && rows.length > 1) {
    const text = mediaRow.textContent.trim();
    if (text.startsWith('/') || text.startsWith('http')) imgSrc = text;
  }

  const media = document.createElement('div');
  media.className = 'hero-media';
  if (imgSrc) {
    const el = document.createElement('img');
    el.src = imgSrc;
    el.alt = imgAlt;
    media.append(el);
  }

  const inner = document.createElement('div');
  inner.className = 'hero-inner';
  const copy = document.createElement('div');
  copy.className = 'hero-copy';
  if (copyRow) {
    const cell = copyRow.firstElementChild || copyRow;
    while (cell.firstChild) copy.append(cell.firstChild);
  }
  inner.append(copy);

  block.replaceChildren(media, inner);
}
