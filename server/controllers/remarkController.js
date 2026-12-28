/**
 * remarkController.js
 * DB-backed teacher remarks on student academic performance.
 */

const { z } = require('zod');
const supabase = require('../config/supabase');
const { notifyUsers } = require('../utils/notificationHelper');

exports.createRemarkSchema = z.object({
    body: z.object({
        student_id: z.string().uuid('Valid student is required'),
        subject_name: z.string().min(1).trim().optional(),
        remark: z.string().min(3, 'Remark cannot be empty').trim(),
    }),
});

exports.getRemarks = async (req, res, next) => {
    try {
        const { student_id } = req.query;
        let query = supabase
            .from('student_remarks')
            .select('*, students(id, student_code, class_grade, batch_id, users(name, username))')
            .order('created_at', { ascending: false });

        if (req.user.role === 'student') {
            query = query.eq('student_id', req.user.studentId);
        } else if (req.user.role === 'teacher') {
            query = query.eq('teacher_id', req.user.id);
            if (student_id) query = query.eq('student_id', student_id);
        } else if (student_id) {
            query = query.eq('student_id', student_id);
        }

        const { data, error } = await query;
        if (error) return res.status(500).json({ success: false, message: error.message });
        return res.status(200).json({ success: true, count: (data || []).length, data: data || [] });
    } catch (err) {
        next(err);
    }
};

exports.createRemark = async (req, res, next) => {
    try {
        const { student_id, subject_name, remark } = req.body;
        const { data: student } = await supabase
            .from('students')
            .select('id, user_id, batch_id')
            .eq('id', student_id)
            .maybeSingle();

        if (!student) return res.status(404).json({ success: false, message: 'Student not found' });

        if (req.user.role === 'teacher') {
            const assigned = req.user.assignedBatchIds || [];
            if (!student.batch_id || !assigned.includes(student.batch_id)) {
                return res.status(403).json({
                    success: false,
                    message: 'You can only post remarks for students in your assigned batches',
                });
            }
        }

        const finalSubject = req.user.role === 'teacher' && req.user.subject ? req.user.subject : subject_name || 'General';
        const { data, error } = await supabase
            .from('student_remarks')
            .insert({
                student_id,
                teacher_id: req.user.id,
                teacher_name: req.user.name || req.user.username,
                subject_name: finalSubject,
                remark,
            })
            .select('*, students(id, student_code, class_grade, users(name, username))')
            .single();

        if (error) return res.status(400).json({ success: false, message: error.message });

        await notifyUsers([student.user_id], {
            title: `New Remark in ${finalSubject}`,
            message: `${req.user.name || 'Faculty'}: ${remark.slice(0, 120)}`,
            type: 'info',
            link_tab: 'overview',
        });

        return res.status(201).json({ success: true, message: 'Remark published', data });
    } catch (err) {
        next(err);
    }
};

exports.deleteRemark = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { data: rem } = await supabase.from('student_remarks').select('id, teacher_id').eq('id', id).maybeSingle();
        if (!rem) return res.status(404).json({ success: false, message: 'Remark not found' });

        if (req.user.role !== 'admin' && rem.teacher_id !== req.user.id) {
            return res.status(403).json({ success: false, message: 'Access denied' });
        }

        await supabase.from('student_remarks').delete().eq('id', id);
        return res.status(200).json({ success: true, message: 'Remark deleted' });
    } catch (err) {
        next(err);
    }
};
