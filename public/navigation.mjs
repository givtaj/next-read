import { games, validDuel } from './pickup.mjs';

// A bookmarked duel names both jerseys. Never leak a matchup into
// the read board, 21 or a saved 3×3 start.
export function readDuel(url) {
  if (initialMode(url)!=='1x1') return;
  const pair=['player','opponent'].map(key=>Number(url.searchParams.get(key)));
  return validDuel(pair) ? pair : undefined;
}

export function writeDuel(url,pair) {
  const custom=pair && (pair[0]!==7 || pair[1]!==4);
  for (const [i,key] of ['player','opponent'].entries()) {
    if (custom) url.searchParams.set(key,pair[i]);
    else url.searchParams.delete(key);
  }
}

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
  return ['play','practice','compare'].includes(mode) || Object.hasOwn(games,mode) ? mode : '3x3';
}

export const isLive = mode => mode==='play' || mode==='3x3' || Object.hasOwn(games,mode);
