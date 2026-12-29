<script lang="ts">
  import type { Font } from 'opentype.js';
  import type { FontEntry } from '../lib/types';
  import {
    buildStandaloneSvg,
    extractOutline,
    parseOpenTypeFont,
    type OutlineData,
  } from '../lib/outlines';

  interface Props {
    face: FontEntry;
  }

  let { face }: Props = $props();

  let outlineText = $state('Ag');
  let fontObj = $state<Font | null>(null);
  let isLoading = $state(false);
  let parseError = $state<string | null>(null);

  let showFill = $state(true);
  let showStroke = $state(true);
  let showAnchors = $state(true);
  let showHandles = $state(true);
  let showMetrics = $state(true);
  let copiedKey = $state<string | null>(null);

  $effect(() => {
    const currentFace = face;
    let cancelled = false;
    isLoading = true;
    parseError = null;
    fontObj = null;

    parseOpenTypeFont(currentFace)
      .then((parsed) => {
        if (cancelled) return;
        fontObj = parsed;
        isLoading = false;
      })
      .catch((err) => {
        if (cancelled) return;
        parseError =
          err instanceof Error
            ? err.message
            : 'Unable to parse font binary with opentype.js.';
        isLoading = false;
      });

    return () => {
      cancelled = true;
    };
  });

  let outline = $derived<OutlineData | null>(
    fontObj ? extractOutline(fontObj, outlineText) : null
  );

  // Scale point radii and stroke widths relative to viewBox so they stay crisp at any UPM
  let unit = $derived(
    outline ? Math.max(outline.viewBox.width, outline.viewBox.height) / 560 : 1
  );

  // Deduplicate off-curve handle dots (quadratic control points appear twice in handles list)
  let uniqueOffCurvePoints = $derived.by(() => {
    if (!outline) return [];
    const seen = new Set<string>();
    const pts: Array<{ x: number; y: number }> = [];
    for (const h of outline.handles) {
      const key = `${h.x.toFixed(1)},${h.y.toFixed(1)}`;
      if (!seen.has(key)) {
        seen.add(key);
        pts.push({ x: h.x, y: h.y });
      }
    }
    return pts;
  });

  async function copy(content: string, key: string) {
    try {
      await navigator.clipboard.writeText(content);
      copiedKey = key;
      setTimeout(() => {
        if (copiedKey === key) copiedKey = null;
      }, 1500);
    } catch {
      // ignore
    }
  }

  function downloadSvg() {
    if (!outline) return;
    const svg = buildStandaloneSvg(outline);
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${face.postscriptName || face.family}-${outline.text.replace(/\s+/g, '_')}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  }
</script>

