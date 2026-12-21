import { Link } from 'react-router-dom'
import { Eye } from 'lucide-react'
import { tr } from '@/lib/i18n.js'

// "Preview what students see" (Dec 21, 2026): opens the student demo (/demo,
// sample data only, nothing saved), so a parent or adviser can see the
// student's side without anyone's real details.
export default function PreviewStudentView({ who = 'child' }) {
  const label = who === 'students' ? tr('Preview what your students see') : tr('Preview what your child sees')
  return (
    <Link to="/demo?as=student" data-testid="preview-student-view"
      className="card p-4 mb-4 flex items-center gap-3 hover:border-brand-400 transition-colors">
      <span className="w-9 h-9 rounded-xl bg-brand-500/15 text-brand-600 dark:text-brand-300 flex items-center justify-center shrink-0"><Eye className="w-5 h-5" /></span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{label}</span>
        <span className="block text-xs text-earth-500 dark:text-earth-400">{tr('A sample student account with made-up hours. Nothing you do there is saved.')}</span>
      </span>
    </Link>
  )
}
