#!/bin/sh
# check-draft.sh: checks a follow-up email draft against the academic-outreach rules.
#
# Usage:   sh check-draft.sh draft.txt        (or:  cat draft.txt | sh check-draft.sh)
# Format:  first line "Subject: ...", then a blank line, then the email body.
# Checks:  subject length, body word count, banned words, generic openers,
#          guilt or pressure phrasing, links, leftover placeholders, and a few warnings.
# Safety:  read-only. No network. Writes nothing. Prints a summary only.
# Exit:    0 = no FAIL lines, 1 = at least one FAIL, 2 = could not read the draft.
#
# Keep the banned-word list in sync with references/guardrails.md.

WORD_LIMIT=119
SUBJECT_LIMIT=60

fails=0
warns=0
pass() { printf 'PASS  %s\n' "$1"; }
fail() { printf 'FAIL  %s\n' "$1"; fails=$((fails + 1)); }
warn() { printf 'WARN  %s\n' "$1"; warns=$((warns + 1)); }

if [ -n "$1" ]; then
  [ -r "$1" ] || { echo "Cannot read file: $1" >&2; exit 2; }
  input=$(cat "$1")
else
  input=$(cat)
fi
[ -n "$input" ] || { echo "The draft is empty." >&2; exit 2; }

# Turn curly apostrophes into plain ones so phrase checks match either style.
input=$(printf '%s\n' "$input" | sed "s/’/'/g")

first_line=$(printf '%s\n' "$input" | sed -n '1p')
has_subject=0
case "$first_line" in
  [Ss][Uu][Bb][Jj][Ee][Cc][Tt]:*)
    has_subject=1
    subject=$(printf '%s' "$first_line" | sed -E 's/^[Ss][Uu][Bb][Jj][Ee][Cc][Tt]:[[:space:]]*//')
    body=$(printf '%s\n' "$input" | sed '1d')
    ;;
  *)
    subject=""
    body="$input"
    fail "The first line must be 'Subject: ...', then a blank line, then the email."
    ;;
esac

# Subject: present, one line, 60 characters or fewer.
if [ "$has_subject" -eq 1 ]; then
  if [ -z "$subject" ]; then
    fail "The subject line is empty."
  else
    n=$(printf '%s' "$subject" | wc -m | tr -d ' ')
    if [ "$n" -le "$SUBJECT_LIMIT" ]; then
      pass "Subject is $n characters (limit $SUBJECT_LIMIT)."
    else
      fail "Subject is $n characters (limit $SUBJECT_LIMIT)."
    fi
  fi
fi

# Body word count: split on whitespace, greeting and sign-off included, subject excluded.
words=$(printf '%s\n' "$body" | wc -w | tr -d ' ')
if [ "$words" -eq 0 ]; then
  fail "The email body is empty."
elif [ "$words" -le "$WORD_LIMIT" ]; then
  pass "Body is $words words (limit $WORD_LIMIT)."
else
  fail "Body is $words words (limit $WORD_LIMIT). Cut at least $((words - WORD_LIMIT))."
fi

text=$(printf '%s\n%s\n' "$subject" "$body")

# check <fail|warn> <label> <pattern> [w]   (pass w to match whole words only)
check() {
  flags="-Eio"
  [ "$4" = "w" ] && flags="-Eiow"
  hits=$(printf '%s\n' "$text" | grep $flags "$3" | tr 'A-Z' 'a-z' | sort -u | sed 's/^/"/; s/$/"/' | tr '\n' ' ')
  if [ -n "$hits" ]; then
    if [ "$1" = "fail" ]; then fail "$2: $hits"; else warn "$2: $hits"; fi
  else
    pass "$2: none found."
  fi
}

check fail "Banned words (guardrails)" '(KOL|key opinion leader|HCP|pharma|medical affairs|medical|clinical|patients?|MSL|expert network)' w
check fail "Generic openers" "just checking in|check(ing)?[ -]in|touching base|touch base|circling back|circle back|hope (this|that)( email| message| note)? (finds|reaches) you|hope you('re| are)( all)?( doing| keeping)? ?(very |so |really )?(well|good|great|fine)|hope (everything|all|things)( is| are)?( going)? ?(well|ok|okay|good|great|fine)|hope [^.!?]{1,40} (is|are) (treating|going|doing)( you)? ?well|hope [^.!?]{1,40}going well|wanted to reach out|(i am|i'm) reaching out|picking your brain|pick your brain|quick question|bumping this|at your earliest convenience|stay(ing)? (connected|in touch|in contact)|keep(ing)? in touch" w
check fail "Guilt or pressure phrasing" "following up on my (last|previous|earlier)|per my last|sorry (for|about) the (delay|silence|gap|radio silence)|radio silence|sorry to bother|haven't heard back|have not heard back|not heard back|never (replied|responded)|didn't (reply|respond)|know (that )?you('re| are) (very |so |super |really )?busy|long time no|it('s| has| is) been (a while|too long|ages)|it('s| has| is) been (almost |over |about |nearly )?([0-9]+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|several|many|a few) (day|week|month|year)s?"
check fail "Links" 'https?://|www\.'
check fail "Placeholders or markup left in" '[][{}<>]'
check warn "Filler to cut" "hope (this|it)( is| will be|'s)? (useful|helpful)|hope this helps|let me know if you have any questions|feel free to reach out"
check warn "Attachment claims (only if the user really attached something)" 'attached|attachment|enclosed'

if [ "$has_subject" -eq 1 ]; then
  if printf '%s\n' "$subject" | grep -Eiq '^(quick question|hello|hi|hey|follow.?up|following up|checking in|touching base|reconnecting|catching up)[[:space:]]*[.!?]*$'; then
    warn "The subject is generic. Name the specific thing instead."
  fi
fi

q=$(printf '%s' "$body" | tr -cd '?' | wc -c | tr -d ' ')
[ "$q" -gt 1 ] && warn "$q question marks. Check there is only one ask."
b=$(printf '%s' "$body" | tr -cd '!' | wc -c | tr -d ' ')
[ "$b" -gt 1 ] && warn "$b exclamation marks. One at most."

if [ "$fails" -gt 0 ]; then
  printf 'RESULT: FAIL (%s failure(s), %s warning(s))\n' "$fails" "$warns"
  exit 1
fi
printf 'RESULT: PASS (%s warning(s))\n' "$warns"
exit 0
