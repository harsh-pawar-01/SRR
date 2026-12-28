/**
 * studentPortalController.js
 * Student self-service endpoints: my courses/teachers/progress, leave requests,
 * contact teacher/reception messages, and feedback.
 */

const { z } = require('zod');
const supabase = require('../config/supabase');
const { notifyUsers, notifyRole } = require('../utils/notificationHelper');

exports.studentLeaveSchema = z.object({
    body: z
        .object({
            from_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            to_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            reason: z.string().min(3, 'Please provide a reason').trim(),
        })
        .refine((d) => d.to_date >= d.from_date, {
            message: 'End date must be on or after start date',
            path: ['to_date'],
        }),
});

exports.messageSchema = z.object({
    body: z.object({
        recipient_type: z.enum(['teacher', 'reception', 'admin']),
        recipient_user_id: z.string().uuid().optional().nullable().or(z.literal('')),
        subject: z.string().min(2, 'Subject is required').trim(),
        message: z.string().min(3, 'Message is required').trim(),
    }),
});

exports.replySchema = z.object({
    body: z.object({
        reply_text: z.string().min(1, 'Reply cannot be empty').trim(),
        status: z.enum(['Replied', 'Closed']).default('Replied'),
    }),
});

exports.feedbackSchema = z.object({
    body: z.object({
        category: z.enum(['General', 'Teaching', 'Course Content', 'Facilities', 'Support', 'Other']).default('General'),
        subject_name: z.string().optional().nullable(),
        rating: z.coerce.number().int().min(1).max(5),
        comment: z.string().min(3, 'Please share your feedback').trim(),
        is_anonymous: z.boolean().default(false),
    }),
});

/**
 * @desc    Get student's enrolled course, batch, subject teachers & syllabus progress
 * @route   GET /api/student-portal/academics
 * @access  Private (Student)
 */
exports.getMyAcademics = async (req, res, next) => {
    try {
        if (!req.user.studentId) {
            return res.status(404).json({ success: false, message: 'Student profile not found' });
        }

        const { data: student, error } = await supabase
            .from('students')
            .select(`
                id, student_code, class_grade, course_id, batch_id,
                courses (id, code, name, description, duration_months, base_fee),
                batches (
                    id, code, name, academic_year, class_grade, timings, classroom,
                    batch_teachers (
                        id, subject_name,
                        users (id, name, subject, phone, email, qualification)
                    )
                )
            `)
            .eq('id', req.user.studentId)
            .single();

        if (error) return res.status(500).json({ success: false, message: error.message });

        const grade = student?.class_grade || '11th';
        const [{ data: syllabus }, { data: subjects }] = await Promise.all([
            supabase.from('syllabus').select('*').eq('class_grade', grade).order('completed_at', { ascending: false }),
            supabase.from('subjects').select('*').eq('is_archived', false),
        ]);

        const bySubject = {};
        for (const ch of syllabus || []) {
            if (!bySubject[ch.subject]) bySubject[ch.subject] = [];
            bySubject[ch.subject].push(ch);
        }

        const teachers = (student?.batches?.batch_teachers || []).map((bt) => ({
            assignment_id: bt.id,
            subject_name: bt.subject_name,
            teacher_id: bt.users?.id,
            name: bt.users?.name,
            qualification: bt.users?.qualification,
            phone: bt.users?.phone,
            email: bt.users?.email,
        }));

        const targetPerSubject = 15;
        const subjectProgress = (subjects || [])
            .filter((s) => !student.course_id || !s.course_id || s.course_id === student.course_id)
            .map((s) => {
                const completed = (bySubject[s.name] || []).length;
                return {
                    id: s.id,
                    name: s.name,
                    code: s.code,
                    completedChapters: completed,
                    percentage: Math.min(100, Math.round((completed / Math.max(completed, targetPerSubject)) * 100)),
                    chapters: bySubject[s.name] || [],
                };
            });

        return res.status(200).json({
            success: true,
            data: {
                student,
                teachers,
                syllabus: syllabus || [],
                subjectProgress,
            },
        });
    } catch (err) {
        next(err);
    }
};

