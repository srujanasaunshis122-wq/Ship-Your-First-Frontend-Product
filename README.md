# DiffScribe — AI Git Diff to PR Description Writer

## The Problem
Every time I finished writing a feature or fixing a bug and went to raise a pull request on GitHub, I struggled to summarize what I had changed and ended up writing vague one-liners like "Fixed stuff", "Updated code", or "Small tweaks". My team lead and mentors repeatedly sent my PRs back demanding structured context, bulleted breakdowns of changed files, breaking change warnings, and reviewer checklists. Manually drafting comprehensive PR descriptions for every pull request wasted 15–20 minutes each time, breaking my development flow and delaying code reviews. I built DiffScribe because developers should spend their time writing code, not wrestling with blank PR textboxes.

## What It Does
DiffScribe takes raw `git diff` output (or git log patches) and optional developer context notes, sends them securely through an Express backend proxy to `openai/gpt-4o-mini`, and transforms them into production-grade, GitHub-ready markdown pull request descriptions. The output includes a Conventional Commits PR title, motivation summary, detailed architectural change breakdown, breaking change/migration warnings, and an actionable testing checklist.

## AI Integration
- **API Provider:** OpenRouter API (`https://openrouter.ai/api/v1/chat/completions`)
- **Model:** `openai/gpt-4o-mini`
- **Location:** `backend/server.js` inside the `generatePRDescription()` function (called by `POST /api/generate-pr`)
- **What the AI does:** The AI analyzes the syntactic code diff, detects modified functions, data models, and API endpoints, infers the developer's intent and architectural impact, and structures the findings into standardized Markdown sections for pull request reviews.
- **Why Backend Only:** Direct AI calls from the frontend expose secret API keys in client-side code and browser DevTools network tabs. Routing all AI inference through our Node.js/Express proxy keeps `OPENROUTER_API_KEY` strictly in `process.env` on the server, eliminates token scraping risks, and enables server-side rate/payload validation.

## What I Intentionally Excluded
1. **GitHub OAuth & Direct PR Creation:** I chose not to implement direct GitHub repo integration or OAuth write-access in version 1.0. Requiring write permissions creates security friction for developers who just want quick descriptions. A frictionless web interface with 1-click clipboard copy delivers 90% of the value with zero permission overhead.
2. **User Accounts & Database Persistence:** DiffScribe is intentionally stateless. Code diffs are sensitive and transient; storing them in a database introduces unnecessary privacy risk, database hosting costs, and authentication complexity that do not improve the core diff-to-PR workflow.
3. **Multi-File AST Parsing Engine:** Instead of building a heavy multi-language Abstract Syntax Tree (AST) parser on the backend, I delegated semantic diff comprehension directly to `gpt-4o-mini`. This keeps backend code under 150 lines, eliminates language-specific dependency bloat, and provides instant multilingual support across TypeScript, JavaScript, Python, Go, and Rust.

## Monthly Cost Calculation
Full arithmetic breakdown:

- **Model:** `openai/gpt-4o-mini`
- **Input Token Rate:** $0.15 per 1,000,000 tokens ($0.00000015 / token)
- **Output Token Rate:** $0.60 per 1,000,000 tokens ($0.00000060 / token)
- **Average Tokens per Call:** ~700 input tokens (diff + system prompt) + ~350 output tokens (markdown PR)
- **Input Cost per Call:** 700 / 1,000,000 × $0.15 = $0.000105
- **Output Cost per Call:** 350 / 1,000,000 × $0.60 = $0.000210
- **Total Cost per Call:** $0.000105 + $0.000210 = **$0.000315 per PR generated**
- **Expected Monthly Volume:** 300 calls/month (10 PR descriptions per day)
- **Monthly Total:** 300 × $0.000315 = **$0.0945 / month (~$0.10 / month or ₹8.00 / month)**

## Live Deployment
- **Frontend URL:** https://diffscribe.vercel.app (or GitHub Pages / Netlify)
- **Backend URL:** https://diffscribe-backend.onrender.com

---

## Local Development Setup

### 1. Backend Setup
```bash
cd backend
npm install
cp .env.example .env
# Add your OpenRouter API key inside .env
npm start
```
The server will start on `http://localhost:3000`. Health check: `http://localhost:3000/health`.

### 2. Frontend Setup
Open `frontend/index.html` directly in your browser or run:
```bash
cd frontend
npx serve .
```
