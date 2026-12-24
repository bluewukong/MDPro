import { useCallback, useEffect, useRef, useState } from "react";
import { useUiStore } from "../stores/ui";

/** 缩放倍数范围：0.25× – 8×（spec SC-003）。 */
const MIN_SCALE = 0.25;
const MAX_SCALE = 8;
/** 每滚一格的缩放系数，逐格平滑缩放而非跳变。 */
const ZOOM_FACTOR = 1.15;
/** 判定为拖动的最小位移（像素），避免单击被误判为拖动。 */
const DRAG_THRESHOLD = 3;

interface DragState {
  startX: number;
  startY: number;
  originTx: number;
  originTy: number;
  moved: boolean;
}

/**
 * 图片预览层（spec User Story 3）。
 * - 滚轮以光标为中心缩放（FR-011）
 * - 按住拖动平移（FR-012）
 * - 双击复位到适配视口 / Esc 或点击背景关闭（FR-013）
 * - 重开或切换图片时重置缩放与位移（FR-014）
 */
export function ImagePreview({ src }: { src: string }) {
  const close = useUiStore((state) => state.setZoomSrc);
  const overlayRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [scale, setScale] = useState(1);
  const [tx, setTx] = useState(0);
  const [ty, setTy] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<DragState | null>(null);

  /** 复位到适配视口（FR-013 双击 / FR-014 重开）。 */
  const reset = useCallback(() => {
    setScale(1);
    setTx(0);
    setTy(0);
  }, []);

  // 切换图片时复位状态，避免沿用上一张的缩放与位移（FR-014）。
  useEffect(() => {
    reset();
  }, [src, reset]);

  // 打开预览时把焦点移入预览层，关闭卸载时还给打开前的焦点元素。
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    overlayRef.current?.focus();
    return () => previous?.focus?.();
  }, []);

  // 滚轮缩放：以光标所在位置为中心（FR-011）。
  // 使用原生非 passive 监听，确保 preventDefault 生效并阻止底层页面滚动。
  useEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const img = imgRef.current;
      if (!img) return;
      const rect = img.getBoundingClientRect();
      // 图片当前中心（已含 translate/scale 变换）。
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      // 光标相对图片中心的屏幕偏移。
      const dx = event.clientX - cx;
      const dy = event.clientY - cy;
      setScale((prev) => {
        // 光标下的图片局部坐标：以中心为原点、scale=1 为基准。
        const lx = dx / prev;
        const ly = dy / prev;
        const factor = event.deltaY < 0 ? ZOOM_FACTOR : 1 / ZOOM_FACTOR;
        const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, prev * factor));
        if (next === prev) return prev;
        // 保持光标下的局部点不动：
        //   newCenter = cursor - local * next
        //   平移增量 = newCenter - oldCenter = (cursor - oldCenter) - local * next
        setTx((ptx) => ptx + dx - lx * next);
        setTy((pty) => pty + dy - ly * next);
        return next;
      });
    };
    overlay.addEventListener("wheel", onWheel, { passive: false });
    return () => overlay.removeEventListener("wheel", onWheel);
  }, []);

  const onPointerDown = (event: React.PointerEvent<HTMLImageElement>) => {
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      originTx: tx,
      originTy: ty,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLImageElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) > DRAG_THRESHOLD) {
      drag.moved = true;
      setDragging(true);
    }
    if (drag.moved) {
      setTx(drag.originTx + dx);
      setTy(drag.originTy + dy);
    }
  };

  const endDrag = (event: React.PointerEvent<HTMLImageElement>) => {
    dragRef.current = null;
    setDragging(false);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      /* 指针已释放时忽略 */
    }
  };

  const onImageClick = (event: React.MouseEvent<HTMLImageElement>) => {
    // 单击图片不关闭（留给双击复位）；仅点击背景关闭（FR-013）。
    event.stopPropagation();
  };

  const onImageDoubleClick = (event: React.MouseEvent<HTMLImageElement>) => {
    event.stopPropagation();
    reset();
  };

  const cursor = dragging ? "grabbing" : scale > 1 ? "grab" : "default";

  return (
    <div
      ref={overlayRef}
      className="zoom-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="图片预览"
      tabIndex={-1}
      onClick={() => close(null)}
    >
      <img
        ref={imgRef}
        src={src}
        alt=""
        draggable={false}
        onClick={onImageClick}
        onDoubleClick={onImageDoubleClick}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        style={{
          transform: `translate(${tx}px, ${ty}px) scale(${scale})`,
          cursor,
        }}
      />
    </div>
  );
}
