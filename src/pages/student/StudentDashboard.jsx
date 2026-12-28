import React, { useState, useEffect, useCallback } from 'react';
import {
  GraduationCap, LogOut, BarChart2, BookOpen, Calendar, FileText,
  ClipboardList, Award, CreditCard, MessageSquare, User,
  CheckCircle, XCircle, AlertCircle, Loader2
} from 'lucide-react';
import ThemeToggle from '../../components/ThemeToggle';
import NotificationBell from '../../components/NotificationBell';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import StudentAcademicsTab from '../../components/student/StudentAcademicsTab';
import TeacherTimetableTab from '../../components/teacher/TeacherTimetableTab';
import StudentMaterialsTab from '../../components/student/StudentMaterialsTab';
import StudentHomeworkTab from '../../components/student/StudentHomeworkTab';
import StudentExamsTab from '../../components/student/StudentExamsTab';
import StudentFeesTab from '../../components/student/StudentFeesTab';
import StudentConnectTab from '../../components/student/StudentConnectTab';
import StudentProfileTab from '../../components/student/StudentProfileTab';

const TABS = [
  { id: 'overview', label: 'Overview', icon: BarChart2 },
  { id: 'courses', label: 'Courses & Teachers', icon: BookOpen },
  { id: 'timetable', label: 'Timetable', icon: Calendar },
  { id: 'materials', label: 'Study Materials', icon: FileText },
  { id: 'homework', label: 'Homework', icon: ClipboardList },
  { id: 'marks', label: 'Exams & Report Card', icon: Award },
  { id: 'fees', label: 'Fees & Receipts', icon: CreditCard },
  { id: 'connect', label: 'Connect & Leave', icon: MessageSquare },
  { id: 'profile', label: 'Profile & Password', icon: User },
];

