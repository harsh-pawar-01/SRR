/**
 * examController.js
 * Exams CRUD, scheduling, marks entry, admin approval/publish, grades & report cards.
 */

const { z } = require('zod');
const supabase = require('../config/supabase');
const { computeGrade } = require('../utils/grading');
const { logActivity } = require('../utils/activityLogger');
const { notifyRole, notifyBatchStudents } = require('../utils/notificationHelper');

exports.createExamSchema = z.object({
    body: z.object({
        name: z.string().min(2, 'Exam name is required').trim(),
        term: z.string().optional().nullable(),
        course_id: z.string().uuid().optional().nullable().or(z.literal('')),
        batch_id: z.string().uuid().optional().nullable().or(z.literal('')),
        subject_id: z.string().uuid().optional().nullable().or(z.literal('')),
        subject_name: z.string().min(2, 'Subject name is required').trim(),
        exam_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Exam date must be YYYY-MM-DD'),
        start_time: z.string().optional().nullable(),
        end_time: z.string().optional().nullable(),
        max_marks: z.coerce.number().positive('Max marks must be greater than 0'),
        passing_marks: z.coerce.number().min(0).default(35),
        classroom: z.string().optional().nullable(),
        instructions: z.string().optional().nullable(),
    }),
});

exports.updateExamSchema = z.object({
    body: z.object({
        name: z.string().min(2).trim().optional(),
        term: z.string().optional().nullable(),
        course_id: z.string().uuid().optional().nullable().or(z.literal('')),
        batch_id: z.string().uuid().optional().nullable().or(z.literal('')),
        subject_id: z.string().uuid().optional().nullable().or(z.literal('')),
        subject_name: z.string().min(2).trim().optional(),
        exam_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        start_time: z.string().optional().nullable(),
        end_time: z.string().optional().nullable(),
        max_marks: z.coerce.number().positive().optional(),
        passing_marks: z.coerce.number().min(0).optional(),
        classroom: z.string().optional().nullable(),
        instructions: z.string().optional().nullable(),
        is_archived: z.boolean().optional(),
    }),
});

exports.examMarksSchema = z.object({
    body: z.object({
        entries: z
            .array(
                z.object({
                    studentId: z.string().uuid(),
                    marksObtained: z.coerce.number().min(0),
                    remarks: z.string().optional().nullable(),
                })
            )
            .min(1, 'At least one student score is required'),
    }),
});

exports.getExams = async (req, res, next) => {
    try {
        const { batch_id, status, include_archived } = req.query;
        let query = supabase
            .from('exams')
            .select(`
                *,
                courses (id, name, code),
                batches (id, name, code),
                marks (id, student_id, marks_obtained, total_marks, grade, remarks, status, students(id, student_code, users(name, username)))
            `)
            .order('exam_date', { ascending: false });

        if (include_archived !== 'true') query = query.eq('is_archived', false);
        if (batch_id && batch_id !== 'All') query = query.eq('batch_id', batch_id);
        if (status && status !== 'All') query = query.eq('status', status);

        if (req.user.role === 'student') {
            if (req.user.batchId) {
                query = query.or(`batch_id.eq.${req.user.batchId},batch_id.is.null`);
            }
        } else if (req.user.role === 'teacher') {
            const assigned = req.user.assignedBatchIds || [];
            if (assigned.length > 0) {
                query = query.in('batch_id', assigned);
            }
        }

        const { data, error } = await query;
        if (error) return res.status(500).json({ success: false, message: error.message });

        const enriched = (data || []).map((ex) => {
            const marksArr = ex.marks || [];
            const avg =
                marksArr.length > 0
                    ? Math.round((marksArr.reduce((s, m) => s + Number(m.marks_obtained), 0) / marksArr.length) * 10) / 10
                    : null;
            const passed = marksArr.filter((m) => Number(m.marks_obtained) >= Number(ex.passing_marks || 0)).length;
            return {
                ...ex,
                entries_count: marksArr.length,
                average_marks: avg,
                passed_count: passed,
            };
        });

        return res.status(200).json({ success: true, count: enriched.length, data: enriched });
    } catch (err) {
        next(err);
    }
};

