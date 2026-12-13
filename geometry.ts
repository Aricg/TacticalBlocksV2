export const width = 900,
  height = 600;
export const attackRange = 76;
export const influenceRadius = 220;
export const weight = (d: number) => Math.max(0, 1 - d / influenceRadius) ** 2;
