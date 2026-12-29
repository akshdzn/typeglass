<script lang="ts">
  import {
    SAMPLE_PRESETS,
    type FilterMode,
    type FontFamilyGroup,
    type SortMode,
    type ThemeMode,
    type ViewMode,
  } from './lib/types';
  import {
    clearLoadedFontCache,
    isFirefoxBased,
    isLocalFontAccessSupported,
    querySystemFonts,
  } from './lib/fonts';
  import { clearOutlineCache } from './lib/outlines';
  import FontCard from './components/FontCard.svelte';
  import SpecimenDrawer from './components/SpecimenDrawer.svelte';

  const FAVORITES_KEY = 'typeglass:favorites:v1';
  const THEME_KEY = 'typeglass:theme:v1';

  const apiSupported = isLocalFontAccessSupported();
  const isFirefox = isFirefoxBased();

  let copiedUrl = $state(false);

  async function copyPageUrl() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      copiedUrl = true;
      setTimeout(() => {
        copiedUrl = false;
      }, 1500);
    } catch {
      // ignore
    }
  }

  let families = $state<FontFamilyGroup[]>([]);
  let hasLoaded = $state(false);
  let isQuerying = $state(false);
  let errorMessage = $state<string | null>(null);

  let searchQuery = $state('');
  let previewText = $state(SAMPLE_PRESETS[0].text);
  let fontSize = $state(32);
  let sortMode = $state<SortMode>('asc');
  let viewMode = $state<ViewMode>('list');
  let filterMode = $state<FilterMode>('all');
  let selectedGroup = $state<FontFamilyGroup | null>(null);

  let favorites = $state<string[]>(readStoredFavorites());
  let theme = $state<ThemeMode>(readStoredTheme());

  function readStoredFavorites(): string[] {
    try {
      const raw = localStorage.getItem(FAVORITES_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }

  function readStoredTheme(): ThemeMode {
    try {
      const raw = localStorage.getItem(THEME_KEY);
      if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
    } catch {
      // ignore
    }
    return 'system';
  }

  $effect(() => {
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
    } catch {
      // ignore
    }
  });

  $effect(() => {
    const root = document.documentElement;
    if (theme === 'system') {
      delete root.dataset.theme;
    } else {
      root.dataset.theme = theme;
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  });

  function cycleTheme() {
    if (theme === 'system') theme = 'light';
    else if (theme === 'light') theme = 'dark';
    else theme = 'system';
  }

  async function handleLoadSystemFonts() {
    isQuerying = true;
    errorMessage = null;
    try {
      clearLoadedFontCache();
      clearOutlineCache();
      const result = await querySystemFonts();
      families = result;
      hasLoaded = true;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        errorMessage =
          'Permission to access local fonts was denied. Allow "Fonts" in your browser site settings and try again.';
      } else if (err instanceof DOMException && err.name === 'SecurityError') {
        errorMessage =
          'The Local Font Access API requires a secure context (HTTPS or localhost) and a user click.';
      } else {
        errorMessage =
          err instanceof Error ? err.message : 'Unable to query system fonts.';
      }
    } finally {
      isQuerying = false;
    }
  }

  function toggleFavorite(family: string) {
    if (favorites.includes(family)) {
      favorites = favorites.filter((f) => f !== family);
    } else {
      favorites = [...favorites, family];
    }
  }

  let favoriteSet = $derived(new Set(favorites));

  let totalFaces = $derived(
    families.reduce((sum, group) => sum + group.faces.length, 0)
  );

  let multiStyleCount = $derived(
    families.filter((group) => group.faces.length >= 3).length
  );

  let visibleFavoriteCount = $derived(
    families.filter((group) => favoriteSet.has(group.family)).length
  );

  let filteredFamilies = $derived.by(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = families;

    if (filterMode === 'multi') {
      list = list.filter((g) => g.faces.length >= 3);
    } else if (filterMode === 'favorites') {
      list = list.filter((g) => favoriteSet.has(g.family));
    }

    if (q) {
      list = list.filter(
        (g) =>
          g.family.toLowerCase().includes(q) ||
          g.faces.some(
            (f) =>
              f.fullName.toLowerCase().includes(q) ||
              f.postscriptName.toLowerCase().includes(q)
          )
      );
    }

    if (sortMode === 'asc') {
      return [...list].sort((a, b) =>
        a.family.localeCompare(b.family, undefined, { sensitivity: 'base' })
      );
    }
    if (sortMode === 'desc') {
      return [...list].sort((a, b) =>
        b.family.localeCompare(a.family, undefined, { sensitivity: 'base' })
      );
    }
    return [...list].sort((a, b) => {
      const diff = b.faces.length - a.faces.length;
      if (diff !== 0) return diff;
      return a.family.localeCompare(b.family, undefined, { sensitivity: 'base' });
    });
  });

  function clearFilters() {
    searchQuery = '';
    filterMode = 'all';
  }
