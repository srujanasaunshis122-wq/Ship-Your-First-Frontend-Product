/**
 * DiffScribe — Frontend Controller
 * Communicates ONLY with our Node.js Express backend proxy.
 * Strict Constraint: Zero AI API keys or external AI URLs in frontend code.
 */

// Backend configuration
const BACKEND_URL =
  window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
    ? "http://localhost:3000"
    : "https://diffscribe-backend.onrender.com";

// DOM Elements
const diffInput = document.getElementById("diffInput");
const prTypeSelect = document.getElementById("prTypeSelect");
const contextInput = document.getElementById("contextInput");
const generateBtn = document.getElementById("generateBtn");
const clearBtn = document.getElementById("clearBtn");
const charCount = document.getElementById("charCount");
const copyBtn = document.getElementById("copyBtn");
const copyBtnText = document.getElementById("copyBtnText");

const emptyState = document.getElementById("emptyState");
const loadingState = document.getElementById("loadingState");
const loadingStatusText = document.getElementById("loadingStatusText");
const resultContainer = document.getElementById("resultContainer");
const markdownOutput = document.getElementById("markdownOutput");

const errorAlert = document.getElementById("errorAlert");
const errorMessage = document.getElementById("errorMessage");
const closeErrorBtn = document.getElementById("closeErrorBtn");
const presetButtons = document.querySelectorAll(".btn-preset");

// State
let rawMarkdownResult = "";
let loadingInterval = null;

// Sample Diffs for 1-Click Evaluation and Testing
const SAMPLE_DIFFS = {
  auth: `diff --git a/src/auth/jwt.service.ts b/src/auth/jwt.service.ts
index e3b0c44..2b3d881 100644
--- a/src/auth/jwt.service.ts
+++ b/src/auth/jwt.service.ts
@@ -14,6 +14,24 @@ export class AuthService {
     return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '15m' });
   }

+  generateRefreshToken(userId: string): string {
+    const refreshToken = jwt.sign({ userId, type: 'refresh' }, process.env.JWT_REFRESH_SECRET, {
+      expiresIn: '7d',
+    });
+    await this.redis.set(\`refresh_token:\${userId}\`, refreshToken, 'EX', 7 * 86400);
+    return refreshToken;
+  }
+
+  async rotateTokens(oldRefreshToken: string) {
+    const decoded = jwt.verify(oldRefreshToken, process.env.JWT_REFRESH_SECRET) as { userId: string };
+    const savedToken = await this.redis.get(\`refresh_token:\${decoded.userId}\`);
+    if (savedToken !== oldRefreshToken) {
+      throw new UnauthorizedException('Invalid or reused refresh token detected');
+    }
+    const newAccessToken = this.generateAccessToken(decoded.userId);
+    const newRefreshToken = await this.generateRefreshToken(decoded.userId);
+    return { accessToken: newAccessToken, refreshToken: newRefreshToken };
+  }`,

  bugfix: `diff --git a/src/controllers/cart.controller.js b/src/controllers/cart.controller.js
index 45a19cb..9d21e87 100644
--- a/src/controllers/cart.controller.js
+++ b/src/controllers/cart.controller.js
@@ -28,8 +28,12 @@ exports.addToCart = async (req, res) => {
   const { userId, productId, quantity } = req.body;
-  const cart = await Cart.findOne({ userId });
-  cart.items.push({ productId, quantity });
-  await cart.save();
+  // Fix race condition on rapid clicks by utilizing atomic findOneAndUpdate with $inc
+  const cart = await Cart.findOneAndUpdate(
+    { userId, "items.productId": productId },
+    { $inc: { "items.$.quantity": quantity } },
+    { new: true }
+  );
+  if (!cart) {
+    await Cart.updateOne({ userId }, { $push: { items: { productId, quantity } } }, { upsert: true });
+  }
   res.json({ success: true, cart });
 };`,

  refactor: `diff --git a/src/hooks/useUserProfile.js b/src/hooks/useUserProfile.js
new file mode 100644
index 0000000..f9810ac
--- /dev/null
+++ b/src/hooks/useUserProfile.js
@@ -0,0 +1,22 @@
+import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
+import { fetchUserProfile, updateUserProfile } from '../api/user';
+
+export function useUserProfile(userId) {
+  const queryClient = useQueryClient();
+
+  const profileQuery = useQuery({
+    queryKey: ['user', userId],
+    queryFn: () => fetchUserProfile(userId),
+    staleTime: 5 * 60 * 1000,
+  });
+
+  const updateMutation = useMutation({
+    mutationFn: updateUserProfile,
+    onSuccess: (updatedData) => {
+      queryClient.setQueryData(['user', userId], updatedData);
+    },
+  });
+
+  return { ...profileQuery, updateProfile: updateMutation.mutateAsync };
+}`
};

// Event Listeners
diffInput.addEventListener("input", updateCharCount);
clearBtn.addEventListener("click", clearInput);
generateBtn.addEventListener("click", handleGeneratePR);
copyBtn.addEventListener("click", handleCopyMarkdown);
closeErrorBtn.addEventListener("click", hideError);

presetButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    const presetKey = btn.getAttribute("data-preset");
    if (SAMPLE_DIFFS[presetKey]) {
      diffInput.value = SAMPLE_DIFFS[presetKey];
      if (presetKey === "auth") prTypeSelect.value = "feature";
      if (presetKey === "bugfix") prTypeSelect.value = "bugfix";
      if (presetKey === "refactor") prTypeSelect.value = "refactor";
      updateCharCount();
      hideError();
    }
  });
});

function updateCharCount() {
  const length = diffInput.value.length;
  charCount.textContent = `${length.toLocaleString()} characters`;
}

function clearInput() {
  diffInput.value = "";
  contextInput.value = "";
  prTypeSelect.value = "auto";
  updateCharCount();
  hideError();
}

function showError(msg) {
  errorMessage.textContent = msg;
  errorAlert.style.display = "flex";
}

function hideError() {
  errorAlert.style.display = "none";
}

// Loading status message rotator
const LOADING_STEPS = [
  "Analyzing git diff changes...",
  "Identifying modified functions and files...",
  "Evaluating breaking changes and dependencies...",
  "Formatting conventional PR description...",
  "Finalizing reviewer checklist...",
];

function startLoading() {
  generateBtn.disabled = true;
  hideError();
  emptyState.style.display = "none";
  resultContainer.style.display = "none";
  copyBtn.style.display = "none";
  loadingState.style.display = "flex";

  let stepIdx = 0;
  loadingStatusText.textContent = LOADING_STEPS[0];
  loadingInterval = setInterval(() => {
    stepIdx = (stepIdx + 1) % LOADING_STEPS.length;
    loadingStatusText.textContent = LOADING_STEPS[stepIdx];
  }, 1400);
}

function stopLoading() {
  generateBtn.disabled = false;
  clearInterval(loadingInterval);
  loadingState.style.display = "none";
}

/**
 * Handle Generate PR
 * Makes HTTP POST request to our Express backend route /api/generate-pr
 */
async function handleGeneratePR() {
  const diff = diffInput.value.trim();
  const prType = prTypeSelect.value;
  const context = contextInput.value.trim();

  if (!diff) {
    showError("Please paste a git diff or select one of the sample presets.");
    diffInput.focus();
    return;
  }

  startLoading();

  try {
    const response = await fetch(`${BACKEND_URL}/api/generate-pr`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ diff, prType, context }),
    });

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.error || `Server responded with status ${response.status}`);
    }

    rawMarkdownResult = data.data.description;
    displayResult(rawMarkdownResult);
  } catch (err) {
    console.error("DiffScribe API Error:", err);
    showError(
      err.message ||
        "Could not connect to DiffScribe backend. Please ensure the backend server is running."
    );
    emptyState.style.display = "flex";
  } finally {
    stopLoading();
  }
}

/**
 * Render Markdown safely to HTML
 */
function renderMarkdown(md) {
  // Simple markdown renderer for headers, bold, lists, checkboxes, and inline code
  let html = md
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  // Headers
  html = html.replace(/^### (.*$)/gim, "<h3>$1</h3>");
  html = html.replace(/^## (.*$)/gim, "<h2>$1</h2>");
  html = html.replace(/^# (.*$)/gim, "<h1>$1</h1>");

  // Bold & Italic
  html = html.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/\*(.*?)\*/g, "<em>$1</em>");

  // Checkboxes
  html = html.replace(
    /^- \[ \] (.*$)/gim,
    '<li style="list-style-type: none;"><input type="checkbox" disabled /> $1</li>'
  );
  html = html.replace(
    /^- \[x\] (.*$)/gim,
    '<li style="list-style-type: none;"><input type="checkbox" checked disabled /> $1</li>'
  );

  // Unordered list
  html = html.replace(/^\- (.*$)/gim, "<li>$1</li>");

  // Inline code
  html = html.replace(/`([^`]+)`/g, "<code>$1</code>");

  // Code blocks
  html = html.replace(/```([\s\S]*?)```/g, "<pre><code>$1</code></pre>");

  // Paragraphs / linebreaks
  html = html.replace(/\n\n+/g, "</p><p>");
  html = "<p>" + html + "</p>";
  html = html.replace(/<p><\/p>/g, "");
  html = html.replace(/<p>(<h[1-3]>)/g, "$1");
  html = html.replace(/(<\/h[1-3]>)<\/p>/g, "$1");
  html = html.replace(/<p>(<pre>[\s\S]*?<\/pre>)<\/p>/g, "$1");

  return html;
}

function displayResult(markdown) {
  markdownOutput.innerHTML = renderMarkdown(markdown);
  resultContainer.style.display = "block";
  copyBtn.style.display = "inline-flex";
}

async function handleCopyMarkdown() {
  if (!rawMarkdownResult) return;

  try {
    await navigator.clipboard.writeText(rawMarkdownResult);
    copyBtnText.textContent = "Copied! ✓";
    copyBtn.style.borderColor = "var(--success)";
    copyBtn.style.color = "var(--success)";

    setTimeout(() => {
      copyBtnText.textContent = "Copy Markdown";
      copyBtn.style.borderColor = "var(--border-color)";
      copyBtn.style.color = "var(--text-heading)";
    }, 2000);
  } catch (err) {
    console.error("Clipboard copy failed", err);
  }
}
