import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  CALENDAR_COLORS,
  CalendarColor,
  CalendarEvent,
  formatDateCs,
  formatMonthYearCs,
  formatShortDateCs,
  getCalendarColorMeta,
  getEventsForDate,
  getMonthGrid,
  getTodayIsoDate,
  getUpcomingEvents,
  loadCalendarEvents,
  saveCalendarEvents,
} from '../../core/calendarStore';

const WEEKDAY_HEADERS = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'];

interface EventFormState {
  id: string | null;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  allDay: boolean;
  color: CalendarColor;
  location: string;
  notes: string;
}

function createEmptyForm(date: string): EventFormState {
  return {
    id: null,
    title: '',
    date,
    startTime: '09:00',
    endTime: '10:00',
    allDay: false,
    color: 'indigo',
    location: '',
    notes: '',
  };
}

export const RavenCalendarApp: React.FC = () => {
  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const now = useMemo(() => new Date(), []);

  const [events, setEvents] = useState<CalendarEvent[]>(() => loadCalendarEvents());
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<EventFormState>(() => createEmptyForm(todayIso));

  useEffect(() => {
    saveCalendarEvents(events);
  }, [events]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return events;
    return events.filter(
      (ev) =>
        ev.title.toLowerCase().includes(q) ||
        (ev.location && ev.location.toLowerCase().includes(q)) ||
        (ev.notes && ev.notes.toLowerCase().includes(q))
    );
  }, [events, searchQuery]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of filteredEvents) {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [filteredEvents]);

  const gridCells = useMemo(
    () => getMonthGrid(viewYear, viewMonth, todayIso),
    [viewYear, viewMonth, todayIso]
  );

  const selectedDayEvents = useMemo(
    () => getEventsForDate(filteredEvents, selectedDate),
    [filteredEvents, selectedDate]
  );

  const upcomingEvents = useMemo(
    () => getUpcomingEvents(filteredEvents, todayIso, 12),
    [filteredEvents, todayIso]
  );

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    const d = new Date();
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    setSelectedDate(getTodayIsoDate(d));
  };

  const openCreateModal = (isoDate: string = selectedDate) => {
    setForm(createEmptyForm(isoDate));
    setModalOpen(true);
  };

  const openEditModal = (ev: CalendarEvent) => {
    setForm({
      id: ev.id,
      title: ev.title,
      date: ev.date,
      startTime: ev.startTime || '09:00',
      endTime: ev.endTime || '10:00',
      allDay: Boolean(ev.allDay),
      color: ev.color,
      location: ev.location || '',
      notes: ev.notes || '',
    });
    setModalOpen(true);
  };

  const handleSaveEvent = (e: React.FormEvent) => {
    e.preventDefault();
    const title = form.title.trim();
    if (!title || !form.date) return;

    if (form.id) {
      setEvents((prev) =>
        prev.map((ev) =>
          ev.id === form.id
            ? {
                ...ev,
                title,
                date: form.date,
                startTime: form.allDay ? undefined : form.startTime,
                endTime: form.allDay ? undefined : form.endTime,
                allDay: form.allDay,
                color: form.color,
                location: form.location.trim() || undefined,
                notes: form.notes.trim() || undefined,
              }
            : ev
        )
      );
    } else {
      const created: CalendarEvent = {
        id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title,
        date: form.date,
        startTime: form.allDay ? undefined : form.startTime,
        endTime: form.allDay ? undefined : form.endTime,
        allDay: form.allDay,
        color: form.color,
        location: form.location.trim() || undefined,
        notes: form.notes.trim() || undefined,
        createdAt: Date.now(),
      };
      setEvents((prev) => [...prev, created]);
    }

    setSelectedDate(form.date);
    const [y, m] = form.date.split('-').map(Number);
    if (!Number.isNaN(y) && !Number.isNaN(m)) {
      setViewYear(y);
      setViewMonth(m - 1);
    }
    setModalOpen(false);
  };

  const handleDeleteEvent = (id: string) => {
    setEvents((prev) => prev.filter((ev) => ev.id !== id));
  };

  return (
    <div className="min-h-full bg-gradient-to-br from-[#DCE0FC] via-[#F2F0FA] to-[#FDEEE6] dark:from-[#0E1226] dark:via-[#141830] dark:to-[#1E1A2E] text-slate-900 dark:text-slate-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {/* Top bar */}
        <header className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#5B5FD6] to-[#3B3E9C] text-white flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <CalendarDays className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                Raven Kalendář
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                Plánujte události, schůzky a aktivity — vše se automaticky ukládá
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Hledat události..."
                className="w-48 sm:w-56 pl-9 pr-3 py-2 rounded-xl bg-white/80 dark:bg-white/10 backdrop-blur-md border border-white/70 dark:border-white/15 text-sm text-slate-800 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#4E51C7]/40"
              />
            </div>

            <button
              type="button"
              onClick={goToday}
              className="px-3.5 py-2 rounded-xl bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 border border-white/70 dark:border-white/15 text-sm font-medium text-slate-700 dark:text-slate-100 transition-colors cursor-pointer"
            >
              Dnes
            </button>

            <button
              type="button"
              onClick={() => openCreateModal(selectedDate)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#4E51C7] hover:bg-[#4144B3] text-white text-sm font-medium shadow-md shadow-indigo-500/25 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Nová událost
            </button>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Month Grid */}
          <section className="lg:col-span-8 rounded-3xl bg-white/75 dark:bg-[#191E38]/75 backdrop-blur-xl border border-white/80 dark:border-white/10 shadow-xl shadow-indigo-950/5 p-4 sm:p-6">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-white">
                {formatMonthYearCs(viewYear, viewMonth)}
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={goPrevMonth}
                  aria-label="Předchozí měsíc"
                  className="p-2 rounded-xl bg-white/80 dark:bg-white/10 hover:bg-indigo-50 dark:hover:bg-white/20 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={goNextMonth}
                  aria-label="Další měsíc"
                  className="p-2 rounded-xl bg-white/80 dark:bg-white/10 hover:bg-indigo-50 dark:hover:bg-white/20 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-2">
              {WEEKDAY_HEADERS.map((dayName) => (
                <div
                  key={dayName}
                  className="text-center text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 py-1.5"
                >
                  {dayName}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-2">
              {gridCells.map((cell) => {
                const dayEvents = eventsByDate.get(cell.isoDate) ?? [];
                const isSelected = cell.isoDate === selectedDate;

                return (
                  <button
                    key={cell.isoDate}
                    type="button"
                    onClick={() => setSelectedDate(cell.isoDate)}
                    onDoubleClick={() => openCreateModal(cell.isoDate)}
                    className={`group min-h-[78px] sm:min-h-[92px] p-1.5 sm:p-2 rounded-2xl text-left flex flex-col transition-all cursor-pointer border ${
                      isSelected
                        ? 'bg-[#4E51C7]/12 dark:bg-[#5E62E8]/25 border-[#4E51C7] shadow-sm'
                        : cell.isCurrentMonth
                        ? 'bg-white/75 dark:bg-white/5 hover:bg-white dark:hover:bg-white/10 border-slate-200/70 dark:border-white/10'
                        : 'bg-slate-100/40 dark:bg-white/[0.02] text-slate-400 dark:text-slate-500 border-transparent hover:bg-white/50 dark:hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full mb-1">
                      <span
                        className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-semibold ${
                          cell.isToday
                            ? 'bg-[#4E51C7] text-white'
                            : cell.isCurrentMonth
                            ? 'text-slate-800 dark:text-slate-100'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {cell.day}
                      </span>
                      {dayEvents.length > 0 && (
                        <span className="text-[10px] font-medium text-slate-400 hidden sm:inline">
                          {dayEvents.length}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col gap-1 w-full overflow-hidden">
                      {dayEvents.slice(0, 2).map((ev) => {
                        const meta = getCalendarColorMeta(ev.color);
                        return (
                          <div
                            key={ev.id}
                            className={`truncate text-[11px] font-medium px-1.5 py-0.5 rounded-md ${meta.badge}`}
                          >
                            {!ev.allDay && ev.startTime ? `${ev.startTime} ` : ''}
                            {ev.title}
                          </div>
                        );
                      })}
                      {dayEvents.length > 2 && (
                        <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 px-1">
                          +{dayEvents.length - 2} další
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Right Detail & Agenda Sidebar */}
          <aside className="lg:col-span-4 flex flex-col gap-5">
            {/* Selected Day Card */}
            <div className="rounded-3xl bg-white/80 dark:bg-[#191E38]/80 backdrop-blur-xl border border-white/80 dark:border-white/10 shadow-xl shadow-indigo-950/5 p-5">
              <div className="flex items-start justify-between gap-2 mb-4">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-[#4E51C7] dark:text-[#9CA0FF]">
                    Vybraný den
                  </p>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white mt-0.5">
                    {formatDateCs(selectedDate)}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => openCreateModal(selectedDate)}
                  className="p-2 rounded-xl bg-[#4E51C7]/10 hover:bg-[#4E51C7]/20 text-[#4E51C7] dark:text-[#A9ADFF] transition-colors cursor-pointer"
                  title="Přidat událost na tento den"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              {selectedDayEvents.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300/80 dark:border-white/15 p-5 text-center">
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Na tento den zatím nemáte žádné naplánované události.
                  </p>
                  <button
                    type="button"
                    onClick={() => openCreateModal(selectedDate)}
                    className="mt-3 text-xs font-semibold text-[#4E51C7] dark:text-[#A9ADFF] hover:underline cursor-pointer"
                  >
                    + Přidat první událost
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {selectedDayEvents.map((ev) => {
                    const meta = getCalendarColorMeta(ev.color);
                    return (
                      <div
                        key={ev.id}
                        className={`rounded-2xl bg-white/90 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 border-l-4 ${meta.border} p-3.5 shadow-sm`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="font-semibold text-sm text-slate-900 dark:text-white leading-snug">
                            {ev.title}
                          </h4>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditModal(ev)}
                              aria-label="Upravit událost"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteEvent(ev.id)}
                              aria-label="Smazat událost"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            {ev.allDay
                              ? 'Celý den'
                              : `${ev.startTime || ''}${ev.endTime ? ` – ${ev.endTime}` : ''}`}
                          </span>
                          {ev.location && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5" />
                              {ev.location}
                            </span>
                          )}
                        </div>

                        {ev.notes && (
                          <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                            {ev.notes}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Upcoming Agenda Card */}
            <div className="rounded-3xl bg-white/80 dark:bg-[#191E38]/80 backdrop-blur-xl border border-white/80 dark:border-white/10 shadow-xl shadow-indigo-950/5 p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                Nadcházející akce ({upcomingEvents.length})
              </h3>
              {upcomingEvents.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Zatím nejsou naplánovány žádné nadcházející aktivity.
                </p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {upcomingEvents.map((ev) => {
                    const meta = getCalendarColorMeta(ev.color);
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => {
                          setSelectedDate(ev.date);
                          const [y, m] = ev.date.split('-').map(Number);
                          if (!Number.isNaN(y) && !Number.isNaN(m)) {
                            setViewYear(y);
                            setViewMonth(m - 1);
                          }
                        }}
                        className="w-full text-left flex items-center gap-3 p-2.5 rounded-xl hover:bg-indigo-50/70 dark:hover:bg-white/10 transition-colors cursor-pointer"
                      >
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${meta.dot}`} />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">
                            {ev.title}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {formatShortDateCs(ev.date)}
                            {ev.allDay
                              ? ' · Celý den'
                              : ev.startTime
                              ? ` · ${ev.startTime}`
                              : ''}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>

      {/* Create / Edit Event Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-sm"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white dark:bg-[#1A203A] border border-white/80 dark:border-white/15 shadow-2xl p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                {form.id ? 'Upravit událost' : 'Nová událost'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Zavřít"
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEvent} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Název události *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={form.title}
                  onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder="Např. Schůzka s týmem, trénink, návštěva lékaře..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-white/10 border border-slate-200 dark:border-white/15 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4E51C7]/40"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Datum
                  </label>
                  <input
                    type="date"
                    required
                    value={form.date}
                    onChange={(e) => setForm((prev) => ({ ...prev, date: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/10 border border-slate-200 dark:border-white/15 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4E51C7]/40"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={form.allDay}
                      onChange={(e) => setForm((prev) => ({ ...prev, allDay: e.target.checked }))}
                      className="rounded border-slate-300 text-[#4E51C7] focus:ring-[#4E51C7]"
                    />
                    Celodenní akce
                  </label>
                </div>
              </div>

              {!form.allDay && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Začátek
                    </label>
                    <input
                      type="time"
                      value={form.startTime}
                      onChange={(e) => setForm((prev) => ({ ...prev, startTime: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/10 border border-slate-200 dark:border-white/15 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4E51C7]/40"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Konec
                    </label>
                    <input
                      type="time"
                      value={form.endTime}
                      onChange={(e) => setForm((prev) => ({ ...prev, endTime: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/10 border border-slate-200 dark:border-white/15 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4E51C7]/40"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Barva štítku
                </label>
                <div className="flex items-center gap-2">
                  {CALENDAR_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, color: c.id }))}
                      title={c.label}
                      className={`w-7 h-7 rounded-full ${c.dot} transition-transform cursor-pointer ${
                        form.color === c.id
                          ? 'ring-2 ring-offset-2 ring-[#4E51C7] dark:ring-offset-[#1A203A] scale-110'
                          : 'opacity-75 hover:opacity-100'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Místo (volitelné)
                </label>
                <input
                  type="text"
                  value={form.location}
                  onChange={(e) => setForm((prev) => ({ ...prev, location: e.target.value }))}
                  placeholder="Např. Kancelář, online hovor, Praha..."
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-white/10 border border-slate-200 dark:border-white/15 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4E51C7]/40"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Poznámky (volitelné)
                </label>
                <textarea
                  rows={3}
                  value={form.notes}
                  onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
                  placeholder="Podrobnosti, seznam úkolů..."
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-white/10 border border-slate-200 dark:border-white/15 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4E51C7]/40 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                >
                  Zrušit
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#4E51C7] hover:bg-[#4144B3] text-white text-sm font-semibold shadow-md shadow-indigo-500/25 cursor-pointer"
                >
                  {form.id ? 'Uložit změny' : 'Přidat událost'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