</script>

<div class="app-shell">
  <header class="topbar">
    <div class="topbar-inner">
      <div class="brand">
        <span class="brand-mark" aria-hidden="true">Aa</span>
        <div class="brand-text">
          <h1>typeglass</h1>
          {#if hasLoaded}
            <span class="brand-stats">
              {families.length} families &middot; {totalFaces} faces
              <span class="source-pill is-api">Local Font API</span>
            </span>
          {:else}
            <span class="brand-stats">Local system font inspector</span>
          {/if}
        </div>
      </div>

      <div class="topbar-actions">
        {#if hasLoaded}
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            onclick={handleLoadSystemFonts}
            disabled={isQuerying}
          >
            {isQuerying ? 'Scanning...' : 'Rescan'}
          </button>
        {/if}

        <button
          type="button"
          class="icon-btn theme-btn"
          onclick={cycleTheme}
          title={`Theme: ${theme} (click to switch)`}
          aria-label={`Switch theme (current: ${theme})`}
        >
          {#if theme === 'dark'}
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
            </svg>
          {:else if theme === 'light'}
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
            </svg>
          {:else}
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <rect x="2" y="3" width="20" height="14" rx="2" />
              <path d="M8 21h8M12 17v4" />
            </svg>
          {/if}
        </button>
      </div>
    </div>
  </header>

  <main class="main-content">
    {#if !apiSupported && isFirefox}
      <section class="hero-stage">
        <div class="hero-card error-page" role="alert">
          <div class="error-page-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          </div>
          <p class="hero-kicker error-kicker">Firefox browser detected</p>
          <h2 class="hero-title">Local fonts can&rsquo;t be accessed in Firefox</h2>
          <p class="hero-desc">
            Firefox and Firefox-based browsers (such as LibreWolf, Waterfox, Zen, and Floorp) do
            not support the <code>window.queryLocalFonts()</code> API. Mozilla intentionally blocks
            access to the list of installed system fonts as a privacy and anti-fingerprinting
            protection.
          </p>

          <div class="error-page-callout">
            <strong>How to use typeglass</strong>
            <p>
              Open this page in a Chromium-based browser (Chrome, Edge, Brave, Opera, or Vivaldi)
              over HTTPS or <code>localhost</code>.
            </p>
          </div>

          <div class="hero-actions">
            <button type="button" class="btn btn-primary" onclick={copyPageUrl}>
              {copiedUrl ? 'URL copied' : 'Copy page URL'}
            </button>
          </div>
        </div>
      </section>
    {:else if !hasLoaded}
      <section class="hero-stage">
        <div class="hero-card">
          <p class="hero-kicker">
            {#if apiSupported}
              Local Font Access API ready
            {:else}
              Unsupported browser
            {/if}
          </p>
          <h2 class="hero-title">
            Inspect every font installed on your system, rendered accurately.
          </h2>
          <p class="hero-desc">
            {#if apiSupported}
              typeglass queries <code>window.queryLocalFonts()</code> and loads each visible
              typeface directly from its installed font binary via <code>FontFace</code>, preventing
              synthetic weights and fallback substitution.
            {:else}
              This browser does not expose <code>window.queryLocalFonts()</code>. Open typeglass
              in a Chromium-based browser (Chrome, Edge, Opera) over HTTPS or
              <code>localhost</code> to query installed system fonts.
            {/if}
          </p>

          {#if errorMessage}
            <div class="error-banner" role="alert">
              {errorMessage}
            </div>
          {/if}

          <div class="hero-actions">
            {#if apiSupported}
              <button
                type="button"
                class="btn btn-primary"
                onclick={handleLoadSystemFonts}
                disabled={isQuerying}
              >
                {isQuerying ? 'Requesting access...' : 'Load system fonts'}
              </button>
            {/if}
          </div>

          <ul class="hero-highlights">
            <li>100% local — nothing leaves your browser</li>
            <li>Zero synthetic bold/italic distortion</li>
            <li>Inspect styles, waterfalls, glyphs &amp; PostScript metadata</li>
          </ul>
        </div>
      </section>
    {:else}
      <section class="toolbar" aria-label="Font controls">
        <div class="toolbar-row">
          <div class="search-wrap">
            <svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="search"
              class="input search-input"
              placeholder="Search families or PostScript names..."
              bind:value={searchQuery}
              aria-label="Search fonts"
            />
          </div>

          <div class="preview-input-wrap">
            <input
              type="text"
              class="input preview-input"
              placeholder="Type custom preview text..."
              bind:value={previewText}
              aria-label="Preview text"
            />
          </div>

          <label class="size-control" title="Preview font size">
            <span class="size-label">{fontSize}px</span>
            <input
              type="range"
              min="16"
              max="84"
              step="1"
              bind:value={fontSize}
              aria-label="Font size in pixels"
            />
          </label>
        </div>

        <div class="toolbar-row toolbar-row-secondary">
          <div class="presets-group" role="group" aria-label="Sample text presets">
            {#each SAMPLE_PRESETS as preset (preset.id)}
              <button
                type="button"
                class={['chip', previewText === preset.text && 'is-active']}
                onclick={() => (previewText = preset.text)}
              >
                {preset.label}
              </button>
            {/each}
          </div>

          <div class="toolbar-right">
            <div class="segmented" role="group" aria-label="Filter fonts">
              <button
                type="button"
                class={filterMode === 'all' ? 'is-active' : undefined}
                onclick={() => (filterMode = 'all')}
              >
                All <span class="count">{families.length}</span>
              </button>
              <button
                type="button"
                class={filterMode === 'multi' ? 'is-active' : undefined}
                onclick={() => (filterMode = 'multi')}
              >
                Families <span class="count">{multiStyleCount}</span>
              </button>
              <button
                type="button"
                class={filterMode === 'favorites' ? 'is-active' : undefined}
                onclick={() => (filterMode = 'favorites')}
              >
                Starred <span class="count">{visibleFavoriteCount}</span>
              </button>
            </div>

            <select
              class="select"
              bind:value={sortMode}
              aria-label="Sort fonts"
            >
              <option value="asc">Name A–Z</option>
              <option value="desc">Name Z–A</option>
              <option value="styles">Most styles</option>
            </select>

            <div class="segmented view-toggle" role="group" aria-label="Layout view">
              <button
                type="button"
                class={viewMode === 'list' ? 'is-active' : undefined}
                onclick={() => (viewMode = 'list')}
                title="List view"
                aria-label="List view"
                aria-pressed={viewMode === 'list'}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <line x1="4" y1="6" x2="20" y2="6" />
                  <line x1="4" y1="12" x2="20" y2="12" />
                  <line x1="4" y1="18" x2="20" y2="18" />
                </svg>
              </button>
              <button
                type="button"
                class={viewMode === 'grid' ? 'is-active' : undefined}
                onclick={() => (viewMode = 'grid')}
                title="Grid view"
                aria-label="Grid view"
                aria-pressed={viewMode === 'grid'}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <rect x="4" y="4" width="6" height="6" rx="1" />
                  <rect x="14" y="4" width="6" height="6" rx="1" />
                  <rect x="4" y="14" width="6" height="6" rx="1" />
                  <rect x="14" y="14" width="6" height="6" rx="1" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </section>

      {#if filteredFamilies.length === 0}
        <section class="empty-results">
          <p class="empty-title">No fonts match your current filter.</p>
          <p class="empty-sub">Try clearing the search query or switching back to All.</p>
          <button type="button" class="btn btn-secondary btn-sm" onclick={clearFilters}>
            Clear filters
          </button>
        </section>
      {:else}
        <section class="results-meta">
          Showing <strong>{filteredFamilies.length}</strong> of {families.length} families
        </section>

        <section
          class={['font-list', viewMode === 'grid' && 'is-grid']}
          aria-label="Installed fonts"
        >
          {#each filteredFamilies as group (group.family)}
            <FontCard
              {group}
              {previewText}
              {fontSize}
              {viewMode}
              isFavorite={favoriteSet.has(group.family)}
              onSelect={(g) => (selectedGroup = g)}
              onToggleFavorite={toggleFavorite}
            />
          {/each}
        </section>
      {/if}
    {/if}
  </main>
</div>

{#if selectedGroup}
  <SpecimenDrawer
    group={selectedGroup}
    {previewText}
    isFavorite={favoriteSet.has(selectedGroup.family)}
    onClose={() => (selectedGroup = null)}
    onToggleFavorite={toggleFavorite}
  />
{/if}
