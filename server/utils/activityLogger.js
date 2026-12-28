/**
 * activityLogger.js
 * Records administrative and operational audit events in activity_logs.
 */

const supabase = require('../config/supabase');

async function logActivity(req, action, entityType, entityId = null, details = {}) {
    try {
        const actor = req?.user || null;
        const ip =
            (req?.headers?.['x-forwarded-for'] || '').split(',')[0].trim() ||
            req?.socket?.remoteAddress ||
            null;

        const { error } = await supabase.from('activity_logs').insert({
            actor_id: actor?.id || null,
            actor_name: actor?.name || actor?.username || 'System',
            actor_role: actor?.role || 'system',
            action,
            entity_type: entityType,
            entity_id: entityId ? String(entityId) : null,
            details: details || {},
            ip_address: ip,
        });

        if (error) {
            console.warn('Activity log skipped:', error.message);
        }
    } catch (err) {
        console.warn('Activity log exception:', err.message);
    }
}

module.exports = { logActivity };
