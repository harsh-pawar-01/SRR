/**
 * timetableController.js
 * Class schedules with teacher/classroom/batch clash detection, plus Holidays CRUD.
 */

const { z } = require('zod');
const supabase = require('../config/supabase');
const { logActivity } = require('../utils/activityLogger');

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

exports.timetableSchema = z.object({
    body: z
        .object({
            batch_id: z.string().uuid('Valid batch is required'),
            subject_id: z.string().uuid().optional().nullable().or(z.literal('')),
            subject_name: z.string().min(1, 'Subject is required').trim(),
            teacher_id: z.string().uuid('Valid teacher is required'),
            day_of_week: z.enum(DAYS),
            start_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Use HH:MM format'),
            end_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Use HH:MM format'),
            classroom: z.string().min(1, 'Classroom is required').trim(),
            notes: z.string().optional().nullable(),
        })
        .refine((d) => d.end_time > d.start_time, {
            message: 'End time must be after start time',
            path: ['end_time'],
        }),
});

exports.holidaySchema = z.object({
    body: z.object({
        title: z.string().min(2, 'Holiday title is required').trim(),
        holiday_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
        end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
        type: z.enum(['Holiday', 'Exam Break', 'Event', 'Vacation']).default('Holiday'),
        description: z.string().optional().nullable(),
    }),
});

function normalizeTime(t) {
    return t && t.length === 5 ? `${t}:00` : t;
}

async function checkClashes({ day_of_week, start_time, end_time, teacher_id, classroom, batch_id, excludeId }) {
    const startNorm = normalizeTime(start_time);
    const endNorm = normalizeTime(end_time);

    let query = supabase
        .from('timetables')
        .select('id, batch_id, teacher_id, classroom, subject_name, start_time, end_time, batches(name), users!timetables_teacher_id_fkey(name)')
        .eq('day_of_week', day_of_week)
        .eq('is_active', true);

    if (excludeId) query = query.neq('id', excludeId);

    const { data: slots, error } = await query;
    if (error) throw error;

    const clashes = [];
    for (const s of slots || []) {
        const overlaps = s.start_time < endNorm && s.end_time > startNorm;
        if (!overlaps) continue;

        if (s.teacher_id === teacher_id) {
            clashes.push(
                `Teacher clash: ${s.users?.name || 'Teacher'} is already scheduled for ${s.batches?.name || 'another batch'} (${s.subject_name}) from ${s.start_time.slice(0, 5)} to ${s.end_time.slice(0, 5)}.`
            );
        }
        if (s.classroom.trim().toLowerCase() === classroom.trim().toLowerCase()) {
            clashes.push(
                `Classroom clash: Room '${s.classroom}' is already occupied by ${s.batches?.name || 'another batch'} (${s.subject_name}) from ${s.start_time.slice(0, 5)} to ${s.end_time.slice(0, 5)}.`
            );
        }
        if (s.batch_id === batch_id) {
            clashes.push(
                `Batch clash: ${s.batches?.name || 'This batch'} already has ${s.subject_name} scheduled from ${s.start_time.slice(0, 5)} to ${s.end_time.slice(0, 5)}.`
            );
        }
    }
    return clashes;
}

exports.getTimetable = async (req, res, next) => {
    try {
        const { batch_id, teacher_id, day_of_week } = req.query;
        let query = supabase
            .from('timetables')
            .select(`
                *,
                batches (id, name, code, class_grade),
                users!timetables_teacher_id_fkey (id, name, username, subject)
            `)
            .eq('is_active', true)
            .order('start_time', { ascending: true });

        if (req.user.role === 'teacher') {
            query = query.eq('teacher_id', req.user.id);
        } else if (req.user.role === 'student') {
            if (!req.user.batchId) {
                return res.status(200).json({ success: true, count: 0, data: [] });
            }
            query = query.eq('batch_id', req.user.batchId);
        } else {
            if (batch_id && batch_id !== 'All') query = query.eq('batch_id', batch_id);
            if (teacher_id && teacher_id !== 'All') query = query.eq('teacher_id', teacher_id);
        }
        if (day_of_week && day_of_week !== 'All') query = query.eq('day_of_week', day_of_week);

        const { data, error } = await query;
        if (error) return res.status(500).json({ success: false, message: error.message });

        return res.status(200).json({ success: true, count: (data || []).length, data: data || [] });
    } catch (err) {
        next(err);
    }
};

