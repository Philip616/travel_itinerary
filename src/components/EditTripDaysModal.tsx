'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, Minus, Plus, X, AlertTriangle, Loader2 } from 'lucide-react';
import { addDaysToDate, diffDaysInclusive, MAX_TRIP_DAYS } from '@/lib/dates';
import type { DayWithSpots } from '@/lib/tripDays';
import { ConfirmDialog } from '@/components/ConfirmDialog';

interface EditTripDaysModalProps {
  isOpen: boolean;
  startDate: string;
  endDate: string;
  days: DayWithSpots[];
  isSaving?: boolean;
  onSave: (newStartDate: string, newEndDate: string) => Promise<void> | void;
  onClose: () => void;
}

export function EditTripDaysModal({
  isOpen,
  startDate,
  endDate,
  days,
  isSaving = false,
  onSave,
  onClose,
}: EditTripDaysModalProps) {
  const [draftStartDate, setDraftStartDate] = useState(startDate);
  const [draftEndDate, setDraftEndDate] = useState(endDate);
  const [daysCount, setDaysCount] = useState(Math.max(1, days.length));
  const [daysInput, setDaysInput] = useState(String(Math.max(1, days.length)));
  const [showShortenConfirm, setShowShortenConfirm] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const initialCount = Math.min(
      MAX_TRIP_DAYS,
      Math.max(1, diffDaysInclusive(startDate, endDate) || days.length || 1),
    );
    setDraftStartDate(startDate);
    setDraftEndDate(endDate || addDaysToDate(startDate, initialCount - 1));
    setDaysCount(initialCount);
    setDaysInput(String(initialCount));
    setShowShortenConfirm(false);
  }, [isOpen, startDate, endDate, days.length]);

  useEffect(() => {
    if (!isOpen || showShortenConfirm) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, showShortenConfirm, isSaving, onClose]);

  const sortedDays = useMemo(
    () => [...days].sort((a, b) => a.day_number - b.day_number),
    [days],
  );

  const removedDays = useMemo(
    () => (daysCount < sortedDays.length ? sortedDays.slice(daysCount) : []),
    [sortedDays, daysCount],
  );

  const removedSpotsCount = useMemo(
    () => removedDays.reduce((sum, day) => sum + day.spots.length, 0),
    [removedDays],
  );

  if (!isOpen) return null;

  const maxEndDate = addDaysToDate(draftStartDate, MAX_TRIP_DAYS - 1);
  const computedDays = diffDaysInclusive(draftStartDate, draftEndDate);
  const isValidRange =
    Boolean(draftStartDate) &&
    Boolean(draftEndDate) &&
    computedDays >= 1 &&
    computedDays <= MAX_TRIP_DAYS;

  const applyDaysCount = (nextCountRaw: number) => {
    const clamped = Math.min(MAX_TRIP_DAYS, Math.max(1, Math.trunc(nextCountRaw)));
    setDaysCount(clamped);
    setDaysInput(String(clamped));
    if (draftStartDate) {
      const nextEnd = addDaysToDate(draftStartDate, clamped - 1);
      if (nextEnd) setDraftEndDate(nextEnd);
    }
  };

  const handleStartDateChange = (nextStart: string) => {
    setDraftStartDate(nextStart);
    if (!nextStart) return;
    const nextEnd = addDaysToDate(nextStart, daysCount - 1);
    if (nextEnd) setDraftEndDate(nextEnd);
  };

  const handleEndDateChange = (nextEnd: string) => {
    setDraftEndDate(nextEnd);
    if (!draftStartDate || !nextEnd) return;
    const diff = diffDaysInclusive(draftStartDate, nextEnd);
    if (diff >= 1 && diff <= MAX_TRIP_DAYS) {
      setDaysCount(diff);
      setDaysInput(String(diff));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidRange || isSaving) return;

    if (removedSpotsCount > 0) {
      setShowShortenConfirm(true);
      return;
    }

    await onSave(draftStartDate, draftEndDate);
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-md p-4 animate-in fade-in duration-200"
        onClick={() => {
          if (!isSaving) onClose();
        }}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-md bg-white rounded-3xl p-6 sm:p-7 shadow-2xl border border-slate-100 animate-in zoom-in-95 duration-200"
        >
          <div className="flex items-start justify-between gap-3 mb-5">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900 tracking-tight">調整行程日期與天數</h3>
                <p className="text-xs text-slate-400 mt-0.5">出發／回程日期與總天數會自動連動計算</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer disabled:opacity-40"
              aria-label="關閉"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {/* 總天數直接加減 */}
            <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4">
              <div className="flex items-center justify-between mb-2.5">
                <label className="font-bold text-slate-800 text-xs">總行程天數</label>
                <span className="text-[11px] text-slate-400">最多 {MAX_TRIP_DAYS} 天</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => applyDaysCount(daysCount - 1)}
                  disabled={isSaving || daysCount <= 1}
                  className="w-10 h-10 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-40 flex items-center justify-center text-slate-700 cursor-pointer transition-colors"
                  aria-label="減少一天"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <div className="flex-1 relative">
                  <input
                    type="number"
                    min={1}
                    max={MAX_TRIP_DAYS}
                    value={daysInput}
                    disabled={isSaving}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setDaysInput(raw);
                      if (raw === '') return;
                      const val = Number(raw);
                      if (Number.isFinite(val) && val >= 1) {
                        const clamped = Math.min(MAX_TRIP_DAYS, Math.trunc(val));
                        setDaysCount(clamped);
                        if (val > MAX_TRIP_DAYS) {
                          setDaysInput(String(clamped));
                        }
                        if (draftStartDate) {
                          const nextEnd = addDaysToDate(draftStartDate, clamped - 1);
                          if (nextEnd) setDraftEndDate(nextEnd);
                        }
                      }
                    }}
                    onBlur={() => setDaysInput(String(daysCount))}
                    className="w-full h-10 px-3 bg-white border border-slate-200 rounded-xl text-center text-base font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => applyDaysCount(daysCount + 1)}
                  disabled={isSaving || daysCount >= MAX_TRIP_DAYS}
                  className="w-10 h-10 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-40 flex items-center justify-center text-slate-700 cursor-pointer transition-colors"
                  aria-label="增加一天"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 出發與回程日期 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-800 block mb-1.5 text-xs">出發日期</label>
                <input
                  type="date"
                  required
                  value={draftStartDate}
                  disabled={isSaving}
                  onChange={(e) => handleStartDateChange(e.target.value)}
                  className="w-full p-3 bg-slate-50 border border-slate-200/90 rounded-2xl text-slate-900 font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="font-bold text-slate-800 block mb-1.5 text-xs">回程日期</label>
                <input
                  type="date"
                  required
                  value={draftEndDate}
                  min={draftStartDate || undefined}
                  max={maxEndDate || undefined}
                  disabled={isSaving}
                  onChange={(e) => handleEndDateChange(e.target.value)}
                  className="w-full p-3 bg-slate-50 border border-slate-200/90 rounded-2xl text-slate-900 font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* 即時天數摘要 */}
            {isValidRange ? (
              <div className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-blue-50/70 border border-blue-200/60 text-blue-800 font-bold">
                <span>調整後行程長度</span>
                <span>
                  共 {computedDays} 天（{draftStartDate} ~ {draftEndDate}）
                </span>
              </div>
            ) : (
              <div className="px-3.5 py-2.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">
                回程日期不可早於出發日期，且總天數上限為 {MAX_TRIP_DAYS} 天。
              </div>
            )}

            {/* 縮短天數時既有景點保護提示 */}
            {removedDays.length > 0 && (
              <div
                className={`p-3.5 rounded-2xl border flex items-start gap-2.5 leading-relaxed ${
                  removedSpotsCount > 0
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-slate-50 border-slate-200 text-slate-600'
                }`}
              >
                <AlertTriangle
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    removedSpotsCount > 0 ? 'text-amber-600' : 'text-slate-400'
                  }`}
                />
                <div className="text-[11px] font-medium">
                  {removedSpotsCount > 0 ? (
                    <>
                      縮短後將移除 Day {daysCount + 1}
                      {sortedDays.length > daysCount + 1 ? ` ~ Day ${sortedDays.length}` : ''}，
                      其中包含 <span className="font-black">{removedSpotsCount} 個已排定景點</span>，
                      系統會自動把這些景點（連同投票與留言）移到{' '}
                      <span className="font-black">Day {daysCount}</span> 最後面。
                    </>
                  ) : (
                    <>
                      縮短後將移除 Day {daysCount + 1}
                      {sortedDays.length > daysCount + 1 ? ` ~ Day ${sortedDays.length}` : ''}
                      （這些天數目前皆無排定景點）。
                    </>
                  )}
                </div>
              </div>
            )}

            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="flex-1 py-3 border border-slate-200 rounded-2xl font-bold text-slate-600 text-xs hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-40"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={!isValidRange || isSaving}
                className="flex-1 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 text-white font-bold rounded-2xl text-xs shadow-md shadow-blue-500/20 active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-1.5"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>同步中...</span>
                  </>
                ) : (
                  <span>套用天數變更</span>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>

      <ConfirmDialog
        isOpen={showShortenConfirm}
        tone="danger"
        title={`確定要將行程縮短為 ${daysCount} 天嗎？`}
        message={`被移除的後段天數共有 ${removedSpotsCount} 個景點，系統會自動依序移至 Day ${daysCount} 的最後面，並保留所有投票與留言。`}
        confirmLabel="確定調整"
        cancelLabel="再想想"
        onCancel={() => setShowShortenConfirm(false)}
        onConfirm={async () => {
          setShowShortenConfirm(false);
          await onSave(draftStartDate, draftEndDate);
        }}
      />
    </>
  );
}
