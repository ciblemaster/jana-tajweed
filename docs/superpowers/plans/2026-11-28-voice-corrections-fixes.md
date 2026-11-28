# Voice corrections fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A friendly "couldn't hear you" instead of a wall of mistakes, a practise button that stops after its verse, and a repeatable real-audio test.

**Architecture:** `judgeRecitation` (`src/core/tajweed/feedback.ts`) gains a tip `{ kind: 'unheard' }`; `VerseCheck.tip` and the screens that show tips handle it. The practise stop becomes a small pure function used by `Tajweed.tsx`'s `onTick`. The real-audio test is a vitest file skipped unless `SPEECH_URL` is set.

**Tech Stack:** React 18, TypeScript, vitest, ffmpeg, `scripts/tajweed/serve.py`.

**Spec:** `docs/superpowers/specs/2026-11-28-voice-corrections-fixes-design.md`

## Global Constraints
- Texts in `APP_TEXT` carry en, ar, fr (others fall back to English).
- Nothing about a recording is kept beyond what is kept today.
- Commit and push after each task (user preference).

## Review Focus
- A one-word verse said quietly: `unheard`, not a "say again" tip. (Task 1 test: single-word verse all null/low.)
- A verse where some letters were heard but every word scored below UNSURE: still `unheard`. (Task 1 test.)
- A check saved before this change (no `unheard` kind) still renders. (Covered: `fixesOf` unchanged for old kinds.)
- Corrections where every checked verse was unheard must not say "Every word was clear". (Task 1: `Corrections` shows unheard verses.)
- Practise with "My turn" on behaves as before. (Task 2 test.)

---

### Task 1: "I couldn't hear you"

**Files:** Modify `src/core/tajweed/feedback.ts`, `src/parents/requests.ts`, `src/tajweed/VoiceCheck.tsx`, `src/tajweed/Corrections.tsx`, `src/parents/KidRecordings.tsx`, `src/core/appTexts.ts`. Test: `test/feedback.test.ts`, `test/requests.test.ts`.

**Interfaces:** Produces `Tip = … | { kind: 'unheard' }`; `VerseCheck.tip` gains `{ kind: 'unheard' }`; `wordsToWorkOn` items gain `unheard?: true`; texts `A.tipUnheard`, `A.notHeard`.

- [ ] Test: silence (all null heard) and all-low scores give `tip: { kind: 'unheard' }`, `fixes: []`; a one-word verse likewise; one clear word among "again" words keeps the `say` tip.
- [ ] Test: `wordsToWorkOn` returns `{ ayah, words: [], unheard: true }` for an unheard check.
- [ ] Run, see them fail; implement; run, see them pass.
- [ ] UI: `VoiceResultView` and `Corrections` show `A.tipUnheard` plus the practise button for unheard verses; `fixesNone` only when no verse has fixes or is unheard. Grown-ups' list shows `A.notHeard`.
- [ ] `npm test && npm run typecheck`; commit; push.

### Task 2: Practise stops after its verse

**Files:** Create `src/tajweed/turns.ts`; modify `src/tajweed/Tajweed.tsx` (`onTick`). Test: `test/turns.test.ts`.

**Interfaces:** `turnDue(myTurn: boolean, practising: number | null, ayah: number): boolean`.

- [ ] Test: `turnDue(true, null, 2)` true; `turnDue(false, null, 2)` false; `turnDue(false, 2, 2)` true; `turnDue(false, 1, 2)` false.
- [ ] Fail, implement, pass; use it in `onTick` in place of `myTurnOn.current`.
- [ ] Check in the browser (mocked voice routes) that practise with My turn off stops after the verse and shows the corrections again.
- [ ] `npm test && npm run typecheck`; commit; push.

### Task 3: Real-audio test

**Files:** Create `test/voice-real.test.ts`; README note.

- [ ] Skipped unless `SPEECH_URL`. Downloads Al-Ikhlas once into the OS temp folder, cuts each verse with ffmpeg; makes silence; makes verse 1 with word 2 cut out.
- [ ] Asserts: the sheikh's verses all `good`; the cut word is `again`; silence is `unheard`.
- [ ] Run with the service up; `npm test` without it still passes (test skipped); commit; push.
