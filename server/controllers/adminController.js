/**
 * adminController.js
 * Activity logs, Academy Settings, Website Content Management, Dashboard Analytics, and DB Backup.
 */

const { z } = require('zod');
const supabase = require('../config/supabase');
const { computeFeeNetPayable } = require('../utils/grading');
const { logActivity } = require('../utils/activityLogger');

const BACKUP_TABLES = [
    'academy_settings',
    'website_content',
    'courses',
    'subjects',
    'batches',
    'batch_teachers',
    'batch_students',
    'users',
    'students',
    'student_documents',
    'attendance',
    'teacher_attendance',
    'attendance_history',
    'exams',
    'marks',
    'syllabus',
    'timetables',
    'holidays',
    'notices',
    'fees',
    'fee_installments',
    'fee_payments',
    'staff_leaves',
    'staff_payroll',
    'consultations',
    'activity_logs',
];

exports.settingsSchema = z.object({
    body: z.object({
        academy_name: z.string().min(2).trim().optional(),
        short_name: z.string().min(1).max(20).trim().optional(),
        tagline: z.string().optional().nullable(),
        phone: z.string().optional().nullable(),
        alt_phone: z.string().optional().nullable(),
        email: z.string().email().optional().nullable().or(z.literal('')),
        address: z.string().optional().nullable(),
        city: z.string().optional().nullable(),
        website: z.string().optional().nullable(),
        academic_year: z.string().optional().nullable(),
        currency_symbol: z.string().max(5).optional(),
        receipt_prefix: z.string().max(15).optional(),
        student_id_prefix: z.string().max(15).optional(),
        default_late_fee: z.coerce.number().min(0).optional(),
        announcement_text: z.string().optional().nullable(),
        social_links: z.record(z.string(), z.string()).optional(),
    }),
});

exports.contentSchema = z.object({
    body: z.object({
        section_key: z.enum([
            'hero',
            'about',
            'course_card',
            'achievement',
            'faculty',
            'gallery',
            'testimonial',
            'faq',
            'contact',
        ]),
        title: z.string().min(1, 'Title is required').trim(),
        subtitle: z.string().optional().nullable(),
        body: z.string().optional().nullable(),
        image_url: z.string().optional().nullable(),
        meta: z.record(z.string(), z.any()).optional(),
        sort_order: z.coerce.number().int().default(0),
        is_published: z.boolean().default(true),
    }),
});

