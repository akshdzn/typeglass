<script lang="ts">
  import type { FontFamilyGroup, ViewMode } from '../lib/types';
  import { loadFontFace, guessCssFamilySnippet } from '../lib/fonts';

  interface Props {
    group: FontFamilyGroup;
    previewText: string;
    fontSize: number;
    viewMode: ViewMode;
    isFavorite: boolean;
    onSelect: (group: FontFamilyGroup) => void;
    onToggleFavorite: (family: string) => void;
  }

  let {
    group,
    previewText,
    fontSize,
    viewMode,
    isFavorite,
    onSelect,
    onToggleFavorite,
  }: Props = $props();

  let cardEl = $state<HTMLElement | null>(null);
  let loadedFamily = $state<string | null>(null);
  let isExact = $state(false);
  let isLoading = $state(false);
  let copied = $state(false);
  let hasIntersected = $state(false);

  $effect(() => {
    const el = cardEl;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          hasIntersected = true;
          observer.disconnect();
        }
      },
      { rootMargin: '320px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  });

  $effect(() => {
    if (!hasIntersected) return;
    const targetEntry = group.primary;
    let cancelled = false;
    isLoading = true;

    loadFontFace(targetEntry).then((result) => {
      if (cancelled) return;
      loadedFamily = result.fontFamily;
      isExact = result.exact;
      isLoading = false;
    });

    return () => {
      cancelled = true;
    };
  });

  async function copyCss(event: MouseEvent) {
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(guessCssFamilySnippet(group.family));
      copied = true;
      setTimeout(() => {
        copied = false;
      }, 1500);
    } catch {
      // Clipboard unavailable
    }
  }

  function handleFavorite(event: MouseEvent) {
    event.stopPropagation();
    onToggleFavorite(group.family);
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect(group);
    }
  }

  let effectiveFontSize = $derived(
    viewMode === 'grid' ? Math.min(fontSize, 42) : fontSize
  );
  let displayFont = $derived(loadedFamily ?? `"${group.family}", system-ui, sans-serif`);
  let styleLabel = $derived(
    group.faces.length === 1 ? '1 style' : `${group.faces.length} styles`
  );
</script>

<div
  bind:this={cardEl}
  class={['font-card', viewMode === 'grid' && 'is-grid', isLoading && 'is-loading']}
  role="button"
  tabindex="0"
  onclick={() => onSelect(group)}
  onkeydown={handleKeydown}
  aria-label={`Inspect ${group.family}`}
>
  <header class="card-header">
    <div class="card-meta">
      <h2 class="family-name" title={group.family}>{group.family}</h2>
      <div class="badges">
        <span class="badge">{styleLabel}</span>
        {#if loadedFamily}
          <span
            class={['badge', 'badge-status', isExact && 'is-exact']}
            title={isExact
              ? 'Rendered directly from installed font file via Local Font Access API'
              : 'Rendered via CSS font-family fallback'}
          >
            {isExact ? 'Exact' : 'CSS'}
          </span>
        {/if}
      </div>
    </div>

    <div class="card-actions">
      <button
        type="button"
        class="icon-btn"
        onclick={copyCss}
        title="Copy CSS font-family"
        aria-label={`Copy CSS for ${group.family}`}
      >
        {#if copied}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        {:else}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
          </svg>
        {/if}
      </button>

      <button
        type="button"
        class={['icon-btn', isFavorite && 'is-active']}
        onclick={handleFavorite}
        title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
        aria-label={isFavorite ? `Unfavorite ${group.family}` : `Favorite ${group.family}`}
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
    </div>
  </header>

  <div
    class={['preview-surface', !loadedFamily && isLoading && 'skeleton']}
    style:font-family={displayFont}
    style:font-size="{effectiveFontSize}px"
  >
    {previewText || group.family}
  </div>

  {#if viewMode === 'list'}
    <footer class="card-footer">
      <span class="face-hint">{group.primary.fullName}</span>
      <span class="inspect-hint">Inspect specimen &rarr;</span>
    </footer>
  {/if}
</div>