exports.createTimetableSlot = async (req, res, next) => {
    try {
        const body = req.body;
        const clashes = await checkClashes(body);
        if (clashes.length > 0) {
            return res.status(409).json({
                success: false,
                message: clashes[0],
                clashes,
            });
        }

        const payload = {
            batch_id: body.batch_id,
            subject_id: body.subject_id || null,
            subject_name: body.subject_name,
            teacher_id: body.teacher_id,
            day_of_week: body.day_of_week,
            start_time: normalizeTime(body.start_time),
            end_time: normalizeTime(body.end_time),
            classroom: body.classroom.trim(),
            notes: body.notes || null,
            is_active: true,
            created_by: req.user.id,
        };

        const { data, error } = await supabase
            .from('timetables')
            .insert(payload)
            .select('*, batches(id, name, code), users!timetables_teacher_id_fkey(id, name, username)')
            .single();

        if (error) return res.status(400).json({ success: false, message: error.message });
        await logActivity(req, 'TIMETABLE_SLOT_CREATED', 'timetable', data.id, {
            day_of_week: data.day_of_week,
            classroom: data.classroom,
            subject: data.subject_name,
        });

        return res.status(201).json({ success: true, message: 'Class slot scheduled successfully', data });
    } catch (err) {
        next(err);
    }
};

exports.updateTimetableSlot = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { data: existing } = await supabase.from('timetables').select('*').eq('id', id).maybeSingle();
        if (!existing) return res.status(404).json({ success: false, message: 'Schedule slot not found' });

        const merged = {
            batch_id: req.body.batch_id || existing.batch_id,
            teacher_id: req.body.teacher_id || existing.teacher_id,
            day_of_week: req.body.day_of_week || existing.day_of_week,
            start_time: normalizeTime(req.body.start_time || existing.start_time),
            end_time: normalizeTime(req.body.end_time || existing.end_time),
            classroom: (req.body.classroom || existing.classroom).trim(),
            excludeId: id,
        };

        if (merged.end_time <= merged.start_time) {
            return res.status(400).json({ success: false, message: 'End time must be after start time' });
        }

        const clashes = await checkClashes(merged);
        if (clashes.length > 0) {
            return res.status(409).json({
                success: false,
                message: clashes[0],
                clashes,
            });
        }

        const updates = {
            ...req.body,
            start_time: merged.start_time,
            end_time: merged.end_time,
            classroom: merged.classroom,
            updated_at: new Date().toISOString(),
        };
        if (updates.subject_id === '') updates.subject_id = null;

        const { data, error } = await supabase
            .from('timetables')
            .update(updates)
            .eq('id', id)
            .select('*, batches(id, name, code), users!timetables_teacher_id_fkey(id, name, username)')
            .single();

        if (error) return res.status(400).json({ success: false, message: error.message });
        await logActivity(req, 'TIMETABLE_SLOT_UPDATED', 'timetable', id, updates);

        return res.status(200).json({ success: true, message: 'Class slot updated', data });
    } catch (err) {
        next(err);
    }
};

exports.deleteTimetableSlot = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { error } = await supabase.from('timetables').delete().eq('id', id);
        if (error) return res.status(400).json({ success: false, message: error.message });
        await logActivity(req, 'TIMETABLE_SLOT_DELETED', 'timetable', id, {});
        return res.status(200).json({ success: true, message: 'Class slot removed' });
    } catch (err) {
        next(err);
    }
};

// ==================== HOLIDAYS ====================
exports.getHolidays = async (req, res, next) => {
    try {
        const { data, error } = await supabase
            .from('holidays')
            .select('*')
            .order('holiday_date', { ascending: true });
        if (error) return res.status(500).json({ success: false, message: error.message });
        return res.status(200).json({ success: true, count: (data || []).length, data: data || [] });
    } catch (err) {
        next(err);
    }
};

exports.createHoliday = async (req, res, next) => {
    try {
        const payload = {
            title: req.body.title,
            holiday_date: req.body.holiday_date,
            end_date: req.body.end_date || null,
            type: req.body.type || 'Holiday',
            description: req.body.description || null,
            created_by: req.user.id,
        };
        const { data, error } = await supabase.from('holidays').insert(payload).select('*').single();
        if (error) return res.status(400).json({ success: false, message: error.message });
        await logActivity(req, 'HOLIDAY_CREATED', 'holiday', data.id, { title: data.title, date: data.holiday_date });
        return res.status(201).json({ success: true, message: 'Holiday added', data });
    } catch (err) {
        next(err);
    }
};

exports.deleteHoliday = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { error } = await supabase.from('holidays').delete().eq('id', id);
        if (error) return res.status(400).json({ success: false, message: error.message });
        await logActivity(req, 'HOLIDAY_DELETED', 'holiday', id, {});
        return res.status(200).json({ success: true, message: 'Holiday removed' });
    } catch (err) {
        next(err);
    }
};
