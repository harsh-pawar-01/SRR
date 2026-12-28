/**
 * attendanceController.js
 * Student & teacher attendance marking (Present/Absent/Leave), edit history, and reports.
 */

const { z } = require('zod');
const supabase = require('../config/supabase');
const { logActivity } = require('../utils/activityLogger');

exports.saveAttendanceSchema = z.object({
    body: z.object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be formatted as YYYY-MM-DD'),
        batchId: z.string().uuid().optional().nullable().or(z.literal('')),
        reason: z.string().optional().nullable(),
        attendanceList: z
            .array(
                z.object({
                    studentId: z.string().uuid('Valid student ID is required'),
                    status: z.enum(['Present', 'Absent', 'Leave'], {
                        message: "Status must be 'Present', 'Absent', or 'Leave'",
                    }),
                    remarks: z.string().optional().nullable(),
                })
            )
            .min(1, 'At least one student attendance record is required'),
    }),
});

exports.saveTeacherAttendanceSchema = z.object({
    body: z.object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be formatted as YYYY-MM-DD'),
        reason: z.string().optional().nullable(),
        attendanceList: z
            .array(
                z.object({
                    teacherId: z.string().uuid('Valid teacher ID is required'),
                    status: z.enum(['Present', 'Absent', 'Leave'], {
                        message: "Status must be 'Present', 'Absent', or 'Leave'",
                    }),
                    checkInTime: z.string().optional().nullable(),
                    checkOutTime: z.string().optional().nullable(),
                    remarks: z.string().optional().nullable(),
                })
            )
            .min(1, 'At least one teacher attendance record is required'),
    }),
});

/**
 * @desc    Save/Upsert student attendance with edit history tracking
 * @route   POST /api/attendance
 * @access  Private (Admin, Reception with can_mark_attendance, Teacher for assigned batch)
 */
