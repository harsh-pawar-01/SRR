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
