# Russian Tells and Typography (PASS 1, Cyrillic text in any flow)

Read with `ai-patterns.md`; tiers and the cluster rule (3+ hits in one paragraph, list or comment
block) are the same. Rewrites keep every fact and protected span (SKILL.md invariants 1-2).

## 1. HIGH -- single hit actionable

| Pattern | Action |
|---|---|
| Chat scaffolding: «Отличный вопрос!», «Конечно!», «Безусловно!», «Вот переработанный вариант» | strip |
| Service closers: «Надеюсь, это поможет», «Если у вас возникнут вопросы — обращайтесь», «Буду рад помочь», «Не стесняйтесь спрашивать» | strip |
| Self-reference: «Как языковая модель», «Как ИИ-ассистент» | strip |
| Emoji bullets/headings in docs, commits, PR | strip the emoji |

## 2. MED -- cluster only

Tell regex (Grep, post-write check; a rewritten sentence must not match):
`(?i)(является|данн(ый|ая|ое|ые|ого|ой|ую)|осуществля\w*|в рамках|обеспечива\w*|позволя\w*|важно отметить|следует отметить|стоит учитывать|играет ключевую роль|наиболее оптимальн\w*|в современном мире)`

| Pattern | Plain form |
|---|---|
| Канцелярит: является, данный, осуществлять/осуществляется, в рамках, обеспечивает, позволяет, производится | «это», «этот», прямой глагол |
| Вводные-пустышки: «Важно отметить, что», «Следует отметить», «Стоит учитывать, что», «Необходимо подчеркнуть» | strip the lead-in, keep the clause |
| Отглагольные цепочки: «осуществление проверки», «проведение анализа», «обеспечение надёжности» | verb: «проверяет», «анализирует» |
| Passive chains: «было произведено», «осуществляется проверка» | active voice when the actor is in the text; else leave |
| Кальки: «играет ключевую роль», «в современном мире», «широкий спектр», «на сегодняшний день» | rewrite plainly |
| Плеоназмы: «наиболее оптимальный», «самый оптимальный», «свободная вакансия» | «оптимальный» |
| Transition stacking: «Кроме того», «Более того», «Помимо этого» in a row | drop extras |

## 3. Typography -- keep, never ASCII-normalize

- Keep `—` (тире), `«»` and `„“`, `…`, `№`, NBSP before `—` and in number+unit pairs.
- Fix only ASCII misuse in RU prose: ` -- ` or ` - ` between words -> ` — `. Never turn `«»` into
  `"` or the reverse, never turn a dash into a colon.
- Code, commands, paths and quoted literals inside RU text are protected spans: «make run» stays
  «make run», `make run` stays `make run`.
- Register: chat may drop capitals and use «по-моему» only when the input states that opinion;
  docs stay neutral (вы-form unless the file uses ты).
- Synonym cycling is a tell in Russian too («решение … инструмент … платформа» for one thing):
  repeat the noun or use «он/она/это» (`human-patterns.md` Lexical repetition).
- Chat slips (RU column of `human-patterns.md` Slips): missed comma, «что то», ё -> е, rare
  тся/ться; never in docs, commits or comments.
