// A downloaded game needs to work under file://, where changing the
// query via history.replaceState can be forbidden. Use a fragment there.
export function route(href = location.href) {
  const url = new URL(href);
  if (url.protocol==='file:' && new URLSearchParams(url.hash.slice(1)).has('mode')) {
    url.search = url.hash.slice(1);
    url.hash = '';
  }
  return url;
}

export function link(url, current = location.href) {
  if (url.protocol!=='file:') return url.href;
  const file = new URL(current);
  file.hash = url.search.slice(1);
  return file.href;
}

export function navigate(url) {
  history.replaceState(history.state,'',link(url));
}

export function initialMode(url = route()) {
  const mode = url.searchParams.get('mode');
  return ['play','practice','compare'].includes(mode) ? mode : '3x3';
}
