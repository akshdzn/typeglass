<script lang="ts">
  import { onMount } from 'svelte';
  import type { GlassConfig } from '@ybouane/liquidglass';
  import { TableGlassController } from '../lib/tableGlass';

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

  let glassCanvas = $state<HTMLCanvasElement | null>(null);
  let glassCursor = $state('');
  let controller: TableGlassController | null = null;

  const glassConfig: GlassConfig = {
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
  };

  function loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  function fillRoundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  }

  onMount(() => {
    let cancelled = false;
    let bgImg: HTMLImageElement | null = null;
    let wordmarkImg: HTMLImageElement | null = null;
    let warningImg: HTMLImageElement | null = null;

    function drawScene(ctx: CanvasRenderingContext2D, vw: number, vh: number) {
      // Base background
      ctx.fillStyle = '#e8e8e8';
      ctx.fillRect(0, 0, vw, vh);

      // Scaled background SVG (matches preserveAspectRatio="none")
      if (bgImg) {
        ctx.drawImage(bgImg, 0, 0, vw, vh);
      }

      // TYPEGLASS wordmark
      if (wordmarkImg) {
        ctx.drawImage(wordmarkImg, vw / 2 - 281, vh / 2 - 112, 562, 221);
      }

      // Font Manager kicker
      ctx.fillStyle = 'rgba(0, 0, 0, 0.68)';
      ctx.font = '500 24px Geist, ui-sans-serif, system-ui, sans-serif';
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      if ('letterSpacing' in ctx) {
        (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '-2.16px';
      }
      ctx.fillText('Font Manager', vw / 2 - 279, vh / 2 - 155 + 3);

      // Load Fonts pill button
      const btnText = apiSupported
        ? isQuerying
          ? 'Loading...'
          : 'Load Fonts'
        : copiedUrl
          ? 'Copied'
          : isFirefox
            ? 'Copy URL'
            : 'Load Fonts';
      ctx.font = '500 24px Geist, ui-sans-serif, system-ui, sans-serif';
      const measured = ctx.measureText(btnText).width;
      const btnW = Math.max(129, Math.ceil(measured + 24));
      const btnH = 37;
      const btnX = vw / 2 + 149;
      const btnY = vh / 2 + 120;
      ctx.fillStyle = '#24211c';
      fillRoundRect(ctx, btnX, btnY, btnW, btnH, 48);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(btnText, btnX + btnW / 2, btnY + btnH / 2 + 1);

      // Bottom-left support-warning badge (left: 10, bottom: 10, 287x60)
      const swX = 10;
      const swY = vh - 10 - 60;

      // Dark icon box
      ctx.fillStyle = '#24211c';
      ctx.fillRect(swX, swY + 14, 46, 46);
      if (warningImg) {
        ctx.drawImage(warningImg, swX + 8, swY + 22, 30, 30);
      }

      // White body box
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(swX + 46, swY + 14, 227, 46);
      ctx.strokeStyle = '#24211c';
      ctx.lineWidth = 1;
      ctx.strokeRect(swX + 46.5, swY + 14.5, 226, 45);

      // Badge text
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      if ('letterSpacing' in ctx) {
        (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '-0.98px';
      }
      ctx.font = '400 14px Geist, ui-sans-serif, system-ui, sans-serif';
      ctx.fillText('Supported in Chromium Browsers only', swX + 52, swY + 22);
      if ('letterSpacing' in ctx) {
        (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '-0.7px';
      }
      ctx.font = '400 10px Geist, ui-sans-serif, system-ui, sans-serif';
      ctx.fillText('LOCAL FONT ACCESS API', swX + 52, swY + 42);

      // Beveled corner ribbon
      ctx.fillStyle = '#24211c';
      ctx.fillRect(swX + 220, swY, 53, 14);
      // Top wedge
      ctx.beginPath();
      ctx.moveTo(swX + 220, swY);
      ctx.lineTo(swX + 206, swY + 14);
      ctx.lineTo(swX + 220, swY + 14);
      ctx.closePath();
      ctx.fill();
      // Right top triangle
      ctx.beginPath();
      ctx.moveTo(swX + 273, swY + 14);
      ctx.lineTo(swX + 287, swY);
      ctx.lineTo(swX + 287, swY + 14);
      ctx.closePath();
      ctx.fill();
      // Right middle square
      ctx.fillRect(swX + 273, swY + 14, 14, 14);
      // Right bottom triangle
      ctx.beginPath();
      ctx.moveTo(swX + 273, swY + 28);
      ctx.lineTo(swX + 287, swY + 28);
      ctx.lineTo(swX + 273, swY + 42);
      ctx.closePath();
      ctx.fill();

      // Bottom-right akshdzn credit (right: 15, bottom: 10)
      if ('letterSpacing' in ctx) {
        (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '-1.12px';
      }
      ctx.font = '400 16px Geist, ui-sans-serif, system-ui, sans-serif';
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText('akshdzn', vw - 15, vh - 10);

      if ('letterSpacing' in ctx) {
        (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
      }
    }

    async function setup() {
      if (!glassCanvas) return;

      const [loadedBg, loadedWordmark, loadedWarning] = await Promise.all([
        loadImage('/landing-bg.svg'),
        loadImage('/typeglass-wordmark.svg'),
        loadImage('/warning-icon.svg'),
        document.fonts.load('500 24px Geist').catch(() => {}),
        document.fonts.load('400 14px Geist').catch(() => {}),
        document.fonts.load('400 16px Geist').catch(() => {}),
        document.fonts.ready,
      ]);

      if (cancelled || !glassCanvas) return;

      bgImg = loadedBg;
      wordmarkImg = loadedWordmark;
      warningImg = loadedWarning;

      controller = new TableGlassController({
        canvas: glassCanvas,
        config: glassConfig,
        pillWidth: 197,
        pillHeight: 87,
        initialAngleDeg: 12.99,
        initialOffsetX: 257,
        initialOffsetY: -97,
        drawScene,
        onCursorChange: (c) => {
          glassCursor = c;
        },
      });
    }

    setup();

    return () => {
      cancelled = true;
      controller?.destroy();
      controller = null;
    };
  });

  // Re-capture scene whenever the Load Fonts button label changes
  $effect(() => {
    void isQuerying;
    void copiedUrl;
    controller?.refreshScene();
  });
</script>

<div class="landing-root" style:cursor={glassCursor || undefined}>
  <div class="landing-base" aria-hidden="true"></div>

  <img
    class="landing-bg-svg"
    src="/landing-bg.svg"
    alt=""
    aria-hidden="true"
    draggable="false"
  />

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
    <a
      class="landing-credit"
      href="https://github.com/akshdzn"
      target="_blank"
      rel="noopener noreferrer"
    >akshdzn</a>
  </div>

  <!-- Interactive WebGL liquid glass overlay: always click-through except when window pointerdown hits the pill -->
  <canvas
    class="landing-glass-layer"
    bind:this={glassCanvas}
    aria-label="Draggable liquid glass pill"
  ></canvas>
</div>

<style>
  .landing-root {
    position: relative;
    width: 100vw;
    height: 100vh;
    overflow: hidden;
    background: #e8e8e8;
    font-family: 'Geist', ui-sans-serif, system-ui, sans-serif;
    user-select: none;
    -webkit-user-select: none;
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

  .landing-scene {
    position: relative;
    width: 100%;
    height: 100%;
    z-index: 2;
  }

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
    text-decoration: none;
    z-index: 2;
  }

  .landing-credit:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .landing-glass-layer {
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100vh;
    z-index: 5;
    pointer-events: none;
    touch-action: none;
  }
</style>
