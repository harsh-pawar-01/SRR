import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useSearchParams } from 'react-router-dom';
import { AuthProvider, ProtectedRoute } from './context/AuthContext';

// Public Pages
import Home from './pages/public/Home';
import About from './pages/public/About';
import Courses from './pages/public/Courses';
import Faculty from './pages/public/Faculty';
import Gallery from './pages/public/Gallery';
import Testimonials from './pages/public/Testimonials';
import Contact from './pages/public/Contact';
import Login from './pages/public/Login';
import ForgotPassword from './pages/public/ForgotPassword';
import Admissions from './pages/public/Admissions';
import HallOfFame from './pages/public/HallOfFame';
import NotFound from './pages/public/NotFound';

// Dashboards
import StudentDashboard from './pages/student/StudentDashboard';
import TeacherDashboard from './pages/teacher/TeacherDashboard';
import ReceptionDashboard from './pages/receptionist/ReceptionDashboard';
import AdminDashboard from './pages/admin/AdminDashboard';

function LegacyLoginRedirect() {
  const [searchParams] = useSearchParams();
  const roleParam = searchParams.get('role');
  const expired = searchParams.get('expired') === '1' ? '?expired=1' : '';
  const map = {
    student: '/login/student',
    teacher: '/login/teacher',
    reception: '/login/reception',
    receptionist: '/login/reception',
    admin: '/login/admin',
  };
  return <Navigate to={`${map[roleParam] || '/login/student'}${expired}`} replace />;
}

export default function App() {
  return (
    <Router>
      <AuthProvider>
        <Routes>
          {/* Public Routes */}
          <Route path="/" element={<Home />} />
          <Route path="/about" element={<About />} />
          <Route path="/courses" element={<Courses />} />
          <Route path="/faculty" element={<Faculty />} />
          <Route path="/gallery" element={<Gallery />} />
          <Route path="/testimonials" element={<Testimonials />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/login" element={<LegacyLoginRedirect />} />
          <Route path="/login/student" element={<Login fixedRole="student" />} />
          <Route path="/login/teacher" element={<Login fixedRole="teacher" />} />
          <Route path="/login/reception" element={<Login fixedRole="reception" />} />
          <Route path="/login/admin" element={<Login fixedRole="admin" />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/admissions" element={<Admissions />} />
          <Route path="/halloffame" element={<HallOfFame />} />

          {/* Portal Dashboards with Role-Based Route Guards */}
          <Route
            path="/student"
            element={
              <ProtectedRoute allowedRoles={['student']}>
                <StudentDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/receptionist"
            element={
              <ProtectedRoute allowedRoles={['reception', 'admin']}>
                <ReceptionDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/*"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />

          {/* Subject-Specific Teacher Portals */}
          <Route
            path="/teacher/physics"
            element={
              <ProtectedRoute allowedRoles={['teacher', 'admin']}>
                <TeacherDashboard fixedSubject="Physics" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/teacher/chemistry"
            element={
              <ProtectedRoute allowedRoles={['teacher', 'admin']}>
                <TeacherDashboard fixedSubject="Chemistry" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/teacher/mathematics"
            element={
              <ProtectedRoute allowedRoles={['teacher', 'admin']}>
                <TeacherDashboard fixedSubject="Mathematics" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/teacher/biology"
            element={
              <ProtectedRoute allowedRoles={['teacher', 'admin']}>
                <TeacherDashboard fixedSubject="Biology" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/teacher"
            element={
              <ProtectedRoute allowedRoles={['teacher', 'admin']}>
                <TeacherDashboard fixedSubject="Physics" />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </AuthProvider>
    </Router>
  );
}
