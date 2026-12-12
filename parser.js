'use strict';

/* =====================================================
   RunnerSnap voice parser
   Turns a spoken sentence like
     "4 miles in 32 minutes, easy, road, felt great,
      had a banana an hour before, drank water"
   into the fields of a run.

   parseRun(text, today) returns an object. Any field it
   could not find is left out, so the run sheet stays empty
   there and you can fill it in by hand.
   ===================================================== */

const RUN_TYPES  = ['Easy', 'Long', 'Tempo', 'Intervals', 'Race', 'Recovery'];
const SURFACES   = ['Road', 'Trail', 'Track', 'Treadmill'];
const WEATHERS   = ['Hot', 'Cold', 'Rain', 'Wind', 'Humid'];
const FUEL_WHENS = ['<30 min', '1 hr', '2 hr', '3+ hr'];
const HYDRATIONS = ['None', 'Water', 'Electrolytes'];
const FEELS = [
  { value: 1, emoji: '😫', label: 'Awful' },
  { value: 2, emoji: '😐', label: 'Meh' },
  { value: 3, emoji: '🙂', label: 'Good' },
  { value: 4, emoji: '😀', label: 'Great' },
  { value: 5, emoji: '🔥', label: 'On fire' }
];

const KM_TO_MI = 0.621371;

// ---------- Number words → digits ----------
const UNITS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19
};
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

function wordsToDigits(text) {
  // "twenty two" / "twenty-two" → 22, "five" → 5
  text = text.replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[\s-]+(one|two|three|four|five|six|seven|eight|nine)\b/g,
    (_, t, u) => String(TENS[t] + UNITS[u]));
  text = text.replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\b/g, (_, t) => String(TENS[t]));
  text = text.replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)\b/g,
    (_, u) => String(UNITS[u]));

  // "4 point 5" → 4.5
  text = text.replace(/\b(\d+)\s+point\s+(\d+)\b/g, '$1.$2');
  // "3 and a half" → 3.5
  text = text.replace(/\b(\d+)\s+and\s+a\s+half\b/g, (_, n) => String(Number(n) + 0.5));
  // "an hour and a half" → 1.5 hours,  "a mile and a half" → 1.5 miles
  text = text.replace(/\ban?\s+hour\s+and\s+a\s+half\b/g, '1.5 hours');
  text = text.replace(/\ba\s+mile\s+and\s+a\s+half\b/g, '1.5 miles');
  // "half an hour" → 30 minutes, "half a mile" → 0.5 miles
  text = text.replace(/\bhalf\s+an?\s+hour\b/g, '30 minutes');
  text = text.replace(/\bhalf\s+a\s+mile\b/g, '0.5 miles');
  // "a mile" → 1 mile, "an hour" → 1 hour
  text = text.replace(/\ba\s+mile\b/g, '1 mile');
  text = text.replace(/\ban\s+hour\b/g, '1 hour');
  return text;
}

// ---------- Helpers ----------
function blank(text, match) {
  // Replace the matched words with spaces so they are not read twice.
  return text.replace(match, ' '.repeat(match.length));
}

function minutesToFuelWhen(mins) {
  if (mins <= 30)  return '<30 min';
  if (mins <= 75)  return '1 hr';
  if (mins <= 150) return '2 hr';
  return '3+ hr';
}

