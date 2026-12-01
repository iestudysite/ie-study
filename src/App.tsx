import { useEffect } from 'react'
import { Link, Route, Routes, useLocation } from 'react-router-dom'
import Home from './pages/Home'
import CoursePage from './pages/Course'
import LecturePage from './pages/Lecture'

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => window.scrollTo(0, 0), [pathname])
  return null
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/c/:courseId" element={<CoursePage />} />
        <Route path="/c/:courseId/:lectureId" element={<LecturePage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  )
}

export function NotFound() {
  return (
    <main className="page narrow">
      <h1 className="h1">Page not found</h1>
      <p className="muted">This page does not exist.</p>
      <Link to="/" className="btn btn-primary">Go to my courses</Link>
    </main>
  )
}
