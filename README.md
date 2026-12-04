# Jana Tajweed

A kids app (ages 4 to 12) to learn tajweed and improve Quran recitation. Every letter lights up in its rule's colour as
the sheikh says it, then the child takes their turn.

What works today (Phase 1, the kids MVP):

- **Child profiles**: up to 5 children on a device, each with an animal and an age band (4 to 6, 7 to 9, 10 to 12).
- **Rule Garden**: levels for stretching sounds (madd), the lam of Al, and bouncing letters (qalqalah). Each level has
  five steps: meet it, hear it, spot it (a game), say it (record a word), and a challenge that opens the next level.
- **Surah journey**: 38 surahs where each letter lights up in its rule's colour as the sheikh says it. After each
  verse the child takes a turn, can record it, and compares their voice with the sheikh's.
- **Installable and offline**: the app and all surah data work without internet; the recitations still stream.

## What is here

| Path | What it is |
| --- | --- |
| `src/tajweed/` | The surah path (`Map.tsx`), the letter-by-letter player (`Tajweed.tsx`), rule cards, stars and awards (`progress.ts`, kept on the device) |
| `src/tajweed/surah-data/` | 38 surahs (Al-Fatihah and Juz Amma): letters, tajweed rule per letter, timings, Sheikh Al-Minshawi's kids-repeat recording |
| `src/core/tajweed/` | Types, the 15 rules, the timeline builder |
| `src/core/texts.ts` | Texts in 8 languages (en, ar, fr, id, ur, bn, tr, ms) |
| `src/core/lang.ts` | Language choice (`?lang=`, then the last choice, then the browser), RTL for Arabic and Urdu |
| `src/garden/` | Rule Garden levels (`levels.ts`), example words and game questions (`examples.ts`), the lesson screen (`Lesson.tsx`) |
| `src/profiles/` | Child profiles kept on the device, the "Who is learning today?" screen |
| `src/core/fonts.ts` | The mushaf face (`public/fonts/UthmanicHafs.woff2`) and Lalezar for headings |
| `scripts/tajweed/` | Data pipeline: rules from the Quran.com tajweed text (`letters.py`), letter timing with Meta's MMS aligner (`align.py`), JSON output (`dataset.py`) |

## Run

```sh
npm install
npm run dev        # http://localhost:5173, add ?surah=114 to open a surah, ?lang=ar for Arabic
npm test           # timeline and Rule Garden tests
npm run build      # type check + production build in dist/
```

Audio streams from download.quranicaudio.com. Check its terms before a public release, or host the files.

## Web: quranvideomaker.com/janatajweed

`BASE_PATH=/janatajweed npm run build` builds the app to be served under that path (fonts, icons, the install
manifest, the service worker and `/api` calls all follow it). `deploy/deploy.sh` does that and copies `dist/` to
`/var/www/janatajweed` on the quranvideomaker.com server; Apache serves the folder with the lines in
`deploy/apache-janatajweed.conf` (added once).

The accounts server and the voice checker run on the same machine, behind `https://quranvideomaker.com/janatajweed/api/`:

```sh
deploy/deploy-server.sh     # uploads server/ and scripts/tajweed to /opt/janatajweed, then runs deploy/server/setup.sh there
```

