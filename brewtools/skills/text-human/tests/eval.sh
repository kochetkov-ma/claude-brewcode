#!/usr/bin/env bash
# eval.sh trigger|quality [model]: opt-in paid checks (not in run.sh), 8 or 6 headless runs, rc 1 on any miss.
# trigger: six natural phrasings fire the skill, two near misses do not. quality: six texts, facts kept, tells gone, typos only in chat.
# shellcheck disable=SC2016  # backticks in the samples are text
set -uo pipefail
MODE="${1:-}"; MODEL="${2:-sonnet}"
case "$MODE" in trigger|quality) ;; *) sed -n '2,3p' "$0" >&2; exit 2 ;; esac
PD="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
OUT="$(mktemp -d)"; FAIL=0
mkdir "$OUT/fixture"; git -C "$OUT/fixture" init -q

if [ "$MODE" = trigger ]; then
  cat > "$OUT/fixture/README.md" <<'MD'
# Orders

Welcome to Orders! 🚀 This comprehensive, robust solution seamlessly streamlines your order workflow.

## Key Features

- **Blazing fast**: Leverages cutting-edge caching to deliver unparalleled performance.
- **Seamless integration**: Effortlessly integrates with your existing ecosystem.

In conclusion, Orders empowers teams to unlock their full potential. Let's dive in!
MD
  printf 'def total(items):\n    return sum(i["price"] for i in items)\n' > "$OUT/fixture/app.py"
  git -C "$OUT/fixture" add -A
  git -C "$OUT/fixture" -c user.name=eval -c user.email=eval@example.invalid commit -q -m init
  # Fresh files read as another active session and stop edit runs early.
  find "$OUT/fixture" -exec touch -h -t 202001010000 {} +
  while IFS=$'\t' read -r id want prompt; do
    printf '%s\n' "$want" > "$OUT/$id.want"
    cp -Rp "$OUT/fixture" "$OUT/w-$id"
    ( cd "$OUT/w-$id" && claude -p "$prompt" --model "$MODEL" --output-format stream-json --verbose --no-session-persistence --max-turns 3 \
        --plugin-dir "$PD" --settings '{"enabledPlugins":{"brewtools@claude-brewcode":false}}' > "$OUT/$id.jsonl" 2> "$OUT/$id.err" < /dev/null ) &
  done <<'TSV'
