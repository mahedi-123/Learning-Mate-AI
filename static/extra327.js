/* Learning Mate AI — CSE 327 additions: written exam with AI grading + weak topics, concept map,
   study room (watch together, chat, @ai), YouTube playlist import. Uses the helpers of index.html
   (api, t, ic, esc, fmt, seek, now, cur, player, setTab, studyTool, openVid, loadLib, toast). */
(function () {
  Object.assign(I18N.en, {
    tExam: "Written exam", sExamD: "Answer in your own words; AI marks it",
    tMap: "Concept map", sMapD: "See how the ideas connect",
    tRoom: "Room",
    examTitle: "WRITTEN EXAM FROM THIS VIDEO", examMake: "Make exam", examN: "questions",
    examAns: "Write your answer…", examGrade: "Grade my answer", examScore: "Score",
    examCovered: "covered", examMissing: "missing", examWeakSaved: "Saved to your weak topics",
    weakTitle: "YOUR WEAK TOPICS", weakEmpty: "No weak topics yet. Low exam scores are saved here so you can revise them.",
    weakLogin: "Log in to keep a list of your weak topics.",
    mapTitle: "CONCEPT MAP", mapMake: "Build concept map", mapHint: "Click a concept to jump to where the video explains it.",
    mapEmpty: "Could not build a map for this video.",
    roomTitle: "STUDY ROOM", roomSub: "Study together: everyone in the same room sees the same video moment and the chat. Write @ai and a question to ask the lecture.",
    roomCode: "Room code (e.g. cse327)", roomName: "Your name", roomJoin: "Join", roomLeave: "Leave",
    roomSync: "Bring everyone to my time", roomFollow: "Follow the room", roomMsg: "Message… (@ai your question)",
    roomOnline: "online", roomJoined: "You joined room", roomOpen: "Open a video first, then everyone can follow it.",
    roomNotLib: "This video is not in the library on this site.",
    deep: "Deep thinking", deepT: "A stronger AI writes the answer (a little slower)", adminBtn: "Admin", myData: "আমার data download", delAcct: "Account delete", delAsk: "এতে তোমার account, notes, cards আর history চিরতরে মুছে যাবে। নিশ্চিত করতে তোমার email লেখো:", delDone: "Account মুছে ফেলা হয়েছে", myData: "Download my data", delAcct: "Delete account", delAsk: "This deletes your account, notes, cards and history for ever. Type your email to confirm:", delDone: "Account deleted",
    plFound: "Playlist: {n} videos", plAdding: "Adding {i} / {n}…", plDone: "Playlist added: {n} videos", plFail: "failed"
  });
  Object.assign(I18N.bn, {
    tExam: "লিখিত পরীক্ষা", sExamD: "নিজের ভাষায় উত্তর লেখো; AI নম্বর দেবে",
    tMap: "Concept map", sMapD: "ধারণাগুলো কীভাবে যুক্ত, দেখো",
    tRoom: "রুম",
    examTitle: "এই VIDEO থেকে লিখিত পরীক্ষা", examMake: "পরীক্ষা বানাও", examN: "টা প্রশ্ন",
    examAns: "তোমার উত্তর লেখো…", examGrade: "উত্তর যাচাই করো", examScore: "নম্বর",
    examCovered: "আছে", examMissing: "নেই", examWeakSaved: "দুর্বল topic-এর তালিকায় রাখা হলো",
    weakTitle: "তোমার দুর্বল TOPIC", weakEmpty: "এখনো কোনো দুর্বল topic নেই। পরীক্ষায় কম নম্বর পেলে এখানে জমা হবে, যাতে আবার পড়তে পারো।",
    weakLogin: "দুর্বল topic-এর তালিকা রাখতে log in করো।",
    mapTitle: "CONCEPT MAP", mapMake: "Concept map বানাও", mapHint: "কোনো concept-এ click করলে video সেই জায়গায় চলে যাবে।",
    mapEmpty: "এই video-র map বানানো গেল না।",
    roomTitle: "STUDY ROOM", roomSub: "একসাথে পড়ো: একই রুমে সবাই video-র একই মুহূর্ত আর chat দেখবে। Lecture-কে প্রশ্ন করতে @ai লিখে প্রশ্ন লেখো।",
    roomCode: "রুম code (যেমন cse327)", roomName: "তোমার নাম", roomJoin: "যোগ দাও", roomLeave: "বের হও",
    roomSync: "সবাইকে আমার সময়ে আনো", roomFollow: "রুমকে follow করো", roomMsg: "মেসেজ… (@ai তোমার প্রশ্ন)",
    roomOnline: "online", roomJoined: "তুমি রুমে যোগ দিয়েছ", roomOpen: "আগে একটা video খোলো, তারপর সবাই সেটা follow করতে পারবে।",
    roomNotLib: "এই video এই সাইটের library-তে নেই।",
    deep: "গভীর চিন্তা", deepT: "আরও শক্তিশালী AI উত্তর লিখবে (একটু ধীরে)", adminBtn: "Admin",
    plFound: "Playlist: {n}টা video", plAdding: "যোগ হচ্ছে {i} / {n}…", plDone: "Playlist যোগ হয়েছে: {n}টা video", plFail: "হয়নি"
  });

  const $ = id => document.getElementById(id);
  const css = document.createElement("style");
  css.textContent = `.stbar{grid-template-columns:repeat(3,1fr)!important}
  .exq textarea{width:100%;min-height:90px;margin-top:8px;resize:vertical}
  .rub{margin:8px 0 0;padding-left:18px} .rub li.ok{color:var(--ok)} .rub li.no{color:var(--bad)}
  #cmapBox svg{width:100%;height:auto;display:block} #cmapBox .nd{cursor:pointer} #cmapBox .nd:hover rect{stroke:var(--brand2)}
  .rmsgs{height:min(46vh,420px);overflow:auto;display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid var(--line);border-radius:12px;background:var(--panel)}
  .rm{padding:8px 10px;border-radius:10px;background:var(--panel2);max-width:92%} .rm.me{align-self:flex-end;background:var(--brandSoft)}
  .rm.ai{border:1px solid var(--brand2)} .rm b{font-size:12.5px;color:var(--muted);display:block}
  .ronline{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}
  @media (max-width:760px){.stbar{grid-template-columns:1fr 1fr!important}}`;
  document.head.appendChild(css);

  // ---------- inject UI
  $("stbar").insertAdjacentHTML("beforeend",
    '<button data-st="exam"><span><i data-i="pen" data-s="14"></i> <span data-t="tExam"></span></span><small data-t="sExamD"></small></button>' +
    '<button data-st="cmap"><span><i data-i="sparkles" data-s="14"></i> <span data-t="tMap"></span></span><small data-t="sMapD"></small></button>');
  $("tabs").insertAdjacentHTML("beforeend", '<button data-tab="room"><i data-i="user"></i> <span data-t="tRoom"></span></button>');
  $("p_quiz").insertAdjacentHTML("afterend",
    '<div class="pane hide" id="p_exam"><div class="card soft"><div class="h" data-t="examTitle"></div>' +
    '<input class="in" id="exTopic" data-tp="topicPh"><div class="row" style="margin-top:8px;justify-content:space-between">' +
    '<select class="in" id="exN" style="width:auto"><option>2</option><option selected>3</option><option>5</option></select>' +
    '<button class="btn pri" id="exBtn" data-t="examMake"></button></div></div><div id="exOut" style="margin-top:14px"></div>' +
    '<div class="card soft" style="margin-top:14px"><div class="h" data-t="weakTitle"></div><div id="weakOut" class="muted"></div></div></div>' +
    '<div class="pane hide" id="p_cmap"><div class="card soft"><div class="h" data-t="mapTitle"></div>' +
    '<div class="row" style="justify-content:space-between"><span class="muted" data-t="mapHint"></span><button class="btn pri" id="mapBtn" data-t="mapMake"></button></div></div>' +
    '<div id="cmapBox" style="margin-top:14px"></div></div>' +
    '<div class="pane hide" id="p_room"><div class="card soft"><div class="h" data-t="roomTitle"></div><div class="muted" data-t="roomSub"></div>' +
    '<div class="row" style="margin-top:10px;flex-wrap:wrap"><input class="in" id="rCode" data-tp="roomCode" style="flex:1;min-width:120px">' +
    '<input class="in" id="rName" data-tp="roomName" style="flex:1;min-width:120px"><button class="btn pri" id="rJoin" data-t="roomJoin"></button></div></div>' +
    '<div id="rBody" class="hide" style="margin-top:12px"><div class="row" style="justify-content:space-between;flex-wrap:wrap">' +
    '<b id="rTitle"></b><div class="row"><button class="btn sm" id="rSync" data-t="roomSync"></button>' +
    '<label class="tog"><input type="checkbox" id="rFollow" checked><span data-t="roomFollow"></span></label></div></div>' +
    '<div class="ronline" id="rOnline"></div><div class="rmsgs" id="rMsgs"></div>' +
    '<div class="row" style="margin-top:8px;flex-wrap:nowrap"><input class="in" id="rText" data-tp="roomMsg"><button class="btn pri" id="rSend"><i data-i="send"></i></button></div></div></div>');
  applyLang(); applyIcons();

  // ---------- tabs
  const baseSetTab = setTab;
  setTab = function (tab) {
    baseSetTab(tab);
    $("p_exam").classList.toggle("hide", !(tab === "study" && studyTool === "exam"));
    $("p_cmap").classList.toggle("hide", !(tab === "study" && studyTool === "cmap"));
    $("p_room").classList.toggle("hide", tab !== "room");
    if (tab === "study" && studyTool === "exam") loadWeak();
  };
  document.querySelectorAll("#stbar button").forEach(b => b.onclick = () => {
    studyTool = b.dataset.st; document.querySelectorAll("#stbar button").forEach(x => x.classList.toggle("on", x === b)); setTab("study");
  });
  document.querySelectorAll("#tabs button").forEach(b => b.onclick = () => setTab(b.dataset.tab));
  const busyEl = id => { $(id).innerHTML = '<div class="card"><div class="row"><span class="spin"></span><span class="muted">' + t("working") + "</span></div></div>"; };
  const err = (id, e) => { $(id).innerHTML = '<div class="card" style="border-color:var(--bad)"><span class="badge bad">' + t("error") + "</span> " + esc(tMsg ? tMsg(e.message) : e.message) + "</div>"; };
  const chip = (s) => '<span class="chip" onclick="seek(' + (+s || 0) + ')">' + ic("play", 10) + " " + fmt(s) + "</span>";

  // ---------- written exam
  let exam = [];
  $("exBtn").onclick = async () => {
    if (!cur) return; busyEl("exOut");
    try {
      const d = await api("/api/exam", { video_id: cur.video_id, n: +$("exN").value, topic: $("exTopic").value || "" });
      exam = d.questions || [];
      $("exOut").innerHTML = exam.length ? exam.map((q, i) => '<div class="card fade exq" style="margin-bottom:10px"><b>' + (i + 1) + ". " + esc(q.q) + "</b> " + chip(q.start) +
        '<textarea class="in" id="exA' + i + '" data-tp="examAns" placeholder="' + esc(t("examAns")) + '"></textarea>' +
        '<div class="row" style="justify-content:flex-end;margin-top:8px"><button class="btn pri sm" data-g="' + i + '">' + t("examGrade") + '</button></div><div id="exF' + i + '"></div></div>').join("")
        : '<div class="card"><span class="badge warn">' + t("quizFail") + "</span></div>";
      document.querySelectorAll("#exOut [data-g]").forEach(b => b.onclick = () => gradeQ(+b.dataset.g, b));
    } catch (e) { err("exOut", e); }
  };
  async function gradeQ(i, btn) {
    const q = exam[i], ans = $("exA" + i).value.trim(); if (!ans) { $("exA" + i).focus(); return; }
    btn.disabled = true; $("exF" + i).innerHTML = '<div class="row" style="margin-top:8px"><span class="spin"></span><span class="muted">' + t("working") + "</span></div>";
    try {
      const d = await api("/api/exam/grade", { video_id: cur.video_id, q: q.q, rubric: q.rubric, answer: ans, topic: q.topic, start: q.start });
      const sc = d.score, cls = sc >= 7 ? "ok" : sc >= 4 ? "warn" : "bad";
      $("exF" + i).innerHTML = '<div style="margin-top:10px"><span class="badge ' + cls + '">' + t("examScore") + ": " + sc + " / 10</span> " + esc(d.feedback) +
        '<ul class="rub">' + q.rubric.map((r, k) => '<li class="' + ((d.covered || []).includes(k + 1) ? "ok" : (d.missing || []).includes(k + 1) ? "no" : "") + '">' +
          ((d.covered || []).includes(k + 1) ? "✓ " : (d.missing || []).includes(k + 1) ? "✗ " : "") + esc(r) + "</li>").join("") + "</ul>" +
        (d.weak_saved ? '<div class="muted" style="margin-top:6px">' + t("examWeakSaved") + "</div>" : "") + "</div>";
      if (d.weak_saved) loadWeak();
    } catch (e) { $("exF" + i).innerHTML = '<span class="badge bad">' + esc(e.message) + "</span>"; }
    btn.disabled = false;
  }
  async function loadWeak() {
    if (!me.user) { $("weakOut").textContent = t("weakLogin"); return; }
    try {
      const d = await api("/api/weak"); const it = d.items || [];
      $("weakOut").innerHTML = it.length ? it.map(w => '<div class="row" style="justify-content:space-between;margin:4px 0"><span>' + esc(w.topic) + ' <span class="badge bad">' + (+w.score).toFixed(0) + "/10</span></span>" +
        (cur && w.video_id === cur.video_id ? chip(w.start) : '<span class="chip" onclick="openVid(\'' + esc(w.video_id) + '\')">' + ic("film", 10) + "</span>") + "</div>").join("") : t("weakEmpty");
    } catch (e) { $("weakOut").textContent = e.message; }
  }

  // ---------- concept map
  $("mapBtn").onclick = async () => {
    if (!cur) return; busyEl("cmapBox");
    try {
      const d = await api("/api/concept_map", { video_id: cur.video_id });
      const N = d.nodes || []; if (!N.length) { $("cmapBox").innerHTML = '<div class="card">' + t("mapEmpty") + "</div>"; return; }
      const W = 640, H = 460, cx = W / 2, cy = H / 2, pos = {};
      N.forEach((n, i) => { if (i === 0) pos[n.id] = [cx, cy]; else { const a = (i - 1) / (N.length - 1) * Math.PI * 2 - Math.PI / 2; pos[n.id] = [cx + Math.cos(a) * 235, cy + Math.sin(a) * 170]; } });
      let s = '<svg viewBox="0 0 ' + W + " " + H + '" xmlns="http://www.w3.org/2000/svg"><defs><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#7c5cff"/></marker></defs>';
      (d.edges || []).forEach(e => { const a = pos[e.from], b = pos[e.to]; if (!a || !b) return;
        s += '<line x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '" stroke="#7c5cff" stroke-opacity=".55" stroke-width="1.6" marker-end="url(#ar)"/>' +
          (e.label ? '<text x="' + (a[0] + b[0]) / 2 + '" y="' + ((a[1] + b[1]) / 2 - 4) + '" text-anchor="middle" font-size="10.5" fill="var(--muted)">' + esc(e.label) + "</text>" : ""); });
      N.forEach((n, i) => { const p = pos[n.id], w = Math.min(170, 26 + n.label.length * 7.2), h = 30;
        s += '<g class="nd" onclick="seek(' + n.start + ')"><rect x="' + (p[0] - w / 2) + '" y="' + (p[1] - h / 2) + '" width="' + w + '" height="' + h + '" rx="15" fill="' + (i ? "var(--panel2)" : "var(--brand)") + '" stroke="' + (i ? "#22d3ee" : "#a78bfa") + '" stroke-width="1.5"/>' +
          '<text x="' + p[0] + '" y="' + (p[1] + 4.5) + '" text-anchor="middle" font-size="12.5" font-weight="600" fill="' + (i ? "var(--text)" : "#fff") + '">' + esc(n.label) + "</text><title>" + fmt(n.start) + "</title></g>"; });
      $("cmapBox").innerHTML = '<div class="card fade">' + s + "</svg></div>";
    } catch (e) { err("cmapBox", e); }
  };

  // ---------- study room
  let room = null, seq = 0, timer = null, lastAt = 0, skew = 0;
  try { $("rName").value = localStorage.getItem("lm_room_name") || ""; $("rCode").value = localStorage.getItem("lm_room") || ""; } catch (_) {}
  const myName = () => $("rName").value.trim() || (me.user && (me.user.name || me.user.email.split("@")[0])) || "guest";
  $("rJoin").onclick = () => {
    if (room) { clearInterval(timer); room = null; $("rBody").classList.add("hide"); $("rJoin").textContent = t("roomJoin"); return; }
    const c = $("rCode").value.trim().toLowerCase().replace(/[^a-z0-9_-]/g, ""); if (!c) { $("rCode").focus(); return; }
    try { localStorage.setItem("lm_room", c); localStorage.setItem("lm_room_name", $("rName").value.trim()); } catch (_) {}
    room = c; seq = 0; lastAt = 0; $("rMsgs").innerHTML = ""; $("rBody").classList.remove("hide"); $("rJoin").textContent = t("roomLeave");
    $("rTitle").textContent = t("roomJoined") + ": " + c; pollRoom(); timer = setInterval(pollRoom, 2000);
  };
  async function pollRoom() {
    if (!room) return;
    try {
      const d = await api("/api/room/" + encodeURIComponent(room) + "?since=" + seq + "&name=" + encodeURIComponent(myName()));
      skew = Date.now() / 1000 - d.now;
      $("rOnline").innerHTML = (d.online || []).map(n => '<span class="badge ok">' + esc(n) + "</span>").join("") + ' <span class="muted">' + t("roomOnline") + "</span>";
      (d.msgs || []).forEach(m => {
        const mine = m.who === myName() && m.kind !== "ai";
        $("rMsgs").insertAdjacentHTML("beforeend", '<div class="rm ' + (m.kind === "ai" ? "ai" : mine ? "me" : "") + '"><b>' + (m.kind === "ai" ? ic("sparkles", 11) + " " : "") + esc(m.who) + "</b>" +
          '<div style="white-space:pre-wrap">' + esc(m.text) + "</div>" + (m.refs && m.refs.length ? '<div style="margin-top:6px">' + m.refs.map(r => chip(r.start)).join("") + "</div>" : "") + "</div>");
        $("rMsgs").scrollTop = 1e9;
      });
      seq = d.seq;
      const s = d.state;
      if (s && s.at > lastAt) { lastAt = s.at; if ($("rFollow").checked && s.by !== myName()) follow(s); }
    } catch (e) { /* keep polling */ }
  }
  async function follow(s) {
    if (!cur || cur.video_id !== s.video_id) {
      if (!lib.find(v => v.video_id === s.video_id)) { toast(t("roomNotLib")); return; }
      await openVid(s.video_id); setTab("room");
      await new Promise(r => setTimeout(r, 1500));
    }
    const target = s.t + (s.playing ? Math.max(0, Date.now() / 1000 - skew - s.at) : 0);
    seek(target);
    try { if (player && cur && cur.kind === "youtube") { s.playing ? player.playVideo() : player.pauseVideo(); } } catch (_) {}
  }
  $("rSync").onclick = async () => {
    if (!room) return; if (!cur) { toast(t("roomOpen")); return; }
    let playing = true; try { playing = player && player.getPlayerState ? player.getPlayerState() === 1 : true; } catch (_) {}
    try { await api("/api/room/" + encodeURIComponent(room) + "/sync", { video_id: cur.video_id, t: now(), playing, name: myName() }); toast(t("roomSync") + " ✓"); } catch (e) { toast(e.message); }
  };
  const send = async () => {
    const txt = $("rText").value.trim(); if (!txt || !room) return; $("rText").value = "";
    try { await api("/api/room/" + encodeURIComponent(room) + "/msg", { text: txt, name: myName(), video_id: cur ? cur.video_id : "" }); pollRoom(); } catch (e) { toast(e.message); }
  };
  $("rSend").onclick = send; $("rText").onkeydown = e => { if (e.key === "Enter") send(); };

  // ---------- my data: download everything / delete the account (logged-in users only)
  setInterval(() => {
    const box = $("myDataBox"); if (box) box.classList.toggle("hide", !me.user);
    if (!me.user || box) return;
    $("meBox").insertAdjacentHTML("afterend", '<div id="myDataBox" style="display:flex;gap:6px;padding:0 12px 10px;flex-wrap:wrap"><button class="btn sm ghost" id="myDataBtn" data-t="myData"></button><button class="btn sm ghost" id="delAcctBtn" data-t="delAcct" style="color:#ef4444"></button></div>');
    applyLang();
    $("myDataBtn").onclick = async () => {
      try {
        const r = await fetch("/api/account/export", { credentials: "same-origin" }); if (!r.ok) throw new Error(r.status);
        const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(await r.json(), null, 2)], { type: "application/json" }));
        a.download = "learning-mate-my-data.json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      } catch (e) { toast(e.message); }
    };
    $("delAcctBtn").onclick = async () => {
      const em = window.prompt(t("delAsk")); if (!em) return;
      try { await api("/api/account/delete", { confirm_email: em }); toast(t("delDone")); setTimeout(() => location.reload(), 900); } catch (e) { toast(e.message); }
    };
  }, 2000);

  // ---------- admin link (only the site admin gets a 200 here)
  setTimeout(async () => {
    try {
      const r = await fetch("/api/admin/overview", { credentials: "same-origin" });
      if (r.ok && !$("adminLink")) {
        $("themeBtn").insertAdjacentHTML("beforebegin", '<a class="btn ghost" id="adminLink" href="/admin"><i data-i="gauge"></i> <span data-t="adminBtn"></span></a>');
        applyLang(); applyIcons();
      }
    } catch (_) {}
  }, 2500);

  // ---------- YouTube playlist import (paste a link with ?list=...)
  const baseIndexUrl = indexUrl;
  indexUrl = async function (u) {
    if (!/[?&]list=[\w-]+/.test(u || "")) return baseIndexUrl(u);
    const st = $("status");
    try {
      st.innerHTML = t("starting") + '<div class="prog"><i></i></div>';
      const d = await api("/api/playlist", { url: u }); const it = d.items || [];
      st.innerHTML = esc(d.title) + " · " + t("plFound", { n: it.length });
      let ok = 0;
      for (let i = 0; i < it.length; i++) {
        st.innerHTML = esc(d.title) + " · " + t("plAdding", { i: i + 1, n: it.length }) + '<div class="prog"><i style="width:' + Math.round(i / it.length * 100) + '%"></i></div>';
        try {
          let j = await api("/api/index", { url: "https://www.youtube.com/watch?v=" + it[i].video_id });
          for (let k = 0; k < 90 && j.status === "running"; k++) { await new Promise(r => setTimeout(r, 2000)); j = await api("/api/job/" + it[i].video_id); }
          if (j.status === "done") ok++;
        } catch (_) {}
      }
      st.innerHTML = '<span class="badge ok">' + t("plDone", { n: ok }) + "</span>" + (ok < it.length ? ' <span class="badge bad">' + (it.length - ok) + " " + t("plFail") + "</span>" : "");
      $("url").value = ""; try { loadLib(); } catch (_) {}
    } catch (e) { st.innerHTML = '<span class="badge bad">' + esc(e.message) + "</span>"; }
  };
})();
