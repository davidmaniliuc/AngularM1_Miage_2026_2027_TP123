import * as THREE from 'three';
import { hashString, mulberry32 } from './scene-helpers';
import { makeCanvas } from './scene-textures';

/**
 * The living parts of the room, bound by glTF node name after load:
 * the night city seen through the window (every `Outside_*` node), the wall clock,
 * the live digital clock radio, and soft floating dust motes in the warm lamp light.
 *
 * Every `Outside_*` material becomes unlit and fog-free, because the outside sits
 * 13 to 54 m away, beyond the room's fog range, and is lit by itself, not by the room.
 */
export interface RoomLife {
  /** `seconds` is any monotonic clock, `now` the wall-clock time shown by the clocks. */
  update(seconds: number, now: Date): void;
  dispose(): void;
}

export interface RoomLifeOptions {
  readonly reducedMotion: boolean;
  readonly anisotropy: number;
  readonly pixelRatio: number;
}

/** Called every frame; `seconds` stays at 0 under reduced motion so every element holds a still pose. */
type Animate = (seconds: number, now: Date) => void;

interface LifeKit extends RoomLifeOptions {
  texture(canvas: HTMLCanvasElement, wrap?: boolean): THREE.CanvasTexture;
  own(resource: { dispose(): void }): void;
  find(name: string): THREE.Object3D | undefined;
  rng: () => number;
}

type Binding = (mesh: THREE.Mesh, kit: LifeKit) => Animate | void;

const OUTSIDE_PREFIX = 'Outside_';

const BINDINGS: Readonly<Record<string, Binding>> = {
  Outside_Sky: bindSky,
  Outside_Moon: bindMoon,
  Outside_MoonHalo: bindMoonHalo,
  Outside_Clouds: bindClouds,
  Outside_StreetGlow: bindStreetGlow,
  Outside_Buildings_Near: (mesh, kit) => bindFacade(mesh, kit, FACADES.near),
  Outside_Buildings_Mid: (mesh, kit) => bindFacade(mesh, kit, FACADES.mid),
  Outside_Buildings_Far: (mesh, kit) => bindFacade(mesh, kit, FACADES.far),
  Outside_AviationLight: (mesh) => bindAviationLight(mesh, 0),
  Outside_AviationLight_B: (mesh) => bindAviationLight(mesh, 0.85),
  Outside_Airplane: bindAirplane,
  Clock_Dial: bindClockDial,
  Clock_HandHour: (mesh) => clockHand(mesh, (now) => (now.getHours() % 12) / 12 + now.getMinutes() / 720),
  Clock_HandMinute: (mesh) => clockHand(mesh, (now) => now.getMinutes() / 60 + now.getSeconds() / 3600),
  Clock_HandSecond: bindSecondHand,
  ClockRadio_Display: bindClockRadio,
};

export function createRoomLife(root: THREE.Object3D, options: RoomLifeOptions): RoomLife {
  root.updateMatrixWorld(true);
  const owned: Array<{ dispose(): void }> = [];
  const animators: Animate[] = [];
  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) meshes.push(obj);
  });

  const makeKit = (seedName: string): LifeKit => ({
    ...options,
    rng: mulberry32(hashString(seedName)),
    own: (resource) => owned.push(resource),
    find: (name) => root.getObjectByName(name),
    texture: (canvas, wrap = false) => {
      const tex = new THREE.CanvasTexture(canvas);
      // glTF UVs have their origin top-left, matching canvas row 0
      tex.flipY = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = options.anisotropy;
      if (wrap) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      owned.push(tex);
      return tex;
    },
  });

  for (const mesh of meshes) {
    if (mesh.name.startsWith(OUTSIDE_PREFIX)) makeOutside(mesh, owned);
    const bind = BINDINGS[mesh.name];
    if (!bind) continue;
    const animate = bind(mesh, makeKit(mesh.name));
    if (animate) animators.push(animate);
  }

  // Subtle floating dust motes in the warm lamp & window moonlight (only when the full room is loaded)
  if (root.getObjectByName('Lamp_Shade') || root.getObjectByName('FloorLamp_Shade')) {
    animators.push(addDustMotes(root, makeKit('Room_DustMotes')));
  }

  return {
    update(seconds, now) {
      const t = options.reducedMotion ? 0 : seconds;
      for (const animate of animators) animate(t, now);
    },
    dispose() {
      for (const resource of owned) resource.dispose();
      owned.length = 0;
      animators.length = 0;
    },
  };
}

