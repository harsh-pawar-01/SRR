/**
 * userController.js
 * Admin-only management for staff & student accounts, permissions, and activation.
 */

const bcrypt = require('bcryptjs');
const { z } = require('zod');
const supabase = require('../config/supabase');
const { DEFAULT_RECEPTION_PERMISSIONS } = require('../middleware/authMiddleware');
const { logActivity } = require('../utils/activityLogger');

const PERMISSIONS_SCHEMA = z.object({
    can_admit_students: z.boolean().optional(),
    can_edit_students: z.boolean().optional(),
    can_archive_students: z.boolean().optional(),
    can_promote_students: z.boolean().optional(),
    can_collect_fees: z.boolean().optional(),
    can_create_fees: z.boolean().optional(),
    can_mark_attendance: z.boolean().optional(),
    can_enter_marks: z.boolean().optional(),
    can_manage_enquiries: z.boolean().optional(),
    can_view_reports: z.boolean().optional(),
    can_manage_visitors: z.boolean().optional(),
    can_manage_complaints: z.boolean().optional(),
});

const USER_SELECT_FIELDS =
    'id, username, name, role, subject, phone, email, is_active, is_archived, qualification, address, shift, monthly_salary, permissions, photo_path, created_at, updated_at';

// Schema for creating staff user
exports.createUserSchema = z.object({
    body: z
        .object({
            username: z.string().min(3, 'Username must be at least 3 characters').trim(),
            password: z.string().min(6, 'Password must be at least 6 characters'),
            name: z.string().min(2, 'Name is required').trim(),
            role: z.enum(['teacher', 'reception', 'admin'], {
                message: "Role must be 'teacher', 'reception', or 'admin'",
            }),
            subject: z.string().min(1).trim().optional().nullable(),
            phone: z.string().min(7, 'Valid phone number is required').trim(),
            email: z.string().email('Invalid email address').optional().nullable().or(z.literal('')),
            qualification: z.string().optional().nullable(),
            address: z.string().optional().nullable(),
            shift: z.string().optional().nullable(),
            monthly_salary: z.coerce.number().min(0).optional(),
            permissions: PERMISSIONS_SCHEMA.optional(),
        })
        .refine(
            (data) => {
                if (data.role === 'teacher' && !data.subject) {
                    return false;
                }
                return true;
            },
            {
                message: 'Subject is required for teacher role',
                path: ['subject'],
            }
        ),
});

// Schema for updating user
exports.updateUserSchema = z.object({
    body: z.object({
        name: z.string().min(2).trim().optional(),
        subject: z.string().min(1).trim().optional().nullable(),
        phone: z.string().min(7).trim().optional(),
        email: z.string().email().optional().nullable().or(z.literal('')),
        qualification: z.string().optional().nullable(),
        address: z.string().optional().nullable(),
        shift: z.string().optional().nullable(),
        monthly_salary: z.coerce.number().min(0).optional(),
        permissions: PERMISSIONS_SCHEMA.optional(),
        is_active: z.boolean().optional(),
        password: z.string().min(6).optional(),
    }),
});

/**
 * @desc    Get default receptionist permissions schema
 * @route   GET /api/users/permissions-defaults
 * @access  Private (Admin)
 */
exports.getPermissionsDefaults = async (req, res) => {
    return res.status(200).json({
        success: true,
        data: DEFAULT_RECEPTION_PERMISSIONS,
    });
};

/**
 * @desc    Get users (admin only) with optional filters
 * @route   GET /api/users
 * @access  Private (Admin)
 */
