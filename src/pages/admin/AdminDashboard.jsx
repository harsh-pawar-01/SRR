import React, { useState, useCallback } from 'react';
import {
  GraduationCap, LogOut, ShieldCheck, BarChart2, Users, BookOpen,
  CalendarCheck, Award, Calendar, Megaphone, CreditCard, Settings,
  Key, CheckCircle2, AlertCircle, XCircle
} from 'lucide-react';
import ThemeToggle from '../../components/ThemeToggle';
import NotificationBell from '../../components/NotificationBell';
import { useAuth } from '../../context/AuthContext';
import AdminOverviewTab from '../../components/admin/AdminOverviewTab';
import AdminStudentsTab from '../../components/admin/AdminStudentsTab';
import AdminAcademicsTab from '../../components/admin/AdminAcademicsTab';
import AdminAttendanceTab from '../../components/admin/AdminAttendanceTab';
import AdminExamsTab from '../../components/admin/AdminExamsTab';
import AdminTimetableTab from '../../components/admin/AdminTimetableTab';
import AdminNoticesTab from '../../components/admin/AdminNoticesTab';
import AdminAccountsTab from '../../components/admin/AdminAccountsTab';
import AdminFeesTab from '../../components/admin/AdminFeesTab';
import AdminSettingsTab from '../../components/admin/AdminSettingsTab';

const TABS = [
  { id: 'overview', label: 'Overview & Reports', icon: BarChart2 },
  { id: 'students', label: 'Students', icon: Users },
  { id: 'academics', label: 'Courses & Batches', icon: BookOpen },
  { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
  { id: 'exams', label: 'Exams & Grades', icon: Award },
  { id: 'timetable', label: 'Timetable', icon: Calendar },
  { id: 'notices', label: 'Notices', icon: Megaphone },
  { id: 'fees', label: 'Fees & Finance', icon: CreditCard },
  { id: 'accounts', label: 'Accounts & Logs', icon: Key },
  { id: 'settings', label: 'Settings & CMS', icon: Settings },
];

export default function AdminDashboard() {
  const { user, logout } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [toast, setToast] = useState(null);

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 5000);
  }, []);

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
              SRR <span className="text-emerald-600 dark:text-emerald-400">ADMIN CONTROL</span>
            </span>
            <span className="text-[10px] tracking-widest uppercase font-semibold text-slate-500 dark:text-slate-400">
              Master Institutional & Academic Administration
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <NotificationBell onNavigate={setActiveTab} />
          <ThemeToggle />
          <div className="hidden sm:flex items-center gap-2 bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-200 dark:border-emerald-800/60 px-3 py-1.5 rounded-xl text-xs font-bold text-emerald-800 dark:text-emerald-300">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            {user?.name || 'Administrator'}
          </div>
          <button
            onClick={logout}
            className="px-4 py-2 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 text-xs font-semibold rounded-xl transition flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> Logout
          </button>
        </div>
      </nav>

      {/* Main Content */}
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex-1 space-y-5">
        {toast && (
          <div
            className={`p-3.5 rounded-2xl border flex items-center justify-between text-xs font-semibold ${
              toast.type === 'error'
                ? 'bg-rose-50 dark:bg-rose-950/70 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                : 'bg-emerald-50 dark:bg-emerald-950/70 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
            }`}
          >
            <span className="flex items-center gap-2">
              {toast.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
              {toast.message}
            </span>
            <button onClick={() => setToast(null)} className="cursor-pointer opacity-70 hover:opacity-100">
              <XCircle className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-emerald-200 dark:border-slate-800 pb-3">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  active
                    ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-50 dark:hover:bg-slate-800 hover:text-emerald-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Active Module */}
        {activeTab === 'overview' && <AdminOverviewTab user={user} onNavigate={setActiveTab} notify={notify} />}
        {activeTab === 'students' && <AdminStudentsTab notify={notify} />}
        {activeTab === 'academics' && <AdminAcademicsTab notify={notify} />}
        {activeTab === 'attendance' && <AdminAttendanceTab notify={notify} />}
        {activeTab === 'exams' && <AdminExamsTab notify={notify} />}
        {activeTab === 'timetable' && <AdminTimetableTab notify={notify} />}
        {activeTab === 'notices' && <AdminNoticesTab notify={notify} />}
        {activeTab === 'fees' && <AdminFeesTab notify={notify} />}
        {activeTab === 'accounts' && <AdminAccountsTab notify={notify} />}
        {activeTab === 'settings' && <AdminSettingsTab notify={notify} />}
      </div>
    </div>
  );
}
