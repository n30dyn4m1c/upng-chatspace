# User Onboarding & Outreach Playbook

Goal: get UPNG students and staff into the chatspace and keep them coming
back. The two selling points every piece of outreach should repeat:

1. **It's live** — what's happening is happening *right now*, and it's gone in
   30 minutes. If you're not there, you missed it (FOMO).
2. **It's truly anonymous** — a fresh random identity every login, no names,
   no profiles, no history. Say what you actually think.

The one-line pitch:
> "Campus is talking right now. Nobody knows who's who. In 30 minutes it's
> gone forever. — chat.upng.ac.pg" *(or the .web.app URL)*

## Phase 1 — Seed (week 1)

Empty live chat is dead chat. Never send people to a silent room.

- Recruit 5–10 seeders (friends, class reps, a couple of staff) who commit to
  posting during two fixed daily windows (e.g. 12–1pm and 7–9pm).
- Announce **chat hours**, not the app: "UPNG Chatspace is LIVE every day
  12–1pm." Concentrating users into windows manufactures the crowd that makes
  live chat feel alive. Widen the windows as traffic grows.
- Seeders run one `/poll` per window on something campus-spicy but safe
  ("Should the library open 24hrs during exams? /vote yes|no").

## Phase 2 — Physical campus push (weeks 1–3)

Posters beat social media for a campus product:

- **QR-code posters** in dorms, mess, library, lecture halls, noticeboards.
  Copy ideas (match the terminal aesthetic — green text on black):
  - "ANONYMOUS. LIVE. GONE IN 30 MINUTES."
  - "SAY WHAT YOU REALLY THINK. NOBODY KNOWS IT'S YOU."
  - "WHAT IS CAMPUS SAYING RIGHT NOW?"
- Table tents in the mess during launch week.
- Chalk/whiteboard "mystery" teasers before revealing what it is — curiosity
  drives first visits.

## Phase 3 — Digital channels (ongoing)

- Class/department WhatsApp groups: personal forwards from seeders, not
  official blasts ("this anonymous UPNG chat is actually going off right now
  — [link]"). WhatsApp is where students already are; position Chatspace as
  the place for what you *can't* say on WhatsApp.
- Student union / SRC socials: a 15-second screen-recording of a live scroll
  (handles are anonymous, so screenshots are safe content by design).
- Staff email: one short note via department admins — emphasize staff can
  participate anonymously too, and that access is restricted to verified
  UPNG accounts (safety story matters to staff).

## Phase 4 — Event-driven spikes

Live products grow on moments. Tie chat windows to:

- Exam-results release days, registration chaos days
- Uni sports fixtures (live commentary channel)
- Campus events, guest lectures, elections (live `/poll` the outcome)
- "AMA hours" — a lecturer or SRC rep answers questions anonymously

Announce each spike in advance in WhatsApp groups + one poster.

## Retention mechanics already built in

- Fresh identity each login → returning is a game ("who am I today?")
- 30-minute self-destruct → checking in often is the only way to know
- `/poll` → gives seeders a one-command way to restart a dead room
- `/suggest` → tell users their ideas land somewhere; ship one visibly

## Measuring (all free)

- Firebase Authentication → user count = unique verified people
- Firestore usage graphs → daily message volume trend
- `suggestions` collection → qualitative feedback
- Weekly: post the stats *into the chat* ("412 signals yesterday") — social
  proof inside the product

## Ground rules to publish (one poster / pinned poll)

Anonymous ≠ consequence-free. Publish three lines everywhere:

1. Anonymous to each other, not to abuse — flooding gets you banned.
2. `/report @Handle` anything targeting an individual.
3. Access requires a real UPNG account; serious misuse can be escalated.

This protects the product with the university administration — have this
conversation with student services *before* scale, not after an incident.
