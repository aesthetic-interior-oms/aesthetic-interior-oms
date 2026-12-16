/**
 * Utilities for parsing, comparing, and resolving mobile app versions.
 */

export function parseVersionParts(version: string): number[] {
  return version
    .replace(/^v/i, "")
    .split(/[.+_-]/)
    .map((part) => {
      const n = parseInt(part, 10);
      return Number.isFinite(n) ? n : 0;
    });
}

/**
 * Compares two version strings.
 * Returns > 0 if `b` is newer than `a`, < 0 if `a` is newer than `b`, 0 if equal.
 * Suitable for `.sort(compareVersionsDesc)` (newest first).
 */
export function compareVersionsDesc(a: string, b: string): number {
  const pa = parseVersionParts(a);
  const pb = parseVersionParts(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pb[i] ?? 0) - (pa[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return b.localeCompare(a);
}

/** Returns true when `current` is strictly older than `target`. */
export function isVersionOlder(current: string, target: string): boolean {
  return compareVersionsDesc(current, target) > 0;
}
