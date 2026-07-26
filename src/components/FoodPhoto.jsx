import React, { useEffect, useState } from 'react';

const fallbackFocus = '50% 58%';
// The focus scan is a 48x48 canvas read per image. Lists re-render often, so
// cache the result per source and never pay for the same photo twice.
// Keys are full base64 data URLs, so the cache is bounded: without eviction it
// would pin every photo the user has scrolled past for the whole session.
const FOCUS_CACHE_LIMIT = 48;
const focusCache = new Map();
const rememberFocus = (src, entry) => {
  if (focusCache.size >= FOCUS_CACHE_LIMIT) focusCache.delete(focusCache.keys().next().value);
  focusCache.set(src, entry);
};

function findFocus(image) {
  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0, size, size);
  const pixels = context.getImageData(0, 0, size, size).data;
  let total = 0, focusX = 0, focusY = 0;

  for (let y = 1; y < size - 1; y += 1) {
    for (let x = 1; x < size - 1; x += 1) {
      const offset = (y * size + x) * 4;
      const left = offset - 4;
      const above = offset - size * 4;
      const r = pixels[offset], g = pixels[offset + 1], b = pixels[offset + 2];
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      const edge = Math.abs(r - pixels[left]) + Math.abs(g - pixels[left + 1]) + Math.abs(b - pixels[left + 2])
        + Math.abs(r - pixels[above]) + Math.abs(g - pixels[above + 1]) + Math.abs(b - pixels[above + 2]);
      const centerWeight = Math.max(.25, 1 - Math.hypot((x - 24) / 34, (y - 28) / 38));
      const score = (chroma * .55 + edge * .45) * centerWeight;
      total += score;
      focusX += x * score;
      focusY += y * score;
    }
  }

  if (!total) return fallbackFocus;
  const x = Math.min(68, Math.max(32, focusX / total / size * 100));
  const detectedY = focusY / total / size * 100;
  const portraitBias = image.naturalHeight > image.naturalWidth * 1.15 ? 8 : 4;
  const y = Math.min(76, Math.max(42, detectedY + portraitBias));
  return `${x.toFixed(1)}% ${y.toFixed(1)}%`;
}

export default function FoodPhoto({ src, alt, className = '' }) {
  const cached = focusCache.get(src);
  const [focus, setFocus] = useState(cached?.focus || fallbackFocus);
  const [orientation, setOrientation] = useState(cached?.orientation || 'landscape');
  useEffect(() => {
    const entry = focusCache.get(src);
    setFocus(entry?.focus || fallbackFocus);
    setOrientation(entry?.orientation || 'landscape');
  }, [src]);
  const handleLoad = (event) => {
    if (focusCache.has(src)) return;
    const image = event.currentTarget;
    const portrait = image.naturalHeight > image.naturalWidth * 1.08;
    let nextFocus = '50% 60%';
    if (!portrait) { try { nextFocus = findFocus(image); } catch { nextFocus = '50% 50%'; } }
    const entry = { focus: nextFocus, orientation: portrait ? 'portrait' : 'landscape' };
    rememberFocus(src, entry);
    setOrientation(entry.orientation);
    setFocus(entry.focus);
  };
  return <img className={`food-photo is-${orientation} ${className}`.trim()} src={src} alt={alt} loading="lazy" decoding="async" style={{ objectPosition: focus }} onLoad={handleLoad}/>;
}
