/**
 * assignmentController.js
 * Homework & assignments with deadlines, student submissions, marks, and feedback.
 */

const { z } = require('zod');
const supabase = require('../config/supabase');
const { uploadBuffer, createSignedUrl, removeFile } = require('../utils/storage');
const { logActivity } = require('../utils/activityLogger');
const { notifyBatchStudents, notifyUsers } = require('../utils/notificationHelper');

exports.gradeSubmissionSchema = z.object({
    body: z.object({
        marksObtained: z.coerce.number().min(0, 'Marks must be 0 or higher'),
        feedback: z.string().optional().nullable(),
        status: z.enum(['Graded', 'Resubmit']).default('Graded'),
    }),
});

exports.getAssignments = async (req, res, next) => {
    try {
        const { batch_id, subject_name } = req.query;

        let query = supabase
            .from('assignments')
            .select(`
                *,
                batches (id, name, code),
                assignment_submissions (
                    id, student_id, status, marks_obtained, submitted_at
                )
            `)
            .eq('is_active', true)
            .order('due_date', { ascending: true });

        if (batch_id && batch_id !== 'All') query = query.eq('batch_id', batch_id);
        if (subject_name && subject_name !== 'All') query = query.eq('subject_name', subject_name);

        if (req.user.role === 'teacher') {
            const assigned = req.user.assignedBatchIds || [];
            if (assigned.length > 0) {
                query = query.or(`created_by.eq.${req.user.id},batch_id.in.(${assigned.join(',')})`);
            } else {
                query = query.eq('created_by', req.user.id);
            }
        } else if (req.user.role === 'student') {
            if (!req.user.batchId) {
                return res.status(200).json({ success: true, count: 0, data: [] });
            }
            query = query.eq('batch_id', req.user.batchId);
        }

        const { data, error } = await query;
        if (error) return res.status(500).json({ success: false, message: error.message });

        const enriched = await Promise.all(
            (data || []).map(async (a) => {
                const subs = a.assignment_submissions || [];
                const mySub = req.user.role === 'student'
                    ? subs.find((s) => s.student_id === req.user.studentId) || null
                    : null;
                return {
                    ...a,
                    attachment_url: a.attachment_path ? await createSignedUrl(a.attachment_path, 3600) : null,
                    submissions_count: subs.length,
                    graded_count: subs.filter((s) => s.status === 'Graded').length,
                    my_submission: mySub,
                };
            })
        );

        return res.status(200).json({ success: true, count: enriched.length, data: enriched });
    } catch (err) {
        next(err);
    }
};

exports.createAssignment = async (req, res, next) => {
    try {
        const { title, description, subject_name, class_grade, batch_id, due_date, max_marks } = req.body;

        if (!title || title.trim().length < 2) {
            return res.status(400).json({ success: false, message: 'Assignment title is required' });
        }
        if (!batch_id) {
            return res.status(400).json({ success: false, message: 'Target batch is required' });
        }
        if (!due_date) {
            return res.status(400).json({ success: false, message: 'Due date is required' });
        }

        if (req.user.role === 'teacher') {
            const assigned = req.user.assignedBatchIds || [];
            if (!assigned.includes(batch_id)) {
                return res.status(403).json({
                    success: false,
                    message: 'You can only assign homework to your assigned batches',
                });
            }
        }

        const finalSubject =
            req.user.role === 'teacher' && req.user.subject ? req.user.subject : (subject_name || '').trim();
        if (!finalSubject) {
            return res.status(400).json({ success: false, message: 'Subject is required' });
        }

        let uploaded = null;
        if (req.file) {
            uploaded = await uploadBuffer(
                `assignments/${batch_id}`,
                req.file.originalname,
                req.file.buffer,
                req.file.mimetype
            );
        }

        const maxM = Number(max_marks) || 100;
        const { data: created, error } = await supabase
            .from('assignments')
            .insert({
                title: title.trim(),
                description: description ? description.trim() : null,
                subject_name: finalSubject,
                class_grade: class_grade || null,
                batch_id,
                due_date: new Date(due_date).toISOString(),
                max_marks: maxM > 0 ? maxM : 100,
                attachment_name: uploaded?.fileName || null,
                attachment_path: uploaded?.filePath || null,
                attachment_mime: uploaded?.mimeType || null,
                attachment_size: uploaded?.fileSize || null,
                created_by: req.user.id,
                created_by_name: req.user.name || req.user.username,
                is_active: true,
            })
            .select('*, batches(id, name, code)')
            .single();

        if (error) {
            if (uploaded?.filePath) await removeFile(uploaded.filePath).catch(() => {});
            return res.status(400).json({ success: false, message: error.message });
        }

        await notifyBatchStudents([batch_id], {
            title: `New Homework: ${created.title}`,
            message: `${finalSubject} • Due ${new Date(created.due_date).toLocaleDateString()}`,
            type: 'homework',
            link_tab: 'homework',
        });

        await logActivity(req, 'ASSIGNMENT_CREATED', 'assignment', created.id, {
            title: created.title,
            batch_id,
            subject: finalSubject,
        });

        return res.status(201).json({
            success: true,
            message: 'Homework assignment created',
            data: created,
        });
    } catch (err) {
        next(err);
    }
};

