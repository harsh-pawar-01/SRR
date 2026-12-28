import React, { useState, useEffect, useCallback } from 'react';
import { Calendar, Plus, Trash2, Loader2, AlertCircle } from 'lucide-react';
import { api } from '../../api/client';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export default function AdminTimetableTab({ notify }) {
  const [slots, setSlots] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [batches, setBatches] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [batchFilter, setBatchFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [clashError, setClashError] = useState('');

  const [slotForm, setSlotForm] = useState({
    batch_id: '', subject_name: '', teacher_id: '', day_of_week: 'Monday',
    start_time: '08:00', end_time: '09:30', classroom: 'Room 101', notes: '',
  });
  const [holidayForm, setHolidayForm] = useState({
    title: '', holiday_date: '', end_date: '', type: 'Holiday', description: '',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ttRes, hRes, bRes, tRes, sRes] = await Promise.allSettled([
        api.get(`/api/timetable${batchFilter !== 'All' ? `?batch_id=${batchFilter}` : ''}`),
        api.get('/api/timetable/holidays'),
        api.get('/api/academics/batches'),
        api.get('/api/users?role=teacher&is_active=true'),
        api.get('/api/academics/subjects'),
      ]);
      if (ttRes.status === 'fulfilled' && ttRes.value?.success) setSlots(ttRes.value.data || []);
      if (hRes.status === 'fulfilled' && hRes.value?.success) setHolidays(hRes.value.data || []);
      if (bRes.status === 'fulfilled' && bRes.value?.success) setBatches(bRes.value.data || []);
      if (tRes.status === 'fulfilled' && tRes.value?.success) setTeachers(tRes.value.data || []);
      if (sRes.status === 'fulfilled' && sRes.value?.success) setSubjects(sRes.value.data || []);
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [batchFilter, notify]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const addSlot = async (e) => {
    e.preventDefault();
    setClashError('');
    try {
      const res = await api.post('/api/timetable', slotForm);
      if (res.success) {
        notify?.('success', 'Class slot scheduled without clashes.');
        setSlotForm({ ...slotForm, notes: '' });
        loadAll();
      }
    } catch (err) {
      setClashError(err.message);
      notify?.('error', err.message);
    }
  };

  const deleteSlot = async (id) => {
    try {
      await api.delete(`/api/timetable/${id}`);
      notify?.('success', 'Slot removed.');
      loadAll();
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const addHoliday = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/api/timetable/holidays', holidayForm);
      if (res.success) {
        notify?.('success', 'Holiday added.');
        setHolidayForm({ title: '', holiday_date: '', end_date: '', type: 'Holiday', description: '' });
        loadAll();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const deleteHoliday = async (id) => {
    try {
      await api.delete(`/api/timetable/holidays/${id}`);
      notify?.('success', 'Holiday removed.');
      loadAll();
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/70 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800/60">
              Schedule & Clash Guard
            </span>
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-2">Class Timetable</h2>
            <p className="text-xs text-slate-500">Server automatically blocks teacher, classroom, and batch time clashes.</p>
          </div>
          <select value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)} className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold">
            <option value="All">All Batches</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>

        {clashError && (
          <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2 font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0" /> {clashError}
          </div>
        )}

        <form onSubmit={addSlot} className="grid sm:grid-cols-4 gap-3 p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl">
          <select required value={slotForm.batch_id} onChange={(e) => setSlotForm({ ...slotForm, batch_id: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs">
            <option value="">Select Batch *</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <select required value={slotForm.teacher_id} onChange={(e) => {
            const t = teachers.find((x) => x.id === e.target.value);
            setSlotForm({ ...slotForm, teacher_id: e.target.value, subject_name: slotForm.subject_name || t?.subject || '' });
          }} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs">
            <option value="">Select Teacher *</option>
            {teachers.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.subject})</option>)}
          </select>
          <input list="tt-subjects" required placeholder="Subject *" value={slotForm.subject_name} onChange={(e) => setSlotForm({ ...slotForm, subject_name: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
          <datalist id="tt-subjects">{subjects.map((s) => <option key={s.id} value={s.name} />)}</datalist>
          <select value={slotForm.day_of_week} onChange={(e) => setSlotForm({ ...slotForm, day_of_week: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs">
            {DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          <input required type="time" value={slotForm.start_time} onChange={(e) => setSlotForm({ ...slotForm, start_time: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
          <input required type="time" value={slotForm.end_time} onChange={(e) => setSlotForm({ ...slotForm, end_time: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
          <input required placeholder="Classroom *" value={slotForm.classroom} onChange={(e) => setSlotForm({ ...slotForm, classroom: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
          <button type="submit" className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1 cursor-pointer">
            <Plus className="w-3.5 h-3.5" /> Add Slot
          </button>
        </form>

        {loading ? (
          <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-emerald-600" /></div>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {DAYS.slice(0, 6).map((day) => {
              const daySlots = slots.filter((s) => s.day_of_week === day);
              return (
                <div key={day} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 space-y-2.5">
                  <h4 className="font-bold text-xs uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" /> {day} ({daySlots.length})
                  </h4>
                  {daySlots.length === 0 ? (
                    <p className="text-[11px] text-slate-400 italic">No classes scheduled</p>
                  ) : daySlots.map((s) => (
                    <div key={s.id} className="p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs flex justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-900 dark:text-white">{s.subject_name}</p>
                        <p className="text-[11px] text-emerald-600 font-semibold">{s.start_time.slice(0, 5)} – {s.end_time.slice(0, 5)} • {s.classroom}</p>
                        <p className="text-[11px] text-slate-500">{s.batches?.name} • {s.users?.name}</p>
                      </div>
                      <button onClick={() => deleteSlot(s.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer self-start"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Holidays Card */}
      <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-4">
        <h3 className="text-lg font-bold text-slate-900 dark:text-white">Academic Holidays & Events</h3>
        <form onSubmit={addHoliday} className="grid sm:grid-cols-5 gap-3 p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl">
          <input required placeholder="Holiday Title *" value={holidayForm.title} onChange={(e) => setHolidayForm({ ...holidayForm, title: e.target.value })} className="sm:col-span-2 px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
          <input required type="date" value={holidayForm.holiday_date} onChange={(e) => setHolidayForm({ ...holidayForm, holiday_date: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
          <select value={holidayForm.type} onChange={(e) => setHolidayForm({ ...holidayForm, type: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs">
            <option value="Holiday">Holiday</option>
            <option value="Exam Break">Exam Break</option>
            <option value="Event">Event</option>
            <option value="Vacation">Vacation</option>
          </select>
          <button type="submit" className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer">Add</button>
        </form>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {holidays.length === 0 ? <p className="text-xs text-slate-400">No holidays added yet.</p> : holidays.map((h) => (
            <div key={h.id} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex justify-between items-center text-xs">
              <div>
                <p className="font-bold text-slate-900 dark:text-white">{h.title}</p>
                <p className="text-[11px] text-slate-500">{h.holiday_date} • {h.type}</p>
              </div>
              <button onClick={() => deleteHoliday(h.id)} className="text-rose-500 hover:text-rose-700 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
