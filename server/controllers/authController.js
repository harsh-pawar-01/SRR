/**
 * authController.js
 * Authentication, session identity, self-profile editing, photo upload, and password change.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const supabase = require('../config/supabase');
const { uploadBuffer, createSignedUrl, removeFile } = require('../utils/storage');
const { logActivity } = require('../utils/activityLogger');
const { notifyRole } = require('../utils/notificationHelper');

const generateToken = (id, role) => {
    if (!process.env.JWT_SECRET) {
        throw new Error('JWT_SECRET is missing from environment variables');
    }
    return jwt.sign({ id, role }, process.env.JWT_SECRET, {
        expiresIn: '7d',
    });
};

exports.loginSchema = z.object({
    body: z.object({
        username: z.string().min(1, 'Username is required').trim(),
        password: z.string().min(1, 'Password is required'),
        expectedRole: z.enum(['student', 'teacher', 'reception', 'receptionist', 'admin'], {
            message: 'A valid login portal role is required',
        }),
    }),
});

exports.updateProfileSchema = z.object({
    body: z.object({
        name: z.string().min(2).trim().optional(),
        phone: z.string().min(7).trim().optional(),
        email: z.string().email().optional().nullable().or(z.literal('')),
        qualification: z.string().optional().nullable(),
        address: z.string().optional().nullable(),
    }),
});

exports.changePasswordSchema = z.object({
    body: z.object({
        currentPassword: z.string().min(1, 'Current password is required'),
        newPassword: z.string().min(6, 'New password must be at least 6 characters'),
    }),
});

exports.forgotPasswordSchema = z.object({
    body: z.object({
        identifier: z.string().min(3, 'Enter your username or registered email').trim(),
    }),
});

exports.resetPasswordSchema = z.object({
    body: z.object({
        token: z.string().min(20, 'Valid reset token is required').trim(),
        newPassword: z.string().min(6, 'New password must be at least 6 characters'),
    }),
});

exports.loginUser = async (req, res, next) => {
    try {
        const { username, password, expectedRole } = req.body;
        const normalizedExpected = expectedRole === 'receptionist' ? 'reception' : expectedRole;

        const { data: user, error } = await supabase
            .from('users')
            .select('id, username, password_hash, name, role, subject, phone, email, is_active')
            .eq('username', username.trim())
            .maybeSingle();

        if (error || !user || !user.is_active) {
            return res.status(401).json({
                success: false,
                message: 'Invalid username or password',
            });
        }

        const isMatch = await bcrypt.compare(password, user.password_hash);
        if (!isMatch) {
            return res.status(401).json({
                success: false,
                message: 'Invalid username or password',
            });
        }

        // Strict portal-role match: role ALWAYS comes from database, never from browser input.
        // Reject cross-portal sign-in and issue NO token / NO session.
        if (user.role !== normalizedExpected) {
            const roleLabel = {
                student: 'Student',
                teacher: 'Teacher',
                reception: 'Receptionist',
                admin: 'Admin',
            }[normalizedExpected] || normalizedExpected;
            return res.status(403).json({
                success: false,
                message: `Access denied: This login tab accepts only ${roleLabel} accounts. Please sign in from the correct portal tab.`,
            });
        }

        const token = generateToken(user.id, user.role);

        let studentDetails = null;
        if (user.role === 'student') {
            const { data: studentRecord } = await supabase
                .from('students')
                .select('id, class_grade, admission_date')
                .eq('user_id', user.id)
                .maybeSingle();
            studentDetails = studentRecord;
        }

        const safeUser = {
            id: user.id,
            username: user.username,
            name: user.name,
            role: user.role,
            subject: user.subject,
            phone: user.phone,
            email: user.email,
            studentId: studentDetails?.id || null,
            classGrade: studentDetails?.class_grade || null,
        };

        return res.status(200).json({
            success: true,
            message: 'Login successful',
            data: { token, user: safeUser },
        });
    } catch (err) {
        next(err);
    }
};

exports.getMe = async (req, res, next) => {
    try {
        const photoUrl = req.user.photo_path ? await createSignedUrl(req.user.photo_path, 3600) : null;
        return res.status(200).json({
            success: true,
            data: { ...req.user, photo_url: photoUrl },
        });
    } catch (err) {
        next(err);
    }
};

exports.updateMyProfile = async (req, res, next) => {
    try {
        const updates = { updated_at: new Date().toISOString() };
        if (req.body.phone !== undefined) updates.phone = req.body.phone;
        if (req.body.email !== undefined) updates.email = req.body.email ? req.body.email.trim() : null;
        if (req.body.address !== undefined) updates.address = req.body.address ? req.body.address.trim() : null;

        // Only staff (not students) can self-edit name & qualification
        if (req.user.role !== 'student') {
            if (req.body.name !== undefined) updates.name = req.body.name;
            if (req.body.qualification !== undefined) {
                updates.qualification = req.body.qualification ? req.body.qualification.trim() : null;
            }
        }

        const { data: updated, error } = await supabase
            .from('users')
            .update(updates)
            .eq('id', req.user.id)
            .select('id, username, name, role, subject, phone, email, qualification, address, shift, monthly_salary, photo_path')
            .single();

        if (error) return res.status(400).json({ success: false, message: error.message });

        // Keep student mobile/address synced if student edits contact info
        if (req.user.role === 'student' && req.user.studentId) {
            const stUpd = {};
            if (req.body.phone !== undefined) stUpd.mobile_no = req.body.phone;
            if (req.body.address !== undefined) stUpd.address = req.body.address;
            if (Object.keys(stUpd).length > 0) {
                await supabase.from('students').update(stUpd).eq('id', req.user.studentId);
            }
        }

        const photoUrl = updated.photo_path ? await createSignedUrl(updated.photo_path, 3600) : null;
        await logActivity(req, 'PROFILE_UPDATED', 'user', req.user.id, { fields: Object.keys(req.body) });

        return res.status(200).json({
            success: true,
            message: 'Profile updated successfully',
            data: { ...updated, photo_url: photoUrl },
        });
    } catch (err) {
        next(err);
    }
};

exports.uploadMyPhoto = async (req, res, next) => {
    try {
        if (!req.file) return res.status(400).json({ success: false, message: 'Image file is required' });
        if (!req.file.mimetype.startsWith('image/')) {
            return res.status(400).json({ success: false, message: 'Only JPEG, PNG, or WEBP images allowed' });
        }

        const uploaded = await uploadBuffer(
            `users/${req.user.id}/photo`,
            req.file.originalname,
            req.file.buffer,
            req.file.mimetype
        );

        await supabase
            .from('users')
            .update({ photo_path: uploaded.filePath, updated_at: new Date().toISOString() })
            .eq('id', req.user.id);

        if (req.user.role === 'student' && req.user.studentId) {
            await supabase
                .from('students')
                .update({ photo_path: uploaded.filePath })
                .eq('id', req.user.studentId);
        }

        if (req.user.photo_path) {
            await removeFile(req.user.photo_path).catch(() => {});
        }

        const photoUrl = await createSignedUrl(uploaded.filePath, 3600);
        return res.status(200).json({
            success: true,
            message: 'Profile photo updated',
            data: { photo_path: uploaded.filePath, photo_url: photoUrl },
        });
    } catch (err) {
        next(err);
    }
};

exports.changePassword = async (req, res, next) => {
    try {
        const { currentPassword, newPassword } = req.body;
        const { data: user, error } = await supabase
            .from('users')
            .select('id, password_hash')
            .eq('id', req.user.id)
            .single();

        if (error || !user) return res.status(404).json({ success: false, message: 'User not found' });

        const isMatch = await bcrypt.compare(currentPassword, user.password_hash);
        if (!isMatch) {
            return res.status(400).json({ success: false, message: 'Current password is incorrect' });
        }

        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(newPassword, salt);

        const { error: updErr } = await supabase
            .from('users')
            .update({ password_hash: passwordHash, updated_at: new Date().toISOString() })
            .eq('id', req.user.id);

        if (updErr) return res.status(500).json({ success: false, message: updErr.message });

        await logActivity(req, 'PASSWORD_CHANGED', 'user', req.user.id, {});
        return res.status(200).json({ success: true, message: 'Password updated successfully' });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Request password reset (rate-limited, generic response, never leaks raw token)
 * @route   POST /api/auth/forgot-password
 * @access  Public
 */