exports.getSubmissions = async (req, res, next) => {
    try {
        const { id: assignmentId } = req.params;
        const { data: assignment } = await supabase
            .from('assignments')
            .select('*')
            .eq('id', assignmentId)
            .maybeSingle();

        if (!assignment) return res.status(404).json({ success: false, message: 'Assignment not found' });

        if (req.user.role === 'teacher') {
            const assigned = req.user.assignedBatchIds || [];
            if (assignment.created_by !== req.user.id && !assigned.includes(assignment.batch_id)) {
                return res.status(403).json({ success: false, message: 'Access denied' });
            }
        }

        let q = supabase
            .from('assignment_submissions')
            .select(`
                *,
                students (
                    id, student_code, class_grade, user_id,
                    users (name, username)
                )
            `)
            .eq('assignment_id', assignmentId)
            .order('submitted_at', { ascending: false });

        if (req.user.role === 'student') {
            q = q.eq('student_id', req.user.studentId);
        }

        const { data, error } = await q;
        if (error) return res.status(500).json({ success: false, message: error.message });

        const withUrls = await Promise.all(
            (data || []).map(async (s) => ({
                ...s,
                download_url: s.file_path ? await createSignedUrl(s.file_path, 3600) : null,
            }))
        );

        return res.status(200).json({ success: true, count: withUrls.length, data: withUrls });
    } catch (err) {
        next(err);
    }
};

exports.submitAssignment = async (req, res, next) => {
    try {
        const { id: assignmentId } = req.params;
        const { submission_text } = req.body;

        if (!req.user.studentId) {
            return res.status(400).json({ success: false, message: 'Student profile required to submit homework' });
        }

        const { data: assignment } = await supabase
            .from('assignments')
            .select('*')
            .eq('id', assignmentId)
            .eq('is_active', true)
            .maybeSingle();

        if (!assignment) return res.status(404).json({ success: false, message: 'Assignment not found' });

        if (req.user.batchId && assignment.batch_id !== req.user.batchId) {
            return res.status(403).json({ success: false, message: 'Assignment does not belong to your batch' });
        }

        if (!req.file && (!submission_text || !submission_text.trim())) {
            return res.status(400).json({ success: false, message: 'Please provide text or attach a file to submit' });
        }

        let uploaded = null;
        if (req.file) {
            uploaded = await uploadBuffer(
                `submissions/${assignmentId}/${req.user.studentId}`,
                req.file.originalname,
                req.file.buffer,
                req.file.mimetype
            );
        }

        const isLate = new Date() > new Date(assignment.due_date);

        const payload = {
            assignment_id: assignmentId,
            student_id: req.user.studentId,
            submission_text: submission_text ? submission_text.trim() : null,
            submitted_at: new Date().toISOString(),
            status: isLate ? 'Late' : 'Submitted',
        };
        if (uploaded) {
            payload.file_name = uploaded.fileName;
            payload.file_path = uploaded.filePath;
            payload.mime_type = uploaded.mimeType;
            payload.file_size = uploaded.fileSize;
        }

        const { data, error } = await supabase
            .from('assignment_submissions')
            .upsert(payload, { onConflict: 'assignment_id, student_id' })
            .select('*')
            .single();

        if (error) {
            if (uploaded?.filePath) await removeFile(uploaded.filePath).catch(() => {});
            return res.status(400).json({ success: false, message: error.message });
        }

        if (assignment.created_by) {
            await notifyUsers([assignment.created_by], {
                title: `Homework Submitted: ${assignment.title}`,
                message: `${req.user.name || req.user.username} submitted their work${isLate ? ' (Late)' : ''}.`,
                type: 'homework',
                link_tab: 'homework',
            });
        }

        return res.status(200).json({
            success: true,
            message: isLate ? 'Submitted (marked Late)' : 'Assignment submitted successfully',
            data,
        });
    } catch (err) {
        next(err);
    }
};

