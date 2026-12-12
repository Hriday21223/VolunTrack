import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import Footer from '@/components/Footer.jsx'
import PublicHeader from '@/components/PublicHeader.jsx'

// The frame shared by the free tools (#1434): public header, a narrow main
// column and the footer. English only, like the guides.
export default function ToolShell({ children }) {
  useEffect(() => { window.scrollTo(0, 0) }, [])
  return (
    <div className="min-h-screen page-shell">
      <PublicHeader>
        <Link to="/login" className="btn-ghost">Sign in</Link>
        <Link to="/register/student" className="btn-primary hidden sm:inline-flex">Track hours free</Link>
      </PublicHeader>
      <main className="max-w-3xl mx-auto px-4 md:px-8 pb-20">{children}</main>
      <Footer />
    </div>
  )
}