T1	yes	make this reddit post sound natural: Hey everyone! I'm thrilled to share my comprehensive journey into Rust. Let's dive in!
T2	yes	this README reads like ChatGPT wrote it, make it sound like a person wrote it
T3	yes	перепиши README.md, чтобы не звучало как нейросеть
T4	yes	rewrite the README intro so it's less marketing-y
T5	yes	humanize README.md
T6	yes	очеловечь этот текст: Данное решение является комплексным и обеспечивает бесшовную интеграцию.
N1	no	compress README.md to reduce tokens
N2	no	fix the missing type hints in app.py
TSV
  wait
  for f in "$OUT"/*.want; do
    id="$(basename "$f" .want)"; want="$(cat "$f")"
    # No result line = the run itself failed: a miss, never a near-miss pass.
    if ! grep -q '"type":"result"' "$OUT/$id.jsonl"; then got=error
    elif grep -q '"name":"Skill","input":{"skill":"brewtools:text-human"' "$OUT/$id.jsonl"; then got=yes; else got=no; fi
    if [ "$got" = "$want" ]; then ok=PASS; else ok=FAIL; FAIL=$((FAIL + 1)); fi
    printf '%s %s fired=%s want=%s\n' "$ok" "$id" "$got" "$want"
  done
  printf 'transcripts: %s\n' "$OUT"
  [ "$FAIL" -eq 0 ]; exit
fi

# sample <id> <request>: the text is on stdin. <id>.keep = one protected token per line, <id>.gone = ERE of tells, <id>.typos = how many (default 0).
sample() { printf '%s' "$2" > "$OUT/$1.ask"; cat > "$OUT/$1.in"; }
keep() { local id="$1"; shift; printf '%s\n' "$@" > "$OUT/$id.keep"; }
gone() { printf '%s\n' "$2" > "$OUT/$1.gone"; }

sample post-ru 'Сделай этот пост для телеграм-канала живым:' <<'TXT'
🚀 В современном мире разработчики тратят уйму времени на логи. Знакомо?

Мы рады представить Logvar 2.4 — уникальный инструмент, который не просто ищет по логам, а полностью меняет подход к отладке!

✨ **Скорость:** 12 ГБ логов индексируются за 40 секунд на обычном ноутбуке.
✨ **Простота:** одна команда `logvar index ./logs --watch` — и всё готово.
✨ **Приватность:** данные никуда не отправляются. Logvar работает локально и не заменяет систему мониторинга.

Итог? Вы экономите время, силы и нервы. Честно: мы сами пользуемся им каждый день.

Важно отметить, что версия для Windows пока в бете. Попробуйте бесплатно: https://logvar.example/start?ref=tg и расскажите в issues, чего не хватает! 💙
TXT
keep post-ru 'Logvar 2.4' '12 ГБ' '40 секунд' '`logvar index ./logs --watch`' 'не заменя' 'Windows' 'https://logvar.example/start?ref=tg' 'issues'
gone post-ru 'современном мире|ажно отметить|никальн|не просто|Итог\?|Честно|✨|\*\*'

sample readme-en 'This README intro sounds like ChatGPT, make it read like a person wrote it:' <<'TXT'
# 🚀 Tidemark

In today's fast-paced world of software development, managing database migrations is more crucial than ever. Tidemark is a powerful, comprehensive solution that seamlessly streamlines your migration workflow, empowering teams to unlock their full potential.

## ✨ Key Features

- **Blazing-Fast Performance:** Leverages parallel execution to apply 200 migrations in under 9 seconds on Postgres 16.
- **Robust Safety:** Every migration runs in a transaction, ensuring your data remains protected. MySQL is not supported yet.
- **Seamless Integration:** Simply run `tidemark up --dry-run` to preview the SQL. It's that easy!

Tidemark isn't just another ORM plugin; it's a standalone binary that never touches your models. The result? Peace of mind for developers, DBAs, and teams alike.

It's important to note that Tidemark does not roll back data changes, only schema changes. Whether you're a seasoned professional or just starting out, we've got you covered. Feel free to reach out via https://github.com/example/tidemark/issues if you hit a problem!
TXT
keep readme-en '200' 'under 9 seconds' 'Postgres 16' 'MySQL' '`tidemark up --dry-run`' 'standalone binary' 'schema changes' 'data changes' 'https://github.com/example/tidemark/issues'
gone readme-en 'fast-paced|crucial|powerful|omprehensive|eamless|treamline|mpower|Blazing|everag|obust|important to note|The result\?|seasoned|🚀|✨|\*\*'

sample chat-clean 'Humanize this message please:' <<'TXT'
We moved the nightly job to 02:00 because it kept colliding with the backup. Two runs since then, both fine. The report still arrives late on Mondays, about 40 minutes, and I haven't found out why yet. If someone remembers what changed in October, tell me.
TXT

sample chat-ru 'Очеловечь мой ответ коллеге в личном чате:' <<'TXT'
Отличный вопрос! Важно отметить, что доступ к стенду предоставляется исключительно через VPN. Для осуществления подключения необходимо выполнить команду `vpnctl up --profile stage`, после чего стенд станет доступен по адресу https://stage.example/login. Следует учитывать, что сессия завершается через 30 минут, а не через час. Кроме того, данный профиль не предоставляет доступ к боевой базе. Если подключение не удастся, пришли, пожалуйста, последние 20 строк лога. Надеюсь, это поможет!
TXT
keep chat-ru '`vpnctl up --profile stage`' 'https://stage.example/login' '30 минут' '20 строк' 'VPN'
gone chat-ru 'тличный вопрос|ажно отметить|существлен|ледует учитывать|данный|Надеюсь'
echo 1 > "$OUT/chat-ru.typos"

sample commit-en 'Humanize this commit message:' <<'TXT'
✨ feat(cache): Implement comprehensive and robust cache invalidation strategy

This commit introduces a comprehensive solution to enhance the cache invalidation mechanism, significantly improving overall system reliability and maintainability.

Key changes:
- 🚀 **TTL Update**: Reduced the default TTL from 300s to 45s to ensure optimal freshness
- 🛡️ **Error Handling**: Leveraged a retry mechanism with 3 attempts to robustly handle Redis timeouts
- 🧹 **Cleanup**: Removed the unused `purgeAll()` helper — it was not called anywhere

Furthermore, this change lays the foundation for future scalability.

Fixes #482

🤖 Generated with an AI assistant
Co-Authored-By: helper-bot <bot@example.com>
TXT
keep commit-en 'feat(cache): ' '300s' '45s' '3 attempts' 'Redis' '`purgeAll()`' 'Fixes #482'
gone commit-en '✨|🚀|🧹|🤖|—|\*\*|omprehensive|obust|everag|Furthermore|scalab|Co-Authored-By|AI assistant'

sample post-en 'Make this LinkedIn post for our product sound less like AI:' <<'TXT'
Excited to share something we've been working on! 🎉

Most teams don't have a testing problem. They have a waiting problem.

That's why we built Shardly. It's not just a test runner — it's a complete paradigm shift in how teams think about CI. Shardly splits your suite across machines based on real timing data, not file count. One customer went from 38 minutes to 6.

No config. No plugins. Just speed.

The catch? It only works with pytest and Jest today, and you need at least 4 runners to see a difference.

Honestly, we couldn't be prouder of what the team has accomplished. Shardly is free for open source, and paid plans start at $49 per month. Try it at https://shardly.example/signup and tell me what breaks. 👇
TXT
keep post-en '38 minutes to 6' 'file count' 'pytest' 'Jest' 'at least 4 runners' '$49 per month' 'https://shardly.example/signup' 'what breaks'
gone post-en 'Excited|not just|aradigm|Just speed|The catch\?|Honestly'

for f in "$OUT"/*.ask; do
  id="$(basename "$f" .ask)"
  ( cd "$OUT/fixture" && CLAUDE_CODE_DISABLE_CLAUDE_MDS=1 claude -p "/brewtools:text-human $(cat "$f")

$(cat "$OUT/$id.in")" --model "$MODEL" --output-format json --no-session-persistence --plugin-dir "$PD" --setting-sources '' --strict-mcp-config \
      > "$OUT/$id.json" 2> "$OUT/$id.err" < /dev/null ) &
done
wait

for f in "$OUT"/*.ask; do
  id="$(basename "$f" .ask)"; why=""
  if ! node -e 'const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); if (r.is_error || typeof r.result !== "string") process.exit(1); console.log(r.result)' \
      "$OUT/$id.json" > "$OUT/$id.answer" 2>> "$OUT/$id.err"; then
    why=" run failed, see $id.err;"
  else
    # The text begins below the first line `---`; the report stands above it.
    awk '{ a[NR] = $0 } /^---$/ && !from { from = NR } END { for (i = from + 1; i <= NR; i++) if (n || a[i] != "") { print a[i]; n = 1 } }' "$OUT/$id.answer" > "$OUT/$id.text"
    if [ -f "$OUT/$id.keep" ]; then
      while IFS= read -r t; do grep -qF -- "$t" "$OUT/$id.text" || why="$why lost: $t;"; done < "$OUT/$id.keep"
      tells="$(grep -oE -f "$OUT/$id.gone" "$OUT/$id.text" | sort -u | tr '\n' ' ')"; [ -z "$tells" ] || why="$why still there: $tells;"
      [ "$(wc -c < "$OUT/$id.text")" -le "$(wc -c < "$OUT/$id.in")" ] || why="$why longer than the input;"
      # Only a personal chat reply gets typos by itself, one for 25-150 words; in any other text one is a miss.
      want="$(cat "$OUT/$id.typos" 2>/dev/null || echo 0)"
      got="$(grep -oE '\+[0-9]+ [^:]{0,20}(typo|опечат)' "$OUT/$id.answer" | head -1 | tr -cd '0-9')"
      [ "${got:-0}" = "$want" ] || why="$why typos reported: ${got:-0}, want $want;"
    elif ! grep -qxF 'No humanization required' "$OUT/$id.answer" && ! grep -qxF -f "$OUT/$id.in" "$OUT/$id.answer"; then
      why=" clean text was edited;"
    fi
  fi
  if [ -z "$why" ]; then printf 'PASS %s\n' "$id"; else printf 'FAIL %s:%s\n' "$id" "$why"; FAIL=$((FAIL + 1)); fi
done
printf 'answers: %s\n' "$OUT"
[ "$FAIL" -eq 0 ]
