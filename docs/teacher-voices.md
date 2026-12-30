# Teacher speech and pronunciation

The textbook classroom generates answers on the server, validates references and factual support, saves the answer, then synthesizes that exact saved text. Both typed and microphone questions use this path. Direct Gemini Live/OpenAI Realtime answer generation is not used by the classroom.

| Teacher          | Subject                              | Gemini TTS voice | OpenAI TTS voice |
| ---------------- | ------------------------------------ | ---------------- | ---------------- |
| Ketan Mistry     | English                              | Puck             | echo             |
| Pooja Singh      | Science / Water Security             | Kore             | sage             |
| Priyanka Das     | Social Science / additional subjects | Aoede            | coral            |
| Aarav Srinivasan | Hindi                                | Orus             | ballad           |
| Dev Goel         | Mathematics                          | Charon           | ash              |
| Meera Deshmukh   | Marathi                              | Leda             | shimmer          |

Profiles live in `server/catalog.mjs`. Gemini uses `gemini-3.8-flash-lite-tts` by default, with delivery instructions supplied through speech metadata rather than embedded in spoken text. Voices stay the same across English/Hindi/Hinglish/Marathi. Indian accent and native Hindi/Marathi pronunciation are requested; perceived accent still needs listening evaluation. The model automatically detects language from the saved response. Marathi/Hindi use Devanagari in generated speech text.

The microphone uses browser recognition where available, otherwise records a short question until silence and transcribes it through the provider. Listening pauses while the teacher answers. Raise hand stops playback; pause disables microphone tracks; disconnect/navigation closes tracks and audio contexts. Play tutor audio replays the saved answer without generating a new explanation. Speech generation adds latency after retrieval and validation.

If cloud speech fails after a typed question, device read-aloud remains available. Device voice selection prefers the right language, Indian locale and known teacher gender, with available same-language/default voices as fallbacks. Browser voice identity depends on the installed voices. Playback errors remain visible and replayable.

Normal tests cover page evidence, saved-answer speech, voice ownership, six teacher profiles, microphone question persistence/cleanup, device voice fallback, delayed voice enumeration and real Web Audio output/mute/replay. Explicit checks consume provider quota:

```bash
npm run check:voice -- --tutor=dev --language=Hindi
npm run check:voice -- --tutor=dev --language=Marathi
npm run check:ai
```

The voice diagnostic generates speech, verifies nonempty audio and transcribes it through the actual provider. It does not evaluate perceived gender, pronunciation authenticity or the user's microphone hardware.