exports.createExam = async (req, res, next) => {
    try {
        const body = req.body;
        if (body.passing_marks > body.max_marks) {
            return res.status(400).json({
                success: false,
                message: 'Passing marks cannot exceed max marks',
            });
        }

        // Teachers may only create tests for their own subject and assigned batches
        if (req.user.role === 'teacher') {
            const assigned = req.user.assignedBatchIds || [];
            if (!body.batch_id || !assigned.includes(body.batch_id)) {
                return res.status(403).json({
                    success: false,
                    message: 'Teachers can only create tests for their assigned batches',
                });
            }
            if (req.user.subject && body.subject_name !== req.user.subject) {
                body.subject_name = req.user.subject;
            }
        }

        const payload = {
            name: body.name,
            term: body.term || null,
            course_id: body.course_id || null,
            batch_id: body.batch_id || null,
            subject_id: body.subject_id || null,
            subject_name: body.subject_name,
            exam_date: body.exam_date,
            start_time: body.start_time || null,
            end_time: body.end_time || null,
            max_marks: body.max_marks,
            passing_marks: body.passing_marks,
            classroom: body.classroom || null,
            instructions: body.instructions || null,
            status: 'Scheduled',
            created_by: req.user.id,
        };

        const { data, error } = await supabase.from('exams').insert(payload).select('*').single();
        if (error) return res.status(400).json({ success: false, message: error.message });

        await logActivity(req, 'EXAM_CREATED', 'exam', data.id, {
            name: data.name,
            subject: data.subject_name,
            exam_date: data.exam_date,
        });

        return res.status(201).json({ success: true, message: 'Exam scheduled successfully', data });
    } catch (err) {
        next(err);
    }
};

exports.updateExam = async (req, res, next) => {
    try {
        const { id } = req.params;
        const updates = { ...req.body, updated_at: new Date().toISOString() };
        ['course_id', 'batch_id', 'subject_id', 'start_time', 'end_time'].forEach((k) => {
            if (updates[k] === '') updates[k] = null;
        });

        const { data, error } = await supabase.from('exams').update(updates).eq('id', id).select('*').maybeSingle();
        if (error || !data) return res.status(400).json({ success: false, message: error?.message || 'Exam not found' });

        await logActivity(req, 'EXAM_UPDATED', 'exam', id, updates);
        return res.status(200).json({ success: true, message: 'Exam updated', data });
    } catch (err) {
        next(err);
    }
};

exports.saveExamMarks = async (req, res, next) => {
    try {
        const { id: examId } = req.params;
        const { entries } = req.body;

        const { data: exam } = await supabase.from('exams').select('*').eq('id', examId).maybeSingle();
        if (!exam) return res.status(404).json({ success: false, message: 'Exam not found' });

        if (req.user.role === 'teacher' && req.user.subject && req.user.subject !== exam.subject_name) {
            return res.status(403).json({
                success: false,
                message: `Only ${exam.subject_name} teacher or admin can enter marks for this exam`,
            });
        }

        const markStatus = req.user.role === 'admin' ? (exam.status === 'Published' ? 'Published' : 'Approved') : 'Submitted';
        const rows = [];
        for (const e of entries) {
            if (e.marksObtained > Number(exam.max_marks)) {
                return res.status(400).json({
                    success: false,
                    message: `Marks (${e.marksObtained}) exceed exam max marks (${exam.max_marks})`,
                });
            }
            rows.push({
                exam_id: examId,
                student_id: e.studentId,
                test_name: exam.name,
                subject: exam.subject_name,
                marks_obtained: e.marksObtained,
                total_marks: exam.max_marks,
                grade: computeGrade(e.marksObtained, exam.max_marks),
                remarks: e.remarks || null,
                status: markStatus,
                submitted_by: req.user.id,
                date: exam.exam_date,
                updated_at: new Date().toISOString(),
            });
        }

        // Replace existing marks for these students in this exam
        const studentIds = entries.map((e) => e.studentId);
        await supabase.from('marks').delete().eq('exam_id', examId).in('student_id', studentIds);

        const { data: inserted, error } = await supabase.from('marks').insert(rows).select('*');
        if (error) return res.status(400).json({ success: false, message: error.message });

        if (req.user.role === 'teacher' && exam.status === 'Scheduled') {
            await supabase
                .from('exams')
                .update({
                    status: 'Submitted',
                    submitted_by: req.user.id,
                    submitted_at: new Date().toISOString(),
                })
                .eq('id', examId);
        }

        await logActivity(req, 'EXAM_MARKS_SAVED', 'exam', examId, { count: inserted.length });
        return res.status(200).json({
            success: true,
            message: `Saved marks for ${inserted.length} student(s)`,
            data: inserted,
        });
    } catch (err) {
        next(err);
    }
};

exports.submitExamForApproval = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { data: exam } = await supabase.from('exams').select('*').eq('id', id).maybeSingle();
        if (!exam) return res.status(404).json({ success: false, message: 'Exam not found' });

        if (req.user.role === 'teacher') {
            const assigned = req.user.assignedBatchIds || [];
            if (exam.created_by !== req.user.id && !assigned.includes(exam.batch_id)) {
                return res.status(403).json({ success: false, message: 'Access denied' });
            }
        }

        const now = new Date().toISOString();
        const { data: updated, error } = await supabase
            .from('exams')
            .update({ status: 'Submitted', submitted_by: req.user.id, submitted_at: now, updated_at: now })
            .eq('id', id)
            .select('*')
            .single();

        if (error) return res.status(400).json({ success: false, message: error.message });

        await supabase.from('marks').update({ status: 'Submitted', updated_at: now }).eq('exam_id', id);

        await notifyRole('admin', {
            title: `Exam Results Submitted: ${exam.name}`,
            message: `${req.user.name || 'Teacher'} submitted ${exam.subject_name} results for approval.`,
            type: 'exam',
            link_tab: 'exams',
        });

        await logActivity(req, 'EXAM_SUBMITTED', 'exam', id, { name: exam.name });
        return res.status(200).json({
            success: true,
            message: 'Results submitted for admin approval',
            data: updated,
        });
    } catch (err) {
        next(err);
    }
};

