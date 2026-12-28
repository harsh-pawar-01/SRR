-- ==============================================================================
-- 008_complete_schema_fix.sql
-- Single idempotent, non-destructive migration for SRR Royal Academy.
-- Brings live Supabase database from 001/002 (8 tables) up to full Phases 1-5 (38 tables),
-- ensures every foreign key relationship used by PostgREST embedded queries exists,
-- enforces Row Level Security + REVOKE ALL FROM anon, authenticated on all 38 tables,
-- replaces record_fee_payment with the 8-arg version, and reloads PostgREST schema cache.
-- SAFE TO RE-RUN: does NOT drop any tables or delete any existing data.
-- ==============================================================================

-- >>>>>>>>>>>>>>>>>>>> 003_phase1_admin.sql <<<<<<<<<<<<<<<<<<<<

-- 003_phase1_admin.sql: Phase 1 Admin Portal Schema Extensions
-- Run this script in Supabase SQL Editor after 001_init.sql and 002_hardening.sql.
-- Idempotent: safe to re-run without dropping existing data.

-- ==============================================================================
-- 1. RELAX HARDCODED CHECK CONSTRAINTS TO SUPPORT DYNAMIC COURSES & SUBJECTS
-- ==============================================================================
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_subject_check;
ALTER TABLE marks DROP CONSTRAINT IF EXISTS marks_subject_check;
ALTER TABLE syllabus DROP CONSTRAINT IF EXISTS syllabus_subject_check;
ALTER TABLE attendance DROP CONSTRAINT IF EXISTS attendance_status_check;

-- Allow 'Leave' status in student attendance
ALTER TABLE attendance
    ADD CONSTRAINT attendance_status_check CHECK (status IN ('Present', 'Absent', 'Leave'));

-- ==============================================================================
-- 2. SEQUENCES FOR UNIQUE HUMAN-READABLE IDS
-- ==============================================================================
CREATE SEQUENCE IF NOT EXISTS student_code_seq START 1;
CREATE SEQUENCE IF NOT EXISTS receipt_number_seq START 1;

-- ==============================================================================
-- 3. COURSES, SUBJECTS, AND BATCHES
-- ==============================================================================
CREATE TABLE IF NOT EXISTS courses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT,
    duration_months INTEGER NOT NULL DEFAULT 12 CHECK (duration_months > 0),
    base_fee NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (base_fee >= 0),
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    archived_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS subjects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    course_id UUID REFERENCES courses(id) ON DELETE SET NULL,
    description TEXT,
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    archived_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    course_id UUID NOT NULL REFERENCES courses(id) ON DELETE RESTRICT,
    academic_year TEXT NOT NULL DEFAULT '2026-27',
    class_grade TEXT,
    timings TEXT,
    start_time TIME,
    end_time TIME,
    days_of_week TEXT[] NOT NULL DEFAULT ARRAY['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'],
    capacity INTEGER NOT NULL DEFAULT 40 CHECK (capacity > 0),
    classroom TEXT,
    fee_override NUMERIC(12,2) CHECK (fee_override IS NULL OR fee_override >= 0),
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    archived_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS batch_teachers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id UUID NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
    teacher_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL,
    subject_name TEXT,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_batch_teacher_subject UNIQUE (batch_id, teacher_id, subject_name)
);

CREATE TABLE IF NOT EXISTS batch_students (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id UUID NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Completed', 'Transferred', 'Withdrawn')),
    CONSTRAINT uq_batch_student UNIQUE (batch_id, student_id)
);

