import React, { useState, useEffect, useCallback } from 'react';
import {
  Users, Shield, Key, CheckCircle2, XCircle, Activity, CalendarCheck,
  DollarSign, Loader2, X, FileText, FileSpreadsheet, Plus, Search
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
  const [roleFilter, setRoleFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [userForm, setUserForm] = useState({
    name: '', username: '', password: '', role: 'teacher', subject: 'Physics',
    phone: '', email: '', qualification: '', address: '', shift: '', monthly_salary: 0,
  });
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

  // Activity Logs
  const [logs, setLogs] = useState([]);
  const [logSearch, setLogSearch] = useState('');

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (roleFilter !== 'all') params.set('role', roleFilter);
      if (search.trim()) params.set('search', search.trim());
      const [uRes, sRes] = await Promise.allSettled([
        api.get(`/api/users?${params.toString()}`),
        api.get('/api/academics/subjects'),
      ]);
      if (uRes.status === 'fulfilled' && uRes.value?.success) setUsers(uRes.value.data || []);
      if (sRes.status === 'fulfilled' && sRes.value?.success) setSubjects(sRes.value.data || []);
    } catch (err) {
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
    try {
      const res = await api.get(`/api/staff/payroll?month_year=${encodeURIComponent(payrollMonth)}`);
      if (res.success) setPayroll(res.data || []);
    } catch (err) {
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
    try {
      if (editUserId) {
        const payload = { ...userForm };
        delete payload.username;
        delete payload.role;
        if (!payload.password) delete payload.password;
        const res = await api.patch(`/api/users/${editUserId}`, payload);
        if (res.success) {
          notify?.('success', 'User updated.');
          setEditUserId(null);
          setUserForm({ name: '', username: '', password: '', role: 'teacher', subject: 'Physics', phone: '', email: '', qualification: '', address: '', shift: '', monthly_salary: 0 });
          loadUsers();
        }
      } else {
        const res = await api.post('/api/users', userForm);
        if (res.success) {
          notify?.('success', res.message);
          setUserForm({ name: '', username: '', password: '', role: 'teacher', subject: 'Physics', phone: '', email: '', qualification: '', address: '', shift: '', monthly_salary: 0 });
          loadUsers();
        }
      }
    } catch (err) {
      notify?.('error', err.message);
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
    try {
      const res = await api.post('/api/staff/payroll/generate', { month_year: payrollMonth });
      if (res.success) {
        notify?.('success', res.message);
        loadPayroll();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const togglePayrollStatus = async (p) => {
    const nextStatus = p.status === 'Credited' ? 'Pending' : 'Credited';
    try {
      const res = await api.post('/api/staff/payroll', {
        user_id: p.user_id,
        month_year: p.month_year,
        basic_salary: Number(p.basic_salary),
        allowances: Number(p.allowances || 0),
        deductions: Number(p.deductions || 0),
        status: nextStatus,
        paid_date: nextStatus === 'Credited' ? new Date().toISOString().split('T')[0] : null,
      });
      if (res.success) {
        notify?.('success', `Marked ${p.users?.name} as ${nextStatus}.`);
        loadPayroll();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const exportPayroll = (format) => {
    if (format === 'excel') {
      exportToExcel(`payroll-${payrollMonth}.xlsx`, 'Payroll', payroll.map((p) => ({
        Name: p.users?.name, Role: p.users?.role, Month: p.month_year,
        Basic: p.basic_salary, Allowances: p.allowances, Deductions: p.deductions, Net: p.net_salary, Status: p.status, PaidDate: p.paid_date || '-',
      })));
    } else {
      exportTableToPDF(`payroll-${payrollMonth}.pdf`, `Staff Payroll — ${payrollMonth}`, `Records: ${payroll.length}`,
        ['Name', 'Role', 'Basic', 'Allow.', 'Ded.', 'Net Salary', 'Status'],
        payroll.map((p) => [p.users?.name || '-', p.users?.role || '-', String(p.basic_salary), String(p.allowances), String(p.deductions), String(p.net_salary), p.status])
      );
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/70 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800/60">
          Governance & Security
        </span>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-2">Accounts, Permissions, Payroll & Logs</h2>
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
          <form onSubmit={saveUser} className="grid sm:grid-cols-3 lg:grid-cols-4 gap-3 p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl">
            <input required placeholder="Full Name *" value={userForm.name} onChange={(e) => setUserForm({ ...userForm, name: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            {!editUserId && <input required placeholder="Username *" value={userForm.username} onChange={(e) => setUserForm({ ...userForm, username: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />}
            <input type="password" required={!editUserId} placeholder={editUserId ? 'New Password (optional)' : 'Password *'} value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            {!editUserId && (
              <select value={userForm.role} onChange={(e) => setUserForm({ ...userForm, role: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-semibold">
                <option value="teacher">Teacher</option>
                <option value="reception">Receptionist</option>
                <option value="admin">Admin</option>
              </select>
            )}
            {userForm.role === 'teacher' && (
              <input list="acct-subjects" required placeholder="Subject *" value={userForm.subject} onChange={(e) => setUserForm({ ...userForm, subject: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            )}
            <datalist id="acct-subjects">{subjects.map((s) => <option key={s.id} value={s.name} />)}</datalist>
            <input required placeholder="Phone *" value={userForm.phone} onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            <input type="email" placeholder="Email" value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            <input placeholder="Qualification / Shift" value={userForm.role === 'reception' ? userForm.shift : userForm.qualification} onChange={(e) => setUserForm(userForm.role === 'reception' ? { ...userForm, shift: e.target.value } : { ...userForm, qualification: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            <input type="number" min="0" placeholder="Monthly Salary (₹)" value={userForm.monthly_salary} onChange={(e) => setUserForm({ ...userForm, monthly_salary: Number(e.target.value) })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            <div className="sm:col-span-3 lg:col-span-4 flex justify-end gap-2">
              {editUserId && <button type="button" onClick={() => setEditUserId(null)} className="px-4 py-2 bg-slate-200 dark:bg-slate-700 rounded-xl text-xs font-bold cursor-pointer">Cancel</button>}
              <button type="submit" className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer">
                <Plus className="w-3.5 h-3.5" /> {editUserId ? 'Update User' : 'Create Staff Account'}
              </button>
            </div>
          </form>

          <div className="flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input placeholder="Search users..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
            </div>
            <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold">
              <option value="all">All Roles</option>
              <option value="teacher">Teachers</option>
              <option value="reception">Receptionists</option>
              <option value="student">Students</option>
              <option value="admin">Admins</option>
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
                    </div>
                    <p className="text-xs text-slate-500">@{u.username} • {u.phone} {u.subject ? `• ${u.subject}` : ''} {u.monthly_salary > 0 ? `• ₹${Number(u.monthly_salary).toLocaleString()}/mo` : ''}</p>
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
                      setEditUserId(u.id);
                      setUserForm({ name: u.name, username: u.username, password: '', role: u.role, subject: u.subject || '', phone: u.phone || '', email: u.email || '', qualification: u.qualification || '', address: u.address || '', shift: u.shift || '', monthly_salary: Number(u.monthly_salary || 0) });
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
          <div className="flex flex-wrap items-center gap-3 p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl">
            <input value={payrollMonth} onChange={(e) => setPayrollMonth(e.target.value)} placeholder="e.g. December 2026" className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-bold" />
            <button onClick={generatePayroll} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer">Generate Month Payroll</button>
            <button onClick={() => exportPayroll('pdf')} className="px-3 py-2 bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border border-rose-200 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"><FileText className="w-3.5 h-3.5" /> PDF</button>
            <button onClick={() => exportPayroll('excel')} className="px-3 py-2 bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"><FileSpreadsheet className="w-3.5 h-3.5" /> Excel</button>
          </div>
          {payroll.length === 0 ? <p className="text-sm text-slate-400 text-center py-8">No payroll generated for {payrollMonth}. Click "Generate Month Payroll".</p> : payroll.map((p) => (
            <div key={p.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="font-bold text-sm">{p.users?.name} <span className="text-xs text-slate-400">({p.users?.role})</span></p>
                <p className="text-xs text-slate-500">Basic: ₹{Number(p.basic_salary).toLocaleString()} • Allowances: ₹{Number(p.allowances).toLocaleString()} • Deductions: ₹{Number(p.deductions).toLocaleString()}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-black text-emerald-700 dark:text-emerald-400">₹{Number(p.net_salary).toLocaleString()}</span>
                <StatusBadge status={p.status} />
                <button onClick={() => togglePayrollStatus(p)} className="px-3 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-bold cursor-pointer">
                  {p.status === 'Credited' ? 'Mark Pending' : 'Mark Credited'}
                </button>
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
    </div>
  );
}
