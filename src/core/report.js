// The incident as plain text, for sharing after the fire.

import { BENCHMARKS, SIZE_UP, worksheetTitle } from "./constants.js";
import { isActive, missingCrews, parSummary } from "./incident.js";
import { formatClock, formatDate, formatElapsed, formatTimer } from "./time.js";

export const NOT_OFFICIAL =
  "Made with an app that is an aid to the commander. It does not replace the department's accountability system or its official records.";

const at = (t) => formatClock(t, { seconds: true });

export function buildReport(s, now) {
  const end = s.endedAt ?? now;
  const lines = [worksheetTitle(s.settings.department), ""];
  const add = (label, value) => value && lines.push(`${label}: ${value}`);
  const section = (title, rows) => rows.length && lines.push("", title, ...rows);

  add("Incident", s.name);
  add("Address", s.address);
  add("Started", `${formatDate(s.startedAt)} ${at(s.startedAt)}`);
  add(s.endedAt ? "Ended" : "Still open at", `${formatDate(end)} ${at(end)}`);
  add("Length", formatElapsed(end - s.startedAt));

  section(
    "SIZE-UP",
    SIZE_UP.flatMap((line) => {
      const said = [
        s.sizeUp.choice[line.key],
        ...(line.fields ?? []).map(([f, label]) => s.sizeUp.text[f] && `${label}: ${s.sizeUp.text[f]}`),
      ].filter(Boolean);
      if (!said.length && !s.sizeUp.done[line.key]) return [];
      return [`${line.label}: ${said.join("; ") || "done"}`];
    })
  );

  section(
    "BENCHMARKS",
    BENCHMARKS.filter((b) => s.benchmarks[b.key]).map(
      (b) => `${b.label}: ${at(s.benchmarks[b.key])} (${formatElapsed(s.benchmarks[b.key] - s.startedAt)})`
    )
  );

  section(
    "CREWS",
    s.unitOrder.map((id) => {
      const u = s.units[id];
      return u.people ? `${u.name}: ${u.people} ${u.people === 1 ? "person" : "people"}` : u.name;
    })
  );

  section(
    "PAR",
    s.pars
      .filter((p) => p.finishedAt)
      .map((p) => {
        const sum = parSummary(s, p);
        const missing = sum.crews.filter((c) => !c.answer?.ok).map((c) => c.name);
        return (
          `${at(p.startedAt)} to ${at(p.finishedAt)}${p.reason ? ` (${p.reason})` : ""}: ` +
          `${sum.ok} of ${sum.total} crews, ${sum.people} people` +
          (missing.length ? `. NOT accounted for: ${missing.join(", ")}` : "")
        );
      })
  );

  section(
    s.endedAt ? "NOT ACCOUNTED FOR WHEN THE INCIDENT ENDED" : "NOT ACCOUNTED FOR",
    missingCrews(s).map((c) => `${c.name}, since ${at(c.since)}`)
  );

  section(
    "MAYDAY",
    s.maydays
      .filter((m) => !m.cancelledAt)
      .map((m) => {
        const who = [m.unitId && s.units[m.unitId]?.name, m.text.who].filter(Boolean).join(", ");
        const said = [who, m.text.where, m.text.problem, m.text.air && `air: ${m.text.air}`].filter(Boolean);
        return (
          `${at(m.startedAt)}: ${said.join("; ") || "no details entered"}. ` +
          (isActive(m) ? "Not cleared" : `Cleared ${at(m.clearedAt)}, after ${formatTimer(m.clearedAt - m.startedAt)}`)
        );
      })
  );

  section(
    "LOG (time, time since start, entry)",
    s.log.map(
      (e) => `${at(e.t)}  ${formatElapsed(e.t - s.startedAt)}  ${e.text}${e.undone ? "  [undone]" : ""}`
    )
  );

  const set = s.settings;
  section("SETTINGS USED", [
    `PAR every: ${set.parEvery ? `${set.parEvery} minutes` : "off"}`,
    `Crew timer alert: ${set.crewAlert ? `${set.crewAlert} minutes` : "off"}`,
  ]);
  lines.push("", NOT_OFFICIAL);
  return lines.join("\n");
}

export function reportFileName(s) {
  const d = new Date(s.startedAt);
  const pad = (n) => String(n).padStart(2, "0");
  const name = (s.name || s.address || "incident").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${name || "incident"}.txt`;
}