// ==================== STUDENT LEAVES ====================
exports.getStudentLeaves = async (req, res, next) => {
    try {
        let query = supabase
            .from('student_leaves')
            .select('*, students(id, student_code, class_grade, batch_id, users(name, username))')
            .order('created_at', { ascending: false });

        if (req.user.role === 'student') {
            query = query.eq('student_id', req.user.studentId);
        } else if (req.user.role === 'teacher') {
            const assigned = req.user.assignedBatchIds || [];
            if (assigned.length === 0) return res.status(200).json({ success: true, count: 0, data: [] });
            query = query.in('batch_id', assigned);
        }

        const { data, error } = await query;
        if (error) return res.status(500).json({ success: false, message: error.message });
        return res.status(200).json({ success: true, count: (data || []).length, data: data || [] });
    } catch (err) {
        next(err);
    }
};

exports.createStudentLeave = async (req, res, next) => {
    try {
        const { from_date, to_date, reason } = req.body;
        const days = Math.max(1, Math.ceil((new Date(to_date) - new Date(from_date)) / 86400000) + 1);

        const { data, error } = await supabase
            .from('student_leaves')
            .insert({
                student_id: req.user.studentId,
                batch_id: req.user.batchId || null,
                from_date,
                to_date,
                days,
                reason,
                status: 'Pending',
            })
            .select('*')
            .single();

        if (error) return res.status(400).json({ success: false, message: error.message });

        await notifyRole('reception', {
            title: 'Student Leave Request',
            message: `${req.user.name || req.user.username} requested ${days} day(s) leave (${from_date} to ${to_date}).`,
            type: 'leave',
            link_tab: 'leaves',
        });

        return res.status(201).json({ success: true, message: 'Leave request submitted', data });
    } catch (err) {
        next(err);
    }
};

exports.reviewStudentLeave = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { status, review_remark } = req.body;
        if (!['Approved', 'Rejected'].includes(status)) {
            return res.status(400).json({ success: false, message: 'Invalid status' });
        }

        const { data: leave } = await supabase
            .from('student_leaves')
            .select('*, students(user_id)')
            .eq('id', id)
            .maybeSingle();

        if (!leave) return res.status(404).json({ success: false, message: 'Leave request not found' });

        if (req.user.role === 'teacher') {
            const assigned = req.user.assignedBatchIds || [];
            if (!leave.batch_id || !assigned.includes(leave.batch_id)) {
                return res.status(403).json({ success: false, message: 'Access denied: Student is not in your assigned batches' });
            }
        }

        const { data, error } = await supabase
            .from('student_leaves')
            .update({
                status,
                review_remark: review_remark || null,
                reviewed_by: req.user.id,
                reviewed_at: new Date().toISOString(),
            })
            .eq('id', id)
            .select('*')
            .single();

        if (error) return res.status(400).json({ success: false, message: error.message });

        if (leave.students?.user_id) {
            await notifyUsers([leave.students.user_id], {
                title: `Leave Request ${status}`,
                message: review_remark || `Your leave request (${leave.from_date} to ${leave.to_date}) was ${status.toLowerCase()}.`,
                type: 'leave',
                link_tab: 'connect',
            });
        }

        return res.status(200).json({ success: true, message: `Leave marked ${status}`, data });
    } catch (err) {
        next(err);
    }
};

// ==================== MESSAGES (CONTACT TEACHER / RECEPTION) ====================
exports.getMessages = async (req, res, next) => {
    try {
        let query = supabase
            .from('support_messages')
            .select('*')
            .order('created_at', { ascending: false });

        if (req.user.role === 'student') {
            query = query.eq('sender_user_id', req.user.id);
        } else if (req.user.role === 'teacher') {
            query = query.eq('recipient_type', 'teacher').eq('recipient_user_id', req.user.id);
        } else if (req.user.role === 'reception') {
            query = query.eq('recipient_type', 'reception');
        }

        const { data, error } = await query;
        if (error) return res.status(500).json({ success: false, message: error.message });
        return res.status(200).json({ success: true, count: (data || []).length, data: data || [] });
    } catch (err) {
        next(err);
    }
};