exports.gradeSubmission = async (req, res, next) => {
    try {
        const { submissionId } = req.params;
        const { marksObtained, feedback, status } = req.body;

        const { data: sub } = await supabase
            .from('assignment_submissions')
            .select('*, assignments(*), students(user_id)')
            .eq('id', submissionId)
            .maybeSingle();

        if (!sub) return res.status(404).json({ success: false, message: 'Submission not found' });

        if (req.user.role === 'teacher') {
            const assigned = req.user.assignedBatchIds || [];
            if (sub.assignments?.created_by !== req.user.id && !assigned.includes(sub.assignments?.batch_id)) {
                return res.status(403).json({ success: false, message: 'Access denied' });
            }
        }

        if (marksObtained > Number(sub.assignments?.max_marks || 100)) {
            return res.status(400).json({
                success: false,
                message: `Marks cannot exceed max marks (${sub.assignments?.max_marks})`,
            });
        }

        const { data: updated, error } = await supabase
            .from('assignment_submissions')
            .update({
                marks_obtained: marksObtained,
                feedback: feedback ? feedback.trim() : null,
                status,
                graded_by: req.user.id,
                graded_at: new Date().toISOString(),
            })
            .eq('id', submissionId)
            .select('*')
            .single();

        if (error) return res.status(400).json({ success: false, message: error.message });

        if (sub.students?.user_id) {
            await notifyUsers([sub.students.user_id], {
                title: `Homework ${status}: ${sub.assignments?.title}`,
                message: `Score: ${marksObtained}/${sub.assignments?.max_marks}${feedback ? ` — ${feedback}` : ''}`,
                type: 'homework',
                link_tab: 'homework',
            });
        }

        await logActivity(req, 'ASSIGNMENT_GRADED', 'assignment_submission', submissionId, { marksObtained, status });
        return res.status(200).json({ success: true, message: 'Submission graded', data: updated });
    } catch (err) {
        next(err);
    }
};

exports.deleteAssignment = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { data: a } = await supabase.from('assignments').select('*').eq('id', id).maybeSingle();
        if (!a) return res.status(404).json({ success: false, message: 'Assignment not found' });

        if (req.user.role !== 'admin' && a.created_by !== req.user.id) {
            return res.status(403).json({ success: false, message: 'You can only delete assignments you created' });
        }

        await supabase.from('assignments').update({ is_active: false }).eq('id', id);
        if (a.attachment_path) await removeFile(a.attachment_path).catch(() => {});

        await logActivity(req, 'ASSIGNMENT_DELETED', 'assignment', id, { title: a.title });
        return res.status(200).json({ success: true, message: 'Assignment removed' });
    } catch (err) {
        next(err);
    }
};
