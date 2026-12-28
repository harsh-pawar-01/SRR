/**
 * consultationController.js
 * Public consultation inquiries, follow-ups, conversion tracking, and front-desk review.
 */

const { z } = require('zod');
const supabase = require('../config/supabase');
const { logActivity } = require('../utils/activityLogger');

exports.createConsultationSchema = z.object({
    body: z.object({
        studentName: z.string().min(2, 'Student name is required').trim(),
        parentName: z.string().min(2, 'Parent name is required').trim(),
        admissionYear: z.string().min(2, 'Admission year / standard is required').trim(),
        stream: z.string().min(2, 'Target stream is required').trim(),
        contactNumber: z
            .string()
            .regex(/^[6-9]\d{9}$/, 'Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9')
            .trim(),
        email: z.string().email('Please enter a valid email address').trim(),
        address: z.string().min(3, 'Address is required').trim(),
        message: z.string().optional().nullable(),
    }),
});

exports.updateStatusSchema = z.object({
    body: z.object({
        status: z.enum(['Pending', 'Followed Up', 'Enrolled', 'Closed']).optional(),
        follow_up_date: z.string().optional().nullable().or(z.literal('')),
        follow_up_notes: z.string().optional().nullable(),
        converted_student_id: z.string().uuid().optional().nullable(),
    }),
});

exports.createConsultation = async (req, res, next) => {
    try {
        const { studentName, parentName, admissionYear, stream, contactNumber, email, address, message } = req.body;

        const { data: consultation, error } = await supabase
            .from('consultations')
            .insert({
                student_name: studentName.trim(),
                parent_name: parentName.trim(),
                admission_year: admissionYear.trim(),
                stream: stream.trim(),
                contact_number: contactNumber.trim(),
                email: email.trim().toLowerCase(),
                address: address.trim(),
                message: message ? message.trim() : null,
                status: 'Pending',
            })
            .select('*')
            .single();

        if (error) return res.status(400).json({ success: false, message: error.message });

        return res.status(201).json({
            success: true,
            message: 'Consultation request submitted successfully',
            data: consultation,
        });
    } catch (err) {
        next(err);
    }
};

exports.getConsultations = async (req, res, next) => {
    try {
        const { status, search } = req.query;

        let query = supabase.from('consultations').select('*').order('submitted_at', { ascending: false });
        if (status && status !== 'All') query = query.eq('status', status);

        const { data: consultations, error } = await query;
        if (error) return res.status(500).json({ success: false, message: error.message });

        let list = consultations || [];
        if (search) {
            const s = search.toLowerCase();
            list = list.filter(
                (c) =>
                    c.student_name?.toLowerCase().includes(s) ||
                    c.parent_name?.toLowerCase().includes(s) ||
                    c.contact_number?.includes(s) ||
                    c.stream?.toLowerCase().includes(s)
            );
        }

        return res.status(200).json({ success: true, count: list.length, data: list });
    } catch (err) {
        next(err);
    }
};

exports.updateConsultationStatus = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { status, follow_up_date, follow_up_notes, converted_student_id } = req.body;

        const { data: existing } = await supabase.from('consultations').select('*').eq('id', id).maybeSingle();
        if (!existing) return res.status(404).json({ success: false, message: 'Enquiry not found' });

        const updates = { updated_at: new Date().toISOString() };
        if (status) updates.status = status;
        if (follow_up_date !== undefined) updates.follow_up_date = follow_up_date || null;
        if (follow_up_notes !== undefined) updates.follow_up_notes = follow_up_notes || null;
        if (converted_student_id !== undefined) updates.converted_student_id = converted_student_id || null;

        if (follow_up_notes || status) {
            const history = Array.isArray(existing.follow_up_history) ? existing.follow_up_history : [];
            history.unshift({
                note: follow_up_notes || `Status updated to ${status}`,
                status: status || existing.status,
                follow_up_date: follow_up_date || existing.follow_up_date || null,
                by: req.user?.name || req.user?.username || 'Staff',
                at: new Date().toISOString(),
            });
            updates.follow_up_history = history.slice(0, 30);
        }

        const { data: consultation, error } = await supabase
            .from('consultations')
            .update(updates)
            .eq('id', id)
            .select('*')
            .single();

        if (error) return res.status(400).json({ success: false, message: error.message });

        await logActivity(req, 'ENQUIRY_UPDATED', 'consultation', id, { status: consultation.status });
        return res.status(200).json({
            success: true,
            message: `Enquiry updated (${consultation.status})`,
            data: consultation,
        });
    } catch (err) {
        next(err);
    }
};

exports.deleteConsultation = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { error } = await supabase.from('consultations').delete().eq('id', id);
        if (error) return res.status(400).json({ success: false, message: error.message });
        await logActivity(req, 'ENQUIRY_DELETED', 'consultation', id, {});
        return res.status(200).json({ success: true, message: 'Enquiry deleted' });
    } catch (err) {
        next(err);
    }
};
