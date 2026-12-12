export interface ExplanationSection {
  heading: string
  choices?: string[]
  paragraphs: string[]
}

function letters(text: string): string[] {
  return [...new Set([...text.matchAll(/\b[A-P]\b/gi)].map(([letter]) => letter === 'l' ? 'I' : letter.toUpperCase()))]
}

const CHOICE_LIST = '[A-P](?:\\s*(?:,\\s*(?:and\\s+)?|\\band\\s+)[A-P])*'
const PRINTED_CHOICE_LIST = new RegExp(`^\\s*(${CHOICE_LIST})\\s*\\.(?=\\s|$)`, 'i')

export function printedChoiceLabels(text: string, key: string | null): string[] | undefined {
  if (!key) return
  const heading = /\bincorrect answers?\s*:/i.exec(text)
  const match = heading && PRINTED_CHOICE_LIST.exec(text.slice(heading.index + heading[0].length))
  if (!match) return
  const distractors = letters(match[1])
  if (distractors.includes(key)) return
  const labels = [key, ...distractors].sort()
  if (labels.length >= 2 && labels.every((label, index) => label.charCodeAt(0) === 65 + index)) return labels
}

export function explanationSections(text: string): ExplanationSection[] {
  const headings = /\b(incorrect answers?|other choices|educational objectives?|learning objectives?|key concepts?|takeaways?|references?)\s*:/gi
  const normalized = text.trim().replace(/^correct\s*answer\s*:\s*[A-P]\b\s*[.)]?\s*/i, '')
  const markers = [...normalized.matchAll(headings)]
  const sections: ExplanationSection[] = []
  const choiceSections = new Map<string, ExplanationSection>()
  const flat = (paragraph: string) => paragraph.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

  function append(heading: string, body: string, distractors?: string[]): void {
    const paragraphs = body.split(/\n\s*\n/).map((paragraph) => paragraph.trim()).filter(Boolean)
    let section: ExplanationSection | undefined
    for (const paragraph of paragraphs) {
      const leading = distractors && paragraph.match(/^Choices?\s+([A-P])\b/i)
      const explicit = distractors && paragraph.match(/^Choices?\s+[A-P]\s*[:.–-]\s*/i)
      const embedded = distractors ? [...paragraph.matchAll(new RegExp(`\\(Choices?\\s+(${CHOICE_LIST})\\)`, 'gi'))].map((match) => match[1]) : []
      const labels = letters([leading?.[1], ...embedded].filter(Boolean).join(' '))
      if (labels.length === 0 && paragraphs.length === 1 && distractors?.length) labels.push(...distractors)
      if (!section || (labels.length && section.choices?.join(',') !== labels.join(','))) {
        const id = labels.join(',')
        section = id ? choiceSections.get(id) : undefined
        if (!section) {
          const title = labels.length === 1 ? `Choice ${labels[0]}` : labels.length > 1 ? `Choices ${labels.join(', ')}` : heading
          section = { heading: title, choices: labels, paragraphs: [] }
          sections.push(section)
          if (id) choiceSections.set(id, section)
        }
      }
      const content = explicit ? paragraph.slice(explicit[0].length).trim() : paragraph
      if (!content) continue
      const normalizedContent = flat(content)
      const duplicate = section.choices?.length && normalizedContent.length >= 45
        ? section.paragraphs.findIndex((existing) => {
          const normalizedExisting = flat(existing)
          return normalizedExisting.length >= 45 && (normalizedContent.startsWith(normalizedExisting) || normalizedExisting.startsWith(normalizedContent))
        })
        : -1
      if (duplicate < 0) section.paragraphs.push(content)
      else if (content.length > section.paragraphs[duplicate].length) section.paragraphs[duplicate] = content
    }
  }

  append('Correct answer rationale', normalized.slice(0, markers[0]?.index ?? normalized.length))
  markers.forEach((marker, index) => {
    const label = marker[1]
    const start = marker.index! + marker[0].length
    let body = normalized.slice(start, markers[index + 1]?.index ?? normalized.length).trim()
    const choices = /^(incorrect|other)/i.test(label)
    const printed = choices ? PRINTED_CHOICE_LIST.exec(body) : null
    if (printed) body = body.slice(printed[0].length).trim()
    const heading = /^educational objective/i.test(label) ? 'Educational objective' : label[0].toUpperCase() + label.slice(1).toLowerCase()
    append(choices ? 'Other choices' : heading, body, choices ? letters(printed?.[1] ?? '') : undefined)
  })
  return sections.filter((section) => section.paragraphs.length > 0)
}
