// The colour check compares what a viewer sees: where a blank resets the style does not matter, a wrong look does.
import assert from 'node:assert/strict'
import test from 'node:test'
import { sees } from './ansi.mjs'

const TOKEN = [['++m', { fg: 153, bold: true }]]
const FOOT = [['caret off ++m', { fg: 231, underline: true }], [' · send', { fg: 248 }]]

for (const [name, ansi, pieces, expected] of [
  ['reset before the blank', '\x1b[1m\x1b[38;5;153m++m\x1b[0m \x1b[38;5;248m· x', TOKEN, true],
  ['reset after the blank', '\x1b[1m\x1b[38;5;153m++m \x1b[0m\x1b[38;5;248m· x', TOKEN, true],
  ['style carried over the line end', '\x1b[1;38;5;153m  \n++m\x1b[0m', TOKEN, true],
  ['another colour', '\x1b[1m\x1b[38;5;220m++m\x1b[0m', TOKEN, false],
  ['one character in another colour', '\x1b[1;38;5;153m++\x1b[38;5;152mm\x1b[0m', TOKEN, false],
  ['not bold', '\x1b[38;5;153m++m\x1b[39m', TOKEN, false],
  ['an underline on top', '\x1b[1;4;38;5;153m++m\x1b[0m', TOKEN, false],
  ['a background on top', '\x1b[1;38;5;153;48;5;16m++m\x1b[0m', TOKEN, false],
  ['only the start of a longer token', '\x1b[1m\x1b[38;5;153m++mm\x1b[0m', TOKEN, false],
  ['text missing', '\x1b[1m\x1b[38;5;153m++r\x1b[0m', TOKEN, false],
  ['two styles, dim blank', '\x1b[4;38;5;231mcaret off ++m\x1b[0m\x1b[38;5;248m · send', FOOT, true],
  ['two styles, plain blank', '\x1b[4;38;5;231mcaret off ++m\x1b[0m \x1b[38;5;248m· send', FOOT, true],
  ['underline runs into the blank', '\x1b[4;38;5;231mcaret off ++m \x1b[0m\x1b[38;5;248m· send', FOOT, false],
  ['underline with a gap', '\x1b[4;38;5;231mcaret\x1b[24m \x1b[4moff ++m\x1b[0m \x1b[38;5;248m· send', FOOT, false],
  ['behind a hyperlink', '\x1b]8;id=1;https://x.y/\x1b\\\x1b[1;38;5;153m++m\x1b[0m\x1b]8;;\x1b\\', TOKEN, true],
]) test(name, () => assert.equal(sees(ansi, pieces), expected, name))
