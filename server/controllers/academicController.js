/**
 * academicController.js
 * Courses, Subjects, and Batches CRUD, archiving, and teacher/student assignments.
 */

const { z } = require('zod');
const supabase = require('../config/supabase');
const { logActivity } = require('../utils/activityLogger');

// ==================== SCHEMAS ====================
exports.courseSchema = z.object({
    body: z.object({
        code: z.string().min(2, 'Course code is required').max(30).trim(),
        name: z.string().min(2, 'Course name is required').trim(),
        description: z.string().optional().nullable(),
        duration_months: z.coerce.number().int().positive().default(12),
        base_fee: z.coerce.number().min(0).default(0),
    }),
});

exports.updateCourseSchema = z.object({
    body: z.object({
        code: z.string().min(2).max(30).trim().optional(),
        name: z.string().min(2).trim().optional(),
        description: z.string().optional().nullable(),
        duration_months: z.coerce.number().int().positive().optional(),
        base_fee: z.coerce.number().min(0).optional(),
        is_archived: z.boolean().optional(),
    }),
});

exports.subjectSchema = z.object({
    body: z.object({
        code: z.string().min(2, 'Subject code is required').max(30).trim(),
        name: z.string().min(2, 'Subject name is required').trim(),
        course_id: z.string().uuid().optional().nullable().or(z.literal('')),
        description: z.string().optional().nullable(),
    }),
});

exports.updateSubjectSchema = z.object({
    body: z.object({
        code: z.string().min(2).max(30).trim().optional(),
        name: z.string().min(2).trim().optional(),
        course_id: z.string().uuid().optional().nullable().or(z.literal('')),
        description: z.string().optional().nullable(),
        is_archived: z.boolean().optional(),
    }),
});

exports.batchSchema = z.object({
    body: z.object({
        code: z.string().min(2, 'Batch code is required').max(40).trim(),
        name: z.string().min(2, 'Batch name is required').trim(),
        course_id: z.string().uuid('Valid course is required'),
        academic_year: z.string().min(4).default('2026-27'),
        class_grade: z.string().optional().nullable(),
        timings: z.string().optional().nullable(),
        start_time: z.string().optional().nullable(),
        end_time: z.string().optional().nullable(),
        days_of_week: z.array(z.string()).optional(),
        capacity: z.coerce.number().int().positive().default(40),
        classroom: z.string().optional().nullable(),
        fee_override: z.coerce.number().min(0).optional().nullable(),
    }),
});

exports.updateBatchSchema = z.object({
    body: z.object({
        code: z.string().min(2).max(40).trim().optional(),
        name: z.string().min(2).trim().optional(),
        course_id: z.string().uuid().optional(),
        academic_year: z.string().min(4).optional(),
        class_grade: z.string().optional().nullable(),
        timings: z.string().optional().nullable(),
        start_time: z.string().optional().nullable(),
        end_time: z.string().optional().nullable(),
        days_of_week: z.array(z.string()).optional(),
        capacity: z.coerce.number().int().positive().optional(),
        classroom: z.string().optional().nullable(),
        fee_override: z.coerce.number().min(0).optional().nullable(),
        is_archived: z.boolean().optional(),
    }),
});

exports.assignTeacherSchema = z.object({
    body: z.object({
        teacherId: z.string().uuid('Valid teacher ID required'),
        subjectId: z.string().uuid().optional().nullable().or(z.literal('')),
        subjectName: z.string().min(1).trim(),
    }),
});

exports.assignStudentsSchema = z.object({
    body: z.object({
        studentIds: z.array(z.string().uuid()).min(1, 'Select at least one student'),
    }),
});

// ==================== COURSES ====================
exports.getCourses = async (req, res, next) => {
    try {
        const { include_archived } = req.query;
        let query = supabase.from('courses').select('*').order('created_at', { ascending: false });
        if (include_archived !== 'true') {
            query = query.eq('is_archived', false);
        }
        const { data, error } = await query;
        if (error) return res.status(500).json({ success: false, message: error.message });
        return res.status(200).json({ success: true, count: (data || []).length, data: data || [] });
    } catch (err) {
        next(err);
    }
};

exports.createCourse = async (req, res, next) => {
    try {
        const payload = {
            ...req.body,
            code: req.body.code.toUpperCase(),
        };
        const { data, error } = await supabase.from('courses').insert(payload).select('*').single();
        if (error) return res.status(400).json({ success: false, message: error.message });
        await logActivity(req, 'COURSE_CREATED', 'course', data.id, { code: data.code, name: data.name });
        return res.status(201).json({ success: true, message: 'Course created', data });
    } catch (err) {
        next(err);
    }
};

exports.updateCourse = async (req, res, next) => {
    try {
        const { id } = req.params;
        const updates = { ...req.body, updated_at: new Date().toISOString() };
        if (updates.code) updates.code = updates.code.toUpperCase();
        if (updates.is_archived === true) updates.archived_at = new Date().toISOString();
        if (updates.is_archived === false) updates.archived_at = null;

        const { data, error } = await supabase.from('courses').update(updates).eq('id', id).select('*').maybeSingle();
        if (error || !data) return res.status(400).json({ success: false, message: error?.message || 'Course not found' });
        await logActivity(req, updates.is_archived ? 'COURSE_ARCHIVED' : 'COURSE_UPDATED', 'course', id, updates);
        return res.status(200).json({ success: true, message: 'Course updated', data });
    } catch (err) {
        next(err);
    }
};

