#!/usr/bin/env bash
# Installs an APK on the running emulator and goes through a new user's first steps, with a screenshot of
# each: open, download the opening book, add the example opening. Fails if a step doesn't work.
set -euo pipefail
APK=$1
APP=com.openingforge.app
mkdir -p shots

screen() { timeout 30 adb exec-out uiautomator dump /dev/tty 2>/dev/null || true; }
shot() { adb exec-out screencap -p > "shots/$1.png"; }
fail() {
  echo "::error::$1"
  shot failed || true
  adb logcat -d -t 400 '*:E' > shots/errors.txt || true
  tail -60 shots/errors.txt || true
  exit 1
}
# wait_for <text> <seconds>: waits until the text is on screen.
wait_for() {
  local end=$((SECONDS + $2))
  while [ $SECONDS -lt $end ]; do
    if screen | grep -qiF "$1"; then echo "Saw: $1"; return; fi
    sleep 2
  done
  fail "Never saw: $1"
}
# tap <text>: taps the middle of the first element whose text or label contains it.
tap() {
  local at
  at=$(screen | python3 -c '
import re, sys
for node in re.findall(r"<node [^>]*>", sys.stdin.read()):
    label = " ".join(re.findall(r"(?:text|content-desc)=\"([^\"]*)\"", node))
    box = re.search(r"bounds=\"\[(\d+),(\d+)\]\[(\d+),(\d+)\]\"", node)
    if sys.argv[1] in label and box:
        a, b, c, d = map(int, box.groups())
        print((a + c) // 2, (b + d) // 2)
        break
' "$1")
  [ -n "$at" ] || fail "Nothing to tap: $1"
  # shellcheck disable=SC2086
  adb shell input tap $at
  echo "Tapped: $1"
}

timeout 180 adb wait-for-device || { echo '::error::The emulator never started'; cat emulator.log; exit 1; }
booted=
for _ in $(seq 120); do
  [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ] && booted=1 && break
  sleep 2
done
[ -n "$booted" ] || fail 'The emulator never finished starting'
adb install "$APK"
adb shell monkey -p "$APP" -c android.intent.category.LAUNCHER 1 > /dev/null

wait_for 'Download the opening book' 90
# A phone that has just started may not be online yet. Do as a person would, and tap Try again.
for _ in $(seq 24); do
  now=$(screen)
  if grep -qF 'Download (' <<< "$now"; then break; fi
  if grep -qF 'Try again' <<< "$now"; then tap 'Try again'; fi
  sleep 5
done
adb shell ping -c 1 -W 2 github.com 2>&1 | head -3 || true
shot 1-first-screen
tap 'Download ('
wait_for 'Try an example opening' 420
shot 2-book-downloaded
tap 'Try an example opening'
wait_for 'DUE TODAY' 30
shot 3-example-added
adb shell am start -a android.intent.action.VIEW -d 'openingforge://rep/w?all=1' "$APP" > /dev/null
wait_for 'Most played' 60
shot 4-board-and-book
adb shell am start -a android.intent.action.VIEW -d 'openingforge://mistakes' "$APP" > /dev/null
wait_for 'No mistakes found' 180
shot 5-stockfish
adb shell pidof "$APP" > /dev/null || fail 'The app closed itself'
echo 'All steps worked.'
