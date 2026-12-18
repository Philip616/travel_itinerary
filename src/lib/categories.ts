import { Bus, Camera, ShoppingBag, Sparkles, Tag, Utensils, type LucideIcon } from 'lucide-react';
import type { BuiltInCategoryType, CategoryType } from '@/types/travel';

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
 * 內建地點類別的單一來源。
 * 以 Record<BuiltInCategoryType, …> 定義，新增內建類別時若漏寫這裡，tsc 會直接報錯。
 */
export const CATEGORY_META: Record<BuiltInCategoryType, CategoryMeta> = {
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

/** 依顯示順序排列的內建類別清單 */
export const CATEGORY_ORDER: BuiltInCategoryType[] = ['ATTRACTION', 'FOOD', 'SHOPPING', 'TRANSPORT', 'OTHER'];

const CUSTOM_CATEGORY_STYLE = {
  icon: Tag,
  badgeClass: 'bg-teal-50 text-teal-700 border-teal-200/80 ring-teal-500/10',
  chipHoverClass: 'hover:bg-teal-50 hover:text-teal-700',
};

const MAX_CUSTOM_CATEGORY_LENGTH = 20;

export function isBuiltInCategory(category: string): category is BuiltInCategoryType {
  return Object.prototype.hasOwnProperty.call(CATEGORY_META, category);
}

/**
 * 取得類別資訊；支援內建類別與自訂類別名稱，空值或純空白時退回「熱門景點」。
 */
export function getCategoryMeta(category: string): CategoryMeta {
  if (isBuiltInCategory(category)) {
    return CATEGORY_META[category];
  }
  const trimmed = (category ?? '').trim();
  if (!trimmed) {
    return CATEGORY_META.ATTRACTION;
  }
  return {
    label: trimmed,
    ...CUSTOM_CATEGORY_STYLE,
  };
}

/**
 * 解析手動輸入的類別名稱：
 * - 空白回傳 null
 * - 若與內建類別 key 或中文名稱相符，回傳對應內建 key 避免重複
 * - 否則回傳修剪且截斷至 20 字元的自訂類別名稱
 */
export function resolveCategoryInput(raw: string): CategoryType | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const upper = trimmed.toUpperCase();
  if (isBuiltInCategory(upper)) {
    return upper;
  }

  for (const key of CATEGORY_ORDER) {
    if (CATEGORY_META[key].label === trimmed) {
      return key;
    }
  }

  return trimmed.slice(0, MAX_CUSTOM_CATEGORY_LENGTH);
}

/**
 * 合併行程景點已使用的自訂類別與本機儲存的自訂類別，過濾空值與內建類別並去重保留順序。
 */
export function collectCustomCategories(spotCategories: string[], storedCategories: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of [...storedCategories, ...spotCategories]) {
    const trimmed = (raw ?? '').trim();
    if (!trimmed || isBuiltInCategory(trimmed) || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }

  return result;
}