exports.changeExamStatus = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { status } = req.body;
        if (!['Scheduled', 'Submitted', 'Approved', 'Published'].includes(status)) {
            return res.status(400).json({ success: false, message: 'Invalid exam status' });
        }

        const now = new Date().toISOString();
        const updates = { status, updated_at: now };
        if (status === 'Approved') {
            updates.approved_by = req.user.id;
            updates.approved_at = now;
        }
        if (status === 'Published') {
            if (!updates.approved_by) {
                updates.approved_by = req.user.id;
                updates.approved_at = now;
            }
            updates.published_at = now;
        }

        const { data: exam, error } = await supabase.from('exams').update(updates).eq('id', id).select('*').maybeSingle();
        if (error || !exam) return res.status(404).json({ success: false, message: 'Exam not found' });

        // Cascade status to linked marks
        if (status === 'Approved' || status === 'Published') {
            await supabase
                .from('marks')
                .update({ status, approved_by: req.user.id, updated_at: now })
                .eq('exam_id', id);
        }

        await logActivity(req, `EXAM_${status.toUpperCase()}`, 'exam', id, { name: exam.name });
        if (status === 'Published' && exam.batch_id) {
            await notifyBatchStudents([exam.batch_id], {
                title: `Exam Results Published: ${exam.name}`,
                message: `${exam.subject_name} marks and grades are now available.`,
                type: 'exam',
                link_tab: 'marks',
            });
        }
        return res.status(200).json({
            success: true,
            message: `Exam '${exam.name}' marked as ${status}`,
            data: exam,
        });
    } catch (err) {
        next(err);
    }
};

exports.getReportCard = async (req, res, next) => {
    try {
        const { studentId } = req.params;
        const targetId = studentId === 'me' ? req.user.studentId : studentId;

        if (req.user.role === 'student' && req.user.studentId !== targetId) {
            return res.status(403).json({ success: false, message: 'Access denied' });
        }
        if (req.user.role === 'teacher') {
            const assigned = req.user.assignedBatchIds || [];
            const { data: stRow } = await supabase.from('students').select('batch_id').eq('id', targetId).maybeSingle();
            let allowed = Boolean(stRow?.batch_id && assigned.includes(stRow.batch_id));
            if (!allowed && assigned.length > 0) {
                const { data: m } = await supabase.from('batch_students').select('id').eq('student_id', targetId).in('batch_id', assigned).maybeSingle();
                allowed = Boolean(m);
            }
            if (!allowed) {
                return res.status(403).json({ success: false, message: 'Access denied: Student is not in your assigned batches' });
            }
        }

        const { data: student, error: stErr } = await supabase
            .from('students')
            .select(`
                id, student_code, class_grade, parent_name, college_name, dob, admission_date,
                users (name, username, email, phone),
                courses (name, code),
                batches (name, code, academic_year)
            `)
            .eq('id', targetId)
            .maybeSingle();

        if (stErr || !student) {
            return res.status(404).json({ success: false, message: 'Student not found' });
        }

        let marksQuery = supabase
            .from('marks')
            .select('*')
            .eq('student_id', targetId)
            .order('date', { ascending: false });

        if (req.user.role === 'student') {
            marksQuery = marksQuery.eq('status', 'Published');
        }

        const { data: marks } = await marksQuery;
        const rows = (marks || []).map((m) => {
            const pct = Number(m.total_marks) > 0 ? Math.round((Number(m.marks_obtained) / Number(m.total_marks)) * 1000) / 10 : 0;
            return {
                ...m,
                percentage: pct,
                grade: m.grade || computeGrade(m.marks_obtained, m.total_marks),
            };
        });

        const totalObtained = rows.reduce((s, m) => s + Number(m.marks_obtained), 0);
        const totalMax = rows.reduce((s, m) => s + Number(m.total_marks), 0);
        const overallPct = totalMax > 0 ? Math.round((totalObtained / totalMax) * 1000) / 10 : 0;

        const { data: settings } = await supabase.from('academy_settings').select('*').eq('id', 1).maybeSingle();

        return res.status(200).json({
            success: true,
            data: {
                student,
                results: rows,
                summary: {
                    totalExams: rows.length,
                    totalObtained,
                    totalMax,
                    overallPercentage: overallPct,
                    overallGrade: computeGrade(totalObtained, totalMax),
                },
                settings: settings || null,
            },
        });
    } catch (err) {
        next(err);
    }
};