// ==================== ANALYTICS ====================
exports.getAnalytics = async (req, res, next) => {
    try {
        const [studentsRes, usersRes, batchesRes, coursesRes, feesRes, paymentsRes, attRes, examsRes, consultRes, leavesRes] =
            await Promise.all([
                supabase.from('students').select('id, class_grade, course_id, batch_id, is_archived, admission_date, courses(name)'),
                supabase.from('users').select('id, role, is_active'),
                supabase.from('batches').select('id, name, capacity, is_archived'),
                supabase.from('courses').select('id, name, is_archived'),
                supabase.from('fees').select('id, total_amount, scholarship_amount, late_fee_amount, paid_amount, status, due_date'),
                supabase.from('fee_payments').select('id, amount, method, paid_at'),
                supabase.from('attendance').select('date, status').order('date', { ascending: true }).limit(2000),
                supabase.from('exams').select('id, status, marks(grade)'),
                supabase.from('consultations').select('id, status'),
                supabase.from('staff_leaves').select('id, status'),
            ]);

        const students = studentsRes.data || [];
        const activeStudents = students.filter((s) => !s.is_archived);
        const users = usersRes.data || [];
        const fees = feesRes.data || [];
        const payments = paymentsRes.data || [];
        const attendance = attRes.data || [];
        const exams = examsRes.data || [];

        let grossFee = 0;
        let scholarships = 0;
        let lateFees = 0;
        let collectedFee = 0;
        for (const f of fees) {
            grossFee += Number(f.total_amount || 0);
            scholarships += Number(f.scholarship_amount || 0);
            lateFees += Number(f.late_fee_amount || 0);
            collectedFee += Number(f.paid_amount || 0);
        }
        const netExpected = Math.max(0, grossFee - scholarships + lateFees);
        const pendingFee = Math.max(0, netExpected - collectedFee);

        // Enrollment by course
        const courseMap = {};
        for (const s of activeStudents) {
            const label = s.courses?.name || `${s.class_grade} Unassigned`;
            courseMap[label] = (courseMap[label] || 0) + 1;
        }
        const enrollmentByCourse = Object.entries(courseMap).map(([name, count]) => ({
            name: name.length > 22 ? name.slice(0, 22) + '…' : name,
            count,
        }));

        // Monthly collections
        const monthMap = {};
        for (const p of payments) {
            const m = new Date(p.paid_at).toISOString().slice(0, 7);
            monthMap[m] = (monthMap[m] || 0) + Number(p.amount || 0);
        }
        const monthlyCollections = Object.entries(monthMap)
            .sort(([a], [b]) => a.localeCompare(b))
            .slice(-12)
            .map(([month, amount]) => ({ month, amount }));

        // Attendance trend (last 14 dates)
        const attMap = {};
        for (const a of attendance) {
            if (!attMap[a.date]) attMap[a.date] = { date: a.date, Present: 0, Absent: 0, Leave: 0 };
            attMap[a.date][a.status] = (attMap[a.date][a.status] || 0) + 1;
        }
        const attendanceTrend = Object.values(attMap).slice(-14);

        // Grade distribution
        const gradeMap = {};
        for (const ex of exams) {
            for (const m of ex.marks || []) {
                const g = m.grade || 'N/A';
                gradeMap[g] = (gradeMap[g] || 0) + 1;
            }
        }
        const gradeDistribution = Object.entries(gradeMap).map(([grade, count]) => ({ grade, count }));

        return res.status(200).json({
            success: true,
            data: {
                kpis: {
                    activeStudents: activeStudents.length,
                    archivedStudents: students.length - activeStudents.length,
                    teachers: users.filter((u) => u.role === 'teacher' && u.is_active).length,
                    receptionists: users.filter((u) => u.role === 'reception' && u.is_active).length,
                    activeCourses: (coursesRes.data || []).filter((c) => !c.is_archived).length,
                    activeBatches: (batchesRes.data || []).filter((b) => !b.is_archived).length,
                    pendingEnquiries: (consultRes.data || []).filter((c) => c.status === 'Pending').length,
                    pendingLeaves: (leavesRes.data || []).filter((l) => l.status === 'Pending').length,
                    examsScheduled: exams.filter((e) => e.status === 'Scheduled').length,
                    examsAwaitingApproval: exams.filter((e) => e.status === 'Submitted').length,
                    grossFee,
                    scholarships,
                    lateFees,
                    netExpected,
                    collectedFee,
                    pendingFee,
                },
                charts: {
                    enrollmentByCourse,
                    monthlyCollections,
                    attendanceTrend,
                    gradeDistribution,
                    feeSplit: [
                        { name: 'Collected', value: collectedFee },
                        { name: 'Pending', value: pendingFee },
                        { name: 'Scholarships', value: scholarships },
                    ],
                },
            },
        });
    } catch (err) {
        next(err);
    }
};

// ==================== ACTIVITY LOGS ====================
exports.getActivityLogs = async (req, res, next) => {
    try {
        const { entity_type, action, search, limit = 150 } = req.query;
        let query = supabase
            .from('activity_logs')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(Math.min(500, parseInt(limit, 10) || 150));

        if (entity_type && entity_type !== 'all') query = query.eq('entity_type', entity_type);
        if (action && action !== 'all') query = query.eq('action', action);

        const { data, error } = await query;
        if (error) return res.status(500).json({ success: false, message: error.message });

        let list = data || [];
        if (search) {
            const s = search.toLowerCase();
            list = list.filter(
                (l) =>
                    l.actor_name?.toLowerCase().includes(s) ||
                    l.action?.toLowerCase().includes(s) ||
                    l.entity_type?.toLowerCase().includes(s) ||
                    JSON.stringify(l.details || {}).toLowerCase().includes(s)
            );
        }

        return res.status(200).json({ success: true, count: list.length, data: list });
    } catch (err) {
        next(err);
    }
};

