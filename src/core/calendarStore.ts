export type CalendarColor = 'indigo' | 'emerald' | 'rose' | 'amber' | 'sky' | 'violet';

export interface CalendarEvent {
  id: string;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM */
  startTime?: string;
  /** HH:MM */
  endTime?: string;
  allDay?: boolean;
  color: CalendarColor;
  location?: string;
  notes?: string;
  createdAt: number;
}

export interface CalendarDayCell {
  isoDate: string;
  day: number;
  month: number;
  year: number;
  isCurrentMonth: boolean;
  isToday: boolean;
}

const CALENDAR_STORAGE_KEY = 'raven.calendar.events.v1';

export const CALENDAR_COLORS: {
  id: CalendarColor;
  label: string;
  dot: string;
  badge: string;
  border: string;
}[] = [
  {
    id: 'indigo',
    label: 'Indigová',
    dot: 'bg-[#4E51C7]',
    badge: 'bg-[#4E51C7]/15 text-[#3739A3] dark:bg-[#6E72F5]/25 dark:text-[#C9CDFF]',
    border: 'border-l-[#4E51C7]',
  },
  {
    id: 'emerald',
    label: 'Smaragdová',
    dot: 'bg-emerald-500',
    badge: 'bg-emerald-500/15 text-emerald-800 dark:bg-emerald-500/25 dark:text-emerald-200',
    border: 'border-l-emerald-500',
  },
  {
    id: 'sky',
    label: 'Nebeská',
    dot: 'bg-sky-500',
    badge: 'bg-sky-500/15 text-sky-800 dark:bg-sky-500/25 dark:text-sky-200',
    border: 'border-l-sky-500',
  },
  {
    id: 'amber',
    label: 'Jantarová',
    dot: 'bg-amber-500',
    badge: 'bg-amber-500/15 text-amber-800 dark:bg-amber-500/25 dark:text-amber-200',
    border: 'border-l-amber-500',
  },
  {
    id: 'rose',
    label: 'Růžová',
    dot: 'bg-rose-500',
    badge: 'bg-rose-500/15 text-rose-800 dark:bg-rose-500/25 dark:text-rose-200',
    border: 'border-l-rose-500',
  },
  {
    id: 'violet',
    label: 'Fialová',
    dot: 'bg-violet-500',
    badge: 'bg-violet-500/15 text-violet-800 dark:bg-violet-500/25 dark:text-violet-200',
    border: 'border-l-violet-500',
  },
];

export function getCalendarColorMeta(color: CalendarColor) {
  return CALENDAR_COLORS.find((c) => c.id === color) ?? CALENDAR_COLORS[0];
}

export function toIsoDate(year: number, monthIndex: number, day: number): string {
  const d = new Date(year, monthIndex, day);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

export function getTodayIsoDate(now: Date = new Date()): string {
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * Generates a 42-day (6-week) Monday-first calendar grid for a given year and 0-based month.
 */
export function getMonthGrid(
  year: number,
  monthIndex: number,
  todayIso: string = getTodayIsoDate()
): CalendarDayCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  // JS getDay(): 0 = Sun, 1 = Mon ... 6 = Sat -> convert to 0 = Mon ... 6 = Sun
  const mondayOffset = (firstOfMonth.getDay() + 6) % 7;
  const startDate = new Date(year, monthIndex, 1 - mondayOffset);

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < 42; i++) {
    const cellDate = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate() + i
    );
    const isoDate = toIsoDate(
      cellDate.getFullYear(),
      cellDate.getMonth(),
      cellDate.getDate()
    );
    cells.push({
      isoDate,
      day: cellDate.getDate(),
      month: cellDate.getMonth(),
      year: cellDate.getFullYear(),
      isCurrentMonth: cellDate.getMonth() === monthIndex && cellDate.getFullYear() === year,
      isToday: isoDate === todayIso,
    });
  }
  return cells;
}

export function sortEvents(events: CalendarEvent[]): CalendarEvent[] {
  return [...events].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (Boolean(a.allDay) !== Boolean(b.allDay)) return a.allDay ? -1 : 1;
    const ta = a.startTime || '99:99';
    const tb = b.startTime || '99:99';
    if (ta !== tb) return ta.localeCompare(tb);
    return a.title.localeCompare(b.title, 'cs');
  });
}

export function getEventsForDate(events: CalendarEvent[], isoDate: string): CalendarEvent[] {
  return sortEvents(events.filter((e) => e.date === isoDate));
}

export function getUpcomingEvents(
  events: CalendarEvent[],
  fromIsoDate: string = getTodayIsoDate(),
  limit = 10
): CalendarEvent[] {
  return sortEvents(events.filter((e) => e.date >= fromIsoDate)).slice(0, limit);
}

const CS_MONTHS = [
  'Leden',
  'Únor',
  'Březen',
  'Duben',
  'Květen',
  'Červen',
  'Červenec',
  'Srpen',
  'Září',
  'Říjen',
  'Listopad',
  'Prosinec',
];

const CS_MONTHS_GENITIVE = [
  'ledna',
  'února',
  'března',
  'dubna',
  'května',
  'června',
  'července',
  'srpna',
  'září',
  'října',
  'listopadu',
  'prosince',
];

const CS_WEEKDAYS = ['Neděle', 'Pondělí', 'Úterý', 'Středa', 'Čtvrtek', 'Pátek', 'Sobota'];

export function formatMonthYearCs(year: number, monthIndex: number): string {
  const m = CS_MONTHS[((monthIndex % 12) + 12) % 12] ?? '';
  return `${m} ${year}`;
}

export function formatDateCs(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const [y, m, d] = parts;
  const dateObj = new Date(y, m - 1, d);
  const weekday = CS_WEEKDAYS[dateObj.getDay()] ?? '';
  const monthName = CS_MONTHS_GENITIVE[m - 1] ?? '';
  return `${weekday} ${d}. ${monthName} ${y}`;
}

export function formatShortDateCs(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const [, m, d] = parts;
  return `${d}. ${CS_MONTHS_GENITIVE[m - 1] ?? m}`;
}

export function loadCalendarEvents(): CalendarEvent[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CALENDAR_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CalendarEvent =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.title === 'string' &&
        typeof item.date === 'string'
    );
  } catch {
    return [];
  }
}

export function saveCalendarEvents(events: CalendarEvent[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CALENDAR_STORAGE_KEY, JSON.stringify(events));
  } catch {
    // Ignore storage quota errors
  }
}
