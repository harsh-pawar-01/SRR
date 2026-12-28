/**
 * authMiddleware.js
 * JWT authentication, role-based authorization, and receptionist permissions.
 */

const jwt = require('jsonwebtoken');
const supabase = require('../config/supabase');

const DEFAULT_RECEPTION_PERMISSIONS = {
    can_admit_students: true,
    can_edit_students: true,
    can_archive_students: false,
    can_promote_students: false,
    can_collect_fees: true,
    can_create_fees: true,
    can_mark_attendance: true,
    can_enter_marks: false,
    can_manage_enquiries: true,
    can_view_reports: true,
    can_manage_visitors: true,
    can_manage_complaints: true,
};

exports.DEFAULT_RECEPTION_PERMISSIONS = DEFAULT_RECEPTION_PERMISSIONS;

exports.protect = async (req, res, next) => {
    let token;

    if (
        req.headers.authorization &&
        req.headers.authorization.startsWith('Bearer')
    ) {
        token = req.headers.authorization.split(' ')[1];
    }

    if (!token) {
        return res.status(401).json({
            success: false,
            message: 'Not authorized, no token provided',
        });
    }

    try {
        if (!process.env.JWT_SECRET) {
            throw new Error('JWT_SECRET is not configured on the server');
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        // Attempt fetching extended fields (falls back gracefully if 003 migration not run yet)
        let user = null;
        let queryErr = null;
        const extResult = await supabase
            .from('users')
            .select('id, username, name, role, subject, phone, email, is_active, permissions, is_archived, qualification, address, shift, monthly_salary, photo_path')
            .eq('id', decoded.id)
            .maybeSingle();

        if (extResult.error && extResult.error.message?.includes('column')) {
            const baseResult = await supabase
                .from('users')
                .select('id, username, name, role, subject, phone, email, is_active')
                .eq('id', decoded.id)
                .maybeSingle();
            user = baseResult.data;
            queryErr = baseResult.error;
        } else {
            user = extResult.data;
            queryErr = extResult.error;
        }

        if (queryErr || !user) {
            return res.status(401).json({
                success: false,
                message: 'Not authorized, user not found',
            });
        }

        if (!user.is_active || user.is_archived) {
            return res.status(403).json({
                success: false,
                message: 'Account is deactivated. Please contact administration.',
            });
        }

        // Normalize receptionist permissions with defaults
        if (user.role === 'reception') {
            user.permissions = {
                ...DEFAULT_RECEPTION_PERMISSIONS,
                ...(user.permissions && typeof user.permissions === 'object' ? user.permissions : {}),
            };
        }

        // Attach student record ID & batch ID
        if (user.role === 'student') {
            const stExt = await supabase
                .from('students')
                .select('id, class_grade, student_code, course_id, batch_id')
                .eq('user_id', user.id)
                .maybeSingle();

            if (stExt.error && stExt.error.message?.includes('column')) {
                const stBase = await supabase
                    .from('students')
                    .select('id, class_grade')
                    .eq('user_id', user.id)
                    .maybeSingle();
                if (stBase.data) {
                    user.studentId = stBase.data.id;
                    user.classGrade = stBase.data.class_grade;
                }
            } else if (stExt.data) {
                user.studentId = stExt.data.id;
                user.classGrade = stExt.data.class_grade;
                user.studentCode = stExt.data.student_code;
                user.courseId = stExt.data.course_id;
                user.batchId = stExt.data.batch_id;
            }
        }

        // Attach assigned batch IDs for teachers
        if (user.role === 'teacher') {
            try {
                const { data: btRows } = await supabase
                    .from('batch_teachers')
                    .select('batch_id')
                    .eq('teacher_id', user.id);
                user.assignedBatchIds = (btRows || []).map((r) => r.batch_id);
            } catch {
                user.assignedBatchIds = [];
            }
        }

        req.user = user;
        return next();
    } catch (err) {
        return res.status(401).json({
            success: false,
            message: 'Not authorized, token invalid or expired',
        });
    }
};

exports.authorize = (...roles) => {
    return (req, res, next) => {
        if (!req.user || !roles.includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: `User role '${req.user?.role || 'unknown'}' is not authorized to access this route`,
            });
        }
        return next();
    };
};

exports.requirePermission = (permissionKey) => {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({ success: false, message: 'Not authorized' });
        }
        if (req.user.role === 'admin') {
            return next();
        }
        if (req.user.role === 'reception') {
            const perms = {
                ...DEFAULT_RECEPTION_PERMISSIONS,
                ...(req.user.permissions || {}),
            };
            if (perms[permissionKey]) {
                return next();
            }
            return res.status(403).json({
                success: false,
                message: `Permission denied: '${permissionKey}' is disabled for your receptionist account`,
            });
        }
        return res.status(403).json({
            success: false,
            message: `User role '${req.user.role}' is not authorized to perform this action`,
        });
    };
};
