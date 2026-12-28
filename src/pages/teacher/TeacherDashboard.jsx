import React, { useState, useEffect, useCallback } from 'react';
import {
  GraduationCap, LogOut, Users, CalendarCheck, FileText, ClipboardList,
  Award, Calendar, Megaphone, BookOpen, User, PlusCircle, Trash2,
  CheckCircle2, AlertCircle, XCircle, Loader2
} from 'lucide-react';
import ThemeToggle from '../../components/ThemeToggle';
import NotificationBell from '../../components/NotificationBell';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import { ConfirmModal } from '../../components/ConfirmModal';
import TeacherBatchesTab from '../../components/teacher/TeacherBatchesTab';
import TeacherAttendanceTab from '../../components/teacher/TeacherAttendanceTab';
import TeacherMaterialsTab from '../../components/teacher/TeacherMaterialsTab';
import TeacherHomeworkTab from '../../components/teacher/TeacherHomeworkTab';
import TeacherExamsTab from '../../components/teacher/TeacherExamsTab';
import TeacherTimetableTab from '../../components/teacher/TeacherTimetableTab';
import TeacherCommsTab from '../../components/teacher/TeacherCommsTab';
import TeacherProfileTab from '../../components/teacher/TeacherProfileTab';

const TABS = [
  { id: 'batches', label: 'Batches & Students', icon: Users },
  { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
  { id: 'materials', label: 'Study Materials', icon: FileText },
  { id: 'homework', label: 'Homework', icon: ClipboardList },
  { id: 'exams', label: 'Tests & Marks', icon: Award },
  { id: 'timetable', label: 'Timetable', icon: Calendar },
  { id: 'syllabus', label: 'Syllabus', icon: BookOpen },
  { id: 'notices', label: 'Notices / HR', icon: Megaphone },
  { id: 'profile', label: 'Profile & Password', icon: User },
];

export default function TeacherDashboard({ fixedSubject = 'Physics' }) {
  const { user, logout, updateAuthUser } = useAuth();
  const activeSubject = user?.role === 'teacher' && user?.subject ? user.subject : fixedSubject;

  const [activeTab, setActiveTab] = useState('batches');
  const [commsSection, setCommsSection] = useState('notices');
  const [toast, setToast] = useState(null);

  // Live Syllabus Tracker State (reusing working /api/syllabus backend)
  const [syllabusGrade, setSyllabusGrade] = useState('11th');
  const [chapters, setChapters] = useState([]);
  const [newChapter, setNewChapter] = useState('');
  const [loadingSyllabus, setLoadingSyllabus] = useState(false);
  const [confirmDelChapter, setConfirmDelChapter] = useState(null);

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    setTimeout(() => setToast((p) => (p?.message === message ? null : p)), 5000);
  }, []);

  const loadSyllabus = useCallback(async () => {
    setLoadingSyllabus(true);
    try {
      const res = await api.get(`/api/syllabus/${syllabusGrade}?subject=${encodeURIComponent(activeSubject)}`);
      if (res.success) setChapters(res.data || []);
    } catch (err) {
      notify('error', err.message);
    } finally {
      setLoadingSyllabus(false);
    }
  }, [syllabusGrade, activeSubject, notify]);

  useEffect(() => {
    if (activeTab === 'syllabus') loadSyllabus();
  }, [activeTab, loadSyllabus]);

  const addChapter = async (e) => {
    e.preventDefault();
    if (!newChapter.trim()) return;
    try {
      const res = await api.post('/api/syllabus', {
        classGrade: syllabusGrade,
        subject: activeSubject,
        chapterName: newChapter.trim(),
      });
      if (res.success) {
        setNewChapter('');
        notify('success', `Chapter added to ${syllabusGrade} ${activeSubject}.`);
        loadSyllabus();
      }
    } catch (err) {
      notify('error', err.message);
    }
  };

  const deleteChapter = async (ch) => {
    try {
      await api.delete(`/api/syllabus/${ch.id}`);
      notify('success', 'Chapter removed.');
      setConfirmDelChapter(null);
      loadSyllabus();
    } catch (err) {
      notify('error', err.message);
    }
  };

  const handleBellNavigate = (tab) => {
    if (tab === 'leaves' || tab === 'salary' || tab === 'notices') {
      setCommsSection(tab);
      setActiveTab('notices');
    } else if (TABS.some((t) => t.id === tab)) {
      setActiveTab(tab);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans flex flex-col transition-colors duration-300">
      {/* Top Navbar */}
      <nav className="sticky top-0 z-40 bg-white/95 dark:bg-slate-900/90 backdrop-blur-md border-b border-emerald-100 dark:border-slate-800 px-6 lg:px-16 py-3.5 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-emerald-600 rounded-xl text-white shadow-md shadow-emerald-500/20">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white block leading-none">
              SRR <span className="text-emerald-600 dark:text-emerald-400">{activeSubject.toUpperCase()} FACULTY</span>
            </span>
            <span className="text-[10px] tracking-widest uppercase font-semibold text-slate-500 dark:text-slate-400">
              Department of {activeSubject}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <NotificationBell onNavigate={handleBellNavigate} />
          <ThemeToggle />
          <div className="hidden sm:flex items-center gap-2 bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-200 dark:border-emerald-800/60 px-3 py-1.5 rounded-xl text-xs font-bold text-emerald-800 dark:text-emerald-300">
            <User className="w-3.5 h-3.5 text-emerald-600" />
            {user?.name || 'Faculty'}
          </div>
          <button
            onClick={logout}
            className="px-4 py-2 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 text-xs font-semibold rounded-xl transition flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> Logout
          </button>
        </div>
      </nav>

      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex-1 space-y-5">
        {toast && (
          <div className={`p-3.5 rounded-2xl border flex items-center justify-between text-xs font-semibold ${toast.type === 'error' ? 'bg-rose-50 dark:bg-rose-950/70 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200' : 'bg-emerald-50 dark:bg-emerald-950/70 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'}`}>
            <span className="flex items-center gap-2">
              {toast.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
              {toast.message}
            </span>
            <button onClick={() => setToast(null)} className="cursor-pointer"><XCircle className="w-4 h-4" /></button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 border-b border-emerald-200 dark:border-slate-800 pb-3">
          {TABS.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  activeTab === t.id
                    ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-50 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {t.label}
              </button>
            );
          })}
        </div>

        {activeTab === 'batches' && <TeacherBatchesTab activeSubject={activeSubject} notify={notify} />}
        {activeTab === 'attendance' && <TeacherAttendanceTab notify={notify} />}
        {activeTab === 'materials' && <TeacherMaterialsTab activeSubject={activeSubject} notify={notify} />}
        {activeTab === 'homework' && <TeacherHomeworkTab activeSubject={activeSubject} notify={notify} />}
        {activeTab === 'exams' && <TeacherExamsTab activeSubject={activeSubject} notify={notify} />}
        {activeTab === 'timetable' && <TeacherTimetableTab />}
        {activeTab === 'notices' && <TeacherCommsTab initialSection={commsSection} user={user} notify={notify} />}
        {activeTab === 'profile' && <TeacherProfileTab user={user} onProfileUpdated={updateAuthUser} notify={notify} />}

        {activeTab === 'syllabus' && (
          <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50 dark:bg-emerald-950 px-3 py-1 rounded-full">Syllabus Tracker • {activeSubject}</span>
                <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-2">Completed Chapters</h2>
              </div>
              <div className="flex gap-2">
                {['11th', '12th'].map((g) => (
                  <button key={g} onClick={() => setSyllabusGrade(g)} className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${syllabusGrade === g ? 'bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}>{g} Standard</button>
                ))}
              </div>
            </div>
            <form onSubmit={addChapter} className="flex gap-2">
              <input required placeholder={`Add completed ${syllabusGrade} ${activeSubject} chapter...`} value={newChapter} onChange={(e) => setNewChapter(e.target.value)} className="flex-1 px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
              <button type="submit" className="px-5 py-2.5 bg-emerald-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"><PlusCircle className="w-4 h-4" /> Add</button>
            </form>
            {loadingSyllabus ? <div className="py-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-emerald-600" /></div> :
              chapters.length === 0 ? <p className="text-sm text-slate-400 text-center py-6">No completed chapters recorded yet.</p> : (
                <div className="space-y-2">
                  {chapters.map((ch, idx) => (
                    <div key={ch.id} className="p-3.5 rounded-2xl bg-emerald-50/40 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between text-xs">
                      <span className="font-semibold"><span className="text-slate-400 mr-2">#{idx + 1}</span>{ch.chapter_name}</span>
                      <button onClick={() => setConfirmDelChapter(ch)} className="text-rose-500 hover:text-rose-700 cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  ))}
                </div>
              )}
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(confirmDelChapter)}
        title="Remove Chapter"
        message={`Remove "${confirmDelChapter?.chapter_name}" from ${syllabusGrade} ${activeSubject} syllabus?`}
        confirmText="Remove"
        onConfirm={() => deleteChapter(confirmDelChapter)}
        onCancel={() => setConfirmDelChapter(null)}
      />
    </div>
  );
}