/** Swaps the glTF material for an unlit, fog-free one that keeps its colour and transparency. */
function makeOutside(mesh: THREE.Mesh, owned: Array<{ dispose(): void }>): void {
  const old = mesh.material as THREE.MeshStandardMaterial;
  const basic = new THREE.MeshBasicMaterial({
    name: old.name,
    color: old.emissive.clone().multiplyScalar(old.emissiveIntensity),
    transparent: old.transparent,
    opacity: old.opacity,
    depthWrite: !old.transparent,
    fog: false,
  });
  old.dispose();
  mesh.material = basic;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  owned.push(basic);
}

function basicOf(mesh: THREE.Mesh): THREE.MeshBasicMaterial {
  return mesh.material as THREE.MeshBasicMaterial;
}

function worldBox(mesh: THREE.Mesh): THREE.Box3 {
  return new THREE.Box3().setFromObject(mesh);
}

/** Canvas row of a world height on a mesh whose UVs span its bounds top to bottom. */
function rowOf(box: THREE.Box3, worldY: number, height: number): number {
  return ((box.max.y - worldY) / (box.max.y - box.min.y)) * height;
}

// ---------------------------------------------------------------- sky, stars, moon, clouds, street mist

function bindSky(mesh: THREE.Mesh, kit: LifeKit): Animate {
  const box = worldBox(mesh);
  const H = 512;
  const [canvas, ctx] = makeCanvas(16, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  const stop = (y: number, color: string) =>
    g.addColorStop(THREE.MathUtils.clamp(rowOf(box, y, H) / H, 0, 1), color);
  stop(box.max.y, '#030612');
  stop(22, '#070e26');
  stop(11, '#0f1b3f');
  stop(5.0, '#1e2852');
  stop(2.0, '#363259');
  // Warm urban amber-rose horizon glow behind the skyline
  stop(0.2, '#624358');
  stop(-3.5, '#764948');
  stop(box.min.y, '#211520');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, H);
  const mat = basicOf(mesh);
  mat.map = kit.texture(canvas);
  mat.color.set(0xffffff);
  return addStars(mesh, box, kit);
}

/** Multi-temperature star field just in front of the sky plane; each star twinkles at its own rate. */
function addStars(sky: THREE.Mesh, box: THREE.Box3, kit: LifeKit): Animate {
  const count = 1600;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const sizes = new Float32Array(count);
  const tints = new Float32Array(count * 3);
  const inFront = box.getCenter(new THREE.Vector3()).x < 0 ? box.max.x + 0.3 : box.min.x - 0.3;
  const low = Math.max(box.min.y, 2.5);
  const starPalette: Array<[number, number, number]> = [
    [0.82, 0.90, 1.0],
    [1.0, 0.96, 0.88],
    [1.0, 0.88, 0.72],
    [0.74, 0.84, 1.0],
  ];
  for (let i = 0; i < count; i++) {
    positions[i * 3] = inFront;
    positions[i * 3 + 1] = low + (box.max.y - low) * Math.pow(kit.rng(), 0.82);
    positions[i * 3 + 2] = box.min.z + (box.max.z - box.min.z) * kit.rng();
    seeds[i] = kit.rng();
    sizes[i] = (kit.rng() > 0.93 ? 3.0 : 1.3 + kit.rng() * 1.1) * kit.pixelRatio;
    const c = starPalette[Math.floor(kit.rng() * starPalette.length)];
    tints[i * 3] = c[0];
    tints[i * 3 + 1] = c[1];
    tints[i * 3 + 2] = c[2];
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aTint', new THREE.BufferAttribute(tints, 3));
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      attribute float aSize;
      attribute vec3 aTint;
      uniform float uTime;
      varying float vAlpha;
      varying vec3 vTint;
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        float twinkle = 0.60 + 0.40 * sin(uTime * (0.7 + aSeed * 2.6) + aSeed * 61.0);
        vAlpha = (0.32 + 0.68 * fract(aSeed * 7.13)) * twinkle;
        vTint = aTint;
        gl_PointSize = aSize;
      }`,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying vec3 vTint;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        gl_FragColor = vec4(vTint, vAlpha * smoothstep(0.5, 0.12, d));
      }`,
    transparent: true,
    depthWrite: false,
  });
  const stars = new THREE.Points(geometry, material);
  stars.name = 'Outside_Stars';
  stars.frustumCulled = false;
  sky.parent?.add(stars);
  kit.own(geometry);
  kit.own(material);
  kit.own({ dispose: () => stars.removeFromParent() });
  return (seconds) => {
    material.uniforms['uTime'].value = seconds;
  };
}

