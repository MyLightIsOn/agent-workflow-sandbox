import type { Dataset } from './types'

export const MAX_ROWS = 200
export const SEMICOLONS = 'This file looks separated by semicolons. Save it as a comma-separated CSV.'

/** A header that is one cell with semicolons in it was almost surely meant as several */
export const looksSemicolonSeparated = (columns: string[]) => columns.length === 1 && columns[0].includes(';')

export type ParsedCsv = { ok: true; dataset: Dataset } | { ok: false; error: string }

interface Line { cells: string[]; number: number }

/** RFC 4180 records, each with the line it starts on. Blank lines and rows of empty cells are left out. */
function readRecords(text: string): Line[] | null {
  const records: Line[] = []
  let cells: string[] = []
  let cell = ''
  let quoted = false
  let wasQuoted = false
  let line = 1
  let startLine = 1

  const endRecord = () => {
    cells.push(cell)
    // A spreadsheet writes an empty row as bare commas. Quoted empty text was meant
    if (wasQuoted || cells.some((c) => c.trim() !== '')) records.push({ cells, number: startLine })
    cells = []
    cell = ''
    wasQuoted = false
  }

  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    // A line ends at LF, or at a CR on its own. Of a CRLF pair, the LF counts
    if (char === '\n' || (char === '\r' && text[i + 1] !== '\n')) line++
    if (quoted) {
      if (char !== '"') cell += char
      else if (text[i + 1] === '"') { cell += '"'; i++ }
      else quoted = false
    } else if (char === '"' && cell === '') {
      quoted = wasQuoted = true
    } else if (char === ',') {
      cells.push(cell)
      cell = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') { i++; line++ }
      endRecord()
      startLine = line
    } else {
      cell += char
    }
  }
  if (quoted) return null
  if (cell !== '' || cells.length > 0 || wasQuoted) endRecord()
  return records
}

export function parseCsv(text: string): ParsedCsv {
  const fail = (error: string): ParsedCsv => ({ ok: false, error })
  const records = readRecords(text.replace(/^\uFEFF/, ''))
  if (!records) return fail('A quoted cell is never closed.')
  if (records.length === 0) return fail('The CSV is empty.')

  const [header, ...body] = records
  const columns = header.cells.map((c) => c.trim())
  const repeated = columns.find((c, i) => c !== '' && columns.indexOf(c) !== i)
  if (repeated !== undefined) return fail(`There are two columns named "${repeated}".`)
  if (body.length === 0) return fail('The CSV has column names but no rows.')
  if (body.length > MAX_ROWS) return fail(`The CSV has ${body.length} rows. The limit is ${MAX_ROWS}.`)

  const long = body.find((r) => r.cells.slice(columns.length).some((c) => c.trim() !== ''))
  if (long && looksSemicolonSeparated(columns)) return fail(SEMICOLONS)
  if (long) return fail(`Line ${long.number} has more cells than there are columns.`)

  // A spreadsheet pads every line out to the widest part of the sheet
  const kept = columns.map((_, i) => i).filter((i) => columns[i] !== '' || body.some((r) => (r.cells[i] ?? '') !== ''))
  const rows = body.map((r) => kept.map((i) => r.cells[i] ?? ''))
  return { ok: true, dataset: { columns: kept.map((i) => columns[i]), rows } }
}

function writeCell(value: string): string {
  // A spreadsheet runs a cell that starts like this as a formula
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function toCsv(rows: string[][]): string {
  return rows.map((row) => row.map(writeCell).join(',')).join('\r\n')
}
