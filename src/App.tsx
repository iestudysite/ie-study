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

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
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
          <Route path="/c/:courseId/exam" element={<Exam />} />
          <Route path="/c/:courseId/weak" element={<WeakPoints />} />
          <Route path="/c/:courseId/set/:kind" element={<QuestionSet />} />
          <Route path="/c/:courseId/:lectureId" element={<LecturePage />} />
          <Route element={<RequireRole roles={['rep']} />}>
            <Route path="/rep" element={<Rep />} />
          </Route>
          <Route element={<RequireRole roles={['admin']} />}>
            <Route path="/admin" element={<Admin />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
      <footer className="site-footer">
        <div>Notes and ideas: <a href="tel:0550675103" dir="ltr">0550675103</a></div>
        <div>Made by <b>ENG Saleh Alrashoud</b></div>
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
