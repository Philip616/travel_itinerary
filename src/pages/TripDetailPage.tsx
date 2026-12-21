

import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { 
  FullTripData, 
  SpotItem, 
  Flight, 
  Accommodation,
  CategoryType,
  TripMember
} from '@/types/travel';
import { 
  fetchFullTrip, 
  supabase, 
  deleteTrip, 
  registerTripMember,
  updateTripTitle,
  updateDayTheme,
  applyTripDaysMutation,
  leaveTripMember,
  removeTripMember
} from '@/lib/supabase';
import {
  appendTripDay,
  reconcileTripDays,
  removeTripDay,
  type DayWithSpots,
  type TripDaysMutation,
} from '@/lib/tripDays';
import { useHorizontalScroll } from '@/lib/useHorizontalScroll';
import { 
  getStoredNickname, 
  getRoomNickname,
  setRoomNickname,
  removeRoomNickname,
  getRoomCustomCategories,
  setRoomCustomCategories,
  setLocalTripCache, 
  removeLocalTripCache,
  getDeviceId 
} from '@/lib/storage';
import { getGoogleMapsSearchUrl } from '@/lib/maps';
import {
  CATEGORY_ORDER,
  collectCustomCategories,
  getCategoryMeta,
  isBuiltInCategory,
  resolveCategoryInput,
} from '@/lib/categories';
import { moveSpotToDay, nextSortOrder, reorderSpots } from '@/lib/spotOrder';
import {
  buildFlightInsertPayload,
  buildFlightUpdatePayload,
  createAsyncQueue,
  createLatestFetchGuard,
  generateUuid,
} from '@/lib/flightSync';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { BottomNav, TabType } from '@/components/BottomNav';
import { DaySelector } from '@/components/DaySelector';
import { SpotCard } from '@/components/SpotCard';
import { MapViewer } from '@/components/MapViewer';
import { AddSpotModal } from '@/components/AddSpotModal';
import { FlightSection } from '@/components/FlightSection';
import { AccommodationSection } from '@/components/AccommodationSection';
import { NicknameModal } from '@/components/NicknameModal';
import { ShareModal } from '@/components/ShareModal';
import { AdminPinModal } from '@/components/AdminPinModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EditTripDaysModal } from '@/components/EditTripDaysModal';
import { UserNav } from '@/components/UserNav';
import { useAuth } from '@/context/AuthContext';
import { 
  Share2, 
  Plus, 
  Building2, 
  MapPin, 
  User, 
  Users,
  Trash2, 
  ShieldAlert, 
  WifiOff, 
  Calendar,
  Sparkles,
  Plane,
  Settings,
  ExternalLink,
  ChevronRight,
  ArrowLeft,
  Filter,
  Camera,
  Utensils,
  ShoppingBag,
  Bus,
  Layers,
  Edit3,
  UserMinus
} from 'lucide-react';

export default function TripDetailPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  return <TripDetailInner slug={slug} />;
}

