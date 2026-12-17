// llms-full.txt (#1543): every guide in full, as plain Markdown, for AI
// assistants and answer engines that read a site's text instead of its
// pages (llmstxt.org convention). Built from src/lib/guides.js at deploy, so
// it never drifts from the pages.
import { GUIDES } from '../src/lib/guides.js'

function paragraph(p) {
  return Array.isArray(p) ? p.map((item) => `- ${item}`).join('\n') : p
}

export function llmsFullText(siteUrl) {
  const guides = GUIDES.map((g) => [
    `## ${g.title}`,
    `Source: ${siteUrl}/guides/${g.slug} (updated ${g.updated})`,
    `**Short answer:** ${g.answer}`,
    g.intro,
    ...g.sections.map((s) => [`### ${s.heading}`, ...s.body.map(paragraph)].join('\n\n')),
  ].join('\n\n'))
  return `# VolunTrack guides, in full

> VolunTrack is a free volunteer hour tracker for students, parents, schools and organizations. These are its guides to volunteer and community service hours, in full. Requirements differ by NHS chapter, school, district and state, so each guide says to check with the reader's adviser or counselor. Site map for AI: ${siteUrl}/llms.txt

${guides.join('\n\n---\n\n')}
`
}
