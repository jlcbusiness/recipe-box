const minTileWidth = 220;
const tileHeight = 234;
const gridGap = 12;
export const findGridMinimumPageSize = 10;
export const findGridMaximumPageSize = 100;

export function getFindGridPageSize(gridWidth: number, availableHeight: number) {
  const columns = Math.floor((gridWidth + gridGap) / (minTileWidth + gridGap));
  const rows = Math.floor((availableHeight + gridGap) / (tileHeight + gridGap));
  const estimate = columns * rows;
  return Math.min(findGridMaximumPageSize, Math.max(findGridMinimumPageSize, estimate));
}
