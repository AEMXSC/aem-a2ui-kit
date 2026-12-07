export default function decorate(block) {
  for (const card of block.children) {
    const media = card.firstElementChild;
    const text = media?.textContent.trim();
    if (media && !media.querySelector('img') && text && (text.startsWith('/') || text.startsWith('http'))) {
      const img = document.createElement('img');
      img.src = text;
      img.alt = card.querySelector('h3')?.textContent.trim() || '';
      img.loading = 'lazy';
      media.replaceChildren(img);
    }
  }
}
