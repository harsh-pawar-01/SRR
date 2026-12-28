/**
 * notificationHelper.js
 * Non-blocking helper to fan out in-app notifications into the notifications table.
 */

const supabase = require('../config/supabase');

async function notifyUsers(userIds, { title, message, type = 'info', link_tab = null }) {
    try {
        const uniqueIds = [...new Set((userIds || []).filter(Boolean))];
        if (uniqueIds.length === 0) return;

        const rows = uniqueIds.map((user_id) => ({
            user_id,
            title,
            message,
            type,
            link_tab,
            is_read: false,
        }));

        const { error } = await supabase.from('notifications').insert(rows);
        if (error) console.warn('Notification insert skipped:', error.message);
    } catch (err) {
        console.warn('Notification helper exception:', err.message);
    }
}

async function notifyRole(role, payload) {
    try {
        const { data } = await supabase
            .from('users')
            .select('id')
            .eq('role', role)
            .eq('is_active', true);
        await notifyUsers((data || []).map((u) => u.id), payload);
    } catch (err) {
        console.warn('notifyRole exception:', err.message);
    }
}

async function notifyBatchStudents(batchIds, payload) {
    try {
        const ids = (batchIds || []).filter(Boolean);
        if (ids.length === 0) return;
        const { data: rows } = await supabase
            .from('batch_students')
            .select('students(user_id)')
            .in('batch_id', ids)
            .eq('status', 'Active');
        const userIds = (rows || []).map((r) => r.students?.user_id).filter(Boolean);

        // Fallback to students.batch_id directly
        const { data: direct } = await supabase
            .from('students')
            .select('user_id')
            .in('batch_id', ids)
            .eq('is_archived', false);

        await notifyUsers([...userIds, ...(direct || []).map((s) => s.user_id)], payload);
    } catch (err) {
        console.warn('notifyBatchStudents exception:', err.message);
    }
}

module.exports = {
    notifyUsers,
    notifyRole,
    notifyBatchStudents,
};