// ==================== ACADEMY SETTINGS ====================
exports.getSettings = async (req, res, next) => {
    try {
        const { data, error } = await supabase.from('academy_settings').select('*').eq('id', 1).maybeSingle();
        if (error) return res.status(500).json({ success: false, message: error.message });
        return res.status(200).json({ success: true, data: data || {} });
    } catch (err) {
        next(err);
    }
};

exports.updateSettings = async (req, res, next) => {
    try {
        const payload = {
            id: 1,
            ...req.body,
            updated_by: req.user.id,
            updated_at: new Date().toISOString(),
        };
        if (payload.email === '') payload.email = null;

        const { data, error } = await supabase
            .from('academy_settings')
            .upsert(payload, { onConflict: 'id' })
            .select('*')
            .single();

        if (error) return res.status(400).json({ success: false, message: error.message });
        await logActivity(req, 'SETTINGS_UPDATED', 'academy_settings', '1', Object.keys(req.body));
        return res.status(200).json({ success: true, message: 'Academy settings saved', data });
    } catch (err) {
        next(err);
    }
};

// ==================== WEBSITE CONTENT ====================
exports.getWebsiteContent = async (req, res, next) => {
    try {
        const { section_key, published_only } = req.query;
        let query = supabase
            .from('website_content')
            .select('*')
            .order('section_key', { ascending: true })
            .order('sort_order', { ascending: true })
            .order('created_at', { ascending: false });

        if (section_key && section_key !== 'all') query = query.eq('section_key', section_key);
        if (published_only === 'true') query = query.eq('is_published', true);

        const { data, error } = await query;
        if (error) return res.status(500).json({ success: false, message: error.message });
        return res.status(200).json({ success: true, count: (data || []).length, data: data || [] });
    } catch (err) {
        next(err);
    }
};

exports.createWebsiteContent = async (req, res, next) => {
    try {
        const payload = {
            ...req.body,
            updated_by: req.user.id,
            updated_at: new Date().toISOString(),
        };
        const { data, error } = await supabase.from('website_content').insert(payload).select('*').single();
        if (error) return res.status(400).json({ success: false, message: error.message });
        await logActivity(req, 'CONTENT_CREATED', 'website_content', data.id, { section: data.section_key, title: data.title });
        return res.status(201).json({ success: true, message: 'Content item added', data });
    } catch (err) {
        next(err);
    }
};

exports.updateWebsiteContent = async (req, res, next) => {
    try {
        const { id } = req.params;
        const updates = { ...req.body, updated_by: req.user.id, updated_at: new Date().toISOString() };
        const { data, error } = await supabase.from('website_content').update(updates).eq('id', id).select('*').maybeSingle();
        if (error || !data) return res.status(404).json({ success: false, message: error?.message || 'Content item not found' });
        await logActivity(req, 'CONTENT_UPDATED', 'website_content', id, { section: data.section_key, title: data.title });
        return res.status(200).json({ success: true, message: 'Content item updated', data });
    } catch (err) {
        next(err);
    }
};

exports.deleteWebsiteContent = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { error } = await supabase.from('website_content').delete().eq('id', id);
        if (error) return res.status(400).json({ success: false, message: error.message });
        await logActivity(req, 'CONTENT_DELETED', 'website_content', id, {});
        return res.status(200).json({ success: true, message: 'Content item deleted' });
    } catch (err) {
        next(err);
    }
};

// ==================== DATABASE BACKUP ====================
function sqlEscape(val) {
    if (val === null || val === undefined) return 'NULL';
    if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
    if (typeof val === 'number') return String(val);
    if (Array.isArray(val)) return `'${JSON.stringify(val).replace(/'/g, "''")}'`;
    if (typeof val === 'object') return `'${JSON.stringify(val).replace(/'/g, "''")}'::jsonb`;
    return `'${String(val).replace(/'/g, "''")}'`;
}

