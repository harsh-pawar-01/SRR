/**
 * receptionController.js
 * Front-office overview KPIs, visitor register, complaint tracking, payment reminders, and office reports.
 */

const { z } = require('zod');
const supabase = require('../config/supabase');
const { computeFeeNetPayable } = require('../utils/grading');
const { logActivity } = require('../utils/activityLogger');
const { notifyUsers } = require('../utils/notificationHelper');

exports.visitorSchema = z.object({
    body: z.object({
        visitor_name: z.string().min(2, 'Visitor name is required').trim(),
        phone: z.string().optional().nullable(),
        purpose: z.string().min(2, 'Purpose is required').trim(),
        person_to_meet: z.string().optional().nullable(),
        id_proof: z.string().optional().nullable(),
        notes: z.string().optional().nullable(),
    }),
});

exports.complaintSchema = z.object({
    body: z.object({
        complainant_name: z.string().min(2, 'Complainant name is required').trim(),
        complainant_role: z.enum(['Student', 'Parent', 'Staff', 'Visitor', 'Other']).default('Parent'),
        phone: z.string().optional().nullable(),
        student_id: z.string().uuid().optional().nullable().or(z.literal('')),
        category: z.enum(['General', 'Academic', 'Fee', 'Facility', 'Behavior', 'Other']).default('General'),
        subject: z.string().min(2, 'Subject is required').trim(),
        description: z.string().min(3, 'Description is required').trim(),
        priority: z.enum(['Low', 'Medium', 'High']).default('Medium'),
    }),
});

exports.updateComplaintSchema = z.object({
    body: z.object({
        status: z.enum(['Open', 'In Progress', 'Resolved', 'Closed']),
        resolution_notes: z.string().optional().nullable(),
    }),
});

/**
 * @desc    Reception dashboard overview metrics
 * @route   GET /api/reception/overview
 * @access  Private (Admin, Reception)
 */
