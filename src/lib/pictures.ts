import { COVERS } from '../data/covers';
import type { Picture, Restaurant } from './types';

// This restaurant's own illustration, filed under its ID. Until it has one, a shared one for this kind of place, or for its cuisine,
// but never one with wine for a place we don't know serves it.
function coverOf(r: Restaurant): number | null {
  const mine = COVERS[String(r.id)];
  if (mine) return mine[0];
  const own = r.cover && COVERS[r.cover];
  if (own) return own[r.id % own.length];
  const slug = r.cover?.split('-')[0];
  const near = Object.keys(COVERS).filter((k) => k.split('-')[0] === slug && (r.servesAlcohol || !k.endsWith('-wine'))).flatMap((k) => COVERS[k]);
  return near.length ? near[r.id % near.length] : null;
}

// Real pictures always come first. The illustration only fills a gap, and is always labeled.
export function picturesOf(r: Restaurant): Picture[] {
  if (r.photos?.length) return r.photos;
  if (r.photoUrl) return [{ url: r.photoUrl, kind: 'photo', by: null, link: null }];
  const cover = coverOf(r);
  return cover === null ? [] : [{ url: `cover:${COVERS[String(r.id)] ? r.id : r.cover}`, source: cover, kind: 'art', by: 'Illustration', link: null, wide: true }];
}
export const sourceOf = (p: Picture) => p.source ?? p.url;
