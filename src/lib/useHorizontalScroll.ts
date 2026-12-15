import { useCallback, useEffect, useRef, useState, type DragEvent, type MouseEvent } from 'react';

const DRAG_THRESHOLD_PX = 5;

/**
 * 讓橫向捲動列在桌面瀏覽器同時支援：
 * 1. 滑鼠垂直滾輪轉橫向捲動（使用 non-passive listener 以正常 preventDefault）
 * 2. 滑鼠左鍵按住拖拉平移（放開時若移動超過門檻，會擋掉同次釋放造成的按鈕誤觸）
 * 手機觸控仍維持原生慣性滑動，不做額外攔截。
 */
export function useHorizontalScroll<T extends HTMLElement = HTMLDivElement>() {
  const [element, setElement] = useState<T | null>(null);
  const elementRef = useRef<T | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const suppressClickRef = useRef(false);

  const containerRef = useCallback((node: T | null) => {
    elementRef.current = node;
    setElement(node);
  }, []);

  useEffect(() => {
    if (!element) return;

    const handleWheel = (e: WheelEvent) => {
      if (element.scrollWidth <= element.clientWidth) return;
      // 保留觸控板原本的橫向 deltaX 手勢，只將一般滑鼠滾輪的垂直捲動轉為橫向
      if (Math.abs(e.deltaY) >= Math.abs(e.deltaX) && e.deltaY !== 0) {
        e.preventDefault();
        element.scrollLeft += e.deltaY;
      }
    };

    element.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      element.removeEventListener('wheel', handleWheel);
    };
  }, [element]);

  const handleMouseDown = (e: MouseEvent<T>) => {
    if (e.button !== 0) return;
    const el = elementRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;

    const startX = e.clientX;
    const startScrollLeft = el.scrollLeft;
    let hasDragged = false;

    const handleMouseMove = (moveEvent: globalThis.MouseEvent) => {
      const deltaX = moveEvent.clientX - startX;
      if (!hasDragged && Math.abs(deltaX) > DRAG_THRESHOLD_PX) {
        hasDragged = true;
        setIsDragging(true);
      }
      if (hasDragged) {
        el.scrollLeft = startScrollLeft - deltaX;
      }
    };

    const handleMouseUp = () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      setIsDragging(false);

      if (hasDragged) {
        suppressClickRef.current = true;
        // 若放開位置在容器外或非點擊目標上，於下一個 tick 重設旗標避免卡住下次點擊
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  const handleClickCapture = (e: MouseEvent<T>) => {
    if (suppressClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
      suppressClickRef.current = false;
    }
  };

  const handleDragStart = (e: DragEvent<T>) => {
    e.preventDefault();
  };

  return {
    containerRef,
    elementRef,
    isDragging,
    handlers: {
      onMouseDown: handleMouseDown,
      onClickCapture: handleClickCapture,
      onDragStart: handleDragStart,
    },
  };
}
