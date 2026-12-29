<script lang="ts">
  import { onMount } from 'svelte';
  import { LiquidGlass, invalidateFontEmbedCache } from '@ybouane/liquidglass';

  interface Props {
    apiSupported: boolean;
    isFirefox: boolean;
    isQuerying: boolean;
    errorMessage: string | null;
    onLoadFonts: () => void;
    onCopyUrl: () => void;
    copiedUrl: boolean;
  }

  let {
    apiSupported,
    isFirefox,
    isQuerying,
    errorMessage,
    onLoadFonts,
    onCopyUrl,
    copiedUrl,
  }: Props = $props();

  let rootEl = $state<HTMLDivElement | null>(null);
  let glassEl = $state<HTMLDivElement | null>(null);

  const glassConfig = JSON.stringify({
    blurAmount: 0.04,
    refraction: 0.9,
    chromAberration: 0.145,
    edgeHighlight: 0.39,
    specular: 0,
    fresnel: 2,
    distortion: 0,
    cornerRadius: 100,
    zRadius: 25,
    opacity: 1,
    saturation: 0,
    tintStrength: 0,
    brightness: 0,
    shadowOpacity: 0.3,
    shadowSpread: 10,
    shadowOffsetY: 1,
    floating: true,
    button: false,
    bevelMode: 0,
  });

  onMount(() => {
    let instance: LiquidGlass | null = null;
    let cancelled = false;

    async function setup() {
      if (!rootEl || !glassEl) return;

      // Ensure Unique (local VF) and Geist (Google Fonts) are loaded before
      // LiquidGlass caches fonts and rasterizes the background scene.
      try {
        await Promise.all([
          document.fonts.load('600 300px Unique'),
          document.fonts.load('500 24px Geist'),
          document.fonts.load('400 14px Geist'),
          document.fonts.ready,
        ]);
      } catch {
        // Proceed even if a font fails to report via FontFaceSet.
      }

      if (cancelled || !rootEl || !glassEl) return;

      invalidateFontEmbedCache();
      instance = await LiquidGlass.init({
        root: rootEl,
        glassElements: [glassEl],
      });

      if (cancelled && instance) {
        instance.destroy();
        instance = null;
      }
    }

    setup();

    return () => {
      cancelled = true;
      if (instance) {
        instance.destroy();
        instance = null;
      }
    };
  });
</script>

