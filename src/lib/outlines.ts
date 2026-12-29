import opentype, { type Font, type PathCommand } from 'opentype.js';
import type { FontEntry } from './types';

export interface AnchorPoint {
  x: number;
  y: number;
  isStart: boolean;
  isCurve: boolean;
}

export interface HandleLine {
  x: number;
  y: number;
  anchorX: number;
  anchorY: number;
}

export interface OutlineMetrics {
  unitsPerEm: number;
  ascender: number;
  descender: number;
  capHeight: number;
  xHeight: number;
  advanceWidth: number;
}

export interface OutlineData {
  text: string;
  pathData: string;
  anchors: AnchorPoint[];
  handles: HandleLine[];
  metrics: OutlineMetrics;
  viewBox: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  counts: {
    glyphs: number;
    contours: number;
    anchors: number;
    offCurve: number;
    commands: number;
  };
  formatLabel: string;
  hasKerning: boolean;
}

const fontCache = new Map<string, Promise<Font>>();

export function parseOpenTypeFont(entry: FontEntry): Promise<Font> {
  const cached = fontCache.get(entry.id);
  if (cached) return cached;

  const promise = (async () => {
    const blob = await entry.native.blob();
    const buffer = await blob.arrayBuffer();
    const font = opentype.parse(buffer);
    return font;
  })();

  promise.catch(() => {
    fontCache.delete(entry.id);
  });

  fontCache.set(entry.id, promise);
  return promise;
}

export function clearOutlineCache(): void {
  fontCache.clear();
}

function getFormatLabel(font: Font): string {
  if (font.outlinesFormat === 'cff') {
    return 'OpenType · CFF (cubic)';
  }
  return 'TrueType · glyf (quadratic)';
}

export function extractOutline(font: Font, rawText: string): OutlineData {
  const text = rawText.trim().length > 0 ? rawText : 'Aa';
  const upm = font.unitsPerEm || 1000;
  const path = font.getPath(text, 0, 0, upm, { kerning: true });
  const commands: PathCommand[] = path.commands ?? [];
  const pathData = path.toPathData(2);

  const anchors: AnchorPoint[] = [];
  const handles: HandleLine[] = [];

  let prevX = 0;
  let prevY = 0;
  let contours = 0;
  let offCurve = 0;

  for (const cmd of commands) {
    if (cmd.type === 'M') {
      contours += 1;
      anchors.push({ x: cmd.x, y: cmd.y, isStart: true, isCurve: false });
      prevX = cmd.x;
      prevY = cmd.y;
    } else if (cmd.type === 'L') {
      anchors.push({ x: cmd.x, y: cmd.y, isStart: false, isCurve: false });
      prevX = cmd.x;
      prevY = cmd.y;
    } else if (cmd.type === 'Q') {
      offCurve += 1;
      handles.push({ x: cmd.x1, y: cmd.y1, anchorX: prevX, anchorY: prevY });
      handles.push({ x: cmd.x1, y: cmd.y1, anchorX: cmd.x, anchorY: cmd.y });
      anchors.push({ x: cmd.x, y: cmd.y, isStart: false, isCurve: true });
      prevX = cmd.x;
      prevY = cmd.y;
    } else if (cmd.type === 'C') {
      offCurve += 2;
      handles.push({ x: cmd.x1, y: cmd.y1, anchorX: prevX, anchorY: prevY });
      handles.push({ x: cmd.x2, y: cmd.y2, anchorX: cmd.x, anchorY: cmd.y });
      anchors.push({ x: cmd.x, y: cmd.y, isStart: false, isCurve: true });
      prevX = cmd.x;
      prevY = cmd.y;
    }
  }

  const bbox = path.getBoundingBox();
  const os2 = font.tables?.os2;
  const ascender = font.ascender || Math.round(upm * 0.8);
  const descender = font.descender || Math.round(upm * -0.2);
  const capHeight =
    typeof os2?.sCapHeight === 'number' && os2.sCapHeight > 0
      ? os2.sCapHeight
      : Math.round(ascender * 0.88);
  const xHeight =
    typeof os2?.sxHeight === 'number' && os2.sxHeight > 0
      ? os2.sxHeight
      : Math.round(ascender * 0.62);
  const advanceWidth = Math.round(font.getAdvanceWidth(text, upm, { kerning: true }));

  const minX = Math.min(0, Number.isFinite(bbox.x1) ? bbox.x1 : 0);
  const maxX = Math.max(advanceWidth, Number.isFinite(bbox.x2) ? bbox.x2 : upm);
  const minY = Math.min(-ascender, Number.isFinite(bbox.y1) ? bbox.y1 : -ascender);
  const maxY = Math.max(-descender, Number.isFinite(bbox.y2) ? bbox.y2 : -descender);

  const contentWidth = Math.max(maxX - minX, upm * 0.5);
  const contentHeight = Math.max(maxY - minY, upm * 0.5);
  const padX = contentWidth * 0.08;
  const padY = contentHeight * 0.14;

  const glyphCount = font.stringToGlyphs(text).length;

  return {
    text,
    pathData,
    anchors,
    handles,
    metrics: {
      unitsPerEm: upm,
      ascender,
      descender,
      capHeight,
      xHeight,
      advanceWidth,
    },
    viewBox: {
      x: minX - padX,
      y: minY - padY,
      width: contentWidth + padX * 2,
      height: contentHeight + padY * 2,
    },
    counts: {
      glyphs: glyphCount,
      contours,
      anchors: anchors.length,
      offCurve,
      commands: commands.length,
    },
    formatLabel: getFormatLabel(font),
    hasKerning: Boolean(font.tables?.kern || font.tables?.gpos),
  };
}

export function buildStandaloneSvg(outline: OutlineData): string {
  const { x, y, width, height } = outline.viewBox;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x.toFixed(1)} ${y.toFixed(1)} ${width.toFixed(1)} ${height.toFixed(1)}">
  <path d="${outline.pathData}" fill="#111827" />
</svg>`;
}
