import { Bus, Camera, ShoppingBag, Sparkles, Utensils, type LucideIcon } from 'lucide-react';
import type { CategoryType } from '@/types/travel';

export interface CategoryMeta {
  /** 全站統一的類別名稱（卡片標籤、新增視窗、篩選列共用） */
  label: string;
  icon: LucideIcon;
  /** SpotCard 上的類別徽章樣式 */
  badgeClass: string;
  /** AddSpotModal 類別晶片未選取時的 hover 樣式 */
  chipHoverClass: string;
}

/**
 * 地點類別的單一來源。
 * 以 Record<CategoryType, …> 定義，新增 CategoryType 時若漏寫這裡，tsc 會直接報錯。
 */
export const CATEGORY_META: Record<CategoryType, CategoryMeta> = {
  ATTRACTION: {
    label: '熱門景點',
    icon: Camera,
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/80 ring-emerald-500/10',
    chipHoverClass: 'hover:bg-emerald-50 hover:text-emerald-700',
  },
  FOOD: {
    label: '美食餐廳',
    icon: Utensils,
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200/80 ring-amber-500/10',
    chipHoverClass: 'hover:bg-amber-50 hover:text-amber-700',
  },
  SHOPPING: {
    label: '購物採買',
    icon: ShoppingBag,
    badgeClass: 'bg-pink-50 text-pink-700 border-pink-200/80 ring-pink-500/10',
    chipHoverClass: 'hover:bg-pink-50 hover:text-pink-700',
  },
  TRANSPORT: {
    label: '交通移動',
    icon: Bus,
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200/80 ring-indigo-500/10',
    chipHoverClass: 'hover:bg-indigo-50 hover:text-indigo-700',
  },
  OTHER: {
    label: '其他備註',
    icon: Sparkles,
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200/80 ring-slate-500/10',
    chipHoverClass: 'hover:bg-slate-50 hover:text-slate-700',
  },
};

/** 依顯示順序排列的類別清單 */
export const CATEGORY_ORDER: CategoryType[] = ['ATTRACTION', 'FOOD', 'SHOPPING', 'TRANSPORT', 'OTHER'];

/** 取得類別資訊；遇到資料庫中非預期的值時退回「熱門景點」，避免畫面崩潰。 */
export function getCategoryMeta(category: string): CategoryMeta {
  return CATEGORY_META[category as CategoryType] ?? CATEGORY_META.ATTRACTION;
}