<div class="outline-inspector">
  <div class="outline-controls">
    <input
      type="text"
      class="input outline-text-input"
      bind:value={outlineText}
      maxlength="12"
      placeholder="Glyph(s)"
      aria-label="Text to inspect outlines"
      spellcheck="false"
    />

    <div class="outline-toggles" role="group" aria-label="Overlay layers">
      <button
        type="button"
        class={['chip', showFill && 'is-active']}
        onclick={() => (showFill = !showFill)}
        aria-pressed={showFill}
      >
        Fill
      </button>
      <button
        type="button"
        class={['chip', showStroke && 'is-active']}
        onclick={() => (showStroke = !showStroke)}
        aria-pressed={showStroke}
      >
        Outline
      </button>
      <button
        type="button"
        class={['chip', showAnchors && 'is-active']}
        onclick={() => (showAnchors = !showAnchors)}
        aria-pressed={showAnchors}
      >
        On-curve
      </button>
      <button
        type="button"
        class={['chip', showHandles && 'is-active']}
        onclick={() => (showHandles = !showHandles)}
        aria-pressed={showHandles}
      >
        Handles
      </button>
      <button
        type="button"
        class={['chip', showMetrics && 'is-active']}
        onclick={() => (showMetrics = !showMetrics)}
        aria-pressed={showMetrics}
      >
        Guides
      </button>
    </div>
  </div>

  {#if isLoading}
    <div class="outline-state">Parsing font binary with opentype.js&hellip;</div>
  {:else if parseError}
    <div class="outline-state is-error">
      <strong>Could not parse outlines for this face.</strong>
      <p>
        {parseError}
      </p>
      <p class="outline-hint">
        Some system fonts use TrueType collections (<code>.ttc</code>) or <code>CFF2</code>
        variable tables that <code>opentype.js</code> cannot parse directly.
      </p>
    </div>
  {:else if outline}
    <div class="outline-canvas">
      <svg
        viewBox={`${outline.viewBox.x} ${outline.viewBox.y} ${outline.viewBox.width} ${outline.viewBox.height}`}
        preserveAspectRatio="xMidYMid meet"
        aria-label={`Vector outline for ${outline.text}`}
      >
        {#if showMetrics}
          <g class="metric-guides">
            <line x1={outline.viewBox.x} y1={-outline.metrics.ascender} x2={outline.viewBox.x + outline.viewBox.width} y2={-outline.metrics.ascender} stroke-width={unit * 0.9} stroke-dasharray={`${unit * 4} ${unit * 4}`} />
            <line x1={outline.viewBox.x} y1={-outline.metrics.capHeight} x2={outline.viewBox.x + outline.viewBox.width} y2={-outline.metrics.capHeight} stroke-width={unit * 0.9} stroke-dasharray={`${unit * 3} ${unit * 3}`} />
            <line x1={outline.viewBox.x} y1={-outline.metrics.xHeight} x2={outline.viewBox.x + outline.viewBox.width} y2={-outline.metrics.xHeight} stroke-width={unit * 0.9} stroke-dasharray={`${unit * 3} ${unit * 3}`} />
            <line x1={outline.viewBox.x} y1="0" x2={outline.viewBox.x + outline.viewBox.width} y2="0" class="guide-baseline" stroke-width={unit * 1.15} />
            <line x1={outline.viewBox.x} y1={-outline.metrics.descender} x2={outline.viewBox.x + outline.viewBox.width} y2={-outline.metrics.descender} stroke-width={unit * 0.9} stroke-dasharray={`${unit * 4} ${unit * 4}`} />

            <line x1="0" y1={outline.viewBox.y} x2="0" y2={outline.viewBox.y + outline.viewBox.height} stroke-width={unit * 0.85} />
            <line x1={outline.metrics.advanceWidth} y1={outline.viewBox.y} x2={outline.metrics.advanceWidth} y2={outline.viewBox.y + outline.viewBox.height} stroke-width={unit * 0.85} />

            <text x={outline.viewBox.x + unit * 6} y={-outline.metrics.ascender - unit * 4} font-size={unit * 10}>asc {outline.metrics.ascender}</text>
            <text x={outline.viewBox.x + unit * 6} y={-outline.metrics.capHeight - unit * 4} font-size={unit * 10}>cap {outline.metrics.capHeight}</text>
            <text x={outline.viewBox.x + unit * 6} y={-outline.metrics.xHeight - unit * 4} font-size={unit * 10}>x {outline.metrics.xHeight}</text>
            <text x={outline.viewBox.x + unit * 6} y={-unit * 4} font-size={unit * 10} class="guide-baseline-label">base 0</text>
            <text x={outline.viewBox.x + unit * 6} y={-outline.metrics.descender + unit * 11} font-size={unit * 10}>desc {outline.metrics.descender}</text>
          </g>
        {/if}

        <path
          d={outline.pathData}
          class={['glyph-path', showFill && 'has-fill', showStroke && 'has-stroke']}
          stroke-width={unit * 1.25}
        />

        {#if showHandles}
          <g class="handle-lines">
            {#each outline.handles as handle}
              <line
                x1={handle.anchorX}
                y1={handle.anchorY}
                x2={handle.x}
                y2={handle.y}
                stroke-width={unit * 0.85}
              />
            {/each}
          </g>
          <g class="handle-points">
            {#each uniqueOffCurvePoints as pt}
              <circle cx={pt.x} cy={pt.y} r={unit * 2.5} stroke-width={unit * 1} />
            {/each}
          </g>
        {/if}

        {#if showAnchors}
          <g class="anchor-points">
            {#each outline.anchors as pt}
              {#if pt.isCurve}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={unit * 2.9}
                  class={pt.isStart ? 'is-start' : undefined}
                  stroke-width={unit * 1.15}
                />
              {:else}
                <rect
                  x={pt.x - unit * 2.7}
                  y={pt.y - unit * 2.7}
                  width={unit * 5.4}
                  height={unit * 5.4}
                  class={pt.isStart ? 'is-start' : undefined}
                  stroke-width={unit * 1.15}
                />
              {/if}
            {/each}
          </g>
        {/if}
      </svg>
    </div>

    <div class="outline-footer">
      <div class="outline-legend">
        <span><i class="legend-dot is-start"></i>Start</span>
        <span><i class="legend-dot is-corner"></i>Corner</span>
        <span><i class="legend-dot is-curve"></i>Smooth</span>
        <span><i class="legend-dot is-handle"></i>Control</span>
      </div>

      <div class="outline-export">
        <button
          type="button"
          class="text-btn"
          onclick={() => copy(outline.pathData, 'path')}
        >
          {copiedKey === 'path' ? 'Copied path' : 'Copy path d'}
        </button>
        <button
          type="button"
          class="text-btn"
          onclick={() => copy(buildStandaloneSvg(outline), 'svg')}
        >
          {copiedKey === 'svg' ? 'Copied SVG' : 'Copy SVG'}
        </button>
        <button type="button" class="text-btn" onclick={downloadSvg}>
          Download SVG
        </button>
      </div>
    </div>

    <dl class="outline-stats">
      <div>
        <dt>Format</dt>
        <dd>{outline.formatLabel}</dd>
      </div>
      <div>
        <dt>UPM / Advance</dt>
        <dd>{outline.metrics.unitsPerEm} / {outline.metrics.advanceWidth}</dd>
      </div>
      <div>
        <dt>Contours</dt>
        <dd>{outline.counts.contours}</dd>
      </div>
      <div>
        <dt>On-curve pts</dt>
        <dd>{outline.counts.anchors}</dd>
      </div>
      <div>
        <dt>Off-curve pts</dt>
        <dd>{outline.counts.offCurve}</dd>
      </div>
      <div>
        <dt>Commands</dt>
        <dd>{outline.counts.commands}</dd>
      </div>
    </dl>
  {/if}
</div>
