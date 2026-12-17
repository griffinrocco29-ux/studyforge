const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const PORT = Number(process.env.PORT || 3000);
const ROOT = path.join(__dirname, "public");
const MAX_BODY = 32 * 1024 * 1024; // Allows PDFs up to 20 MB after base64 encoding.

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml"
};

function send(res, status, data, type = "application/json; charset=utf-8") {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(Buffer.isBuffer(data) ? data : (typeof data === "string" ? data : JSON.stringify(data)));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > MAX_BODY) {
        reject(new Error("Upload is too large. Use a PDF under 20 MB or an image under 8 MB."));
        req.destroy();
      }
    });
    req.on("end", () => {
      try { resolve(JSON.parse(body || "{}")); }
      catch { reject(new Error("Invalid request body.")); }
    });
    req.on("error", reject);
  });
}

function safeJson(text) {
  const cleaned = text.trim().replace(/^\`\`\`(?:json)?\s*/i, "").replace(/\s*\`\`\`$/, "");
  try { return JSON.parse(cleaned); } catch {}
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try { return JSON.parse(cleaned.slice(start, end + 1)); } catch {}
  }
  return { title: "Your study set", summary: cleaned, questions: [], flashcards: [], methods: [] };
}

async function makeStudySet(payload) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("AI is not connected yet. Add OPENAI_API_KEY to your environment to enable real AI generation.");

  const { fileData, mimeType, filename, mode, subject, level, focus } = payload;
  const isPdf = mimeType === "application/pdf" && typeof fileData === "string" && fileData.startsWith("data:application/pdf;base64,");
  const allowedImages = ["image/png", "image/jpeg", "image/webp", "image/gif"];
  const isImage = allowedImages.includes(mimeType) && typeof fileData === "string" && fileData.startsWith(`data:${mimeType};base64,`);
  if (!isPdf && !isImage) throw new Error("Please upload a PDF, PNG, JPG, WEBP, or GIF file.");

  const modeInstructions = {
    worksheet: "Create a printable practice worksheet with a mix of recall, application, and challenge questions. Include an answer key separately.",
    flashcards: "Create 10 concise flashcards. Each card needs a clear front question and a short, accurate back answer.",
    quiz: "Create a 10-question practice quiz with varied question types, answer choices where useful, and a separate answer key with explanations.",
    study: "Create a practical study plan using active recall, spaced repetition, interleaving, and short focused sessions. Include a mini practice activity."
  };
  const prompt = `You are StudyForge, a supportive learning coach. Carefully analyze the uploaded student material, including diagrams, charts, worked examples, and page layouts when visible.
Source file: ${filename || "Uploaded study material"}
Subject: ${subject || "Infer from the uploaded material"}
Student level: ${level || "High school"}
Study format: ${modeInstructions[mode] || modeInstructions.worksheet}
Extra focus: ${focus || "Focus on the most important concepts shown."}

Return ONLY valid JSON with this shape:
{
 "title": "short useful title",
 "subject": "detected subject",
 "summary": "2-4 sentence explanation of what the material covers",
 "keyTopics": ["topic 1", "topic 2"],
 "questions": [{"question":"...", "type":"Practice", "answer":"...", "explanation":"..."}],
 "flashcards": [{"front":"...", "back":"..."}],
 "methods": [{"name":"...", "steps":["...","..."], "why":"..."}],
 "answerKey": [{"number":1,"answer":"...","explanation":"..."}]
}
For the requested format, prioritize its content. Still include a few useful supporting ideas in the other fields. Make questions age-appropriate, accurate, and based on the uploaded material. Do not invent unreadable details; mention uncertainty in the summary. Encourage learning rather than simply doing graded work for the student.`;

  const content = isPdf
    ? [
        { type: "input_file", filename: filename || "study-material.pdf", file_data: fileData, detail: "high" },
        { type: "input_text", text: prompt }
      ]
    : [
        { type: "input_text", text: prompt },
        { type: "input_image", image_url: fileData, detail: "high" }
      ];
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: process.env.AI_MODEL || "gpt-6.3-astra", input: [{ role: "user", content }] })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.message || "The AI service could not complete the request.");
  const output = (data.output || []).filter(item => item.type === "message" && item.role === "assistant").flatMap(item => item.content || []).filter(part => part.type === "output_text" && typeof part.text === "string").map(part => part.text).join("\n").trim() || data.output_text || "";
  if (!output) {
    const refusal = (data.output || []).flatMap(item => item.content || []).find(part => part.type === "refusal");
    throw new Error(refusal?.refusal || "The AI returned an empty response. Please try again.");
  }
  return safeJson(output);
}

function supabaseConfig() {
  return { url: (process.env.SUPABASE_URL || "").replace(/\/$/, ""), anon: process.env.SUPABASE_ANON_KEY || "", service: process.env.SUPABASE_SERVICE_ROLE_KEY || "" };
}
async function requireUser(req) {
  const cfg = supabaseConfig();
  if (!cfg.url || !cfg.anon || !cfg.service) throw new Error("Friends are not connected yet. Add the Supabase settings in Render.");
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) throw new Error("Please sign in to use Friends.");
  const r = await fetch(cfg.url + "/auth/v1/user", { headers: { apikey: cfg.anon, Authorization: "Bearer " + token } });
  const user = await r.json();
  if (!r.ok || !user.id) throw new Error("Your session expired. Please sign in again.");
  return { user, cfg };
}
async function db(cfg, table, query, method="GET", body) {
  const r = await fetch(cfg.url + "/rest/v1/" + table + (query ? "?" + query : ""), {
    method, headers: { apikey: cfg.service, Authorization: "Bearer " + cfg.service, "Content-Type": "application/json", Prefer: method === "POST" ? "return=representation" : "return=representation" }, ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.message || data.details || "Database request failed.");
  return data;
}
function apiError(res, error) { return send(res, 400, { error: error.message || "Request failed." }); }
\nconst server = http.createServer(async (req, res) => {

  if (req.method === "GET" && req.url === "/api/config") {
    const c = supabaseConfig();
    return send(res, 200, { supabaseUrl: c.url, supabaseAnonKey: c.anon, friendsEnabled: !!(c.url && c.anon && c.service) });
  }
  if (req.url.startsWith("/api/friends")) {
    try {
      const { user, cfg } = await requireUser(req);
      const url = new URL(req.url, "http://localhost");
      if (req.method === "GET" && url.pathname === "/api/friends") {
        const rows = await db(cfg, "friendships", "select=user_a,user_b&or=(user_a.eq."+user.id+",user_b.eq."+user.id+")");
        const ids = [...new Set(rows.map(x => x.user_a === user.id ? x.user_b : x.user_a))];
        const profiles = ids.length ? await db(cfg, "profiles", "select=id,username,display_name&id=in.("+ids.join(",")+")") : [];
        return send(res, 200, { friends: profiles });
      }
      if (req.method === "GET" && url.pathname === "/api/friends/requests") {
        const incoming = await db(cfg, "friend_requests", "select=id,sender_id,created_at&receiver_id=eq."+user.id+"&status=eq.pending&order=created_at.desc");
        const outgoing = await db(cfg, "friend_requests", "select=id,receiver_id,created_at&sender_id=eq."+user.id+"&status=eq.pending&order=created_at.desc");
        const ids = [...new Set([...incoming.map(x=>x.sender_id), ...outgoing.map(x=>x.receiver_id)])];
        const profiles = ids.length ? await db(cfg, "profiles", "select=id,username,display_name&id=in.("+ids.join(",")+")") : [];
        const byId = Object.fromEntries(profiles.map(p=>[p.id,p]));
        return send(res, 200, { incoming: incoming.map(x=>({...x, profile:byId[x.sender_id]})), outgoing: outgoing.map(x=>({...x, profile:byId[x.receiver_id]})) });
      }
      if (req.method === "POST" && url.pathname === "/api/friends/request") {
        const body = await readBody(req), username = String(body.username||"").trim().replace(/^@/,"").toLowerCase();
        if (!/^[a-z0-9_]{3,20}$/.test(username)) throw new Error("Usernames must be 3–20 letters, numbers, or underscores.");
        const found = await db(cfg,"profiles","select=id,username,display_name&username=eq."+encodeURIComponent(username));
        if (!found.length) throw new Error("No StudyForge user found with that username.");
        const target = found[0];
        if (target.id === user.id) throw new Error("You can't add yourself.");
        const existing = await db(cfg,"friendships","select=user_a,user_b&or=(and(user_a.eq."+user.id+",user_b.eq."+target.id+"),and(user_a.eq."+target.id+",user_b.eq."+user.id+"))");
        if (existing.length) throw new Error("You're already friends.");
        const pending = await db(cfg,"friend_requests","select=id,sender_id,receiver_id&status=eq.pending&or=(and(sender_id.eq."+user.id+",receiver_id.eq."+target.id+"),and(sender_id.eq."+target.id+",receiver_id.eq."+user.id+"))");
        if (pending.length) throw new Error("A friend request is already pending between you.");
        await db(cfg,"friend_requests","", "POST", {sender_id:user.id,receiver_id:target.id,status:"pending"});
        return send(res,200,{message:"Friend request sent!",profile:target});
      }
      if (req.method === "POST" && url.pathname === "/api/friends/respond") {
        const body=await readBody(req), id=String(body.requestId||"");
        if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Invalid friend request.");
        const rows=await db(cfg,"friend_requests","select=id,sender_id,receiver_id,status&id=eq."+id+"&receiver_id=eq."+user.id+"&status=eq.pending");
        if (!rows.length) throw new Error("That request is no longer available.");
        if (body.action==="accept") {
          const r=rows[0], a=[r.sender_id,r.receiver_id].sort();
          await db(cfg,"friendships","","POST",{user_a:a[0],user_b:a[1]});
          await db(cfg,"friend_requests","id=eq."+id,"PATCH",{status:"accepted"});
          return send(res,200,{message:"Friend added!"});
        }
        await db(cfg,"friend_requests","id=eq."+id,"PATCH",{status:"declined"});
        return send(res,200,{message:"Request declined."});
      }
      if (req.method === "DELETE" && url.pathname.startsWith("/api/friends/")) {
        const other=url.pathname.split("/").pop();
        if (!/^[0-9a-f-]{36}$/i.test(other)) throw new Error("Invalid friend.");
        await db(cfg,"friendships","or=(and(user_a.eq."+user.id+",user_b.eq."+other+"),and(user_a.eq."+other+",user_b.eq."+user.id+"))","DELETE");
        return send(res,200,{message:"Friend removed."});
      }
      return send(res,404,{error:"Not found"});
    } catch(error) { return apiError(res,error); }
  }
\n  if (req.method === "POST" && req.url === "/api/study") {
    try {
      const payload = await readBody(req);
      const result = await makeStudySet(payload);
      return send(res, 200, result);
    } catch (error) {
      return send(res, 400, { error: error.message || "Something went wrong." });
    }
  }

  const requestPath = req.url.split("?")[0] === "/" ? "/index.html" : decodeURIComponent(req.url.split("?")[0]);
  const filePath = path.normalize(path.join(ROOT, requestPath));
  if (!filePath.startsWith(ROOT)) return send(res, 403, { error: "Forbidden" });
  fs.readFile(filePath, (error, content) => {
    if (error) return send(res, 404, "Not found", "text/plain; charset=utf-8");
    send(res, 200, content, TYPES[path.extname(filePath)] || "application/octet-stream");
  });
});

server.listen(PORT, () => {
  console.log(`StudyForge is running at http://localhost:${PORT}`);
});
