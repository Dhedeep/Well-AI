const fetch = global.fetch || require("node-fetch");

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL =
  process.env.GEMINI_MODEL || "models/gemini-1.5-flash-latest";

async function callGemini(prompt) {
  if (!GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is not set");
  }

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: prompt }],
          },
        ],
        generationConfig: {
          temperature: 0.7,
        },
      }),
    }
  );

  if (!res.ok) {
    const text = await res.text();
    throw new Error(
      `Gemini API error ${res.status} ${res.statusText}: ${text.slice(0, 500)}`
    );
  }

  const data = await res.json();
  const text =
    data.candidates?.[0]?.content?.parts?.[0]?.text ||
    data.candidates?.[0]?.output_text ||
    "";

  return text;
}

function buildPrompt(metrics, workloadSummary) {
  const {
    hours_worked,
    meetings_attended,
    tasks_completed,
    focus_hours,
    energy_level,
    stress_level,
  } = metrics;

  return `
You are an AI workplace wellbeing analyst.

Analyze this employee's work behavior for today. Use the numeric inputs and the precomputed workload summary.

Inputs:
- hours_worked: ${hours_worked}
- meetings_attended: ${meetings_attended}
- tasks_completed: ${tasks_completed}
- focus_hours: ${focus_hours}
- energy_level (1-10): ${energy_level}
- stress_level (1-9): ${stress_level}

Workload summary:
- workload_score (0-100): ${workloadSummary.workload_score}
- workload_level: ${workloadSummary.workload_level}

Return **ONLY** a JSON object with this exact schema (no markdown, no explanation):
{
  "burnout_score": number (0-100),
  "burnout_risk": "Low" | "Medium" | "High",
  "workload_level": string,
  "key_insight": string,
  "productivity_suggestion": string,
  "wellbeing_recommendation": string,
  "manager_alert": string,
  "burnout_prediction": string,
  "daily_productivity_advice": string
}

Make sure the JSON is valid and parsable.
  `.trim();
}

async function analyzeWithGemini(metrics, workloadSummary) {
  const prompt = buildPrompt(metrics, workloadSummary);
  const raw = await callGemini(prompt);

  // Try to extract JSON from any surrounding text
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  const jsonText = jsonMatch ? jsonMatch[0] : raw;

  const parsed = JSON.parse(jsonText);
  return parsed;
}

async function analyzeTeamWithGemini(teamMembers) {
  const highRisk = teamMembers.filter(
    (m) => (m.risk || "").toLowerCase() === "high"
  ).length;
  const mediumRisk = teamMembers.filter(
    (m) => (m.risk || "").toLowerCase() === "medium"
  ).length;
  const lowRisk = teamMembers.filter(
    (m) => (m.risk || "").toLowerCase() === "low"
  ).length;

  const prompt = `
You are an expert HR and workforce wellbeing consultant.

You are advising an engineering manager looking at an AI burnout dashboard.
They see only risk badges and burnout scores – no personal logs or raw hours.

Team snapshot (do not reveal individual names in the report):
${JSON.stringify(teamMembers, null, 2)}

Aggregated counts:
- low risk: ${lowRisk}
- medium risk: ${mediumRisk}
- high risk: ${highRisk}

Write a concise manager-facing report in JSON ONLY (no markdown, no prose outside JSON)
to help reduce burnout scores and improve team health.

Use this exact schema:
{
  "team_health_summary": string,
  "key_risks": string[],
  "meeting_load_insight": string,
  "workload_insight": string,
  "manager_action_plan": string[],   // 3-6 concrete next steps
  "policy_suggestions": string[]     // optional org-level ideas
}

Keep it specific to the pattern in the data, practical, and empathetic.
  `.trim();

  const raw = await callGemini(prompt);
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  const jsonText = jsonMatch ? jsonMatch[0] : raw;
  return JSON.parse(jsonText);
}

module.exports = {
  analyzeWithGemini,
  analyzeTeamWithGemini,
};

