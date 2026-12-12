# RunnerSnap

A one-tap voice running log. Tap the big button, say your run, check it, tap **Save**.

> "4 miles in 32 minutes, easy, road, felt great, had a banana an hour before, drank water"

Sister app to IdeaSnap. Plain HTML, CSS and JavaScript: no build tools, no accounts, no server.
Your runs are saved **only in the browser on your device**. Use **History → Export** now and then to keep a backup file.

## Features

- **Log tab:** big voice button, "Log by hand" link, this week's and this month's miles, recent runs
- **Run sheet:** date, distance, time, automatic pace, run type, surface, feel (😫 😐 🙂 😀 🔥),
  weather, shoes, pain/sore spot, optional pre-run fuel (what, how long before, hydration), notes
- **Calendar tab:** month view with a colored dot for each run (colored by run type); tap a day to see or add runs
- **History tab:** search, filter by type and dates, CSV export and import, clear all
- Works offline and can be added to your phone's home screen

## Voice

Voice uses the browser's built-in speech recognition. It works in **Chrome, Edge and Safari**
(not Firefox) and usually needs an internet connection. When voice isn't available, the run sheet
opens so you can fill it in by hand. Words the app understands are listed in [PLAN.md](PLAN.md#3-voice-how-speech-becomes-a-run).

## Files

| File | What it does |
|------|--------------|
| `index.html` | Page layout: header, tabs, run sheet |
| `styles.css` | Colors and layout (matches IdeaSnap) |
| `parser.js`  | Turns what you said into run fields |
| `app.js`     | Everything else: saving, totals, calendar, history, CSV |
| `manifest.json`, `sw.js` | Home-screen install and offline use |
| `logo.png`, `logo.svg` | Logo and home-screen icon (the .svg is the editable version) |
| `logo-header.png` | Cropped, see-through logo used at the top of the app |

## Publish with GitHub Pages

1. On GitHub, open this repository and click **Settings**.
2. In the left menu click **Pages**.
3. Under **Build and deployment → Source** choose **Deploy from a branch**.
4. Under **Branch** choose **main** and **/ (root)**, then click **Save**.
5. Wait 1–2 minutes and refresh. The address appears at the top of the Pages screen,
   usually `https://<your-username>.github.io/runnerSnap-1.0/`.

Open that address on your phone, then use **Share → Add to Home Screen** (iPhone, Safari) or
**⋮ → Add to Home screen / Install app** (Android, Chrome).

Voice needs the page to be on `https://`, which GitHub Pages provides.

## Try it on your computer

Double-clicking `index.html` opens it, but voice and offline mode need a small local web server.
If you have Python installed, run this inside the folder and open http://localhost:8000:

```bash
python3 -m http.server 8000
```
