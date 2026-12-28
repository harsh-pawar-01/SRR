/**
 * notificationController.js
 * In-app notification inbox endpoints shared across all authenticated roles.
 */

const supabase = require('../config/supabase');

exports.getNotifications = async (req, res, next) => {
    try {
        const { data, error } = await supabase
            .from('notifications')
            .select('*')
            .eq('user_id', req.user.id)
            .order('created_at', { ascending: false })
            .limit(50);

        if (error) return res.status(500).json({ success: false, message: error.message });

        const list = data || [];
        return res.status(200).json({
            success: true,
            count: list.length,
            unreadCount: list.filter((n) => !n.is_read).length,
            data: list,
        });
    } catch (err) {
        next(err);
    }
};

exports.markRead = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { error } = await supabase
            .from('notifications')
            .update({ is_read: true })
            .eq('id', id)
            .eq('user_id', req.user.id);
        if (error) return res.status(400).json({ success: false, message: error.message });
        return res.status(200).json({ success: true, message: 'Notification marked as read' });
    } catch (err) {
        next(err);
    }
};

exports.markAllRead = async (req, res, next) => {
    try {
        const { error } = await supabase
            .from('notifications')
            .update({ is_read: true })
            .eq('user_id', req.user.id)
            .eq('is_read', false);
        if (error) return res.status(400).json({ success: false, message: error.message });
        return res.status(200).json({ success: true, message: 'All notifications marked as read' });
    } catch (err) {
        next(err);
    }
};