export default function StudentDashboard() {
  const { user, logout, updateAuthUser } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [toast, setToast] = useState(null);

  const [loading, setLoading] = useState(true);
  const [studentRecord, setStudentRecord] = useState(null);
  const [attendance, setAttendance] = useState([]);
  const [marks, setMarks] = useState([]);
  const [fees, setFees] = useState([]);
  const [remarks, setRemarks] = useState([]);

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    setTimeout(() => setToast((p) => (p?.message === message ? null : p)), 5000);
  }, []);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    try {
      const [stRes, attRes, mkRes, feeRes, rmRes] = await Promise.allSettled([
        api.get('/api/students/me'),
        api.get('/api/attendance'),
        api.get('/api/marks'),
        api.get('/api/fees'),
        api.get('/api/remarks'),
      ]);
      if (stRes.status === 'fulfilled' && stRes.value?.success) setStudentRecord(stRes.value.data);
      if (attRes.status === 'fulfilled' && attRes.value?.success) setAttendance(attRes.value.data || []);
      if (mkRes.status === 'fulfilled' && mkRes.value?.success) setMarks(mkRes.value.data || []);
      if (feeRes.status === 'fulfilled' && feeRes.value?.success) setFees(feeRes.value.data || []);
      if (rmRes.status === 'fulfilled' && rmRes.value?.success) setRemarks(rmRes.value.data || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchOverview(); }, [fetchOverview]);

  const presentDays = attendance.filter((a) => a.status === 'Present').length;
  const attPct = attendance.length > 0 ? Math.round((presentDays / attendance.length) * 1000) / 10 : 100;
  const avgScore = marks.length > 0
    ? Math.round((marks.reduce((s, m) => s + (Number(m.total_marks) > 0 ? (Number(m.marks_obtained) / Number(m.total_marks)) * 100 : 0), 0) / marks.length) * 10) / 10
    : 0;
  const pendingFee = fees.reduce((s, f) => s + Number(f.balance_due ?? Math.max(0, Number(f.total_amount) - Number(f.paid_amount))), 0);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans flex flex-col transition-colors duration-300">
      <nav className="sticky top-0 z-40 bg-white/95 dark:bg-slate-900/90 backdrop-blur-md border-b border-emerald-100 dark:border-slate-800 px-6 lg:px-16 py-3.5 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-emerald-600 rounded-xl text-white shadow-md shadow-emerald-500/20">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white block leading-none">
              SRR <span className="text-emerald-600 dark:text-emerald-400">STUDENT PORTAL</span>
            </span>
            <span className="text-[10px] tracking-widest uppercase font-semibold text-slate-500 dark:text-slate-400">
              {studentRecord?.student_code || user?.username} • {studentRecord?.class_grade || ''} Standard
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <NotificationBell onNavigate={(tab) => TABS.some((t) => t.id === tab) && setActiveTab(tab)} />
          <ThemeToggle />
          <div className="hidden sm:flex items-center gap-2 bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-200 dark:border-emerald-800/60 px-3 py-1.5 rounded-xl text-xs font-bold text-emerald-800 dark:text-emerald-300">
            <User className="w-3.5 h-3.5 text-emerald-600" /> {studentRecord?.users?.name || user?.name}
          </div>
          <button onClick={logout} className="px-4 py-2 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 text-xs font-semibold rounded-xl transition flex items-center gap-1.5 cursor-pointer">
            <LogOut className="w-3.5 h-3.5" /> Logout
          </button>
        </div>
      </nav>

      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex-1 space-y-5">
        {toast && (
          <div className={`p-3.5 rounded-2xl border flex items-center justify-between text-xs font-semibold ${toast.type === 'error' ? 'bg-rose-50 dark:bg-rose-950/70 border-rose-200 text-rose-800 dark:text-rose-200' : 'bg-emerald-50 dark:bg-emerald-950/70 border-emerald-200 text-emerald-800 dark:text-emerald-200'}`}>
            <span className="flex items-center gap-2">{toast.type === 'error' ? <AlertCircle className="w-4 h-4" /> : <CheckCircle className="w-4 h-4" />}{toast.message}</span>
            <button onClick={() => setToast(null)} className="cursor-pointer"><XCircle className="w-4 h-4" /></button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 border-b border-emerald-200 dark:border-slate-800 pb-3">
          {TABS.map((t) => {
            const Icon = t.icon;
            return (
              <button key={t.id} onClick={() => setActiveTab(t.id)} className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${activeTab === t.id ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-50 dark:hover:bg-slate-800'}`}>
                <Icon className="w-3.5 h-3.5" /> {t.label}
              </button>
            );
          })}
        </div>

        {activeTab === 'overview' && (
          loading ? <div className="p-10 bg-white dark:bg-slate-900 rounded-3xl flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-emerald-600" /></div> : (
            <div className="space-y-6">
              <div className="bg-gradient-to-r from-emerald-600 to-emerald-800 text-white rounded-3xl p-8 shadow-sm">
                <span className="bg-emerald-500/40 border border-emerald-400/40 text-emerald-100 text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wider inline-block mb-3">
                  {studentRecord?.batches?.name || `${studentRecord?.class_grade || ''} Standard`}
                </span>
                <h1 className="text-2xl sm:text-3xl font-black">Namaskar, {studentRecord?.users?.name || user?.name}!</h1>
                <p className="text-emerald-100 text-sm mt-2 max-w-xl">Track your courses, timetable, homework, exam results, study materials, and fee receipts in one place.</p>
              </div>

              <div className="grid sm:grid-cols-3 gap-5">
                <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-2xl p-6 shadow-sm"><span className="text-xs font-bold text-slate-400 uppercase">Overall Attendance</span><span className="text-3xl font-black text-emerald-600 mt-2 block">{attPct}%</span><span className="text-[11px] text-slate-500">{presentDays}/{attendance.length} days recorded</span></div>
                <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-2xl p-6 shadow-sm"><span className="text-xs font-bold text-slate-400 uppercase">Published Test Avg</span><span className="text-3xl font-black text-emerald-600 mt-2 block">{avgScore}%</span><span className="text-[11px] text-slate-500">Across {marks.length} published tests</span></div>
                <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-2xl p-6 shadow-sm"><span className="text-xs font-bold text-slate-400 uppercase">Pending Fee Dues</span><span className={`text-3xl font-black mt-2 block ${pendingFee > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>₹{pendingFee.toLocaleString()}</span><button onClick={() => setActiveTab('fees')} className="text-[11px] text-emerald-600 font-bold hover:underline cursor-pointer">View Fees &rarr;</button></div>
              </div>

              {/* Recent Attendance */}
              <div className="grid lg:grid-cols-2 gap-6">
                <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-3">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500">Recent Attendance</h3>
                  {attendance.length === 0 ? <p className="text-xs text-slate-400">No attendance logged yet.</p> : attendance.slice(0, 8).map((a) => (
                    <div key={a.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 flex items-center justify-between text-xs">
                      <span className="font-semibold">{a.date}</span>
                      <span className={`font-bold ${a.status === 'Present' ? 'text-emerald-600' : a.status === 'Leave' ? 'text-blue-600' : 'text-rose-600'}`}>{a.status}</span>
                    </div>
                  ))}
                </div>

                <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-3">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500">Faculty Remarks</h3>
                  {remarks.length === 0 ? <p className="text-xs text-slate-400">No faculty remarks posted yet.</p> : remarks.slice(0, 6).map((r) => (
                    <div key={r.id} className="p-3 rounded-xl bg-emerald-50/40 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 text-xs">
                      <p className="font-bold text-emerald-700 dark:text-emerald-300">{r.subject_name} — {r.teacher_name}</p>
                      <p className="text-slate-600 dark:text-slate-300 mt-0.5">{r.remark}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )
        )}

        {activeTab === 'courses' && <StudentAcademicsTab notify={notify} />}
        {activeTab === 'timetable' && <TeacherTimetableTab />}
        {activeTab === 'materials' && <StudentMaterialsTab notify={notify} />}
        {activeTab === 'homework' && <StudentHomeworkTab notify={notify} />}
        {activeTab === 'marks' && <StudentExamsTab notify={notify} />}
        {activeTab === 'fees' && <StudentFeesTab user={user} notify={notify} />}
        {activeTab === 'connect' && <StudentConnectTab notify={notify} />}
        {activeTab === 'profile' && <StudentProfileTab user={user} studentRecord={studentRecord} onProfileUpdated={(u) => { updateAuthUser(u); fetchOverview(); }} notify={notify} />}
      </div>
    </div>
  );
}