exports.saveAttendance = async (req, res, next) => {
    try {
        const { date, batchId, reason, attendanceList } = req.body;
        const studentIds = attendanceList.map((i) => i.studentId);

        // Enforce strict teacher assigned-batch scoping
        if (req.user.role === 'teacher') {
            const assigned = req.user.assignedBatchIds || [];
            if (assigned.length === 0) {
                return res.status(403).json({
                    success: false,
                    message: 'No batches are assigned to your account',
                });
            }
            if (batchId && !assigned.includes(batchId)) {
                return res.status(403).json({
                    success: false,
                    message: 'You can only mark attendance for your assigned batches',
                });
            }
            const { data: stRows } = await supabase
                .from('students')
                .select('id, batch_id')
                .in('id', studentIds);
            const { data: bsRows } = await supabase
                .from('batch_students')
                .select('student_id, batch_id')
                .in('student_id', studentIds)
                .in('batch_id', assigned)
                .eq('status', 'Active');
            const allowedSet = new Set((bsRows || []).map((r) => r.student_id));
            for (const s of stRows || []) {
                if (s.batch_id && assigned.includes(s.batch_id)) allowedSet.add(s.id);
            }
            const unauthorized = studentIds.filter((sid) => !allowedSet.has(sid));
            if (unauthorized.length > 0) {
                return res.status(403).json({
                    success: false,
                    message: 'You can only mark attendance for students in your assigned batches',
                });
            }
        }

        // Fetch existing attendance records for this date to track edits
        const { data: existingRows } = await supabase
            .from('attendance')
            .select('id, student_id, status, remarks')
            .eq('date', date)
            .in('student_id', studentIds);

        const existingMap = new Map((existingRows || []).map((r) => [r.student_id, r]));
        const now = new Date().toISOString();

        const records = attendanceList.map((item) => ({
            student_id: item.studentId,
            date,
            status: item.status,
            batch_id: batchId || null,
            remarks: item.remarks || null,
            marked_by: existingMap.has(item.studentId) ? undefined : req.user.id,
            updated_by: req.user.id,
            updated_at: now,
        }));

        // Remove undefined marked_by so Supabase upsert doesn't overwrite original marker
        const cleanRecords = records.map((r) => {
            const copy = { ...r };
            if (copy.marked_by === undefined) delete copy.marked_by;
            return copy;
        });

        const { data: upserted, error } = await supabase
            .from('attendance')
            .upsert(cleanRecords, { onConflict: 'student_id, date' })
            .select('*');

        if (error) {
            return res.status(400).json({ success: false, message: error.message });
        }

        // Log changed records into attendance_history
        const historyEntries = [];
        for (const saved of upserted || []) {
            const prev = existingMap.get(saved.student_id);
            if (prev && (prev.status !== saved.status || (prev.remarks || '') !== (saved.remarks || ''))) {
                historyEntries.push({
                    entity_type: 'student',
                    attendance_id: saved.id,
                    student_id: saved.student_id,
                    attendance_date: date,
                    old_status: prev.status,
                    new_status: saved.status,
                    old_remarks: prev.remarks,
                    new_remarks: saved.remarks,
                    reason: reason || 'Attendance updated',
                    changed_by: req.user.id,
                    changed_by_name: req.user.name || req.user.username,
                });
            }
        }

        if (historyEntries.length > 0) {
            await supabase.from('attendance_history').insert(historyEntries);
        }

        await logActivity(req, 'STUDENT_ATTENDANCE_SAVED', 'attendance', null, {
            date,
            count: upserted.length,
            edited: historyEntries.length,
        });

        return res.status(200).json({
            success: true,
            message: `Attendance saved for ${upserted.length} student(s) on ${date}` +
                (historyEntries.length > 0 ? ` (${historyEntries.length} edit(s) logged)` : ''),
            data: upserted,
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Get student attendance records (with date range / batch / student filters)
 * @route   GET /api/attendance
 * @access  Private
 */
exports.getAttendance = async (req, res, next) => {
    try {
        const { date, from_date, to_date, student_id, batch_id } = req.query;

        let query = supabase
            .from('attendance')
            .select(`
                id,
                student_id,
                batch_id,
                date,
                status,
                remarks,
                updated_at,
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
            query = query.eq('student_id', req.user.studentId);
        } else {
            if (student_id) query = query.eq('student_id', student_id);
            if (date) query = query.eq('date', date);
            if (from_date) query = query.gte('date', from_date);
            if (to_date) query = query.lte('date', to_date);
            if (batch_id) query = query.eq('batch_id', batch_id);
        }

        const { data: records, error } = await query;

        if (error) {
            return res.status(500).json({ success: false, message: error.message });
        }

        let filtered = records || [];
        if (req.user.role === 'teacher') {
            const assigned = req.user.assignedBatchIds || [];
            filtered = filtered.filter(
                (r) =>
                    (r.batch_id && assigned.includes(r.batch_id)) ||
                    (r.students?.batch_id && assigned.includes(r.students.batch_id))
            );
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
 * @desc    Get teacher attendance records
 * @route   GET /api/attendance/teachers
 * @access  Private (Admin, or Teacher for self)
 */
exports.getTeacherAttendance = async (req, res, next) => {
    try {
        const { date, from_date, to_date, teacher_id } = req.query;

        let query = supabase
            .from('teacher_attendance')
            .select(`
                id,
                teacher_id,
                date,
                status,
                check_in_time,
                check_out_time,
                remarks,
                updated_at,
                users!teacher_attendance_teacher_id_fkey (
                    id,
                    name,
                    username,
                    subject,
                    phone
                )
            `)
            .order('date', { ascending: false });

        if (req.user.role === 'teacher') {
            query = query.eq('teacher_id', req.user.id);
        } else if (teacher_id) {
            query = query.eq('teacher_id', teacher_id);
        }
        if (date) query = query.eq('date', date);
        if (from_date) query = query.gte('date', from_date);
        if (to_date) query = query.lte('date', to_date);

        const { data, error } = await query;
        if (error) {
            return res.status(500).json({ success: false, message: error.message });
        }

        return res.status(200).json({ success: true, count: (data || []).length, data: data || [] });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Save/Upsert teacher attendance with edit history tracking
 * @route   POST /api/attendance/teachers
 * @access  Private (Admin)
 */
exports.saveTeacherAttendance = async (req, res, next) => {
    try {
        const { date, reason, attendanceList } = req.body;
        const teacherIds = attendanceList.map((i) => i.teacherId);

        const { data: existingRows } = await supabase
            .from('teacher_attendance')
            .select('id, teacher_id, status, remarks')
            .eq('date', date)
            .in('teacher_id', teacherIds);

        const existingMap = new Map((existingRows || []).map((r) => [r.teacher_id, r]));
        const now = new Date().toISOString();

        const records = attendanceList.map((item) => {
            const row = {
                teacher_id: item.teacherId,
                date,
                status: item.status,
                check_in_time: item.checkInTime || null,
                check_out_time: item.checkOutTime || null,
                remarks: item.remarks || null,
                updated_by: req.user.id,
                updated_at: now,
            };
            if (!existingMap.has(item.teacherId)) {
                row.marked_by = req.user.id;
            }
            return row;
        });

        const { data: upserted, error } = await supabase
            .from('teacher_attendance')
            .upsert(records, { onConflict: 'teacher_id, date' })
            .select('*');

        if (error) {
            return res.status(400).json({ success: false, message: error.message });
        }

        const historyEntries = [];
        for (const saved of upserted || []) {
            const prev = existingMap.get(saved.teacher_id);
            if (prev && (prev.status !== saved.status || (prev.remarks || '') !== (saved.remarks || ''))) {
                historyEntries.push({
                    entity_type: 'teacher',
                    attendance_id: saved.id,
                    teacher_id: saved.teacher_id,
                    attendance_date: date,
                    old_status: prev.status,
                    new_status: saved.status,
                    old_remarks: prev.remarks,
                    new_remarks: saved.remarks,
                    reason: reason || 'Teacher attendance updated',
                    changed_by: req.user.id,
                    changed_by_name: req.user.name || req.user.username,
                });
            }
        }

        if (historyEntries.length > 0) {
            await supabase.from('attendance_history').insert(historyEntries);
        }

        await logActivity(req, 'TEACHER_ATTENDANCE_SAVED', 'teacher_attendance', null, {
            date,
            count: upserted.length,
            edited: historyEntries.length,
        });

        return res.status(200).json({
            success: true,
            message: `Teacher attendance saved for ${upserted.length} staff member(s)` +
                (historyEntries.length > 0 ? ` (${historyEntries.length} edit(s) logged)` : ''),
            data: upserted,
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Get attendance edit history audit log
 * @route   GET /api/attendance/history
 * @access  Private (Admin, Reception with can_view_reports)
 */
exports.getAttendanceHistory = async (req, res, next) => {
    try {
        const { entity_type, limit = 100 } = req.query;

        let query = supabase
            .from('attendance_history')
            .select(`
                *,
                students (
                    student_code,
                    users (name)
                ),
                users!attendance_history_teacher_id_fkey (
                    name,
                    subject
                )
            `)
            .order('changed_at', { ascending: false })
            .limit(Math.min(500, parseInt(limit, 10) || 100));

        if (entity_type && entity_type !== 'all') {
            query = query.eq('entity_type', entity_type);
        }

        const { data, error } = await query;
        if (error) {
            return res.status(500).json({ success: false, message: error.message });
        }

        return res.status(200).json({ success: true, count: (data || []).length, data: data || [] });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Attendance summary report (daily trend + per-person totals)
 * @route   GET /api/attendance/reports
 * @access  Private (Admin, Reception with can_view_reports)
 */
exports.getAttendanceReports = async (req, res, next) => {
    try {
        const { entity_type = 'student', from_date, to_date, batch_id } = req.query;

        if (entity_type === 'teacher') {
            let q = supabase
                .from('teacher_attendance')
                .select('teacher_id, date, status, users!teacher_attendance_teacher_id_fkey(id, name, username, subject)')
                .order('date', { ascending: true });
            if (from_date) q = q.gte('date', from_date);
            if (to_date) q = q.lte('date', to_date);

            const { data, error } = await q;
            if (error) return res.status(500).json({ success: false, message: error.message });

            const byPerson = {};
            const byDate = {};
            for (const row of data || []) {
                if (!byPerson[row.teacher_id]) {
                    byPerson[row.teacher_id] = {
                        id: row.teacher_id,
                        name: row.users?.name || 'Teacher',
                        meta: row.users?.subject || '',
                        present: 0,
                        absent: 0,
                        leave: 0,
                        total: 0,
                    };
                }
                const p = byPerson[row.teacher_id];
                p.total++;
                if (row.status === 'Present') p.present++;
                else if (row.status === 'Absent') p.absent++;
                else p.leave++;

                if (!byDate[row.date]) byDate[row.date] = { date: row.date, present: 0, absent: 0, leave: 0 };
                byDate[row.date][row.status.toLowerCase()]++;
            }

            const summary = Object.values(byPerson).map((p) => ({
                ...p,
                percentage: p.total > 0 ? Math.round((p.present / p.total) * 1000) / 10 : 0,
            }));
            return res.status(200).json({
                success: true,
                data: { summary, trend: Object.values(byDate) },
            });
        }

        let q = supabase
            .from('attendance')
            .select('student_id, batch_id, date, status, students(id, student_code, class_grade, batch_id, users(name, username))')
            .order('date', { ascending: true });
        if (from_date) q = q.gte('date', from_date);
        if (to_date) q = q.lte('date', to_date);
        if (batch_id && batch_id !== 'All') q = q.eq('batch_id', batch_id);

        const { data, error } = await q;
        if (error) return res.status(500).json({ success: false, message: error.message });

        const byPerson = {};
        const byDate = {};
        for (const row of data || []) {
            if (!byPerson[row.student_id]) {
                byPerson[row.student_id] = {
                    id: row.student_id,
                    name: row.students?.users?.name || 'Student',
                    meta: `${row.students?.student_code || ''} (${row.students?.class_grade || ''})`,
                    present: 0,
                    absent: 0,
                    leave: 0,
                    total: 0,
                };
            }
            const p = byPerson[row.student_id];
            p.total++;
            if (row.status === 'Present') p.present++;
            else if (row.status === 'Absent') p.absent++;
            else p.leave++;

            if (!byDate[row.date]) byDate[row.date] = { date: row.date, present: 0, absent: 0, leave: 0 };
            byDate[row.date][row.status.toLowerCase()]++;
        }

        const summary = Object.values(byPerson).map((p) => ({
            ...p,
            percentage: p.total > 0 ? Math.round((p.present / p.total) * 1000) / 10 : 0,
        }));

        return res.status(200).json({
            success: true,
            data: { summary, trend: Object.values(byDate) },
        });
    } catch (err) {
        next(err);
    }
};
