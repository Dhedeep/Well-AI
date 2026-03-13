require("dotenv").config();
const express = require("express");
const cors = require("cors");

const { workloadAnalysis } = require("./workloadEngine");
const { analyzeWithGemini, analyzeTeamWithGemini } = require("./geminiService");

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());

app.get("/", (_req, res) => {
  res.json({ status: "ok", service: "WellAI backend" });
});

app.post("/api/analyze", async (req, res) => {
  const {
    hours_worked,
    meetings_attended,
    tasks_completed,
    focus_hours,
    energy_level,
    stress_level,
  } = req.body || {};

  if (
    hours_worked == null ||
    meetings_attended == null ||
    tasks_completed == null ||
    focus_hours == null ||
    energy_level == null ||
    stress_level == null
  ) {
    return res.status(400).json({
      error:
        "Missing fields. Required: hours_worked, meetings_attended, tasks_completed, focus_hours, energy_level, stress_level",
    });
  }

  const metrics = {
    hours_worked,
    meetings_attended,
    tasks_completed,
    focus_hours,
    energy_level,
    stress_level,
  };

  const workloadSummary = workloadAnalysis(metrics);

  let aiResult;
  let usedFallback = false;

  try {
    aiResult = await analyzeWithGemini(metrics, workloadSummary);
  } catch (err) {
    console.error("Gemini failed, using fallback:", err.message);
    usedFallback = true;
    aiResult = ruleBasedFallback(metrics, workloadSummary);
  }

  const response = {
    ...workloadSummary,
    ...aiResult,
    used_fallback: usedFallback,
  };

  res.json(response);
});

app.post("/api/team-report", async (req, res) => {
  const { team_members } = req.body || {};

  if (!Array.isArray(team_members) || team_members.length === 0) {
    return res.status(400).json({
      error:
        "team_members must be a non-empty array of { name, dept, risk, score }",
    });
  }

  const normalizeRisk = (r) => String(r || "").toLowerCase();
  const highRisk = team_members.filter((m) => normalizeRisk(m.risk) === "high")
    .length;
  const mediumRisk = team_members.filter(
    (m) => normalizeRisk(m.risk) === "medium"
  ).length;
  const lowRisk = team_members.filter((m) => normalizeRisk(m.risk) === "low")
    .length;

  const avgScore =
    team_members.reduce(
      (sum, m) => sum + (typeof m.score === "number" ? m.score : 0),
      0
    ) / team_members.length || 0;

  let ai;
  let usedFallback = false;

  try {
    ai = await analyzeTeamWithGemini(team_members);
  } catch (err) {
    console.error("Gemini team-report failed, using fallback:", err.message);
    usedFallback = true;
    ai = {
      team_health_summary:
        avgScore >= 60
          ? "Overall team health is moderate but trending stressed in pockets."
          : "Overall team health is relatively stable with some early warning signs.",
      key_risks: [
        highRisk > 0
          ? `${highRisk} team members show sustained high burnout risk.`
          : "No sustained high-risk members, but workload should still be monitored.",
        "Meeting load and after-hours work may be eroding focus time.",
      ],
      meeting_load_insight:
        "Average meetings per day appears above a healthy baseline; consider cutting non-essential recurring meetings.",
      workload_insight:
        "Redistribute work from consistently high-risk members to low-risk members to prevent burnout clustering.",
      manager_action_plan: [
        "Identify top 2–3 contributors to high meeting load and remove or shorten low-value meetings.",
        "Move 1–2 tasks from each high-risk member to low-risk members in the next sprint.",
        "Book 15-minute 1:1s this week with each high-risk member to understand constraints and support options.",
      ],
      policy_suggestions: [
        "Introduce a no-meeting focus block (e.g., 2–4 PM) three days a week.",
        "Set a clear norm that messages after hours are non-urgent unless explicitly marked.",
      ],
    };
  }

  res.json({
    team_health_score: Math.round(avgScore),
    high_risk_count: highRisk,
    medium_risk_count: mediumRisk,
    low_risk_count: lowRisk,
    members: team_members.length,
    ai_report: ai,
    used_fallback: usedFallback,
  });
});

function ruleBasedFallback(metrics, workloadSummary) {
  const { workload_score, workload_level } = workloadSummary;
  const { hours_worked, meetings_attended, focus_hours, energy_level, stress_level } =
    metrics;

  const burnout_score = Math.min(
    100,
    Math.max(
      0,
      Math.round(
        workload_score * 0.5 +
          (Number(stress_level) || 0) * 4 +
          (10 - (Number(energy_level) || 0)) * 3
      )
    )
  );

  const burnout_risk =
    burnout_score < 35 ? "Low" : burnout_score < 65 ? "Medium" : "High";

  const key_insight =
    workload_level === "Overloaded"
      ? "Overloaded workload with sustained pressure detected."
      : workload_level === "Heavy"
      ? "Heavy workload with some signs of strain."
      : "Balanced workload with generally healthy patterns.";

  const suggestions = [];
  if (hours_worked > 9) {
    suggestions.push("Aim to cap your workday at 8–9 hours today.");
  }
  if (meetings_attended > 5) {
    suggestions.push("Decline or shorten non-essential meetings tomorrow.");
  }
  if (focus_hours < 2) {
    suggestions.push(
      "Block at least 2 hours of uninterrupted focus time in your calendar."
    );
  }

  const productivity_suggestion =
    suggestions[0] ||
    "Continue protecting your focus blocks and avoid unnecessary context switching.";

  const wellbeing_recommendation =
    burnout_risk === "High"
      ? "Schedule recovery time this week, including a clear end-of-work boundary and short restorative breaks."
      : burnout_risk === "Medium"
      ? "Add one extra short break and finish work on time to avoid creeping burnout."
      : "Maintain your current routine, especially consistent sleep and movement.";

  const manager_alert =
    burnout_risk === "High"
      ? "Employee shows sustained high burnout risk. Consider redistributing workload or offering schedule flexibility."
      : burnout_risk === "Medium"
      ? "Employee is trending towards burnout. Monitor closely and check in this week."
      : "No immediate risk, but continue to support healthy work habits.";

  const burnout_prediction =
    burnout_risk === "High"
      ? "High risk within 7 days if current pattern continues."
      : burnout_risk === "Medium"
      ? "Moderate risk within 2–3 weeks without adjustments."
      : "Low short-term burnout risk if current habits are maintained.";

  const daily_productivity_advice =
    focus_hours < 2
      ? "Schedule deep work between 2–4 PM with notifications off."
      : "Keep your most important task in the first 2 hours of your day while energy is highest.";

  return {
    burnout_score,
    burnout_risk,
    workload_level,
    key_insight,
    productivity_suggestion,
    wellbeing_recommendation,
    manager_alert,
    burnout_prediction,
    daily_productivity_advice,
  };
}

app.listen(PORT, () => {
  console.log(`WellAI backend listening on http://localhost:${PORT}`);
});

