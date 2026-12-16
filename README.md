# StudyForge

A responsive AI study website starter. Students upload a photo of notes or classwork and generate:
- Practice worksheets
- Flashcards
- Practice quizzes
- Study methods and plans

## Run locally

1. Install Node.js 20 or newer.
2. Copy `.env.example` to `.env` (or set the variables in your terminal).
3. Set `OPENAI_API_KEY` to your API key. Keep it private and server-side.
4. Run `npm start`.
5. Open http://localhost:3000

Example (macOS/Linux):
```bash
export OPENAI_API_KEY="your_key"
npm start
```

PowerShell:
```powershell
$env:OPENAI_API_KEY="your_key"
npm start
```

The server uses the OpenAI Responses API and sends the uploaded image as an `input_image`. You can change the model with `AI_MODEL`.

## Current prototype scope

- Responsive dashboard and create-study-set flow
- Image upload, drag-and-drop, preview, and remove
- Four study formats
- AI image analysis through a server-side endpoint
- Interactive flashcards and revealable answers
- Local browser library using localStorage

## Before a public launch

This is a prototype, not a production student platform. Add authentication, a real database, private file storage, upload scanning and rate limits, consent and privacy notices, deletion/export controls, abuse prevention, monitoring, and appropriate protections for minors. Do not deploy with an API key in browser code. Add server-side validation and usage limits before allowing public access.

Student uploads may contain personal information. Make the data flow and retention period clear, collect only what is needed, and avoid storing original uploads unless required.
