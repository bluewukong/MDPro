import { saveReadingState } from "../lib/bridge";
import type { ReadingPosition } from "../shared/ipc";

let positions: Record<string, ReadingPosition> = {};
let current: { path: string; position: ReadingPosition } | null = null;
let timer: number | undefined;

export function loadPositions(map: Record<string, ReadingPosition>) {
  positions = map;
}

export function getStoredPosition(path: string): ReadingPosition | null {
  return positions[path.toLowerCase()] ?? null;
}

/** 滚动时持续更新内存中的位置，并做去抖落盘。 */
export function trackPosition(path: string, position: ReadingPosition) {
  current = { path, position };
  positions[path.toLowerCase()] = position;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void flushPosition(), 600);
}

export async function flushPosition(): Promise<void> {
  window.clearTimeout(timer);
  const snapshot = current;
  if (!snapshot) return;
  try {
    await saveReadingState(snapshot.path, snapshot.position);
  } catch {
    // 保存失败不影响阅读
  }
}

export function resetTracking() {
  current = null;
}
