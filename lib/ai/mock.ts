// Scripted offline "AI" (AI_MOCK=1 or no API key). It reads the passages in the prompt and builds grounded,
// well-formed JSON from them, so every feature of the app can be demoed and tested without an API key.
const J = (o: any) => JSON.stringify(o);
const passages = (u: string): { i: number; head: string; text: string }[] => {
  const out: any[] = [];
  const re = /^\[(\w*?)(\d+)\]\s*(?:\(([^)]*)\))?\s*(.*)$/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(u))) out.push({ i: parseInt(m[2], 10), head: m[3] || "", text: m[4] });
  return out;
};
const cut = (s: string, n = 150) => { s = s.replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n).replace(/\s\S*$/, "") + "…" : s; };

export async function mockChat(system: string, user: string): Promise<string> {
  const s = system.toLowerCase();
  const P = passages(user);
  if (s.includes("rewrite search queries")) {
    const q = (user.match(/User question[^:]*:\s*(.*)/)?.[1] || "").trim();
    return J({ queries: [q, q + " definition"], sub_questions: [], hypothetical: q });
  }
  if (s.includes("relevance judge")) return J({ relevant: P.map((p) => p.i).slice(0, 5) });
  if (s.includes("only from the numbered evidence")) {
    const pts = P.slice(0, 4).map((p) => ({ text: cut(p.text, 160), cites: [p.i] }));
    return J({ title: "Answer from the lecture", summary: cut(P.map((p) => p.text).join(" "), 220),
      sections: pts.length ? [{ heading: "Key points", points: pts }] : [] });
  }
  if (s.includes("fact verifier")) {
    const n = parseInt(user.match(/exactly (\d+) claims/)?.[1] || "0", 10);
    return J({ results: Array(n).fill("yes") });
  }
  if (s.includes("split a lecture transcript into chapters")) {
    const idx = P.map((p) => p.i), step = Math.max(1, Math.ceil(idx.length / 4));
    return J({ summary: cut(P.slice(0, 3).map((p) => p.text).join(" "), 260),
      chapters: idx.filter((_, k) => k % step === 0).map((i, k) => ({ start: i, title: `Part ${k + 1}: ` + cut(P.find((p) => p.i === i)!.text, 36), gist: cut(P.find((p) => p.i === i)!.text, 110) })) });
  }
  if (s.includes("exam-ready study notes")) {
    return J({ key_points: P.slice(0, 7).map((p) => ({ text: cut(p.text, 130), passage: p.i })),
      terms: P.slice(0, 4).map((p) => ({ term: cut(p.text, 22), meaning: cut(p.text, 90) })), takeaway: cut(P[0]?.text || "", 120) });
  }
  if (s.includes("you are an examiner")) {
    const mcq = P.slice(0, 5).map((p, k) => {
      const wrong = P.filter((x) => x.i !== p.i).slice(0, 3).map((x) => cut(x.text, 60));
      while (wrong.length < 3) wrong.push("None of these");
      const opts = [cut(p.text, 60), ...wrong]; const a = k % 4; [opts[0], opts[a]] = [opts[a], opts[0]];
      return { q: `Which statement is made in the lecture around ${p.head.split(",").pop()?.trim() || "this point"}?`, options: opts, answer: a, explanation: cut(p.text, 120), topic: cut(p.text, 22), source: p.i };
    });
    const written = P.slice(5, 7).map((p) => ({ q: "Explain in your own words: " + cut(p.text, 50), model_answer: cut(p.text, 200), rubric: [cut(p.text, 40)], marks: 5, topic: cut(p.text, 22), source: p.i }));
    return J({ mcq, written: written.length ? written : [{ q: "Summarize the lecture in 2 sentences.", model_answer: cut(P[0]?.text || "", 200), rubric: ["main idea"], marks: 5, topic: "summary", source: P[0]?.i ?? 0 }] });
  }
  if (s.includes("fair examiner")) {
    const n = (user.match(/### Q\d+/g) || []).length;
    return J({ grades: Array.from({ length: n }, (_, k) => ({ q: k + 1, score: 3, feedback: "Good attempt. Mention the key points from the lecture passage to get full marks." })) });
  }
  if (s.includes("concept map")) {
    const ps = P.slice(0, 10);
    return J({ nodes: ps.map((p, k) => ({ id: "n" + k, label: cut(p.text, 22), passage: p.i, level: k === 0 ? 1 : k < 4 ? 2 : 3 })),
      edges: ps.slice(1).map((_, k) => ({ from: "n" + (k < 3 ? 0 : 1 + (k % 3)), to: "n" + (k + 1), label: "includes" })) });
  }
  if (s.includes("prerequisite")) {
    return J({ prerequisites: [{ concept: "Basic terms", why: "The passage uses these terms without explaining them.", quick: "Review the basic definitions first.", search: "basics introduction" }] });
  }
  if (s.includes("compare two lectures")) {
    const a = P.filter((p) => /A\d/.test(user.split("\n").find((l) => l.includes(p.text.slice(0, 20))) || "")).length;
    return J({ shared: [{ concept: "Core idea", a: "A0", b: "B0" }], only_a: [{ concept: "Topic only in lecture A", cite: "A1" }], only_b: [{ concept: "Topic only in lecture B", cite: "B1" }],
      better: [{ concept: "Core idea", winner: "A", why: "Explained with more detail." }], disagree: [], verdict: `Watch lecture A first, then B. (${a})` });
  }
  if (s.includes("quick diagnostic questions")) return J({ questions: ["What do you already know about this topic?", "Can you define the main term?", "Where would you use it?"] });
  if (s.includes("assess a learner")) return J({ known: [], gaps: [(user.match(/Goal:\s*(.*)/)?.[1] || "basics").slice(0, 40)] });
  if (s.includes("minimal learning path")) {
    const n = (user.match(/^\[(\d+)\]/gm) || []).length;
    return J({ plan: Array.from({ length: Math.min(3, n) }, (_, i) => ({ pick: i, why: "Covers a gap in your answers." })) });
  }
  if (s.includes("multiple-choice questions only")) {
    return J({ questions: P.slice(0, 5).map((p, k) => { const opts = [cut(p.text, 50), ...P.filter((x) => x.i !== p.i).slice(0, 3).map((x) => cut(x.text, 50))]; while (opts.length < 4) opts.push("None"); return { q: "Which is stated in the lecture?", options: opts, answer: 0, explanation: cut(p.text, 100), source: p.i }; }) });
  }
  if (s.includes("study coach")) return J({ tips: ["Rewatch the linked part, then write a 3-line summary.", "Retry 3 practice questions on this topic.", "Explain it aloud to a friend."] });
  if (s.includes("use only the passage")) return "Simple explanation (offline demo): " + cut(user.split("Passage:")[1] || user, 360);
  if (s.includes("helpful study tutor")) return "This is a general-knowledge answer (offline demo mode).";
  return J({});
}

export function mockVision() { return "Board text (offline demo): Normalization → 1NF → 2NF → 3NF"; }