exports.getOverview = async (req, res, next) => {
    try {
        const [studentsRes, consultRes, feesRes, paymentsRes, visitorsRes, complaintsRes] = await Promise.all([
            supabase.from('students').select('id, class_grade, is_archived, admission_date'),
            supabase.from('consultations').select('id, status, follow_up_date'),
            supabase.from('fees').select('id, total_amount, scholarship_amount, late_fee_amount, paid_amount, due_date, status'),
            supabase.from('fee_payments').select('id, amount, paid_at'),
            supabase.from('visitors').select('id, check_in_at, check_out_at'),
            supabase.from('complaints').select('id, status'),
        ]);

        const students = (studentsRes.data || []).filter((s) => !s.is_archived);
        const today = new Date().toISOString().split('T')[0];
        const thisMonth = today.slice(0, 7);

        let totalCollected = 0;
        let totalPending = 0;
        let overdueCount = 0;
        for (const f of feesRes.data || []) {
            const net = computeFeeNetPayable(f);
            const paid = Number(f.paid_amount || 0);
            totalCollected += paid;
            const bal = Math.max(0, net - paid);
            totalPending += bal;
            if (bal > 0 && f.due_date && f.due_date < today) overdueCount++;
        }

        const todayCollections = (paymentsRes.data || [])
            .filter((p) => p.paid_at?.startsWith(today))
            .reduce((s, p) => s + Number(p.amount || 0), 0);

        const monthCollections = (paymentsRes.data || [])
            .filter((p) => p.paid_at?.startsWith(thisMonth))
            .reduce((s, p) => s + Number(p.amount || 0), 0);

        const enquiries = consultRes.data || [];
        return res.status(200).json({
            success: true,
            data: {
                activeAdmissions: students.length,
                admissionsThisMonth: students.filter((s) => s.admission_date?.startsWith(thisMonth)).length,
                totalEnquiries: enquiries.length,
                pendingEnquiries: enquiries.filter((c) => c.status === 'Pending').length,
                followUpsToday: enquiries.filter((c) => c.follow_up_date === today && c.status !== 'Enrolled' && c.status !== 'Closed').length,
                todayCollections,
                monthCollections,
                totalCollected,
                totalPending,
                overdueCount,
                activeVisitors: (visitorsRes.data || []).filter((v) => !v.check_out_at).length,
                openComplaints: (complaintsRes.data || []).filter((c) => c.status === 'Open' || c.status === 'In Progress').length,
            },
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Send in-app fee payment reminder to a student
 * @route   POST /api/reception/remind-fee/:feeId
 * @access  Private (Admin, Reception with can_collect_fees)
 */
exports.sendFeeReminder = async (req, res, next) => {
    try {
        const { feeId } = req.params;
        const { data: fee } = await supabase
            .from('fees')
            .select('*, students(user_id, parent_name, parent_mobile_no, users(name))')
            .eq('id', feeId)
            .maybeSingle();

        if (!fee) return res.status(404).json({ success: false, message: 'Fee ledger not found' });

        const balance = Math.max(0, computeFeeNetPayable(fee) - Number(fee.paid_amount || 0));
        if (fee.students?.user_id) {
            await notifyUsers([fee.students.user_id], {
                title: 'Fee Payment Reminder',
                message: `Pending balance of ₹${balance.toLocaleString()} is due by ${fee.due_date}. Please pay at the desk or online.`,
                type: 'fee',
                link_tab: 'fees',
            });
        }

        await logActivity(req, 'FEE_REMINDER_SENT', 'fee', feeId, { balance });
        return res.status(200).json({
            success: true,
            message: `In-app reminder sent to ${fee.students?.users?.name || 'student'}`,
        });
    } catch (err) {
        next(err);
    }
};

// ==================== VISITORS ====================
exports.getVisitors = async (req, res, next) => {
    try {
        const { data, error } = await supabase.from('visitors').select('*').order('check_in_at', { ascending: false }).limit(200);
        if (error) return res.status(500).json({ success: false, message: error.message });
        return res.status(200).json({ success: true, count: (data || []).length, data: data || [] });
    } catch (err) {
        next(err);
    }
};

exports.createVisitor = async (req, res, next) => {
    try {
        const { data, error } = await supabase
            .from('visitors')
            .insert({ ...req.body, logged_by: req.user.id })
            .select('*')
            .single();
        if (error) return res.status(400).json({ success: false, message: error.message });
        await logActivity(req, 'VISITOR_CHECKED_IN', 'visitor', data.id, { name: data.visitor_name });
        return res.status(201).json({ success: true, message: 'Visitor checked in', data });
    } catch (err) {
        next(err);
    }
};

exports.checkOutVisitor = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { data, error } = await supabase
            .from('visitors')
            .update({ check_out_at: new Date().toISOString() })
            .eq('id', id)
            .select('*')
            .single();
        if (error) return res.status(400).json({ success: false, message: error.message });
        return res.status(200).json({ success: true, message: 'Visitor checked out', data });
    } catch (err) {
        next(err);
    }
};

// ==================== COMPLAINTS ====================
exports.getComplaints = async (req, res, next) => {
    try {
        const { status } = req.query;
        let query = supabase
            .from('complaints')
            .select('*, students(student_code, users(name))')
            .order('created_at', { ascending: false });
        if (status && status !== 'All') query = query.eq('status', status);

        const { data, error } = await query;
        if (error) return res.status(500).json({ success: false, message: error.message });
        return res.status(200).json({ success: true, count: (data || []).length, data: data || [] });
    } catch (err) {
        next(err);
    }
};

exports.createComplaint = async (req, res, next) => {
    try {
        const payload = { ...req.body, student_id: req.body.student_id || null, logged_by: req.user.id };
        const { data, error } = await supabase.from('complaints').insert(payload).select('*').single();
        if (error) return res.status(400).json({ success: false, message: error.message });
        await logActivity(req, 'COMPLAINT_LOGGED', 'complaint', data.id, { subject: data.subject });
        return res.status(201).json({ success: true, message: 'Complaint logged', data });
    } catch (err) {
        next(err);
    }
};

exports.updateComplaint = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { status, resolution_notes } = req.body;
        const updates = {
            status,
            resolution_notes: resolution_notes || null,
            updated_at: new Date().toISOString(),
        };
        if (status === 'Resolved' || status === 'Closed') {
            updates.resolved_by = req.user.id;
            updates.resolved_at = new Date().toISOString();
        }
        const { data, error } = await supabase.from('complaints').update(updates).eq('id', id).select('*').single();
        if (error) return res.status(400).json({ success: false, message: error.message });
        await logActivity(req, 'COMPLAINT_UPDATED', 'complaint', id, { status });
        return res.status(200).json({ success: true, message: `Complaint marked ${status}`, data });
    } catch (err) {
        next(err);
    }
};
