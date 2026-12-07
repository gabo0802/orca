/** Keys whose values never hold spaces, so a wrap inside them split a single token. */
const TOKEN_KEYS = new Set(['path', 'kind', 'risk'])

function isLineBreak(char: string | undefined): boolean {
  return char === '\n' || char === '\r'
}

function isBlank(char: string | undefined): boolean {
  return char === ' ' || char === '\t' || isLineBreak(char)
}

/** Length of the non-blank run that ends just before `end`. */
function runBefore(raw: string, end: number): number {
  let start = end
  while (start > 0 && !isBlank(raw[start - 1])) {
    start--
  }
  return end - start
}

/** Length of the non-blank run that starts at `start`. */
function runAfter(raw: string, start: number): number {
  let end = start
  while (end < raw.length && !isBlank(raw[end])) {
    end++
  }
  return end - start
}

/**
 * Rejoins strings that an agent CLI hard-wrapped to its terminal width. JSON forbids raw line
 * breaks inside strings, so such a reply never parses. A break inside a key or a path joins the
 * two halves directly; one inside prose stands for the space the wrap swallowed.
 */
export function joinWrappedJsonStrings(raw: string): string {
  if (!/[\r\n]/.test(raw)) {
    return raw
  }
  const width = Math.max(...raw.split(/\r?\n/).map((line) => line.length))
  const containers: string[] = []
  let out = ''
  let inString = false
  let joinTight = false
  let lastString = ''
  let lastKey = ''
  let current = ''
  let previous = ''
  for (let index = 0; index < raw.length; index++) {
    const char = raw[index]
    if (!inString) {
      if (char === '"') {
        const isKey = containers.at(-1) === '{' && (previous === '{' || previous === ',')
        joinTight = isKey || (previous === ':' && TOKEN_KEYS.has(lastKey))
        inString = true
        current = ''
      } else if (char === '{' || char === '[') {
        containers.push(char)
      } else if (char === '}' || char === ']') {
        containers.pop()
      } else if (char === ':') {
        lastKey = lastString
      }
      if (!isBlank(char)) {
        previous = char
      }
      out += char
      continue
    }
    if (char === '\\') {
      out += char + (raw[index + 1] ?? '')
      current += raw[index + 1] ?? ''
      index++
    } else if (char === '"') {
      inString = false
      lastString = current
      previous = char
      out += char
    } else if (isLineBreak(char)) {
      const before = runBefore(raw, index)
      const lineIsFull = index - (raw.lastIndexOf('\n', index - 1) + 1) >= width
      while (isBlank(raw[index + 1])) {
        index++
      }
      // Wrapping only cuts a run of non-blank characters that is wider than a line, and fills the line.
      const splitRun = lineIsFull && before + runAfter(raw, index + 1) > width
      if (!joinTight && !splitRun && !out.endsWith(' ') && raw[index + 1] !== '"') {
        out += ' '
        current += ' '
      }
    } else {
      out += char
      current += char
    }
  }
  return out
}
