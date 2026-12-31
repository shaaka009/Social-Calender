export const TAG_COLOR_OPTIONS = [
  '#a03f3c',
  '#9d4616',
  '#855b00',
  '#27762f',
  '#007974',
  '#1666aa',
  '#5d55a9',
  '#9a3d62',
  '#3d4f96',
  '#556820',
  '#6d4a30',
  '#0d6e82',
];

// Pale bars for light mode. Old keys stay so tags saved before this palette still color.
const LIGHT_WASH = {
  '#a03f3c': '#ffe2de',
  '#9d4616': '#ffe4d6',
  '#855b00': '#f8eace',
  '#27762f': '#dbf3db',
  '#007974': '#cef4f1',
  '#1666aa': '#d8eeff',
  '#5d55a9': '#e8e8ff',
  '#9a3d62': '#f1e4e9',
  '#3d4f96': '#e4e6f0',
  '#556820': '#e7eae0',
  '#6d4a30': '#ebe6e2',
  '#0d6e82': '#ddebee',
  '#ff8c00': '#ffe8cc',
  '#ff4d4f': '#ffd8d9',
  '#40a9ff': '#d9efff',
  '#52c41a': '#dcf3d0',
  '#faad14': '#ffefcc',
  '#722ed1': '#e6d8f8',
  '#13c2c2': '#d2f3f3',
};

// Dark bars. Event titles are light in dark mode, so a pale wash would fail.
const DARK_BAR = {
  '#a03f3c': '#a03f3c',
  '#9d4616': '#9d4616',
  '#855b00': '#855b00',
  '#27762f': '#27762f',
  '#007974': '#007570',
  '#1666aa': '#1666aa',
  '#5d55a9': '#5d55a9',
  '#9a3d62': '#9a3d62',
  '#3d4f96': '#3d4f96',
  '#556820': '#556820',
  '#6d4a30': '#6d4a30',
  '#0d6e82': '#0d6e82',
  '#ff8c00': '#9e5600',
  '#ff4d4f': '#bc383a',
  '#40a9ff': '#286ca3',
  '#52c41a': '#32770f',
  '#faad14': '#895f0b',
  '#722ed1': '#722ed1',
  '#13c2c2': '#0b7474',
};

export function eventBarColor(hex, dark) {
  const key = String(hex || '').trim().toLowerCase();
  if (!key) return null;
  return (dark ? DARK_BAR : LIGHT_WASH)[key] || null;
}