exports.forgotPassword = async (req, res, next) => {
    try {
        const identifier = req.body.identifier.trim();
        let { data: user } = await supabase
            .from('users')
            .select('id, username, name, email, role, is_active')
            .eq('username', identifier)
            .maybeSingle();

        if (!user && identifier.includes('@')) {
            const byEmail = await supabase
                .from('users')
                .select('id, username, name, email, role, is_active')
                .eq('email', identifier.toLowerCase())
                .maybeSingle();
            user = byEmail.data;
        }

        if (user && user.is_active) {
            const rawToken = crypto.randomBytes(32).toString('hex');
            const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
            const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString(); // 30 mins

            await supabase.from('password_reset_tokens').insert({
                user_id: user.id,
                token_hash: tokenHash,
                expires_at: expiresAt,
            });

            // Notify admins so they can verify identity and assist when SMTP is not configured
            await notifyRole('admin', {
                title: `Password Reset Request: ${user.username}`,
                message: `${user.name} (${user.role}) requested a password reset. You can reset it in Accounts & Logs.`,
                type: 'info',
                link_tab: 'accounts',
            });

            await logActivity({ user, headers: req.headers, socket: req.socket }, 'PASSWORD_RESET_REQUESTED', 'user', user.id, {
                username: user.username,
            });

            // Test-mode only local capture (never sent over HTTP, never sent via email, never active in production)
            if (process.env.NODE_ENV !== 'production' && process.env.E2E_RESET_TOKEN_FILE && user.username.startsWith('test_')) {
                const target = path.resolve(process.env.E2E_RESET_TOKEN_FILE);
                fs.mkdirSync(path.dirname(target), { recursive: true });
                fs.writeFileSync(target, JSON.stringify({ username: user.username, token: rawToken, expiresAt }), 'utf8');
            }

            // Log token only to server console in non-production dev environments if no mailer is wired
            if (process.env.NODE_ENV !== 'production') {
                console.log(`[DEV ONLY] Password reset token created for '${user.username}': ${rawToken}`);
            }
        }

        // Always return the same generic response to prevent account enumeration
        return res.status(200).json({
            success: true,
            message:
                'If an active account matches those details, a password reset request has been registered. If you do not receive a reset link via email, please contact the academy office for verification.',
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Complete password reset using single-use expiring token
 * @route   POST /api/auth/reset-password
 * @access  Public
 */
exports.resetPassword = async (req, res, next) => {
    try {
        const { token, newPassword } = req.body;
        const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');

        const { data: row } = await supabase
            .from('password_reset_tokens')
            .select('*')
            .eq('token_hash', tokenHash)
            .is('used_at', null)
            .maybeSingle();

        if (!row || new Date(row.expires_at) < new Date()) {
            return res.status(400).json({
                success: false,
                message: 'Reset token is invalid or has expired.',
            });
        }

        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(newPassword, salt);
        const now = new Date().toISOString();

        await supabase.from('users').update({ password_hash: passwordHash, updated_at: now }).eq('id', row.user_id);
        await supabase.from('password_reset_tokens').update({ used_at: now }).eq('id', row.id);

        return res.status(200).json({
            success: true,
            message: 'Password reset successfully. You may now sign in with your new password.',
        });
    } catch (err) {
        next(err);
    }
};
