/** Рисунки новогоднего оформления: общие для сайта и карточки баллов бота. */

export const BULB_COLORS = [
  "#ff4d4f",
  "#ffc53d",
  "#36cf6b",
  "#40a9ff",
  "#b37feb",
];

/** Колпак в `viewBox="0 0 64 52"`: заливка и контур каждой части. */
export const HAT_VIEW_BOX = "0 0 64 52";
export const HAT_PATHS: { d: string; fill: string }[] = [
  {
    d: "M8 40C10 20 22 5 38 6c10 1 17 9 19 21-5-4-9-6-13-5 5 5 8 11 9 18Z",
    fill: "#e5303c",
  },
  {
    d: "M38 6c10 1 17 9 19 21-5-4-9-6-13-5-2-6-4-11-9-15Z",
    fill: "#bf1f2d",
  },
  {
    d: "M9 36h44a6 6 0 0 1 0 12H9a6 6 0 0 1 0-12Z",
    fill: "#ffffff",
  },
  { d: "M57 23a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z", fill: "#ffffff" },
];
