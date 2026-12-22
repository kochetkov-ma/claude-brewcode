// What a viewer sees of `tmux capture-pane -e`: each character with its look, whatever the order of the escape codes.
const ON = { 1: 'bold', 2: 'dim', 3: 'italic', 4: 'underline', 5: 'blink', 7: 'reverse', 8: 'hidden', 9: 'strike' }
const OFF = { 22: ['bold', 'dim'], 23: ['italic'], 24: ['underline'], 25: ['blink'], 27: ['reverse'], 28: ['hidden'], 29: ['strike'], 39: ['fg'], 49: ['bg'] }
// SGR | OSC (hyperlink) | any other character; a stray escape stays a character and fails in look().
const TOKEN = /\x1b\[([\d;]*)m|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|[^]/gu

function sgr(pen, params) {
  const p = params.split(';').map(Number)
  for (let i = 0; i < p.length; i++) {
    const n = p[i]
    if (n === 0) pen = {}
    else if (ON[n] !== undefined) pen = { ...pen, [ON[n]]: true }
    else if (OFF[n] !== undefined) pen = Object.fromEntries(Object.entries(pen).filter(([k]) => !OFF[n].includes(k)))
    else if ((n === 38 || n === 48) && (p[i + 1] === 5 || p[i + 1] === 2)) {
      const len = p[i + 1] === 5 ? 1 : 3
      const rgb = p.slice(i + 2, i + 2 + len)
      pen = { ...pen, [n === 38 ? 'fg' : 'bg']: len === 1 ? rgb[0] : rgb.join(',') }
      i += 1 + len
    } else if ((n >= 30 && n <= 37) || (n >= 90 && n <= 97)) pen = { ...pen, fg: n % 10 + (n >= 90 ? 8 : 0) }
    else if ((n >= 40 && n <= 47) || (n >= 100 && n <= 107)) pen = { ...pen, bg: n % 10 + (n >= 100 ? 8 : 0) }
    else throw new Error(`unknown SGR code ${n} in ${JSON.stringify(params)}`)
  }
  return pen
}

// The visible part of a style: a blank shows only its background and lines, never a text colour or bold.
function look(ch, style) {
  if (ch === '\x1b') throw new Error('unknown escape sequence in the capture')
  const isInk = /\S/.test(ch) || style.underline || style.strike || style.reverse
  const shown = /\S/.test(ch) ? Object.keys(style) : isInk ? ['fg', 'bg', 'underline', 'strike', 'reverse'] : ['bg']
  return shown.filter((k) => style[k] !== undefined).sort().map((k) => `${k}=${style[k]}`).join(' ')
}

export function cellRows(ansi) {
  const rows = [[]]
  let pen = {}
  for (const m of ansi.matchAll(TOKEN)) {
    if (m[1] !== undefined) pen = sgr(pen, m[1])
    else if (m[0] === '\n') rows.push([])
    else if (m[0].length < 3) rows.at(-1).push({ ch: m[0], look: look(m[0], pen) })
  }
  return rows
}

// pieces = [[text, style], ...] side by side in one row, each character exactly in its style; the outer ones end where their style ends.
export function sees(ansi, pieces) {
  const want = pieces.flatMap(([text, style]) => [...text].map((ch) => ({ ch, look: look(ch, style) })))
  const runsOn = (cell, style) => cell !== undefined && cell.look !== '' && cell.look === look(cell.ch, style)
  return cellRows(ansi).some((row) =>
    row.some((_, at) => want.every((w, i) => row[at + i]?.ch === w.ch && row[at + i].look === w.look)
      && !runsOn(row[at - 1], pieces[0][1]) && !runsOn(row[at + want.length], pieces.at(-1)[1])))
}
