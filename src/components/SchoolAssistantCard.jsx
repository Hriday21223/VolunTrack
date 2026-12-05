import { useEffect, useState } from 'react'
import { Bot } from 'lucide-react'
import Card from '@/components/Card.jsx'
import TeachAssistant from '@/components/TeachAssistant.jsx'
import { learnedAnswers } from '@/lib/helpChat.js'
import { tr } from '@/lib/i18n.js'

// A school teaching its own students' help assistant (#1178). Its answers
// are given only to students and staff at this school, first, alongside
// VolunTrack's Help answers.
export default function SchoolAssistantCard() {
  const [team, setTeam] = useState([])
  useEffect(() => { learnedAnswers().then((list) => setTeam(list.filter((x) => !x.school))) }, [])
  return (
    <Card>
      <h3 className="font-semibold mb-2 flex items-center gap-2">
        <Bot className="w-4 h-4 text-brand-600" aria-hidden="true" />
        {tr('Your students’ help assistant')}
      </h3>
      <TeachAssistant
        base="/school/answers"
        extra={team}
        intro={tr('Students at your school can ask the Help button questions. Teach it answers about your school: deadlines, what counts, who to ask. Only your students see these.')}
      />
    </Card>
  )
}
