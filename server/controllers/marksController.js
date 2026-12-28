/**
 * marksController.js
 * Test marks entry, subject/batch security, grading, and performance records.
 */

const { z } = require('zod');
const supabase = require('../config/supabase');
const { computeGrade } = require('../utils/grading');
const { logActivity } = require('../utils/activityLogger');

exports.marksEntrySchema = z.object({
    body: z
        .object({
            testName: z.string().min(2, 'Test name is required').trim(),
            subject: z.string().min(2, 'Subject is required').trim(),
            totalMarks: z.coerce.number().positive('Total marks must be greater than 0'),
            date: z.string().optional(),
            examId: z.string().uuid().optional().nullable(),
            remarks: z.string().optional().nullable(),
            studentId: z.string().uuid().optional(),
            marksObtained: z.coerce.number().min(0).optional(),
            entries: z
                .array(
                    z.object({
                        studentId: z.string().uuid(),
                        marksObtained: z.coerce.number().min(0),
                        remarks: z.string().optional().nullable(),
                    })
                )
                .optional(),
        })
        .refine(
            (data) =>
                (data.studentId !== undefined && data.marksObtained !== undefined) ||
                (Array.isArray(data.entries) && data.entries.length > 0),
            {
                message: 'Must provide either studentId with marksObtained, or an entries array',
            }
        ),
});

/**
 * @desc    Record test marks
 * @route   POST /api/marks
 * @access  Private (Admin, Reception with can_enter_marks, Teacher for own subject)
 */
exports.addMarks = async (req, res, next) => {
    try {
        const { testName, subject, totalMarks, date, examId, remarks, studentId, marksObtained, entries } = req.body;

        if (req.user.role === 'teacher') {
            if (req.user.subject !== subject) {
                return res.status(403).json({
                    success: false,
                    message: `Teachers are only permitted to enter marks for their assigned subject (${req.user.subject})`,
                });
            }
            const assigned = req.user.assignedBatchIds || [];
            if (assigned.length === 0) {
                return res.status(403).json({
                    success: false,
                    message: 'No batches are assigned to your account',
                });
            }
            const targetIds = (Array.isArray(entries) && entries.length > 0 ? entries.map((e) => e.studentId) : [studentId]).filter(Boolean);
            const { data: stRows } = await supabase.from('students').select('id, batch_id').in('id', targetIds);
            const unauthorized = (stRows || []).some((s) => !s.batch_id || !assigned.includes(s.batch_id));
            if (unauthorized) {
                return res.status(403).json({
                    success: false,
                    message: 'You can only enter marks for students in your assigned batches',
                });
            }
        }

        const markDate = date || new Date().toISOString().split('T')[0];
        const status = req.user.role === 'teacher' && examId ? 'Submitted' : 'Published';
        const rowsToInsert = [];

        const list =
            Array.isArray(entries) && entries.length > 0
                ? entries
                : [{ studentId, marksObtained, remarks }];

        for (const entry of list) {
            if (entry.marksObtained > totalMarks) {
                return res.status(400).json({
                    success: false,
                    message: `Marks obtained (${entry.marksObtained}) cannot exceed total marks (${totalMarks})`,
                });
            }
            rowsToInsert.push({
                student_id: entry.studentId,
                exam_id: examId || null,
                test_name: testName.trim(),
                subject: subject.trim(),
                marks_obtained: entry.marksObtained,
                total_marks: totalMarks,
                grade: computeGrade(entry.marksObtained, totalMarks),
                remarks: entry.remarks || remarks || null,
                status,
                submitted_by: req.user.id,
                date: markDate,
            });
        }

        const { data: inserted, error } = await supabase
            .from('marks')
            .insert(rowsToInsert)
            .select('*');

        if (error) {
            return res.status(400).json({ success: false, message: error.message });
        }

        await logActivity(req, 'MARKS_RECORDED', 'marks', examId || null, {
            testName,
            subject,
            count: inserted.length,
        });

        return res.status(201).json({
            success: true,
            message: `Recorded marks for ${inserted.length} student(s) successfully`,
            data: inserted,
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Get marks records (Student own published; Teacher own subject/batches; Admin/Reception all)
 * @route   GET /api/marks
 * @access  Private
 */
exports.getMarks = async (req, res, next) => {
    try {
        const { student_id, subject, exam_id } = req.query;

        let query = supabase
            .from('marks')
            .select(`
                id,
                student_id,
                exam_id,
                test_name,
                subject,
                marks_obtained,
                total_marks,
                grade,
                remarks,
                status,
                date,
                students (
                    id,
                    student_code,
                    class_grade,
                    batch_id,
                    users (name, username)
                )
            `)
            .order('date', { ascending: false });

        if (req.user.role === 'student') {
            if (!req.user.studentId) {
                return res.status(404).json({ success: false, message: 'Student profile not linked to user account' });
            }
            query = query.eq('student_id', req.user.studentId).eq('status', 'Published');
        } else if (req.user.role === 'teacher') {
            if (req.user.subject) query = query.eq('subject', req.user.subject);
            if (student_id) query = query.eq('student_id', student_id);
            if (exam_id) query = query.eq('exam_id', exam_id);
        } else {
            if (student_id) query = query.eq('student_id', student_id);
            if (subject) query = query.eq('subject', subject);
            if (exam_id) query = query.eq('exam_id', exam_id);
        }

        const { data: marks, error } = await query;

        if (error) {
            return res.status(500).json({ success: false, message: error.message });
        }

        let filtered = marks || [];
        if (req.user.role === 'teacher') {
            const assigned = req.user.assignedBatchIds || [];
            filtered = assigned.length === 0 ? [] : filtered.filter((m) => assigned.includes(m.students?.batch_id));
        }

        return res.status(200).json({
            success: true,
            count: filtered.length,
            data: filtered,
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Delete a mark entry
 * @route   DELETE /api/marks/:id
 * @access  Private (Admin, Reception with can_enter_marks, Teacher own subject)
 */
exports.deleteMark = async (req, res, next) => {
    try {
        const { id } = req.params;

        const { data: mark } = await supabase
            .from('marks')
            .select('id, subject')
            .eq('id', id)
            .maybeSingle();

        if (!mark) {
            return res.status(404).json({ success: false, message: 'Mark entry not found' });
        }

        if (req.user.role === 'teacher' && req.user.subject !== mark.subject) {
            return res.status(403).json({
                success: false,
                message: `Teacher can only delete marks for their assigned subject (${req.user.subject})`,
            });
        }

        const { error } = await supabase.from('marks').delete().eq('id', id);

        if (error) {
            return res.status(500).json({ success: false, message: error.message });
        }

        await logActivity(req, 'MARK_DELETED', 'marks', id, { subject: mark.subject });

        return res.status(200).json({
            success: true,
            message: 'Mark entry deleted successfully',
        });
    } catch (err) {
        next(err);
    }
};