function bindMoon(mesh: THREE.Mesh, kit: LifeKit): void {
  const S = 256;
  const [canvas, ctx] = makeCanvas(S, S);
  const c = S / 2;
  const disc = ctx.createRadialGradient(c - 22, c - 22, 8, c, c, c);
  disc.addColorStop(0, '#fff9eb');
  disc.addColorStop(0.76, '#ebe3cc');
  disc.addColorStop(1, '#bcb49e');
  ctx.fillStyle = disc;
  ctx.fillRect(0, 0, S, S);
  for (const [x, y, r, a] of [
    [0.36, 0.34, 0.17, 0.50],
    [0.60, 0.28, 0.12, 0.42],
    [0.54, 0.56, 0.15, 0.48],
    [0.32, 0.64, 0.10, 0.40],
    [0.68, 0.66, 0.08, 0.36],
  ]) {
    const m = ctx.createRadialGradient(x * S, y * S, 0, x * S, y * S, r * S);
    m.addColorStop(0, `rgba(128,124,114,${a})`);
    m.addColorStop(1, 'rgba(128,124,114,0)');
    ctx.fillStyle = m;
    ctx.fillRect(0, 0, S, S);
  }
  const mat = basicOf(mesh);
  mat.map = kit.texture(canvas);
  mat.color.setScalar(1.22);
}

