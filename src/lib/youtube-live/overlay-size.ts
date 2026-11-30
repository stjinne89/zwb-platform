// De maat van de OBS-overlay per stream (0348, 0350, 0359, 0378). Het lid kiest de
// grootte van het Zwift-beeld; het canvas volgt daaruit, zodat het Zwift-beeld
// in OBS op 100% staat en het lid alleen de positie hoeft te zetten.
// Opgeslagen wordt het canvas (`overlay_size`). Het canvas is altijd 16:9 en
// de overlay is ontworpen op 1920×1080; hij schaalt naar het canvas.
//
// - Kader (16:9-Zwift): het Zwift-beeld is 80% van het canvas, met de balk
//   links en boven eromheen.
// - Ultrawide (21:9-Zwift, 0359): het Zwift-beeld vult de volle breedte, met
//   een balk boven en een balk onder. Zo zien kijkers geen zwarte randen en
//   valt er niets van het beeld weg.
// - Webcam (0373): een gat voor het beeld van de webcam. Bij het kader
//   linksonder, zo breed als de kolom en naast Zwift, in 3:2: zo hoog als kan
//   met een stand van 10 rijen erboven (keuze eigenaar 2026-11-26); bij
//   ultrawide links in de balk onder, zo hoog als die balk, in 16:9.
// - Lager kader (0378, "Bart's versie"): Zwift 1920×1120, iets hoger dan
//   16:9 (een gemaximaliseerd venster op een 1920×1200-scherm). Hetzelfde
//   kader op canvas 2400×1350, met de balk boven lager (230 in plaats van
//   270). Zonder webcamgat (keuze eigenaar 2026-11-30). De sleutel is niet het
//   canvas, want dat hoort al bij '2400x1350'.
//
// Puur, voor de tests en /hulp.

export type OverlaySize =
  | "1600x900"
  | "1920x1080"
  | "2400x1350"
  | "2400x1350-1120"
  | "3200x1800"
  | "4800x2700"
  | "2560x1440"
  | "3440x1935";

export type OverlayLayout = "frame" | "wide" | "tall";

type Size = {
  key: OverlaySize;
  layout: OverlayLayout;
  width: number;
  height: number;
  zwift: Rect;
  /** Het webcamgat (0373), als de schakelaar aan staat; null: geen webcam bij deze maat. */
  cam: Rect | null;
  label: string;
};

type Rect = { x: number; y: number; width: number; height: number };

const frame = (zw: number, zh: number): Size => {
  const width = (zw * 5) / 4;
  const height = (zh * 5) / 4;
  return {
    key: `${width}x${height}` as OverlaySize,
    layout: "frame",
    width,
    height,
    zwift: { x: width - zw, y: height - zh, width: zw, height: zh },
    // Zo breed als de kolom (een vijfde van het canvas), in 3:2 (afgerond).
    cam: { x: 0, y: height - Math.round(((width - zw) * 2) / 3), width: width - zw, height: Math.round(((width - zw) * 2) / 3) },
    label: `Zwift ${zw}×${zh} · canvas ${width}×${height}`,
  };
};

/** Ultrawide: een 16:9-canvas zo breed als Zwift; `top` is de hoogte van de balk boven. */
const wide = (zw: number, zh: number, top: number): Size => {
  const height = (zw * 9) / 16;
  const foot = top + zh;
  return {
    key: `${zw}x${height}` as OverlaySize,
    layout: "wide",
    width: zw,
    height,
    zwift: { x: 0, y: top, width: zw, height: zh },
    // Zo hoog als de balk onder; de breedte afgerond op hele pixels.
    cam: { x: 0, y: foot, width: Math.round(((height - foot) * 16) / 9), height: height - foot },
    label: `Zwift ${zw}×${zh} ultrawide · canvas ${zw}×${height}`,
  };
};

/** Lager kader (0378): Zwift 1920×1120 rechtsonder op canvas 2400×1350, de balk boven 230 hoog. */
const tall: Size = {
  key: "2400x1350-1120",
  layout: "tall",
  width: 2400,
  height: 1350,
  zwift: { x: 480, y: 230, width: 1920, height: 1120 },
  cam: null,
  label: "Zwift 1920×1120 (Bart's versie) · canvas 2400×1350",
};

/** Per grootte van het Zwift-beeld; 1536×864 (canvas 1920×1080) is het ontwerp en de standaard. */
export const OVERLAY_SIZES: readonly Size[] = [
  frame(1280, 720),
  frame(1536, 864),
  frame(1920, 1080),
  tall,
  frame(2560, 1440),
  frame(3840, 2160),
  wide(2560, 1080, 200),
  wide(3440, 1440, 270),
];

export const DEFAULT_OVERLAY_SIZE: OverlaySize = "1920x1080";

export function overlaySize(value: unknown): OverlaySize {
  return OVERLAY_SIZES.some((s) => s.key === value) ? (value as OverlaySize) : DEFAULT_OVERLAY_SIZE;
}

function find(key: OverlaySize): Size {
  return OVERLAY_SIZES.find((s) => s.key === key) ?? OVERLAY_SIZES[1];
}

/** Hoeveel de overlay van 1920 breed vergroot of verkleint. */
export function overlayScale(key: OverlaySize): number {
  return find(key).width / 1920;
}

/** Het canvas in OBS (Basisresolutie) bij dit formaat. */
export function canvasFor(key: OverlaySize): { width: number; height: number } {
  const s = find(key);
  return { width: s.width, height: s.height };
}

/** Waar het Zwift-beeld in OBS staat, op 100%, in pixels van het canvas. */
export function zwiftWindowFor(key: OverlaySize): Rect {
  return { ...find(key).zwift };
}

/** Waar het beeld van de webcam staat (0373), op 100%, in pixels van het canvas; null zonder webcamgat. */
export function webcamWindowFor(key: OverlaySize): Rect | null {
  const cam = find(key).cam;
  return cam ? { ...cam } : null;
}

/** Het webcamgat in de maat van het ontwerp (1920 breed), voor de CSS; null zonder webcamgat. */
export function overlayCam(key: OverlaySize): { width: number; height: number } | null {
  const s = find(key);
  if (!s.cam) return null;
  const scale = s.width / 1920;
  return { width: s.cam.width / scale, height: s.cam.height / scale };
}

export function overlayLayout(key: OverlaySize): OverlayLayout {
  return find(key).layout;
}

/**
 * Het gat voor Zwift in de maat van het ontwerp (1920 breed), voor de CSS van
 * de overlay: bovenkant en hoogte. Bij het kader altijd 216 en 864, bij het
 * lagere kader 184 en 896.
 */
export function overlayHole(key: OverlaySize): { top: number; height: number } {
  const s = find(key);
  const scale = s.width / 1920;
  return { top: s.zwift.y / scale, height: s.zwift.height / scale };
}