exports.createMessage = async (req, res, next) => {
    try {
        const { recipient_type, recipient_user_id, subject, message } = req.body;
        const { data, error } = await supabase
            .from('support_messages')
            .insert({
                sender_user_id: req.user.id,
                sender_name: req.user.name || req.user.username,
                sender_role: req.user.role,
                student_id: req.user.studentId || null,
                recipient_type,
                recipient_user_id: recipient_type === 'teacher' ? recipient_user_id || null : null,
                subject,
                message,
                status: 'Open',
            })
            .select('*')
            .single();

        if (error) return res.status(400).json({ success: false, message: error.message });

        if (recipient_type === 'teacher' && recipient_user_id) {
            await notifyUsers([recipient_user_id], {
                title: `Student Message: ${subject}`,
                message: `${req.user.name}: ${message.slice(0, 120)}`,
                type: 'info',
                link_tab: 'notices',
            });
        } else {
            await notifyRole(recipient_type === 'admin' ? 'admin' : 'reception', {
                title: `Student Message: ${subject}`,
                message: `${req.user.name}: ${message.slice(0, 120)}`,
                type: 'info',
            });
        }

        return res.status(201).json({ success: true, message: 'Message sent successfully', data });
    } catch (err) {
        next(err);
    }
};

exports.replyMessage = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { reply_text, status } = req.body;
        const { data: msg } = await supabase.from('support_messages').select('*').eq('id', id).maybeSingle();
        if (!msg) return res.status(404).json({ success: false, message: 'Message not found' });

        if (req.user.role === 'teacher' && msg.recipient_user_id !== req.user.id) {
            return res.status(403).json({ success: false, message: 'Access denied' });
        }

        const { data, error } = await supabase
            .from('support_messages')
            .update({
                reply_text,
                status,
                replied_by: req.user.id,
                replied_by_name: req.user.name || req.user.username,
                replied_at: new Date().toISOString(),
            })
            .eq('id', id)
            .select('*')
            .single();

        if (error) return res.status(400).json({ success: false, message: error.message });

        await notifyUsers([msg.sender_user_id], {
            title: `Reply: ${msg.subject}`,
            message: `${req.user.name || 'Staff'}: ${reply_text.slice(0, 120)}`,
            type: 'info',
            link_tab: 'connect',
        });

        return res.status(200).json({ success: true, message: 'Reply sent', data });
    } catch (err) {
        next(err);
    }
};

// ==================== FEEDBACK ====================
exports.getFeedback = async (req, res, next) => {
    try {
        let query = supabase
            .from('student_feedback')
            .select('*, students(student_code, class_grade, users(name))')
            .order('created_at', { ascending: false });

        if (req.user.role === 'student') {
            query = query.eq('student_id', req.user.studentId);
        }

        const { data, error } = await query;
        if (error) return res.status(500).json({ success: false, message: error.message });

        const sanitized = (data || []).map((f) =>
            req.user.role !== 'student' && f.is_anonymous
                ? { ...f, students: { student_code: 'ANONYMOUS', class_grade: f.students?.class_grade, users: { name: 'Anonymous Student' } } }
                : f
        );

        return res.status(200).json({ success: true, count: sanitized.length, data: sanitized });
    } catch (err) {
        next(err);
    }
};

exports.createFeedback = async (req, res, next) => {
    try {
        const { category, subject_name, rating, comment, is_anonymous } = req.body;
        const { data, error } = await supabase
            .from('student_feedback')
            .insert({
                student_id: req.user.studentId,
                category,
                subject_name: subject_name || null,
                rating,
                comment,
                is_anonymous: Boolean(is_anonymous),
            })
            .select('*')
            .single();

        if (error) return res.status(400).json({ success: false, message: error.message });
        return res.status(201).json({ success: true, message: 'Thank you for your feedback!', data });
    } catch (err) {
        next(err);
    }
};
