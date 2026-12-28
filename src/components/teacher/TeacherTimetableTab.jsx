import React, { useState, useEffect, useCallback } from 'react';
import { Calendar, Clock, Loader2 } from 'lucide-react';
import { api } from '../../api/client';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export default function TeacherTimetableTab() {
  const [slots, setSlots] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [view, setView] = useState('weekly');
  const todayName = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  const [selectedDay, setSelectedDay] = useState(DAYS.includes(todayName) ? todayName : 'Monday');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ttRes, hRes] = await Promise.allSettled([
        api.get('/api/timetable'),
        api.get('/api/timetable/holidays'),
      ]);
      if (ttRes.status === 'fulfilled' && ttRes.value?.success) setSlots(ttRes.value.data || []);
      if (hRes.status === 'fulfilled' && hRes.value?.success) setHolidays(hRes.value.data || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const dailySlots = slots.filter((s) => s.day_of_week === selectedDay);

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/70 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800/60">
              My Schedule
            </span>
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-2">Daily & Weekly Timetable</h2>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setView('daily')} className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${view === 'daily' ? 'bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}>Daily</button>
            <button onClick={() => setView('weekly')} className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${view === 'weekly' ? 'bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}>Weekly</button>
          </div>
        </div>

        {loading ? <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-emerald-600" /></div> :
          view === 'daily' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {DAYS.slice(0, 6).map((d) => (
                  <button key={d} onClick={() => setSelectedDay(d)} className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${selectedDay === d ? 'bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>{d}</button>
                ))}
              </div>
              {dailySlots.length === 0 ? <p className="text-sm text-slate-400 text-center py-8">No classes scheduled on {selectedDay}.</p> : (
                <div className="space-y-3">
                  {dailySlots.map((s) => (
                    <div key={s.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-4">
                      <div>
                        <p className="font-bold text-sm text-slate-900 dark:text-white">{s.subject_name} — {s.batches?.name}</p>
                        <p className="text-xs text-slate-500">Room: {s.classroom}</p>
                      </div>
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 text-xs font-bold">
                        <Clock className="w-3.5 h-3.5" /> {s.start_time.slice(0, 5)} – {s.end_time.slice(0, 5)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {DAYS.slice(0, 6).map((day) => {
                const list = slots.filter((s) => s.day_of_week === day);
                return (
                  <div key={day} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 space-y-2">
                    <h4 className="text-xs font-bold uppercase text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5" /> {day}</h4>
                    {list.length === 0 ? <p className="text-[11px] text-slate-400 italic">Free day</p> : list.map((s) => (
                      <div key={s.id} className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
                        <p className="font-bold">{s.subject_name}</p>
                        <p className="text-[11px] text-emerald-600 font-semibold">{s.start_time.slice(0, 5)} – {s.end_time.slice(0, 5)} • {s.classroom}</p>
                        <p className="text-[11px] text-slate-500">{s.batches?.name}</p>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
      </div>

      {holidays.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Upcoming Holidays & Events</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {holidays.map((h) => (
              <div key={h.id} className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs">
                <p className="font-bold">{h.title}</p>
                <p className="text-slate-500">{h.holiday_date} • {h.type}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