function bindMoonHalo(mesh: THREE.Mesh, kit: LifeKit): void {
  const S = 256;
  const [canvas, ctx] = makeCanvas(S, S);
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(220,224,248,0.58)');
  g.addColorStop(0.22, 'rgba(170,188,235,0.22)');
  g.addColorStop(0.55, 'rgba(120,145,205,0.06)');
  g.addColorStop(1, 'rgba(100,125,190,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const mat = basicOf(mesh);
  mat.map = kit.texture(canvas);
  mat.color.set(0xffffff);
  mat.opacity = 1;
  mat.transparent = true;
  mat.depthWrite = false;
  mat.blending = THREE.AdditiveBlending;
}

/** Soft warm golden-rose street glow rising from the urban canyon below the window. */
function bindStreetGlow(mesh: THREE.Mesh, kit: LifeKit): void {
  const W = 512;
  const H = 256;
  const [canvas, ctx] = makeCanvas(W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(120,76,96,0)');
  g.addColorStop(0.42, 'rgba(165,98,84,0.16)');
  g.addColorStop(0.75, 'rgba(218,136,84,0.34)');
  g.addColorStop(1, 'rgba(235,152,82,0.45)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Subtle distant bokeh pools of streetlamps & traffic below
  for (let i = 0; i < 42; i++) {
    const bx = kit.rng() * W;
    const by = H * (0.62 + kit.rng() * 0.36);
    const br = 8 + kit.rng() * 24;
    const col = kit.rng() > 0.25 ? '255,186,108' : '240,86,74';
    const rg = ctx.createRadialGradient(bx, by, 0, bx, by, br);
    rg.addColorStop(0, `rgba(${col},0.35)`);
    rg.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = rg;
    ctx.fillRect(bx - br, by - br, br * 2, br * 2);
  }
  const mat = basicOf(mesh);
  mat.map = kit.texture(canvas);
  mat.color.set(0xffffff);
  mat.opacity = 1;
  mat.transparent = true;
  mat.depthWrite = false;
  mat.blending = THREE.AdditiveBlending;
}

/** Thin moonlit cloud banks, tiling horizontally so they drift gently past the moon. */
function bindClouds(mesh: THREE.Mesh, kit: LifeKit): Animate {
  const box = worldBox(mesh);
  const W = 1024;
  const H = 512;
  const [canvas, ctx] = makeCanvas(W, H);
  const moon = kit.find('Outside_Moon');
  const band = rowOf(box, (moon ? new THREE.Box3().setFromObject(moon) : box).getCenter(new THREE.Vector3()).y, H);
  for (let i = 0; i < 100; i++) {
    const y = band + (kit.rng() - 0.5) * (i < 65 ? 110 : 320);
    const x = kit.rng() * W;
    const rx = 45 + kit.rng() * 150;
    const ry = rx * (0.11 + kit.rng() * 0.12);
    for (const ox of [x - W, x, x + W]) {
      const g = ctx.createRadialGradient(ox, y, 0, ox, y, rx);
      g.addColorStop(0, `rgba(155,172,208,${0.09 + kit.rng() * 0.14})`);
      g.addColorStop(1, 'rgba(155,172,208,0)');
      ctx.fillStyle = g;
      ctx.save();
      ctx.translate(ox, y);
      ctx.scale(1, ry / rx);
      ctx.translate(-ox, -y);
      ctx.fillRect(ox - rx, y - rx, rx * 2, rx * 2);
      ctx.restore();
    }
  }
  const tex = kit.texture(canvas, true);
  const mat = basicOf(mesh);
  mat.map = tex;
  mat.color.set(0xffffff);
  mat.opacity = 1;
  mat.transparent = true;
  mat.depthWrite = false;
  const speed = 0.28 / Math.max(1, box.max.z - box.min.z);
  return (seconds) => {
    tex.offset.x = (seconds * speed) % 1;
  };
}

// ---------------------------------------------------------------- city architecture & living apartments

interface FacadeStyle {
  readonly wall: string;
  readonly ledge: string;
  readonly pane: string;
  readonly litRatio: number;
  /** Windows switch on/off and one neighbor's CRT TV flickers softly. */
  readonly live: boolean;
  readonly dim: number;
}

const FACADES = {
  near: { wall: '#0c0f18', ledge: '#161b29', pane: '#171d2c', litRatio: 0.34, live: true, dim: 1.0 },
  mid: { wall: '#13192c', ledge: '#1d2640', pane: '#1d263d', litRatio: 0.28, live: false, dim: 0.88 },
  far: { wall: '#1d243e', ledge: '#273052', pane: '#252e4a', litRatio: 0.22, live: false, dim: 0.72 },
} as const satisfies Record<string, FacadeStyle>;

const WINDOW_LIGHTS = ['#ffd490', '#f5b868', '#ffe6b8', '#a8c2ff', '#d48d52', '#ffe0a2'];

const TILE_W = 12;
const TILE_H = 22.4;
const COLS = 14;
const FLOORS = 8;

function bindFacade(mesh: THREE.Mesh, kit: LifeKit, style: FacadeStyle): Animate | void {
  const W = 512;
  const H = 768;
  const cw = W / COLS;
  const ch = H / FLOORS;
  const [canvas, ctx] = makeCanvas(W, H);
  ctx.fillStyle = style.wall;
  ctx.fillRect(0, 0, W, H);

  // Architectural floor ledges / cornices & subtle vertical pilasters
  ctx.fillStyle = style.ledge;
  for (let r = 0; r < FLOORS; r++) {
    ctx.fillRect(0, r * ch, W, 3);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  for (let c = 0; c < COLS; c += 4) {
    ctx.fillRect(c * cw, 0, 3, H);
  }

  // 0 = dark, 1..N = lit colour index, 99 = neighbor's flickering TV room
  const cells = new Uint8Array(COLS * FLOORS);
  const curtains = new Uint8Array(COLS * FLOORS);
  for (let i = 0; i < cells.length; i++) {
    cells[i] = kit.rng() < style.litRatio ? 1 + Math.floor(kit.rng() * WINDOW_LIGHTS.length) : 0;
    curtains[i] = Math.floor(kit.rng() * 4);
  }
  const tvCell = style.live ? Math.floor(COLS * 2 + 5) : -1;
  if (tvCell >= 0) cells[tvCell] = 99;

  const paint = (i: number, tvTint?: string) => {
    const x = (i % COLS) * cw;
    const y = Math.floor(i / COLS) * ch;
    const wx = x + cw * 0.20;
    const wy = y + ch * 0.28;
    const ww = cw * 0.60;
    const wh = ch * 0.46;

    // Dark window recess surround
    ctx.fillStyle = '#07090f';
    ctx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);

    if (cells[i] === 99) {
      ctx.fillStyle = tvTint ?? '#7ca8ff';
      ctx.fillRect(wx, wy, ww, wh);
    } else if (cells[i]) {
      const col = WINDOW_LIGHTS[cells[i] - 1];
      const grad = ctx.createLinearGradient(wx, wy, wx, wy + wh);
      grad.addColorStop(0, col);
      grad.addColorStop(1, '#b67442');
      ctx.globalAlpha = style.dim;
      ctx.fillStyle = grad;
      ctx.fillRect(wx, wy, ww, wh);
      ctx.globalAlpha = 1;
      // Optional half-drawn blind or side curtain inside lit apartment
      if (curtains[i] === 1) {
        ctx.fillStyle = 'rgba(18,16,24,0.52)';
        ctx.fillRect(wx, wy, ww, wh * 0.36);
      } else if (curtains[i] === 2) {
        ctx.fillStyle = 'rgba(20,16,26,0.45)';
        ctx.fillRect(wx, wy, ww * 0.28, wh);
      }
    } else {
      ctx.fillStyle = style.pane;
      ctx.fillRect(wx, wy, ww, wh);
      // Faint sky reflection on unlit glass
      ctx.fillStyle = 'rgba(110,138,195,0.12)';
      ctx.fillRect(wx, wy, ww, wh * 0.45);
    }
    // Crisp center window mullion
    ctx.fillStyle = style.wall;
    ctx.fillRect(wx + ww * 0.47, wy, Math.max(1.5, ww * 0.06), wh);
    ctx.fillRect(wx, wy + wh * 0.46, ww, Math.max(1.2, wh * 0.05));
    // Subtle sill under each window
    ctx.fillStyle = style.ledge;
    ctx.fillRect(wx - 2, wy + wh + 2, ww + 4, 2.5);
  };

  for (let i = 0; i < cells.length; i++) paint(i);
  const tex = kit.texture(canvas, true);
  tex.repeat.set(1 / TILE_W, 1 / TILE_H);
  const mat = basicOf(mesh);
  mat.map = tex;
  mat.color.set(0xffffff);
  prepareFacadeGeometry(mesh.geometry);
  mat.vertexColors = true;
  if (!style.live) return;

  let lastFlip = 0;
  let lastTvTick = -1;
  const tvPalette = ['#7faaff', '#9bc2ff', '#6b8ce0', '#a8b8f0', '#5a88d6'];
  return (seconds) => {
    let dirty = false;
    const step = Math.floor(seconds / 2.6);
    if (step !== lastFlip) {
      lastFlip = step;
      const flips = kit.rng() < 0.35 ? 2 : 1;
      for (let k = 0; k < flips; k++) {
        const i = Math.floor(kit.rng() * cells.length);
        if (i === tvCell) continue;
        cells[i] = cells[i] ? 0 : 1 + Math.floor(kit.rng() * WINDOW_LIGHTS.length);
        paint(i);
        dirty = true;
      }
    }
    // Neighbor's subtle CRT blue flicker (~4 Hz)
    const tvTick = Math.floor(seconds * 4);
    if (tvCell >= 0 && tvTick !== lastTvTick) {
      lastTvTick = tvTick;
      paint(tvCell, tvPalette[tvTick % tvPalette.length]);
      dirty = true;
    }
    if (dirty) tex.needsUpdate = true;
  };
}

/**
 * Bakes directional shading so front faces read brighter than sides, and maps roof UVs
 * onto bare concrete so no apartment windows appear on rooftops.
 */
function prepareFacadeGeometry(geometry: THREE.BufferGeometry): void {
  const normal = geometry.getAttribute('normal');
  const uv = geometry.getAttribute('uv');
  if (!normal || !uv) return;
  const colors = new Float32Array(normal.count * 3);
  for (let i = 0; i < normal.count; i++) {
    const up = normal.getY(i) > 0.9;
    const shade = up ? 0.65 : 0.58 + 0.42 * Math.max(0, normal.getX(i));
    colors[i * 3] = colors[i * 3 + 1] = colors[i * 3 + 2] = shade;
    if (up) uv.setXY(i, 0.005 * TILE_W, 0.005 * TILE_H);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

/** Red obstruction light on a telecom tower: slow blink with optional phase offset. */
function bindAviationLight(mesh: THREE.Mesh, phaseOffset: number): Animate {
  const color = basicOf(mesh).color;
  return (seconds) => {
    const phase = ((seconds + phaseOffset) % 1.8) / 1.8;
    const level = phase < 0.38 ? 1 : 0.06 + 0.94 * Math.max(0, 1 - (phase - 0.38) * 12);
    color.setRGB(3 * level, 0.18 * level, 0.08 * level);
  };
}

/** Slow-drifting distant airplane crossing the high night sky with a soft double-strobe. */
function bindAirplane(mesh: THREE.Mesh): Animate {
  const mat = basicOf(mesh);
  const baseZ = mesh.position.z;
  const baseY = mesh.position.y;
  return (seconds) => {
    const cycle = (seconds * 0.022) % 1;
    // Glides gently across the sky along Z (glTF Z = -Blender Y)
    mesh.position.z = baseZ - 42 * cycle + 16;
    mesh.position.y = baseY + 2.2 * Math.sin(cycle * Math.PI);
    const strobe = (seconds % 1.4) < 0.12 ? 2.6 : 0.55;
    mat.color.setRGB(strobe, strobe * 0.85, strobe * 0.72);
  };
}

// ---------------------------------------------------------------- wall clock & digital clock radio

/** A hand modelled pointing at 12, its origin on the dial centre; `turns` is the fraction of a full turn. */
function clockHand(mesh: THREE.Object3D, turns: (now: Date) => number): Animate {
  return (_seconds, now) => {
    mesh.rotation.z = -turns(now) * Math.PI * 2;
  };
}

/** A quartz second hand ticks once a second; under reduced motion the clock goes without one. */
function bindSecondHand(mesh: THREE.Mesh, kit: LifeKit): Animate | void {
  if (kit.reducedMotion) {
    mesh.visible = false;
    return;
  }
  return clockHand(mesh, (now) => now.getSeconds() / 60);
}

/** Cream dial with minute marks and bold numerals; UVs span the dial's bounds. */
function bindClockDial(mesh: THREE.Mesh, kit: LifeKit): void {
  const S = 512;
  const c = S / 2;
  const [canvas, ctx] = makeCanvas(S, S);
  const face = ctx.createRadialGradient(c, c * 0.8, 20, c, c, c);
  face.addColorStop(0, '#f3eee0');
  face.addColorStop(1, '#ddd5c2');
  ctx.fillStyle = face;
  ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = '#1b1b1d';
  ctx.lineCap = 'butt';
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const hour = i % 5 === 0;
    const r0 = c * (hour ? 0.8 : 0.86);
    ctx.lineWidth = hour ? 9 : 3;
    ctx.beginPath();
    ctx.moveTo(c + Math.sin(a) * r0, c - Math.cos(a) * r0);
    ctx.lineTo(c + Math.sin(a) * c * 0.93, c - Math.cos(a) * c * 0.93);
    ctx.stroke();
  }
  ctx.fillStyle = '#161618';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 48px "Helvetica Neue", Helvetica, Arial, sans-serif';
  for (let h = 1; h <= 12; h++) {
    const a = (h / 12) * Math.PI * 2;
    ctx.fillText(String(h), c + Math.sin(a) * c * 0.61, c - Math.cos(a) * c * 0.61 + 2);
  }
  ctx.fillStyle = '#6b665c';
  ctx.font = '500 20px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.fillText('QUARTZ', c, c + c * 0.34);
  const mat = mesh.material as THREE.MeshStandardMaterial;
  mat.map = kit.texture(canvas);
  mat.color.set(0xffffff);
  mat.roughness = 0.55;
  mat.needsUpdate = true;
}

/** Live red LED digital clock radio display on the bookshelf showing local HH:MM. */
function bindClockRadio(mesh: THREE.Mesh, kit: LifeKit): Animate {
  const W = 256;
  const H = 96;
  const [canvas, ctx] = makeCanvas(W, H);
  const tex = kit.texture(canvas);
  const mat = mesh.material as THREE.MeshStandardMaterial;
  mat.map = tex;
  mat.emissiveMap = tex;
  mat.color.set(0xffffff);
  mat.emissive.set(0xff3822);
  mat.emissiveIntensity = 1.9;
  mat.roughness = 0.25;
  mat.needsUpdate = true;

  let lastKey = '';
  return (seconds, now) => {
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const colon = kit.reducedMotion || Math.floor(seconds * 2) % 2 === 0;
    const key = `${hh}${colon ? ':' : ' '}${mm}`;
    if (key === lastKey) return;
    lastKey = key;
    ctx.fillStyle = '#140504';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,40,20,0.12)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 66px ui-monospace, Menlo, monospace';
    ctx.fillText('88:88', W / 2, H / 2 + 2);
    ctx.fillStyle = '#ff4b32';
    ctx.fillText(key, W / 2, H / 2 + 2);
    tex.needsUpdate = true;
  };
}

// ---------------------------------------------------------------- subtle floating dust motes

/** Soft drifting dust motes suspended in the warm lamp & moonlight beams. */
function addDustMotes(root: THREE.Object3D, kit: LifeKit): Animate {
  const count = 90;
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    // Distributed inside the central living-room volume (glTF coords: X right, Y up, Z toward viewer)
    positions[i * 3] = -1.55 + kit.rng() * 3.35;
    positions[i * 3 + 1] = 0.25 + kit.rng() * 1.65;
    positions[i * 3 + 2] = -0.55 + kit.rng() * 2.55;
    phases[i * 3] = kit.rng() * 6.28;
    phases[i * 3 + 1] = 0.18 + kit.rng() * 0.32;
    phases[i * 3 + 2] = kit.rng();
    sizes[i] = (1.6 + kit.rng() * 2.0) * kit.pixelRatio;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec3 aPhase;
      attribute float aSize;
      uniform float uTime;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        float t = uTime * aPhase.y + aPhase.x;
        p.x += sin(t * 0.9) * 0.045;
        p.y += cos(t * 0.65) * 0.035;
        p.z += sin(t * 0.75 + 1.4) * 0.04;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float shimmer = 0.55 + 0.45 * sin(t * 1.6 + aPhase.z * 12.0);
        vAlpha = 0.22 * shimmer;
        gl_PointSize = aSize * (2.2 / max(0.8, -mv.z));
      }`,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float soft = smoothstep(0.5, 0.05, d);
        gl_FragColor = vec4(1.0, 0.90, 0.74, vAlpha * soft);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const motes = new THREE.Points(geometry, material);
  motes.name = 'Room_DustMotes';
  root.add(motes);
  kit.own(geometry);
  kit.own(material);
  kit.own({ dispose: () => motes.removeFromParent() });
  return (seconds) => {
    material.uniforms['uTime'].value = seconds;
  };
}
