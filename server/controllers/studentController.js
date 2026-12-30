/**
 * studentController.js
 * Student management, admissions, soft-archiving, documents, and batch assignments.
 */

const bcrypt = require('bcryptjs');
const { z } = require('zod');
const supabase = require('../config/supabase');
const { generateStudentCode } = require('../utils/grading');
const { uploadBuffer, createSignedUrl, removeFile } = require('../utils/storage');
const { logActivity } = require('../utils/activityLogger');

const STUDENT_SELECT = `
    id,
    user_id,
    student_code,
    mobile_no,
    parent_name,
    parent_mobile_no,
    address,
    college_name,
    class_grade,
    course_id,
    batch_id,
    dob,
    gender,
    blood_group,
    emergency_contact,
    photo_path,
    notes,
    is_archived,
    archived_at,
    admission_date,
    users (
        id,
        username,
        name,
        phone,
        email,
        is_active
    ),
    courses (
        id,
        code,
        name,
        base_fee
    ),
    batches (
        id,
        code,
        name,
        timings,
        classroom,
        class_grade
    ),
    marks (
        id,
        test_name,
        subject,
        marks_obtained,
        total_marks,
        grade,
        date
    ),
    attendance (
        id,
        date,
        status,
        remarks
    ),
    fees (
        id,
        total_amount,
        paid_amount,
        scholarship_amount,
        late_fee_amount,
        status,
        due_date
    )
`;

exports.admitStudentSchema = z.object({
    body: z.object({
        name: z.string().min(2, 'Student full name is required').trim(),
        username: z.string().min(3, 'Username must be at least 3 characters').trim(),
        password: z.string().min(6, 'Password must be at least 6 characters'),
        mobileNo: z.string().min(10, 'Student mobile number is required').trim(),
        parentName: z.string().min(2, 'Parent name is required').trim(),
        parentMobNo: z.string().min(10, 'Parent mobile number is required').trim(),
        address: z.string().min(3, 'Address is required').trim(),
        collegeName: z.string().min(2, 'College name is required').trim(),
        classGrade: z.enum(['11th', '12th'], {
            message: "Class grade must be '11th' or '12th'",
        }),
        email: z.string().email().optional().nullable().or(z.literal('')),
        courseId: z.string().uuid().optional().nullable().or(z.literal('')),
        batchId: z.string().uuid().optional().nullable().or(z.literal('')),
        dob: z.string().optional().nullable().or(z.literal('')),
        gender: z.enum(['Male', 'Female', 'Other']).optional().nullable().or(z.literal('')),
        bloodGroup: z.string().optional().nullable(),
        emergencyContact: z.string().optional().nullable(),
        notes: z.string().optional().nullable(),
        initialTotalFee: z.coerce.number().min(0).optional(),
        feeDueDate: z.string().optional().nullable(),
    }),
});

exports.updateStudentSchema = z.object({
    body: z.object({
        name: z.string().min(2).trim().optional(),
        mobileNo: z.string().min(7).trim().optional(),
        parentName: z.string().min(2).trim().optional(),
        parentMobNo: z.string().min(7).trim().optional(),
        address: z.string().min(2).trim().optional(),
        collegeName: z.string().min(2).trim().optional(),
        classGrade: z.enum(['11th', '12th']).optional(),
        email: z.string().email().optional().nullable().or(z.literal('')),
        courseId: z.string().uuid().optional().nullable().or(z.literal('')),
        batchId: z.string().uuid().optional().nullable().or(z.literal('')),
        dob: z.string().optional().nullable().or(z.literal('')),
        gender: z.enum(['Male', 'Female', 'Other']).optional().nullable().or(z.literal('')),
        bloodGroup: z.string().optional().nullable(),
        emergencyContact: z.string().optional().nullable(),
        notes: z.string().optional().nullable(),
        is_active: z.boolean().optional(),
        password: z.string().min(6).optional(),
    }),
});

async function decorateStudent(student) {
    if (!student) return null;
    const photoUrl = student.photo_path ? await createSignedUrl(student.photo_path) : null;
    return { ...student, photo_url: photoUrl };
}

/**
 * @desc    Admit a new student (Admin / Reception)
 * @route   POST /api/students/admit
 * @access  Private (Admin, Reception with can_admit_students)
 */
