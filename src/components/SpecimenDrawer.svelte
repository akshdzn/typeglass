<script lang="ts">
  import type { FontEntry, FontFamilyGroup } from '../lib/types';
  import {
    loadFontFace,
    formatBytes,
    guessCssFamilySnippet,
    buildLocalFontFaceSnippet,
    type LoadedFontResult,
  } from '../lib/fonts';
  import OutlineInspector from './OutlineInspector.svelte';

  interface Props {
    group: FontFamilyGroup;
    previewText: string;
    isFavorite: boolean;
    onClose: () => void;
    onToggleFavorite: (family: string) => void;
  }

  let {
    group,
    previewText,
    isFavorite,
    onClose,
    onToggleFavorite,
  }: Props = $props();

  let activeFaceId = $state<string>('');
  let loadedMap = $state<Record<string, LoadedFontResult>>({});
  let localText = $state('');
  let sampleSize = $state(40);
  let letterSpacing = $state(0);
  let lineHeight = $state(1.25);
  let copiedKey = $state<string | null>(null);

  const WATERFALL_SIZES = [64, 48, 36, 26, 18, 14];
  const CHAR_GROUPS = [
    { label: 'Uppercase', chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('') },
    { label: 'Lowercase', chars: 'abcdefghijklmnopqrstuvwxyz'.split('') },
    { label: 'Figures', chars: '0123456789'.split('') },
    { label: 'Symbols', chars: '.,:;!?-–—()[]{}<>@#$%^&*+=/\\|"\'~`'.split('') },
  ];

  $effect(() => {
    activeFaceId = group.primary.id;
    localText = previewText || 'The quick brown fox jumps over the lazy dog.';
  });

  // Load every face of the selected family accurately from its blob
  $effect(() => {
    const faces = group.faces;
    let cancelled = false;
    loadedMap = {};

    for (const face of faces) {
      loadFontFace(face).then((res) => {
        if (cancelled) return;
        loadedMap = { ...loadedMap, [face.id]: res };
      });
    }

    return () => {
      cancelled = true;
    };
  });

  $effect(() => {
    function onKeydown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeydown);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeydown);
      document.body.style.overflow = '';
    };
  });

  let activeFace = $derived<FontEntry>(
    group.faces.find((f) => f.id === activeFaceId) ?? group.primary
  );

  let activeLoaded = $derived(loadedMap[activeFace.id]);
  let activeFontFamily = $derived(
    activeLoaded?.fontFamily ?? `"${group.family}", system-ui, sans-serif`
  );

  let cssFamilyCode = $derived(guessCssFamilySnippet(group.family));
  let fontFaceCode = $derived(buildLocalFontFaceSnippet(activeFace));

  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      copiedKey = key;
      setTimeout(() => {
        if (copiedKey === key) copiedKey = null;
      }, 1500);
    } catch {
      // ignore
    }
  }
</script>

<div class="drawer-backdrop" role="presentation" onclick={onClose}></div>

<div
  class="specimen-drawer"
  role="dialog"
  aria-modal="true"
  aria-label={`${group.family} specimen`}
