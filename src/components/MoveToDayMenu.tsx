import { useEffect, useRef, type RefObject } from 'react';
import { CalendarArrowUp } from 'lucide-react';
import type { ItineraryDay } from '@/types/travel';

export type MoveTargetDay = Pick<ItineraryDay, 'id' | 'day_number' | 'date' | 'theme'>;

interface MoveToDayMenuProps {
  /** 可搬過去的天（呼叫端應已排除地點目前所在的那天） */
  days: MoveTargetDay[];
  onSelect: (dayId: string) => void;
  onClose: () => void;
  /** 開關選單的按鈕；在它上面按下時不觸發「點外面關閉」，交給按鈕自己切換 */
  triggerRef?: RefObject<HTMLElement | null>;
}

export function MoveToDayMenu({ days, onSelect, onClose, triggerRef }: MoveToDayMenuProps) {
  const ref = useRef<HTMLDivElement>(null);

  // 點選單外面或按 Esc 時關閉
  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (ref.current?.contains(target) || triggerRef?.current?.contains(target)) return;
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose, triggerRef]);

  return (
    <div
      ref={ref}
      role="menu"
      onClick={(e) => e.stopPropagation()}
      className="absolute right-2 top-14 z-40 w-60 max-w-[calc(100vw-3rem)] bg-white border border-slate-200 rounded-2xl shadow-xl p-1.5 animate-in fade-in zoom-in-95 duration-150"
    >
      <p className="flex items-center gap-1.5 px-2.5 pt-1.5 pb-2 text-[11px] font-bold text-slate-500">
        <CalendarArrowUp className="w-3.5 h-3.5" />
        移到其他天（接在該天最後）
      </p>
      <div className="max-h-64 overflow-y-auto">
        {days.map((day) => {
          const displayDate = day.date ? day.date.slice(5).replace('-', '/') : '';
          const customTheme = day.theme && day.theme !== `第 ${day.day_number} 天行程` ? day.theme : '';
          return (
            <button
              key={day.id}
              type="button"
              role="menuitem"
              onClick={() => onSelect(day.id)}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-left text-xs hover:bg-blue-50 transition-colors cursor-pointer"
            >
              <span className="font-black text-slate-900 shrink-0">Day {day.day_number}</span>
              {displayDate && <span className="text-slate-400 shrink-0">{displayDate}</span>}
              {customTheme && <span className="text-slate-600 font-medium truncate">{customTheme}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
