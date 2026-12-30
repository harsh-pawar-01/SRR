import React, { useState, useEffect, useCallback } from 'react';
import {
  GraduationCap, LogOut, ShieldCheck, BarChart2, UserPlus, MessageSquare,
  CreditCard, Users, CalendarCheck, ClipboardList, CheckCircle2, AlertCircle,
  XCircle, Save, Send, Loader2, DollarSign
} from 'lucide-react';
import ThemeToggle from '../../components/ThemeToggle';
import NotificationBell from '../../components/NotificationBell';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import ReceptionOverviewTab from '../../components/reception/ReceptionOverviewTab';
import ReceptionEnquiriesTab from '../../components/reception/ReceptionEnquiriesTab';
import ReceptionFeesTab from '../../components/reception/ReceptionFeesTab';
import ReceptionStudentsTab from '../../components/reception/ReceptionStudentsTab';
import ReceptionDeskTab from '../../components/reception/ReceptionDeskTab';
import AbsentWhatsAppQueue from '../../components/AbsentWhatsAppQueue';
import StaffSalaryTab from '../../components/StaffSalaryTab';

const TABS = [
  { id: 'overview', label: 'Dashboard', icon: BarChart2 },
  { id: 'admission', label: 'New Admission', icon: UserPlus },
  { id: 'consultation', label: 'Enquiries', icon: MessageSquare },
  { id: 'fees', label: 'Fee Desk', icon: CreditCard },
  { id: 'students', label: 'Students & ID Cards', icon: Users },
  { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
  { id: 'desk', label: 'Visitors / Complaints', icon: ClipboardList },
  { id: 'salary', label: 'Salary & Slips', icon: DollarSign },
];

export default function ReceptionDashboard() {
  const { user, logout } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [toast, setToast] = useState(null);
  const [courses, setCourses] = useState([]);
  const [batches, setBatches] = useState([]);
  const [convertingLeadId, setConvertingLeadId] = useState(null);

  const [admissionForm, setAdmissionForm] = useState({
    name: '', mobileNo: '', parentName: '', parentMobNo: '', address: '',
    collegeName: '', classGrade: '11th', courseId: '', batchId: '',
    username: '', password: '', email: '', initialTotalFee: '85000', feeDueDate: '',
  });
  const [submitting, setSubmitting] = useState(false);

  // Attendance state
  const [attDate, setAttDate] = useState(new Date().toISOString().split('T')[0]);
  const [students, setStudents] = useState([]);
  const [attMap, setAttMap] = useState({});
  const [loadingAtt, setLoadingAtt] = useState(false);
  const [waQueue, setWaQueue] = useState(null);

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    setTimeout(() => setToast((p) => (p?.message === message ? null : p)), 5000);
  }, []);

  const loadMeta = useCallback(async () => {
    try {
      const [cRes, bRes] = await Promise.allSettled([
        api.get('/api/academics/courses'),
        api.get('/api/academics/batches'),
      ]);
      if (cRes.status === 'fulfilled' && cRes.value?.success) setCourses(cRes.value.data || []);
      if (bRes.status === 'fulfilled' && bRes.value?.success) setBatches(bRes.value.data || []);
    } catch {
      // ignore
    }
  }, []);

  const loadAttendance = useCallback(async () => {
    setLoadingAtt(true);
    try {
      const [sRes, aRes] = await Promise.all([
        api.get('/api/students?status=active&limit=200'),
        api.get(`/api/attendance?date=${attDate}`),
      ]);
      if (sRes.success) setStudents(sRes.data || []);
      const map = {};
      (aRes.data || []).forEach((r) => { map[r.student_id] = r.status; });
      setAttMap(map);
    } catch (err) {
      notify('error', err.message);
    } finally {
      setLoadingAtt(false);
    }
  }, [attDate, notify]);

  useEffect(() => { loadMeta(); }, [loadMeta]);
  useEffect(() => { if (activeTab === 'attendance') loadAttendance(); }, [activeTab, loadAttendance]);

  const handleConvert = (lead) => {
    setConvertingLeadId(lead.id);
    setAdmissionForm((f) => ({
      ...f,
      name: lead.student_name || '',
      parentName: lead.parent_name || '',
      mobileNo: lead.contact_number || '',
      parentMobNo: lead.contact_number || '',
      email: lead.email || '',
      address: lead.address || '',
      classGrade: lead.admission_year?.includes('12') ? '12th' : '11th',
    }));
    setActiveTab('admission');
  };

  const handleAdmissionSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.post('/api/students/admit', {
        ...admissionForm,
        initialTotalFee: admissionForm.initialTotalFee ? Number(admissionForm.initialTotalFee) : undefined,
        feeDueDate: admissionForm.feeDueDate || undefined,
      });
      if (res.success) {
        if (convertingLeadId) {
          await api.patch(`/api/consultations/${convertingLeadId}`, {
            status: 'Enrolled',
            converted_student_id: res.data?.id,
            follow_up_notes: `Converted to admission (${res.data?.student_code || res.data?.id})`,
          }).catch(() => {});
          setConvertingLeadId(null);
        }
        notify('success', res.message || 'Student admitted!');
        setAdmissionForm({
          name: '', mobileNo: '', parentName: '', parentMobNo: '', address: '',
          collegeName: '', classGrade: '11th', courseId: '', batchId: '',
          username: '', password: '', email: '', initialTotalFee: '85000', feeDueDate: '',
        });
        loadMeta();
      }
    } catch (err) {
      notify('error', err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const saveAttendance = async () => {
    if (students.length === 0) return;
    try {
      const list = students.map((s) => ({ studentId: s.id, status: attMap[s.id] || 'Present' }));
      const res = await api.post('/api/attendance', { date: attDate, attendanceList: list });
      if (res.success) {
        notify('success', res.message);
        const absents = students.filter((s) => (attMap[s.id] || 'Present') === 'Absent');
        setWaQueue({ date: attDate, absentStudents: absents });
      }
    } catch (err) {
      notify('error', err.message);
    }
  };

  const openWhatsAppQueue = () => {
    const absents = students.filter((s) => (attMap[s.id] || 'Present') === 'Absent');
    setWaQueue({ date: attDate, absentStudents: absents });
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans flex flex-col transition-colors duration-300">
      <nav className="sticky top-0 z-40 bg-white/95 dark:bg-slate-900/90 backdrop-blur-md border-b border-emerald-100 dark:border-slate-800 px-6 lg:px-16 py-3.5 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-emerald-600 rounded-xl text-white shadow-md shadow-emerald-500/20">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white block leading-none">
              SRR <span className="text-emerald-600 dark:text-emerald-400">RECEPTION DESK</span>
            </span>
            <span className="text-[10px] tracking-widest uppercase font-semibold text-slate-500 dark:text-slate-400">
              Admissions, Enquiries, Fees & Front Office
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <NotificationBell onNavigate={(tab) => TABS.some((t) => t.id === tab) && setActiveTab(tab)} />
          <ThemeToggle />
          <div className="hidden sm:flex items-center gap-2 bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-200 dark:border-emerald-800/60 px-3 py-1.5 rounded-xl text-xs font-bold text-emerald-800 dark:text-emerald-300">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> {user?.name || 'Reception'}
          </div>
          <button onClick={logout} className="px-4 py-2 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 text-rose-700 dark:text-rose-300 border border-rose-200 text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer">
            <LogOut className="w-3.5 h-3.5" /> Logout
          </button>
        </div>
      </nav>

      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex-1 space-y-5">
        {toast && (
          <div className={`p-3.5 rounded-2xl border flex items-center justify-between text-xs font-semibold ${toast.type === 'error' ? 'bg-rose-50 dark:bg-rose-950/70 border-rose-200 text-rose-800 dark:text-rose-200' : 'bg-emerald-50 dark:bg-emerald-950/70 border-emerald-200 text-emerald-800 dark:text-emerald-200'}`}>
            <span className="flex items-center gap-2">{toast.type === 'error' ? <AlertCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}{toast.message}</span>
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

        {activeTab === 'overview' && <ReceptionOverviewTab onNavigate={setActiveTab} notify={notify} />}
        {activeTab === 'consultation' && <ReceptionEnquiriesTab onConvertToAdmission={handleConvert} notify={notify} />}
        {activeTab === 'fees' && <ReceptionFeesTab notify={notify} />}
        {activeTab === 'students' && <ReceptionStudentsTab notify={notify} />}
        {activeTab === 'desk' && <ReceptionDeskTab notify={notify} />}
        {activeTab === 'salary' && <StaffSalaryTab user={user} notify={notify} />}

        {activeTab === 'admission' && (
          <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50 dark:bg-emerald-950 px-3 py-1 rounded-full">
                {convertingLeadId ? 'Converting Enquiry to Admission' : 'New Enrollment'}
              </span>
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-2">Student Admission Form</h2>
            </div>
            <form onSubmit={handleAdmissionSubmit} className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <input required placeholder="Student Full Name *" value={admissionForm.name} onChange={(e) => setAdmissionForm({ ...admissionForm, name: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
              <input required placeholder="Student Mobile *" value={admissionForm.mobileNo} onChange={(e) => setAdmissionForm({ ...admissionForm, mobileNo: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
              <input type="email" placeholder="Email (optional)" value={admissionForm.email} onChange={(e) => setAdmissionForm({ ...admissionForm, email: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
              <input required placeholder="Parent Name *" value={admissionForm.parentName} onChange={(e) => setAdmissionForm({ ...admissionForm, parentName: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
              <input required placeholder="Parent Mobile *" value={admissionForm.parentMobNo} onChange={(e) => setAdmissionForm({ ...admissionForm, parentMobNo: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
              <input required placeholder="College / School *" value={admissionForm.collegeName} onChange={(e) => setAdmissionForm({ ...admissionForm, collegeName: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
              <select value={admissionForm.classGrade} onChange={(e) => setAdmissionForm({ ...admissionForm, classGrade: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold">
                <option value="11th">11th Standard</option>
                <option value="12th">12th Standard</option>
              </select>
              <select value={admissionForm.courseId} onChange={(e) => setAdmissionForm({ ...admissionForm, courseId: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl">
                <option value="">Select Course</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select value={admissionForm.batchId} onChange={(e) => setAdmissionForm({ ...admissionForm, batchId: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl">
                <option value="">Select Batch (seats)</option>
                {batches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.available_seats} left)</option>)}
              </select>
              <input required placeholder="Residential Address *" value={admissionForm.address} onChange={(e) => setAdmissionForm({ ...admissionForm, address: e.target.value })} className="sm:col-span-2 lg:col-span-3 px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
              <input required placeholder="Portal Username *" value={admissionForm.username} onChange={(e) => setAdmissionForm({ ...admissionForm, username: e.target.value })} className="px-3 py-2.5 bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl" />
              <input required type="password" minLength={6} placeholder="Initial Password *" value={admissionForm.password} onChange={(e) => setAdmissionForm({ ...admissionForm, password: e.target.value })} className="px-3 py-2.5 bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl" />
              <input type="number" min="0" placeholder="Course Fee (₹)" value={admissionForm.initialTotalFee} onChange={(e) => setAdmissionForm({ ...admissionForm, initialTotalFee: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold" />
              <input type="date" value={admissionForm.feeDueDate} onChange={(e) => setAdmissionForm({ ...admissionForm, feeDueDate: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
              <div className="sm:col-span-2 flex justify-end gap-2">
                <button type="submit" disabled={submitting} className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Complete Admission
                </button>
              </div>
            </form>
          </div>
        )}

        {activeTab === 'attendance' && (
          <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold">Daily Attendance & Absent Alerts</h2>
              <div className="flex flex-wrap gap-2">
                <input type="date" value={attDate} onChange={(e) => setAttDate(e.target.value)} className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold" />
                <button onClick={saveAttendance} className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"><Save className="w-3.5 h-3.5" /> Save</button>
                <button onClick={openWhatsAppQueue} className="px-4 py-2 bg-green-600 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"><Send className="w-3.5 h-3.5" /> WhatsApp Alert Queue</button>
              </div>
            </div>
            {waQueue && (
              <AbsentWhatsAppQueue
                absentStudents={waQueue.absentStudents}
                date={waQueue.date}
                onClose={() => setWaQueue(null)}
              />
            )}
            {loadingAtt ? <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-emerald-600" /></div> :
              students.map((s) => {
                const st = attMap[s.id] || 'Present';
                return (
                  <div key={s.id} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs">
                    <div><strong>{s.users?.name}</strong> <span className="text-slate-400">({s.student_code || s.class_grade})</span></div>
                    <div className="flex gap-1.5">
                      {['Present', 'Absent', 'Leave'].map((opt) => (
                        <button key={opt} onClick={() => setAttMap((p) => ({ ...p, [s.id]: opt }))} className={`px-3 py-1 rounded-lg font-bold cursor-pointer ${st === opt ? (opt === 'Present' ? 'bg-emerald-600 text-white' : opt === 'Absent' ? 'bg-rose-600 text-white' : 'bg-blue-600 text-white') : 'bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600'}`}>{opt}</button>
                      ))}
                    </div>
                  </div>
                );
              })}
          </div>
        )}
      </div>
    </div>
  );
}