exports.downloadBackup = async (req, res, next) => {
    try {
        const format = (req.query.format || 'json').toLowerCase();
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const dump = {
            meta: {
                academy: 'SRR Academy Portal',
                exported_at: new Date().toISOString(),
                exported_by: req.user.username,
                note: 'Password hashes are redacted by default for security.',
            },
            tables: {},
        };

        for (const table of BACKUP_TABLES) {
            const { data, error } = await supabase.from(table).select('*');
            if (error) {
                dump.tables[table] = [];
                continue;
            }
            // Redact password_hash in exported backup snapshots
            dump.tables[table] = (data || []).map((row) => {
                if (table === 'users' && 'password_hash' in row) {
                    const { password_hash, ...safe } = row;
                    return { ...safe, password_hash: '[REDACTED]' };
                }
                return row;
            });
        }

        await logActivity(req, 'DATABASE_BACKUP_EXPORTED', 'system', null, {
            format,
            tableCount: Object.keys(dump.tables).length,
        });

        if (format === 'sql') {
            const lines = [
                `-- SRR Academy Database Backup`,
                `-- Exported at: ${dump.meta.exported_at}`,
                `-- Exported by: ${dump.meta.exported_by}`,
                `-- Note: Password hashes are redacted.\n`,
            ];
            for (const [table, rows] of Object.entries(dump.tables)) {
                lines.push(`-- Table: ${table} (${rows.length} rows)`);
                for (const row of rows) {
                    const cols = Object.keys(row);
                    const vals = cols.map((c) => sqlEscape(row[c]));
                    lines.push(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${vals.join(', ')}) ON CONFLICT DO NOTHING;`);
                }
                lines.push('');
            }
            res.setHeader('Content-Type', 'application/sql; charset=utf-8');
            res.setHeader('Content-Disposition', `attachment; filename="srr-backup-${timestamp}.sql"`);
            return res.status(200).send(lines.join('\n'));
        }

        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="srr-backup-${timestamp}.json"`);
        return res.status(200).send(JSON.stringify(dump, null, 2));
    } catch (err) {
        next(err);
    }
};

// ==================== PUBLIC WEBSITE ENDPOINTS (NO PII) ====================
exports.contactMessageSchema = z.object({
    body: z.object({
        name: z.string().min(2, 'Name is required').trim(),
        email: z.string().email('Valid email address is required').trim(),
        phone: z.string().optional().nullable(),
        subject: z.string().min(2, 'Subject is required').trim(),
        message: z.string().min(5, 'Message must be at least 5 characters').trim(),
    }),
});

exports.getPublicFaculty = async (req, res, next) => {
    try {
        const { data, error } = await supabase
            .from('users')
            .select('id, name, subject, qualification')
            .eq('role', 'teacher')
            .eq('is_active', true)
            .order('name', { ascending: true });
        if (error) return res.status(500).json({ success: false, message: error.message });
        return res.status(200).json({ success: true, count: (data || []).length, data: data || [] });
    } catch (err) {
        next(err);
    }
};

exports.submitContactMessage = async (req, res, next) => {
    try {
        const { name, email, phone, subject, message } = req.body;
        const { data, error } = await supabase
            .from('contact_messages')
            .insert({
                name,
                email: email.toLowerCase(),
                phone: phone || null,
                subject,
                message,
                status: 'New',
            })
            .select('id, created_at')
            .single();
        if (error) return res.status(400).json({ success: false, message: error.message });
        return res.status(201).json({
            success: true,
            message: 'Thank you for reaching out! Our team will contact you soon.',
            data,
        });
    } catch (err) {
        next(err);
    }
};

exports.getContactMessages = async (req, res, next) => {
    try {
        const { data, error } = await supabase
            .from('contact_messages')
            .select('*')
            .order('created_at', { ascending: false });
        if (error) return res.status(500).json({ success: false, message: error.message });
        return res.status(200).json({ success: true, count: (data || []).length, data: data || [] });
    } catch (err) {
        next(err);
    }
};
