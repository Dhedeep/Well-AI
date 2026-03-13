// Simple workload scoring engine for WellAI
// Formula:
// workload_score =
//   (hours_worked * 4) +
//   (meetings_attended * 3) +
//   (tasks_completed * 2) -
//   (focus_hours * 2)
// Normalized to 0-100 and mapped to levels.

function computeRawWorkload({
  hours_worked,
  meetings_attended,
  tasks_completed,
  focus_hours,
}) {
  const h = Number(hours_worked) || 0;
  const m = Number(meetings_attended) || 0;
  const t = Number(tasks_completed) || 0;
  const f = Number(focus_hours) || 0;

  return h * 4 + m * 3 + t * 2 - f * 2;
}

function normalizeScore(raw) {
  // Assuming realistic daily bounds:
  // hours 0–16, meetings 0–12, tasks 0–20, focus 0–8
  const maxRaw = 16 * 4 + 12 * 3 + 20 * 2 - 0 * 2; // 64 + 36 + 40 = 140
  const minRaw = 0;
  const clamped = Math.min(Math.max(raw, minRaw), maxRaw);
  const normalized = (clamped - minRaw) / (maxRaw - minRaw || 1);
  return Math.round(normalized * 100);
}

function mapLevel(score) {
  if (score <= 40) return "Balanced";
  if (score <= 70) return "Heavy";
  return "Overloaded";
}

function workloadAnalysis(input) {
  const raw = computeRawWorkload(input);
  const workload_score = normalizeScore(raw);
  const workload_level = mapLevel(workload_score);

  return { workload_score, workload_level };
}

module.exports = {
  workloadAnalysis,
};

