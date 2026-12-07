export default function decorate(block) {
  const row = block.firstElementChild;
  const media = row?.firstElementChild;
  const text = media?.textContent.trim();
  if (media && !media.querySelector('img') && text && (text.startsWith('/') || text.startsWith('http'))) {
    const img = document.createElement('img');
    img.src = text;
    img.alt = row.querySelector('h2')?.textContent.trim() || '';
    img.loading = 'lazy';
    media.replaceChildren(img);
  }
}
