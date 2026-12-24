import { saveReadingState } from "../lib/bridge";
import type { ReadingPosition } from "../shared/ipc";

/** 滚动停止后延迟落盘的防抖窗口，避免长文档滚动时频繁写盘。 */
const FLUSH_DELAY_MS = 1200;

let positions: Record<string, ReadingPosition> = {};
let current: { path: string; position: ReadingPosition } | null = null;
let timer: number | undefined;

export function loadPositions(map: Record<string, ReadingPosition>) {
  positions = map;
}

export function getStoredPosition(path: string): ReadingPosition | null {
  return positions[path.toLowerCase()] ?? null;
}

/** 位置是否发生需要记录/落盘的实质变化（与 Rust 侧容差保持一致）。 */
function positionChanged(prev: ReadingPosition, next: ReadingPosition): boolean {
  return (
    prev.anchorId !== next.anchorId ||
    Math.abs(prev.offset - next.offset) >= 1 ||
    Math.abs(prev.percent - next.percent) >= 0.0005
  );
}

/** 滚动时持续更新内存中的位置，并做去抖落盘。 */
export function trackPosition(path: string, position: ReadingPosition) {
  const key = path.toLowerCase();
  const previous = positions[key];
  if (previous && !positionChanged(previous, position)) return;
  current = { path, position };
  positions[key] = position;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void flushPosition(), FLUSH_DELAY_MS);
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
