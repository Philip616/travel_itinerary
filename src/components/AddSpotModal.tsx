'use client';

import React, { useState, useEffect } from 'react';
import { CategoryType, SpotItem } from '@/types/travel';
import { X, Plus, MapPin, DollarSign, Pencil } from 'lucide-react';
import { getGoogleMapsSearchUrl } from '@/lib/maps';
import { CATEGORY_ORDER, getCategoryMeta, resolveCategoryInput } from '@/lib/categories';
import { TimeRangePicker } from '@/components/TimeRangePicker';

interface AddSpotModalProps {
  isOpen: boolean;
  onClose: () => void;
  dayId: string;
  currentMember: string;
  initialSpot?: SpotItem | null;
  customCategories?: string[];
  onAddCustomCategory?: (category: string) => void;
  onAddSpot?: (spot: Partial<SpotItem>) => void;
  onUpdateSpot?: (spotId: string, spot: Partial<SpotItem>) => void;
}

export function AddSpotModal({
  isOpen,
  onClose,
  dayId,
  currentMember,
  initialSpot,
  customCategories = [],
  onAddCustomCategory,
  onAddSpot,
  onUpdateSpot,
}: AddSpotModalProps) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<CategoryType>('ATTRACTION');
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [timeSlot, setTimeSlot] = useState('');
  const [address, setAddress] = useState('');
  const [costEstimate, setCostEstimate] = useState('');

  const isEditMode = !!initialSpot;

  useEffect(() => {
    setIsAddingCategory(false);
    setNewCategoryName('');
    if (initialSpot) {
      setTitle(initialSpot.title || '');
      setCategory(initialSpot.category || 'ATTRACTION');
      setTimeSlot(initialSpot.time_slot || '');
      setAddress(initialSpot.address || '');
      setCostEstimate(initialSpot.cost_estimate || '');
    } else {
      setTitle('');
      setCategory('ATTRACTION');
      setTimeSlot('');
      setAddress('');
      setCostEstimate('');
    }
  }, [initialSpot, isOpen]);

  if (!isOpen) return null;

  const allCategoryKeys: CategoryType[] = [...CATEGORY_ORDER, ...customCategories];
  if (category && !allCategoryKeys.includes(category)) {
    allCategoryKeys.push(category);
  }

  const handleConfirmNewCategory = () => {
    const resolved = resolveCategoryInput(newCategoryName);
    if (!resolved) return;
    if (!CATEGORY_ORDER.includes(resolved as (typeof CATEGORY_ORDER)[number])) {
      onAddCustomCategory?.(resolved);
    }
    setCategory(resolved);
    setNewCategoryName('');
    setIsAddingCategory(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    const mapsUrl = getGoogleMapsSearchUrl(`${title.trim()} ${address.trim()}`);

    if (isEditMode && initialSpot && onUpdateSpot) {
      onUpdateSpot(initialSpot.id, {
        title: title.trim(),
        category,
        time_slot: timeSlot.trim() || undefined,
        address: address.trim() || undefined,
        google_map_url: mapsUrl,
        cost_estimate: costEstimate.trim() || undefined,
      });
    } else if (onAddSpot) {
      onAddSpot({
        day_id: dayId,
        title: title.trim(),
        category,
        time_slot: timeSlot.trim() || undefined,
        address: address.trim() || undefined,
        google_map_url: mapsUrl,
        cost_estimate: costEstimate.trim() || undefined,
        created_by: currentMember || '匿名旅伴',
        votes: [],
        comments: [],
      });
    }

    onClose();
  };


  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-md p-4 animate-in fade-in duration-200">
      <div className="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl animate-in zoom-in-95 duration-200 max-h-[92vh] overflow-y-auto">
        <div className="flex justify-between items-center mb-5">
          <div className="flex items-center gap-2.5">
            <span className={`w-9 h-9 rounded-2xl flex items-center justify-center font-bold ${
              isEditMode ? 'bg-amber-100 text-amber-700' : 'bg-blue-100 text-blue-600'
            }`}>
              {isEditMode ? <Pencil className="w-5 h-5" /> : <Plus className="w-5 h-5 stroke-[2.5]" />}
            </span>
            <div>
              <h3 className="text-lg font-black text-slate-900 tracking-tight">
                {isEditMode ? '修改行程地點資訊' : '新增行程地點'}
              </h3>
              <p className="text-[11px] text-slate-400">
                {isEditMode ? '更新景點名稱、類別、時間或預算' : '安排當日動線、時段與預估預算'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* 景點名稱 */}
          <div>
            <label className="block font-bold text-slate-700 mb-1.5">
              地點名稱 <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="例如：SHIBUYA SKY、一蘭拉麵、淺草寺"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full p-3 bg-slate-50 border border-slate-200/90 rounded-2xl text-slate-900 font-medium focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* 類別選擇晶片 */}
          <div>
            <label className="block font-bold text-slate-700 mb-1.5">地點類別</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {allCategoryKeys.map((key) => {
                const cat = getCategoryMeta(key);
                const Icon = cat.icon;
                const isSelected = category === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCategory(key)}
                    className={`flex items-center gap-1.5 px-3 py-2.5 rounded-xl font-bold border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                        : `bg-slate-50 text-slate-700 border-slate-200/80 ${cat.chipHoverClass}`
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{cat.label}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setIsAddingCategory((prev) => !prev)}
                className="flex items-center justify-center gap-1 px-3 py-2.5 rounded-xl font-bold border border-dashed border-slate-300 text-slate-600 hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50/60 transition-all cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>新增類別</span>
              </button>
            </div>

            {isAddingCategory && (
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="text"
                  maxLength={20}
                  autoFocus
                  placeholder="輸入類別名稱（如：咖啡廳、溫泉）"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleConfirmNewCategory();
                    } else if (e.key === 'Escape') {
                      setIsAddingCategory(false);
                      setNewCategoryName('');
                    }
                  }}
                  className="flex-1 min-w-0 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-medium focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={handleConfirmNewCategory}
                  disabled={!newCategoryName.trim()}
                  className="px-3 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl font-bold transition-colors cursor-pointer shrink-0"
                >
                  加入
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingCategory(false);
                    setNewCategoryName('');
                  }}
                  className="px-2.5 py-2 border border-slate-200 rounded-xl font-bold text-slate-500 hover:bg-slate-50 transition-colors cursor-pointer shrink-0"
                >
                  取消
                </button>
              </div>
            )}
          </div>

          {/* 預計時段 */}
          <div>
            <label className="block font-bold text-slate-700 mb-1">
              預計時段 <span className="text-slate-400 font-normal">(選填)</span>
            </label>
            <TimeRangePicker value={timeSlot} onChange={setTimeSlot} />
          </div>

          {/* 預估花費 */}
          <div>
            <label className="block font-bold text-slate-700 mb-1">
              預估花費 <span className="text-slate-400 font-normal">(選填)</span>
            </label>
            <div className="relative">
              <input
                type="text"
                placeholder="如 2,500 日圓"
                value={costEstimate}
                onChange={(e) => setCostEstimate(e.target.value)}
                className="w-full p-3 bg-slate-50 border border-slate-200/90 rounded-2xl text-slate-900 font-medium pl-8"
              />
              <DollarSign className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-3.5" />
            </div>
          </div>

          {/* 地址 */}
          <div>
            <label className="block font-bold text-slate-700 mb-1">
              地址或大地標 <span className="text-slate-400 font-normal">(供地圖精確定位)</span>
            </label>
            <div className="relative">
              <input
                type="text"
                placeholder="例如：東京都渋谷区渋谷2丁目24-12"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full p-3 bg-slate-50 border border-slate-200/90 rounded-2xl text-slate-900 font-medium pl-8"
              />
              <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-3.5" />
            </div>
          </div>

          {/* 動作按鈕 */}
          <div className="flex gap-2.5 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-3 border border-slate-200 rounded-2xl font-bold text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="flex-1 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-2xl font-bold shadow-md shadow-blue-500/25 transition-all cursor-pointer"
            >
              {isEditMode ? '儲存修改' : '加入本日行程'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
