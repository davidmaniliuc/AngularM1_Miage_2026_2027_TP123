import * as THREE from 'three';
import { hashString, mulberry32 } from './scene-helpers';

type Rng = () => number;
type Ctx2D = CanvasRenderingContext2D;

const PS_TRIANGLE = '#3eb489';
const PS_CIRCLE = '#e0463f';
const PS_CROSS = '#4a7bd6';
const PS_SQUARE = '#e27bb4';

const PLASTIC_MATERIALS = new Set([
  'TV_Shell',
  'TV_Bezel',
  'PS1_BodyGrey',
  'PS1_AccentGrey',
  'PS1_MemCard',
  'Case_Spine',
  'Case_Clear',
  'CRT_ShellCharcoal',
  'Boombox_Plastic',
  'Remote_Body',
]);

const FABRIC_MATERIALS = new Set([
  'Curtain_Fabric',
  'Rug_Fringe',
  'Sofa_Fabric',
  'Sofa_Pillow',
  'Sofa_Pillow_B',
  'Sofa_Pillow_C',
  'Sofa_Throw',
]);

interface TextureContext {
  readonly anisotropy: number;
  readonly rng: Rng;
  readonly track: <T extends THREE.Texture>(tex: T) => T;
  plasticNoise(): THREE.CanvasTexture;
}

export function makeCanvas(w: number, h: number): [HTMLCanvasElement, Ctx2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  return [canvas, ctx];
}

function toTexture(
  tc: TextureContext,
  canvas: HTMLCanvasElement,
  opts: { srgb?: boolean; repeat?: [number, number]; wrap?: boolean } = {},
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  // glTF UVs have their origin top-left, matching canvas row 0
  tex.flipY = false;
  tex.colorSpace = opts.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = tc.anisotropy;
  if (opts.wrap !== false) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  }
  if (opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  return tc.track(tex);
}

