/** FNV-1a 32 bit → [0, 1). Cùng hàm với domain (skillMap.seededUnit) để bố cục phụ không đổi giữa các lần vẽ. */
export function seededUnit(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 0x100000000;
}
