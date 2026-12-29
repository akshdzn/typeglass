export interface NativeFontData {
  readonly family: string;
  readonly fullName: string;
  readonly postscriptName: string;
  readonly style: string;
  blob(): Promise<Blob>;
}

declare global {
  interface Window {
    queryLocalFonts?: (options?: { postscriptNames?: string[] }) => Promise<NativeFontData[]>;
  }
}

export interface FontEntry {
  id: string;
  family: string;
  fullName: string;
  postscriptName: string;
  style: string;
  native: NativeFontData;
  sizeBytes?: number;
}

export interface FontFamilyGroup {
  family: string;
  faces: FontEntry[];
  primary: FontEntry;
}

export type SortMode = 'asc' | 'desc' | 'styles';
export type ViewMode = 'list' | 'grid';
export type FilterMode = 'all' | 'multi' | 'favorites';
export type ThemeMode = 'system' | 'light' | 'dark';

export interface SamplePreset {
  id: string;
  label: string;
  text: string;
}

export const SAMPLE_PRESETS: SamplePreset[] = [
  {
    id: 'pangram',
    label: 'Pangram',
    text: 'The quick brown fox jumps over the lazy dog.',
  },
  {
    id: 'editorial',
    label: 'Editorial',
    text: 'Hamburgefonstiv — clarity in form, rhythm in spacing.',
  },
  {
    id: 'alpha',
    label: 'Alphabet',
    text: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz',
  },
  {
    id: 'numbers',
    label: 'Figures',
    text: '0123456789 $1,248.50 100% — ±×÷ ≠ ≈',
  },
  {
    id: 'code',
    label: 'Code',
    text: 'const fn = (a: number, b: number) => a !== b ? a + b : 0;',
  },
];
