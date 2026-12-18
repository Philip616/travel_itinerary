'use client';

import React, { useEffect } from 'react';
import { ItineraryDay, SpotItem } from '@/types/travel';
import { MAX_TRIP_DAYS } from '@/lib/dates';
import { useHorizontalScroll } from '@/lib/useHorizontalScroll';
import { Calendar, Edit3, Plus } from 'lucide-react';

interface DaySelectorProps {
  days: (ItineraryDay & { spots?: SpotItem[] })[];
  selectedDayId: string;
  onSelectDay: (dayId: string) => void;
  onAddDay?: () => void;
  onOpenEditDays?: () => void;
  isUpdating?: boolean;
}

export function DaySelector({
  days,
  selectedDayId,
  onSelectDay,
  onAddDay,
  onOpenEditDays,
  isUpdating = false,
}: DaySelectorProps) {
  const { containerRef, elementRef, isDragging, handlers } = useHorizontalScroll<HTMLDivElement>();

  // 切換天數時（僅在 selectedDayId 改變時）把超出可視範圍的目標按鈕水平捲進視窗，避免拖拉放開時被拉回原位
  useEffect(() => {
    if (!selectedDayId) return;
    const container = elementRef.current;
    if (!container) return;
    const activeButton = container.querySelector<HTMLElement>(`[data-day-id="${selectedDayId}"]`);
    if (!activeButton) return;
    const btnLeft = activeButton.offsetLeft;
    const btnRight = btnLeft + activeButton.offsetWidth;
    const viewLeft = container.scrollLeft;
    const viewRight = viewLeft + container.clientWidth;
    if (btnLeft < viewLeft) {
      container.scrollTo({ left: Math.max(0, btnLeft - 12), behavior: 'smooth' });
    } else if (btnRight > viewRight) {
      container.scrollTo({ left: btnRight - container.clientWidth + 12, behavior: 'smooth' });
    }
  }, [selectedDayId, elementRef]);

  return (
    <div className="w-full bg-white border-b border-slate-200/80 sticky top-16 z-30 shadow-2xs backdrop-blur-md bg-white/95">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5">
        <div className="flex items-center gap-2">
          {onOpenEditDays ? (
            <button
              type="button"
              onClick={onOpenEditDays}
              disabled={isUpdating}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-blue-600 bg-slate-100/90 hover:bg-blue-50 px-2.5 py-2 rounded-2xl shrink-0 transition-colors cursor-pointer disabled:opacity-50"
              title="調整旅程日期與總天數"
            >
              <Calendar className="w-3.5 h-3.5 text-blue-600" />
              <span className="hidden sm:inline">調整天數</span>
              <Edit3 className="w-3 h-3 text-slate-400" />
            </button>
          ) : (
            <div className="hidden sm:flex items-center gap-1.5 text-xs font-bold text-slate-500 mr-2 shrink-0">
              <Calendar className="w-4 h-4 text-blue-600" />
              <span>行程天數：</span>
            </div>
          )}

          <div
            ref={containerRef}
            {...handlers}
            className={`relative flex-1 min-w-0 flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5 select-none ${
              isDragging ? 'cursor-grabbing' : 'cursor-grab'
            }`}
          >
            {days.map((day) => {
              const isSelected = day.id === selectedDayId;
              const displayDate = day.date ? day.date.slice(5).replace('-', '/') : '';
              const customTheme = day.theme && day.theme !== `第 ${day.day_number} 天行程` ? day.theme : '';

              return (
                <button
                  key={day.id}
                  type="button"
                  data-day-id={day.id}
                  onClick={() => onSelectDay(day.id)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-2xl transition-all shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-blue-600 text-white shadow-md shadow-blue-500/25 font-bold scale-[1.02]'
                      : 'bg-slate-100/90 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                  }`}
                >
                  <span className="text-xs font-black uppercase tracking-wider">
                    Day {day.day_number}
                  </span>

                  {customTheme && (
                    <span className={`text-[11px] font-bold max-w-[100px] sm:max-w-[140px] truncate ${
                      isSelected ? 'text-blue-100' : 'text-slate-700'
                    }`}>
                      {customTheme}
                    </span>
                  )}

                  {displayDate && (
                    <span className={`text-[11px] font-medium ${isSelected ? 'text-blue-100' : 'text-slate-400'}`}>
                      {displayDate}
                    </span>
                  )}

                  {day.spots && day.spots.length > 0 && (
                    <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                      isSelected ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-600'
                    }`}>
                      {day.spots.length}
                    </span>
                  )}
                </button>
              );
            })}

            {onAddDay && days.length < MAX_TRIP_DAYS && (
              <button
                type="button"
                onClick={onAddDay}
                disabled={isUpdating}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-2xl border border-dashed border-blue-300 bg-blue-50/70 hover:bg-blue-100/80 text-blue-700 text-xs font-bold shrink-0 transition-colors cursor-pointer disabled:opacity-50"
                title="在旅程最後新增一天"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>新增一天</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
