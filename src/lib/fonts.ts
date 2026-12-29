import type { FontEntry, FontFamilyGroup, NativeFontData } from './types';

export function isLocalFontAccessSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.queryLocalFonts === 'function';
}

export function isFirefoxBased(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  if (/\b(Firefox|FxiOS|LibreWolf|Waterfox|Floorp|Zen)\b/i.test(ua)) return true;
  if (typeof CSS !== 'undefined' && typeof CSS.supports === 'function') {
    return CSS.supports('-moz-appearance', 'none');
  }
  return false;
}

export async function querySystemFonts(): Promise<FontFamilyGroup[]> {
  if (!window.queryLocalFonts) {
    throw new Error('Local Font Access API is not supported in this browser.');
  }

  const rawFonts: NativeFontData[] = await window.queryLocalFonts();
  const entries: FontEntry[] = rawFonts.map((font) => ({
    id: font.postscriptName || `${font.family}__${font.fullName}__${font.style}`,
    family: font.family,
    fullName: font.fullName,
    postscriptName: font.postscriptName,
    style: font.style || 'Regular',
    native: font,
  }));

  return groupFontsByFamily(entries);
}

const STYLE_WEIGHT_ORDER: Array<[RegExp, number]> = [
  [/\b(thin|hairline)\b/i, 100],
  [/\b(extralight|extra light|ultralight|ultra light)\b/i, 200],
  [/\b(light)\b/i, 300],
  [/\b(regular|normal|book|roman|text|plain)\b/i, 400],
  [/\b(medium)\b/i, 500],
  [/\b(semibold|semi bold|demibold|demi bold)\b/i, 600],
  [/\b(extrabold|extra bold|ultrabold|ultra bold)\b/i, 800],
  [/\b(bold)\b/i, 700],
  [/\b(black|heavy)\b/i, 900],
];

function getStyleWeightRank(style: string): number {
  for (const [pattern, weight] of STYLE_WEIGHT_ORDER) {
    if (pattern.test(style)) return weight;
  }
  return 450;
}

function isItalicStyle(style: string): boolean {
  return /\b(italic|oblique|slanted)\b/i.test(style);
}

function sortFaces(faces: FontEntry[]): FontEntry[] {
  return [...faces].sort((a, b) => {
    const wa = getStyleWeightRank(a.style);
    const wb = getStyleWeightRank(b.style);
    if (wa !== wb) return wa - wb;

    const ia = isItalicStyle(a.style) ? 1 : 0;
    const ib = isItalicStyle(b.style) ? 1 : 0;
    if (ia !== ib) return ia - ib;

    return a.style.localeCompare(b.style);
  });
}

function pickPrimaryFace(faces: FontEntry[]): FontEntry {
  const exactRegular = faces.find(
    (f) => /^(regular|normal|book|roman|plain)$/i.test(f.style.trim()) && !isItalicStyle(f.style)
  );
  if (exactRegular) return exactRegular;

  const nonItalicRegular = faces.find(
    (f) => getStyleWeightRank(f.style) === 400 && !isItalicStyle(f.style)
  );
  if (nonItalicRegular) return nonItalicRegular;

  const nonItalic = faces.find((f) => !isItalicStyle(f.style));
  if (nonItalic) return nonItalic;

  return faces[0];
}

export function groupFontsByFamily(entries: FontEntry[]): FontFamilyGroup[] {
  const map = new Map<string, FontEntry[]>();

  for (const entry of entries) {
    const list = map.get(entry.family);
    if (list) {
      list.push(entry);
    } else {
      map.set(entry.family, [entry]);
    }
  }

  const groups: FontFamilyGroup[] = [];
  for (const [family, faces] of map.entries()) {
    const sorted = sortFaces(faces);
    const primary = pickPrimaryFace(sorted);
    groups.push({
      family,
      faces: sorted,
      primary,
    });
  }

  groups.sort((a, b) => a.family.localeCompare(b.family, undefined, { sensitivity: 'base' }));
  return groups;
}

export interface LoadedFontResult {
  fontFamily: string;
  exact: boolean;
  sizeBytes?: number;
}

const loadedFontCache = new Map<string, Promise<LoadedFontResult>>();
let aliasCounter = 0;

function makeSafeAlias(id: string): string {
  aliasCounter += 1;
  const slug = id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32);
  return `tg_${aliasCounter}_${slug}`;
}

export function loadFontFace(entry: FontEntry): Promise<LoadedFontResult> {
  const cached = loadedFontCache.get(entry.id);
  if (cached) return cached;

  const promise = (async (): Promise<LoadedFontResult> => {
    try {
      const blob = await entry.native.blob();
      const buffer = await blob.arrayBuffer();
      const alias = makeSafeAlias(entry.id);
      const fontFace = new FontFace(alias, buffer);
      const loaded = await fontFace.load();
      document.fonts.add(loaded);
      entry.sizeBytes = blob.size;
      return {
        fontFamily: `"${alias}"`,
        exact: true,
        sizeBytes: blob.size,
      };
    } catch {
      // Fallback to local() descriptor if blob() fails for a restricted system face
      try {
        const alias = makeSafeAlias(entry.id);
        const fontFace = new FontFace(
          alias,
          `local("${entry.postscriptName}"), local("${entry.fullName}")`
        );
        const loaded = await fontFace.load();
        document.fonts.add(loaded);
        return {
          fontFamily: `"${alias}"`,
          exact: true,
        };
      } catch {
        return {
          fontFamily: `"${entry.family}"`,
          exact: false,
        };
      }
    }
  })();

  loadedFontCache.set(entry.id, promise);
  return promise;
}

export function clearLoadedFontCache(): void {
  for (const font of [...document.fonts]) {
    if (font.family.startsWith('tg_') || font.family.startsWith('"tg_')) {
      document.fonts.delete(font);
    }
  }
  loadedFontCache.clear();
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function guessCssFamilySnippet(family: string): string {
  const needsQuotes = /[\s\d'"\\]/.test(family);
  const formatted = needsQuotes ? `"${family}"` : family;
  return `font-family: ${formatted}, sans-serif;`;
}

export function buildLocalFontFaceSnippet(entry: FontEntry): string {
  const weight = getStyleWeightRank(entry.style);
  const style = isItalicStyle(entry.style) ? 'italic' : 'normal';
  return `@font-face {
  font-family: "${entry.family}";
  src: local("${entry.fullName}"), local("${entry.postscriptName}");
  font-weight: ${weight};
  font-style: ${style};
}`;
}