<div class="landing-root" bind:this={rootEl}>
  <!-- Solid base color captured by LiquidGlass (root itself is never captured) -->
  <div class="landing-base" aria-hidden="true"></div>

  <!-- Scaling background SVG (preserveAspectRatio="none" inside SVG) -->
  <img
    class="landing-bg-svg"
    src="/landing-bg.svg"
    alt=""
    aria-hidden="true"
    draggable="false"
  />

  <!-- Full-viewport scene wrapper at (0,0) with zero offset so html-to-image
       captures every element inside at its exact viewport position (otherwise
       position:absolute elements with left/top offsets get clipped out of
       their own toCanvas snapshot by @ybouane/liquidglass). -->
  <div class="landing-scene">
    <img
      class="landing-wordmark"
      src="/typeglass-wordmark.svg"
      alt="TYPEGLASS"
      width="562"
      height="221"
      draggable="false"
    />

    <p class="landing-kicker">Font Manager</p>

    {#if apiSupported}
      <button
        type="button"
        class="landing-load-btn"
        onclick={onLoadFonts}
        disabled={isQuerying}
      >
        {isQuerying ? 'Loading...' : 'Load Fonts'}
      </button>
    {:else}
      <button
        type="button"
        class="landing-load-btn"
        onclick={onCopyUrl}
      >
        {copiedUrl ? 'Copied' : isFirefox ? 'Copy URL' : 'Load Fonts'}
      </button>
    {/if}

    {#if errorMessage}
      <p class="landing-error" role="alert">{errorMessage}</p>
    {/if}

    <!-- Bottom-left support warning badge (Figma: left 10, top 650, 287x60) -->
    <div class="support-warning" role="note" aria-label="Supported in Chromium Browsers only">
      <div class="sw-icon-box">
        <img src="/warning-icon.svg" alt="" width="30" height="30" draggable="false" />
      </div>
      <div class="sw-body">
        <span class="sw-title">Supported in Chromium Browsers only</span>
        <span class="sw-sub">LOCAL FONT ACCESS API</span>
      </div>
      <!-- Decorative corner bevel matching Figma rectangles 2-6 -->
      <div class="sw-top-bar" aria-hidden="true"></div>
      <svg class="sw-top-wedge" viewBox="0 0 14 14" width="14" height="14" aria-hidden="true">
        <path d="M14 0H14L0 14H14V0Z" fill="#24211c" />
      </svg>
      <svg class="sw-side-top" viewBox="0 0 14 14" width="14" height="14" aria-hidden="true">
        <path d="M0 14L14 0V14H0Z" fill="#24211c" />
      </svg>
      <svg class="sw-side-mid" viewBox="0 0 14 14" width="14" height="14" aria-hidden="true">
        <rect width="14" height="14" fill="#24211c" />
      </svg>
      <svg class="sw-side-bot" viewBox="0 0 14 14" width="14" height="14" aria-hidden="true">
        <path d="M0 0H14L0 14V0Z" fill="#24211c" />
      </svg>
    </div>

    <!-- Bottom-right author credit (Figma: left 1129, top 689) -->
    <span class="landing-credit">akshdzn</span>
  </div>

  <!-- Draggable liquid glass pill (must be a direct child of .landing-root) -->
  <div
    class="landing-glass"
    bind:this={glassEl}
    data-config={glassConfig}
    role="img"
    aria-label="Draggable liquid glass lens"
  ></div>
</div>

<style>
  .landing-root {
    position: relative;
    width: 100vw;
    height: 100vh;
    overflow: hidden;
    background: #e8e8e8;
    font-family: 'Geist', ui-sans-serif, system-ui, sans-serif;
  }

  .landing-base {
    position: absolute;
    inset: 0;
    background: #e8e8e8;
    z-index: 0;
    pointer-events: none;
  }

  .landing-bg-svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    z-index: 1;
    pointer-events: none;
    user-select: none;
  }

  /* Full-viewport layer at (0,0) so html-to-image captures all children cleanly */
  .landing-scene {
    position: relative;
    width: 100%;
    height: 100%;
    z-index: 2;
  }

  /* Figma 1200x720 coordinates relative to center (600, 360):
   * TYPEGLASS wordmark: 562x221 centered horizontally, ink starts ~248px (top: -112px)
   * Font Manager: (321, 205) => (-279, -155)
   * Load Fonts:   (749, 480) => (+149, +120)
   */
  .landing-wordmark {
    position: absolute;
    left: calc(50% - 281px);
    top: calc(50% - 112px);
    width: 562px;
    height: 221px;
    display: block;
    z-index: 2;
    pointer-events: none;
    user-select: none;
  }

  .landing-kicker {
    position: absolute;
    left: calc(50% - 279px);
    top: calc(50% - 155px);
    margin: 0;
    font-family: 'Geist', sans-serif;
    font-weight: 500;
    font-size: 24px;
    line-height: 1.29;
    letter-spacing: -0.09em;
    color: rgba(0, 0, 0, 0.68);
    white-space: nowrap;
    z-index: 2;
  }

  .landing-load-btn {
    position: absolute;
    left: calc(50% + 149px);
    top: calc(50% + 120px);
    min-width: 129px;
    height: 37px;
    padding: 3px 12px;
    display: inline-flex;
    justify-content: center;
    align-items: center;
    gap: 10px;
    border: none;
    border-radius: 48px;
    background: #24211c;
    color: #ffffff;
    font-family: 'Geist', sans-serif;
    font-weight: 500;
    font-size: 24px;
    line-height: 1;
    letter-spacing: -0.09em;
    white-space: nowrap;
    cursor: pointer;
    z-index: 2;
    transition: transform 0.14s ease, opacity 0.14s ease, background-color 0.14s ease;
  }

  .landing-load-btn:hover:not(:disabled) {
    background: #14120f;
    transform: translateY(-1px);
  }

  .landing-load-btn:active:not(:disabled) {
    transform: translateY(0);
  }

  .landing-load-btn:disabled {
    opacity: 0.7;
    cursor: wait;
  }

  .landing-error {
    position: absolute;
    left: calc(50% - 279px);
    top: calc(50% + 170px);
    margin: 0;
    max-width: 557px;
    font-family: 'Geist', sans-serif;
    font-size: 13px;
    color: #991b1b;
    background: rgba(254, 242, 242, 0.92);
    border: 1px solid #fecaca;
    padding: 6px 10px;
    border-radius: 6px;
    z-index: 2;
  }

  /* Figma support-warning: (10, 650) size 287x60 in 1200x720 => left: 10px, bottom: 10px */
  .support-warning {
    position: absolute;
    left: 10px;
    bottom: 10px;
    width: 287px;
    height: 60px;
    z-index: 2;
    pointer-events: none;
  }

  .sw-icon-box {
    position: absolute;
    left: 0;
    top: 14px;
    width: 46px;
    height: 46px;
    background: #24211c;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .sw-body {
    position: absolute;
    left: 46px;
    top: 14px;
    width: 227px;
    height: 46px;
    background: #ffffff;
    border: 1px solid #24211c;
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: 0 6px;
    gap: 2px;
  }

  .sw-title {
    font-family: 'Geist', sans-serif;
    font-weight: 400;
    font-size: 14px;
    line-height: 18px;
    letter-spacing: -0.07em;
    color: #000000;
    white-space: nowrap;
  }

  .sw-sub {
    font-family: 'Geist', sans-serif;
    font-weight: 400;
    font-size: 10px;
    line-height: 13px;
    letter-spacing: -0.07em;
    color: #000000;
    white-space: nowrap;
  }

  .sw-top-bar {
    position: absolute;
    left: 220px;
    top: 0;
    width: 53px;
    height: 14px;
    background: #24211c;
  }

  .sw-top-wedge {
    position: absolute;
    left: 206px;
    top: 0;
    display: block;
  }

  .sw-side-top {
    position: absolute;
    left: 273px;
    top: 0;
    display: block;
  }

  .sw-side-mid {
    position: absolute;
    left: 273px;
    top: 14px;
    display: block;
  }

  .sw-side-bot {
    position: absolute;
    left: 273px;
    top: 28px;
    display: block;
  }

  /* Figma akshdzn: (1129, 689) size 56x21 in 1200x720 => right: 15px, bottom: 10px */
  .landing-credit {
    position: absolute;
    right: 15px;
    bottom: 10px;
    font-family: 'Geist', sans-serif;
    font-weight: 400;
    font-size: 16px;
    line-height: 21px;
    letter-spacing: -0.07em;
    color: #000000;
    z-index: 2;
  }

  /* Figma glass: (768.56, 198) size 197x87 in 1200x720
   * Offset from frame center (600, 360) is (+168.56, -162)
   * Note: Kept axis-aligned (no CSS rotate) because @ybouane/liquidglass
   * samples axis-aligned getBoundingClientRect() and overwrites transform on drag.
   */
  .landing-glass {
    position: absolute;
    left: calc(50% + 168.56px);
    top: calc(50% - 162px);
    width: 197px;
    height: 87px;
    border-radius: 96px;
    background: rgba(255, 255, 255, 0.1);
    z-index: 5;
    cursor: grab;
    touch-action: none;
  }

  .landing-glass:active {
    cursor: grabbing;
  }
</style>
