/**
 * noticeController.js
 * Announcements & notices targeting all, batches, teachers, or students with expiry dates.
 */

const { z } = require('zod');
const supabase = require('../config/supabase');
const { logActivity } = require('../utils/activityLogger');
const { notifyRole, notifyBatchStudents } = require('../utils/notificationHelper');

exports.createNoticeSchema = z.object({
    body: z.object({
        title: z.string().min(2, 'Notice title is required').trim(),
        body: z.string().min(3, 'Notice message is required').trim(),
        target_type: z.enum(['all', 'batches', 'teachers', 'students']).default('all'),
        target_batch_ids: z.array(z.string().uuid()).optional(),
        target_user_ids: z.array(z.string().uuid()).optional(),
        priority: z.enum(['normal', 'important', 'urgent']).default('normal'),
        is_pinned: z.boolean().optional(),
        expires_at: z.string().optional().nullable().or(z.literal('')),
    }),
});

exports.getNotices = async (req, res, next) => {
    try {
        const { include_expired } = req.query;

        let query = supabase
            .from('notices')
            .select('*')
            .eq('is_active', true)
            .order('is_pinned', { ascending: false })
            .order('created_at', { ascending: false });

        const { data, error } = await query;
        if (error) return res.status(500).json({ success: false, message: error.message });

        const now = new Date();
        let list = data || [];

        if (req.user.role !== 'admin' || include_expired !== 'true') {
            list = list.filter((n) => !n.expires_at || new Date(n.expires_at) >= now);
        }

        // Filter visibility by role
        if (req.user.role === 'student') {
            list = list.filter(
                (n) =>
                    n.target_type === 'all' ||
                    n.target_type === 'students' ||
                    (n.target_type === 'batches' && req.user.batchId && (n.target_batch_ids || []).includes(req.user.batchId)) ||
                    (n.target_user_ids || []).includes(req.user.id)
            );
        } else if (req.user.role === 'teacher') {
            const assigned = req.user.assignedBatchIds || [];
            list = list.filter(
                (n) =>
                    n.created_by === req.user.id ||
                    n.target_type === 'all' ||
                    n.target_type === 'teachers' ||
                    (n.target_type === 'batches' && (n.target_batch_ids || []).some((bid) => assigned.includes(bid))) ||
                    (n.target_user_ids || []).includes(req.user.id)
            );
        }

        return res.status(200).json({ success: true, count: list.length, data: list });
    } catch (err) {
        next(err);
    }
};

exports.createNotice = async (req, res, next) => {
    try {
        const body = req.body;
        let targetType = body.target_type;
        let targetBatchIds = body.target_batch_ids || [];

        // Teachers may only publish notices to their own assigned batches
        if (req.user.role === 'teacher') {
            const assigned = req.user.assignedBatchIds || [];
            targetType = 'batches';
            targetBatchIds = targetBatchIds.filter((id) => assigned.includes(id));
            if (targetBatchIds.length === 0) {
                return res.status(403).json({
                    success: false,
                    message: 'Teachers can only send notices to their assigned batches',
                });
            }
        }

        const payload = {
            title: body.title,
            body: body.body,
            target_type: targetType,
            target_batch_ids: targetBatchIds,
            target_user_ids: body.target_user_ids || [],
            priority: body.priority || 'normal',
            is_pinned: req.user.role === 'admin' ? Boolean(body.is_pinned) : false,
            expires_at: body.expires_at ? new Date(body.expires_at).toISOString() : null,
            is_active: true,
            created_by: req.user.id,
            created_by_name: req.user.name || req.user.username,
            created_by_role: req.user.role,
        };

        const { data, error } = await supabase.from('notices').insert(payload).select('*').single();
        if (error) return res.status(400).json({ success: false, message: error.message });

        await logActivity(req, 'NOTICE_CREATED', 'notice', data.id, {
            title: data.title,
            target_type: data.target_type,
        });

        const nPayload = {
            title: `Notice: ${data.title}`,
            message: data.body.slice(0, 140),
            type: 'notice',
            link_tab: 'notices',
        };
        if (data.target_type === 'all') {
            await Promise.all([notifyRole('student', nPayload), notifyRole('teacher', nPayload)]);
        } else if (data.target_type === 'teachers') {
            await notifyRole('teacher', nPayload);
        } else if (data.target_type === 'students') {
            await notifyRole('student', nPayload);
        } else if (data.target_type === 'batches') {
            await notifyBatchStudents(data.target_batch_ids || [], nPayload);
        }

        return res.status(201).json({ success: true, message: 'Notice published successfully', data });
    } catch (err) {
        next(err);
    }
};

exports.updateNotice = async (req, res, next) => {
    try {
        const { id } = req.params;
        const updates = { ...req.body, updated_at: new Date().toISOString() };
        if (updates.expires_at === '') updates.expires_at = null;
        if (updates.expires_at) updates.expires_at = new Date(updates.expires_at).toISOString();

        const { data, error } = await supabase.from('notices').update(updates).eq('id', id).select('*').maybeSingle();
        if (error || !data) return res.status(404).json({ success: false, message: error?.message || 'Notice not found' });

        await logActivity(req, 'NOTICE_UPDATED', 'notice', id, { title: data.title });
        return res.status(200).json({ success: true, message: 'Notice updated', data });
    } catch (err) {
        next(err);
    }
};

exports.deleteNotice = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { data: notice } = await supabase.from('notices').select('id, created_by').eq('id', id).maybeSingle();
        if (!notice) return res.status(404).json({ success: false, message: 'Notice not found' });

        if (req.user.role !== 'admin' && notice.created_by !== req.user.id) {
            return res.status(403).json({ success: false, message: 'Access denied' });
        }

        await supabase.from('notices').update({ is_active: false }).eq('id', id);
        await logActivity(req, 'NOTICE_DELETED', 'notice', id, {});
        return res.status(200).json({ success: true, message: 'Notice removed' });
    } catch (err) {
        next(err);
    }
};
