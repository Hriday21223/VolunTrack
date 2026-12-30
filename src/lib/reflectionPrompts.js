// Reflection prompts (#1840, part of #1805): question ideas for "What did you
// learn?" on Log Hours, behind the `reflection_prompts` switch. No AI and no
// server call: a fixed list, grouped, that the student taps to drop a starter
// into the box and then answers in their own words.
import { tr } from '@/lib/i18n.js'

export const REFLECTION_PROMPTS = [
  { group: 'moment', text: () => tr('What moment from today do you still remember?') },
  { group: 'moment', text: () => tr('What surprised you?') },
  { group: 'people', text: () => tr('Who did you help, and how did they react?') },
  { group: 'people', text: () => tr('What did you learn from someone you worked with?') },
  { group: 'skills', text: () => tr('What skill did you use or get better at?') },
  { group: 'skills', text: () => tr('What was hard, and how did you handle it?') },
  { group: 'why', text: () => tr('Why does this work matter to your community?') },
  { group: 'why', text: () => tr('What would you do differently next time?') },
  { group: 'future', text: () => tr('How could this connect to what you want to study or do later?') },
]

// The box's new text after tapping a prompt: the question on its own line,
// after anything already written, ready for the answer.
export function addPrompt(current, question) {
  const before = String(current || '').replace(/\s+$/, '')
  return `${before ? `${before}\n\n` : ''}${question}\n`
}
