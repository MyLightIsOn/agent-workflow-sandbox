import { describe, expect, it } from 'vitest'
import { parseCsv, toCsv } from '@/lib/batch/csv'

const ok = (text: string) => {
  const r = parseCsv(text)
  if (!r.ok) throw new Error(r.error)
  return r.dataset
}

describe('parseCsv', () => {
  it('reads an Excel export', () => {
    expect(ok('\uFEFFQuestion,Tone\r\n"Refunds, how?\nPlease","say ""hi"""\r\n'))
      .toEqual({ columns: ['Question', 'Tone'], rows: [['Refunds, how?\nPlease', 'say "hi"']] })
  })

  it('skips blank lines and pads short rows', () => {
    expect(ok('a,b\n\n1\n').rows).toEqual([['1', '']])
  })

  it('skips the empty rows a spreadsheet writes as bare commas', () => {
    expect(ok('a,b\r\n1,2\r\n,\r\n , \r\n3,\r\n').rows).toEqual([['1', '2'], ['3', '']])
  })

  it('drops the unnamed empty columns a spreadsheet pads a sheet with', () => {
    expect(ok('a,b,,\n1,2,,\n')).toEqual({ columns: ['a', 'b'], rows: [['1', '2']] })
  })

  it('keeps an unnamed column that has something in it', () => {
    expect(ok('a,\n1,x').columns).toEqual(['a', ''])
  })

  it('ignores extra cells that are empty', () => {
    expect(ok('a,b\n1,2,, \n').rows).toEqual([['1', '2']])
  })

  it.each([
    ['a,b\r1,2\r1,2,3', /line 3/i],
    ['a\r"x\ry"\r1,2', /line 4/i],
    ['a\r\n"x\r\ny"\r\n1,2', /line 4/i],
    ['Question;Tone\nHello, there;kind', /semicolons/i],
  ])('says what is wrong with %j', (text, message) => {
    const r = parseCsv(text)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(message)
  })

  it('keeps a row whose only cell is a quoted empty string', () => {
    expect(ok('a\n""\n').rows).toEqual([['']])
  })

  it('allows exactly 200 rows', () => {
    expect(ok('a\n' + 'x\n'.repeat(200)).rows).toHaveLength(200)
  })

  it.each([
    ['', /empty/i],
    ['a,b\n', /no rows/i],
    ['a,b\n1,2,3', /line 2/i],
    ['a, a \n1,2', /two columns named "a"/i],
    ['a\n"open', /quote/i],
    ['a\n' + 'x\n'.repeat(201), /200/],
  ])('rejects %j', (text, message) => {
    const r = parseCsv(text)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(message)
  })
})

describe('toCsv', () => {
  it('escapes formulas and quotes what needs it', () => {
    expect(toCsv([['=1+1', '+2', '-3', '@x', 'a,b', 'q"']])).toBe(`'=1+1,'+2,'-3,'@x,"a,b","q"""`)
  })

  it('separates rows with CRLF', () => {
    expect(toCsv([['a'], ['b\nc']])).toBe('a\r\n"b\nc"')
  })
})