// ==================== SUBJECTS ====================
exports.getSubjects = async (req, res, next) => {
    try {
        const { include_archived, course_id } = req.query;
        let query = supabase
            .from('subjects')
            .select('*, courses(id, name, code)')
            .order('name', { ascending: true });
        if (include_archived !== 'true') query = query.eq('is_archived', false);
        if (course_id) query = query.eq('course_id', course_id);

        const { data, error } = await query;
        if (error) return res.status(500).json({ success: false, message: error.message });
        return res.status(200).json({ success: true, count: (data || []).length, data: data || [] });
    } catch (err) {
        next(err);
    }
};

exports.createSubject = async (req, res, next) => {
    try {
        const payload = {
            code: req.body.code.toUpperCase(),
            name: req.body.name,
            course_id: req.body.course_id || null,
            description: req.body.description || null,
        };
        const { data, error } = await supabase.from('subjects').insert(payload).select('*').single();
        if (error) return res.status(400).json({ success: false, message: error.message });
        await logActivity(req, 'SUBJECT_CREATED', 'subject', data.id, { code: data.code, name: data.name });
        return res.status(201).json({ success: true, message: 'Subject created', data });
    } catch (err) {
        next(err);
    }
};

exports.updateSubject = async (req, res, next) => {
    try {
        const { id } = req.params;
        const updates = { ...req.body };
        if (updates.code) updates.code = updates.code.toUpperCase();
        if (updates.course_id === '') updates.course_id = null;
        if (updates.is_archived === true) updates.archived_at = new Date().toISOString();
        if (updates.is_archived === false) updates.archived_at = null;

        const { data, error } = await supabase.from('subjects').update(updates).eq('id', id).select('*').maybeSingle();
        if (error || !data) return res.status(400).json({ success: false, message: error?.message || 'Subject not found' });
        await logActivity(req, 'SUBJECT_UPDATED', 'subject', id, updates);
        return res.status(200).json({ success: true, message: 'Subject updated', data });
    } catch (err) {
        next(err);
    }
};

// ==================== BATCHES ====================
exports.getBatches = async (req, res, next) => {
    try {
        const { include_archived, course_id } = req.query;
        let query = supabase
            .from('batches')
            .select(`
                *,
                courses (id, code, name, base_fee),
                batch_teachers (
                    id,
                    teacher_id,
                    subject_id,
                    subject_name,
                    users (id, name, username, subject, phone)
                ),
                batch_students (
                    id,
                    student_id,
                    status,
                    students (id, student_code, class_grade, is_archived, users (name, username))
                )
            `)
            .order('created_at', { ascending: false });

        if (include_archived !== 'true') query = query.eq('is_archived', false);
        if (course_id) query = query.eq('course_id', course_id);

        if (req.user?.role === 'teacher') {
            const assigned = req.user.assignedBatchIds || [];
            if (assigned.length === 0) {
                return res.status(200).json({ success: true, count: 0, data: [] });
            }
            query = query.in('id', assigned);
        }

        const { data, error } = await query;
        if (error) return res.status(500).json({ success: false, message: error.message });

        const formatted = (data || []).map((b) => {
            const activeStudents = (b.batch_students || []).filter(
                (bs) => bs.status === 'Active' && !bs.students?.is_archived
            );
            return {
                ...b,
                enrolled_count: activeStudents.length,
                available_seats: Math.max(0, (b.capacity || 0) - activeStudents.length),
                effective_fee: b.fee_override !== null && b.fee_override !== undefined ? Number(b.fee_override) : Number(b.courses?.base_fee || 0),
                batch_students: activeStudents,
            };
        });

        return res.status(200).json({ success: true, count: formatted.length, data: formatted });
    } catch (err) {
        next(err);
    }
};

exports.createBatch = async (req, res, next) => {
    try {
        const payload = {
            code: req.body.code.toUpperCase(),
            name: req.body.name,
            course_id: req.body.course_id,
            academic_year: req.body.academic_year || '2026-27',
            class_grade: req.body.class_grade || null,
            timings: req.body.timings || null,
            start_time: req.body.start_time || null,
            end_time: req.body.end_time || null,
            days_of_week: req.body.days_of_week || ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
            capacity: req.body.capacity || 40,
            classroom: req.body.classroom || null,
            fee_override: req.body.fee_override === '' || req.body.fee_override === undefined ? null : req.body.fee_override,
        };
        const { data, error } = await supabase.from('batches').insert(payload).select('*').single();
        if (error) return res.status(400).json({ success: false, message: error.message });
        await logActivity(req, 'BATCH_CREATED', 'batch', data.id, { code: data.code, name: data.name });
        return res.status(201).json({ success: true, message: 'Batch created', data });
    } catch (err) {
        next(err);
    }
};

