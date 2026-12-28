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
