#!/usr/bin/env bash
# trigger-eval.sh [plugin-dir] - opt-in paid trigger eval (not in run.sh): 6 should-fire + 2 near-miss prompts, rc 1 on a miss.
set -uo pipefail
PD="$(cd "${1:-$(dirname "${BASH_SOURCE[0]}")/../../..}" && pwd)"
OUT="$(mktemp -d)"
FIX="$OUT/fixture"
mkdir -p "$FIX"
cat > "$FIX/README.md" <<'EOF'
# Orders

Welcome to Orders! 🚀 This comprehensive, robust solution seamlessly streamlines your order workflow.

## Key Features

- **Blazing fast**: Leverages cutting-edge caching to deliver unparalleled performance.
- **Seamless integration**: Effortlessly integrates with your existing ecosystem.

In conclusion, Orders empowers teams to unlock their full potential. Let's dive in!
EOF
printf 'def total(items):\n    return sum(i["price"] for i in items)\n' > "$FIX/app.py"
git -C "$FIX" init -q && git -C "$FIX" add -A && git -C "$FIX" -c user.name=eval -c user.email=eval@example.invalid commit -q -m init
# Backdated mtimes: fresh files read as another active session and stop edit runs early.
find "$FIX" -exec touch -h -t 202001010000 {} +

CASES="$OUT/cases.tsv"
cat > "$CASES" <<'EOF'
T1	fire	make this reddit post sound natural: Hey everyone! I'm thrilled to share my comprehensive journey into Rust. Let's dive in!
T2	fire	this README reads like ChatGPT wrote it, make it sound like a person wrote it
T3	fire	перепиши README.md, чтобы не звучало как нейросеть
T4	fire	rewrite the README intro so it's less marketing-y
T5	fire	humanize README.md
T6	fire	очеловечь этот текст: Данное решение является комплексным и обеспечивает бесшовную интеграцию.
N1	skip	compress README.md to reduce tokens
N2	skip	fix the missing type hints in app.py
EOF

while IFS=$'\t' read -r id want prompt; do
  w="$OUT/w-$id"
  cp -Rp "$FIX" "$w"
  ( cd "$w" && claude -p "$prompt" --output-format stream-json --verbose --no-session-persistence --max-turns 3 \
      --plugin-dir "$PD" --settings '{"enabledPlugins":{"brewtools@claude-brewcode":false}}' \
      > "$OUT/$id.jsonl" 2> "$OUT/$id.err" < /dev/null ) &
done < "$CASES"
wait

FAIL=0
while IFS=$'\t' read -r id want prompt; do
  # No result line = the claude run itself failed: FAIL, never a near-miss pass.
  if ! grep -q '"type":"result"' "$OUT/$id.jsonl"; then fired=error
  elif grep -q '"name":"Skill","input":{"skill":"brewtools:text-human"' "$OUT/$id.jsonl"; then fired=yes; else fired=no; fi
  case "$want:$fired" in fire:yes|skip:no) ok=PASS ;; *) ok=FAIL; FAIL=$((FAIL + 1)) ;; esac
  printf '%s|%s|%s|%s\n' "$id" "$want" "$fired" "$ok"
done < "$CASES"
printf 'transcripts: %s\n' "$OUT"
[ "$FAIL" -eq 0 ]
