/**
 * server.js
 * Express application entrypoint for SRR / Royal Academy Portal API.
 */

const express = require('express');
const dotenv = require('dotenv');
const path = require('path');

// Load environment variables before requiring database or services
const envFileName = process.env.NODE_ENV === 'test' ? '.env.test' : '.env';
dotenv.config({ path: path.resolve(__dirname, envFileName) });

// Critical Startup Validation
const requiredEnvVars = ['JWT_SECRET', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'];
if (process.env.NODE_ENV === 'production') {
    requiredEnvVars.push('FRONTEND_URL');
}

for (const envKey of requiredEnvVars) {
    if (!process.env[envKey]) {
        console.error(`FATAL: ${envKey} environment variable is required.`);
        process.exit(1);
    }
}

const helmet = require('helmet');
const cors = require('cors');
const { rateLimit } = require('express-rate-limit');
const supabase = require('./config/supabase');

// Route Handlers
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const studentRoutes = require('./routes/studentRoutes');
const marksRoutes = require('./routes/marksRoutes');
const attendanceRoutes = require('./routes/attendanceRoutes');
const syllabusRoutes = require('./routes/syllabusRoutes');
const consultationRoutes = require('./routes/consultationRoutes');
const feeRoutes = require('./routes/feeRoutes');
const academicRoutes = require('./routes/academicRoutes');
const examRoutes = require('./routes/examRoutes');
const timetableRoutes = require('./routes/timetableRoutes');
const noticeRoutes = require('./routes/noticeRoutes');
const staffRoutes = require('./routes/staffRoutes');
const adminRoutes = require('./routes/adminRoutes');
const materialRoutes = require('./routes/materialRoutes');
const assignmentRoutes = require('./routes/assignmentRoutes');
const remarkRoutes = require('./routes/remarkRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const studentPortalRoutes = require('./routes/studentPortalRoutes');
const receptionRoutes = require('./routes/receptionRoutes');

// Supabase Connection Verification
(async () => {
    try {
        const { error } = await supabase.from('users').select('id').limit(1);
        if (error) {
            console.error('Supabase connection check failed:', error.message);
        } else {
            console.log('Supabase connected');
        }
    } catch (err) {
        console.error('Supabase connection exception:', err.message);
    }
})();

const app = express();

// Security Middlewares
app.use(helmet());

const frontendUrl = process.env.FRONTEND_URL;
app.use(cors({
    origin: (origin, callback) => {
        // Allow requests with no origin (like mobile apps, curl, server-to-server)
        if (!origin) return callback(null, true);
        if (frontendUrl && origin === frontendUrl) return callback(null, true);
        if (process.env.NODE_ENV !== 'production' && origin === 'http://localhost:5173') {
            return callback(null, true);
        }
        return callback(new Error(`CORS blocked request from origin: ${origin}`));
    },
    credentials: true,
}));

// Request Body Parsing with Size Limit
app.use(express.json({ limit: '1mb' }));

// Strict Rate Limiting on Login & Public Form Endpoints
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: process.env.NODE_ENV !== 'production' && process.env.E2E_TEST_MODE === 'true' ? 120 : 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        message: 'Too many login attempts from this IP. Please try again after 15 minutes.',
    },
});

const consultationLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        message: 'Too many consultation requests. Please try again later.',
    },
});

// Health check endpoints (no sensitive data exposed)
app.get('/', (req, res) => {
    res.json({
        success: true,
        message: 'SRR / Royal Academy of Science API is running',
        timestamp: new Date().toISOString(),
    });
});

app.get('/api/health', (req, res) => {
    res.status(200).json({
        status: 'ok',
        timestamp: new Date().toISOString(),
    });
});

// Mount Routes under /api
app.use('/api/auth', (req, res, next) => {
    if (req.method === 'POST' && (req.path === '/login' || req.path === '/forgot-password' || req.path === '/reset-password')) {
        return loginLimiter(req, res, next);
    }
    next();
}, authRoutes);

app.use('/api/users', userRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/marks', marksRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/syllabus', syllabusRoutes);

app.use('/api/consultations', (req, res, next) => {
    if (req.method === 'POST' && req.path === '/') {
        return consultationLimiter(req, res, next);
    }
    next();
}, consultationRoutes);

app.use('/api/fees', feeRoutes);
app.use('/api/academics', academicRoutes);
app.use('/api/exams', examRoutes);
app.use('/api/timetable', timetableRoutes);
app.use('/api/notices', noticeRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/admin', (req, res, next) => {
    if (req.method === 'POST' && req.path === '/public/contact') {
        return consultationLimiter(req, res, next);
    }
    next();
}, adminRoutes);
app.use('/api/materials', materialRoutes);
app.use('/api/assignments', assignmentRoutes);
app.use('/api/remarks', remarkRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/student-portal', studentPortalRoutes);
app.use('/api/reception', receptionRoutes);

// Centralized Error Handler (Never leak stack traces in production)
app.use((err, req, res, next) => {
    let statusCode = err.statusCode || (res.statusCode >= 400 ? res.statusCode : 500);
    let message = err.message || 'Internal Server Error';
    if (err.code === 'LIMIT_FILE_SIZE') {
        statusCode = 413;
        message = 'File is too large. Maximum allowed upload size is 10 MB.';
    } else if (err.name === 'MulterError') {
        statusCode = 400;
    }
    res.status(statusCode).json({
        success: false,
        message,
        ...(process.env.NODE_ENV === 'production' ? {} : { stack: err.stack }),
    });
});

const PORT = process.env.PORT || 5000;

let server;
if (require.main === module) {
    server = app.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
    });
}

module.exports = { app, server };