/** Converts a canvas to a grayscale data map with luminance remapped into [lo, hi]. */
function grayCanvas(src: HTMLCanvasElement, lo = 0, hi = 1): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(src.width, src.height);
  ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const luma = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255;
    const v = Math.round((lo + (hi - lo) * Math.min(1, luma * 1.6)) * 255);
    d[i] = d[i + 1] = d[i + 2] = v;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function noiseCanvas(size: number, rng: Rng, base: number, amp: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.max(0, Math.min(255, base + (rng() - 0.5) * 2 * amp));
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** Wavy horizontal grain lines clipped to a rectangle. */
function grainLines(
  ctx: Ctx2D,
  rng: Rng,
  x: number,
  y: number,
  w: number,
  h: number,
  count: number,
  dark: string,
  light: string,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  for (let i = 0; i < count; i++) {
    const ly = y + rng() * h;
    const amp = 0.4 + rng() * 2.2;
    const freq = 0.004 + rng() * 0.012;
    const phase = rng() * 6.28;
    ctx.strokeStyle = rng() > 0.35 ? dark : light;
    ctx.globalAlpha = 0.05 + rng() * 0.16;
    ctx.lineWidth = 0.6 + rng() * 1.6;
    ctx.beginPath();
    for (let px = x; px <= x + w; px += 12) {
      const py = ly + Math.sin(px * freq + phase) * amp;
      if (px === x) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- architectural & wood generators

/** Oak parquet: tile = 1.2 m (U, plank length) x 1.12 m (V, 8 planks of 0.14 m). */
function applyFloor(mat: THREE.MeshStandardMaterial, tc: TextureContext): void {
  const W = 1024;
  const rows = 8;
  const H = 1024;
  const rh = H / rows;
  const [canvas, ctx] = makeCanvas(W, H);
  ctx.fillStyle = '#3b2616';
  ctx.fillRect(0, 0, W, H);
  for (let r = 0; r < rows; r++) {
    const x0 = Math.floor(tc.rng() * W);
    for (const ox of [x0 - W, x0]) {
      const l = 0.36 + tc.rng() * 0.06;
      const col = `hsl(${28 + tc.rng() * 6}, ${42 + tc.rng() * 10}%, ${l * 100 * 0.62}%)`;
      ctx.fillStyle = col;
      ctx.fillRect(ox, r * rh, W, rh);
      grainLines(ctx, tc.rng, ox, r * rh, W, rh, 46, '#1e1008', '#a8743c');
      ctx.fillStyle = 'rgba(12,6,2,0.85)';
      ctx.fillRect(ox, r * rh, 2, rh);
    }
    ctx.fillStyle = 'rgba(12,6,2,0.8)';
    ctx.fillRect(0, r * rh, W, 2);
  }
  const rep: [number, number] = [1 / 1.2, 1 / 1.12];
  mat.map = toTexture(tc, canvas, { srgb: true, repeat: rep });
  const gray = grayCanvas(canvas, 0.45, 0.85);
  mat.roughnessMap = toTexture(tc, gray, { repeat: rep });
  mat.bumpMap = toTexture(tc, grayCanvas(canvas, 0.2, 0.8), { repeat: rep });
  mat.bumpScale = 0.7;
  mat.color.set(0xffffff);
  mat.roughness = 1;
}

function applyWall(mat: THREE.MeshStandardMaterial, tc: TextureContext): void {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#b4aca0';
  ctx.fillRect(0, 0, 512, 512);
  const n = noiseCanvas(512, tc.rng, 128, 20);
  ctx.globalAlpha = 0.20;
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(n, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  mat.map = toTexture(tc, canvas, { srgb: true });
  const bump = noiseCanvas(512, tc.rng, 128, 36);
  mat.bumpMap = toTexture(tc, bump);
  mat.bumpScale = 0.3;
  mat.color.set(0xffffff);
  mat.roughness = 0.94;
}

function applyBaseboard(mat: THREE.MeshStandardMaterial): void {
  mat.roughness = Math.max(mat.roughness, 0.58);
}

/** Rug: UV 0..1 over the whole rug; deep indigo field, muted 4-colour border motif. */
function applyRug(mat: THREE.MeshStandardMaterial, tc: TextureContext): void {
  const S = 1024;
  const [canvas, ctx] = makeCanvas(S, S);
  ctx.fillStyle = '#1f2335';
  ctx.fillRect(0, 0, S, S);
  const b = 70;
  ctx.fillStyle = '#2c2029';
  ctx.fillRect(28, 28, S - 56, S - 56);
  ctx.fillStyle = '#1b1f30';
  ctx.fillRect(28 + b, 28 + b, S - 56 - 2 * b, S - 56 - 2 * b);
  ctx.strokeStyle = 'rgba(210,194,162,0.58)';
  ctx.lineWidth = 3;
  ctx.strokeRect(28 + 8, 28 + 8, S - 72, S - 72);
  ctx.strokeRect(28 + b - 8, 28 + b - 8, S - 56 - 2 * b + 16, S - 56 - 2 * b + 16);
  const colours = [PS_TRIANGLE, PS_CIRCLE, PS_CROSS, PS_SQUARE];
  const step = 52;
  const inner = 28 + b / 2;
  ctx.globalAlpha = 0.55;
  let k = 0;
  const mark = (cx: number, cy: number, i: number): void => {
    ctx.fillStyle = ctx.strokeStyle = colours[i % 4];
    ctx.lineWidth = 4;
    const s = 11;
    ctx.beginPath();
    switch (i % 4) {
      case 0:
        ctx.moveTo(cx, cy - s);
        ctx.lineTo(cx + s, cy + s * 0.8);
        ctx.lineTo(cx - s, cy + s * 0.8);
        ctx.closePath();
        ctx.stroke();
        break;
      case 1:
        ctx.arc(cx, cy, s, 0, Math.PI * 2);
        ctx.stroke();
        break;
      case 2:
        ctx.moveTo(cx - s, cy - s);
        ctx.lineTo(cx + s, cy + s);
        ctx.moveTo(cx + s, cy - s);
        ctx.lineTo(cx - s, cy + s);
        ctx.stroke();
        break;
      default:
        ctx.strokeRect(cx - s, cy - s, 2 * s, 2 * s);
    }
  };
  for (let p = 28 + b; p <= S - 28 - b; p += step, k++) {
    mark(p, inner, k);
    mark(p, S - inner, k + 2);
    mark(inner, p, k + 1);
    mark(S - inner, p, k + 3);
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(205,190,160,0.13)';
  ctx.lineWidth = 2;
  const c = S / 2;
  for (let r = 80; r < 380; r += 60) {
    ctx.beginPath();
    ctx.moveTo(c, c - r);
    ctx.lineTo(c + r, c);
    ctx.lineTo(c, c + r);
    ctx.lineTo(c - r, c);
    ctx.closePath();
    ctx.stroke();
  }
  const weave = makeCanvas(S, S);
  const img = weave[1].createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const cell = ((x >> 2) + (y >> 2)) & 1 ? 150 : 100;
      const v = cell + (tc.rng() - 0.5) * 70;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  }
  weave[1].putImageData(img, 0, 0);
  ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha = 0.42;
  ctx.drawImage(weave[0], 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  mat.map = toTexture(tc, canvas, { srgb: true, wrap: false });
  mat.bumpMap = toTexture(tc, weave[0], { wrap: false });
  mat.bumpScale = 0.85;
  mat.roughnessMap = toTexture(tc, grayCanvas(weave[0], 0.82, 1), { wrap: false });
  mat.color.set(0xffffff);
  mat.roughness = 1;
}

/** Walnut: 1 m tile, rich warm grain along U. */
function applyWalnut(mat: THREE.MeshStandardMaterial, tc: TextureContext): void {
  const S = 1024;
  const [canvas, ctx] = makeCanvas(S, S);
  const grad = ctx.createLinearGradient(0, 0, 0, S);
  for (let i = 0; i <= 8; i++) {
    grad.addColorStop(i / 8, `hsl(${23 + tc.rng() * 5}, ${38 + tc.rng() * 10}%, ${16 + tc.rng() * 7}%)`);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);
  grainLines(ctx, tc.rng, 0, 0, S, S, 540, '#0d0502', '#8a5530');
  ctx.fillStyle = 'rgba(8,3,1,0.45)';
  for (let i = 0; i < 240; i++) ctx.fillRect(tc.rng() * S, tc.rng() * S, 6 + tc.rng() * 22, 1);
  mat.map = toTexture(tc, canvas, { srgb: true });
  mat.bumpMap = toTexture(tc, grayCanvas(canvas, 0.25, 0.75));
  mat.bumpScale = 0.45;
  mat.roughnessMap = toTexture(tc, grayCanvas(canvas, 0.42, 0.74));
  mat.color.set(0xffffff);
  mat.roughness = 1;
}

/** Speaker grille: perforated dark mesh. */
function applyGrille(mat: THREE.MeshStandardMaterial, tc: TextureContext): void {
  const cols = 50;
  const rows = 15;
  const W = 1024;
  const H = Math.round((W * rows) / cols);
  const [canvas, ctx] = makeCanvas(W, H);
  const cw = W / cols;
  const ch = H / rows;
  ctx.fillStyle = '#1a1a1d';
  ctx.fillRect(0, 0, W, H);
  const [bump, bctx] = makeCanvas(W, H);
  bctx.fillStyle = '#c8c8c8';
  bctx.fillRect(0, 0, W, H);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = (c + 0.5 + (r % 2 ? 0.5 : 0)) * cw;
      const cy = (r + 0.5) * ch;
      const rad = Math.min(cw, ch) * 0.3;
      ctx.fillStyle = '#030304';
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
      bctx.fillStyle = '#000';
      bctx.beginPath();
      bctx.arc(cx, cy, rad, 0, Math.PI * 2);
      bctx.fill();
    }
  }
  mat.map = toTexture(tc, canvas, { srgb: true, wrap: false });
  mat.bumpMap = toTexture(tc, bump, { wrap: false });
  mat.bumpScale = 1.2;
  mat.color.set(0xffffff);
  mat.roughness = 0.55;
}

// ---------------------------------------------------------------- posters & printed art

function drawPosterSunset(ctx: Ctx2D, w: number, h: number): void {
  const horizon = h * 0.58;
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#14102a');
  sky.addColorStop(0.6, '#4c2f55');
  sky.addColorStop(1, '#b8685a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizon);
  const cx = w / 2;
  const cy = horizon - 30;
  const sun = ctx.createLinearGradient(0, cy - 120, 0, cy + 120);
  sun.addColorStop(0, '#efc170');
  sun.addColorStop(1, '#d45e56');
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, horizon);
  ctx.clip();
  ctx.fillStyle = sun;
  ctx.beginPath();
  ctx.arc(cx, cy, 120, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4c2f55';
  for (let i = 0; i < 6; i++) ctx.fillRect(cx - 130, cy + 8 + i * 17, 260, 2 + i * 1.6);
  ctx.restore();
  ctx.fillStyle = '#120d1c';
  ctx.fillRect(0, horizon, w, h - horizon);
  ctx.strokeStyle = 'rgba(226,123,180,0.55)';
  ctx.lineWidth = 1.5;
  for (let i = -12; i <= 12; i++) {
    ctx.beginPath();
    ctx.moveTo(cx, horizon);
    ctx.lineTo(cx + i * 70, h);
    ctx.stroke();
  }
  for (let i = 1; i <= 9; i++) {
    const y = horizon + (h - horizon) * Math.pow(i / 9, 2);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.fillStyle = '#e0463f';
  ctx.globalAlpha = 0.78;
  ctx.fillRect(34, 0, 10, h * 0.22);
  ctx.fillStyle = '#4a7bd6';
  ctx.fillRect(52, 0, 10, h * 0.22);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#e9dcc4';
  ctx.font = '700 44px ui-monospace, Menlo, monospace';
  ctx.fillText('RALLYE 97', 34, h * 0.3);
  ctx.fillStyle = '#c9b99c';
  ctx.font = '500 14px ui-monospace, Menlo, monospace';
  ctx.fillText('COURSE DE NUIT  /  2 JOUEURS', 36, h * 0.3 + 26);
}

/** Poster C (right wall): warm minimalist 90s vinyl/audio-session print. */
function drawPosterVinyl(ctx: Ctx2D, w: number, h: number): void {
  ctx.fillStyle = '#ede5d4';
  ctx.fillRect(0, 0, w, h);
  // Muted indigo upper block
  ctx.fillStyle = '#1e273a';
  ctx.fillRect(34, 34, w - 68, h * 0.62);
  // Stylized vinyl disc emerging behind warm ochre circle
  ctx.fillStyle = '#d48b3c';
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.34, 136, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#13151c';
  ctx.beginPath();
  ctx.arc(w * 0.56, h * 0.39, 118, 0, Math.PI * 2);
  ctx.fill();
  // Grooves
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1.5;
  for (let r = 46; r <= 106; r += 10) {
    ctx.beginPath();
    ctx.arc(w * 0.56, h * 0.39, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#d44c3c';
  ctx.beginPath();
  ctx.arc(w * 0.56, h * 0.39, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ede5d4';
  ctx.beginPath();
  ctx.arc(w * 0.56, h * 0.39, 7, 0, Math.PI * 2);
  ctx.fill();
  // Typography footer
  ctx.fillStyle = '#1b1d24';
  ctx.font = '800 42px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.fillText('NUIT ANALOG', 36, h * 0.76);
  ctx.fillStyle = '#5d574c';
  ctx.font = '600 16px ui-monospace, Menlo, monospace';
  ctx.fillText('SESSIONS HI-FI  ·  PARIS 1996', 38, h * 0.81);
  // 4 subtle PS colour ticks
  const cols = [PS_TRIANGLE, PS_CIRCLE, PS_CROSS, PS_SQUARE];
  cols.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fillRect(38 + i * 32, h * 0.86, 22, 6);
  });
}

/** Poster D (behind sofa): wide mid-century twilight hills & moon print. */
function drawPosterLandscape(ctx: Ctx2D, w: number, h: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.7);
  sky.addColorStop(0, '#1e2c44');
  sky.addColorStop(0.55, '#46576c');
  sky.addColorStop(1, '#c88c68');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  // Pale cream sun/moon disc
  ctx.fillStyle = '#f3e5c6';
  ctx.beginPath();
  ctx.arc(w * 0.72, h * 0.30, 56, 0, Math.PI * 2);
  ctx.fill();
  // Layered geometric mountain silhouettes
  const layers: Array<[string, number, number, number]> = [
    ['#364156', 0.54, 0.14, 0.8],
    ['#273042', 0.64, 0.12, 2.2],
    ['#1d2230', 0.76, 0.08, 4.0],
    ['#14151c', 0.86, 0.05, 5.2],
  ];
  for (const [color, base, amp, phase] of layers) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 24) {
      const t = x / w;
      const y = h * (base - amp * (0.5 + 0.5 * Math.sin(t * Math.PI * 2.4 + phase) * Math.cos(t * Math.PI * 1.1)));
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  }
  // Thin cream mat border
  ctx.strokeStyle = '#e5dcc8';
  ctx.lineWidth = 24;
  ctx.strokeRect(12, 12, w - 24, h - 24);
}

function applyPoster(mat: THREE.MeshStandardMaterial, tc: TextureContext, variant: 'b' | 'c' | 'd'): void {
  const dims: Record<'b' | 'c' | 'd', [number, number]> = {
    b: [512, 680],
    c: [512, 670],
    d: [768, 436],
  };
  const [w, h] = dims[variant];
  const [canvas, ctx] = makeCanvas(w, h);
  if (variant === 'b') drawPosterSunset(ctx, w, h);
  else if (variant === 'c') drawPosterVinyl(ctx, w, h);
  else drawPosterLandscape(ctx, w, h);
  mat.map = toTexture(tc, canvas, { srgb: true, wrap: false });
  mat.color.set(0xffffff);
  mat.roughness = 0.58;
}

// ---------------------------------------------------------------- game cases, shelf spines, magazine, can, props

/** PS1 jewel case front cover (left black PlayStation spine bar + retro cover artwork). */
function applyCaseCover(mat: THREE.MeshStandardMaterial, tc: TextureContext, variant: 'a' | 'b' | 'c'): void {
  const S = 512;
  const [canvas, ctx] = makeCanvas(S, S);
  const spineW = 68;
  // Background art area
  if (variant === 'a') {
    const g = ctx.createLinearGradient(spineW, 0, S, S);
    g.addColorStop(0, '#0f274c');
    g.addColorStop(0.55, '#1d5b8c');
    g.addColorStop(1, '#091124');
    ctx.fillStyle = g;
    ctx.fillRect(spineW, 0, S - spineW, S);
    // Speed lines & checkered racing stripe
    ctx.fillStyle = '#e64b3c';
    ctx.fillRect(spineW, S * 0.58, S - spineW, 24);
    ctx.fillStyle = '#f2c14e';
    ctx.fillRect(spineW, S * 0.64, S - spineW, 10);
    ctx.fillStyle = '#f5f2e8';
    ctx.beginPath();
    ctx.arc(S * 0.64, S * 0.36, 84, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#10294a';
    ctx.beginPath();
    ctx.arc(S * 0.68, S * 0.38, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 44px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('APEX GT', spineW + 28, S * 0.80);
    ctx.fillStyle = '#b9d4ec';
    ctx.font = '600 18px ui-monospace, Menlo, monospace';
    ctx.fillText('TURBO CIRCUIT · PAL', spineW + 30, S * 0.87);
  } else if (variant === 'b') {
    const g = ctx.createLinearGradient(spineW, 0, spineW, S);
    g.addColorStop(0, '#3a111a');
    g.addColorStop(0.5, '#8c2a24');
    g.addColorStop(1, '#18090c');
    ctx.fillStyle = g;
    ctx.fillRect(spineW, 0, S - spineW, S);
    // Golden emblem & dramatic silhouette
    ctx.strokeStyle = '#f0c674';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(S * 0.56, 86);
    ctx.lineTo(S * 0.82, 260);
    ctx.lineTo(S * 0.56, 360);
    ctx.lineTo(S * 0.30, 260);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = '#f6e7cb';
    ctx.font = '700 42px Georgia, serif';
    ctx.fillText('SOLARIS VII', spineW + 26, S * 0.82);
    ctx.fillStyle = '#d9b589';
    ctx.font = '600 17px ui-monospace, Menlo, monospace';
    ctx.fillText('DISC 1 / 3  ·  RPG', spineW + 28, S * 0.89);
  } else {
    const g = ctx.createLinearGradient(spineW, 0, S, S);
    g.addColorStop(0, '#0d2b2b');
    g.addColorStop(0.5, '#1b6659');
    g.addColorStop(1, '#091518');
    ctx.fillStyle = g;
    ctx.fillRect(spineW, 0, S - spineW, S);
    // Neon wireframe grid circle
    ctx.strokeStyle = '#5ee0b5';
    ctx.lineWidth = 4;
    for (let r = 34; r <= 120; r += 26) {
      ctx.beginPath();
      ctx.arc(S * 0.58, S * 0.38, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#e7f5ee';
    ctx.font = '800 40px ui-monospace, Menlo, monospace';
    ctx.fillText('VECTOR 98', spineW + 26, S * 0.80);
    ctx.fillStyle = '#8ad6bd';
    ctx.font = '600 16px ui-monospace, Menlo, monospace';
    ctx.fillText('CYBER DRIFT EDITION', spineW + 28, S * 0.87);
  }
  // Authentic black PlayStation left spine bar
  ctx.fillStyle = '#111216';
  ctx.fillRect(0, 0, spineW, S);
  ctx.fillStyle = '#e8e8ec';
  ctx.save();
  ctx.translate(spineW * 0.52, S * 0.52);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.font = '700 22px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('PlayStation', 0, 8);
  ctx.restore();
  // Subtle plastic jewel-case specular diagonal sheen
  const sheen = ctx.createLinearGradient(0, 0, S, S);
  sheen.addColorStop(0.28, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.35, 'rgba(255,255,255,0.14)');
  sheen.addColorStop(0.42, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, S, S);
  mat.map = toTexture(tc, canvas, { srgb: true, wrap: false });
  mat.color.set(0xffffff);
  mat.roughness = 0.22;
}

/** Multi-title PS1 shelf spines: varied colours & typography across every row. */
function applyShelfSpines(mat: THREE.MeshStandardMaterial, tc: TextureContext, count: number, isVhs: boolean): void {
  const W = 512;
  const H = 256;
  const [canvas, ctx] = makeCanvas(W, H);
  const sw = W / count;
  const palettes = isVhs
    ? ['#d8cfb8', '#c84b3c', '#365884', '#2b6e57', '#d8a63e', '#5a3f6b', '#e5dfd1', '#b55638']
    : ['#ece8df', '#d9483b', '#2e63a8', '#2a7d60', '#d89b32', '#1c1d22', '#7a3b69', '#d4d7de'];
  for (let i = 0; i < count; i++) {
    const x = i * sw;
    const bg = palettes[Math.floor(tc.rng() * palettes.length)];
    ctx.fillStyle = bg;
    ctx.fillRect(x, 0, sw, H);
    // Dark separator groove between spines
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(x, 0, Math.max(1, sw * 0.08), H);
    // Coloured top/bottom accent band
    ctx.fillStyle = palettes[Math.floor(tc.rng() * palettes.length)];
    ctx.fillRect(x + sw * 0.1, H * 0.08, sw * 0.8, H * 0.14);
    if (isVhs) {
      ctx.fillStyle = 'rgba(20,20,24,0.65)';
      ctx.fillRect(x + sw * 0.22, H * 0.34, sw * 0.56, H * 0.42);
      ctx.fillStyle = '#f2ede2';
      ctx.fillRect(x + sw * 0.30, H * 0.40, sw * 0.40, H * 0.26);
    } else {
      // PS1 black top cap & vertical title bar
      ctx.fillStyle = '#111216';
      ctx.fillRect(x, 0, sw, H * 0.16);
      ctx.fillStyle = bg === '#1c1d22' ? '#ece8df' : '#18181c';
      ctx.fillRect(x + sw * 0.34, H * 0.26, sw * 0.30, H * 0.48);
    }
  }
  mat.map = toTexture(tc, canvas, { srgb: true, wrap: false });
  mat.color.set(0xffffff);
  mat.roughness = isVhs ? 0.65 : 0.48;
}

/** 90s retro French gaming magazine cover. */
function applyMagazine(mat: THREE.MeshStandardMaterial, tc: TextureContext, alt: boolean): void {
  const W = 512;
  const H = 680;
  const [canvas, ctx] = makeCanvas(W, H);
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  if (alt) {
    bg.addColorStop(0, '#5a1e24');
    bg.addColorStop(1, '#190e16');
  } else {
    bg.addColorStop(0, '#142c54');
    bg.addColorStop(1, '#0c1224');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  // Masthead banner
  ctx.fillStyle = alt ? '#e8b038' : '#e0463f';
  ctx.fillRect(0, 0, W, 118);
  ctx.fillStyle = alt ? '#181316' : '#ffffff';
  ctx.font = '900 62px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText(alt ? 'CONSOLE+' : 'PLAY MAG', 24, 82);
  ctx.font = '700 20px ui-monospace, Menlo, monospace';
  ctx.fillText(alt ? 'N°68 · SPÉCIAL 32-BIT' : 'N°24 · OCTOBRE 1997', 26, 108);
  // Hero cover illustration box
  ctx.fillStyle = alt ? '#1d4d59' : '#263868';
  ctx.fillRect(28, 142, W - 56, 320);
  ctx.fillStyle = alt ? '#e0643f' : '#4ec29b';
  ctx.beginPath();
  ctx.arc(W * 0.52, 300, 104, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#111524';
  ctx.beginPath();
  ctx.moveTo(90, 462);
  ctx.lineTo(250, 220);
  ctx.lineTo(420, 462);
  ctx.closePath();
  ctx.fill();
  // Cover headlines
  ctx.fillStyle = '#f8e66b';
  ctx.font = '800 34px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText(alt ? '100 ASTUCES PS1' : 'DOSSIER 3D :', 28, 520);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 26px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText(alt ? 'LES SECRETS DU BIOS' : 'LES HITS DE L’HIVER', 28, 560);
  // Yellow promo starburst badge
  ctx.fillStyle = '#f2c94c';
  ctx.beginPath();
  ctx.arc(W - 88, 200, 48, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#18181c';
  ctx.textAlign = 'center';
  ctx.font = '800 18px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('CD', W - 88, 196);
  ctx.fillText('DÉMO', W - 88, 218);
  // Barcode bottom-left
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(28, H - 72, 112, 46);
  ctx.fillStyle = '#111111';
  for (let x = 36; x < 132; x += 6) ctx.fillRect(x, H - 66, x % 12 === 0 ? 3 : 1.5, 34);
  mat.map = toTexture(tc, canvas, { srgb: true, wrap: false });
  mat.color.set(0xffffff);
  mat.roughness = 0.36;
}

/** Retro red/cream soda can wrap. */
function applySodaCan(mat: THREE.MeshStandardMaterial, tc: TextureContext): void {
  const W = 512;
  const H = 256;
  const [canvas, ctx] = makeCanvas(W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#a81818');
  g.addColorStop(0.5, '#cf2220');
  g.addColorStop(1, '#8c1212');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Crisp cream dynamic ribbon wave
  ctx.strokeStyle = '#f6efe0';
  ctx.lineWidth = 22;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 8) {
    const y = H * 0.54 + Math.sin((x / W) * Math.PI * 2) * 28;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  // Gold pin stripe
  ctx.strokeStyle = '#e5be63';
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 8) {
    const y = H * 0.54 + Math.sin((x / W) * Math.PI * 2) * 28 + 18;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'italic 800 44px Georgia, serif';
  ctx.fillText('Kola 97', 44, H * 0.44);
  ctx.fillText('Kola 97', 300, H * 0.44);
  mat.map = toTexture(tc, canvas, { srgb: true });
  mat.color.set(0xffffff);
  mat.metalness = 0.72;
  mat.roughness = 0.28;
}

/** Speckled warm terracotta stoneware texture. */
function applyTerracotta(mat: THREE.MeshStandardMaterial, tc: TextureContext): void {
  const S = 256;
  const [canvas, ctx] = makeCanvas(S, S);
  const g = ctx.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0, '#b86846');
  g.addColorStop(0.5, '#a45738');
  g.addColorStop(1, '#8a462b');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = tc.rng() > 0.5 ? 'rgba(235,200,175,0.22)' : 'rgba(55,22,12,0.25)';
    ctx.fillRect(tc.rng() * S, tc.rng() * S, 1 + tc.rng() * 2.5, 1 + tc.rng() * 2.5);
  }
  mat.map = toTexture(tc, canvas, { srgb: true });
  mat.bumpMap = toTexture(tc, noiseCanvas(S, tc.rng, 128, 38));
  mat.bumpScale = 0.45;
  mat.color.set(0xffffff);
  mat.roughness = 0.72;
}

/** Glossy rubber-plant leaf texture (U along length, V across width). */
function applyLeaf(mat: THREE.MeshStandardMaterial, tc: TextureContext): void {
  const W = 256;
  const H = 256;
  const [canvas, ctx] = makeCanvas(W, H);
  const g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, '#183d1c');
  g.addColorStop(0.6, '#1f4f24');
  g.addColorStop(1, '#285e2a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Subtle lateral veins
  ctx.strokeStyle = 'rgba(135,185,105,0.24)';
  ctx.lineWidth = 2;
  for (let i = 1; i <= 9; i++) {
    const x = i * (W / 10);
    ctx.beginPath();
    ctx.moveTo(x, H / 2);
    ctx.lineTo(x + 28, 8);
    ctx.moveTo(x, H / 2);
    ctx.lineTo(x + 28, H - 8);
    ctx.stroke();
  }
  // Pale midrib along V = 0.5
  ctx.strokeStyle = 'rgba(155,198,118,0.45)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, H / 2);
  ctx.lineTo(W, H / 2);
  ctx.stroke();
  mat.map = toTexture(tc, canvas, { srgb: true, wrap: false });
  mat.color.set(0xffffff);
  mat.roughness = 0.42;
}

/** Book cloth spine with subtle weave and gilded bands. */
function applyBookCloth(mat: THREE.MeshStandardMaterial, tc: TextureContext, baseHex: string): void {
  const S = 256;
  const [canvas, ctx] = makeCanvas(S, S);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, S, S);
  ctx.drawImage(noiseCanvas(S, tc.rng, 128, 22), 0, 0);
  ctx.globalAlpha = 0.78;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, S, S);
  ctx.globalAlpha = 1;
  // Gilded spine rules
  ctx.fillStyle = 'rgba(218,184,112,0.55)';
  ctx.fillRect(0, S * 0.16, S, 5);
  ctx.fillRect(0, S * 0.21, S, 2);
  ctx.fillRect(0, S * 0.80, S, 4);
  mat.map = toTexture(tc, canvas, { srgb: true });
  mat.color.set(0xffffff);
  mat.roughness = 0.82;
}

function applyCork(mat: THREE.MeshStandardMaterial, tc: TextureContext): void {
  const S = 128;
  const [canvas, ctx] = makeCanvas(S, S);
  ctx.fillStyle = '#8b633c';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 450; i++) {
    ctx.fillStyle = tc.rng() > 0.45 ? 'rgba(176,134,84,0.45)' : 'rgba(62,38,18,0.45)';
    ctx.fillRect(tc.rng() * S, tc.rng() * S, 2 + tc.rng() * 4, 1 + tc.rng() * 3);
  }
  mat.map = toTexture(tc, canvas, { srgb: true });
  mat.color.set(0xffffff);
  mat.roughness = 0.9;
}

function applyPlastic(mat: THREE.MeshStandardMaterial, tc: TextureContext): void {
  mat.bumpMap = tc.plasticNoise();
  mat.bumpScale = 0.22;
}

/** Woven fabric: keeps the Blender colour, adds fine weave bump + roughness (box UVs in metres). */
function applyFabric(mat: THREE.MeshStandardMaterial, tc: TextureContext): void {
  const S = 256;
  const [canvas, ctx] = makeCanvas(S, S);
  ctx.drawImage(noiseCanvas(S, tc.rng, 128, 34), 0, 0);
  const cell = 4;
  for (let y = 0; y < S; y += cell) {
    for (let x = 0; x < S; x += cell) {
      const warp = ((x + y) / cell) % 2 === 0;
      ctx.fillStyle = warp ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.18)';
      ctx.fillRect(x, y, cell, cell);
    }
  }
  const rep: [number, number] = [1 / 0.12, 1 / 0.12];
  mat.bumpMap = toTexture(tc, canvas, { repeat: rep });
  mat.bumpScale = 0.55;
  mat.roughnessMap = toTexture(tc, grayCanvas(canvas, 0.78, 1), { repeat: rep });
  mat.roughness = 1;
}

function applyLampShade(mat: THREE.MeshStandardMaterial, intensity: number): void {
  if (mat.emissive.getHex() === 0) mat.emissive.set(0xffb468);
  mat.emissiveIntensity = Math.max(mat.emissiveIntensity, intensity);
  mat.roughness = 0.85;
}

function applyWindowGlass(mat: THREE.MeshStandardMaterial): void {
  mat.color.set(0x8fa8cc);
  mat.transparent = true;
  mat.opacity = 0.08;
  mat.roughness = 0.05;
  mat.metalness = 0.1;
  mat.depthWrite = false;
}

// -------------------------------------------------------------------- entry

function hasUv(mesh: THREE.Mesh): boolean {
  return !!mesh.geometry?.getAttribute('uv');
}

/**
 * Applies canvas-generated textures to the loaded scene by glTF material name.
 * Returns every created texture so the caller can dispose them.
 */
export function applyProceduralTextures(root: THREE.Object3D, anisotropy: number): THREE.Texture[] {
  const created: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(tex: T): T => {
    created.push(tex);
    return tex;
  };
  let sharedNoise: THREE.CanvasTexture | undefined;
  const makeContext = (name: string): TextureContext => ({
    anisotropy,
    rng: mulberry32(hashString(name)),
    track,
    plasticNoise: () => {
      if (!sharedNoise) {
        const noise = noiseCanvas(128, mulberry32(0x5eed), 128, 60);
        sharedNoise = new THREE.CanvasTexture(noise);
        sharedNoise.flipY = false;
        sharedNoise.wrapS = sharedNoise.wrapT = THREE.RepeatWrapping;
        sharedNoise.repeat.set(6, 6);
        sharedNoise.anisotropy = anisotropy;
        track(sharedNoise);
      }
      return sharedNoise;
    },
  });

  const done = new Set<THREE.Material>();
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!(mat instanceof THREE.MeshStandardMaterial) || done.has(mat)) continue;
      const name = mat.name;
      const tc = makeContext(name);
      const uv = hasUv(obj);
      done.add(mat);
      switch (name) {
        case 'Lamp_Shade':
          applyLampShade(mat, 1.35);
          break;
        case 'FloorLamp_Shade':
          applyLampShade(mat, 1.15);
          break;
        case 'Window_Glass':
          applyWindowGlass(mat);
          break;
        case 'Baseboard_Paint':
          applyBaseboard(mat);
          break;
        case 'Floor_Oak':
          if (uv) applyFloor(mat, tc);
          break;
        case 'Wall_Paint':
          if (uv) applyWall(mat, tc);
          break;
        case 'Rug_Fabric':
          if (uv) applyRug(mat, tc);
          break;
        case 'Wood_Walnut':
          if (uv) applyWalnut(mat, tc);
          break;
        case 'TV_Grille':
          if (uv) applyGrille(mat, tc);
          break;
        case 'Poster_B':
          if (uv) applyPoster(mat, tc, 'b');
          break;
        case 'Poster_C':
          if (uv) applyPoster(mat, tc, 'c');
          break;
        case 'Poster_D':
          if (uv) applyPoster(mat, tc, 'd');
          break;
        case 'Case_Cover_A':
          if (uv) applyCaseCover(mat, tc, 'a');
          break;
        case 'Case_Cover_B':
          if (uv) applyCaseCover(mat, tc, 'b');
          break;
        case 'Case_Cover_C':
          if (uv) applyCaseCover(mat, tc, 'c');
          break;
        case 'Case_Label':
          if (uv) applyShelfSpines(mat, tc, 24, false);
          break;
        case 'VHS_Label':
          if (uv) applyShelfSpines(mat, tc, 18, true);
          break;
        case 'Magazine':
          if (uv) applyMagazine(mat, tc, false);
          break;
        case 'Magazine_B':
          if (uv) applyMagazine(mat, tc, true);
          break;
        case 'Soda_Can':
          if (uv) applySodaCan(mat, tc);
          break;
        case 'Pot_Ceramic':
          if (uv) applyTerracotta(mat, tc);
          break;
        case 'Plant_Leaf':
          if (uv) applyLeaf(mat, tc);
          break;
        case 'Book_Cloth_A':
          if (uv) applyBookCloth(mat, tc, '#342c28');
          break;
        case 'Book_Cloth_B':
          if (uv) applyBookCloth(mat, tc, '#6b3a2b');
          break;
        case 'Book_Cloth_C':
          if (uv) applyBookCloth(mat, tc, '#263d50');
          break;
        case 'Cork_Coaster':
          if (uv) applyCork(mat, tc);
          break;
        default:
          if (PLASTIC_MATERIALS.has(name) && uv) applyPlastic(mat, tc);
          else if (FABRIC_MATERIALS.has(name) && uv) applyFabric(mat, tc);
          else done.delete(mat);
      }
      mat.needsUpdate = true;
    }
  });
  return created;
}
