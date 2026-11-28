const DARK_TEXT = "#1D1D1D";
const LIGHT_TEXT = "#FFFFFF";

const channel = (v) => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
};

const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** Dark or white text, whichever has more contrast on `hex` (e.g. a tag color). */
export function readableTextOn(hex) {
  const bg = luminance(hex);
  if (bg === null) return DARK_TEXT;
  return contrast(bg, luminance(DARK_TEXT)) >= contrast(bg, 1) ? DARK_TEXT : LIGHT_TEXT;
}