exports.getUsers = async (req, res, next) => {
    try {
        const { role, is_active, search } = req.query;

        let query = supabase
            .from('users')
            .select(USER_SELECT_FIELDS)
            .order('created_at', { ascending: false });

        if (role && role !== 'all') {
            query = query.eq('role', role);
        }
        if (is_active !== undefined && is_active !== '' && is_active !== 'all') {
            query = query.eq('is_active', is_active === 'true');
        }

        const { data: users, error } = await query;

        if (error) {
            return res.status(500).json({ success: false, message: error.message });
        }

        let result = (users || []).map((u) =>
            u.role === 'reception'
                ? {
                      ...u,
                      permissions: {
                          ...DEFAULT_RECEPTION_PERMISSIONS,
                          ...(u.permissions || {}),
                      },
                  }
                : u
        );

        if (search) {
            const s = search.toLowerCase();
            result = result.filter(
                (u) =>
                    u.name?.toLowerCase().includes(s) ||
                    u.username?.toLowerCase().includes(s) ||
                    u.phone?.includes(s) ||
                    u.email?.toLowerCase().includes(s) ||
                    u.subject?.toLowerCase().includes(s)
            );
        }

        return res.status(200).json({
            success: true,
            count: result.length,
            data: result,
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Create new staff user (teacher, reception, admin)
 * @route   POST /api/users
 * @access  Private (Admin)
 */
exports.createUser = async (req, res, next) => {
    try {
        const {
            username,
            password,
            name,
            role,
            subject,
            phone,
            email,
            qualification,
            address,
            shift,
            monthly_salary,
            permissions,
        } = req.body;

        const { data: existingUser } = await supabase
            .from('users')
            .select('id')
            .eq('username', username.trim())
            .maybeSingle();

        if (existingUser) {
            return res.status(400).json({
                success: false,
                message: `Username '${username}' is already taken`,
            });
        }

        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(password, salt);

        const mergedPermissions =
            role === 'reception'
                ? { ...DEFAULT_RECEPTION_PERMISSIONS, ...(permissions || {}) }
                : {};

        const { data: newUser, error } = await supabase
            .from('users')
            .insert({
                username: username.trim(),
                password_hash: passwordHash,
                name: name.trim(),
                role,
                subject: role === 'teacher' ? subject?.trim() : null,
                phone: phone.trim(),
                email: email ? email.trim() : null,
                qualification: qualification ? qualification.trim() : null,
                address: address ? address.trim() : null,
                shift: shift ? shift.trim() : null,
                monthly_salary: Number(monthly_salary) || 0,
                permissions: mergedPermissions,
                is_active: true,
                is_archived: false,
            })
            .select(USER_SELECT_FIELDS)
            .single();

        if (error) {
            return res.status(400).json({ success: false, message: error.message });
        }

        await logActivity(req, 'USER_CREATED', 'user', newUser.id, {
            username: newUser.username,
            role: newUser.role,
            name: newUser.name,
        });

        return res.status(201).json({
            success: true,
            message: `User '${newUser.username}' created successfully`,
            data: newUser,
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Update user profile, status, or receptionist permissions
 * @route   PATCH /api/users/:id
 * @access  Private (Admin)
 */
exports.updateUser = async (req, res, next) => {
    try {
        const { id } = req.params;

        const { data: existing, error: fetchErr } = await supabase
            .from('users')
            .select('id, username, role, permissions')
            .eq('id', id)
            .maybeSingle();

        if (fetchErr || !existing) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        if (req.user.id === id && req.body.is_active === false) {
            return res.status(400).json({
                success: false,
                message: 'You cannot deactivate your own admin account',
            });
        }

        const updates = { updated_at: new Date().toISOString() };
        const fields = ['name', 'subject', 'phone', 'qualification', 'address', 'shift', 'is_active'];
        for (const f of fields) {
            if (req.body[f] !== undefined) {
                updates[f] = typeof req.body[f] === 'string' ? req.body[f].trim() : req.body[f];
            }
        }
        if (req.body.email !== undefined) {
            updates.email = req.body.email ? req.body.email.trim() : null;
        }
        if (req.body.monthly_salary !== undefined) {
            updates.monthly_salary = Number(req.body.monthly_salary) || 0;
        }
        if (req.body.permissions && existing.role === 'reception') {
            updates.permissions = {
                ...DEFAULT_RECEPTION_PERMISSIONS,
                ...(existing.permissions || {}),
                ...req.body.permissions,
            };
        }
        if (req.body.password) {
            const salt = await bcrypt.genSalt(10);
            updates.password_hash = await bcrypt.hash(req.body.password, salt);
        }

        const { data: updatedUser, error } = await supabase
            .from('users')
            .update(updates)
            .eq('id', id)
            .select(USER_SELECT_FIELDS)
            .maybeSingle();

        if (error) {
            return res.status(400).json({ success: false, message: error.message });
        }

        const actionType =
            req.body.is_active === false
                ? 'USER_DEACTIVATED'
                : req.body.is_active === true
                ? 'USER_ACTIVATED'
                : req.body.permissions
                ? 'PERMISSIONS_UPDATED'
                : 'USER_UPDATED';

        await logActivity(req, actionType, 'user', id, {
            username: existing.username,
            changedFields: Object.keys(req.body),
        });

        return res.status(200).json({
            success: true,
            message: 'User updated successfully',
            data: updatedUser,
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Deactivate user account (soft)
 * @route   DELETE /api/users/:id
 * @access  Private (Admin)
 */
exports.deactivateUser = async (req, res, next) => {
    try {
        const { id } = req.params;

        if (req.user.id === id) {
            return res.status(400).json({
                success: false,
                message: 'You cannot deactivate your own admin account',
            });
        }

        const { data: user, error } = await supabase
            .from('users')
            .update({ is_active: false, updated_at: new Date().toISOString() })
            .eq('id', id)
            .select('id, username, name, role, is_active')
            .maybeSingle();

        if (error) {
            return res.status(500).json({ success: false, message: error.message });
        }

        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        await logActivity(req, 'USER_DEACTIVATED', 'user', id, {
            username: user.username,
            role: user.role,
        });

        return res.status(200).json({
            success: true,
            message: `User '${user.username}' deactivated successfully`,
            data: user,
        });
    } catch (err) {
        next(err);
    }
};
