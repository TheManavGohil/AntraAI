# Reference analysis and implementation map

Reference: [app.yolearn.ai](https://app.yolearn.ai/). Inspection used the account access authorized in this conversation. Personal account details, OTPs, tokens, and raw authenticated browser dumps are omitted from this project.

## REA investigation

[morluto/rea](https://github.com/morluto/rea) was used through `rea-agents` CLI 7.2.0 in a temporary investigation directory outside the app. Commands covered browser-target discovery, web-bundle analysis, and bounded runtime inspection of the live classroom. REA is not an application runtime dependency.

Recorded bundle analysis observed/analyzed 58 scripts, parsed 57, and identified Next.js. Client-side clues included chapters, topics, quizzes, recaps, and tutor personas. Coverage was partial because of per-script deadlines and bounded alias analysis. Runtime capture covered the visible classroom and a short observation window.

Recorded bundle investigation identifier: `ev_3c03f368f298d3ab3916ef781568bb4e87f9a5227944e27f410fa3c32a12af88`. This document retains the sanitized investigation summary rather than temporary raw authenticated captures.

These observations establish browser-delivered behavior. They do not reveal the original backend source, complete API contract, database, AI provider/prompts, or billing rules. The local backend and AI provider choices are independent implementations.

## Observed flow

1. Email sign-in requests a six-digit OTP. The reference also exposes other sign-in options.
2. Board/class choices determine subjects and content. Class 12 required a stream; populated Class 9 content was used for detailed inspection.
3. Home presents tutor portraits, a question box, live-class launch, chapters, tools, books, and short learning content.
4. My Tutors presents subject tabs, a recommended lesson, chapter search/accordions, and learning actions.
5. Live class presents a pale dotted whiteboard, tutor portrait/captions, voice/text questions, interruption, pause, progress/history, and a drawer.
6. The drawer contains Notes, Conversation, and AI Tools. Notes have Remember, Confused, and Mistake categories; tools create revision resources.
7. Leaving prompts to retain progress. Activity and Library provide saved learning and generated material.

The inspected reference lesson covered coordinate geometry and the Cartesian plane. Audio advancement, board updates, pause, text input, drawer tabs, note categories, study-tool entry points, and leaving were observed. Reference microphone input was unavailable in the inspection environment; end-to-end microphone behavior and full paid-feature coverage were not verified.

## Implementation mapping

| Area             | Local implementation                                                                            | Limit                                                           |
| ---------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Authentication   | Expiring single-use OTPs, SMTP, sessions                                                        | Terminal delivery during local development; no Google/SMS       |
| Tutors           | Five tutor choices and teaching styles                                                          | Starter catalog reflects the inspected Class 9 flow             |
| Classroom        | AI turns, whiteboard/diagrams/checks, continuous WebRTC voice, interruption/pause/mute, history | Real inference/audio still needs configured-provider validation |
| Drawer           | Persistent notes, conversation, resource creation                                               | Notes grouped by topic title                                    |
| Resume/complete  | Saved boards/turns, activity, completion XP                                                     | Single-process SQLite deployment                                |
| Books            | Chapter guides plus supplied PDF reader and chapter text retrieval                              | Only supplied/registered books have full documents              |
| Practice         | Generated quizzes, server grading, saved results, timed rapid-fire UI                           | Timer is a study aid, not exam proctoring                       |
| Study tools      | All 16 inspected categories have creation/saving flows                                          | Visual/audio formats may use text cards or browser speech       |
| Library/activity | Account-owned saved records, XP/events/study-day counts                                         | Original account history is not imported                        |
| YoShorts         | Original readable concept cards, saving, follow-up classes                                      | Reference video feed is not included                            |

## Visual decisions and validation

The interface follows the aqua sidebar, rounded white application panel, portrait cards, Bricolage Grotesque typography, dotted classroom board, handwritten teaching content, floating tutor dock, and Notes/Conversation/AI Tools drawer. Navigation and class controls adapt to narrow screens.

API tests run real Express endpoints and SQLite operations. Browser tests run the built frontend with an isolated database and controlled AI responses. The voice test substitutes media transport and then verifies the real event handling, persistence APIs, response sequencing, control state, and microphone cleanup.

These browser checks establish integration behavior under controlled responses. Separate real Gemini checks now verify lesson/follow-up generation, a textbook-based quiz, ephemeral Live authentication, generated PCM audio/transcription, and a whiteboard tool call. They do not establish teaching accuracy, hardware microphone quality, SMTP deliverability, production load capacity, or complete reference parity.
