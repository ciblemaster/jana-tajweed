# Voice corrections: three fixes (short design)

**Why:** "Your corrections" was only tested with made-up results. Run on real audio (Al-Ikhlas through `serve.py`:
the sheikh, an Arabic computer voice, a skipped word, half a verse, silence, noise), a clear reading comes back all
green and a skipped word is caught, but two things go wrong for a child, and the check cannot be repeated later.

**Goals**
1. When nothing was heard (every word of the verse "say again": silence, noise, the phone far away), the child sees one
   friendly line, "I couldn't hear you", not a list of every word. The grown-up sees "not heard" for that verse.
2. "Practise this verse" from the corrections always stops after that verse for the child's turn, even with "My turn"
   switched off, then comes back to the corrections.
3. A real-audio test in the repo, run only when the speech service is up, so scoring changes can be checked again.

**Non-goals:** detecting a wrong verse; judging letter sounds; changing the CLEAR/UNSURE thresholds.

**Approaches** (picked: A, user approved the plan)
- A. A new tip kind `unheard` from `judgeRecitation` when every word is "again"; screens show it. One rule in one place.
- B. Decide "unheard" in each screen from the word states. Repeats the rule in three places.
- C. Ask the speech service for loudness. More accurate for noise, but a server change for the same result.

**Builder's calls:** `unheard` needs at least one word; its `fixes` are empty; a check kept before this change still works.