`setup.sh` makes, once, a `janatajweed` system user, its own Postgres user and database, and `/opt/janatajweed/server/.env`
(database password and session secret, made on the server and never copied anywhere). It installs the server's
packages, a Python venv with CPU torch and its own ffmpeg, fetches the aligner model (1.2 GB), and starts two systemd
services: `janatajweed-api` (Node, `127.0.0.1:8787`) and `janatajweed-voice` (`127.0.0.1:8790`, at most 4 CPUs and
4 GB so Quran Video Maker's renders keep the rest). Logs: `journalctl -u janatajweed-api -u janatajweed-voice`.
The Apache lines for `/janatajweed/api/` are in `deploy/apache-janatajweed.conf`; `deploy/server/apache-api.sh` adds them
once (backup, configtest, graceful reload, the backup put back if the test fails).

## Server: accounts and sync (optional)

The app works fully on one device without any server. A grown-up can create an account on the grown-ups' page
to keep their children's progress on every phone and tablet. The server in `server/` is Node + Express + Postgres.

```sh
cd server
npm install
cp .env.example .env        # set DATABASE_URL and SESSION_SECRET
export $(cat .env | xargs)
npm run dev                 # creates its tables on start, listens on :8787
```

Then run `npm run dev` at the root as usual: Vite sends `/api` calls to the server. In production, run
`npm run build` at the root and `NODE_ENV=production npm start` in `server/`: the server hands out the built
app too, so the sign-in cookie stays on one site.

What it keeps: the grown-up's email and a scrypt password hash, and for each child (at most five) a first name,
animal, age group and game progress. Voice recordings never leave the device. Deleting the account deletes all of it.
A removed child keeps only their id, so other devices remove them too.

Sync runs when the app opens and when it goes to the background. Progress from both sides is merged
(`mergeProgress` in `src/tajweed/progress.ts`), so nothing won on either device is lost.

Server tests need a throwaway Postgres database:

```sh
cd server && TEST_DATABASE_URL=postgres://localhost/jana_test npm test
```

## Voice feedback (trial, optional)

With a grown-up's account, voice feedback can be turned on per device on the grown-ups' page. After a child recites a
verse with "Record me" on, "Check my reading" sends that one take to the server, which passes it to the speech service
and keeps nothing. Each word then shows green (clear), orange (almost, or a long sound held too short) or grey
(say it again), with one tip. With voice feedback on, every verse the child records is checked as they go, and when
the surah ends the child sees "Your corrections": each verse with something to fix, the words to say again or sounds
to hold longer, a button to hear the sheikh say that word, and one to practise the verse again
(`src/tajweed/Corrections.tsx`). Scoring is in `src/core/tajweed/feedback.ts`.

The speech service is `scripts/tajweed/serve.py` (Meta's MMS aligner, the same as `align.py`):

```sh
uv venv --python 3.11 .venv && uv pip install --python .venv/bin/python torch==2.5.1 torchaudio==2.5.1 numpy
.venv/bin/python scripts/tajweed/serve.py      # 127.0.0.1:8790, downloads the 1.2 GB model on first start; needs ffmpeg
```

Then start the server with `SPEECH_URL=http://127.0.0.1:8790`. It is a trial: per the plan, it should be checked
against a teacher on real children's recitations (8 verses in 10 agreeing) before it is shown to children widely.
`python3 -m unittest scripts/tajweed/test_sounds.py` tests how letters are said (no torch needed).
With the service running, `SPEECH_URL=http://127.0.0.1:8790 npx vitest run test/voice-real.test.ts` checks the scoring
on real audio: the sheikh's Al-Ikhlas is all clear, a word cut out of it is asked for, and silence is "I couldn't hear you".
Without `SPEECH_URL` it is skipped.

## Live recitation (trial)

"Recite alone" on a surah (`?surah=112&mode=recite`, shown when voice feedback is on): the child recites and the app
listens. Each word turns green as it is said right, red when another word was said, and is marked when it was skipped
or a long sound was cut short. With "Hide the words" it is a test of what the child knows by heart. Nothing is kept:
the microphone's sound goes to the server a phrase at a time and is forgotten.

- `src/tajweed/liveMic.ts` reads the microphone as 16 kHz samples; `src/core/tajweed/live.ts` cuts them into phrases
  at the child's pauses and settles each word; `src/core/tajweed/follow.ts` lines the words heard up with the text.
- Two listeners decide together, in `serve.py`: a Whisper model trained on the Quran
  (`tarteel-ai/whisper-base-ar-quran`, `POST /hear`) says which words it heard, and the MMS aligner then looks for the
  words it missed. A word is a mistake only when neither finds it.
- The speech service needs one more package: `uv pip install --python .venv/bin/python transformers==4.46.3`
  (the model, about 300 MB, is fetched on the first start). `GET /health` answers `"live": true` when it is there.
- `SPEECH_URL=http://127.0.0.1:8790 npx vitest run test/live-real.test.ts` runs it on the real recording of Al-Ikhlas.

It finds wrong and missing words, and long sounds held too short. It does not judge how a letter is pronounced.

## Phone and tablet apps (Capacitor)

`android/` and `ios/` hold the native shells around the same web app. To build them:

```sh
VITE_API_URL=https://quranvideomaker.com/janatajweed npm run app:sync   # build the web app and copy it into both shells
npm run app:android                                        # opens Android Studio: Run, or Build > Generate Signed Bundle
npm run app:ios                                            # opens Xcode (on a Mac, after `cd ios/App && pod install`)
```

Without `VITE_API_URL` the apps work fully on the device, without accounts or voice feedback. Calls to the server
go through Capacitor's native HTTP layer, so the sign-in cookie works inside the app. The microphone permission is
declared for both (Android `RECORD_AUDIO`, iOS `NSMicrophoneUsageDescription`). The service worker is only
registered on the web. Store icons and splash screens still need to be made from `public/icons/`
(for example with `npx @capacitor/assets generate`).
