const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const fetch = require("node-fetch");

// Load environment variables from .env
dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Enable CORS and JSON body parser with size limit protection
app.use(cors());
app.use(express.json({ limit: "2mb" }));

/**
 * Health Check Endpoint
 * Used for uptime monitors, Render health checks, and deployment verification.
 */
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    service: "DiffScribe AI Backend",
    timestamp: new Date().toISOString(),
  });
});

/**
 * Core AI PR Generation Function
 * Calls OpenRouter with openai/gpt-4o-mini to analyze git diff and produce formatted markdown PR documentation.
 *
 * @param {string} diff - The raw git diff or commit changes
 * @param {string} prType - Type of PR (feat, fix, refactor, perf, chore, docs)
 * @param {string} context - Optional user notes or additional context
 * @returns {Promise<string>} Formatted markdown PR description
 */
async function generatePRDescription(diff, prType = "auto", context = "") {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not configured on the server.");
  }

  const systemPrompt = `You are a Senior Software Engineer and Tech Lead specializing in code reviews and release documentation.
Your task is to analyze the provided raw git diff (and any optional developer notes) and generate a clear, comprehensive, and professional Pull Request (PR) description in clean Markdown.

Follow this exact structure:

## 📌 PR Title
Provide a concise Conventional Commits title (e.g., \`feat(auth): add JWT refresh token rotation\` or \`fix(cart): prevent duplicate items on rapid clicks\`).

## 🎯 Summary & Motivation
Explain in 2-3 clear sentences:
- What problem this change solves
- Why this change was necessary
- High-level overview of the solution

## 🔍 Key Changes Breakdown
Provide a bulleted list grouped logically (e.g. by feature, module, or file) summarizing the exact technical changes made. Be specific about functions, routes, state updates, or configuration changes.

## ⚠️ Breaking Changes & Migrations
State clearly whether there are any breaking changes or required migration steps (e.g., new environment variables, database migrations, deprecated props). If none, explicitly state: "None".

## ✅ Reviewer Verification Checklist
Provide an actionable Markdown checklist for code reviewers and QA (e.g., unit test coverage, manual reproduction steps, edge cases checked).

Guidelines:
- Base your analysis directly on the git diff.
- Do not invent non-existent changes.
- Keep the tone professional, structured, and developer-friendly.`;

  const userContent = `PR Type Preference: ${prType}
${context ? `Additional Context from Developer: ${context}\n` : ""}
Raw Git Diff:
\`\`\`diff
${diff}
\`\`\``;

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://diffscribe.local",
      "X-Title": "DiffScribe PR Writer",
    },
    body: JSON.stringify({
      model: "openai/gpt-4o-mini",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userContent },
      ],
      temperature: 0.3,
      max_tokens: 1500,
    }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const message = errorData.error?.message || `AI provider responded with status ${response.status}`;
    throw new Error(`OpenRouter API error: ${message}`);
  }

  const data = await response.json();
  const output = data.choices?.[0]?.message?.content;

  if (!output) {
    throw new Error("No response generated from the AI model.");
  }

  return output;
}

/**
 * POST /api/generate-pr
 * Main endpoint to receive git diff from frontend, process with AI backend, and return PR markdown.
 */
app.post("/api/generate-pr", async (req, res) => {
  try {
    const { diff, prType, context } = req.body;

    // Validation: diff must be provided
    if (!diff || typeof diff !== "string" || diff.trim().length === 0) {
      return res.status(400).json({
        success: false,
        error: "Git diff content is required and cannot be empty.",
      });
    }

    // Safety guard: prevent excessive token abuse
    if (diff.length > 50000) {
      return res.status(400).json({
        success: false,
        error: "Diff is too large (exceeds 50,000 characters). Please provide a more focused diff.",
      });
    }

    const prDescription = await generatePRDescription(
      diff.trim(),
      prType || "auto",
      context?.trim() || ""
    );

    res.json({
      success: true,
      data: {
        description: prDescription,
        model: "openai/gpt-4o-mini",
      },
    });
  } catch (error) {
    console.error("Error generating PR description:", error.message);

    const isClientConfigError = error.message.includes("OPENROUTER_API_KEY");
    const statusCode = isClientConfigError ? 500 : 502;

    res.status(statusCode).json({
      success: false,
      error: error.message || "An unexpected error occurred while generating the PR description.",
    });
  }
});

// Start the server
app.listen(PORT, () => {
  console.log(`DiffScribe Backend running on http://localhost:${PORT}`);
  console.log(`Health check available at http://localhost:${PORT}/health`);
});
