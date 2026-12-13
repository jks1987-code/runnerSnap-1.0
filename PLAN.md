# RunnerSnap 1.0 — Plan

A quick, one-button running log. Sister app to **IdeaSnap** and **FishCounter**:
same layout, same plain-file setup, same "snap it and go" feel.

---

## 1. Basics

| Decision      | Choice |
|---------------|--------|
| App type      | Static web app: plain HTML, CSS and JavaScript (no build tools, no frameworks) |
| Storage       | On the device only (browser `localStorage`), no accounts, no server |
| Units         | Miles (pace in minutes per mile) |
| Installable   | Yes: "Add to Home Screen" and works offline (`manifest.json` + `sw.js`, like IdeaSnap) |
| Logo          | `logo.png`: phone + running figure, matching the IdeaSnap logo |
| Theme color   | Same purple as IdeaSnap (`#6c63ff`) |
| Hosting       | GitHub Pages from this repo |

---

## 2. Screens (tabs)

```
┌──────────────────────────────┐
│          [ LOGO ]            │
│   Log   |  Calendar  |  History   │
└──────────────────────────────┘
```

### Log tab (main screen)

```
  This week: 14.2 mi   This month: 52.8 mi

         ┌──────────────┐
         │     🎤       │
         │ TAP & SAY    │
         │  YOUR RUN    │
         └──────────────┘
  "4 miles in 32 minutes, easy, road,
   felt great, had a banana an hour
   before, drank water"

  Recent runs
  ● Dec 12  4.0 mi  32:00  8:00/mi  Easy 😀
  ● Dec 10  6.2 mi  51:30  8:18/mi  Long 🙂
```

1. Tap the big button and speak.
2. The app fills in the **run sheet** (below) from what you said.
3. You check it, tap any chips you want to change, then tap **Save**.

If voice isn't available or doesn't catch the run, the same sheet opens empty
to fill in by hand. A small **"Log by hand"** link under the big button also
opens it directly.

### Run sheet (pops up after speaking, or when tapping a run to edit)

| Field | How you enter it | Required? |
|-------|------------------|-----------|
| Date | Pre-filled with today; tap to change | Yes |
| Distance (mi) | Number box | Reminder if missing; **Save anyway** allowed |
| Time | Number boxes (h : mm : ss) | Reminder if missing; **Save anyway** allowed |
| Pace | **Calculated automatically** (time ÷ distance) | — |
| Run type | Chips: Easy · Long · Tempo · Intervals · Race · Recovery | Optional |
| Surface | Chips: Road · Trail · Track · Treadmill | Optional |
| Effort / feel | One tap: 😫 😐 🙂 😀 🔥 (1–5) | Optional |
| Weather | Chips (pick several): Hot · Cold · Rain · Wind · Humid | Optional |
| Shoes | Free text, remembers what you typed before | Optional |
| Pain / sore spot | Toggle + short note (e.g. "left knee") | Optional |
| **Pre-run fuel: what** | Free text (e.g. "toast + coffee") | Optional |
| **Pre-run fuel: when** | Chips: <30 min · 1 hr · 2 hr · 3+ hr | Optional |
| **Hydration** | Chips: None · Water · Electrolytes | Optional |
| Notes | Free text | Optional |

Buttons: **Save** · Cancel · Delete (when editing).

### Calendar tab

```
   ◀  December 2026  ▶
  Mo  Tu  We  Th  Fr  Sa  Su
       1   2   3   4   5   6
   ●       ●       ●       ●
   7   8   9  10  11  12  13
       ●       ●       ●
```

- A **colored dot** on each day with a run, colored by run type
  (e.g. Easy = green, Long = blue, Tempo = orange, Intervals = purple,
  Race = red, Recovery = gray, no type = neutral).
- A small color key under the calendar.
- Tap a day to see that day's run(s); tap a run to open its sheet.
- Arrows to change months; "Today" button to jump back.

### History tab

- A list of all runs, newest first.
- Search box (searches notes, shoes, fuel text).
- Filter chips by run type, plus a date range.
- **Export CSV**: downloads all runs as a spreadsheet file (backup).
- **Import CSV**: loads runs back in from that file.
- Clear All (asks to confirm first).

---

## 3. Voice: how speech becomes a run

Uses the browser's built-in speech recognition (same as IdeaSnap).
The app looks for key words in what you said:

| You say | It fills in |
|---------|-------------|
| "4 miles", "4.5 mi", "four miles", "5k", "half marathon" | Distance (km converted to miles) |
| "32 minutes", "1 hour 5 minutes", "32:15", "1:52:40" | Time |
| "yesterday" | Date |
| "easy", "long", "tempo", "intervals", "race", "recovery" | Run type |
| "road", "trail", "track", "treadmill" | Surface |
| "felt great", "tired", "hard", "awful", "crushed it" | Effort / feel |
| "hot", "cold", "rain", "windy", "humid" | Weather |
| "had …", "ate …" | Pre-run fuel: what |
| "an hour before", "30 minutes before", "2 hours before" | Pre-run fuel: when |
| "drank water", "electrolytes", "no water" | Hydration |
| Everything you said | Saved word-for-word in **Notes** (you can edit it before saving) |

Nothing is saved until you tap **Save**, so a mis-heard number can be fixed first.

---

## 4. Totals (top of Log tab)

- **This week**: total miles (week starts Monday).
- **This month**: total miles.

---

## 5. Files

```
runnersnap-1.0/
├── index.html      the page layout (tabs, button, sheet, calendar)
├── styles.css      colors, sizes, layout
├── parser.js       turns what you said into run fields
├── app.js          everything else (saving, totals, calendar, history, CSV)
├── logo.png        logo + home-screen icon (logo.svg = editable version)
├── logo-header.png cropped logo for the top of the app
├── manifest.json   lets it install to the home screen
├── sw.js           lets it work offline
├── README.md       how to use and publish
└── PLAN.md         this file
```

---

## 6. How each run is stored

Each run is saved as one record like this:

```json
{
  "id": "r_1734000000000",
  "date": "2026-12-12",
  "distanceMi": 4.0,
  "timeSec": 1920,
  "type": "Easy",
  "surface": "Road",
  "feel": 4,
  "weather": ["Cold", "Wind"],
  "shoes": "Pegasus 41",
  "pain": { "flag": false, "note": "" },
  "fuel": { "what": "banana", "when": "1 hr", "hydration": "Water" },
  "notes": "",
  "createdAt": "2026-12-12T14:05:00Z"
}
```

Pace is not stored; it is calculated from distance and time whenever it is shown.

---

## 7. Build order

Steps 1–7 are built (version 1.0). Step 8 is yours: see README.md.

1. Page skeleton: tabs, logo, empty pages (copying IdeaSnap's style).
2. Run sheet: enter and save a run by hand; Recent list; edit and delete.
3. Week and month totals.
4. Voice button and the word-matching that fills in the sheet.
5. Calendar tab with colored dots.
6. History tab: search, filters, CSV export and import.
7. Home-screen install and offline support.
8. Publish with GitHub Pages.

---

## 8. Decisions made (Dec 2026)

- [x] **When voice doesn't work** (Firefox, no internet, or mis-heard): the run
      sheet opens empty so everything can be typed and tapped in by hand.
      A "Log by hand" link under the big button opens the same sheet any time.
- [x] **Hydration**: None / Water / Electrolytes only, no amount.
- [x] **Theme color**: same purple as IdeaSnap (`#6c63ff`).
- [x] **Hosting**: GitHub Pages from this repo (set up by you).
- [x] **Left out of version 1**: personal bests and the editable shoe list.
