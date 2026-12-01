// Line of Balance - E38 (Amendment 5.8): the study page. One link for everyone opens on a start screen. "Start study session" makes
// the study ID once, asks the first questionnaire one question at a time, then starts the game with that ID. The game's own button
// "Continue to the questionnaire" opens the last questionnaire here, on top of the game, in the same tab.
//
// E49 (Amendment 5.9), page version 2: the study's consent script, word for word as the IRB approved it, stands between "Start
// study session" and the study ID. Yes goes on to the ID and is kept as one row of type "consent". No starts the game with
// mode=off and survey=off: nothing is recorded and no questionnaire shows. Nobody is asked for a name or for initials.
//
// Page version 3: a sound that the browser cannot decode no longer stops the game (the listener near the end of this file).
//
// What this file does to the page (WebGLTemplates/LOBWeb/index.html):
// - window.lobStudy.begin({ start, files }) is called where the page used to start Unity. It answers true and starts Unity itself
//   later, or false for a tester's link (mode=off, mode=test, walk..., survey=off): the page then starts Unity at once, as before.
//   survey=on asks for the screens under such a link too (a rehearsal in test mode).
// - window.open is wrapped: an address carrying survey=post (the build's PostTestUrl) opens the questionnaire here instead of a tab.
//   Every other address opens as before. If anything here throws, the address opens in a new tab, where this file shows the same
//   questionnaire on its own.
// - While a screen of this file is up, keys never reach Unity (it cancels every keypress while its listeners live).
//
// The data: one post when a questionnaire ends, through the game's own receiver, into the events tab (docs/data-dictionary.md):
// kind "event", type "survey", every coded answer in detail; a typed comment is a row of its own, type "survey_comment".
// A Yes on the consent screen is a post of its own, made when the study ID is made: type "consent".
// The receiver's address is never written in this file: it is read from the game's own bridge once the game is running
// (window.lobNextPlaytestBatch, LobBrowser.jslib). Until then the rows wait in this browser's storage, as the game's rows do.
// The answer key is not in this file and no answer is scored here.
//
// Unity runs this file through its template preprocessor at build time: it must never contain three curly braces in a row, and no
// line may start with a hash sign.
(function () {
  "use strict";
  if (window.lobStudy) return;

  var MOCK = window.LOB_STUDY_MOCK || null; // the prototype page only: posts go to it, never to a receiver
  var FORM_VERSION = 1;                     // the questionnaire's version, written into every survey row
  var PAGE_VERSION = 3;                     // 2: the consent script before the study ID (Amendment 5.9). 3: a sound that cannot be decoded
  var PRE_VALID_MS = 12 * 60 * 60 * 1000;   // a finished first questionnaire stands this long for the same ID in this browser
  var KEEP_MS = 14 * 24 * 60 * 60 * 1000;   // an ID's local record is dropped after this long
  var SAVE_WAIT_MS = 12000;                 // how long "Saving your answers" stands before the answers are said to be kept here
  var POST_MARK = /[?&]survey=post(?:&|#|$)/;
  var ENDPOINT_RE = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,}\/exec$/;
  var KEY = "lob_study_v1", QUEUE_KEY = "lob_study_queue_v1";

  // ---- The questionnaire, as the study team wrote it (LOB_Game_Pre_Post_Survey). Its answer key is not here. ----

  var ABOUT = [
    { id: "field", q: "Field of study", o: ["Construction Science", "Construction Management", "Civil Engineering", "Architecture", "Other"],
      c: ["construction_science", "construction_management", "civil_engineering", "architecture", "other"] },
    { id: "course", q: "Have you taken any construction scheduling courses before?", o: ["Yes", "No"], c: ["yes", "no"] },
    { id: "lob", q: "How familiar are you with Line of Balance (LOB) scheduling?", o: ["No experience", "Learned in class", "Used in practice"], c: ["a", "b", "c"] }
  ];
  var KNOWLEDGE = [
    ["What is the correct order of the pipeline crews?", ["Backfill → Pipe laying → Excavation", "Excavation → Pipe laying → Backfill", "Pipe laying → Excavation → Backfill", "Any order works"]],
    ["What can a bar chart NOT show?", ["When each crew works", "How long each crew works", "Where each crew is working", "Which crew starts first"]],
    ["In a Line of Balance (LOB) chart, what does a steeper line mean?", ["Faster production rate", "Slower production rate", "Higher cost", "Later start"]],
    ["What does it mean when two LOB lines cross?", ["A crew conflict exists", "Crews are on schedule", "The job is finished", "The buffer is too large"]],
    ["What usually happens if you increase the buffer between crews?", ["More conflicts and lower cost", "Shorter duration and lower cost", "No change in time or cost", "Fewer conflicts and a longer duration, but the same total cost"]],
    ["What happens when you add a machine to a crew?", ["Flatter line, lower daily cost", "No change", "Steeper line, higher daily cost", "The line moves right"]],
    ["Does adding a machine to a crew always make the whole job finish sooner?", ["Yes, always", "No, only if that crew is the slowest one", "Yes, if the machine is cheap", "No, never"]],
    ["What does a risk event, such as a utility strike, do to a crew’s LOB line?", ["Flattens it for a few days", "Makes it steeper", "Removes it", "Nothing"]],
    ["A site has soft, wet clay and heavy rain. Which protection should you buy, and for which event?", ["Rock breaker, for hard rock", "Trench box, for trench collapse", "Backup crane, for rigging failure", "Extra pipe stock, for late delivery"]],
    ["You don’t know which events will happen. How should you plan?", ["Use the cheapest plan", "Use every day up to the deadline", "Plan for one event only", "Leave some spare time and budget"]]
  ];
  var CONFIDENCE = [
    "I can explain the order in which pipeline crews must work",
    "I can explain what a bar chart cannot show about where crews are",
    "I can read a crew’s speed from the slope of its line-of-balance line",
    "I can use a line-of-balance chart to forecast crew conflicts",
    "I can tell which crew to speed up to shorten the project duration",
    "I can design the crews to meet both a duration and a cost target",
    "I can decide how to respond to a risk event so it has less impact on cost and duration",
    "I can predict which risk is most likely from site characteristics, such as soil, groundwater, utilities and weather",
    "I can choose protection that matches the most likely site risk",
    "I can plan a schedule with spare time and budget for unknown events"
  ];
  var EXPERIENCE = [
    "Watching the 3D site helped me understand what a line’s slope means",
    "Seeing crews meet on the 3D site helped me understand crew clashes on the chart",
    "Seeing a risk event on the 3D site helped me understand how it changed the chart",
    "I often could not tell how the 3D site related to the chart",
    "Each stage built clearly on the one before it",
    "The guided stages prepared me well for the Sandbox",
    "I felt absorbed in the game while playing",
    "The Sandbox felt too hard after the guided stages",
    "The decisions in the game are like decisions made on real construction projects",
    "I could use line-of-balance scheduling on a real project",
    "I could use what I learned about site risks and protection on a real project",
    "I would recommend this game to other construction students"
  ];
  var COMMENTS = [
    ["Plus", "What was the most important thing you learned, or your “aha!” moment?"],
    ["Delta", "What was confusing, or what one thing would you change about the game?"]
  ];
  var SCALE = "1 = Strongly disagree, 5 = Strongly agree";
  // A section's name, its one line, and whether it shows the scale.
  var SECTION = {
    about: ["About you", "Three quick questions.", false],
    know_pre: ["Knowledge", "Choose the best answer.", false],
    know_post: ["Knowledge", "Choose the best answer. Same questions as before.", false],
    conf_pre: ["Confidence", "Rate how much you agree.", true],
    conf_post: ["Confidence", "Rate how much you agree now, after playing.", true],
    game: ["Game experience", "Rate your agreement.", true],
    notes: ["Comments", "Two optional questions.", false]
  };
  // The twelve colours of the game's own ID screen (GameLogic/Playtest/StudyId.cs), in its order.
  // ---- The consent script, word for word as the IRB approved it. Not a word of it is this page's: a change needs the IRB first. ----

  var CONSENT = { v: 1, irb: "STUDY2026-0075", approved: "2026-09-14", form: "HRP-502b 03/06/2025" };
  var SCRIPT = [
    ["org", "TEXAS A&M UNIVERSITY HUMAN RESEARCH PROTECTION PROGRAM"],
    ["doc", "INFORMED CONSENT SCRIPT"],
    ["lab", "Title of Research Study:"],
    ["p", "Line of Balance (LOB) Simulation Study on Construction Scheduling Understanding in Graduate Construction Students"],
    ["lab", "Investigators:"],
    ["line", "Dr. David Jeong, Texas A&M University"],
    ["line", "Dr. Zofia Rybkowski, Texas A&M University"],
    ["lab", "Researchers:"],
    ["line", "Phumpat Dejchai, Texas A&M University"],
    ["line", "Fazel Nasserzadeh, Texas A&M University"],
    ["h", "Why am I being asked to take part in this research study?"],
    ["p", "You are invited to participate because you are a student in this graduate construction course, and we are studying how interactive LOB simulation games affect understanding of construction scheduling concepts. You must be 18 years or older to take part."],
    ["h", "Why is this research being done?"],
    ["p", "This study is designed to understand how students learn Line of Balance (LOB) scheduling concepts through an interactive 5-round simulation game. We want to learn how buffer analysis, rate analysis, and resource optimization exercises affect students' understanding of crew coordination, conflict detection, and schedule optimization in linear construction projects."],
    ["h", "How long will the research last?"],
    ["p", "Participation will take approximately 45 to 60 minutes, which is the duration of completing all five rounds of the LOB simulation game and any associated instructions."],
    ["h", "What happens if I say \u201CYes, I want to be in this research\u201D?"],
    ["p", "If you agree to participate, your de-identified simulation data will be included in the research dataset."],
    ["note", "Note: Playing the simulation game is a required class activity for everyone. Choosing to participate in this research simply gives the researchers permission to include your anonymous performance data in their study."],
    ["lead", "Data collected includes:", "schedule inputs (start/end days), buffer selections, equipment configurations, final project duration, final project cost, and whether target constraints were met. No individual identifiers will be collected\u2014only anonymized results."],
    ["h", "What happens if I do not want to be in this research?"],
    ["p", "Participation is completely voluntary. If you choose not to participate, your data will not be included in the research dataset, and nothing will change about your class activities or grade."],
    ["h", "Is there any way being in this study could harm me?"],
    ["p", "There are no sensitive questions in this research. The activity is a normal classroom simulation exercise. The only possible discomfort may be mild frustration if you have difficulty meeting the target duration (\u226455 days) or cost (\u2264$650,000) constraints in Round 5."],
    ["h", "What happens to the information collected for the research?"],
    ["p", "Your information will be kept confidential to the extent allowed by law. Only participant codes will be recorded (such as Participant 1, Participant 2). No names, UINs, emails, or individual identifiers will be collected."],
    ["ul", ["The PI and Co-Investigator will store the de-identified dataset in secure Texas A&M storage.", "The results may be published or presented, but your identity will never be revealed.", "No direct personal identifiers will be collected."]],
    ["h", "What else do I need to know?"],
    ["p", "There is no payment or extra credit for participating."],
    ["h", "Who can I talk to?"],
    ["p", "Please feel free to ask questions regarding this study. You may contact Dr. Zofia Rybkowski if you have additional questions or concerns at zrybkowski@arch.tamu.edu, (979) 845-4354."],
    ["p", "You may also contact the Human Research Protection Program at Texas A&M University (which is a group of people who review the research to protect your rights) by phone at 1-979-458-4067, toll free at 1-855-795-8636, or by email at irb@tamu.edu for:"],
    ["ul", ["Additional help with any questions about the research", "Voicing concerns or complaints about the research", "Obtaining answers to questions about your rights as a research participant", "Concerns in the event the research staff could not be reached", "The desire to talk to someone other than the research staff"]],
    ["p", "By consenting you are agreeing to share your google sheet simulation game data with the researchers."]
  ];

  var COLORS = [["Red", "RED", "#E53935"], ["Orange", "ORG", "#FB8C00"], ["Yellow", "YEL", "#FDD835"], ["Green", "GRN", "#43A047"],
    ["Teal", "TEL", "#00897B"], ["Blue", "BLU", "#1E88E5"], ["Purple", "PUR", "#8E24AA"], ["Pink", "PNK", "#EC407A"],
    ["Brown", "BRN", "#6D4C41"], ["Black", "BLK", "#111111"], ["White", "WHT", "#F5F5F5"], ["Gray", "GRY", "#9E9E9E"]];
  var PM_EXPLAIN = "data:image/webp;base64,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", PM_THUMBS = "data:image/webp;base64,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", CLICK = "data:audio/ogg;base64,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";

  /** The cards of a form in order: each section opens with its PM card. */
  function build(form) {
    var list = [];
    function section(key, items) {
      list.push({ t: "intro", s: key });
      items.forEach(function (it) { it.s = key; list.push(it); });
    }
    if (form === "pre") section("about", ABOUT.map(function (a) { return { t: "choice", id: a.id, q: a.q, o: a.o, c: a.c }; }));
    section(form === "pre" ? "know_pre" : "know_post", KNOWLEDGE.map(function (k, i) { return { t: "choice", id: "a" + (i + 1), q: k[0], o: k[1], c: ["a", "b", "c", "d"] }; }));
    section(form === "pre" ? "conf_pre" : "conf_post", CONFIDENCE.map(function (q, i) { return { t: "likert", id: "b" + (i + 1), q: q }; }));
    if (form === "post") {
      section("game", EXPERIENCE.map(function (q, i) { return { t: "likert", id: "c" + (i + 1), q: q }; }));
      section("notes", COMMENTS.map(function (c, i) { return { t: "text", id: "d" + (i + 1), h: c[0], q: c[1] }; }));
    }
    return list;
  }

  // ---- This browser's record: who has answered what, and the posts not yet acknowledged ----

  function read(key, fallback) {
    if (MOCK) return fallback; // the prototype page keeps nothing between visits
    try {
      var text = window.localStorage.getItem(key);
      return text ? JSON.parse(text) : fallback;
    } catch (error) {
      return fallback;
    }
  }
  function write(key, value) {
    if (MOCK) return;
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      // Storage can be blocked or full: the page still works for this visit.
    }
  }
  var store = read(KEY, null);
  if (!store || typeof store !== "object" || !store.ids) store = { ids: {}, last: "", endpoint: "", sound: true };
  var queue = read(QUEUE_KEY, []);
  if (!Array.isArray(queue)) queue = [];
  Object.keys(store.ids).forEach(function (code) {
    if (!store.ids[code] || Date.now() - (store.ids[code].at || 0) > KEEP_MS) delete store.ids[code];
  });
  function persist() { write(KEY, store); }
  function persistQueue() { write(QUEUE_KEY, queue); }

  function uuid() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    var b = new Uint8Array(16), hex = "";
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(b);
    else for (var n = 0; n < 16; n++) b[n] = Math.floor(Math.random() * 256);
    b[6] = (b[6] & 15) | 64;
    b[8] = (b[8] & 63) | 128;
    for (var i = 0; i < 16; i++) hex += (b[i] < 16 ? "0" : "") + b[i].toString(16);
    return hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-" + hex.slice(12, 16) + "-" + hex.slice(16, 20) + "-" + hex.slice(20);
  }
  /** UTC to the second, as the game stamps its rows. */
  function stamp() { return new Date().toISOString().replace(/\.\d+Z$/, "Z"); }

  /** The record of an ID in this browser; made on first use. Its session id belongs to the questionnaires, not to a game session. */
  function record(code) {
    var rec = store.ids[code];
    if (!rec) rec = store.ids[code] = { session: uuid(), seq: 1, pre: "", post: "", draft: null };
    rec.at = Date.now();
    store.last = code;
    return rec;
  }
  function preStands(rec) { return !!(rec && rec.pre && Date.now() - Date.parse(rec.pre) < PRE_VALID_MS); }
  /** A Yes to this script, kept with the ID in this browser: the ID is not asked again. */
  function consentStands(rec) { return !!(rec && rec.consent && rec.consent.irb === CONSENT.irb && rec.consent.approved === CONSENT.approved); }

  // ---- The link ----

  function params() {
    try {
      return new URL(window.location.href).searchParams;
    } catch (error) {
      return { get: function () { return null; }, forEach: function () {} };
    }
  }
  function parseId(value) {
    var text = String(value || "").replace(/\s/g, "").toUpperCase();
    for (var i = 0; i < COLORS.length; i++)
      if (text.slice(0, 3) === COLORS[i][1] && /^\d{4}$/.test(text.slice(3))) return { color: i, digits: text.slice(3) };
    return null;
  }
  /** Rewrites the link in place so that the game reads its mode and its ID from it when it starts. */
  function setLink(mode, code, more) {
    try {
      var url = new URL(window.location.href), p = url.searchParams;
      p.set("mode", mode);
      if (code) p.set("id", code); else p.delete("id");
      Object.keys(more || {}).forEach(function (name) {
        if (more[name] === null) p.delete(name); else p.set(name, more[name]);
      });
      window.history.replaceState(null, "", url.pathname + "?" + p.toString() + url.hash);
    } catch (error) {
      // A page that cannot rewrite its link (the prototype's frame) still shows every screen.
    }
  }
  /** The build's label as the game writes it in its rows ("W16" from the page's "v1.16-W16"). */
  function buildLabel() {
    var el = document.querySelector("#lob-version");
    var text = el ? String(el.textContent || "").replace(/^\s+|\s+$/g, "") : "";
    var label = /-([A-Za-z0-9]+)$/.exec(text);
    return label ? label[1] : (text.replace(/^v/, "") || "page");
  }

  // ---- State ----

  var st = {
    hooks: null, flow: false, standalone: false, launched: false, mode: "study", code: "", color: -1, digits: "",
    screen: "", form: "", list: [], i: 0, ans: {}, ms: {}, began: 0, t0: 0, lock: false, open: false, note: 0, prefetched: false, resumed: false,
    consent: null, then: "id", t1: 0 // the Yes of this visit; where it leads ("id", or "resume" for an ID met again); when the script showed
  };
  var root = null, view = null;
  function $(selector) { return root ? root.querySelector(selector) : null; }
  function esc(text) {
    return String(text).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  }
  function codeNow() { return st.color >= 0 && /^\d{4}$/.test(st.digits) ? COLORS[st.color][1] + st.digits : ""; }
  /** Gray 0000 to 0009 are the test IDs (docs/data-dictionary.md, section 3). */
  function testId() { return st.color === 11 && /^000\d$/.test(st.digits); }

  function tick() {
    if (store.sound === false) return;
    try {
      var sound = new Audio(CLICK);
      sound.volume = .5;
      var playing = sound.play();
      if (playing && playing.catch) playing.catch(function () {});
    } catch (error) {
      // No sound is not a fault.
    }
  }
  var ICON_ON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/></svg>';
  var ICON_OFF = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M17 9l5 6M22 9l-5 6"/></svg>';
  var ICON_SKIP = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 6l7.5 6L4 18V6z"/><path d="M12.5 6L20 12l-7.5 6V6z"/></svg>';
  var RIGS = [
    '<svg viewBox="0 0 150 84" aria-hidden="true"><g fill="#3A424D"><rect x="18" y="62" width="74" height="16" rx="8"/><rect x="26" y="40" width="54" height="24" rx="3"/><rect x="52" y="24" width="26" height="20" rx="2"/><path d="M76 44l34-30 6 5-30 31z"/><path d="M112 14l22 30-7 4-20-28z"/><path d="M124 44l16 4-4 14-16-6z"/></g><rect x="18" y="80" width="74" height="3" fill="#00B2E2"/></svg>',
    '<svg viewBox="0 0 150 84" aria-hidden="true"><g fill="#3A424D"><rect x="14" y="62" width="80" height="16" rx="8"/><rect x="22" y="42" width="56" height="22" rx="3"/><rect x="24" y="26" width="24" height="18" rx="2"/><path d="M70 46L124 6l5 6-52 40z"/><rect x="124" y="8" width="2.5" height="34"/><rect x="100" y="42" width="48" height="9" rx="4.5"/></g><rect x="14" y="80" width="80" height="3" fill="#FF8400"/></svg>',
    '<svg viewBox="0 0 150 84" aria-hidden="true"><g fill="#3A424D"><rect x="26" y="60" width="78" height="18" rx="9"/><rect x="36" y="38" width="56" height="24" rx="3"/><rect x="42" y="20" width="28" height="20" rx="2"/><path d="M104 46h10l12 32h-14z"/><path d="M92 52h14v6H92z"/></g><rect x="26" y="80" width="78" height="3" fill="#56C46E"/></svg>'
  ];

  // ---- Screens ----

  function pm(image) { return '<img class="ls-pm" src="' + image + '" alt="The project manager">'; }

  var SCREENS = {
    start: function () {
      return '<div class="ls-card ls-hero" tabindex="-1">'
        + '<svg class="ls-lines" viewBox="0 0 100 46" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke-width=".6"><path d="M4 46L46 0" stroke="#00B2E2"/><path d="M4 46L58 0" stroke="#FF8400"/><path d="M34 46L62 0" stroke="#56C46E"/></g></svg>'
        + '<h1 class="ls-banner">LINE OF BALANCE</h1>'
        + '<p class="ls-sub">5 minutes of questions, then the game.</p>'
        + '<button class="ls-btn" data-act="begin">Start study session</button></div>'
        + '<button class="ls-demo" data-act="demo">Demo</button>';
    },
    // The script in a sheet of its own that scrolls; the two answers stand at its end, in the script's own words and of one weight.
    consent: function () {
      var today = "";
      try { today = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }); } catch (error) { today = stamp().slice(0, 10); }
      return '<div class="ls-card ls-doc" tabindex="-1"><div class="ls-script" id="lob-study-script" tabindex="0" role="document" aria-label="Informed consent script">'
        + scriptHtml()
        + '<p class="ls-irb">IRB NUMBER: ' + CONSENT.irb + ' \u00B7 IRB APPROVAL DATE: 9/14/2026</p>'
        + '<div class="ls-choice"><p class="ls-date">Date: ' + esc(today) + ', recorded automatically with your answer.</p>'
        + '<div class="ls-yn"><button data-act="agree">Yes, I want to be in this research</button>'
        + '<button data-act="decline">No, I do not want to be in this research</button></div></div></div>'
        + '<p class="ls-more" id="lob-study-more" aria-hidden="true">Scroll to read. Your answer is at the end.</p></div>';
    },
    declined: function () {
      return '<div class="ls-card" tabindex="-1"><span class="ls-eyebrow">Not in the research</span>'
        + '<h2 class="ls-q">Your data will not be included in the research dataset, and nothing will change about your class activities or grade.</h2>'
        + '<p class="ls-sub">Nothing from this session is recorded.</p>'
        + '<button class="ls-btn" data-act="playoff">Play the game</button></div>';
    },
    id: function () {
      return '<div class="ls-card" tabindex="-1"><span class="ls-eyebrow">' + (st.standalone ? "Your study ID" : "Make your study ID") + '</span>'
        + '<h2 class="ls-q">Your favorite color and the last four digits of your phone.</h2>'
        + '<div class="ls-sw">' + COLORS.map(function (c, i) {
          return '<button data-color="' + i + '" aria-pressed="false"><i style="background:' + c[2] + '"></i>' + c[0] + '</button>';
        }).join("") + '</div>'
        + '<div class="ls-idrow"><input class="ls-digits" id="lob-study-digits" inputmode="numeric" autocomplete="off" maxlength="4" placeholder="0000" value="' + esc(st.digits) + '" aria-label="Last four digits of your phone">'
        + '<span class="ls-readout"><small>YOUR ID</small><span id="lob-study-readout"></span></span></div>'
        + '<button class="ls-btn" id="lob-study-idgo" data-act="idgo">Continue</button>'
        + '<p class="ls-sub ls-small">Only this ID goes with your answers and your play. No name, no full number.</p></div>';
    },
    again: function () {
      return '<div class="ls-card" tabindex="-1">' + pm(PM_THUMBS) + '<span class="ls-eyebrow">Welcome back</span>'
        + '<h2 class="ls-q">Continue as ' + esc(st.code.slice(0, 3) + " " + st.code.slice(3)) + '?</h2>'
        + '<button class="ls-btn" data-act="resume">Continue</button>'
        + '<button class="ls-link" data-act="other">Use another ID</button></div>';
    },
    saving: function () {
      return '<div class="ls-card" tabindex="-1"><div class="ls-ring"></div><p class="ls-q">Saving your answers…</p></div>';
    },
    saved: function () {
      return '<div class="ls-card" tabindex="-1">' + pm(PM_THUMBS)
        + '<p class="ls-q">Saved. Thank you.</p>'
        + (st.standalone ? '<p class="ls-sub">You can close this tab and go back to the game.</p>' : "") + '</div>';
    },
    // The receiver has not answered yet: the answers are safe in this browser and keep being sent while the tab is open.
    kept: function () {
      return '<div class="ls-card" tabindex="-1"><p class="ls-q">Your answers are kept on this computer.</p>'
        + '<p class="ls-sub">They are sent as soon as the connection is back. Please keep this tab open.</p>'
        + (st.standalone ? "" : '<button class="ls-btn" data-act="close">Back to the game</button>')
        + '<button class="ls-link" data-act="download">Download my answers</button></div>';
    },
    done: function () {
      return '<div class="ls-card" tabindex="-1"><p class="ls-q">Your answers are already saved.</p></div>';
    },
    none: function () {
      return '<div class="ls-card" tabindex="-1"><p class="ls-q">No questionnaire in this session.</p></div>';
    },
    loading: function () {
      return '<div class="ls-load"><div class="ls-track">' + RIGS.map(function (rig) { return '<div class="ls-rig">' + rig + '</div>'; }).join("")
        + '</div><span class="ls-loadtxt" id="lob-study-loadtxt" role="status">Loading the site… 0%</span></div>';
    }
  };

  function scriptHtml() {
    return SCRIPT.map(function (b) {
      if (b[0] === "org") return '<p class="ls-org">' + esc(b[1]) + '</p>';
      if (b[0] === "doc") return '<h2 class="ls-doctitle">' + esc(b[1]) + '</h2>';
      if (b[0] === "lab") return '<p class="ls-lab">' + esc(b[1]) + '</p>';
      if (b[0] === "line") return '<p class="ls-line">' + esc(b[1]) + '</p>';
      if (b[0] === "h") return '<h3 class="ls-h">' + esc(b[1]) + '</h3>';
      if (b[0] === "note") return '<p class="ls-noteblock">' + esc(b[1]) + '</p>';
      if (b[0] === "lead") return '<p><b>' + esc(b[1]) + '</b> ' + esc(b[2]) + '</p>';
      if (b[0] === "ul") return '<ul>' + b[1].map(function (x) { return '<li>' + esc(x) + '</li>'; }).join("") + '</ul>';
      return '<p>' + esc(b[1]) + '</p>';
    }).join("");
  }

  /** The card of the question the flow stands on. */
  function item() {
    var it = st.list[st.i], answer = st.ans[it.id], section = SECTION[it.s];
    if (it.t === "intro") {
      return '<div class="ls-card" tabindex="-1">' + pm(PM_EXPLAIN) + '<span class="ls-eyebrow">' + esc(section[0]) + '</span>'
        + '<h2 class="ls-q">' + esc(section[1]) + '</h2>' + (section[2] ? '<p class="ls-sub">' + SCALE + '</p>' : "")
        + '<button class="ls-btn" data-act="next">Continue</button></div>';
    }
    var head = '<span class="ls-eyebrow">' + esc(section[0]) + (it.t === "text" ? " · optional" : "") + '</span><h2 class="ls-q" id="lob-study-q">' + esc(it.q) + '</h2>';
    if (it.t === "choice") {
      return '<div class="ls-card" tabindex="-1">' + head + '<div class="ls-opts" role="radiogroup" aria-labelledby="lob-study-q">' + it.o.map(function (text, i) {
        return '<button class="ls-opt' + (answer === i ? " ls-sel" : "") + '" role="radio" aria-checked="' + (answer === i) + '" data-pick="' + i + '"><span class="ls-key">' + "ABCDE".charAt(i) + '</span><span>' + esc(text) + '</span></button>';
      }).join("") + '</div></div>';
    }
    if (it.t === "likert") {
      var words = { 1: "Strongly disagree", 3: "Neutral", 5: "Strongly agree" };
      return '<div class="ls-card" tabindex="-1">' + head + '<div class="ls-lik" role="radiogroup" aria-labelledby="lob-study-q">' + [1, 2, 3, 4, 5].map(function (n) {
        return '<button class="ls-lv' + (answer === n ? " ls-sel" : "") + '" role="radio" aria-checked="' + (answer === n) + '" data-pick="' + n + '"><b>' + n + '</b><span>' + (words[n] || "") + '</span></button>';
      }).join("") + '</div></div>';
    }
    return '<div class="ls-card" tabindex="-1">' + head + '<textarea id="lob-study-text" maxlength="1000" aria-labelledby="lob-study-q" placeholder="Type here. Please do not write names.">'
      + esc(answer || "") + '</textarea><button class="ls-btn" data-act="textnext">Continue</button></div>';
  }

  // ---- Showing ----

  function mount() {
    if (root) return;
    root = document.createElement("div");
    root.id = "lob-study";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Line of Balance study");
    root.innerHTML = '<header class="ls-top"><span class="ls-brand">LINE OF BALANCE</span><span class="ls-tag"></span><span class="ls-count"></span>'
      + '<button class="ls-icon ls-testskip" data-act="testskip" aria-label="Skip the questions (test ID)" title="Skip the questions (test ID)" hidden>' + ICON_SKIP + '</button>'
      + '<button class="ls-sound" aria-label="Sound on or off" title="Sound"></button></header><div class="ls-bar"><i></i></div><div class="ls-view"></div>'
      + '<footer class="ls-foot"><button class="ls-back">Back</button><button class="ls-skip">Skip this question</button></footer>';
    view = root.querySelector(".ls-view");
    root.addEventListener("click", onClick);
    root.addEventListener("input", function (e) { if (e.target && e.target.id === "lob-study-digits") idChanged(); });
    // A pointer resting where the last answer was pressed would light an answer of the next card before anyone chose it:
    // a new card shows no hover until the pointer has really moved.
    var px = -1, py = -1;
    root.addEventListener("mousemove", function (e) {
      if (Math.abs(e.clientX - px) + Math.abs(e.clientY - py) > 2) view.classList.remove("ls-still");
      px = e.clientX;
      py = e.clientY;
    });
    window.addEventListener("resize", more);
    fonts();
  }
  /** The game's three typefaces for these screens (TemplateData/lob_study_fonts.css), asked for without holding the page back. */
  function fonts() {
    if (MOCK || document.querySelector("link[data-lob-fonts]")) return;
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "TemplateData/lob_study_fonts.css";
    link.setAttribute("data-lob-fonts", "");
    document.head.appendChild(link);
  }
  function show() {
    mount();
    if (!root.parentNode) (MOCK && MOCK.mount ? MOCK.mount : document.body).appendChild(root);
    root.classList.remove("ls-fade");
    st.open = true;
    // A full-screen game would hide this page's own screens.
    try {
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
    } catch (error) {
      // Leaving full screen is a courtesy.
    }
    var canvas = document.querySelector("#unity-canvas");
    if (canvas && document.activeElement === canvas) canvas.blur();
  }
  /** Fades the screens away and gives the keys back to the game. */
  function close() {
    if (!root || !st.open) return;
    st.open = false;
    st.screen = "";
    root.classList.add("ls-fade");
    setTimeout(function () {
      if (st.open || !root.parentNode) return;
      root.parentNode.removeChild(root);
      view.innerHTML = "";
    }, 260);
    var canvas = document.querySelector("#unity-canvas");
    if (canvas && document.documentElement.getAttribute("data-lob-state") === "ready") {
      try { canvas.focus({ preventScroll: true }); } catch (error) { /* focus is a courtesy */ }
    }
  }

  function draw(html, slide) {
    var old = view.firstElementChild;
    function put() {
      st.lock = false;
      view.innerHTML = html;
      view.classList.add("ls-still");
      var card = view.firstElementChild;
      if (slide && card && card.classList.contains("ls-card")) {
        // The card starts below and faded, then the class comes off after one layout. No animation frame is asked for: under a
        // running game the page's frames are the game's (lob_pace.js), and a questionnaire must not wait on them.
        card.classList.add("ls-in");
        void card.offsetHeight;
        card.classList.remove("ls-in");
      }
      chrome();
      after();
    }
    if (old && slide && old.classList.contains("ls-card")) {
      st.lock = true;
      old.classList.add("ls-out");
      setTimeout(put, 190);
    } else put();
  }
  function chrome() {
    var flow = st.screen === "flow", it = flow ? st.list[st.i] : null;
    var questions = st.list.filter(function (x) { return x.t !== "intro"; }).length;
    var reached = flow ? st.list.slice(0, st.i + 1).filter(function (x) { return x.t !== "intro"; }).length : 0;
    $(".ls-count").textContent = flow && it.t !== "intro" ? reached + " of " + questions : "";
    $(".ls-bar i").style.width = flow ? (100 * (it.t === "intro" ? reached : reached - 1) / questions) + "%" : "0";
    var consent = st.screen === "consent" || st.screen === "declined";
    $(".ls-back").hidden = !((flow && (st.i > 0 || (st.form === "pre" && !st.resumed))) || (st.screen === "id" && !st.standalone) || consent);
    $(".ls-skip").hidden = !(flow && (it.t === "choice" || it.t === "likert"));
    $(".ls-tag").textContent = st.mode === "test" ? "TEST · NOT A STUDY SESSION" : "STUDY SESSION";
    $(".ls-tag").hidden = consent; // nobody is in a study session before the Yes
    $(".ls-sound").innerHTML = store.sound === false ? ICON_OFF : ICON_ON;
    skipIcon();
    root.classList.toggle("ls-bare", !(flow || st.screen === "id" || consent));
    view.classList.toggle("ls-fill", st.screen === "consent");
  }
  /** The test IDs may skip the questions: their play then goes to the test tabs, never to the study's. An icon, out of Continue's way. */
  function skipIcon() {
    $(".ls-testskip").hidden = !(st.screen === "id" && testId() && !st.standalone);
  }
  /** The line under the script stands while there is more of it below. */
  function more() {
    var script = $("#lob-study-script"), hint = $("#lob-study-more");
    if (!script || !hint) return;
    hint.style.visibility = script.scrollTop + script.clientHeight >= script.scrollHeight - 24 ? "hidden" : "visible";
  }
  function after() {
    var card = view.querySelector(".ls-card");
    if (st.screen === "id") idChanged();
    if (st.screen === "flow") st.t0 = Date.now();
    var text = $("#lob-study-text"), script = $("#lob-study-script");
    if (script) {
      st.t1 = Date.now();
      script.addEventListener("scroll", more);
      more();
    }
    try {
      if (text) text.focus();
      else if (script) script.focus({ preventScroll: true }); // the keys then scroll the script
      else if (card) card.focus({ preventScroll: true });
    } catch (error) {
      // Focus is a courtesy.
    }
  }
  function go(screen, slide) {
    show();
    st.screen = screen;
    draw(screen === "flow" ? item() : SCREENS[screen](), !!slide);
  }
  /** A short note that leaves by itself (the game's questionnaire button in a session without a questionnaire). */
  function note(screen) {
    go(screen, false);
    var mine = ++st.note;
    setTimeout(function () { if (st.note === mine && st.screen === screen) close(); }, 1700);
  }

  // ---- The study ID ----

  function idChanged() {
    var input = $("#lob-study-digits");
    if (!input) return;
    st.digits = input.value = input.value.replace(/\D/g, "").slice(0, 4);
    var buttons = view.querySelectorAll("[data-color]");
    for (var i = 0; i < buttons.length; i++) {
      var on = +buttons[i].getAttribute("data-color") === st.color;
      buttons[i].classList.toggle("ls-sel", on);
      buttons[i].setAttribute("aria-pressed", on ? "true" : "false");
    }
    var digits = st.digits;
    while (digits.length < 4) digits += "-";
    $("#lob-study-readout").textContent = (st.color >= 0 ? COLORS[st.color][1] : "---") + " " + digits;
    $("#lob-study-idgo").disabled = !codeNow();
    skipIcon();
  }
  function idChosen() {
    var code = codeNow();
    if (!code) return;
    st.code = code;
    var rec = record(code);
    if (st.standalone) st.mode = rec.mode === "test" ? "test" : "study";
    else rec.mode = st.mode;
    persist();
    if (!st.standalone) keepConsent(rec);
    if (st.standalone) {
      if (rec.post) go("done", true); else beginForm("post");
      return;
    }
    if (rec.draft && rec.draft.form === "post") { beginForm("post"); return; }
    if (preStands(rec)) { launch("study"); return; }
    prefetch();
    beginForm("pre");
  }

  // ---- The consent ----

  /** Yes. The row waits for the study ID, since a row needs one. */
  function agreed() {
    st.consent = { at: stamp(), secs: Math.max(0, Math.round((Date.now() - st.t1) / 1000)) };
    if (st.then === "resume" && st.code) {
      st.then = "id";
      keepConsent(record(st.code));
      resume();
    } else go("id", true);
  }
  /** Keeps this visit's Yes with the ID and queues its row: one post of its own, ahead of the first questionnaire's. */
  function keepConsent(rec) {
    if (!st.consent || consentStands(rec)) return;
    rec.consent = { at: st.consent.at, irb: CONSENT.irb, approved: CONSENT.approved };
    var n = rec.seq++, build = buildLabel();
    var detail = { v: CONSENT.v, agree: true, irb: CONSENT.irb, approved: CONSENT.approved, form: CONSENT.form, secs: st.consent.secs };
    persist();
    enqueue({ schema: 1, mode: st.mode, build: build, code: st.code, session: rec.session, batch: uuid(), sent_at: stamp(), rows: [{
      kind: "event", row_seq: n, client_time: st.consent.at, schema: 1, mode: st.mode, build: build, code: st.code, session: rec.session,
      run: "", seq: n, day: 0, type: "consent", detail: JSON.stringify(detail) }] }, "consent");
  }
  /** An ID met again in this browser goes on where it was; its Yes is asked for only if this browser does not hold one. */
  function resume() {
    var rec = record(st.code);
    if (!consentStands(rec)) { st.then = "resume"; go("consent", true); return; }
    if (rec.draft && rec.draft.form === "post") beginForm("post"); else launch("study");
  }

  // ---- A questionnaire ----

  function beginForm(form) {
    var rec = record(st.code), draft = rec.draft && rec.draft.form === form ? rec.draft : null;
    st.form = form;
    st.list = build(form);
    st.ans = draft ? draft.ans : {};
    st.ms = draft ? draft.ms : {};
    st.i = draft ? Math.min(Math.max(0, draft.i | 0), st.list.length - 1) : 0;
    st.resumed = !!draft || form === "post";
    st.began = Date.now();
    go("flow", true);
  }
  function keep() {
    var rec = record(st.code);
    rec.draft = { form: st.form, i: st.i, ans: st.ans, ms: st.ms };
    persist();
  }
  function answer(value) {
    var it = st.list[st.i];
    st.ans[it.id] = value;
    st.ms[it.id] = (st.ms[it.id] || 0) + Math.max(0, Date.now() - st.t0);
  }
  function pick(value) {
    if (st.lock) return;
    st.lock = true;
    tick();
    answer(value);
    var buttons = view.querySelectorAll("[data-pick]");
    for (var i = 0; i < buttons.length; i++) {
      var on = String(value) === buttons[i].getAttribute("data-pick");
      buttons[i].classList.toggle("ls-sel", on);
      buttons[i].setAttribute("aria-checked", on ? "true" : "false");
    }
    setTimeout(next, 300);
  }
  function next() {
    if (st.i < st.list.length - 1) {
      st.i++;
      keep();
      draw(item(), true);
    } else finish();
  }
  function prev() {
    if (st.lock) return;
    if (st.screen === "consent") { go(st.then === "resume" ? "again" : "start", false); return; }
    if (st.screen === "declined") { go("consent", true); return; }
    if (st.screen === "id") { if (!st.standalone) go("consent", true); return; }
    if (st.screen !== "flow") return;
    if (st.i > 0) {
      st.i--;
      keep();
      draw(item(), true);
    } else if (st.form === "pre" && !st.resumed) go("id", true);
  }

  /** The rows of a finished form: every coded answer in one row, each typed comment in a row of its own. */
  function rowsOf(form) {
    var rec = record(st.code), now = stamp(), rows = [], detail = { form: form, v: FORM_VERSION }, times = [];
    function row(type, values) {
      var n = rec.seq++;
      rows.push({ kind: "event", row_seq: n, client_time: now, schema: 1, mode: st.mode, build: buildLabel(), code: st.code, session: rec.session,
        run: "", seq: n, day: 0, type: type, detail: JSON.stringify(values) });
    }
    st.list.forEach(function (it) {
      if (it.t !== "choice" && it.t !== "likert") return;
      var value = st.ans[it.id];
      detail[it.id] = value === undefined || value === "" ? "" : (it.t === "choice" ? it.c[value] : value);
      times.push(st.ms[it.id] || 0);
    });
    detail.ms = times.join("-");
    detail.secs = Math.round((Date.now() - st.began) / 1000);
    row("survey", detail);
    st.list.forEach(function (it) {
      if (it.t !== "text") return;
      // Control characters would only swell the stored line; the receiver takes at most 4,000 characters of detail.
      var text = String(st.ans[it.id] || "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/^\s+|\s+$/g, "").slice(0, 1000);
      if (!text) return;
      var values = { form: form, item: it.id, text: text };
      while (JSON.stringify(values).length > 3900) values.text = values.text.slice(0, values.text.length - 100);
      row("survey_comment", values);
    });
    return rows;
  }
  function finish() {
    var rec = record(st.code), form = st.form, rows = rowsOf(form);
    var body = { schema: 1, mode: st.mode, build: buildLabel(), code: st.code, session: rec.session, batch: uuid(), sent_at: stamp(), rows: rows };
    rec[form] = stamp();
    rec.draft = null;
    persist();
    enqueue(body, form);
    if (form === "pre" && !st.standalone) { launch("study"); return; }
    // The last questionnaire waits a moment for the receiver's word, so that "Saved" is true when it shows.
    go("saving", false);
    settled(body.batch, SAVE_WAIT_MS, function (sent) {
      if (st.screen !== "saving") return;
      if (!sent) { go("kept", false); return; }
      go("saved", true);
      if (!st.standalone) setTimeout(function () { if (st.screen === "saved") afterPost(); }, 1500);
    });
  }
  /** After the last questionnaire: back to the game, or, where a reload came in the middle of it, the game starts now. */
  function afterPost() {
    if (st.standalone) return;
    if (st.launched) close(); else launch("study");
  }

  // ---- Sending: one post a questionnaire, kept in this browser until the receiver acknowledges it ----

  var sending = false, retryTimer = 0, notBefore = 0, watching = false, watchers = [];
  var WAITS = [2, 4, 8, 15, 30, 60];

  function endpoint() {
    var fixed = window.LOB_STUDY_ENDPOINT, next = window.lobNextPlaytestBatch, tail = window.lobPlaytestTail;
    var live = (typeof fixed === "string" && fixed) || (next && next.endpoint) || (tail && tail.endpoint) || "";
    if (live && ENDPOINT_RE.test(live) && live !== store.endpoint) {
      store.endpoint = live;
      persist();
    }
    return ENDPOINT_RE.test(store.endpoint || "") ? store.endpoint : "";
  }
  function enqueue(body, form) {
    queue.push({ batch: body.batch, code: body.code, form: form, mode: body.mode, at: Date.now(), tries: 0, dead: false, body: JSON.stringify(body) });
    persistQueue();
    flush();
  }
  function pending() { return queue.filter(function (entry) { return !entry.dead; }); }
  /** Calls back with true once the batch is acknowledged, or with false after <wait> ms or when the receiver refuses it. */
  function settled(batch, wait, then) {
    var over = false;
    function end(sent) {
      if (over) return;
      over = true;
      clearTimeout(timer);
      watchers.splice(watchers.indexOf(watch), 1);
      then(sent);
    }
    function watch() {
      var entry = queue.filter(function (e) { return e.batch === batch; })[0];
      if (!entry) end(true);
      else if (entry.dead) end(false);
    }
    var timer = setTimeout(function () { end(false); }, wait);
    watchers.push(watch);
    watch();
  }
  function tell() { watchers.slice().forEach(function (watch) { watch(); }); }

  function post(entry) {
    if (MOCK && MOCK.post) return MOCK.post(JSON.parse(entry.body));
    var address = endpoint();
    if (!address || !window.fetch) return Promise.resolve(null);
    var control = window.AbortController ? new AbortController() : null;
    // Longer than the receiver's 20 s wait for its lock, as the game's own posts allow.
    var timer = setTimeout(function () { if (control) control.abort(); }, 30000);
    return window.fetch(address, {
      method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: entry.body,
      credentials: "omit", cache: "no-store", redirect: "follow", signal: control ? control.signal : undefined
    }).then(function (response) { return response.text(); }).then(function (text) {
      clearTimeout(timer);
      try { return JSON.parse(text); } catch (error) { return null; }
    }, function () {
      clearTimeout(timer);
      return null;
    });
  }
  function flush() {
    if (sending || Date.now() < notBefore) return;
    var entry = pending()[0];
    if (!entry) return;
    if (!MOCK && !endpoint()) return; // the game has not shown the receiver's address yet; watchEndpoint() calls again
    sending = true;
    clearTimeout(retryTimer);
    post(entry).then(function (reply) {
      sending = false;
      if (reply && reply.ok === true) {
        queue = queue.filter(function (e) { return e.batch !== entry.batch; });
      } else if (reply && reply.ok === false && reply.retry === false) {
        entry.dead = true; // refused as invalid: kept for "Download my answers", never sent again
      } else {
        entry.tries++;
        var wait = WAITS[Math.min(entry.tries - 1, WAITS.length - 1)] * (0.8 + 0.4 * Math.random()) * 1000;
        notBefore = Date.now() + wait;
        retryTimer = setTimeout(flush, wait + 20);
        persistQueue();
        tell();
        return;
      }
      persistQueue();
      tell();
      flush();
    });
  }
  /** The game publishes the receiver's address with its first queued rows; from then on the waiting posts go out. */
  function watchEndpoint() {
    if (watching) return;
    watching = true;
    setInterval(function () { if (pending().length && endpoint()) flush(); }, 2000);
    window.addEventListener("online", function () { notBefore = 0; flush(); });
  }
  // A closing tab hands the waiting posts to the browser, as the game does with its own; the receiver drops a batch it already has.
  window.addEventListener("pagehide", function () {
    var address = MOCK ? "" : endpoint();
    if (!address || !navigator.sendBeacon) return;
    pending().forEach(function (entry) {
      try {
        navigator.sendBeacon(address, new Blob([entry.body], { type: "text/plain;charset=utf-8" }));
      } catch (error) {
        // The post stays in storage for the next visit.
      }
    });
  });
  function download() {
    var link = null, address = null;
    try {
      var bodies = queue.map(function (entry) { return JSON.parse(entry.body); });
      address = URL.createObjectURL(new Blob([JSON.stringify(bodies, null, 1)], { type: "application/json;charset=utf-8" }));
      link = document.createElement("a");
      link.href = address;
      link.download = "lob-answers-" + (st.code || "study") + ".json";
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
    } catch (error) {
      // A refused download cannot stop the session.
    } finally {
      if (link && link.parentNode) link.parentNode.removeChild(link);
      if (address) setTimeout(function () { URL.revokeObjectURL(address); }, 30000);
    }
  }

  // ---- Starting the game ----

  /**
   * Fetches the files the page names (the game's code) while the first questionnaire is answered, so that the browser's cache
   * has them when the game starts. The data file is not among them: at about 60 MB no browser's cache keeps it.
   */
  function prefetch() {
    var files = st.hooks && st.hooks.files ? st.hooks.files.filter(function (f) { return !!f; }) : [];
    if (st.prefetched || !files.length || !window.fetch) return;
    st.prefetched = true;
    function drain(response) {
      if (!response.body || !response.body.getReader) return response.arrayBuffer();
      var reader = response.body.getReader();
      function pump() { return reader.read().then(function (part) { return part.done ? null : pump(); }); }
      return pump();
    }
    function one() {
      var file = files.shift();
      if (file) window.fetch(file).then(drain).then(one, one);
    }
    one();
  }
  /**
   * kind: "study" (the ID made here, its mode the session's), "demo" (a tryout without questions), "test" (a test ID that skipped),
   * "off" (a No to the consent script: the game's own mode in which nothing is sent, and no questionnaire).
   */
  function launch(kind) {
    st.launched = true;
    st.flow = kind === "study";
    if (kind === "demo") setLink("tryout", "", { survey: "off", entry: null });
    else if (kind === "test") setLink("test", st.code, { survey: "off", entry: "skip" });
    else if (kind === "off") setLink("off", "", { survey: "off", entry: null });
    else setLink(st.mode, st.code, { entry: "skip" });
    go("loading", false);
    var shownAt = Date.now(), over = false, poll = 0;
    function read() {
      if (over) return;
      var state = document.documentElement.getAttribute("data-lob-state"), bar = document.querySelector("#unity-progress-bar-empty");
      var percent = bar ? parseInt(bar.getAttribute("aria-valuenow"), 10) || 0 : 0;
      var text = $("#lob-study-loadtxt");
      if (text) text.textContent = percent >= 90 ? "Starting the game…" : "Loading the site… " + percent + "%";
      if (state === "error") {
        // The page's own error panel must show.
        over = true;
        clearInterval(poll);
        close();
      } else if (state === "ready") {
        over = true;
        clearInterval(poll);
        setTimeout(function () { if (st.screen === "loading") close(); }, Math.max(0, 900 - (Date.now() - shownAt)));
      }
    }
    poll = setInterval(read, 200);
    watchEndpoint();
    try {
      st.hooks.start();
    } catch (error) {
      over = true;
      clearInterval(poll);
      close();
    }
  }

  // ---- The game's questionnaire button ----

  /** Opens the last questionnaire on top of the game. True when this file has answered the press. */
  function openPost() {
    if (st.open && st.screen !== "" && st.screen !== "done" && st.screen !== "none") return true; // a screen is already up
    if (!st.flow || !st.code) { note("none"); return true; }
    var rec = record(st.code);
    if (rec.post) { note("done"); return true; }
    beginForm("post");
    return true;
  }
  var nativeOpen = window.open;
  window.open = function (url) {
    if (typeof url === "string" && POST_MARK.test(url)) {
      try {
        if (openPost()) return null;
      } catch (error) {
        // Whatever failed, the questionnaire still opens: in a new tab, on its own.
      }
    }
    return nativeOpen.apply(window, arguments);
  };

  // ---- Input ----

  function onClick(e) {
    var button = e.target && e.target.closest ? e.target.closest("button") : null;
    if (!button || button.disabled || !root.contains(button)) return;
    if (button.classList.contains("ls-sound")) { store.sound = store.sound === false; persist(); chrome(); tick(); return; }
    if (button.classList.contains("ls-back")) { tick(); prev(); return; }
    if (button.classList.contains("ls-skip")) { if (!st.lock) { answer(""); next(); } return; }
    if (button.hasAttribute("data-color")) { st.color = +button.getAttribute("data-color"); tick(); idChanged(); return; }
    if (button.hasAttribute("data-pick")) { pick(+button.getAttribute("data-pick")); return; }
    var act = button.getAttribute("data-act");
    if (!act || st.lock) return;
    tick();
    if (act === "begin") { st.then = "id"; go("consent", true); }
    else if (act === "agree") agreed();
    else if (act === "decline") { st.consent = null; go("declined", true); }
    else if (act === "playoff") launch("off");
    else if (act === "demo") launch("demo");
    else if (act === "idgo") idChosen();
    else if (act === "testskip") { st.code = codeNow(); if (st.code) launch("test"); }
    else if (act === "resume") resume();
    else if (act === "other") { st.color = -1; st.digits = ""; st.code = ""; st.consent = null; st.then = "id"; go("consent", true); }
    else if (act === "next") next();
    else if (act === "textnext") { answer(String($("#lob-study-text").value || "")); next(); }
    else if (act === "close") afterPost();
    else if (act === "download") download();
  }
  function onKey(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var tag = e.target && e.target.tagName ? e.target.tagName : "";
    if (tag === "TEXTAREA" || tag === "INPUT") {
      if (tag === "INPUT" && e.key === "Enter" && st.screen === "id") idChosen();
      return;
    }
    if (st.screen !== "flow" || st.lock) return;
    var it = st.list[st.i], key = String(e.key || "").toLowerCase();
    if (key === "arrowleft") { prev(); return; }
    if (tag === "BUTTON") return; // Enter and Space press the focused button themselves
    if (it.t === "intro" && key === "enter") { tick(); next(); return; }
    if (it.t === "choice") {
      var index = "abcde".indexOf(key) >= 0 ? "abcde".indexOf(key) : "12345".indexOf(key);
      if (index >= 0 && index < it.o.length) pick(index);
    }
    if (it.t === "likert" && "12345".indexOf(key) >= 0 && key.length === 1) pick(+key);
  }
  // Registered before the game exists, in the capture phase at the window: while a screen of this file is up no key reaches Unity,
  // so it cannot cancel typing into the comment box; once the screens are gone every key is the game's again.
  ["keydown", "keypress", "keyup"].forEach(function (type) {
    window.addEventListener(type, function (e) {
      if (!st.open) return;
      e.stopImmediatePropagation();
      if (type === "keydown") onKey(e);
    }, true);
  });

  // ---- The page's call ----

  /**
   * Called by the page where it used to start Unity. hooks.start() starts Unity; hooks.files are the files to fetch early.
   * True: this file shows its screens and calls hooks.start() itself. False: a tester's link, the page starts Unity now.
   * The link decides: survey=post is the last questionnaire alone; survey=off, or mode=off, mode=test or a walk flag without
   * survey=on, is a tester's link; every other link is a study session's (Demo and a test ID's skip are offered on its screens).
   */
  function begin(hooks) {
    var p = params(), mode = String(p.get("mode") || "").toLowerCase(), survey = String(p.get("survey") || "").toLowerCase(), walk = false;
    p.forEach(function (value, name) { if (name.indexOf("walk") === 0) walk = true; });
    st.hooks = hooks || {};
    if (survey === "post") {
      // The questionnaire on its own, in a tab of its own: the game is never loaded here.
      var last = parseId(p.get("id") || store.last);
      st.standalone = true;
      st.flow = true;
      if (last) { st.color = last.color; st.digits = last.digits; }
      st.mode = last && store.ids[COLORS[last.color][1] + last.digits] && store.ids[COLORS[last.color][1] + last.digits].mode === "test" ? "test" : "study";
      watchEndpoint();
      go("id", false);
      return true;
    }
    if (survey === "off" || (survey !== "on" && (walk || mode === "off" || mode === "test"))) {
      watchEndpoint(); // posts left over from an earlier visit still go out
      return false;
    }
    st.mode = mode === "test" ? "test" : "study";
    var given = parseId(p.get("id"));
    if (given) {
      st.color = given.color;
      st.digits = given.digits;
      var code = COLORS[given.color][1] + given.digits, rec = store.ids[code];
      if (rec && (preStands(rec) || (rec.draft && rec.draft.form === "post")) && (rec.mode || "study") === st.mode) {
        st.code = code;
        go("again", false);
        return true;
      }
    }
    go("start", false);
    return true;
  }

  // ---- A sound the browser cannot decode (version 3) ----
  // Unity plays on without such a sound: its own audio code marks the clip and goes on. But it leaves the promise of
  // decodeAudioData alone, the browser reports the failed decode as an unhandled rejection, and Unity's loader hands every
  // unhandled rejection on the page to the template's error panel. Met on W18: a browser that could not decode the new click
  // showed "The game stopped." at the first button, and Reload met the same sound again. This listener is on the window before
  // the loader's, so the loader never hears of a failed sound. Every other failure reaches the panel as before.
  function soundFailure(reason) {
    var name = reason && reason.name ? String(reason.name) : "";
    var text = reason ? String(reason.message || reason) : "";
    return name === "EncodingError" || /decod\w* audio|audio data|decodeAudioData/i.test(text);
  }
  window.addEventListener("unhandledrejection", function (event) {
    if (!soundFailure(event.reason)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    try {
      window.console.warn("Line of Balance: this browser could not decode a sound. The game goes on without it. (" + String(event.reason) + ")");
    } catch (error) { /* no console */ }
  }, true);

  window.lobStudy = { begin: begin, version: FORM_VERSION, page: PAGE_VERSION };
  if (MOCK) {
    // The prototype page's shortcuts. A build never defines LOB_STUDY_MOCK.
    window.lobStudy.dev = {
      state: st, store: store, queue: function () { return queue; }, script: SCRIPT,
      // As after a played session: an ID, the first questionnaire behind it, the last one not yet answered.
      arm: function () {
        if (!st.code) { st.color = 5; st.digits = "4821"; st.code = "BLU4821"; }
        st.flow = true;
        st.launched = true;
        record(st.code).post = "";
        record(st.code).draft = null;
      },
      go: function (name) {
        if (name === "pre" || name === "post") {
          window.lobStudy.dev.arm();
          st.launched = name === "post";
          beginForm(name);
        } else if (name === "loading") launch("study");
        else go(name, false);
      },
      close: close
    };
  }
})();