-- ==============================================================================
-- 4. EXTEND USERS & STUDENTS TABLES
-- ==============================================================================
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS qualification TEXT,
    ADD COLUMN IF NOT EXISTS address TEXT,
    ADD COLUMN IF NOT EXISTS shift TEXT,
    ADD COLUMN IF NOT EXISTS monthly_salary NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (monthly_salary >= 0),
    ADD COLUMN IF NOT EXISTS permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS photo_path TEXT,
    ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE students
    ADD COLUMN IF NOT EXISTS student_code TEXT UNIQUE,
    ADD COLUMN IF NOT EXISTS course_id UUID REFERENCES courses(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS batch_id UUID REFERENCES batches(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS dob DATE,
    ADD COLUMN IF NOT EXISTS gender TEXT CHECK (gender IS NULL OR gender IN ('Male', 'Female', 'Other')),
    ADD COLUMN IF NOT EXISTS blood_group TEXT,
    ADD COLUMN IF NOT EXISTS emergency_contact TEXT,
    ADD COLUMN IF NOT EXISTS photo_path TEXT,
    ADD COLUMN IF NOT EXISTS notes TEXT,
    ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Backfill unique student codes for any existing student rows missing one
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN SELECT id FROM students WHERE student_code IS NULL ORDER BY admission_date ASC LOOP
        UPDATE students
        SET student_code = 'SRR-' || TO_CHAR(NOW(), 'YYYY') || '-' || LPAD(nextval('student_code_seq')::TEXT, 4, '0')
        WHERE id = r.id;
    END LOOP;
END $$;

-- Student documents stored in Supabase Storage
CREATE TABLE IF NOT EXISTS student_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    doc_type TEXT NOT NULL DEFAULT 'Other' CHECK (doc_type IN ('Photo', 'Aadhaar/ID', 'Marksheet', 'Transfer Certificate', 'Birth Certificate', 'Admission Form', 'Other')),
    file_name TEXT NOT NULL,
    file_path TEXT NOT NULL,
    mime_type TEXT,
    file_size BIGINT,
    uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- 5. ATTENDANCE ENHANCEMENTS (HISTORY + TEACHER ATTENDANCE)
-- ==============================================================================
ALTER TABLE attendance
    ADD COLUMN IF NOT EXISTS batch_id UUID REFERENCES batches(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS remarks TEXT,
    ADD COLUMN IF NOT EXISTS marked_by UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE TABLE IF NOT EXISTS teacher_attendance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    status TEXT NOT NULL CHECK (status IN ('Present', 'Absent', 'Leave')),
    check_in_time TIME,
    check_out_time TIME,
    remarks TEXT,
    marked_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_teacher_date UNIQUE (teacher_id, date)
);

CREATE TABLE IF NOT EXISTS attendance_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type TEXT NOT NULL CHECK (entity_type IN ('student', 'teacher')),
    attendance_id UUID,
    student_id UUID REFERENCES students(id) ON DELETE CASCADE,
    teacher_id UUID REFERENCES users(id) ON DELETE CASCADE,
    attendance_date DATE NOT NULL,
    old_status TEXT,
    new_status TEXT NOT NULL,
    old_remarks TEXT,
    new_remarks TEXT,
    reason TEXT,
    changed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    changed_by_name TEXT,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- 6. EXAMS & MARKS WORKFLOW
-- ==============================================================================
CREATE TABLE IF NOT EXISTS exams (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    term TEXT,
    course_id UUID REFERENCES courses(id) ON DELETE SET NULL,
    batch_id UUID REFERENCES batches(id) ON DELETE SET NULL,
    subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL,
    subject_name TEXT NOT NULL,
    exam_date DATE NOT NULL,
    start_time TIME,
    end_time TIME,
    max_marks NUMERIC(6,2) NOT NULL CHECK (max_marks > 0),
    passing_marks NUMERIC(6,2) NOT NULL DEFAULT 35.00 CHECK (passing_marks >= 0),
    classroom TEXT,
    instructions TEXT,
    status TEXT NOT NULL DEFAULT 'Scheduled' CHECK (status IN ('Scheduled', 'Submitted', 'Approved', 'Published')),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    submitted_by UUID REFERENCES users(id) ON DELETE SET NULL,
    submitted_at TIMESTAMPTZ,
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    approved_at TIMESTAMPTZ,
    published_at TIMESTAMPTZ,
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE marks
    ADD COLUMN IF NOT EXISTS exam_id UUID REFERENCES exams(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS grade TEXT,
    ADD COLUMN IF NOT EXISTS remarks TEXT,
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'Published' CHECK (status IN ('Draft', 'Submitted', 'Approved', 'Published')),
    ADD COLUMN IF NOT EXISTS submitted_by UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- ==============================================================================
-- 7. TIMETABLE & HOLIDAYS
-- ==============================================================================
CREATE TABLE IF NOT EXISTS timetables (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id UUID NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
    subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL,
    subject_name TEXT NOT NULL,
    teacher_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    day_of_week TEXT NOT NULL CHECK (day_of_week IN ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday')),
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    classroom TEXT NOT NULL,
    notes TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_timetable_time CHECK (end_time > start_time)
);

CREATE TABLE IF NOT EXISTS holidays (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    holiday_date DATE NOT NULL,
    end_date DATE,
    type TEXT NOT NULL DEFAULT 'Holiday' CHECK (type IN ('Holiday', 'Exam Break', 'Event', 'Vacation')),
    description TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- 8. NOTICES
-- ==============================================================================
CREATE TABLE IF NOT EXISTS notices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    target_type TEXT NOT NULL CHECK (target_type IN ('all', 'batches', 'teachers', 'students')),
    target_batch_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    target_user_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'important', 'urgent')),
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at TIMESTAMPTZ,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_by_name TEXT,
    created_by_role TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- 9. FEES ENHANCEMENTS (SCHOLARSHIPS, LATE FEES, INSTALLMENTS, RECEIPTS)
-- ==============================================================================
ALTER TABLE fees
    ADD COLUMN IF NOT EXISTS course_id UUID REFERENCES courses(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS batch_id UUID REFERENCES batches(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS scholarship_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (scholarship_amount >= 0),
    ADD COLUMN IF NOT EXISTS scholarship_reason TEXT,
    ADD COLUMN IF NOT EXISTS late_fee_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (late_fee_amount >= 0),
    ADD COLUMN IF NOT EXISTS notes TEXT,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE TABLE IF NOT EXISTS fee_installments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    fee_id UUID NOT NULL REFERENCES fees(id) ON DELETE CASCADE,
    installment_no INTEGER NOT NULL CHECK (installment_no > 0),
    title TEXT NOT NULL,
    amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
    late_fee NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (late_fee >= 0),
    paid_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (paid_amount >= 0),
    due_date DATE NOT NULL,
    status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Partial', 'Paid', 'Overdue')),
    paid_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_fee_installment_no UNIQUE (fee_id, installment_no)
);

ALTER TABLE fee_payments
    ADD COLUMN IF NOT EXISTS receipt_number TEXT UNIQUE,
    ADD COLUMN IF NOT EXISTS installment_id UUID REFERENCES fee_installments(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS remarks TEXT,
    ADD COLUMN IF NOT EXISTS collected_by UUID REFERENCES users(id) ON DELETE SET NULL;

-- Backfill receipt numbers for existing payments
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN SELECT id FROM fee_payments WHERE receipt_number IS NULL ORDER BY paid_at ASC LOOP
        UPDATE fee_payments
        SET receipt_number = 'RCP-' || TO_CHAR(NOW(), 'YYYY') || '-' || LPAD(nextval('receipt_number_seq')::TEXT, 5, '0')
        WHERE id = r.id;
    END LOOP;
END $$;

-- ==============================================================================
-- 10. STAFF LEAVES & MONTHLY PAYROLL (MOVED FROM MOCK STATE TO DB)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS staff_leaves (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    leave_type TEXT NOT NULL DEFAULT 'Casual Leave' CHECK (leave_type IN ('Casual Leave', 'Medical Leave', 'Academic / Conference Leave', 'Emergency Leave', 'Other')),
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    days INTEGER NOT NULL CHECK (days > 0),
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected')),
    admin_remark TEXT,
    reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_leave_dates CHECK (end_date >= start_date)
);

CREATE TABLE IF NOT EXISTS staff_payroll (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    month_year TEXT NOT NULL,
    basic_salary NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (basic_salary >= 0),
    allowances NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (allowances >= 0),
    deductions NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (deductions >= 0),
    net_salary NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (net_salary >= 0),
    status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Credited')),
    paid_date DATE,
    reference_id TEXT,
    notes TEXT,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_payroll_user_month UNIQUE (user_id, month_year)
);

-- ==============================================================================
-- 11. ACTIVITY LOGS, ACADEMY SETTINGS & WEBSITE CONTENT MANAGEMENT
-- ==============================================================================
CREATE TABLE IF NOT EXISTS activity_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
    actor_name TEXT,
    actor_role TEXT,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip_address TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS academy_settings (
    id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    academy_name TEXT NOT NULL DEFAULT 'Shri Rajlaxmi Royal Academy of Science',
    short_name TEXT NOT NULL DEFAULT 'SRR',
    tagline TEXT NOT NULL DEFAULT 'JEE • NEET • CET',
    phone TEXT NOT NULL DEFAULT '+91 98220 12345',
    alt_phone TEXT,
    email TEXT DEFAULT 'info@srracademy.com',
    address TEXT DEFAULT 'Vita, Dist. Sangli, Maharashtra',
    city TEXT DEFAULT 'Vita & Sangli District',
    website TEXT,
    academic_year TEXT NOT NULL DEFAULT '2026-27',
    currency_symbol TEXT NOT NULL DEFAULT '₹',
    receipt_prefix TEXT NOT NULL DEFAULT 'RCP',
    student_id_prefix TEXT NOT NULL DEFAULT 'SRR',
    default_late_fee NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    announcement_text TEXT DEFAULT 'Admissions Open for 11th & 12th Integrated Batches (2026–27)',
    social_links JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO academy_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS website_content (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    section_key TEXT NOT NULL CHECK (section_key IN ('hero', 'about', 'course_card', 'achievement', 'faculty', 'gallery', 'testimonial', 'faq', 'contact')),
    title TEXT NOT NULL,
    subtitle TEXT,
    body TEXT,
    image_url TEXT,
    meta JSONB NOT NULL DEFAULT '{}'::jsonb,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- 12. INDEXES
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_courses_archived ON courses(is_archived);
CREATE INDEX IF NOT EXISTS idx_subjects_course ON subjects(course_id);
CREATE INDEX IF NOT EXISTS idx_batches_course ON batches(course_id);
CREATE INDEX IF NOT EXISTS idx_batches_archived ON batches(is_archived);
CREATE INDEX IF NOT EXISTS idx_batch_teachers_batch ON batch_teachers(batch_id);
CREATE INDEX IF NOT EXISTS idx_batch_teachers_teacher ON batch_teachers(teacher_id);
CREATE INDEX IF NOT EXISTS idx_batch_students_batch ON batch_students(batch_id);
CREATE INDEX IF NOT EXISTS idx_batch_students_student ON batch_students(student_id);
CREATE INDEX IF NOT EXISTS idx_students_course ON students(course_id);
CREATE INDEX IF NOT EXISTS idx_students_batch ON students(batch_id);
CREATE INDEX IF NOT EXISTS idx_students_archived ON students(is_archived);
CREATE INDEX IF NOT EXISTS idx_student_documents_student ON student_documents(student_id);
CREATE INDEX IF NOT EXISTS idx_teacher_attendance_date ON teacher_attendance(date);
CREATE INDEX IF NOT EXISTS idx_attendance_history_date ON attendance_history(changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_history_student ON attendance_history(student_id);
CREATE INDEX IF NOT EXISTS idx_attendance_history_teacher ON attendance_history(teacher_id);
CREATE INDEX IF NOT EXISTS idx_exams_batch_date ON exams(batch_id, exam_date DESC);
CREATE INDEX IF NOT EXISTS idx_exams_status ON exams(status);
CREATE INDEX IF NOT EXISTS idx_marks_exam_id ON marks(exam_id);
CREATE INDEX IF NOT EXISTS idx_timetables_batch_day ON timetables(batch_id, day_of_week);
CREATE INDEX IF NOT EXISTS idx_timetables_teacher_day ON timetables(teacher_id, day_of_week);
CREATE INDEX IF NOT EXISTS idx_holidays_date ON holidays(holiday_date);
CREATE INDEX IF NOT EXISTS idx_notices_created_at ON notices(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_fee_installments_fee ON fee_installments(fee_id);
CREATE INDEX IF NOT EXISTS idx_staff_leaves_status ON staff_leaves(status);
CREATE INDEX IF NOT EXISTS idx_staff_payroll_month ON staff_payroll(month_year);
CREATE INDEX IF NOT EXISTS idx_activity_logs_created ON activity_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_entity ON activity_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_website_content_section ON website_content(section_key, sort_order);

-- ==============================================================================
-- 13. ROW LEVEL SECURITY (BACKEND-ONLY ACCESS VIA SERVICE ROLE)
-- ==============================================================================
ALTER TABLE courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE batch_teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE batch_students ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE teacher_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE timetables ENABLE ROW LEVEL SECURITY;
ALTER TABLE holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE fee_installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_leaves ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_payroll ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE academy_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE website_content ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
    courses, subjects, batches, batch_teachers, batch_students,
    student_documents, teacher_attendance, attendance_history, exams,
    timetables, holidays, notices, fee_installments, staff_leaves,
    staff_payroll, activity_logs, academy_settings, website_content
FROM anon, authenticated;

-- ==============================================================================
-- 14. UPDATED ATOMIC PAYMENT FUNCTION (SCHOLARSHIPS, LATE FEES, RECEIPTS)
-- ==============================================================================
DROP FUNCTION IF EXISTS record_fee_payment(UUID, NUMERIC, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION record_fee_payment(
    p_fee_id UUID,
    p_amount NUMERIC(12,2),
    p_method TEXT,
    p_razorpay_payment_id TEXT DEFAULT NULL,
    p_razorpay_order_id TEXT DEFAULT NULL,
    p_collected_by UUID DEFAULT NULL,
    p_remarks TEXT DEFAULT NULL,
    p_installment_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_fee fees%ROWTYPE;
    v_payment fee_payments%ROWTYPE;
    v_net_payable NUMERIC(12,2);
    v_new_paid NUMERIC(12,2);
    v_new_status TEXT;
    v_receipt_no TEXT;
    v_prefix TEXT;
    v_inst fee_installments%ROWTYPE;
    v_inst_new_paid NUMERIC(12,2);
    v_inst_status TEXT;
BEGIN
    IF p_razorpay_payment_id IS NOT NULL THEN
        SELECT * INTO v_payment FROM fee_payments WHERE razorpay_payment_id = p_razorpay_payment_id;
        IF FOUND THEN
            SELECT * INTO v_fee FROM fees WHERE id = v_payment.fee_id;
            RETURN jsonb_build_object(
                'success', true,
                'already_processed', true,
                'fee', to_jsonb(v_fee),
                'payment', to_jsonb(v_payment)
            );
        END IF;
    END IF;

    SELECT * INTO v_fee FROM fees WHERE id = p_fee_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Fee record % not found', p_fee_id;
    END IF;

    v_net_payable := GREATEST(0, v_fee.total_amount - COALESCE(v_fee.scholarship_amount, 0) + COALESCE(v_fee.late_fee_amount, 0));

    IF (v_fee.paid_amount + p_amount) > v_net_payable THEN
        RAISE EXCEPTION 'Payment amount % exceeds remaining balance of %', p_amount, (v_net_payable - v_fee.paid_amount);
    END IF;

    SELECT COALESCE(receipt_prefix, 'RCP') INTO v_prefix FROM academy_settings WHERE id = 1;
    IF v_prefix IS NULL THEN v_prefix := 'RCP'; END IF;
    v_receipt_no := v_prefix || '-' || TO_CHAR(NOW(), 'YYYY') || '-' || LPAD(nextval('receipt_number_seq')::TEXT, 5, '0');

    v_new_paid := v_fee.paid_amount + p_amount;
    IF v_new_paid >= v_net_payable THEN
        v_new_status := 'Paid';
    ELSIF v_new_paid > 0 THEN
        v_new_status := 'Partial';
    ELSE
        v_new_status := 'Pending';
    END IF;

    INSERT INTO fee_payments (fee_id, razorpay_payment_id, razorpay_order_id, amount, method, paid_at, receipt_number, collected_by, remarks, installment_id)
    VALUES (p_fee_id, p_razorpay_payment_id, p_razorpay_order_id, p_amount, p_method, NOW(), v_receipt_no, p_collected_by, p_remarks, p_installment_id)
    RETURNING * INTO v_payment;

    UPDATE fees
    SET paid_amount = v_new_paid,
        status = v_new_status,
        updated_at = NOW()
    WHERE id = p_fee_id
    RETURNING * INTO v_fee;

    IF p_installment_id IS NOT NULL THEN
        SELECT * INTO v_inst FROM fee_installments WHERE id = p_installment_id AND fee_id = p_fee_id FOR UPDATE;
        IF FOUND THEN
            v_inst_new_paid := v_inst.paid_amount + p_amount;
            IF v_inst_new_paid >= (v_inst.amount + COALESCE(v_inst.late_fee, 0)) THEN
                v_inst_status := 'Paid';
            ELSE
                v_inst_status := 'Partial';
            END IF;
            UPDATE fee_installments
            SET paid_amount = v_inst_new_paid,
                status = v_inst_status,
                paid_at = CASE WHEN v_inst_status = 'Paid' THEN NOW() ELSE paid_at END
            WHERE id = p_installment_id;
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'already_processed', false,
        'fee', to_jsonb(v_fee),
        'payment', to_jsonb(v_payment)
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION record_fee_payment(UUID, NUMERIC, TEXT, TEXT, TEXT, UUID, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION record_fee_payment(UUID, NUMERIC, TEXT, TEXT, TEXT, UUID, TEXT, UUID) TO service_role;

-- Seed default courses & subjects matching existing academy structure if empty
INSERT INTO courses (code, name, description, duration_months, base_fee)
VALUES
    ('JEE-INT', '11th & 12th Integrated: JEE (Main + Adv)', 'Deep analytical problem solving in Physics, Chemistry & Advanced Mathematics.', 24, 85000),
    ('NEET-UG', '11th & 12th Medical: NEET-UG Target', 'Line-by-line NCERT encoding in Biology with numerical workshops in Physics & Chemistry.', 24, 85000),
    ('MHT-CET', 'Maharashtra Board - MHT-CET (PCM & PCB)', 'Synchronized HSC syllabus coverage combined with MHT-CET entrance preparation.', 12, 75000)
ON CONFLICT (code) DO NOTHING;

INSERT INTO subjects (code, name, description)
VALUES
    ('PHY', 'Physics', 'Mechanics, Electromagnetism, Optics & Modern Physics'),
    ('CHEM', 'Chemistry', 'Physical, Organic & Inorganic Chemistry'),
    ('MATH', 'Mathematics', 'Algebra, Calculus, Coordinate Geometry & Trigonometry'),
    ('BIO', 'Biology', 'Botany & Zoology (NCERT Line-by-Line)')
ON CONFLICT (code) DO NOTHING;


-- >>>>>>>>>>>>>>>>>>>> 004_phase2_teacher.sql <<<<<<<<<<<<<<<<<<<<

-- 004_phase2_teacher.sql: Phase 2 Teacher Portal Schema Extensions
-- Run in Supabase SQL Editor after 001_init.sql, 002_hardening.sql, and 003_phase1_admin.sql.
-- Idempotent: safe to re-run without dropping existing data.

-- ==============================================================================
-- 1. STUDY MATERIALS & VIDEO LINKS
-- ==============================================================================
CREATE TABLE IF NOT EXISTS study_materials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    description TEXT,
    material_type TEXT NOT NULL CHECK (material_type IN ('file', 'video_link', 'link')),
    subject_name TEXT NOT NULL,
    class_grade TEXT,
    batch_id UUID REFERENCES batches(id) ON DELETE SET NULL,
    file_name TEXT,
    file_path TEXT,
    mime_type TEXT,
    file_size BIGINT,
    external_url TEXT,
    uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    uploaded_by_name TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- 2. HOMEWORK & ASSIGNMENTS + SUBMISSIONS
-- ==============================================================================
CREATE TABLE IF NOT EXISTS assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    description TEXT,
    subject_name TEXT NOT NULL,
    class_grade TEXT,
    batch_id UUID NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
    due_date TIMESTAMPTZ NOT NULL,
    max_marks NUMERIC(6,2) NOT NULL DEFAULT 100 CHECK (max_marks > 0),
    attachment_name TEXT,
    attachment_path TEXT,
    attachment_mime TEXT,
    attachment_size BIGINT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_by_name TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS assignment_submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assignment_id UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    submission_text TEXT,
    file_name TEXT,
    file_path TEXT,
    mime_type TEXT,
    file_size BIGINT,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    status TEXT NOT NULL DEFAULT 'Submitted' CHECK (status IN ('Submitted', 'Late', 'Graded', 'Resubmit')),
    marks_obtained NUMERIC(6,2) CHECK (marks_obtained IS NULL OR marks_obtained >= 0),
    feedback TEXT,
    graded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    graded_at TIMESTAMPTZ,
    CONSTRAINT uq_assignment_student UNIQUE (assignment_id, student_id)
);

-- ==============================================================================
-- 3. STUDENT PERFORMANCE REMARKS (REPLACES MOCK TEACHER REVIEWS)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS student_remarks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    teacher_id UUID REFERENCES users(id) ON DELETE SET NULL,
    teacher_name TEXT,
    subject_name TEXT NOT NULL,
    remark TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- 4. IN-APP NOTIFICATIONS (SHARED ACROSS ALL ROLES)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'info' CHECK (type IN ('info', 'notice', 'exam', 'homework', 'leave', 'fee', 'attendance')),
    link_tab TEXT,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- 5. INDEXES
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_study_materials_batch ON study_materials(batch_id);
CREATE INDEX IF NOT EXISTS idx_study_materials_subject ON study_materials(subject_name);
CREATE INDEX IF NOT EXISTS idx_study_materials_uploader ON study_materials(uploaded_by);
CREATE INDEX IF NOT EXISTS idx_assignments_batch_due ON assignments(batch_id, due_date);
CREATE INDEX IF NOT EXISTS idx_assignments_subject ON assignments(subject_name);
CREATE INDEX IF NOT EXISTS idx_assignment_subs_assignment ON assignment_submissions(assignment_id);
CREATE INDEX IF NOT EXISTS idx_assignment_subs_student ON assignment_submissions(student_id);
CREATE INDEX IF NOT EXISTS idx_student_remarks_student ON student_remarks(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read, created_at DESC);

-- ==============================================================================
-- 6. ROW LEVEL SECURITY (BACKEND-ONLY ACCESS VIA SERVICE ROLE)
-- ==============================================================================
ALTER TABLE study_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE assignment_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_remarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
    study_materials, assignments, assignment_submissions, student_remarks, notifications
FROM anon, authenticated;


-- >>>>>>>>>>>>>>>>>>>> 005_phase3_student.sql <<<<<<<<<<<<<<<<<<<<

-- 005_phase3_student.sql: Phase 3 Student Portal Schema Extensions
-- Run in Supabase SQL Editor after 001, 002, 003, and 004 migrations.
-- Idempotent: safe to re-run without dropping existing data.

-- ==============================================================================
-- 1. STUDENT LEAVE REQUESTS
-- ==============================================================================
CREATE TABLE IF NOT EXISTS student_leaves (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    batch_id UUID REFERENCES batches(id) ON DELETE SET NULL,
    from_date DATE NOT NULL,
    to_date DATE NOT NULL,
    days INTEGER NOT NULL CHECK (days > 0),
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected')),
    review_remark TEXT,
    reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_student_leave_dates CHECK (to_date >= from_date)
);

-- ==============================================================================
-- 2. CONTACT TEACHER / RECEPTION MESSAGES
-- ==============================================================================
CREATE TABLE IF NOT EXISTS support_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sender_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    sender_name TEXT,
    sender_role TEXT NOT NULL DEFAULT 'student',
    student_id UUID REFERENCES students(id) ON DELETE CASCADE,
    recipient_type TEXT NOT NULL CHECK (recipient_type IN ('teacher', 'reception', 'admin')),
    recipient_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    reply_text TEXT,
    replied_by UUID REFERENCES users(id) ON DELETE SET NULL,
    replied_by_name TEXT,
    replied_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Replied', 'Closed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- 3. STUDENT FEEDBACK
-- ==============================================================================
CREATE TABLE IF NOT EXISTS student_feedback (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    category TEXT NOT NULL DEFAULT 'General' CHECK (category IN ('General', 'Teaching', 'Course Content', 'Facilities', 'Support', 'Other')),
    subject_name TEXT,
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment TEXT NOT NULL,
    is_anonymous BOOLEAN NOT NULL DEFAULT FALSE,
    admin_response TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- 4. INDEXES & RLS
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_student_leaves_student ON student_leaves(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_student_leaves_status ON student_leaves(status);
CREATE INDEX IF NOT EXISTS idx_support_messages_sender ON support_messages(sender_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_messages_recipient ON support_messages(recipient_type, recipient_user_id, status);
CREATE INDEX IF NOT EXISTS idx_student_feedback_student ON student_feedback(student_id, created_at DESC);

ALTER TABLE student_leaves ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_feedback ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE student_leaves, support_messages, student_feedback FROM anon, authenticated;


-- >>>>>>>>>>>>>>>>>>>> 006_phase4_reception.sql <<<<<<<<<<<<<<<<<<<<

-- 006_phase4_reception.sql: Phase 4 Receptionist Portal Schema Extensions
-- Run in Supabase SQL Editor after 001, 002, 003, 004, and 005 migrations.
-- Idempotent: safe to re-run without dropping existing data.

-- ==============================================================================
-- 1. EXTEND CONSULTATIONS WITH FOLLOW-UPS & CONVERSION TRACKING
-- ==============================================================================
ALTER TABLE consultations
    ADD COLUMN IF NOT EXISTS follow_up_date DATE,
    ADD COLUMN IF NOT EXISTS follow_up_notes TEXT,
    ADD COLUMN IF NOT EXISTS follow_up_history JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS converted_student_id UUID REFERENCES students(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- ==============================================================================
-- 2. VISITOR REGISTER
-- ==============================================================================
CREATE TABLE IF NOT EXISTS visitors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    visitor_name TEXT NOT NULL,
    phone TEXT,
    purpose TEXT NOT NULL,
    person_to_meet TEXT,
    id_proof TEXT,
    check_in_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    check_out_at TIMESTAMPTZ,
    notes TEXT,
    logged_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- 3. COMPLAINT TRACKING
-- ==============================================================================
CREATE TABLE IF NOT EXISTS complaints (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    complainant_name TEXT NOT NULL,
    complainant_role TEXT NOT NULL DEFAULT 'Parent' CHECK (complainant_role IN ('Student', 'Parent', 'Staff', 'Visitor', 'Other')),
    phone TEXT,
    student_id UUID REFERENCES students(id) ON DELETE SET NULL,
    category TEXT NOT NULL DEFAULT 'General' CHECK (category IN ('General', 'Academic', 'Fee', 'Facility', 'Behavior', 'Other')),
    subject TEXT NOT NULL,
    description TEXT NOT NULL,
    priority TEXT NOT NULL DEFAULT 'Medium' CHECK (priority IN ('Low', 'Medium', 'High')),
    status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'In Progress', 'Resolved', 'Closed')),
    resolution_notes TEXT,
    logged_by UUID REFERENCES users(id) ON DELETE SET NULL,
    resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- 4. INDEXES & RLS
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_consultations_status_followup ON consultations(status, follow_up_date);
CREATE INDEX IF NOT EXISTS idx_visitors_checkin ON visitors(check_in_at DESC);
CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status, created_at DESC);

ALTER TABLE visitors ENABLE ROW LEVEL SECURITY;
ALTER TABLE complaints ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE visitors, complaints FROM anon, authenticated;


-- >>>>>>>>>>>>>>>>>>>> 007_phase5_public_auth.sql <<<<<<<<<<<<<<<<<<<<

-- 007_phase5_public_auth.sql: Phase 5 Public Website & Password Reset Schema
-- Run in Supabase SQL Editor after 001 through 006 migrations.
-- Idempotent: safe to re-run without dropping existing data.

-- ==============================================================================
-- 1. PASSWORD RESET TOKENS (SHA-256 HASHED, SINGLE-USE, EXPIRING)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- 2. PUBLIC CONTACT MESSAGES
-- ==============================================================================
CREATE TABLE IF NOT EXISTS contact_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'New' CHECK (status IN ('New', 'Read', 'Resolved')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- 3. INDEXES & RLS
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_password_reset_user ON password_reset_tokens(user_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_contact_messages_created ON contact_messages(created_at DESC);

ALTER TABLE password_reset_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE contact_messages ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE password_reset_tokens, contact_messages FROM anon, authenticated;

-- >>>>>>>>>>>>>>>>>>>> POST-MIGRATION SAFETY & RELATIONSHIP GUARANTEES <<<<<<<<<<<<<<<<<<<<

-- Defensive foreign-key verification for core PostgREST embedded relationships
-- (No-op when constraint already exists; guarantees zero schema-cache relation errors.)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'students_course_id_fkey') THEN
        ALTER TABLE students
            ADD CONSTRAINT students_course_id_fkey FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE SET NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'students_batch_id_fkey') THEN
        ALTER TABLE students
            ADD CONSTRAINT students_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE SET NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fee_installments_fee_id_fkey') THEN
        ALTER TABLE fee_installments
            ADD CONSTRAINT fee_installments_fee_id_fkey FOREIGN KEY (fee_id) REFERENCES fees(id) ON DELETE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fees_course_id_fkey') THEN
        ALTER TABLE fees
            ADD CONSTRAINT fees_course_id_fkey FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE SET NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fees_batch_id_fkey') THEN
        ALTER TABLE fees
            ADD CONSTRAINT fees_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE SET NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'timetables_teacher_id_fkey') THEN
        ALTER TABLE timetables
            ADD CONSTRAINT timetables_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE RESTRICT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'teacher_attendance_teacher_id_fkey') THEN
        ALTER TABLE teacher_attendance
            ADD CONSTRAINT teacher_attendance_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'attendance_history_teacher_id_fkey') THEN
        ALTER TABLE attendance_history
            ADD CONSTRAINT attendance_history_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'staff_leaves_user_id_fkey') THEN
        ALTER TABLE staff_leaves
            ADD CONSTRAINT staff_leaves_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'staff_payroll_user_id_fkey') THEN
        ALTER TABLE staff_payroll
            ADD CONSTRAINT staff_payroll_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
    END IF;
END $$;

-- Enforce RLS and revoke direct client (anon/authenticated) access on ALL 38 tables
-- (including the original 8 base tables from 001_init.sql).
DO $$
DECLARE
    tbl TEXT;
    all_tables TEXT[] := ARRAY[
        'users', 'students', 'marks', 'attendance', 'fees', 'fee_payments', 'syllabus', 'consultations',
        'courses', 'subjects', 'batches', 'batch_teachers', 'batch_students', 'student_documents',
        'teacher_attendance', 'attendance_history', 'exams', 'timetables', 'holidays', 'notices',
        'fee_installments', 'staff_leaves', 'staff_payroll', 'activity_logs', 'academy_settings', 'website_content',
        'study_materials', 'assignments', 'assignment_submissions', 'student_remarks', 'notifications',
        'student_leaves', 'support_messages', 'student_feedback',
        'visitors', 'complaints',
        'password_reset_tokens', 'contact_messages'
    ];
BEGIN
    FOREACH tbl IN ARRAY all_tables LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, authenticated;', tbl);
    END LOOP;
END $$;

-- Reload PostgREST schema cache so new tables, columns, and foreign keys are immediately visible
NOTIFY pgrst, 'reload schema';
