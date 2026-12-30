/**
 * staffController.js
 * Database-backed staff leave approvals and monthly payroll management.
 */

const { z } = require('zod');
const supabase = require('../config/supabase');
const { logActivity } = require('../utils/activityLogger');
const { notifyRole, notifyUsers } = require('../utils/notificationHelper');

exports.createLeaveSchema = z.object({
    body: z
        .object({
            leave_type: z
                .enum(['Casual Leave', 'Medical Leave', 'Academic / Conference Leave', 'Emergency Leave', 'Other'])
                .default('Casual Leave'),
            start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            reason: z.string().min(3, 'Please provide a reason').trim(),
        })
        .refine((d) => d.end_date >= d.start_date, {
            message: 'End date must be on or after start date',
            path: ['end_date'],
        }),
});

exports.reviewLeaveSchema = z.object({
    body: z.object({
        status: z.enum(['Approved', 'Rejected']),
        admin_remark: z.string().optional().nullable(),
    }),
});

exports.upsertPayrollSchema = z.object({
    body: z.object({
        user_id: z.string().uuid(),
        month_year: z.string().min(3).trim(),
        basic_salary: z.coerce.number().min(0),
        allowances: z.coerce.number().min(0).default(0),
        deductions: z.coerce.number().min(0).default(0),
        status: z.enum(['Pending', 'Credited']).default('Pending'),
        paid_date: z.string().optional().nullable(),
        payment_method: z
            .enum(['Bank Transfer', 'UPI', 'Cash', 'Cheque', 'Other'])
            .optional()
            .nullable()
            .or(z.literal('')),
        reference_id: z.string().optional().nullable(),
        notes: z.string().optional().nullable(),
    }),
});

// ==================== STAFF LEAVES ====================
exports.getLeaves = async (req, res, next) => {
    try {
        const { status } = req.query;
        let query = supabase
            .from('staff_leaves')
            .select(`
                *,
                users!staff_leaves_user_id_fkey (id, name, username, role, subject, phone)
            `)
            .order('created_at', { ascending: false });

        if (req.user.role !== 'admin') {
            query = query.eq('user_id', req.user.id);
        } else if (status && status !== 'All') {
            query = query.eq('status', status);
        }

        const { data, error } = await query;
        if (error) return res.status(500).json({ success: false, message: error.message });
        return res.status(200).json({ success: true, count: (data || []).length, data: data || [] });
    } catch (err) {
        next(err);
    }
};

exports.createLeave = async (req, res, next) => {
    try {
        const { leave_type, start_date, end_date, reason } = req.body;
        const start = new Date(start_date);
        const end = new Date(end_date);
        const days = Math.max(1, Math.ceil((end - start) / 86400000) + 1);

        const { data, error } = await supabase
            .from('staff_leaves')
            .insert({
                user_id: req.user.id,
                leave_type,
                start_date,
                end_date,
                days,
                reason,
                status: 'Pending',
            })
            .select('*')
            .single();

        if (error) return res.status(400).json({ success: false, message: error.message });
        await logActivity(req, 'STAFF_LEAVE_APPLIED', 'staff_leave', data.id, { leave_type, days });
        await notifyRole('admin', {
            title: 'New Staff Leave Request',
            message: `${req.user.name || req.user.username} requested ${days} day(s) of ${leave_type}.`,
            type: 'leave',
            link_tab: 'accounts',
        });
        return res.status(201).json({ success: true, message: 'Leave request submitted', data });
    } catch (err) {
        next(err);
    }
};

exports.reviewLeave = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { status, admin_remark } = req.body;
        const { data, error } = await supabase
            .from('staff_leaves')
            .update({
                status,
                admin_remark: admin_remark || null,
                reviewed_by: req.user.id,
                reviewed_at: new Date().toISOString(),
            })
            .eq('id', id)
            .select('*')
            .maybeSingle();

        if (error || !data) return res.status(404).json({ success: false, message: error?.message || 'Leave request not found' });
        await logActivity(req, `STAFF_LEAVE_${status.toUpperCase()}`, 'staff_leave', id, { admin_remark });
        await notifyUsers([data.user_id], {
            title: `Leave Request ${status}`,
            message: admin_remark ? `Admin note: ${admin_remark}` : `Your ${data.leave_type} request was ${status.toLowerCase()}.`,
            type: 'leave',
            link_tab: 'leaves',
        });
        return res.status(200).json({ success: true, message: `Leave marked as ${status}`, data });
    } catch (err) {
        next(err);
    }
};