exports.admitStudent = async (req, res, next) => {
    try {
        const {
            name,
            username,
            password,
            mobileNo,
            parentName,
            parentMobNo,
            address,
            collegeName,
            classGrade,
            email,
            courseId,
            batchId,
            dob,
            gender,
            bloodGroup,
            emergencyContact,
            notes,
            initialTotalFee,
            feeDueDate,
        } = req.body;

        const { data: existingUser } = await supabase
            .from('users')
            .select('id')
            .eq('username', username.trim())
            .maybeSingle();

        if (existingUser) {
            return res.status(400).json({
                success: false,
                message: `Username '${username}' is already in use`,
            });
        }

        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(password, salt);

        const { data: user, error: userError } = await supabase
            .from('users')
            .insert({
                username: username.trim(),
                password_hash: passwordHash,
                name: name.trim(),
                role: 'student',
                phone: mobileNo.trim(),
                email: email ? email.trim() : null,
                is_active: true,
                is_archived: false,
            })
            .select('id, username, name, role, phone, email, is_active')
            .single();

        if (userError) {
            return res.status(400).json({ success: false, message: userError.message });
        }

        const studentCode = await generateStudentCode();

        const { data: student, error: studentError } = await supabase
            .from('students')
            .insert({
                user_id: user.id,
                student_code: studentCode,
                mobile_no: mobileNo.trim(),
                parent_name: parentName.trim(),
                parent_mobile_no: parentMobNo.trim(),
                address: address.trim(),
                college_name: collegeName.trim(),
                class_grade: classGrade,
                course_id: courseId || null,
                batch_id: batchId || null,
                dob: dob || null,
                gender: gender || null,
                blood_group: bloodGroup || null,
                emergency_contact: emergencyContact || null,
                notes: notes || null,
                is_archived: false,
            })
            .select('*')
            .single();

        if (studentError) {
            await supabase.from('users').delete().eq('id', user.id);
            return res.status(400).json({ success: false, message: studentError.message });
        }

        // Sync batch_students membership
        if (batchId) {
            await supabase.from('batch_students').upsert(
                { batch_id: batchId, student_id: student.id, status: 'Active' },
                { onConflict: 'batch_id, student_id' }
            );
        }

        // Optional initial fee ledger
        if (initialTotalFee !== undefined && Number(initialTotalFee) > 0) {
            await supabase.from('fees').insert({
                student_id: student.id,
                course_id: courseId || null,
                batch_id: batchId || null,
                total_amount: Number(initialTotalFee),
                paid_amount: 0,
                scholarship_amount: 0,
                late_fee_amount: 0,
                status: 'Pending',
                due_date: feeDueDate || new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
            });
        }

        await logActivity(req, 'STUDENT_ADMITTED', 'student', student.id, {
            student_code: student.student_code,
            name: user.name,
            class_grade: student.class_grade,
            batch_id: batchId || null,
        });

        return res.status(201).json({
            success: true,
            message: `Student '${name}' admitted (${studentCode})`,
            data: { ...student, user, users: user },
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    List students with search, filters, pagination & teacher batch-scoping
 * @route   GET /api/students
 * @access  Private (Admin, Reception, Teacher)
 */
exports.getStudents = async (req, res, next) => {
    try {
        const { class_grade, course_id, batch_id, status, search, include_archived } = req.query;
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 200));

        let query = supabase
            .from('students')
            .select(STUDENT_SELECT)
            .order('admission_date', { ascending: false });

        if (status === 'archived') {
            query = query.eq('is_archived', true);
        } else if (status === 'all' || include_archived === 'true') {
            // return both active and archived
        } else {
            query = query.eq('is_archived', false);
        }

        if (class_grade && class_grade !== 'All') {
            query = query.eq('class_grade', class_grade);
        }
        if (course_id && course_id !== 'All') {
            query = query.eq('course_id', course_id);
        }
        if (batch_id && batch_id !== 'All') {
            query = query.eq('batch_id', batch_id);
        }

        // Teacher batch isolation: teachers only see students in their assigned batches
        if (req.user.role === 'teacher') {
            const assigned = req.user.assignedBatchIds || [];
            if (assigned.length === 0) {
                return res.status(200).json({
                    success: true,
                    count: 0,
                    total: 0,
                    page,
                    totalPages: 1,
                    data: [],
                });
            }
            const { data: bsRows } = await supabase
                .from('batch_students')
                .select('student_id')
                .in('batch_id', assigned)
                .eq('status', 'Active');
            const allowedIds = [...new Set((bsRows || []).map((r) => r.student_id))];
            if (allowedIds.length === 0) {
                query = query.in('batch_id', assigned);
            } else {
                query = query.in('id', allowedIds);
            }
        }

        const { data: students, error } = await query;

        if (error) {
            return res.status(500).json({ success: false, message: error.message });
        }

        let filtered = students || [];

        if (search) {
            const s = search.toLowerCase();
            filtered = filtered.filter(
                (item) =>
                    item.users?.name?.toLowerCase().includes(s) ||
                    item.users?.username?.toLowerCase().includes(s) ||
                    item.student_code?.toLowerCase().includes(s) ||
                    item.college_name?.toLowerCase().includes(s) ||
                    item.mobile_no?.includes(s) ||
                    item.parent_name?.toLowerCase().includes(s)
            );
        }

        const total = filtered.length;
        const start = (page - 1) * limit;
        const paginated = filtered.slice(start, start + limit);

        const decorated = await Promise.all(paginated.map(decorateStudent));

        return res.status(200).json({
            success: true,
            count: decorated.length,
            total,
            page,
            totalPages: Math.max(1, Math.ceil(total / limit)),
            data: decorated,
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Get single student full profile with documents
 * @route   GET /api/students/:id
 * @access  Private
 */
exports.getStudentById = async (req, res, next) => {
    try {
        const { id } = req.params;
        let studentId = id;
        if (id === 'me') {
            if (req.user.role !== 'student') {
                return res.status(400).json({ success: false, message: "'/students/me' is only accessible to students" });
            }
            studentId = req.user.studentId;
        }

        const { data: student, error } = await supabase
            .from('students')
            .select(`
                ${STUDENT_SELECT},
                student_documents (
                    id,
                    title,
                    doc_type,
                    file_name,
                    file_path,
                    mime_type,
                    file_size,
                    uploaded_at
                )
            `)
            .eq('id', studentId)
            .maybeSingle();

        if (error || !student) {
            return res.status(404).json({ success: false, message: 'Student not found' });
        }

        // Student self-only check
        if (req.user.role === 'student' && student.user_id !== req.user.id) {
            return res.status(403).json({
                success: false,
                message: 'Access denied: You can only view your own student record',
            });
        }

        // Teacher assigned-batch check
        if (req.user.role === 'teacher') {
            const assigned = req.user.assignedBatchIds || [];
            const inAssigned = student.batch_id && assigned.includes(student.batch_id);
            if (!inAssigned) {
                const { data: membership } = await supabase
                    .from('batch_students')
                    .select('id')
                    .eq('student_id', student.id)
                    .in('batch_id', assigned.length ? assigned : ['00000000-0000-0000-0000-000000000000'])
                    .maybeSingle();
                if (!membership) {
                    return res.status(403).json({
                        success: false,
                        message: 'Access denied: Student is not in your assigned batches',
                    });
                }
            }
        }

        const photoUrl = student.photo_path ? await createSignedUrl(student.photo_path) : null;
        const docs = await Promise.all(
            (student.student_documents || []).map(async (d) => ({
                ...d,
                download_url: await createSignedUrl(d.file_path),
            }))
        );

        return res.status(200).json({
            success: true,
            data: {
                ...student,
                photo_url: photoUrl,
                student_documents: docs,
            },
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Update student profile & assignments
 * @route   PATCH /api/students/:id
 * @access  Private (Admin, Reception with can_edit_students)
 */
exports.updateStudent = async (req, res, next) => {
    try {
        const { id } = req.params;
        const {
            name,
            mobileNo,
            parentName,
            parentMobNo,
            address,
            collegeName,
            classGrade,
            email,
            courseId,
            batchId,
            dob,
            gender,
            bloodGroup,
            emergencyContact,
            notes,
            is_active,
            password,
        } = req.body;

        const studentUpdates = { updated_at: new Date().toISOString() };
        if (mobileNo !== undefined) studentUpdates.mobile_no = mobileNo.trim();
        if (parentName !== undefined) studentUpdates.parent_name = parentName.trim();
        if (parentMobNo !== undefined) studentUpdates.parent_mobile_no = parentMobNo.trim();
        if (address !== undefined) studentUpdates.address = address.trim();
        if (collegeName !== undefined) studentUpdates.college_name = collegeName.trim();
        if (classGrade !== undefined) studentUpdates.class_grade = classGrade;
        if (courseId !== undefined) studentUpdates.course_id = courseId || null;
        if (batchId !== undefined) studentUpdates.batch_id = batchId || null;
        if (dob !== undefined) studentUpdates.dob = dob || null;
        if (gender !== undefined) studentUpdates.gender = gender || null;
        if (bloodGroup !== undefined) studentUpdates.blood_group = bloodGroup || null;
        if (emergencyContact !== undefined) studentUpdates.emergency_contact = emergencyContact || null;
        if (notes !== undefined) studentUpdates.notes = notes || null;

        const { data: updatedStudent, error } = await supabase
            .from('students')
            .update(studentUpdates)
            .eq('id', id)
            .select('*')
            .maybeSingle();

        if (error || !updatedStudent) {
            return res.status(400).json({ success: false, message: error?.message || 'Student not found' });
        }

        // Sync batch_students if batch changed
        if (batchId) {
            await supabase.from('batch_students').upsert(
                { batch_id: batchId, student_id: id, status: 'Active' },
                { onConflict: 'batch_id, student_id' }
            );
        }

        // Sync user fields
        const userUpdates = { updated_at: new Date().toISOString() };
        let hasUserUpdates = false;
        if (name !== undefined) {
            userUpdates.name = name.trim();
            hasUserUpdates = true;
        }
        if (mobileNo !== undefined) {
            userUpdates.phone = mobileNo.trim();
            hasUserUpdates = true;
        }
        if (email !== undefined) {
            userUpdates.email = email ? email.trim() : null;
            hasUserUpdates = true;
        }
        if (is_active !== undefined && req.user.role === 'admin') {
            userUpdates.is_active = is_active;
            hasUserUpdates = true;
        }
        if (password && req.user.role === 'admin') {
            const salt = await bcrypt.genSalt(10);
            userUpdates.password_hash = await bcrypt.hash(password, salt);
            hasUserUpdates = true;
        }

        if (hasUserUpdates) {
            const { error: uErr } = await supabase.from('users').update(userUpdates).eq('id', updatedStudent.user_id);
            if (uErr) {
                return res.status(400).json({ success: false, message: uErr.message });
            }
        }

        await logActivity(req, 'STUDENT_UPDATED', 'student', id, {
            student_code: updatedStudent.student_code,
            changedFields: Object.keys(req.body),
        });

        return res.status(200).json({
            success: true,
            message: 'Student record updated successfully',
            data: updatedStudent,
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Soft-archive a student (preserves marks, attendance & fee history)
 * @route   DELETE /api/students/:id
 * @access  Private (Admin, Reception with can_archive_students)
 */
exports.deleteStudent = async (req, res, next) => {
    try {
        const { id } = req.params;

        const { data: student } = await supabase
            .from('students')
            .select('id, user_id, student_code')
            .eq('id', id)
            .maybeSingle();

        if (!student) {
            return res.status(404).json({ success: false, message: 'Student not found' });
        }

        const now = new Date().toISOString();

        const { error: stErr } = await supabase
            .from('students')
            .update({ is_archived: true, archived_at: now, updated_at: now })
            .eq('id', id);

        if (stErr) {
            return res.status(500).json({ success: false, message: stErr.message });
        }

        await supabase
            .from('users')
            .update({ is_active: false, is_archived: true, archived_at: now, updated_at: now })
            .eq('id', student.user_id);

        await logActivity(req, 'STUDENT_ARCHIVED', 'student', id, {
            student_code: student.student_code,
        });

        return res.status(200).json({
            success: true,
            message: 'Student archived safely (all academic & fee history preserved)',
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Restore an archived student
 * @route   POST /api/students/:id/restore
 * @access  Private (Admin)
 */
exports.restoreStudent = async (req, res, next) => {
    try {
        const { id } = req.params;

        const { data: student } = await supabase
            .from('students')
            .select('id, user_id, student_code')
            .eq('id', id)
            .maybeSingle();

        if (!student) {
            return res.status(404).json({ success: false, message: 'Student not found' });
        }

        const now = new Date().toISOString();
        await supabase
            .from('students')
            .update({ is_archived: false, archived_at: null, updated_at: now })
            .eq('id', id);

        await supabase
            .from('users')
            .update({ is_active: true, is_archived: false, archived_at: null, updated_at: now })
            .eq('id', student.user_id);

        await logActivity(req, 'STUDENT_RESTORED', 'student', id, {
            student_code: student.student_code,
        });

        return res.status(200).json({
            success: true,
            message: 'Student restored to active roster',
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Upload student profile photo to Supabase Storage
 * @route   POST /api/students/:id/photo
 * @access  Private (Admin, Reception with can_edit_students)
 */
exports.uploadStudentPhoto = async (req, res, next) => {
    try {
        const { id } = req.params;
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'Photo file is required' });
        }
        if (!req.file.mimetype.startsWith('image/')) {
            return res.status(400).json({ success: false, message: 'Only image files (JPEG, PNG, WEBP) are allowed' });
        }

        const { data: student } = await supabase
            .from('students')
            .select('id, photo_path, student_code')
            .eq('id', id)
            .maybeSingle();

        if (!student) {
            return res.status(404).json({ success: false, message: 'Student not found' });
        }

        const uploaded = await uploadBuffer(
            `students/${id}/photo`,
            req.file.originalname,
            req.file.buffer,
            req.file.mimetype
        );

        await supabase
            .from('students')
            .update({ photo_path: uploaded.filePath, updated_at: new Date().toISOString() })
            .eq('id', id);

        if (student.photo_path) {
            await removeFile(student.photo_path).catch(() => {});
        }

        const photoUrl = await createSignedUrl(uploaded.filePath);

        await logActivity(req, 'STUDENT_PHOTO_UPLOADED', 'student', id, {
            student_code: student.student_code,
        });

        return res.status(200).json({
            success: true,
            message: 'Photo uploaded successfully',
            data: { photo_path: uploaded.filePath, photo_url: photoUrl },
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    List student documents with signed URLs
 * @route   GET /api/students/:id/documents
 * @access  Private
 */
exports.getStudentDocuments = async (req, res, next) => {
    try {
        const { id } = req.params;
        if (req.user.role === 'student' && req.user.studentId !== id) {
            return res.status(403).json({ success: false, message: 'Access denied' });
        }
        if (req.user.role === 'teacher') {
            const assigned = req.user.assignedBatchIds || [];
            const { data: st } = await supabase.from('students').select('batch_id').eq('id', id).maybeSingle();
            let allowed = Boolean(st?.batch_id && assigned.includes(st.batch_id));
            if (!allowed && assigned.length > 0) {
                const { data: m } = await supabase.from('batch_students').select('id').eq('student_id', id).in('batch_id', assigned).maybeSingle();
                allowed = Boolean(m);
            }
            if (!allowed) {
                return res.status(403).json({ success: false, message: 'Access denied: Student is not in your assigned batches' });
            }
        }

        const { data: docs, error } = await supabase
            .from('student_documents')
            .select('*')
            .eq('student_id', id)
            .order('uploaded_at', { ascending: false });

        if (error) {
            return res.status(500).json({ success: false, message: error.message });
        }

        const withUrls = await Promise.all(
            (docs || []).map(async (d) => ({
                ...d,
                download_url: await createSignedUrl(d.file_path),
            }))
        );

        return res.status(200).json({ success: true, count: withUrls.length, data: withUrls });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Upload student document to Supabase Storage
 * @route   POST /api/students/:id/documents
 * @access  Private (Admin, Reception with can_edit_students)
 */
exports.uploadStudentDocument = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { title, docType } = req.body;

        if (!req.file) {
            return res.status(400).json({ success: false, message: 'Document file is required' });
        }

        const { data: student } = await supabase
            .from('students')
            .select('id, student_code')
            .eq('id', id)
            .maybeSingle();

        if (!student) {
            return res.status(404).json({ success: false, message: 'Student not found' });
        }

        const uploaded = await uploadBuffer(
            `students/${id}/docs`,
            req.file.originalname,
            req.file.buffer,
            req.file.mimetype
        );

        const validTypes = [
            'Photo',
            'Aadhaar/ID',
            'Marksheet',
            'Transfer Certificate',
            'Birth Certificate',
            'Admission Form',
            'Other',
        ];
        const finalType = validTypes.includes(docType) ? docType : 'Other';

        const { data: doc, error } = await supabase
            .from('student_documents')
            .insert({
                student_id: id,
                title: (title || req.file.originalname).trim(),
                doc_type: finalType,
                file_name: uploaded.fileName,
                file_path: uploaded.filePath,
                mime_type: uploaded.mimeType,
                file_size: uploaded.fileSize,
                uploaded_by: req.user.id,
            })
            .select('*')
            .single();

        if (error) {
            await removeFile(uploaded.filePath).catch(() => {});
            return res.status(400).json({ success: false, message: error.message });
        }

        const downloadUrl = await createSignedUrl(doc.file_path);

        await logActivity(req, 'STUDENT_DOCUMENT_UPLOADED', 'student_document', doc.id, {
            student_id: id,
            title: doc.title,
            doc_type: doc.doc_type,
        });

        return res.status(201).json({
            success: true,
            message: 'Document uploaded successfully',
            data: { ...doc, download_url: downloadUrl },
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Delete student document
 * @route   DELETE /api/students/:id/documents/:docId
 * @access  Private (Admin, Reception with can_edit_students)
 */
exports.deleteStudentDocument = async (req, res, next) => {
    try {
        const { id, docId } = req.params;
        const { data: doc } = await supabase
            .from('student_documents')
            .select('*')
            .eq('id', docId)
            .eq('student_id', id)
            .maybeSingle();

        if (!doc) {
            return res.status(404).json({ success: false, message: 'Document not found' });
        }

        await supabase.from('student_documents').delete().eq('id', docId);
        await removeFile(doc.file_path).catch(() => {});

        await logActivity(req, 'STUDENT_DOCUMENT_DELETED', 'student_document', docId, {
            student_id: id,
            title: doc.title,
        });

        return res.status(200).json({ success: true, message: 'Document deleted' });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Bulk promote 11th standard students to 12th standard
 * @route   POST /api/students/swap-11-to-12
 * @access  Private (Admin, Reception with can_promote_students)
 */
exports.swap11to12 = async (req, res, next) => {
    try {
        const { studentIds } = req.body || {};

        let query = supabase
            .from('students')
            .update({ class_grade: '12th', updated_at: new Date().toISOString() })
            .eq('class_grade', '11th')
            .eq('is_archived', false);

        if (Array.isArray(studentIds) && studentIds.length > 0) {
            query = query.in('id', studentIds);
        }

        const { data: updated, error } = await query.select('id');

        if (error) {
            return res.status(500).json({ success: false, message: error.message });
        }

        await logActivity(req, 'STUDENTS_PROMOTED_11_TO_12', 'student', null, {
            count: updated.length,
        });

        return res.status(200).json({
            success: true,
            message: `Successfully promoted ${updated.length} students to 12th standard`,
            count: updated.length,
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Bulk soft-archive passed 12th standard batch (preserves historical data)
 * @route   POST /api/students/bulk-archive-12th
 * @access  Private (Admin, Reception with can_archive_students)
 */
exports.bulkArchive12th = async (req, res, next) => {
    try {
        const { data: students, error: fetchErr } = await supabase
            .from('students')
            .select('id, user_id')
            .eq('class_grade', '12th')
            .eq('is_archived', false);

        if (fetchErr) {
            return res.status(500).json({ success: false, message: fetchErr.message });
        }

        if (!students || students.length === 0) {
            return res.status(200).json({
                success: true,
                message: 'No active 12th standard students found to archive',
                count: 0,
            });
        }

        const studentIds = students.map((s) => s.id);
        const userIds = students.map((s) => s.user_id);
        const now = new Date().toISOString();

        const { error: updErr } = await supabase
            .from('students')
            .update({ is_archived: true, archived_at: now, updated_at: now })
            .in('id', studentIds);

        if (updErr) {
            return res.status(500).json({ success: false, message: updErr.message });
        }

        await supabase
            .from('users')
            .update({ is_active: false, is_archived: true, archived_at: now, updated_at: now })
            .in('id', userIds);

        await logActivity(req, 'STUDENTS_BULK_ARCHIVED_12TH', 'student', null, {
            count: studentIds.length,
        });

        return res.status(200).json({
            success: true,
            message: `Safely archived ${studentIds.length} completed 12th standard students (records preserved)`,
            count: studentIds.length,
        });
    } catch (err) {
        next(err);
    }
};