function TripDetailInner({ slug }: { slug: string }) {
  const navigate = useNavigate();
  const { user, userName } = useAuth();

  const [fullData, setFullData] = useState<FullTripData | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentTab, setCurrentTab] = useState<TabType>('itinerary');
  const [selectedDayId, setSelectedDayId] = useState<string>('');
  const [activeSpotId, setActiveSpotId] = useState<string>('');
  const [moveNotice, setMoveNotice] = useState<{ dayId: string; spotId: string; message: string } | null>(null);
  const [currentMember, setCurrentMember] = useState<string>('');
  const [isOfflineMode, setIsOfflineMode] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [storedCustomCategories, setStoredCustomCategories] = useState<string[]>(() =>
    getRoomCustomCategories(slug)
  );

  // 標題、主題與天數編輯狀態
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [tempTitle, setTempTitle] = useState('');
  const [isEditingTheme, setIsEditingTheme] = useState(false);
  const [tempTheme, setTempTheme] = useState('');
  const [showEditDaysModal, setShowEditDaysModal] = useState(false);
  const [isUpdatingDays, setIsUpdatingDays] = useState(false);
  const [dayToDelete, setDayToDelete] = useState<DayWithSpots | null>(null);
  const {
    containerRef: categoryScrollRef,
    isDragging: isDraggingCategory,
    handlers: categoryScrollHandlers,
  } = useHorizontalScroll<HTMLDivElement>();

  // 彈窗狀態
  const [showNicknameModal, setShowNicknameModal] = useState(false);
  const [showAddSpotModal, setShowAddSpotModal] = useState(false);
  const [editingSpot, setEditingSpot] = useState<SpotItem | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showAdminPinModal, setShowAdminPinModal] = useState(false);
  const [pendingAdminAction, setPendingAdminAction] = useState<{ title: string; onConfirm: () => Promise<void> | void } | null>(null);

  // 保持即時回呼內的最新狀態參照
  const fullDataRef = useRef<FullTripData | null>(null);
  fullDataRef.current = fullData;
  const currentMemberRef = useRef<string>('');
  currentMemberRef.current = currentMember;

  // 航班寫入佇列、最新拉取序號守衛與延後重抓旗標
  const flightQueueRef = useRef(createAsyncQueue());
  const fetchGuardRef = useRef(createLatestFetchGuard());
  const needsRefetchAfterFlightOpsRef = useRef(false);
  const refetchTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // 以 functional updater 同步更新 state 與本地快取，避免多筆操作使用到陳舊閉包
  const updateDataFunctional = (updater: (prev: FullTripData) => FullTripData) => {
    setFullData((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      setLocalTripCache(slug, next);
      return next;
    });
  };

  // 安全重抓旅程資料：合併高頻廣播、丟棄舊請求、且不在航班寫入中途覆蓋本地樂觀狀態
  const safeRefetchTrip = (options?: { immediate?: boolean; onNotFound?: () => void }) => {
    const runFetch = async () => {
      if (flightQueueRef.current.getPendingCount() > 0) {
        needsRefetchAfterFlightOpsRef.current = true;
        return;
      }
      const seq = fetchGuardRef.current.next();
      const updated = await fetchFullTrip(slug);
      if (!fetchGuardRef.current.isLatest(seq)) return;
      if (flightQueueRef.current.getPendingCount() > 0) {
        needsRefetchAfterFlightOpsRef.current = true;
        return;
      }
      if (updated) {
        setFullData(updated);
      } else if (options?.onNotFound) {
        options.onNotFound();
      }
    };

    if (refetchTimerRef.current) {
      clearTimeout(refetchTimerRef.current);
      refetchTimerRef.current = undefined;
    }

    if (options?.immediate) {
      void runFetch();
    } else {
      refetchTimerRef.current = setTimeout(() => {
        refetchTimerRef.current = undefined;
        void runFetch();
      }, 250);
    }
  };

  // 初始化載入旅程資料並解析綁定暱稱
  useEffect(() => {
    setStoredCustomCategories(getRoomCustomCategories(slug));
    async function loadData() {
      setLoading(true);
      const seq = fetchGuardRef.current.next();
      const data = await fetchFullTrip(slug);
      if (!fetchGuardRef.current.isLatest(seq)) {
        setLoading(false);
        return;
      }
      if (data) {
        setFullData(data);
        if (data.days.length > 0) {
          setSelectedDayId(data.days[0].id);
          if (data.days[0].spots.length > 0) {
            setActiveSpotId(data.days[0].spots[0].id);
          }
        }

        // 1. 若已登入第三方帳號，優先比對雲端已登記成員中是否有此帳號綁定的暱稱
        let resolvedNickname = '';
        if (user) {
          const matchedUserMember = data.members.find((m) => m.user_id === user.id);
          if (matchedUserMember) {
            resolvedNickname = matchedUserMember.nickname;
          }
        }

        // 2. 若無帳號關聯紀錄，則讀取此房間專屬本機快取暱稱 (Room-scoped)
        if (!resolvedNickname) {
          const roomNick = getRoomNickname(slug);
          if (roomNick) {
            resolvedNickname = roomNick;
          }
        }

        if (resolvedNickname) {
          setCurrentMember(resolvedNickname);
          setRoomNickname(slug, resolvedNickname);
          // 向雲端確認成員登記（若是登入用戶則同步綁定 user_id）
          registerTripMember(data.trip.id, slug, resolvedNickname, getDeviceId(), user?.id).then((res) => {
            if (res.member) {
              setFullData((prev) => {
                if (!prev) return prev;
                const filtered = prev.members.filter(
                  (m) => m.id !== res.member?.id && m.nickname.toLowerCase() !== res.member?.nickname.toLowerCase()
                );
                return { ...prev, members: [...filtered, res.member!] };
              });
            }
          });
        } else {
          // 首次進入此房間且尚未登記任何暱稱：強制跳出設定視窗確認
          setShowNicknameModal(true);
        }
      } else {
        setIsOfflineMode(true);
      }
      setLoading(false);
    }

    loadData();

    // 斷線重連或重新聚焦時主動全量對齊狀態
    const handleSyncOnReconnect = () => {
      safeRefetchTrip({
        immediate: true,
        onNotFound: () => {
          // 若雲端回報 404（已刪除）
          alert('此旅程房間已被刪除或不存在，即將返回首頁。');
          navigate('/');
        },
      });
    };
    window.addEventListener('online', handleSyncOnReconnect);

    // 即時協同訂閱 (WebSocket)
    if (supabase) {
      const channel = supabase
        .channel(`trip-realtime-${slug}`)
        // 監聽 trips 表：刪除事件
        .on(
          'postgres_changes',
          { event: 'DELETE', schema: 'public', table: 'trips' },
          (payload) => {
            if (payload.old && payload.old.id === fullDataRef.current?.trip.id) {
              removeLocalTripCache(slug);
              alert('此旅程房間已被主辦人刪除！即將返回首頁。');
              navigate('/');
            }
          }
        )
        // 監聽 trips 表：標題與起訖日期修改事件
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'trips' },
          (payload) => {
            if (payload.new && payload.new.id === fullDataRef.current?.trip.id) {
              setFullData((prev) => {
                if (!prev) return prev;
                const updated: FullTripData = {
                  ...prev,
                  trip: {
                    ...prev.trip,
                    title: payload.new.title ?? prev.trip.title,
                    start_date: payload.new.start_date ?? prev.trip.start_date,
                    end_date: payload.new.end_date ?? prev.trip.end_date,
                  },
                };
                setLocalTripCache(slug, updated);
                return updated;
              });
            }
          }
        )
        // 監聽 itinerary_days 表：新增、刪除、重編天數與每日主題修改
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'itinerary_days' },
          () => {
            safeRefetchTrip();
          }
        )
        // 監聽 trip_members 表：退出或主辦人剔除
        .on(
          'postgres_changes',
          { event: 'DELETE', schema: 'public', table: 'trip_members' },
          (payload) => {
            const currentDevId = getDeviceId();
            const myName = (currentMemberRef.current || '').trim().toLowerCase();
            // 若被刪除的成員為當前裝置或暱稱
            if (
              (payload.old?.device_id && payload.old.device_id === currentDevId) ||
              (payload.old?.nickname && payload.old.nickname.toLowerCase() === myName)
            ) {
              removeLocalTripCache(slug);
              alert('你已被主辦人自此旅程名單中移除。即將返回首頁。');
              navigate('/');
              return;
            }
            // 若為他人被移除，重新拉取最新名單
            safeRefetchTrip();
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'trip_members' },
          () => {
            safeRefetchTrip();
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'spot_items' },
          () => {
            // 拖動排序會一次更新多筆，合併成一次重抓，避免畫面先跳回半新半舊的順序
            safeRefetchTrip();
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'flights' },
          (payload) => {
            const eventTripId =
              (payload.new as { trip_id?: string } | null)?.trip_id ??
              (payload.old as { trip_id?: string } | null)?.trip_id;
            if (eventTripId && fullDataRef.current?.trip.id && eventTripId !== fullDataRef.current.trip.id) {
              return;
            }
            safeRefetchTrip();
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'accommodations' },
          () => {
            safeRefetchTrip();
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'accommodation_comments' },
          () => {
            safeRefetchTrip();
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'spot_comments' },
          () => {
            safeRefetchTrip();
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'spot_votes' },
          () => {
            safeRefetchTrip();
          }
        )
        .subscribe();

      return () => {
        window.removeEventListener('online', handleSyncOnReconnect);
        if (refetchTimerRef.current) {
          clearTimeout(refetchTimerRef.current);
          refetchTimerRef.current = undefined;
        }
        if (supabase) {
          supabase.removeChannel(channel);
        }
      };
    }

    return () => {
      window.removeEventListener('online', handleSyncOnReconnect);
      if (refetchTimerRef.current) {
        clearTimeout(refetchTimerRef.current);
        refetchTimerRef.current = undefined;
      }
    };
  }, [slug]);

  // 當使用者在旅程頁面中登入帳號時，自動將當前房間暱稱與該第三方帳號綁定，並同步至雲端
  useEffect(() => {
    if (user?.id && fullData?.trip?.id && currentMember) {
      registerTripMember(fullData.trip.id, slug, currentMember, getDeviceId(), user.id).then((res) => {
        if (res.member) {
          setFullData((prev) => {
            if (!prev) return prev;
            const filtered = prev.members.filter(
              (m) => m.id !== res.member?.id && m.nickname.toLowerCase() !== res.member?.nickname.toLowerCase()
            );
            return { ...prev, members: [...filtered, res.member!] };
          });
        }
      });
    }
  }, [user?.id]);

  // 拖動排序：滑鼠／觸控需移動 4px 才開始拖，避免點把手就誤觸；鍵盤可用空白鍵 + 方向鍵
  const dragSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // 搬移成功提示 4 秒後自動消失
  useEffect(() => {
    if (!moveNotice) return;
    const timer = setTimeout(() => setMoveNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [moveNotice]);

  // 若目前選取的天數因同步或刪除已不存在，安全切回最後一天
  useEffect(() => {
    if (!fullData || fullData.days.length === 0) return;
    if (!fullData.days.some((d) => d.id === selectedDayId)) {
      const fallbackDay = fullData.days[fullData.days.length - 1];
      setSelectedDayId(fallbackDay.id);
      setActiveSpotId(fallbackDay.spots[0]?.id || '');
      setIsEditingTheme(false);
    }
  }, [fullData, selectedDayId]);

  // 更新快取並同步 state
  const updateData = (newData: FullTripData) => {
    setFullData(newData);
    setLocalTripCache(slug, newData);
  };

  // 彙整此旅程的所有自訂類別（結合本機已新增與行程景點現有類別）
  const customCategories = useMemo(() => {
    const spotCats = fullData ? fullData.days.flatMap((d) => d.spots.map((s) => s.category)) : [];
    return collectCustomCategories(spotCats, storedCustomCategories);
  }, [fullData, storedCustomCategories]);

  const handleAddCustomCategory = (rawCategory: string) => {
    const resolved = resolveCategoryInput(rawCategory);
    if (!resolved || isBuiltInCategory(resolved)) return;
    setStoredCustomCategories((prev) => {
      if (prev.includes(resolved)) return prev;
      const next = [...prev, resolved];
      setRoomCustomCategories(slug, next);
      return next;
    });
  };

  // 彙整房間所有協同成員與參與動態統計 (必須在所有條件返回前執行以符合 Hook 規範)
  const activeMembers = useMemo(() => {
    if (!fullData) return [];
    const map = new Map<string, {
      member: TripMember;
      isCurrent: boolean;
      flightsCount: number;
      spotsCount: number;
      commentsCount: number;
    }>();

    const currentDeviceId = getDeviceId();
    const normalizedCurrentName = currentMember.trim().toLowerCase();

    // 1. 登記於 trip_members 中的成員
    fullData.members.forEach((m) => {
      if (!m.nickname) return;
      const key = m.nickname.trim().toLowerCase();
      map.set(key, {
        member: m,
        isCurrent: key === normalizedCurrentName || (!!m.device_id && m.device_id === currentDeviceId),
        flightsCount: 0,
        spotsCount: 0,
        commentsCount: 0,
      });
    });

    // 2. 當前使用者 (如果已設定暱稱但尚未在 members 中)
    if (currentMember.trim()) {
      const key = currentMember.trim().toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          member: {
            id: 'local_current',
            trip_id: fullData.trip.id,
            nickname: currentMember.trim(),
            device_id: currentDeviceId,
            created_at: new Date().toISOString()
          },
          isCurrent: true,
          flightsCount: 0,
          spotsCount: 0,
          commentsCount: 0,
        });
      } else {
        const item = map.get(key)!;
        item.isCurrent = true;
      }
    }

    // 3. 掃描航班統計與未知成員
    fullData.flights.forEach((f) => {
      if (!f.member_name) return;
      const key = f.member_name.trim().toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          member: {
            id: `flight_${f.id}`,
            trip_id: fullData.trip.id,
            nickname: f.member_name.trim(),
            device_id: '',
            created_at: f.created_at || fullData.trip.created_at
          },
          isCurrent: key === normalizedCurrentName,
          flightsCount: 1,
          spotsCount: 0,
          commentsCount: 0,
        });
      } else {
        map.get(key)!.flightsCount += 1;
      }
    });

    // 4. 掃描景點建立與留言統計
    fullData.days.forEach((day) => {
      day.spots.forEach((spot) => {
        if (spot.created_by) {
          const key = spot.created_by.trim().toLowerCase();
          if (!map.has(key)) {
            map.set(key, {
              member: {
                id: `spot_${spot.id}`,
                trip_id: fullData.trip.id,
                nickname: spot.created_by.trim(),
                device_id: '',
                created_at: spot.created_at || fullData.trip.created_at
              },
              isCurrent: key === normalizedCurrentName,
              flightsCount: 0,
              spotsCount: 1,
              commentsCount: 0,
            });
          } else {
            map.get(key)!.spotsCount += 1;
          }
        }

        spot.comments?.forEach((c) => {
          if (c.member_name) {
            const key = c.member_name.trim().toLowerCase();
            if (map.has(key)) {
              map.get(key)!.commentsCount += 1;
            }
          }
        });
      });
    });

    // 住宿留言統計
    fullData.accommodations.forEach((acc) => {
      acc.comments?.forEach((c) => {
        if (c.member_name) {
          const key = c.member_name.trim().toLowerCase();
          if (map.has(key)) {
            map.get(key)!.commentsCount += 1;
          }
        }
      });
    });

    // 排序：當前使用者置頂，其餘按加入或參與時間排序
    return Array.from(map.values()).sort((a, b) => {
      if (a.isCurrent && !b.isCurrent) return -1;
      if (!a.isCurrent && b.isCurrent) return 1;
      return new Date(a.member.created_at).getTime() - new Date(b.member.created_at).getTime();
    });
  }, [fullData, currentMember]);

  // 1. 景點投票
  const handleVote = async (spotId: string) => {
    const current = fullDataRef.current;
    if (!current) return;
    const voter = currentMemberRef.current || '旅伴';

    const targetSpot = current.days.flatMap((d) => d.spots).find((s) => s.id === spotId);
    if (!targetSpot) return;

    const alreadyVoted = targetSpot.votes?.some((v) => v.member_name === voter) ?? false;
    const optimisticVoteId = generateUuid();

    updateDataFunctional((prev) => ({
      ...prev,
      days: prev.days.map((day) => ({
        ...day,
        spots: day.spots.map((spot) => {
          if (spot.id !== spotId) return spot;
          const existingVotes = spot.votes ? [...spot.votes] : [];
          if (alreadyVoted) {
            return {
              ...spot,
              votes: existingVotes.filter((v) => v.member_name !== voter),
            };
          }
          if (existingVotes.some((v) => v.member_name === voter)) {
            return spot;
          }
          return {
            ...spot,
            votes: [
              ...existingVotes,
              {
                id: optimisticVoteId,
                spot_id: spotId,
                member_name: voter,
                vote_type: 'UP',
                created_at: new Date().toISOString(),
              },
            ],
          };
        }),
      })),
    }));

    if (supabase) {
      try {
        if (alreadyVoted) {
          const { error } = await supabase
            .from('spot_votes')
            .delete()
            .eq('spot_id', spotId)
            .eq('member_name', voter);
          if (error) {
            console.error('雲端投票同步失敗:', error);
            safeRefetchTrip({ immediate: true });
          }
        } else {
          const { data, error } = await supabase
            .from('spot_votes')
            .upsert(
              [
                {
                  id: optimisticVoteId,
                  spot_id: spotId,
                  member_name: voter,
                  vote_type: 'UP',
                },
              ],
              { onConflict: 'spot_id,member_name' }
            )
            .select()
            .single();

          if (error) {
            console.error('雲端投票同步失敗:', error);
            safeRefetchTrip({ immediate: true });
            return;
          }

          if (data) {
            updateDataFunctional((prev) => ({
              ...prev,
              days: prev.days.map((day) => ({
                ...day,
                spots: day.spots.map((spot) => {
                  if (spot.id !== spotId) return spot;
                  const votes = spot.votes || [];
                  const hasVote = votes.some((v) => v.id === optimisticVoteId || v.member_name === voter);
                  if (!hasVote) return spot;
                  return {
                    ...spot,
                    votes: votes.map((v) =>
                      v.id === optimisticVoteId || v.member_name === voter ? (data as typeof v) : v
                    ),
                  };
                }),
              })),
            }));
          }
        }
      } catch (err) {
        console.error('雲端投票同步失敗:', err);
        safeRefetchTrip({ immediate: true });
      }
    }
  };

  // 2. 新增留言
  const handleAddComment = async (spotId: string, content: string) => {
    if (!fullData || !content.trim()) return;
    const author = currentMember || '旅伴';

    const newCommentObj = {
      id: 'c_' + Math.random().toString(36).substring(2, 9),
      spot_id: spotId,
      member_name: author,
      content: content.trim(),
      created_at: new Date().toISOString(),
    };

    const newDays = fullData.days.map((day) => {
      const newSpots = day.spots.map((spot) => {
        if (spot.id !== spotId) return spot;
        return {
          ...spot,
          comments: [...(spot.comments || []), newCommentObj],
        };
      });
      return { ...day, spots: newSpots };
    });

    updateData({ ...fullData, days: newDays });

    if (supabase) {
      try {
        await supabase.from('spot_comments').insert([{
          spot_id: spotId,
          member_name: author,
          content: content.trim(),
        }]);
      } catch (err) {
        console.warn('雲端留言新增失敗:', err);
      }
    }
  };

  // 2-1. 修改景點留言
  const handleEditSpotComment = async (spotId: string, commentId: string, newContent: string) => {
    if (!fullData || !newContent.trim()) return;

    const newDays = fullData.days.map((day) => {
      const newSpots = day.spots.map((spot) => {
        if (spot.id !== spotId) return spot;
        return {
          ...spot,
          comments: (spot.comments || []).map((c) =>
            c.id === commentId ? { ...c, content: newContent.trim() } : c
          ),
        };
      });
      return { ...day, spots: newSpots };
    });

    updateData({ ...fullData, days: newDays });

    if (supabase) {
      try {
        await supabase.from('spot_comments').update({ content: newContent.trim() }).eq('id', commentId);
      } catch (err) {
        console.warn('雲端修改景點留言失敗:', err);
      }
    }
  };

  // 2-2. 刪除景點留言
  const handleDeleteSpotComment = async (spotId: string, commentId: string) => {
    if (!fullData) return;

    const newDays = fullData.days.map((day) => {
      const newSpots = day.spots.map((spot) => {
        if (spot.id !== spotId) return spot;
        return {
          ...spot,
          comments: (spot.comments || []).filter((c) => c.id !== commentId),
        };
      });
      return { ...day, spots: newSpots };
    });

    updateData({ ...fullData, days: newDays });

    if (supabase) {
      try {
        await supabase.from('spot_comments').delete().eq('id', commentId);
      } catch (err) {
        console.warn('雲端刪除景點留言失敗:', err);
      }
    }
  };

  // 3. 新增景點
  const handleAddSpot = async (spotData: Partial<SpotItem>) => {
    if (!fullData || !selectedDayId) return;

    const currentDaySpots = fullData.days.find((d) => d.id === selectedDayId)?.spots || [];
    const newSpot: SpotItem = {
      id: generateUuid(),
      day_id: selectedDayId,
      title: spotData.title || '新景點',
      category: spotData.category || 'ATTRACTION',
      time_slot: spotData.time_slot,
      address: spotData.address,
      google_map_url: spotData.google_map_url,
      cost_estimate: spotData.cost_estimate,
      sort_order: nextSortOrder(currentDaySpots),
      created_by: currentMember || '旅伴',
      created_at: new Date().toISOString(),
      votes: [],
      comments: [],
    };

    const newDays = fullData.days.map((day) => {
      if (day.id !== selectedDayId) return day;
      return {
        ...day,
        spots: [...day.spots, newSpot],
      };
    });

    updateData({ ...fullData, days: newDays });
    setActiveSpotId(newSpot.id);

    if (supabase) {
      try {
        const { error } = await supabase.from('spot_items').insert([{
          id: newSpot.id,
          day_id: selectedDayId,
          title: newSpot.title,
          category: newSpot.category,
          time_slot: newSpot.time_slot,
          address: newSpot.address,
          google_map_url: newSpot.google_map_url,
          cost_estimate: newSpot.cost_estimate,
          sort_order: newSpot.sort_order,
          created_by: newSpot.created_by,
        }]);
        if (error) {
          console.error('雲端新增景點失敗:', error);
        }
      } catch (err) {
        console.error('雲端新增景點失敗:', err);
      }
    }
  };

  // 3-1. 編輯景點
  const handleEditSpot = async (spotId: string, spotData: Partial<SpotItem>) => {
    if (!fullData) return;

    const newDays = fullData.days.map((day) => {
      const newSpots = day.spots.map((spot) => {
        if (spot.id !== spotId) return spot;
        return {
          ...spot,
          ...spotData,
        };
      });
      return { ...day, spots: newSpots };
    });

    updateData({ ...fullData, days: newDays });

    if (supabase) {
      try {
        const { error } = await supabase.from('spot_items').update({
          title: spotData.title,
          category: spotData.category,
          // 選填欄位清空時要明確寫 null；undefined 會在序列化時被丟掉，雲端舊值就清不掉
          time_slot: spotData.time_slot ?? null,
          address: spotData.address ?? null,
          google_map_url: spotData.google_map_url,
          cost_estimate: spotData.cost_estimate ?? null,
        }).eq('id', spotId);
        if (error) {
          console.error('雲端更新景點失敗:', error);
        }
      } catch (err) {
        console.error('雲端更新景點失敗:', err);
      }
    }
  };

  // 3-2. 單一地點搬到其他天（接在目標天最後）
  const handleMoveSpot = async (spotId: string, targetDayId: string) => {
    if (!fullData) return;
    const result = moveSpotToDay(fullData.days, spotId, targetDayId);
    if (!result) return;

    const { movedSpot } = result;
    const targetDay = result.days.find((d) => d.id === targetDayId);
    updateData({ ...fullData, days: result.days });
    if (activeSpotId === spotId) {
      setActiveSpotId('');
    }
    setMoveNotice({
      dayId: targetDayId,
      spotId,
      message: `「${movedSpot.title}」已移到 Day ${targetDay?.day_number ?? ''}`,
    });

    if (supabase) {
      try {
        const { error } = await supabase
          .from('spot_items')
          .update({ day_id: targetDayId, sort_order: movedSpot.sort_order })
          .eq('id', spotId);
        if (error) console.warn('雲端搬移景點失敗:', error);
      } catch (err) {
        console.warn('雲端搬移景點失敗:', err);
      }
    }
  };

  // 3-3. 同一天內拖動排序
  const handleSpotDragEnd = async ({ active, over }: DragEndEvent) => {
    if (!fullData || !over) return;
    const activeId = String(active.id);
    const day = fullData.days.find((d) => d.spots.some((s) => s.id === activeId));
    if (!day) return;
    const result = reorderSpots(day.spots, activeId, String(over.id));
    if (!result) return;

    updateData({
      ...fullData,
      days: fullData.days.map((d) => (d.id === day.id ? { ...d, spots: result.spots } : d)),
    });

    if (supabase) {
      const client = supabase;
      try {
        const responses = await Promise.all(
          result.changes.map((c) => client.from('spot_items').update({ sort_order: c.sort_order }).eq('id', c.id)),
        );
        const failed = responses.filter((r) => r.error);
        if (failed.length > 0) console.warn('雲端更新景點排序失敗:', failed.map((r) => r.error));
      } catch (err) {
        console.warn('雲端更新景點排序失敗:', err);
      }
    }
  };

  // 4. 刪除景點
  const handleDeleteSpot = async (spotId: string) => {
    if (!fullData) return;
    const newDays = fullData.days.map((day) => ({
      ...day,
      spots: day.spots.filter((s) => s.id !== spotId),
    }));

    updateData({ ...fullData, days: newDays });
    if (activeSpotId === spotId) {
      setActiveSpotId('');
    }

    if (supabase) {
      try {
        await supabase.from('spot_items').delete().eq('id', spotId);
      } catch (err) {
        console.warn('雲端刪除景點失敗:', err);
      }
    }
  };

  // 5. 航班管理（使用真實 UUID 與串行佇列，避免新增後立即刪除／編輯或多人同步時互相覆蓋）
  const flushDeferredFlightRefetch = () => {
    if (flightQueueRef.current.getPendingCount() === 0 && needsRefetchAfterFlightOpsRef.current) {
      needsRefetchAfterFlightOpsRef.current = false;
      safeRefetchTrip({ immediate: true });
    }
  };

  const handleAddFlight = async (flightData: Partial<Flight>) => {
    const tripId = fullDataRef.current?.trip.id;
    if (!tripId) return;

    const newFlight: Flight = {
      id: generateUuid(),
      trip_id: tripId,
      member_name: flightData.member_name || currentMemberRef.current || '旅伴',
      flight_type: flightData.flight_type || 'DEPARTURE',
      flight_number: flightData.flight_number,
      departure_airport: flightData.departure_airport,
      arrival_airport: flightData.arrival_airport,
      departure_time: flightData.departure_time,
      arrival_time: flightData.arrival_time,
      terminal: flightData.terminal,
      note: flightData.note,
      created_at: new Date().toISOString(),
    };

    updateDataFunctional((prev) => ({
      ...prev,
      flights: [...prev.flights, newFlight],
    }));

    if (supabase) {
      const client = supabase;
      try {
        await flightQueueRef.current.enqueue(async () => {
          const { data, error } = await client
            .from('flights')
            .insert([buildFlightInsertPayload(tripId, newFlight)])
            .select()
            .single();

          if (error) {
            console.error('雲端新增航班失敗:', error);
            needsRefetchAfterFlightOpsRef.current = true;
            return;
          }

          if (data) {
            updateDataFunctional((prev) => {
              // 若該筆資料已在佇列執行期間被使用者刪除，不可因 insert 回應而復活
              if (!prev.flights.some((f) => f.id === newFlight.id)) return prev;
              return {
                ...prev,
                flights: prev.flights.map((f) => (f.id === newFlight.id ? (data as Flight) : f)),
              };
            });
          }
        });
      } catch (err) {
        console.error('雲端新增航班失敗:', err);
        needsRefetchAfterFlightOpsRef.current = true;
      } finally {
        flushDeferredFlightRefetch();
      }
    }
  };

  const handleUpdateFlight = async (flightId: string, flightData: Partial<Flight>) => {
    if (!fullDataRef.current) return;

    updateDataFunctional((prev) => ({
      ...prev,
      flights: prev.flights.map((f) => (f.id === flightId ? { ...f, ...flightData } : f)),
    }));

    if (supabase) {
      const client = supabase;
      try {
        await flightQueueRef.current.enqueue(async () => {
          const { data, error } = await client
            .from('flights')
            .update(buildFlightUpdatePayload(flightData))
            .eq('id', flightId)
            .select()
            .single();

          if (error) {
            console.error('雲端更新航班失敗:', error);
            needsRefetchAfterFlightOpsRef.current = true;
            return;
          }

          if (data) {
            updateDataFunctional((prev) => ({
              ...prev,
              flights: prev.flights.map((f) => (f.id === flightId ? (data as Flight) : f)),
            }));
          }
        });
      } catch (err) {
        console.error('雲端更新航班失敗:', err);
        needsRefetchAfterFlightOpsRef.current = true;
      } finally {
        flushDeferredFlightRefetch();
      }
    }
  };

  const handleDeleteFlight = async (flightId: string) => {
    if (!fullDataRef.current) return;

    updateDataFunctional((prev) => ({
      ...prev,
      flights: prev.flights.filter((f) => f.id !== flightId),
    }));

    if (supabase) {
      const client = supabase;
      try {
        await flightQueueRef.current.enqueue(async () => {
          const { error } = await client.from('flights').delete().eq('id', flightId);
          if (error) {
            console.error('雲端刪除航班失敗:', error);
            needsRefetchAfterFlightOpsRef.current = true;
          }
        });
      } catch (err) {
        console.error('雲端刪除航班失敗:', err);
        needsRefetchAfterFlightOpsRef.current = true;
      } finally {
        flushDeferredFlightRefetch();
      }
    }
  };

  // 6. 住宿管理
  const handleAddAccommodation = async (accData: Partial<Accommodation>) => {
    if (!fullData) return;

    const newAcc: Accommodation = {
      id: 'acc_' + Math.random().toString(36).substring(2, 9),
      trip_id: fullData.trip.id,
      name: accData.name || '',
      check_in: accData.check_in || '',
      check_out: accData.check_out || '',
      address: accData.address,
      google_map_url: accData.google_map_url,
      booking_ref: accData.booking_ref,
      phone: accData.phone,
      note: accData.note,
      created_at: new Date().toISOString(),
    };

    updateData({
      ...fullData,
      accommodations: [...fullData.accommodations, newAcc],
    });

    if (supabase) {
      try {
        await supabase.from('accommodations').insert([{
          trip_id: fullData.trip.id,
          name: newAcc.name,
          check_in: newAcc.check_in,
          check_out: newAcc.check_out,
          address: newAcc.address,
          google_map_url: newAcc.google_map_url,
          booking_ref: newAcc.booking_ref,
          phone: newAcc.phone,
          note: newAcc.note,
        }]);
      } catch (err) {
        console.warn('雲端新增住宿失敗:', err);
      }
    }
  };

  const handleUpdateAccommodation = async (accId: string, accData: Partial<Accommodation>) => {
    if (!fullData) return;

    const updatedAccs = fullData.accommodations.map((a) => {
      if (a.id !== accId) return a;
      return {
        ...a,
        ...accData,
      };
    });

    updateData({
      ...fullData,
      accommodations: updatedAccs,
    });

    if (supabase) {
      try {
        await supabase.from('accommodations').update({
          name: accData.name,
          check_in: accData.check_in,
          check_out: accData.check_out,
          address: accData.address,
          google_map_url: accData.google_map_url,
          booking_ref: accData.booking_ref,
          phone: accData.phone,
          note: accData.note,
        }).eq('id', accId);
      } catch (err) {
        console.warn('雲端更新住宿失敗:', err);
      }
    }
  };

  const handleDeleteAccommodation = async (accId: string) => {
    if (!fullData) return;
    updateData({
      ...fullData,
      accommodations: fullData.accommodations.filter((a) => a.id !== accId),
    });

    if (supabase) {
      try {
        await supabase.from('accommodations').delete().eq('id', accId);
      } catch (err) {
        console.warn('雲端刪除住宿失敗:', err);
      }
    }
  };

  // 6-1. 住宿討論留言
  const handleAddAccommodationComment = async (accId: string, content: string) => {
    if (!fullData || !content.trim()) return;
    const author = currentMember || '旅伴';

    const newCommentObj = {
      id: 'ac_' + Math.random().toString(36).substring(2, 9),
      accommodation_id: accId,
      member_name: author,
      content: content.trim(),
      created_at: new Date().toISOString(),
    };

    const newAccs = fullData.accommodations.map((acc) => {
      if (acc.id !== accId) return acc;
      return {
        ...acc,
        comments: [...(acc.comments || []), newCommentObj],
      };
    });

    updateData({ ...fullData, accommodations: newAccs });

    if (supabase) {
      try {
        await supabase.from('accommodation_comments').insert([{
          accommodation_id: accId,
          member_name: author,
          content: content.trim(),
        }]);
      } catch (err) {
        console.warn('雲端新增住宿留言失敗:', err);
      }
    }
  };

  // 6-2. 修改住宿留言
  const handleEditAccommodationComment = async (accId: string, commentId: string, newContent: string) => {
    if (!fullData || !newContent.trim()) return;

    const newAccs = fullData.accommodations.map((acc) => {
      if (acc.id !== accId) return acc;
      return {
        ...acc,
        comments: (acc.comments || []).map((c) =>
          c.id === commentId ? { ...c, content: newContent.trim() } : c
        ),
      };
    });

    updateData({ ...fullData, accommodations: newAccs });

    if (supabase) {
      try {
        await supabase.from('accommodation_comments').update({ content: newContent.trim() }).eq('id', commentId);
      } catch (err) {
        console.warn('雲端修改住宿留言失敗:', err);
      }
    }
  };

  // 6-3. 刪除住宿留言
  const handleDeleteAccommodationComment = async (accId: string, commentId: string) => {
    if (!fullData) return;

    const newAccs = fullData.accommodations.map((acc) => {
      if (acc.id !== accId) return acc;
      return {
        ...acc,
        comments: (acc.comments || []).filter((c) => c.id !== commentId),
      };
    });

    updateData({ ...fullData, accommodations: newAccs });

    if (supabase) {
      try {
        await supabase.from('accommodation_comments').delete().eq('id', commentId);
      } catch (err) {
        console.warn('雲端刪除住宿留言失敗:', err);
      }
    }
  };

  // 7. 防呆操作：刪除整趟旅程 (需輸入 PIN)
  const triggerDeleteTrip = () => {
    setPendingAdminAction({
      title: '刪除整趟旅程',
      onConfirm: async () => {
        if (!fullData) return;
        const res = await deleteTrip(slug, fullData.trip.id);
        if (!res.success) {
          throw new Error(res.error || '刪除旅程失敗，請確認資料庫狀態');
        }
        navigate('/');
      },
    });
    setShowAdminPinModal(true);
  };

  // 8. 儲存旅程主題名稱
  const handleSaveTripTitle = async () => {
    if (!fullData || !tempTitle.trim()) return;
    const clean = tempTitle.trim();
    setIsEditingTitle(false);
    setFullData((prev) => (prev ? { ...prev, trip: { ...prev.trip, title: clean } } : prev));
    const res = await updateTripTitle(fullData.trip.id, slug, clean);
    if (!res.success) {
      alert('修改旅程標題失敗：' + (res.error || '未知錯誤'));
    }
  };

  // 9. 儲存每日自訂主題
  const handleSaveDayTheme = async (dayId: string) => {
    if (!fullData) return;
    const cleanTheme = tempTheme.trim();
    setIsEditingTheme(false);
    setFullData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        days: prev.days.map((d) => (d.id === dayId ? { ...d, theme: cleanTheme } : d)),
      };
    });
    const res = await updateDayTheme(dayId, slug, cleanTheme);
    if (!res.success) {
      alert('修改每日主題失敗：' + (res.error || '未知錯誤'));
    }
  };

  // 9-1. 執行天數與日期變更（樂觀更新 + 雲端同步，失敗時從雲端重新拉取校正）
  const executeDaysMutation = async (
    mutation: TripDaysMutation,
    options?: {
      selectDayId?: string;
      notice?: { dayId: string; spotId: string; message: string };
    },
  ) => {
    if (!fullData) return;
    const updatedTripData: FullTripData = {
      ...fullData,
      trip: {
        ...fullData.trip,
        start_date: mutation.startDate,
        end_date: mutation.endDate,
      },
      days: mutation.days,
    };

    updateData(updatedTripData);
    setIsEditingTheme(false);

    if (options?.selectDayId) {
      setSelectedDayId(options.selectDayId);
      const nextDay = mutation.days.find((d) => d.id === options.selectDayId);
      setActiveSpotId(nextDay?.spots[0]?.id || '');
    } else if (!mutation.days.some((d) => d.id === selectedDayId)) {
      const lastDay = mutation.days[mutation.days.length - 1];
      setSelectedDayId(lastDay.id);
      setActiveSpotId(lastDay.spots[0]?.id || '');
    }

    if (options?.notice) {
      setMoveNotice(options.notice);
    }

    setIsUpdatingDays(true);
    try {
      const res = await applyTripDaysMutation(fullData.trip.id, slug, mutation);
      if (!res.success) {
        alert('更新行程天數失敗：' + (res.error || '未知錯誤'));
        const latest = await fetchFullTrip(slug);
        if (latest) setFullData(latest);
      }
    } finally {
      setIsUpdatingDays(false);
    }
  };

  // 9-2. 快速在最後面新增一天
  const handleAddDay = async () => {
    if (!fullData || isUpdatingDays) return;
    const mutation = appendTripDay(fullData.trip.id, fullData.trip.start_date, fullData.days);
    if (!mutation) return;
    const newLastDay = mutation.days[mutation.days.length - 1];
    await executeDaysMutation(mutation, { selectDayId: newLastDay.id });
  };

  // 9-3. 刪除單一天（若該天有景點先跳出確認視窗）
  const performDeleteDay = async (day: DayWithSpots) => {
    if (!fullData || fullData.days.length <= 1 || isUpdatingDays) return;
    const sorted = [...fullData.days].sort((a, b) => a.day_number - b.day_number);
    const deletedIndex = sorted.findIndex((d) => d.id === day.id);
    const mutation = removeTripDay(fullData.trip.start_date, sorted, day.id);
    if (!mutation) return;

    const nextDay = mutation.days[Math.min(Math.max(0, deletedIndex), mutation.days.length - 1)];
    const lastDay = mutation.days[mutation.days.length - 1];
    const notice =
      mutation.movedSpots.length > 0
        ? {
            dayId: lastDay.id,
            spotId: mutation.movedSpots[0].id,
            message: `已刪除 Day ${day.day_number}，${mutation.movedSpots.length} 個地點已移至 Day ${lastDay.day_number}`,
          }
        : undefined;

    await executeDaysMutation(mutation, { selectDayId: nextDay.id, notice });
  };

  const handleRequestDeleteDay = (day: DayWithSpots) => {
    if (!fullData || fullData.days.length <= 1 || isUpdatingDays) return;
    if (day.spots.length > 0) {
      setDayToDelete(day);
      return;
    }
    void performDeleteDay(day);
  };

  // 9-4. 從「調整天數／日期」彈窗套用新的起訖日期
  const handleReconcileTripDays = async (newStartDate: string, newEndDate: string) => {
    if (!fullData || isUpdatingDays) return;
    const mutation = reconcileTripDays(fullData.trip.id, newStartDate, newEndDate, fullData.days);
    if (!mutation) return;

    setShowEditDaysModal(false);
    const lastDay = mutation.days[mutation.days.length - 1];
    const notice =
      mutation.movedSpots.length > 0
        ? {
            dayId: lastDay.id,
            spotId: mutation.movedSpots[0].id,
            message: `已調整為 ${mutation.days.length} 天，${mutation.movedSpots.length} 個地點已移至 Day ${lastDay.day_number}`,
          }
        : undefined;

    await executeDaysMutation(mutation, { notice });
  };

  // 10. 成員自行退出房間
  const handleLeaveTrip = async () => {
    if (!fullData) return;
    if (!window.confirm('確定要退出此旅程房間嗎？退出後本機將清除此房間紀錄，但你已排定的景點與留言仍會保留。')) {
      return;
    }
    await leaveTripMember(fullData.trip.id, slug, getDeviceId(), currentMember, user?.id);
    alert('你已成功退出此旅程房間。');
    navigate('/');
  };

  // 11. 主辦人強制移除成員 (需驗證 PIN 碼)
  const handleKickMember = (member: TripMember) => {
    if (!fullData) return;
    setPendingAdminAction({
      title: `確定要將成員「${member.nickname}」自此房間中移除嗎？此操作需驗證主辦人 PIN 碼。`,
      onConfirm: async () => {
        const res = await removeTripMember(fullData.trip.id, slug, member.id);
        if (res.success) {
          setFullData((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              members: prev.members.filter((m) => m.id !== member.id),
            };
          });
          setShowAdminPinModal(false);
          setPendingAdminAction(null);
          alert(`成員「${member.nickname}」已被移除。`);
        } else {
          alert('移除成員失敗：' + (res.error || '未知錯誤'));
        }
      },
    });
    setShowAdminPinModal(true);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs text-slate-500 font-semibold tracking-wider">載入行程中...</p>
        </div>
      </div>
    );
  }

  if (!fullData) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center bg-slate-50">
        <div className="w-16 h-16 rounded-3xl bg-rose-50 text-rose-500 flex items-center justify-center mb-4 shadow-sm">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-black text-slate-900 mb-2">找不到此旅程房間</h2>
        <p className="text-xs text-slate-500 mb-6">此旅程不存在或已被主辦人刪除。本地快取已為您同步清除。</p>
        <button
          onClick={() => navigate('/')}
          className="px-6 py-3 bg-blue-600 text-white rounded-2xl text-xs font-black shadow-md hover:bg-blue-700 transition-all cursor-pointer"
        >
          返回首頁
        </button>
      </div>
    );
  }

  // 取得當前選取的日期與景點
  const currentDay = fullData.days.find((d) => d.id === selectedDayId) || fullData.days[0];
  const allSpotsForCurrentDay = currentDay?.spots || [];
  const moveTargetDays = fullData.days.filter((d) => d.id !== currentDay?.id);
  // 套用類別篩選時清單不完整，拖動結果對不回真正的順序，所以只在「全部地點」下可拖
  const canReorderSpots = categoryFilter === 'ALL' && allSpotsForCurrentDay.length > 1;

  // 類別過濾
  const spotsForCurrentDay = categoryFilter === 'ALL'
    ? allSpotsForCurrentDay
    : allSpotsForCurrentDay.filter((s) => s.category === categoryFilter);

  // 自動比對當日住宿：當天日期落在 [check_in, check_out] 之間
  const matchingAccommodation = fullData.accommodations.find((acc) => {
    if (!currentDay || !currentDay.date) return false;
    return currentDay.date >= acc.check_in && currentDay.date <= acc.check_out;
  });

  // 計算桌面版當前選取的地圖定位目標
  const activeSpot = allSpotsForCurrentDay.find((s) => s.id === activeSpotId);
  const activeMapLocation = activeSpot
    ? `${activeSpot.title} ${activeSpot.address || ''}`
    : matchingAccommodation
    ? `${matchingAccommodation.name} ${matchingAccommodation.address && !matchingAccommodation.address.startsWith('http') ? matchingAccommodation.address : ''}`
    : allSpotsForCurrentDay.length > 0
    ? `${allSpotsForCurrentDay[0].title} ${allSpotsForCurrentDay[0].address || ''}`
    : fullData.trip.title;

  const activeMapTitle = activeSpot
    ? activeSpot.title
    : matchingAccommodation
    ? `🏨 ${matchingAccommodation.name}`
    : '當日景點分佈';

  const totalSpotsInTrip = fullData.days.reduce((acc, d) => acc + (d.spots?.length || 0), 0);

  const navTabs: { id: TabType; label: string; icon: any; count?: number }[] = [
    { id: 'itinerary', label: '每日行程', icon: Calendar, count: totalSpotsInTrip },
    { id: 'flights', label: '航班對照', icon: Plane, count: fullData.flights.length },
    { id: 'accommodations', label: '住宿資訊', icon: Building2, count: fullData.accommodations.length },
    { id: 'settings', label: '旅程設定', icon: Settings, count: activeMembers.length },
  ];

  return (
    <div className="min-h-screen bg-slate-50/70 flex flex-col selection:bg-blue-100">
      {/* 頂部沉浸式 Hero 旅遊橫幅 (Wanderlust Destination Header) */}
      <section className="bg-gradient-to-r from-blue-700 via-indigo-700 to-sky-600 text-white relative shadow-lg z-50">
        {/* 背景環境裝飾光暈（獨立 overflow-hidden 容器，防止子層下拉選單被截斷） */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute -right-20 -top-20 w-80 h-80 bg-white/10 rounded-full blur-3xl" />
          <div className="absolute left-1/3 -bottom-24 w-72 h-72 bg-sky-400/15 rounded-full blur-2xl" />
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-7 relative z-10">
          {/* 頂部最右上角使用者登入 / 選單（嚴格對齊 max-w-7xl 版心右上邊界，避免超寬螢幕飄移至視窗最邊緣） */}
          <div className="absolute top-5 sm:top-6 right-4 sm:right-6 lg:right-8 z-50">
            <UserNav
              variant="dark"
              onViewMyTrips={() => navigate('/')}
            />
          </div>

          <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
            <div className="space-y-3">
              {/* 頂部微標籤組 (在手機版與桌面版均預留右側空間避免與 UserNav 重疊) */}
              <div className="flex items-center gap-2 flex-wrap pr-36 sm:pr-40">
                <button
                  onClick={() => navigate('/')}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-white/90 hover:text-white bg-white/15 hover:bg-white/25 backdrop-blur-md px-3 py-1.5 rounded-xl transition-all cursor-pointer shadow-2xs"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>所有旅程</span>
                </button>
                <span className="text-xs font-mono font-bold bg-white/20 backdrop-blur-md px-2.5 py-1 rounded-xl text-white">
                  房間代碼：{fullData.trip.slug}
                </span>
                <button
                  type="button"
                  onClick={() => setShowEditDaysModal(true)}
                  className="inline-flex items-center gap-1 text-xs font-bold bg-amber-400 hover:bg-amber-300 text-amber-950 px-2.5 py-1 rounded-xl shadow-xs transition-colors cursor-pointer"
                  title="調整行程日期與天數"
                >
                  <span>共 {fullData.days.length} 天行程</span>
                  <Edit3 className="w-3 h-3" />
                </button>
                {isOfflineMode && (
                  <span className="inline-flex items-center gap-1 text-[11px] bg-rose-500/90 text-white px-2.5 py-1 rounded-xl font-bold">
                    <WifiOff className="w-3.5 h-3.5" />
                    <span>離線快取</span>
                  </span>
                )}
              </div>

              {/* 旅程大標題 (支援即時修改) */}
              {isEditingTitle ? (
                <div className="flex items-center gap-2 mt-1 flex-wrap">
                  <input
                    type="text"
                    value={tempTitle}
                    onChange={(e) => setTempTitle(e.target.value)}
                    className="px-3.5 py-1.5 bg-white/20 border border-white/40 rounded-xl text-lg sm:text-2xl font-black text-white focus:outline-none focus:ring-2 focus:ring-white placeholder:text-white/60"
                    placeholder="輸入旅程名稱..."
                    autoFocus
                  />
                  <button
                    onClick={handleSaveTripTitle}
                    className="px-4 py-2 bg-white text-blue-700 hover:bg-blue-50 font-black rounded-xl text-xs shadow-xs cursor-pointer"
                  >
                    儲存
                  </button>
                  <button
                    onClick={() => setIsEditingTitle(false)}
                    className="px-3 py-2 text-white/80 hover:text-white font-bold rounded-xl text-xs cursor-pointer"
                  >
                    取消
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h1 className="text-2xl sm:text-3xl md:text-4xl font-black text-white tracking-tight drop-shadow-xs">
                    {fullData.trip.title}
                  </h1>
                  <button
                    onClick={() => {
                      setTempTitle(fullData.trip.title);
                      setIsEditingTitle(true);
                    }}
                    className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white/90 hover:text-white transition-all cursor-pointer shadow-2xs"
                    title="修改旅程名稱"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* 日期與當前成員資訊 */}
              <div className="flex items-center gap-3 text-xs text-blue-100 font-medium flex-wrap">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-blue-200" />
                  <span>{fullData.trip.start_date} ~ {fullData.trip.end_date}</span>
                  <button
                    type="button"
                    onClick={() => setShowEditDaysModal(true)}
                    className="p-1 rounded-lg bg-white/15 hover:bg-white/25 text-white/90 hover:text-white transition-colors cursor-pointer"
                    title="修改出發／回程日期與天數"
                  >
                    <Edit3 className="w-3 h-3" />
                  </button>
                </span>
                <span>•</span>
                <span className="inline-flex items-center gap-1.5">
                  <User className="w-4 h-4 text-blue-200" />
                  我的身份：<span className="font-bold text-white underline decoration-white/40">{currentMember || '未設定'}</span>
                  {user && (
                    <span className="text-[10px] bg-emerald-400/20 text-emerald-200 border border-emerald-300/30 px-1.5 py-0.5 rounded-md font-bold">
                      已同步帳號
                    </span>
                  )}
                </span>
              </div>
            </div>

            {/* 右側快速操作按鈕組 */}
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                onClick={() => setShowNicknameModal(true)}
                className="px-4 py-2.5 bg-white/15 hover:bg-white/25 backdrop-blur-md text-white font-bold rounded-2xl text-xs transition-all cursor-pointer border border-white/20"
              >
                修改暱稱
              </button>
              <button
                onClick={() => setShowShareModal(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-white text-blue-700 hover:bg-blue-50 font-black rounded-2xl text-xs shadow-lg shadow-black/10 active:scale-95 transition-all cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                <span>邀請旅伴加入</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 桌面版次級導航列 (Sticky Sub-Navigation) */}
      <nav className="hidden md:block sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/90 shadow-2xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
          <div className="flex items-center gap-1">
            {navTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = currentTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setCurrentTab(tab.id)}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/20'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${isActive ? 'stroke-[2.5]' : ''}`} />
                  <span>{tab.label}</span>
                  {tab.count !== undefined && tab.count > 0 && (
                    <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                      isActive ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-600'
                    }`}>
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="text-xs text-slate-400 font-medium">
            免帳號多人同步・變更自動即時儲存
          </div>
        </div>
      </nav>

      {/* 1. 每日行程分頁 */}
      {currentTab === 'itinerary' && (
        <>
          {/* 天數滑動選擇列 */}
          <DaySelector
            days={fullData.days}
            selectedDayId={selectedDayId}
            onSelectDay={(id) => {
              setSelectedDayId(id);
              setIsEditingTheme(false);
              const targetDay = fullData.days.find((d) => d.id === id);
              if (targetDay && targetDay.spots.length > 0) {
                setActiveSpotId(targetDay.spots[0].id);
              } else {
                setActiveSpotId('');
              }
            }}
            onAddDay={handleAddDay}
            onOpenEditDays={() => setShowEditDaysModal(true)}
            isUpdating={isUpdatingDays}
          />

          {/* 主要雙欄內容容器 */}
          <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-28 md:pb-16">
            <div className="flex flex-col lg:flex-row gap-8 items-start">
              {/* 左側：行程時間軸與景點卡片清單 */}
              <div className="w-full lg:w-7/12 xl:w-3/5 space-y-4">
                {/* 當日住宿橫幅 (自動帶入) */}
                {matchingAccommodation && (
                  <div className="bg-gradient-to-r from-blue-600 via-indigo-600 to-indigo-700 rounded-3xl p-5 text-white shadow-md shadow-blue-500/10 flex items-center justify-between min-w-0 overflow-hidden">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center shrink-0 shadow-inner">
                        <Building2 className="w-5 h-5 text-white" />
                      </span>
                      <div className="min-w-0">
                        <span className="text-[11px] font-bold text-blue-100 uppercase tracking-wider block">今晚入住飯店</span>
                        <h4 className="text-sm sm:text-base font-black truncate">{matchingAccommodation.name}</h4>
                        {matchingAccommodation.address && (
                          <p className="text-xs text-blue-100/90 truncate mt-0.5">
                            {matchingAccommodation.address.startsWith('http') ? '（未填寫詳細地址，可至住宿分頁查看參考連結）' : matchingAccommodation.address}
                          </p>
                        )}
                      </div>
                    </div>
                    <a
                      href={
                        matchingAccommodation.google_map_url ||
                        getGoogleMapsSearchUrl(`${matchingAccommodation.name} ${matchingAccommodation.address && !matchingAccommodation.address.startsWith('http') ? matchingAccommodation.address : ''}`)
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 bg-white text-blue-600 hover:bg-blue-50 text-xs font-black px-4 py-2 rounded-2xl shadow-xs active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer ml-3"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>導航</span>
                    </a>
                  </div>
                )}
                {/* 當日自訂主題橫幅與即時編輯 */}
                <div className="bg-white p-4 rounded-3xl border border-slate-200/90 shadow-2xs flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-black text-sm shrink-0 shadow-2xs">
                      D{currentDay.day_number}
                    </span>
                    {isEditingTheme ? (
                      <div className="flex items-center gap-2 flex-1 flex-wrap">
                        <input
                          type="text"
                          value={tempTheme}
                          onChange={(e) => setTempTheme(e.target.value)}
                          placeholder="例如：淺草雷門與晴空塔漫遊"
                          className="flex-1 min-w-[160px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold focus:ring-2 focus:ring-blue-500 text-slate-900"
                          autoFocus
                        />
                        <button
                          onClick={() => handleSaveDayTheme(currentDay.id)}
                          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs"
                        >
                          儲存
                        </button>
                        <button
                          onClick={() => setIsEditingTheme(false)}
                          className="px-3 py-2 text-slate-500 hover:bg-slate-100 rounded-xl text-xs font-bold cursor-pointer"
                        >
                          取消
                        </button>
                      </div>
                    ) : (
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-black text-slate-900 truncate">
                            {currentDay.theme && currentDay.theme.trim() ? currentDay.theme : `第 ${currentDay.day_number} 天行程`}
                          </h4>
                          <button
                            onClick={() => {
                              setTempTheme(currentDay.theme || '');
                              setIsEditingTheme(true);
                            }}
                            className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                            title="修改當日主題名稱"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <p className="text-[11px] text-slate-400 font-medium mt-0.5">
                          {currentDay.date}・自訂主題會即時同步給所有共同編輯者
                        </p>
                      </div>
                    )}
                  </div>

                  {!isEditingTheme && fullData.days.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRequestDeleteDay(currentDay)}
                      disabled={isUpdatingDays}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 disabled:opacity-40"
                      title="刪除此日（若有景點會自動移至最後一天）"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">刪除此日</span>
                    </button>
                  )}
                </div>

                {/* 景點時間軸工具列 (含分類篩選晶片) */}
                <div className="bg-white p-4 rounded-3xl border border-slate-200/90 shadow-2xs space-y-3">
                  <div className="flex justify-between items-center">
                    <div>
                      <h3 className="text-base font-black text-slate-900 tracking-tight">
                        本日行程時間軸 ({allSpotsForCurrentDay.length})
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">點選地點卡片可在右側地圖即時聚焦</p>
                    </div>

                    <button
                      onClick={() => {
                        setEditingSpot(null);
                        setShowAddSpotModal(true);
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-black text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 px-4 py-2.5 rounded-2xl shadow-md shadow-blue-500/20 active:scale-95 transition-all cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      新增地點
                    </button>
                  </div>

                  {/* 類別篩選標籤 */}
                  <div
                    ref={categoryScrollRef}
                    {...categoryScrollHandlers}
                    className={`flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1 select-none ${
                      isDraggingCategory ? 'cursor-grabbing' : 'cursor-grab'
                    }`}
                  >
                    {[
                      { key: 'ALL', label: '全部地點' },
                      ...CATEGORY_ORDER.map((key) => ({ key, label: getCategoryMeta(key).label })),
                      ...customCategories.map((key) => ({ key, label: getCategoryMeta(key).label })),
                    ].map((f) => (
                      <button
                        key={f.key}
                        onClick={() => setCategoryFilter(f.key)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 ${
                          categoryFilter === f.key
                            ? 'bg-slate-900 text-white shadow-xs'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 景點列表 (帶垂直時間軸連線) */}
                {spotsForCurrentDay.length > 0 ? (
                  <DndContext sensors={dragSensors} collisionDetection={closestCenter} onDragEnd={handleSpotDragEnd}>
                  <SortableContext items={spotsForCurrentDay.map((s) => s.id)} strategy={verticalListSortingStrategy}>
                  <div className="pt-2">
                    {spotsForCurrentDay.map((spot, idx) => (
                      <SpotCard
                        key={spot.id}
                        spot={spot}
                        index={idx}
                        currentMember={currentMember}
                        isSelected={spot.id === activeSpotId}
                        onSelectSpot={(id) => setActiveSpotId(id)}
                        onVote={handleVote}
                        onAddComment={handleAddComment}
                        onEditComment={handleEditSpotComment}
                        onDeleteComment={handleDeleteSpotComment}
                        onEditSpot={(spotToEdit) => {
                          setEditingSpot(spotToEdit);
                          setShowAddSpotModal(true);
                        }}
                        onDeleteSpot={handleDeleteSpot}
                        moveTargets={moveTargetDays}
                        onMoveSpot={handleMoveSpot}
                        sortable={canReorderSpots}
                      />
                    ))}
                  </div>
                  </SortableContext>
                  </DndContext>
                ) : (
                  <div className="text-center py-16 bg-white/80 rounded-3xl border border-dashed border-slate-200 p-8 shadow-xs">
                    <div className="w-16 h-16 rounded-3xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-4 shadow-inner">
                      <Calendar className="w-8 h-8" />
                    </div>
                    <h4 className="text-lg font-black text-slate-800 tracking-tight">本日尚未加入任何行程</h4>
                    <p className="text-xs text-slate-400 mt-1.5 mb-6 max-w-sm mx-auto leading-relaxed">
                      點擊下方按鈕，把想去的美食店家、知名景點或轉運站點排進今天的路線吧！
                    </p>
                    <button
                      onClick={() => {
                        setEditingSpot(null);
                        setShowAddSpotModal(true);
                      }}
                      className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-black rounded-2xl text-xs shadow-md shadow-blue-500/25 active:scale-95 transition-all cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      加入本日第一個地點
                    </button>
                  </div>
                )}
              </div>

              {/* 右側：桌面專屬互動地圖常駐區 (Sticky Companion) */}
              <div className="hidden lg:block lg:w-5/12 xl:w-2/5 sticky top-20 self-start">
                <MapViewer
                  activeLocation={activeMapLocation}
                  activeTitle={activeMapTitle}
                  spots={allSpotsForCurrentDay}
                  selectedSpotId={activeSpotId}
                  onSelectSpot={(spotId) => {
                    if (spotId === 'acc' && matchingAccommodation) {
                      setActiveSpotId('');
                    } else {
                      setActiveSpotId(spotId);
                    }
                  }}
                  accommodationName={matchingAccommodation?.name}
                  accommodationAddress={matchingAccommodation?.address}
                />
              </div>
            </div>
          </main>
        </>
      )}

      {/* 2. 獨立航班分頁 */}
      {currentTab === 'flights' && (
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-4 pb-28 md:pb-16">
          <FlightSection
            flights={fullData.flights}
            currentMember={currentMember}
            onAddFlight={handleAddFlight}
            onUpdateFlight={handleUpdateFlight}
            onDeleteFlight={handleDeleteFlight}
          />
        </main>
      )}

      {/* 3. 住宿資訊分頁 */}
      {currentTab === 'accommodations' && (
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-4 pb-28 md:pb-16">
          <AccommodationSection
            accommodations={fullData.accommodations}
            currentMember={currentMember}
            onAddAccommodation={handleAddAccommodation}
            onUpdateAccommodation={handleUpdateAccommodation}
            onDeleteAccommodation={handleDeleteAccommodation}
            onAddComment={handleAddAccommodationComment}
            onEditComment={handleEditAccommodationComment}
            onDeleteComment={handleDeleteAccommodationComment}
          />
        </main>
      )}

      {/* 4. 旅程設定與管理分頁 */}
      {currentTab === 'settings' && (
        <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-28 md:pb-16">
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-black text-slate-900 tracking-tight">旅程設定與房間管理</h2>
              <p className="text-xs text-slate-500 mt-1">管理你的成員暱稱、邀請好友網址與主辦人安全防呆管理碼</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* 個人暱稱修改卡片 */}
              <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-sm">
                <div className="flex items-center gap-3 mb-2">
                  <span className="w-10 h-10 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                    <User className="w-5 h-5" />
                  </span>
                  <div>
                    <h3 className="text-base font-black text-slate-900 tracking-tight">我的成員暱稱</h3>
                    <p className="text-xs text-slate-400">在行程、機票與留言中顯示的名字</p>
                  </div>
                </div>
                <div className="flex gap-2 mt-4">
                  <input
                    type="text"
                    value={currentMember}
                    onChange={(e) => setCurrentMember(e.target.value)}
                    className="flex-1 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold focus:ring-2 focus:ring-blue-500 text-slate-900"
                  />
                  <button
                    onClick={async () => {
                      if (!currentMember.trim()) {
                        alert('請輸入有效暱稱');
                        return;
                      }
                      setRoomNickname(slug, currentMember);
                      if (fullData) {
                        const res = await registerTripMember(fullData.trip.id, slug, currentMember, getDeviceId());
                        if (res.member) {
                          setFullData((prev) => {
                            if (!prev) return prev;
                            const filtered = prev.members.filter(
                              (m) => m.id !== res.member?.id && m.nickname.toLowerCase() !== currentMember.toLowerCase()
                            );
                            return { ...prev, members: [...filtered, res.member!] };
                          });
                        }
                      }
                      alert('暱稱已成功更新並同步至房間成員！');
                    }}
                    className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black transition-all cursor-pointer shadow-xs"
                  >
                    儲存
                  </button>
                </div>

                <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-xs text-slate-400 font-medium">不想繼續參與此行程？</span>
                  <button
                    onClick={handleLeaveTrip}
                    className="px-3.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-xl text-xs font-bold transition-all cursor-pointer"
                  >
                    退出此旅程房間
                  </button>
                </div>
              </div>

              {/* 邀請好友卡片 */}
              <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-3 mb-2">
                    <span className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
                      <Share2 className="w-5 h-5" />
                    </span>
                    <div>
                      <h3 className="text-base font-black text-slate-900 tracking-tight">邀請好友加入編輯</h3>
                      <p className="text-xs text-slate-400">免註冊帳號，憑房間網址直接參與</p>
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => setShowShareModal(true)}
                  className="w-full py-3 bg-blue-50 hover:bg-blue-100 text-blue-700 font-black rounded-2xl text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer mt-4"
                >
                  <Share2 className="w-4 h-4" />
                  <span>開啟邀請分享面板</span>
                </button>
              </div>
            </div>

            {/* 行程日期與天數設定卡片 */}
            <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold shrink-0">
                  <Calendar className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-base font-black text-slate-900 tracking-tight">行程日期與天數調整</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    目前為 {fullData.trip.start_date} ~ {fullData.trip.end_date}（共 {fullData.days.length} 天），可隨時增減天數或平移出發日期
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowEditDaysModal(true)}
                className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-black transition-all cursor-pointer shadow-xs shrink-0"
              >
                修改日期與天數
              </button>
            </div>

            {/* 協同成員名單卡片 */}
            <div className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200/90 shadow-sm space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <span className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold shadow-2xs">
                    <Users className="w-5 h-5" />
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-black text-slate-900 tracking-tight">已加入協同編輯的成員</h3>
                      <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/60">
                        共 {activeMembers.length} 人
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      開啟此房間連結並設定暱稱的好友，皆能即時在同一張行程表上編輯與同步
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    即時協同中
                  </span>
                  <button
                    onClick={() => setShowShareModal(true)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>邀請好友</span>
                  </button>
                </div>
              </div>

              {/* 成員清單網格 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {activeMembers.map((item, idx) => {
                  const { member, isCurrent, flightsCount, spotsCount, commentsCount } = item;
                  const initial = member.nickname ? member.nickname.trim().charAt(0).toUpperCase() : '?';

                  const avatarGradients = [
                    'from-blue-500 to-indigo-600',
                    'from-violet-500 to-purple-600',
                    'from-emerald-500 to-teal-600',
                    'from-rose-500 to-pink-600',
                    'from-amber-500 to-orange-600',
                    'from-cyan-500 to-blue-600'
                  ];
                  const grad = avatarGradients[idx % avatarGradients.length];

                  return (
                    <div
                      key={member.id || member.nickname}
                      className={`p-4 rounded-2xl border transition-all flex flex-col justify-between ${
                        isCurrent
                          ? 'bg-blue-50/50 border-blue-200/80 shadow-xs'
                          : 'bg-slate-50/60 hover:bg-slate-50 border-slate-200/70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <div className="flex items-center gap-3">
                          <div className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${grad} text-white font-black text-base flex items-center justify-center shadow-xs flex-shrink-0`}>
                            {initial}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-sm font-black text-slate-900 truncate">
                                {member.nickname}
                              </span>
                              {isCurrent && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-blue-600 text-white shadow-2xs">
                                  你 (目前裝置)
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-400 font-medium mt-0.5">
                              {member.created_at
                                ? `加入於 ${new Date(member.created_at).toLocaleDateString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`
                                : '已在此旅程'}
                            </p>
                          </div>
                        </div>

                        {!isCurrent && (
                          <button
                            onClick={() => handleKickMember(member)}
                            className="p-2 text-slate-300 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-all cursor-pointer shrink-0"
                            title="主辦人移除此成員 (需輸入 PIN 碼)"
                          >
                            <UserMinus className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      {/* 成員在旅程中的參與動態標籤 */}
                      <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-slate-200/50 text-[10px] text-slate-600">
                        {flightsCount > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-sky-100/70 text-sky-800 rounded-lg font-bold">
                            <Plane className="w-2.5 h-2.5" />
                            已登記 {flightsCount} 趟航班
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-200/60 text-slate-500 rounded-lg font-medium">
                            航班尚未填寫
                          </span>
                        )}

                        {spotsCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-100/70 text-amber-800 rounded-lg font-bold">
                            <MapPin className="w-2.5 h-2.5" />
                            排了 {spotsCount} 個景點
                          </span>
                        )}

                        {commentsCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-indigo-100/70 text-indigo-800 rounded-lg font-bold">
                            留言 {commentsCount} 次
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* 只有一位成員時的邀請提示 */}
              {activeMembers.length <= 1 && (
                <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/70 flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2.5 text-xs text-amber-900 font-medium">
                    <Sparkles className="w-4 h-4 text-amber-600 flex-shrink-0" />
                    <span>目前房間只有你一人。複製房間連結傳到 LINE 群組，好友點開輸入暱稱後就會即時在此出現！</span>
                  </div>
                  <button
                    onClick={() => setShowShareModal(true)}
                    className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer flex-shrink-0"
                  >
                    複製邀請網址
                  </button>
                </div>
              )}
            </div>

            {/* 主辦人防呆危險區塊 */}
            <div className="bg-white rounded-3xl p-6 border border-rose-200/90 shadow-sm">
              <h3 className="text-base font-black text-rose-700 flex items-center gap-2 mb-1.5">
                <ShieldAlert className="w-5 h-5" />
                主辦人安全防呆管理專區
              </h3>
              <p className="text-xs text-slate-500 mb-5 leading-relaxed">
                為防止群組好友誤觸刪除，清除整趟旅程或強制移除成員需要輸入建立時設定的 4 位數 PIN 碼。
              </p>
              <button
                onClick={triggerDeleteTrip}
                className="py-3 px-5 bg-rose-50 hover:bg-rose-100 text-rose-600 font-black rounded-2xl text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>刪除此整趟旅程房間</span>
              </button>
            </div>
          </div>
        </main>
      )}

      {/* 行動端底部固定導航列 (桌面版自動隱藏) */}
      <BottomNav
        currentTab={currentTab}
        onSelectTab={(tab) => setCurrentTab(tab)}
        membersCount={activeMembers.length}
      />

      {/* 行動端浮動新增按鈕 (桌面版自動隱藏) */}
      {currentTab === 'itinerary' && (
        <button
          onClick={() => {
            setEditingSpot(null);
            setShowAddSpotModal(true);
          }}
          className="md:hidden fixed bottom-20 right-4 z-30 w-14 h-14 bg-gradient-to-br from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-full shadow-xl shadow-blue-500/35 flex items-center justify-center active:scale-95 transition-all cursor-pointer"
          title="新增景點"
        >
          <Plus className="w-7 h-7 stroke-[2.5]" />
        </button>
      )}

      {/* 地點搬移成功提示 */}
      {moveNotice && (
        <div
          role="status"
          className="fixed left-1/2 -translate-x-1/2 bottom-40 md:bottom-6 z-50 w-[calc(100%-2rem)] max-w-sm flex items-center gap-3 bg-slate-900 text-white text-xs font-bold px-4 py-3 rounded-2xl shadow-xl animate-in fade-in slide-in-from-bottom-2 duration-200"
        >
          <span className="flex-1 truncate">{moveNotice.message}</span>
          <button
            onClick={() => {
              setSelectedDayId(moveNotice.dayId);
              setActiveSpotId(moveNotice.spotId);
              setMoveNotice(null);
            }}
            className="shrink-0 text-blue-300 hover:text-blue-200 cursor-pointer"
          >
            前往查看
          </button>
        </div>
      )}

      {/* 各彈窗組件 */}
      <NicknameModal
        isOpen={showNicknameModal}
        initialNickname={currentMember || userName || getStoredNickname()}
        onSave={async (name) => {
          setCurrentMember(name);
          setRoomNickname(slug, name);
          setShowNicknameModal(false);
          if (fullData) {
            const res = await registerTripMember(fullData.trip.id, slug, name, getDeviceId(), user?.id);
            if (res.member) {
              setFullData((prev) => {
                if (!prev) return prev;
                const filtered = prev.members.filter(
                  (m) => m.id !== res.member?.id && m.nickname.toLowerCase() !== name.toLowerCase()
                );
                return { ...prev, members: [...filtered, res.member!] };
              });
            }
          }
        }}
        onClose={() => setShowNicknameModal(false)}
      />

      <AddSpotModal
        isOpen={showAddSpotModal}
        onClose={() => {
          setShowAddSpotModal(false);
          setEditingSpot(null);
        }}
        dayId={selectedDayId}
        currentMember={currentMember}
        initialSpot={editingSpot}
        customCategories={customCategories}
        onAddCustomCategory={handleAddCustomCategory}
        onAddSpot={handleAddSpot}
        onUpdateSpot={handleEditSpot}
      />

      <ShareModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        tripTitle={fullData.trip.title}
        slug={fullData.trip.slug}
      />

      <EditTripDaysModal
        isOpen={showEditDaysModal}
        startDate={fullData.trip.start_date}
        endDate={fullData.trip.end_date}
        days={fullData.days}
        isSaving={isUpdatingDays}
        onSave={handleReconcileTripDays}
        onClose={() => setShowEditDaysModal(false)}
      />

      <ConfirmDialog
        isOpen={!!dayToDelete}
        tone="danger"
        title={dayToDelete ? `確定要刪除 Day ${dayToDelete.day_number} 嗎？` : ''}
        message={
          dayToDelete
            ? `這一天共有 ${dayToDelete.spots.length} 個已排定景點，刪除後將自動依序移到新的最後一天（Day ${fullData.days.length - 1}）末尾，並保留所有投票與留言。`
            : undefined
        }
        confirmLabel="確定刪除"
        cancelLabel="取消"
        onCancel={() => setDayToDelete(null)}
        onConfirm={async () => {
          const target = dayToDelete;
          setDayToDelete(null);
          if (target) {
            await performDeleteDay(target);
          }
        }}
      />

      {pendingAdminAction && (
        <AdminPinModal
          isOpen={showAdminPinModal}
          pinHash={fullData.trip.pin_hash}
          actionTitle={pendingAdminAction.title}
          onSuccess={pendingAdminAction.onConfirm}
          onClose={() => {
            setShowAdminPinModal(false);
            setPendingAdminAction(null);
          }}
        />
      )}
    </div>
  );
}
