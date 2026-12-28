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
