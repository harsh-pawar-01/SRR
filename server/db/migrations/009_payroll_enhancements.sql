-- 009_payroll_enhancements.sql
-- Non-destructive payroll schema additions for default allowances/deductions and payment method tracking.
-- Safe to re-run without modifying or deleting existing data.

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS default_allowances NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (default_allowances >= 0),
    ADD COLUMN IF NOT EXISTS default_deductions NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (default_deductions >= 0);

ALTER TABLE staff_payroll
    ADD COLUMN IF NOT EXISTS payment_method TEXT CHECK (
        payment_method IS NULL OR payment_method IN ('Bank Transfer', 'UPI', 'Cash', 'Cheque', 'Other')
    );

NOTIFY pgrst, 'reload schema';