function localDateStr(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// ---------- Main parser ----------
function parseRun(rawText, today = new Date()) {
  const out = {};
  if (!rawText || !rawText.trim()) return out;

  let t = ' ' + wordsToDigits(rawText.toLowerCase().replace(/[’']/g, '')) + ' ';
  let m;

  // ----- Date: "yesterday" -----
  if (/\byesterday\b/.test(t)) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    out.date = localDateStr(d);
  }

  // ----- Hydration -----
  if (/\b(electrolytes?|gatorade|nuun|liquid iv|sports drink|lmnt|tailwind)\b/.test(t)) {
    out.hydration = 'Electrolytes';
  } else if (/\b(no water|didnt drink|did not drink|nothing to drink|no drink|no fluids?)\b/.test(t)) {
    out.hydration = 'None';
  } else if (/\b(water|drank|hydrated)\b/.test(t)) {
    out.hydration = 'Water';
  }
  t = t.replace(/\b(?:drank|drinking|drink)?\s*(?:some\s+|lots of\s+|plenty of\s+)?(electrolytes?|gatorade|nuun|liquid iv|sports drink|lmnt|tailwind|water)\b/g, ' ')
       .replace(/\b(?:no water|didnt drink|did not drink|nothing to drink|no drinks?|no fluids?)\b/g, ' ');

  // ----- Pre-run fuel: timing ("an hour before", "30 minutes before", "right before") -----
  const whenRe = /\b(?:about|around|like|maybe|roughly)?\s*(\d+(?:\.\d+)?)\s*(hours?|hrs?|minutes?|mins?)\s+(?:before|prior|earlier)\b/;
  if ((m = t.match(whenRe))) {
    const n = Number(m[1]);
    const mins = /^h/.test(m[2]) ? n * 60 : n;
    out.fuelWhen = minutesToFuelWhen(mins);
  } else if ((m = t.match(/\b(?:right|just|immediately)\s+before\b/))) {
    out.fuelWhen = '<30 min';
  }

  // ----- Pre-run fuel: what ("had a banana", "ate toast and coffee") -----
  // 1) "had/ate X <timing> before"
  let fuelMatch = t.match(/\b(?:had|ate|eaten)\s+([^,.;]{2,60}?)\s+(?:about\s+|around\s+|like\s+|maybe\s+|roughly\s+)?(?:\d+(?:\.\d+)?\s*(?:hours?|hrs?|minutes?|mins?)|right|just|immediately)\s+(?:before|prior|earlier)\b/);
  // 1b) "<timing> before (the run) I had X"
  if (!fuelMatch) fuelMatch = t.match(/\b(?:before|prior)\s+(?:the\s+run\s*)?,?\s*(?:i\s+)?(?:had|ate)\s+([^,.;]+?)(?=\s+and\s+(?:drank|then|felt)\b|[,.;]|\s*$)/);
  // 2) "ate X"
  if (!fuelMatch) fuelMatch = t.match(/\bate\s+([^,.;]+?)(?=\s+and\s+(?:drank|had\s+water|then|felt)\b|[,.;]|\s+before\b|\s*$)/);
  // 3) "had X before"
  if (!fuelMatch) fuelMatch = t.match(/\bhad\s+([^,.;]+?)\s+before\b/);
  // 4) "fuel was X" / "fueled with X"
  if (!fuelMatch) fuelMatch = t.match(/\bfuel(?:ed)?\s+(?:was|with)\s+([^,.;]+)/);
  if (fuelMatch) {
    let what = fuelMatch[1].trim().replace(/^(?:and\s+|then\s+)+/, '').replace(/^(a|an|some|my)\s+/, '').replace(/\s+and$/, '').trim();
    // Skip phrases like "had a great run"
    if (what && !/\b(run|race|workout|time|day)\b/.test(what)) {
      out.fuelWhat = what;
      t = blank(t, fuelMatch[0]);
    }
  }
  // Remove any leftover timing words so they are not read as run time
  t = t.replace(whenRe, ' ').replace(/\b(?:right|just|immediately)\s+before\b/, ' ');

  // ----- Distance -----
  if ((m = t.match(/\b(\d+(?:\.\d+)?)\s*(?:miles?|mi)\b/))) {
    out.distanceMi = round2(Number(m[1]));
    t = blank(t, m[0]);
  } else if ((m = t.match(/\b(\d+(?:\.\d+)?)\s*(?:k|km|kms|kilometers?|kilometres?|kay)\b/))) {
    out.distanceMi = round2(Number(m[1]) * KM_TO_MI);
    t = blank(t, m[0]);
  } else if (/\bhalf\s+marathon\b/.test(t)) {
    out.distanceMi = 13.1;
  } else if (/\bmarathon\b/.test(t)) {
    out.distanceMi = 26.2;
  }

  // ----- Time -----
  let timeSec = 0;
  if ((m = t.match(/\b(\d{1,2}):(\d{2})(?::(\d{2}))?\b/))) {
    if (m[3] !== undefined) {
      timeSec = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);   // h:mm:ss
    } else if (/^\s*(?:hours?|hrs?)\b/.test(t.slice(m.index + m[0].length))) {
      timeSec = Number(m[1]) * 3600 + Number(m[2]) * 60;                 // "1:05 hours"
    } else {
      timeSec = Number(m[1]) * 60 + Number(m[2]);                        // mm:ss
    }
    t = blank(t, m[0]);
  } else {
    const h = t.match(/\b(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\b/);
    const mi = t.match(/\b(\d+(?:\.\d+)?)\s*(?:minutes?|mins?)\b/);
    const s = t.match(/\b(\d+)\s*(?:seconds?|secs?)\b/);
    if (h)  { timeSec += Number(h[1]) * 3600; }
    if (mi) { timeSec += Number(mi[1]) * 60; }
    if (s)  { timeSec += Number(s[1]); }
    // "1 hour 5" (minutes word left out) → 1:05:00
    if (h && !mi && (m = t.slice(h.index + h[0].length).match(/^\s*(?:and\s+)?(\d{1,2})\b/))) {
      timeSec += Number(m[1]) * 60;
    }
  }
  if (timeSec > 0) out.timeSec = Math.round(timeSec);

  // ----- Run type (most specific first) -----
  const typeWords = [
    ['Race',      /\b(race|raced|racing|parkrun)\b/],
    ['Intervals', /\b(intervals?|repeats?|speed ?work|fartlek|track workout)\b/],
    ['Tempo',     /\b(tempo|threshold)\b/],
    ['Recovery',  /\b(recovery|shakeout|shake out)\b/],
    ['Long',      /\b(long run|long|longest)\b/],
    ['Easy',      /\b(easy|base|jog|jogged)\b/]
  ];
  for (const [type, re] of typeWords) {
    if (re.test(t)) { out.type = type; break; }
  }
  if (!out.type && /\b(half )?marathon\b/.test(t)) out.type = 'Race';

  // ----- Surface -----
  if (/\btreadmill\b/.test(t))               out.surface = 'Treadmill';
  else if (/\btrails?\b/.test(t))            out.surface = 'Trail';
  else if (/\btrack\b/.test(t))              out.surface = 'Track';
  else if (/\b(road|roads|street|streets|pavement|sidewalk)\b/.test(t)) out.surface = 'Road';

  // ----- Feel (1–5) -----
  const feelWords = [
    [5, /\b(amazing|awesome|crushed it|crushed|fantastic|incredible|on fire|best run|unstoppable|perfect)\b/],
    [1, /\b(awful|terrible|horrible|miserable|brutal|exhausted|dead|struggled|rough|bad)\b/],
    [4, /\b(great|strong|really good|very good|fresh|fast)\b/],
    [2, /\b(tired|meh|ok|okay|so so|sluggish|heavy|hard|slow)\b/],
    [3, /\b(good|fine|decent|solid|nice|comfortable)\b/]
  ];
  for (const [val, re] of feelWords) {
    if (re.test(t)) { out.feel = val; break; }
  }

  // ----- Weather (can be several) -----
  const weather = [];
  if (/\b(hot|heat|warm|sunny)\b/.test(t))                       weather.push('Hot');
  if (/\b(cold|freezing|chilly|frigid|snow|snowy|icy)\b/.test(t)) weather.push('Cold');
  if (/\b(rain|rainy|raining|wet|drizzle|pouring)\b/.test(t))    weather.push('Rain');
  if (/\b(wind|windy|breezy|gusty)\b/.test(t))                   weather.push('Wind');
  if (/\b(humid|humidity|muggy|sticky)\b/.test(t))               weather.push('Humid');
  if (weather.length) out.weather = weather;

  // ----- Shoes ("wore my pegasus", "in my nike shoes") -----
  if ((m = t.match(/\b(?:wore|wearing)\s+(?:my\s+)?([a-z0-9 ]+?)(?=\s+(?:shoes?|and)\b|[,.;]|\s*$)/)) ||
      (m = t.match(/\b(?:in\s+)?(?:my\s+)?([a-z0-9]+(?:\s+[a-z0-9]+)?)\s+shoes\b/))) {
    const shoe = m[1].trim();
    if (shoe && !/^(the|new|old|running)$/.test(shoe)) out.shoes = titleCase(shoe);
  }

  // ----- Pain / sore spot -----
  if (/\b(sore|soreness|pain|painful|hurt|hurts|hurting|ache|aching|achy|tight|niggle|injury|injured|tweaked)\b/.test(t)) {
    out.pain = true;
    const part = t.match(/\b((?:left|right)\s+)?(knee|knees|ankle|ankles|hip|hips|calf|calves|shin|shins|foot|feet|hamstring|hamstrings|quad|quads|back|lower back|achilles|it band|glute|glutes|toe|toes|heel|heels|arch|groin|side stitch|stitch)\b/);
    if (part) out.painNote = part[0].trim();
  }

  return out;
}

function round2(n) { return Math.round(n * 100) / 100; }

function titleCase(s) {
  return s.replace(/\b[a-z]/g, c => c.toUpperCase());
}

// Lets the parser be tested outside the browser (with Node.js)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { parseRun, wordsToDigits, RUN_TYPES, SURFACES, WEATHERS, FUEL_WHENS, HYDRATIONS, FEELS };
}