>
  <header class="drawer-header">
    <div class="drawer-title-group">
      <div class="drawer-eyebrow">
        <span>Font Specimen</span>
        <span class="dot">&middot;</span>
        <span>{group.faces.length} {group.faces.length === 1 ? 'style' : 'styles'}</span>
        {#if activeLoaded}
          <span class="dot">&middot;</span>
          <span class={['exact-tag', activeLoaded.exact && 'is-exact']}>
            {activeLoaded.exact ? 'Exact font binary' : 'CSS fallback'}
          </span>
        {/if}
      </div>
      <h2 class="drawer-title">{group.family}</h2>
    </div>

    <div class="drawer-header-actions">
      <button
        type="button"
        class={['icon-btn', isFavorite && 'is-active']}
        onclick={() => onToggleFavorite(group.family)}
        title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
        aria-label={isFavorite ? 'Unfavorite' : 'Favorite'}
        aria-pressed={isFavorite}
      >
        <svg
          viewBox="0 0 24 24"
          fill={isFavorite ? 'currentColor' : 'none'}
          stroke="currentColor"
          stroke-width="1.8"
          aria-hidden="true"
        >
          <polygon
            points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"
          />
        </svg>
      </button>

      <button
        type="button"
        class="icon-btn"
        onclick={onClose}
        title="Close specimen (Esc)"
        aria-label="Close specimen"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      </button>
    </div>
  </header>

  <div class="drawer-body">
    <!-- Live Specimen Playground -->
    <section class="specimen-section">
      <div class="playground-controls">
        <label class="slider-control">
          <span>Size <strong>{sampleSize}px</strong></span>
          <input type="range" min="14" max="112" step="1" bind:value={sampleSize} />
        </label>
        <label class="slider-control">
          <span>Tracking <strong>{letterSpacing.toFixed(2)}em</strong></span>
          <input type="range" min="-0.08" max="0.25" step="0.01" bind:value={letterSpacing} />
        </label>
        <label class="slider-control">
          <span>Leading <strong>{lineHeight.toFixed(2)}</strong></span>
          <input type="range" min="0.9" max="2.0" step="0.05" bind:value={lineHeight} />
        </label>
      </div>

      <textarea
        class="specimen-editor"
        rows="3"
        bind:value={localText}
        spellcheck="false"
        style:font-family={activeFontFamily}
        style:font-size="{sampleSize}px"
        style:letter-spacing="{letterSpacing}em"
        style:line-height={lineHeight}
        aria-label="Editable specimen text"
      ></textarea>
    </section>

    <!-- All Installed Styles -->
    <section class="specimen-section">
      <h3 class="section-heading">Styles &amp; Weights</h3>
      <div class="faces-list">
        {#each group.faces as face (face.id)}
          <button
            type="button"
            class={['face-row', face.id === activeFace.id && 'is-selected']}
            onclick={() => (activeFaceId = face.id)}
          >
            <div class="face-row-meta">
              <span class="face-style-name">{face.style}</span>
              <span class="face-ps-name">{face.postscriptName}</span>
            </div>
            <div
              class="face-row-preview"
              style:font-family={loadedMap[face.id]?.fontFamily ?? `"${group.family}", system-ui, sans-serif`}
            >
              {localText || 'Hamburgefonstiv 0123456789'}
            </div>
          </button>
        {/each}
      </div>
    </section>

    <!-- Outlines & Points (opentype.js) -->
    <section class="specimen-section">
      <h3 class="section-heading">Outline &amp; Points — {activeFace.style}</h3>
      <OutlineInspector face={activeFace} />
    </section>

    <!-- Waterfall -->
    <section class="specimen-section">
      <h3 class="section-heading">Waterfall — {activeFace.style}</h3>
      <div class="waterfall">
        {#each WATERFALL_SIZES as size}
          <div class="waterfall-row">
            <span class="waterfall-size">{size}</span>
            <span
              class="waterfall-sample"
              style:font-family={activeFontFamily}
              style:font-size="{size}px"
              style:letter-spacing="{letterSpacing}em"
            >
              {localText || 'The quick brown fox jumps over the lazy dog.'}
            </span>
          </div>
        {/each}
      </div>
    </section>

    <!-- Character Set -->
    <section class="specimen-section">
      <h3 class="section-heading">Character Set</h3>
      <div class="charset-groups">
        {#each CHAR_GROUPS as charGroup}
          <div class="charset-block">
            <div class="charset-label">{charGroup.label}</div>
            <div class="glyph-grid" style:font-family={activeFontFamily}>
              {#each charGroup.chars as ch}
                <span class="glyph-cell">{ch}</span>
              {/each}
            </div>
          </div>
        {/each}
      </div>
    </section>

    <!-- Metadata & CSS -->
    <section class="specimen-section">
      <h3 class="section-heading">Face Details &amp; CSS</h3>
      <dl class="meta-grid">
        <div>
          <dt>Family</dt>
          <dd>{activeFace.family}</dd>
        </div>
        <div>
          <dt>Full name</dt>
          <dd>{activeFace.fullName}</dd>
        </div>
        <div>
          <dt>PostScript name</dt>
          <dd><code>{activeFace.postscriptName}</code></dd>
        </div>
        <div>
          <dt>Style</dt>
          <dd>{activeFace.style}</dd>
        </div>
        <div>
          <dt>Binary size</dt>
          <dd>{formatBytes(activeLoaded?.sizeBytes ?? activeFace.sizeBytes)}</dd>
        </div>
        <div>
          <dt>Source</dt>
          <dd>Local Font Access API</dd>
        </div>
      </dl>

      <div class="snippet-block">
        <div class="snippet-header">
          <span>CSS font-family</span>
          <button type="button" class="text-btn" onclick={() => copy(cssFamilyCode, 'family')}>
            {copiedKey === 'family' ? 'Copied' : 'Copy'}
          </button>
        </div>
        <pre><code>{cssFamilyCode}</code></pre>
      </div>

      <div class="snippet-block">
        <div class="snippet-header">
          <span>@font-face (local)</span>
          <button type="button" class="text-btn" onclick={() => copy(fontFaceCode, 'face')}>
            {copiedKey === 'face' ? 'Copied' : 'Copy'}
          </button>
        </div>
        <pre><code>{fontFaceCode}</code></pre>
      </div>
    </section>
  </div>
</div>
