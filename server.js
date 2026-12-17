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
const server = http.createServer(async (req, res) => {
  if (req.method === "POST" && req.url === "/api/study") {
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
