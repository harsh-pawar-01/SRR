import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Users, Shield, Key, CheckCircle2, XCircle, Activity, CalendarCheck,
  DollarSign, Loader2, X, FileText, FileSpreadsheet, Plus, Search, AlertTriangle, Lock
} from 'lucide-react';
import { api } from '../../api/client';
import { StatusBadge } from '../ConfirmModal';
import { exportToExcel, exportTableToPDF } from '../../utils/exportUtils';

const PERM_LABELS = {
  can_admit_students: 'Admit New Students',
  can_edit_students: 'Edit Student Profiles & Docs',
  can_archive_students: 'Archive Students / 12th Batch',
  can_promote_students: 'Promote 11th to 12th',
  can_collect_fees: 'Collect Cash/UPI Fees',
  can_create_fees: 'Create Fee Ledgers & Installments',
  can_mark_attendance: 'Mark Student Attendance',
  can_enter_marks: 'Enter / Delete Test Marks',
  can_manage_enquiries: 'Manage Enquiries & Follow-ups',
  can_view_reports: 'View Office & Fee Reports',
  can_manage_visitors: 'Visitor Register',
  can_manage_complaints: 'Complaint Tracking',
};

export default function AdminAccountsTab({ notify }) {
  const [subTab, setSubTab] = useState('users');
  const [users, setUsers] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [roleFilter, setRoleFilter] = useState('staff');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingUser, setSavingUser] = useState(false);
  const [formError, setFormError] = useState('');
  const [payrollError, setPayrollError] = useState('');
  const formRef = useRef(null);

  const emptyUserForm = {
    name: '', username: '', password: '', role: 'teacher', subject: 'Physics',
    phone: '', email: '', qualification: '', address: '', shift: '',
    monthly_salary: '0', default_allowances: '0', default_deductions: '0',
  };
  const [userForm, setUserForm] = useState(emptyUserForm);
  const [editUserId, setEditUserId] = useState(null);
  const [permModal, setPermModal] = useState(null);
  const [permDraft, setPermDraft] = useState({});
  const [pwModal, setPwModal] = useState(null);
  const [newPassword, setNewPassword] = useState('');

  // Leaves (DB-backed)
  const [leaves, setLeaves] = useState([]);
  const [leaveRemark, setLeaveRemark] = useState({});

  // Payroll (DB-backed)
  const [payrollMonth, setPayrollMonth] = useState(() => {
    const d = new Date();
    return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  });
  const [payroll, setPayroll] = useState([]);
  const [staffForPayroll, setStaffForPayroll] = useState([]);
  const [editPayrollModal, setEditPayrollModal] = useState(null);
  const [editPayrollForm, setEditPayrollForm] = useState({ basic_salary: 0, allowances: 0, deductions: 0, notes: '' });
  const [creditModal, setCreditModal] = useState(null);
  const [creditForm, setCreditForm] = useState({
    paid_date: new Date().toISOString().split('T')[0],
    payment_method: 'Bank Transfer',
    reference_id: '',
    notes: '',
  });

  // Activity Logs
  const [logs, setLogs] = useState([]);
  const [logSearch, setLogSearch] = useState('');

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('role', roleFilter === 'teacher' || roleFilter === 'reception' ? roleFilter : 'staff');
      if (search.trim()) params.set('search', search.trim());
      const [uRes, sRes] = await Promise.allSettled([
        api.get(`/api/users?${params.toString()}`),
        api.get('/api/academics/subjects'),
      ]);
      if (uRes.status === 'fulfilled' && uRes.value?.success) {
        setUsers((uRes.value.data || []).filter((u) => u.role === 'teacher' || u.role === 'reception'));
        setFormError('');
      } else if (uRes.status === 'rejected') {
        const msg = uRes.reason?.message || 'Failed to load staff accounts';
        setFormError(msg);
        notify?.('error', msg);
      }
      if (sRes.status === 'fulfilled' && sRes.value?.success) setSubjects(sRes.value.data || []);
    } catch (err) {
      setFormError(err.message);
      notify?.('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [roleFilter, search, notify]);

  const loadLeaves = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/staff/leaves');
      if (res.success) setLeaves(res.data || []);
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  const loadPayroll = useCallback(async () => {
    setLoading(true);
    setPayrollError('');
    try {
      const [pRes, uRes] = await Promise.allSettled([
        api.get(`/api/staff/payroll?month_year=${encodeURIComponent(payrollMonth)}`),
        api.get('/api/users?role=staff&is_active=true'),
      ]);
      if (pRes.status === 'fulfilled' && pRes.value?.success) {
        setPayroll((pRes.value.data || []).filter((p) => p.users?.role === 'teacher' || p.users?.role === 'reception'));
      } else if (pRes.status === 'rejected') {
        const msg = pRes.reason?.message || 'Failed to load payroll';
        setPayrollError(msg);
        notify?.('error', msg);
      }
      if (uRes.status === 'fulfilled' && uRes.value?.success) {
        setStaffForPayroll((uRes.value.data || []).filter((u) => u.role === 'teacher' || u.role === 'reception'));
      } else if (uRes.status === 'rejected') {
        const msg = uRes.reason?.message || 'Failed to load staff salary status';
        setPayrollError((prev) => prev || msg);
        notify?.('error', msg);
      }
    } catch (err) {
      setPayrollError(err.message);
      notify?.('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [payrollMonth, notify]);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: '200' });
      if (logSearch.trim()) params.set('search', logSearch.trim());
      const res = await api.get(`/api/admin/activity-logs?${params.toString()}`);
      if (res.success) setLogs(res.data || []);
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [logSearch, notify]);

  useEffect(() => {
    if (subTab === 'users') loadUsers();
    else if (subTab === 'leaves') loadLeaves();
    else if (subTab === 'payroll') loadPayroll();
    else if (subTab === 'logs') loadLogs();
  }, [subTab, loadUsers, loadLeaves, loadPayroll, loadLogs]);

  const saveUser = async (e) => {
    e.preventDefault();
    setFormError('');
    setSavingUser(true);
    try {
      const isStaff = userForm.role === 'teacher' || userForm.role === 'reception';
      const commonPayload = {
        name: userForm.name.trim(),
        phone: userForm.phone.trim(),
        email: userForm.email.trim() || null,
        qualification: userForm.role === 'teacher' ? (userForm.qualification.trim() || null) : null,
        shift: userForm.role === 'reception' ? (userForm.shift.trim() || null) : null,
        address: userForm.address.trim() || null,
      };
      if (userForm.role === 'teacher') {
        commonPayload.subject = userForm.subject.trim();
      } else {
        commonPayload.subject = null;
      }
      if (isStaff) {
        commonPayload.monthly_salary = Math.max(0, Number(userForm.monthly_salary) || 0);
        commonPayload.default_allowances = Math.max(0, Number(userForm.default_allowances) || 0);
        commonPayload.default_deductions = Math.max(0, Number(userForm.default_deductions) || 0);
      }

      if (editUserId) {
        const payload = { ...commonPayload, sync_month_year: payrollMonth };
        if (userForm.password) payload.password = userForm.password;
        const res = await api.patch(`/api/users/${editUserId}`, payload);
        if (res.success) {
          notify?.('success', res.message || 'User updated.');
          setEditUserId(null);
          setUserForm(emptyUserForm);
          await Promise.all([loadUsers(), loadPayroll()]);
        }
      } else {
        const payload = {
          ...commonPayload,
          username: userForm.username.trim(),
          password: userForm.password,
          role: userForm.role,
        };
        const res = await api.post('/api/users', payload);
        if (res.success) {
          notify?.('success', res.message);
          setUserForm(emptyUserForm);
          await loadUsers();
        }
      }
    } catch (err) {
      const msg = err.message || 'Failed to save staff account.';
      setFormError(msg);
      notify?.('error', msg);
    } finally {
      setSavingUser(false);
    }
  };

  const toggleActive = async (u) => {
    try {
      const res = await api.patch(`/api/users/${u.id}`, { is_active: !u.is_active });
      if (res.success) {
        notify?.('success', `Account ${u.is_active ? 'deactivated' : 'activated'}.`);
        loadUsers();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const savePermissions = async () => {
    if (!permModal) return;
    try {
      const res = await api.patch(`/api/users/${permModal.id}`, { permissions: permDraft });
      if (res.success) {
        notify?.('success', 'Receptionist permissions updated.');
        setPermModal(null);
        loadUsers();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const savePassword = async (e) => {
    e.preventDefault();
    if (!pwModal || newPassword.length < 6) {
      notify?.('error', 'Password must be at least 6 characters.');
      return;
    }
    try {
      const res = await api.patch(`/api/users/${pwModal.id}`, { password: newPassword });
      if (res.success) {
        notify?.('success', `Password reset for ${pwModal.name}.`);
        setPwModal(null);
        setNewPassword('');
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const reviewLeave = async (id, status) => {
    try {
      const res = await api.patch(`/api/staff/leaves/${id}`, { status, admin_remark: leaveRemark[id] || '' });
      if (res.success) {
        notify?.('success', res.message);
        loadLeaves();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const generatePayroll = async () => {
    setPayrollError('');
    try {
      const res = await api.post('/api/staff/payroll/generate', { month_year: payrollMonth });
      if (res.success) {
        notify?.('success', res.message);
        loadPayroll();
      }
    } catch (err) {
      setPayrollError(err.message);
      notify?.('error', err.message);
    }
  };

  const savePayrollAmounts = async (e) => {
    e.preventDefault();
    if (!editPayrollModal) return;
    setPayrollError('');
    try {
      const res = await api.post('/api/staff/payroll', {
        user_id: editPayrollModal.user_id,
        month_year: editPayrollModal.month_year,
        basic_salary: Number(editPayrollForm.basic_salary || 0),
        allowances: Number(editPayrollForm.allowances || 0),
        deductions: Number(editPayrollForm.deductions || 0),
        status: 'Pending',
        notes: editPayrollForm.notes || null,
      });
      if (res.success) {
        notify?.('success', res.message);
        setEditPayrollModal(null);
        loadPayroll();
      }
    } catch (err) {
      setPayrollError(err.message);
      notify?.('error', err.message);
    }
  };

  const confirmMarkCredited = async (e) => {
    e.preventDefault();
    if (!creditModal) return;
    setPayrollError('');
    if (!creditForm.reference_id.trim()) {
      const msg = 'Payment reference / UTR is required.';
      setPayrollError(msg);
      notify?.('error', msg);
      return;
    }
    try {
      const res = await api.post('/api/staff/payroll', {
        user_id: creditModal.user_id,
        month_year: creditModal.month_year,
        basic_salary: Number(creditModal.basic_salary || 0),
        allowances: Number(creditModal.allowances || 0),
        deductions: Number(creditModal.deductions || 0),
        status: 'Credited',
        paid_date: creditForm.paid_date,
        payment_method: creditForm.payment_method,
        reference_id: creditForm.reference_id.trim(),
        notes: creditForm.notes || null,
      });
      if (res.success) {
        notify?.('success', res.message);
        setCreditModal(null);
        loadPayroll();
      }
    } catch (err) {
      setPayrollError(err.message);
      notify?.('error', err.message);
    }
  };

  const exportPayroll = (format) => {
    if (format === 'excel') {
      exportToExcel(`payroll-${payrollMonth}.xlsx`, 'Payroll', payroll.map((p) => ({
        Name: p.users?.name, Role: p.users?.role, Month: p.month_year,
        Basic: p.basic_salary, Allowances: p.allowances, Deductions: p.deductions, Net: p.net_salary,
        Status: p.status, PaidDate: p.paid_date || '-', Method: p.payment_method || '-', Reference: p.reference_id || '-',
      })));
    } else {
      exportTableToPDF(`payroll-${payrollMonth}.pdf`, `Staff Payroll — ${payrollMonth}`, `Records: ${payroll.length}`,
        ['Name', 'Role', 'Basic', 'Allow.', 'Ded.', 'Net Salary', 'Status', 'Method / Ref'],
        payroll.map((p) => [
          p.users?.name || '-', p.users?.role || '-', String(p.basic_salary), String(p.allowances),
          String(p.deductions), String(p.net_salary), p.status,
          p.status === 'Credited' ? `${p.payment_method || '-'} / ${p.reference_id || '-'}` : '-',
        ])
      );
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/70 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800/60">
          Governance & Security
        </span>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-2">Staff Accounts, Permissions, Payroll & Logs</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Teachers and receptionists only. Student accounts (password reset, activate/deactivate) are managed under the <strong>Students</strong> tab.
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {[
          { id: 'users', label: 'Staff & User Accounts', icon: Users },
          { id: 'leaves', label: 'Leave Approvals', icon: CalendarCheck },
          { id: 'payroll', label: 'Monthly Payroll', icon: DollarSign },
          { id: 'logs', label: 'Activity Logs', icon: Activity },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button key={t.id} onClick={() => setSubTab(t.id)} className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${subTab === t.id ? 'bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {subTab === 'users' && (
        <div className="space-y-5">
          <form ref={formRef} onSubmit={saveUser} className="grid sm:grid-cols-3 lg:grid-cols-4 gap-3 p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl">
            {formError && (
              <div className="sm:col-span-3 lg:col-span-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200 font-semibold flex items-center justify-between gap-2">
                <span className="flex items-center gap-2"><AlertTriangle className="w-4 h-4 shrink-0" /> {formError}</span>
                <button type="button" onClick={() => setFormError('')} className="cursor-pointer"><X className="w-4 h-4" /></button>
              </div>
            )}
            <input required placeholder="Full Name *" value={userForm.name} onChange={(e) => setUserForm({ ...userForm, name: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            {!editUserId && <input required placeholder="Username *" value={userForm.username} onChange={(e) => setUserForm({ ...userForm, username: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />}
            <input type="password" required={!editUserId} placeholder={editUserId ? 'New Password (optional)' : 'Password *'} value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            {!editUserId && (
              <select value={userForm.role} onChange={(e) => setUserForm({ ...userForm, role: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-semibold">
                <option value="teacher">Teacher</option>
                <option value="reception">Receptionist</option>
              </select>
            )}
            {userForm.role === 'teacher' && (
              <input list="acct-subjects" required placeholder="Subject *" value={userForm.subject} onChange={(e) => setUserForm({ ...userForm, subject: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            )}
            <datalist id="acct-subjects">{subjects.map((s) => <option key={s.id} value={s.name} />)}</datalist>
            <input required placeholder="Phone *" value={userForm.phone} onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            <input type="email" placeholder="Email" value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            <input placeholder={userForm.role === 'reception' ? 'Shift' : 'Qualification'} value={userForm.role === 'reception' ? userForm.shift : userForm.qualification} onChange={(e) => setUserForm(userForm.role === 'reception' ? { ...userForm, shift: e.target.value } : { ...userForm, qualification: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            {(userForm.role === 'teacher' || userForm.role === 'reception') && (
              <>
                <label className="space-y-1 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  <span>Basic Salary (₹/mo)</span>
                  <input type="number" min="0" step="0.01" value={userForm.monthly_salary} onChange={(e) => setUserForm({ ...userForm, monthly_salary: e.target.value })} className="w-full px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-normal" />
                </label>
                <label className="space-y-1 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  <span>Default Allowances (₹/mo)</span>
                  <input type="number" min="0" step="0.01" value={userForm.default_allowances} onChange={(e) => setUserForm({ ...userForm, default_allowances: e.target.value })} className="w-full px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-normal" />
                </label>
                <label className="space-y-1 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  <span>Default Deductions (₹/mo)</span>
                  <input type="number" min="0" step="0.01" value={userForm.default_deductions} onChange={(e) => setUserForm({ ...userForm, default_deductions: e.target.value })} className="w-full px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-normal" />
                </label>
                <div className="flex items-end pb-2 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  Net Monthly: ₹{Math.max(0, (Number(userForm.monthly_salary) || 0) + (Number(userForm.default_allowances) || 0) - (Number(userForm.default_deductions) || 0)).toLocaleString()}
                </div>
              </>
            )}
            <div className="sm:col-span-3 lg:col-span-4 flex justify-end gap-2">
              {editUserId && (
                <button
                  type="button"
                  onClick={() => { setEditUserId(null); setUserForm(emptyUserForm); setFormError(''); }}
                  className="px-4 py-2 bg-slate-200 dark:bg-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
              )}
              <button type="submit" disabled={savingUser} className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer">
                {savingUser ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                {editUserId ? 'Update User' : 'Create Staff Account'}
              </button>
            </div>
          </form>

          <div className="flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input placeholder="Search teachers & receptionists..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
            </div>
            <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold">
              <option value="staff">All Staff (Teachers & Receptionists)</option>
              <option value="teacher">Teachers</option>
              <option value="reception">Receptionists</option>
            </select>
          </div>

          {loading ? <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-emerald-600" /></div> : (
            <div className="space-y-2.5">
              {users.length === 0 ? <p className="text-sm text-slate-400 text-center py-8">No accounts found.</p> : users.map((u) => (
                <div key={u.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-slate-900 dark:text-white">{u.name}</span>
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300">{u.role}</span>
                      <StatusBadge status={u.is_active ? 'Active' : 'Inactive'} />
                      {(u.role === 'teacher' || u.role === 'reception') && Number(u.monthly_salary || 0) <= 0 && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
                          <AlertTriangle className="w-3 h-3" /> Salary not set
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      @{u.username} • {u.phone} {u.subject ? `• ${u.subject}` : ''}
                      {(u.role === 'teacher' || u.role === 'reception') && (
                        <>
                          {' '}• Basic: ₹{Number(u.monthly_salary || 0).toLocaleString()}
                          {' '}• Allow: ₹{Number(u.default_allowances || 0).toLocaleString()}
                          {' '}• Ded: ₹{Number(u.default_deductions || 0).toLocaleString()}
                        </>
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {u.role === 'reception' && (
                      <button onClick={() => { setPermModal(u); setPermDraft({ ...(u.permissions || {}) }); }} className="px-2.5 py-1.5 bg-purple-50 dark:bg-purple-950 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer">
                        <Shield className="w-3 h-3" /> Permissions
                      </button>
                    )}
                    <button onClick={() => { setPwModal(u); setNewPassword(''); }} className="px-2.5 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer">
                      <Key className="w-3 h-3" /> Reset PW
                    </button>
                    <button onClick={() => {
                      setFormError('');
                      setEditUserId(u.id);
                      setUserForm({
                        name: u.name || '', username: u.username || '', password: '', role: u.role,
                        subject: u.role === 'teacher' ? (u.subject || '') : '',
                        phone: u.phone || '', email: u.email || '', qualification: u.qualification || '',
                        address: u.address || '', shift: u.shift || '',
                        monthly_salary: String(Number(u.monthly_salary || 0)),
                        default_allowances: String(Number(u.default_allowances || 0)),
                        default_deductions: String(Number(u.default_deductions || 0)),
                      });
                      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    }} className="px-2.5 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-bold cursor-pointer">
                      Edit
                    </button>
                    <button onClick={() => toggleActive(u)} className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${u.is_active ? 'bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800' : 'bg-emerald-600 text-white'}`}>
                      {u.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'leaves' && (
        <div className="space-y-3">
          {leaves.length === 0 ? <p className="text-sm text-slate-400 text-center py-8">No staff leave requests recorded yet.</p> : leaves.map((l) => (
            <div key={l.id} className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2"><span className="font-bold text-sm">{l.users?.name}</span><span className="text-xs text-slate-400">{l.users?.role}</span><StatusBadge status={l.status} /></div>
                <p className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold">{l.leave_type} • {l.start_date} to {l.end_date} ({l.days} day(s))</p>
                <p className="text-xs text-slate-600 dark:text-slate-300 italic">"{l.reason}"</p>
              </div>
              {l.status === 'Pending' && (
                <div className="flex flex-wrap gap-2 items-center">
                  <input placeholder="Remark (optional)" value={leaveRemark[l.id] || ''} onChange={(e) => setLeaveRemark((p) => ({ ...p, [l.id]: e.target.value }))} className="px-2.5 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg text-xs" />
                  <button onClick={() => reviewLeave(l.id, 'Approved')} className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"><CheckCircle2 className="w-3.5 h-3.5" /> Approve</button>
                  <button onClick={() => reviewLeave(l.id, 'Rejected')} className="px-3 py-1.5 bg-rose-600 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"><XCircle className="w-3.5 h-3.5" /> Reject</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {subTab === 'payroll' && (
        <div className="space-y-4">
          {payrollError && (
            <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200 font-semibold flex items-center justify-between gap-2">
              <span className="flex items-center gap-2"><AlertTriangle className="w-4 h-4 shrink-0" /> {payrollError}</span>
              <button type="button" onClick={() => setPayrollError('')} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
          )}
          <div className="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs text-blue-800 dark:text-blue-200">
            <strong>External Payment Tracking:</strong> Payroll calculates <code>Net = Basic + Allowances - Deductions</code>. Regenerating updates <strong>Pending</strong> entries without duplicates and never changes <strong>Credited</strong> entries. Marking an entry Credited only records a payment made outside the app.
          </div>

          {staffForPayroll.filter((u) => Number(u.monthly_salary || 0) <= 0).length > 0 && (
            <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2 font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
              <span>
                Salary not set for:{' '}
                {staffForPayroll.filter((u) => Number(u.monthly_salary || 0) <= 0).map((u) => u.name).join(', ')}.
                {' '}Set Basic Salary in Staff & User Accounts before crediting.
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl">
            <input value={payrollMonth} onChange={(e) => setPayrollMonth(e.target.value)} placeholder="e.g. December 2026" className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-bold" />
            <button onClick={generatePayroll} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer">Generate / Sync Month Payroll</button>
            <button onClick={() => exportPayroll('pdf')} className="px-3 py-2 bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border border-rose-200 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"><FileText className="w-3.5 h-3.5" /> PDF</button>
            <button onClick={() => exportPayroll('excel')} className="px-3 py-2 bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"><FileSpreadsheet className="w-3.5 h-3.5" /> Excel</button>
          </div>
          {payroll.length === 0 ? <p className="text-sm text-slate-400 text-center py-8">No payroll generated for {payrollMonth}. Click "Generate / Sync Month Payroll".</p> : payroll.map((p) => (
            <div key={p.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-bold text-sm">{p.users?.name} <span className="text-xs text-slate-400">({p.users?.role})</span></p>
                  <StatusBadge status={p.status} />
                  {Number(p.basic_salary || 0) <= 0 && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="w-3 h-3" /> Salary not set
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500">Basic: ₹{Number(p.basic_salary || 0).toLocaleString()} • Allowances: ₹{Number(p.allowances || 0).toLocaleString()} • Deductions: ₹{Number(p.deductions || 0).toLocaleString()}</p>
                {p.status === 'Credited' && (
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium flex items-center gap-1">
                    <Lock className="w-3 h-3" /> Locked • Paid {p.paid_date || '-'} • {p.payment_method || '-'} • Ref: {p.reference_id || '-'}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-black text-emerald-700 dark:text-emerald-400 mr-1">₹{Number(p.net_salary || 0).toLocaleString()}</span>
                {p.status === 'Pending' && (
                  <>
                    <button
                      onClick={() => {
                        setEditPayrollModal(p);
                        setEditPayrollForm({
                          basic_salary: Number(p.basic_salary || 0),
                          allowances: Number(p.allowances || 0),
                          deductions: Number(p.deductions || 0),
                          notes: p.notes || '',
                        });
                      }}
                      className="px-3 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-bold cursor-pointer"
                    >
                      Edit Amounts
                    </button>
                    <button
                      onClick={() => {
                        setCreditModal(p);
                        setCreditForm({
                          paid_date: new Date().toISOString().split('T')[0],
                          payment_method: 'Bank Transfer',
                          reference_id: '',
                          notes: p.notes || '',
                        });
                      }}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer"
                    >
                      Mark Credited
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {subTab === 'logs' && (
        <div className="space-y-4">
          <div className="relative max-w-sm">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input placeholder="Filter activity logs..." value={logSearch} onChange={(e) => setLogSearch(e.target.value)} className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
          </div>
          {logs.length === 0 ? <p className="text-sm text-slate-400 text-center py-8">No activity logs recorded yet.</p> : (
            <div className="space-y-2 max-h-[520px] overflow-y-auto">
              {logs.map((l) => (
                <div key={l.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">{l.action}</span>
                    <span className="mx-2 text-slate-400">•</span>
                    <span className="font-semibold">{l.actor_name}</span>
                    <span className="text-slate-400 ml-1">({l.actor_role})</span>
                    <span className="text-slate-500 block text-[11px]">{l.entity_type} {l.details ? `— ${JSON.stringify(l.details).slice(0, 120)}` : ''}</span>
                  </div>
                  <span className="text-[10px] text-slate-400 whitespace-nowrap">{new Date(l.created_at).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Permissions Modal */}
      {permModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 border border-purple-200 dark:border-slate-700">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-slate-900 dark:text-white">Receptionist Permissions — {permModal.name}</h3>
              <button onClick={() => setPermModal(null)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {Object.entries(PERM_LABELS).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs cursor-pointer">
                  <span className="font-semibold">{label}</span>
                  <input type="checkbox" checked={Boolean(permDraft[key])} onChange={(e) => setPermDraft((p) => ({ ...p, [key]: e.target.checked }))} />
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setPermModal(null)} className="px-4 py-2 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold cursor-pointer">Cancel</button>
              <button onClick={savePermissions} className="px-5 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold cursor-pointer">Save Permissions</button>
            </div>
          </div>
        </div>
      )}

      {/* Password Reset Modal */}
      {pwModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={savePassword} className="bg-white dark:bg-slate-900 rounded-3xl max-w-sm w-full p-6 shadow-2xl space-y-4 border border-emerald-200 dark:border-slate-700">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-slate-900 dark:text-white">Reset Password</h3>
              <button type="button" onClick={() => setPwModal(null)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <p className="text-xs text-slate-500">Set a new password for <strong>{pwModal.name}</strong> (@{pwModal.username}).</p>
            <input type="password" required minLength={6} placeholder="New password (min 6 chars)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPwModal(null)} className="px-4 py-2 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold cursor-pointer">Cancel</button>
              <button type="submit" className="px-5 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold cursor-pointer">Update Password</button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Pending Payroll Amounts Modal */}
      {editPayrollModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={savePayrollAmounts} className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 border border-emerald-200 dark:border-slate-700 text-xs">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">Edit Payroll — {editPayrollModal.users?.name}</h3>
              <button type="button" onClick={() => setEditPayrollModal(null)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <p className="text-slate-500">{editPayrollModal.month_year} • Pending entry</p>
            <label className="block space-y-1 font-bold">
              <span>Basic Salary (₹)</span>
              <input type="number" min="0" required value={editPayrollForm.basic_salary} onChange={(e) => setEditPayrollForm({ ...editPayrollForm, basic_salary: Number(e.target.value) })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-normal" />
            </label>
            <label className="block space-y-1 font-bold">
              <span>Allowances (₹)</span>
              <input type="number" min="0" required value={editPayrollForm.allowances} onChange={(e) => setEditPayrollForm({ ...editPayrollForm, allowances: Number(e.target.value) })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-normal" />
            </label>
            <label className="block space-y-1 font-bold">
              <span>Deductions (₹)</span>
              <input type="number" min="0" required value={editPayrollForm.deductions} onChange={(e) => setEditPayrollForm({ ...editPayrollForm, deductions: Number(e.target.value) })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-normal" />
            </label>
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 font-black text-emerald-700 dark:text-emerald-300 flex justify-between">
              <span>Net Salary (Basic + Allow - Ded)</span>
              <span>₹{Math.max(0, Number(editPayrollForm.basic_salary || 0) + Number(editPayrollForm.allowances || 0) - Number(editPayrollForm.deductions || 0)).toLocaleString()}</span>
            </div>
            <label className="block space-y-1 font-bold">
              <span>Notes (optional)</span>
              <input value={editPayrollForm.notes} onChange={(e) => setEditPayrollForm({ ...editPayrollForm, notes: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-normal" />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditPayrollModal(null)} className="px-4 py-2 bg-slate-100 dark:bg-slate-800 rounded-xl font-bold cursor-pointer">Cancel</button>
              <button type="submit" className="px-5 py-2 bg-emerald-600 text-white rounded-xl font-bold cursor-pointer">Save Amounts</button>
            </div>
          </form>
        </div>
      )}

      {/* Mark Credited Confirmation Modal */}
      {creditModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={confirmMarkCredited} className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 border border-amber-200 dark:border-slate-700 text-xs">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600" /> Confirm Mark Credited
              </h3>
              <button type="button" onClick={() => setCreditModal(null)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200">
              This <strong>only records a payment made outside the app</strong>. No money is sent. Once marked Credited, <strong>{creditModal.users?.name}</strong> ({creditModal.month_year} — ₹{Number(creditModal.net_salary || 0).toLocaleString()}) is permanently locked and cannot be edited or overwritten.
            </div>
            <label className="block space-y-1 font-bold">
              <span>Payment Date *</span>
              <input type="date" required value={creditForm.paid_date} onChange={(e) => setCreditForm({ ...creditForm, paid_date: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-normal" />
            </label>
            <label className="block space-y-1 font-bold">
              <span>Payment Method *</span>
              <select required value={creditForm.payment_method} onChange={(e) => setCreditForm({ ...creditForm, payment_method: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold">
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Cheque">Cheque</option>
                <option value="Other">Other</option>
              </select>
            </label>
            <label className="block space-y-1 font-bold">
              <span>Payment Reference / UTR *</span>
              <input required placeholder="e.g. UTR123456789 or Cash Voucher #12" value={creditForm.reference_id} onChange={(e) => setCreditForm({ ...creditForm, reference_id: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-normal" />
            </label>
            <label className="block space-y-1 font-bold">
              <span>Notes (optional)</span>
              <input value={creditForm.notes} onChange={(e) => setCreditForm({ ...creditForm, notes: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-normal" />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCreditModal(null)} className="px-4 py-2 bg-slate-100 dark:bg-slate-800 rounded-xl font-bold cursor-pointer">Cancel</button>
              <button type="submit" className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold cursor-pointer">Confirm & Mark Credited</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
