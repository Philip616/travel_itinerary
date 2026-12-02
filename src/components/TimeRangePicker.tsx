import { useState } from 'react';
import { Clock, ChevronDown } from 'lucide-react';
import { formatTimeSlot, parseTimeSlot, validateTimeRange, type TimeRange } from '@/lib/timeSlot';

interface TimeRangePickerProps {
  /** 目前的 time_slot 字串（可能是舊的手打文字） */
  value: string;
  /** 只在按下「確定」或「清除」時呼叫，避免誤觸覆寫舊資料 */
  onChange: (value: string) => void;
}

type Side = 'start' | 'end';

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES = ['00', '15', '30', '45'];

export function TimeRangePicker({ value, onChange }: TimeRangePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState<TimeRange>({ start: '', end: '' });
  const [side, setSide] = useState<Side>('start');

  const parsed = parseTimeSlot(value);
  const isLegacy = parsed === null;
  const error = validateTimeRange(draft);

  const openPanel = () => {
    const initial = parsed ?? { start: '', end: '' };
    setDraft(initial);
    setSide(initial.start && !initial.end ? 'end' : 'start');
    setIsOpen(true);
  };

  const current = draft[side];
  const [currentHour, currentMinute] = current ? current.split(':') : ['', ''];

  const pick = (hour: string, minute: string) => {
    setDraft((prev) => ({ ...prev, [side]: `${hour}:${minute}` }));
  };

  const pickHour = (hour: string) => pick(hour, currentMinute || '00');

  const pickMinute = (minute: string) => {
    if (!currentHour) return;
    pick(currentHour, minute);
    // 開始時間選好分鐘後，自動切到結束時間
    if (side === 'start') setSide('end');
  };

  const confirm = () => {
    if (error) return;
    onChange(formatTimeSlot(draft));
    setIsOpen(false);
  };

  const clear = () => {
    onChange('');
    setIsOpen(false);
  };

  const sideTab = (key: Side, label: string) => {
    const isActive = side === key;
    return (
      <button
        type="button"
        onClick={() => setSide(key)}
        className={`flex-1 py-2 rounded-xl font-bold transition-all cursor-pointer ${
          isActive ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-500 hover:text-slate-700'
        }`}
      >
        {label}
        <span className={`ml-1.5 font-black ${draft[key] ? '' : 'text-slate-300'}`}>
          {draft[key] || '--:--'}
        </span>
      </button>
    );
  };

  return (
    <div>
      <button
        type="button"
        onClick={() => (isOpen ? setIsOpen(false) : openPanel())}
        aria-expanded={isOpen}
        className={`w-full flex items-center gap-2 p-3 bg-slate-50 border rounded-2xl text-left font-medium cursor-pointer transition-colors ${
          isOpen ? 'border-blue-500 ring-2 ring-blue-500/20' : 'border-slate-200/90 hover:border-slate-300'
        }`}
      >
        <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        <span className={`flex-1 truncate ${value ? 'text-slate-900' : 'text-slate-400'}`}>
          {value || '點選開始與結束時間'}
        </span>
        <ChevronDown className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isLegacy && !isOpen && (
        <p className="mt-1 text-[11px] text-amber-600">此時段為舊的文字格式，會原樣保留；點選即可重新選擇。</p>
      )}

      {isOpen && (
        <div className="mt-2 p-3 bg-white border border-slate-200 rounded-2xl shadow-sm space-y-3">
          <div className="flex gap-1 p-1 bg-slate-100 rounded-2xl">
            {sideTab('start', '開始')}
            {sideTab('end', '結束')}
          </div>

          <div>
            <p className="text-[11px] font-bold text-slate-500 mb-1.5">時</p>
            <div className="grid grid-cols-6 gap-1">
              {HOURS.map((hour) => (
                <button
                  key={hour}
                  type="button"
                  onClick={() => pickHour(hour)}
                  className={`py-2 rounded-lg font-bold tabular-nums transition-colors cursor-pointer ${
                    hour === currentHour
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-50 text-slate-700 hover:bg-blue-50 hover:text-blue-700'
                  }`}
                >
                  {hour}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-[11px] font-bold text-slate-500 mb-1.5">分</p>
            <div className="grid grid-cols-4 gap-1">
              {MINUTES.map((minute) => (
                <button
                  key={minute}
                  type="button"
                  disabled={!currentHour}
                  onClick={() => pickMinute(minute)}
                  className={`py-2 rounded-lg font-bold tabular-nums transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
                    minute === currentMinute
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-50 text-slate-700 hover:bg-blue-50 hover:text-blue-700'
                  }`}
                >
                  {minute}
                </button>
              ))}
            </div>
          </div>

          {error && <p className="text-[11px] font-bold text-rose-600">{error}</p>}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={clear}
              className="px-3 py-2 text-slate-500 hover:bg-slate-100 rounded-xl font-bold transition-colors cursor-pointer"
            >
              清除
            </button>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="flex-1 py-2 border border-slate-200 rounded-xl font-bold text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              disabled={!!error}
              onClick={confirm}
              className="flex-1 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl font-bold transition-colors cursor-pointer"
            >
              確定
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
