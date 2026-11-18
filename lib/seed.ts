// First-start seeding: (1) the admin account from ADMIN_EMAIL / ADMIN_PASSWORD, (2) four sample lectures with
// their embeddings, so the deployed demo works even when YouTube blocks the server.
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";

export async function seedAll(d: { query: (s: string, p?: any[]) => Promise<any[]> }) {
  const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const pass = process.env.ADMIN_PASSWORD || "";
  if (email && pass.length >= 8) {
    const ex = await d.query("SELECT id, role FROM users WHERE email=$1", [email]);
    if (!ex.length) {
      await d.query("INSERT INTO users(name,email,password_hash,role) VALUES($1,$2,$3,'admin')",
        ["Admin", email, await bcrypt.hash(pass, 10)]);
    } else if (ex[0].role !== "admin") {
      await d.query("UPDATE users SET role='admin' WHERE id=$1", [ex[0].id]);
    }
  }
  const dir = path.join(process.cwd(), "seed");
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const id = f.replace(/\.json$/, "");
    if ((await d.query("SELECT 1 FROM videos WHERE id=$1", [id])).length) continue;
    const doc = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
    await d.query("INSERT INTO videos(id,title,duration,source,emb_id,dim) VALUES($1,$2,$3,$4,$5,$6)",
      [doc.id, doc.title, doc.duration, doc.source || "captions", doc.emb_id, doc.dim]);
    const buf = Buffer.from(doc.emb_b64, "base64");
    const all = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
    for (let i = 0; i < doc.chunks.length; i++) {
      const c = doc.chunks[i];
      const vec = Array.from(all.subarray(i * doc.dim, (i + 1) * doc.dim), (x) => Math.round(x * 1e5) / 1e5);
      await d.query("INSERT INTO chunks(video_id,idx,start,stop,text,segs,emb) VALUES($1,$2,$3,$4,$5,$6,$7)",
        [doc.id, i, c.start, c.end, c.text, JSON.stringify(c.segs), JSON.stringify(vec)]);
    }
  }
}