// ==================== STAFF PAYROLL ====================
exports.getPayroll = async (req, res, next) => {
    try {
        const { month_year, role } = req.query;
        let query = supabase
            .from('staff_payroll')
            .select(`
                *,
                users!staff_payroll_user_id_fkey (id, name, username, role, subject, phone, monthly_salary, default_allowances, default_deductions, shift)
            `)
            .order('created_at', { ascending: false });

        if (req.user.role !== 'admin') {
            query = query.eq('user_id', req.user.id);
        } else if (month_year) {
            query = query.eq('month_year', month_year);
        }

        const { data, error } = await query;
        if (error) return res.status(500).json({ success: false, message: error.message });

        let list = data || [];
        if (req.user.role === 'admin') {
            list = list.filter((item) => item.users?.role === 'teacher' || item.users?.role === 'reception');
            if (role && role !== 'All') {
                list = list.filter((item) => item.users?.role === role);
            }
        }

        return res.status(200).json({ success: true, count: list.length, data: list });
    } catch (err) {
        next(err);
    }
};

exports.generateMonthPayroll = async (req, res, next) => {
    try {
        const { month_year } = req.body;
        if (!month_year || !String(month_year).trim()) {
            return res.status(400).json({ success: false, message: 'month_year is required' });
        }
        const cleanMonth = String(month_year).trim();

        const [{ data: staffUsers, error: uErr }, { data: existingRows, error: eErr }] = await Promise.all([
            supabase
                .from('users')
                .select('id, name, role, monthly_salary, default_allowances, default_deductions')
                .in('role', ['teacher', 'reception'])
                .eq('is_active', true),
            supabase
                .from('staff_payroll')
                .select('id, user_id, status')
                .eq('month_year', cleanMonth),
        ]);

        if (uErr) return res.status(500).json({ success: false, message: uErr.message });
        if (eErr) return res.status(500).json({ success: false, message: eErr.message });

        if (!staffUsers || staffUsers.length === 0) {
            return res.status(200).json({
                success: true,
                message: 'No active teacher or receptionist accounts found',
                data: [],
                summary: { created: 0, updatedPending: 0, skippedCredited: 0, missingSalary: [] },
            });
        }

        const existingMap = new Map((existingRows || []).map((r) => [r.user_id, r]));
        const toInsert = [];
        const toUpdatePending = [];
        let skippedCredited = 0;
        const missingSalary = [];
        const now = new Date().toISOString();

        for (const u of staffUsers) {
            const basic = Number(u.monthly_salary || 0);
            const allowances = Number(u.default_allowances || 0);
            const deductions = Number(u.default_deductions || 0);
            const net = Math.max(0, basic + allowances - deductions);

            if (basic <= 0) missingSalary.push(u.name);

            const prev = existingMap.get(u.id);
            if (prev?.status === 'Credited') {
                // Credited entries are permanently locked and never changed on regenerate
                skippedCredited++;
                continue;
            }
            if (prev) {
                toUpdatePending.push({
                    id: prev.id,
                    basic_salary: basic,
                    allowances,
                    deductions,
                    net_salary: net,
                    updated_by: req.user.id,
                    updated_at: now,
                });
            } else {
                toInsert.push({
                    user_id: u.id,
                    month_year: cleanMonth,
                    basic_salary: basic,
                    allowances,
                    deductions,
                    net_salary: net,
                    status: 'Pending',
                    updated_by: req.user.id,
                });
            }
        }

        if (toInsert.length > 0) {
            const { error: insErr } = await supabase.from('staff_payroll').insert(toInsert);
            if (insErr) return res.status(400).json({ success: false, message: insErr.message });
        }

        for (const upd of toUpdatePending) {
            const { id, ...fields } = upd;
            const { error: updErr } = await supabase.from('staff_payroll').update(fields).eq('id', id).eq('status', 'Pending');
            if (updErr) return res.status(400).json({ success: false, message: updErr.message });
        }

        const { data: finalRows } = await supabase
            .from('staff_payroll')
            .select('*, users!staff_payroll_user_id_fkey (id, name, username, role, subject, phone, monthly_salary, default_allowances, default_deductions, shift)')
            .eq('month_year', cleanMonth);

        const summary = {
            created: toInsert.length,
            updatedPending: toUpdatePending.length,
            skippedCredited,
            missingSalary,
        };

        await logActivity(req, 'PAYROLL_GENERATED', 'staff_payroll', null, { month_year: cleanMonth, ...summary });

        const warnNote =
            missingSalary.length > 0
                ? ` Warning: Salary not set for ${missingSalary.join(', ')}.`
                : '';

        return res.status(200).json({
            success: true,
            message: `Payroll synced for ${cleanMonth}: ${summary.created} created, ${summary.updatedPending} pending updated, ${summary.skippedCredited} credited unchanged.${warnNote}`,
            data: finalRows || [],
            summary,
        });
    } catch (err) {
        next(err);
    }
};