exports.updateBatch = async (req, res, next) => {
    try {
        const { id } = req.params;
        const updates = { ...req.body, updated_at: new Date().toISOString() };
        if (updates.code) updates.code = updates.code.toUpperCase();
        if (updates.is_archived === true) updates.archived_at = new Date().toISOString();
        if (updates.is_archived === false) updates.archived_at = null;
        if (updates.start_time === '') updates.start_time = null;
        if (updates.end_time === '') updates.end_time = null;

        const { data, error } = await supabase.from('batches').update(updates).eq('id', id).select('*').maybeSingle();
        if (error || !data) return res.status(400).json({ success: false, message: error?.message || 'Batch not found' });
        await logActivity(req, updates.is_archived ? 'BATCH_ARCHIVED' : 'BATCH_UPDATED', 'batch', id, updates);
        return res.status(200).json({ success: true, message: 'Batch updated', data });
    } catch (err) {
        next(err);
    }
};

exports.assignTeacherToBatch = async (req, res, next) => {
    try {
        const { id: batchId } = req.params;
        const { teacherId, subjectId, subjectName } = req.body;

        const { data: teacher } = await supabase
            .from('users')
            .select('id, role, name')
            .eq('id', teacherId)
            .maybeSingle();

        if (!teacher || teacher.role !== 'teacher') {
            return res.status(400).json({ success: false, message: 'Selected user is not a valid teacher' });
        }

        const { data, error } = await supabase
            .from('batch_teachers')
            .upsert(
                {
                    batch_id: batchId,
                    teacher_id: teacherId,
                    subject_id: subjectId || null,
                    subject_name: subjectName.trim(),
                },
                { onConflict: 'batch_id, teacher_id, subject_name' }
            )
            .select('*')
            .single();

        if (error) return res.status(400).json({ success: false, message: error.message });

        await logActivity(req, 'BATCH_TEACHER_ASSIGNED', 'batch', batchId, { teacherId, subjectName });
        return res.status(201).json({ success: true, message: `${teacher.name} assigned to batch`, data });
    } catch (err) {
        next(err);
    }
};

exports.removeTeacherFromBatch = async (req, res, next) => {
    try {
        const { id: batchId, assignmentId } = req.params;
        const { error } = await supabase
            .from('batch_teachers')
            .delete()
            .eq('id', assignmentId)
            .eq('batch_id', batchId);
        if (error) return res.status(400).json({ success: false, message: error.message });
        await logActivity(req, 'BATCH_TEACHER_REMOVED', 'batch', batchId, { assignmentId });
        return res.status(200).json({ success: true, message: 'Teacher unassigned from batch' });
    } catch (err) {
        next(err);
    }
};

exports.assignStudentsToBatch = async (req, res, next) => {
    try {
        const { id: batchId } = req.params;
        const { studentIds } = req.body;

        const { data: batch } = await supabase
            .from('batches')
            .select('id, name, capacity, course_id')
            .eq('id', batchId)
            .maybeSingle();
        if (!batch) return res.status(404).json({ success: false, message: 'Batch not found' });

        const { data: currentEnrolled } = await supabase
            .from('batch_students')
            .select('student_id')
            .eq('batch_id', batchId)
            .eq('status', 'Active');

        const currentSet = new Set((currentEnrolled || []).map((e) => e.student_id));
        const newCount = studentIds.filter((sid) => !currentSet.has(sid)).length;
        if (currentSet.size + newCount > batch.capacity) {
            return res.status(400).json({
                success: false,
                message: `Cannot assign ${newCount} student(s). Batch capacity is ${batch.capacity} (${currentSet.size} already enrolled).`,
            });
        }

        const rows = studentIds.map((studentId) => ({
            batch_id: batchId,
            student_id: studentId,
            status: 'Active',
        }));

        const { error } = await supabase
            .from('batch_students')
            .upsert(rows, { onConflict: 'batch_id, student_id' });
        if (error) return res.status(400).json({ success: false, message: error.message });

        // Update students primary batch_id / course_id
        await supabase
            .from('students')
            .update({ batch_id: batchId, course_id: batch.course_id, updated_at: new Date().toISOString() })
            .in('id', studentIds);

        await logActivity(req, 'BATCH_STUDENTS_ASSIGNED', 'batch', batchId, { count: studentIds.length });
        return res.status(200).json({
            success: true,
            message: `Assigned ${studentIds.length} student(s) to ${batch.name}`,
        });
    } catch (err) {
        next(err);
    }
};

exports.removeStudentFromBatch = async (req, res, next) => {
    try {
        const { id: batchId, studentId } = req.params;
        await supabase.from('batch_students').delete().eq('batch_id', batchId).eq('student_id', studentId);
        await supabase
            .from('students')
            .update({ batch_id: null, updated_at: new Date().toISOString() })
            .eq('id', studentId)
            .eq('batch_id', batchId);
        await logActivity(req, 'BATCH_STUDENT_REMOVED', 'batch', batchId, { studentId });
        return res.status(200).json({ success: true, message: 'Student removed from batch' });
    } catch (err) {
        next(err);
    }
};
