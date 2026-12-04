import { useEffect } from 'react'
import { Link, Route, Routes, useLocation } from 'react-router-dom'
import { AuthOnly, RequireApproved, RequireRole } from './components/Guard'
import Rep from './pages/Rep'
import Admin from './pages/Admin'
import SignIn from './pages/auth/SignIn'
import SignUp from './pages/auth/SignUp'
import Complete from './pages/auth/Complete'
import Pending from './pages/auth/Pending'
import Home from './pages/Home'
import CoursePage from './pages/Course'
import LecturePage from './pages/Lecture'
import Exam from './pages/Exam'
import QuestionSet from './pages/QuestionSet'
import WeakPoints from './pages/WeakPoints'
import Search from './pages/Search'
import Schedule from './pages/Schedule'
import Calendar from './pages/Calendar'
import Courses from './pages/Courses'
import Gpa from './pages/Gpa'
import Plan from './pages/Plan'
import Announcements from './pages/Announcements'
import Ratings from './pages/Ratings'
import Settings from './pages/Settings'
import Groups from './pages/Groups'
import Challenges, { NewChallenge } from './pages/Challenges'
import ChallengePlay from './pages/ChallengePlay'
import AdminStats from './pages/AdminStats'
import Drive from './pages/Drive'
import AdminSections from './pages/AdminSections'
import { loadLiveSections } from './sections'
import { useAuth } from './auth'
import { usePageTracking } from './analytics'

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  usePageTracking()
  // newest sections from Supabase (refreshed by admins from Edugate); cached copy applies at once
  const status = useAuth().profile?.status
  useEffect(() => {
    if (status === 'approved') void loadLiveSections()
  }, [status, pathname])
  return null
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route element={<AuthOnly />}>
          <Route path="/signin" element={<SignIn />} />
          <Route path="/signup" element={<SignUp />} />
          <Route path="/complete" element={<Complete />} />
          <Route path="/pending" element={<Pending />} />
        </Route>
        <Route element={<RequireApproved />}>
          <Route path="/" element={<Home />} />
          <Route path="/c/:courseId" element={<CoursePage />} />
          <Route path="/search" element={<Search />} />
          <Route path="/schedule" element={<Schedule />} />
          <Route path="/calendar" element={<Calendar />} />
          <Route path="/courses" element={<Courses />} />
          <Route path="/gpa" element={<Gpa />} />
          <Route path="/plan" element={<Plan />} />
          <Route path="/news" element={<Announcements />} />
          <Route path="/ratings" element={<Ratings />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/groups" element={<Groups />} />
          <Route path="/challenge" element={<Challenges />} />
          <Route path="/challenge/new" element={<NewChallenge />} />
          <Route path="/challenge/:id" element={<ChallengePlay />} />
          <Route path="/drive" element={<Drive />} />
          <Route path="/c/:courseId/exam" element={<Exam />} />
          <Route path="/c/:courseId/weak" element={<WeakPoints />} />
          <Route path="/c/:courseId/set/:kind" element={<QuestionSet />} />
          <Route path="/c/:courseId/:lectureId" element={<LecturePage />} />
          <Route element={<RequireRole roles={['rep']} />}>
            <Route path="/rep" element={<Rep />} />
          </Route>
          <Route element={<RequireRole roles={['admin', 'rep']} />}>
            <Route path="/admin/sections" element={<AdminSections />} />
          </Route>
          <Route element={<RequireRole roles={['admin']} />}>
            <Route path="/admin" element={<Admin />} />
            <Route path="/admin/stats" element={<AdminStats />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
      <footer className="site-footer">
        <span className="founded-label">Founded by</span>
        <b className="founded-name">ENG Saleh Alrashoud</b>
        <a className="wa-link" href="https://wa.me/966550675103" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp: send notes and ideas" title="Notes and ideas on WhatsApp">
          <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden="true">
            <path fill="currentColor" d="M16 3C8.8 3 3 8.7 3 15.8c0 2.5.7 4.9 2 7L3 29l6.4-2a13.1 13.1 0 0 0 6.6 1.8c7.2 0 13-5.7 13-12.8S23.2 3 16 3zm0 23.4c-2.1 0-4.2-.6-6-1.7l-.4-.3-3.8 1.2 1.2-3.7-.3-.4a10.4 10.4 0 0 1-1.7-5.7C5 9.9 10 5.3 16 5.3S27 9.9 27 15.8 22 26.4 16 26.4zm6-7.8c-.3-.2-1.9-.9-2.2-1s-.5-.2-.7.2-.8 1-1 1.2-.4.2-.7.1a8.8 8.8 0 0 1-2.6-1.6 9.6 9.6 0 0 1-1.8-2.2c-.2-.3 0-.5.1-.7l.5-.6.3-.5c.1-.2 0-.4 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4a3.6 3.6 0 0 0-1.1 2.7c0 1.6 1.2 3.1 1.3 3.3s2.3 3.5 5.6 4.9c.8.3 1.4.5 1.9.7.8.2 1.5.2 2.1.1.6-.1 1.9-.8 2.2-1.5s.3-1.3.2-1.5-.3-.2-.6-.4z" />
          </svg>
        </a>
      </footer>
    </>
  )
}

export function NotFound() {
  return (
    <main className="page narrow">
      <h1 className="h1">Page not found</h1>
      <p className="muted">This page does not exist.</p>
      <Link to="/" className="btn btn-primary">Go to home</Link>
    </main>
  )
}