exports.upsertPayroll = async (req, res, next) => {
    try {
        const {
            user_id,
            month_year,
            basic_salary,
            allowances,
            deductions,
            status,
            paid_date,
            payment_method,
            reference_id,
            notes,
        } = req.body;

        const cleanMonth = String(month_year).trim();

        // Hard lock: Credited payroll entries can never be changed or reverted
        const { data: existing } = await supabase
            .from('staff_payroll')
            .select('id, status')
            .eq('user_id', user_id)
            .eq('month_year', cleanMonth)
            .maybeSingle();

        if (existing?.status === 'Credited') {
            return res.status(409).json({
                success: false,
                message: 'Credited payroll entries are locked and cannot be modified.',
            });
        }

        if (status === 'Credited') {
            if (!payment_method) {
                return res.status(400).json({
                    success: false,
                    message: 'Payment method is required when marking a salary as Credited.',
                });
            }
            if (!reference_id || !String(reference_id).trim()) {
                return res.status(400).json({
                    success: false,
                    message: 'Payment reference is required when marking a salary as Credited.',
                });
            }
        }

        const net = Math.max(0, Number(basic_salary) + Number(allowances) - Number(deductions));
        const finalPaidDate =
            status === 'Credited' ? paid_date || new Date().toISOString().split('T')[0] : null;

        const { data, error } = await supabase
            .from('staff_payroll')
            .upsert(
                {
                    user_id,
                    month_year: cleanMonth,
                    basic_salary: Number(basic_salary),
                    allowances: Number(allowances),
                    deductions: Number(deductions),
                    net_salary: net,
                    status,
                    paid_date: finalPaidDate,
                    payment_method: status === 'Credited' ? payment_method : null,
                    reference_id: status === 'Credited' ? String(reference_id).trim() : null,
                    notes: notes || null,
                    updated_by: req.user.id,
                    updated_at: new Date().toISOString(),
                },
                { onConflict: 'user_id, month_year' }
            )
            .select('*')
            .single();

        if (error) return res.status(400).json({ success: false, message: error.message });
        await logActivity(req, status === 'Credited' ? 'PAYROLL_CREDITED' : 'PAYROLL_UPDATED', 'staff_payroll', data.id, {
            user_id,
            month_year: cleanMonth,
            status,
            net,
            payment_method: data.payment_method,
            reference_id: data.reference_id,
        });
        return res.status(200).json({
            success: true,
            message: status === 'Credited' ? 'External payment recorded & entry locked as Credited.' : 'Payroll amounts updated.',
            data,
        });
    } catch (err) {
        next(err);
    }
};
