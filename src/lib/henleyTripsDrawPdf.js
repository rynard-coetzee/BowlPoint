/*
 * Henley Trips player draw export.
 * Uses the browser print dialog so organisers can save/share the saved draw as PDF.
 * It only reads the already-generated fixtures; it never creates or changes a draw.
 */

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function playerNames(team) {
  if (!team) return "TBC";
  return [
    team.captain_name,
    team.outside_player_1,
    team.outside_player_2
  ].filter(Boolean).join(" · ");
}

function teamName(team, fallbackId) {
  if (!team) return fallbackId ? `Team (${String(fallbackId).slice(0, 8)})` : "TBC";
  return `Team ${team.team_number}: ${team.captain_name || "Unnamed team"}`;
}

function roundLabel(match) {
  const n = Number(match.round_number);
  if (match.match_type === "bronze") return "Bronze Playoff";
  if (match.match_type === "final") return "Final";
  if (n >= 1 && n <= 3) return `Saturday – Round ${n}`;
  if (n >= 4 && n <= 5) return `Sunday – Round ${n}`;
  return `Round ${n || ""}`.trim();
}

function matchRows(matches) {
  return [...matches]
    .sort((a, b) =>
      (Number(a.round_number) - Number(b.round_number)) ||
      String(a.section_name || "").localeCompare(String(b.section_name || "")) ||
      (Number(a.match_number) - Number(b.match_number))
    )
    .map(match => {
      const a = match.teamA;
      const b = match.teamB;
      const section = match.match_type === "round_robin"
        ? `Section ${esc(match.section_name || "")}` : "Playoffs";
      return `<tr>
        <td>${esc(roundLabel(match))}</td>
        <td>${section}</td>
        <td>${esc(teamName(a, match.team_a_id))}<div class="players">${esc(playerNames(a))}</div></td>
        <td class="versus">v</td>
        <td>${esc(teamName(b, match.team_b_id))}<div class="players">${esc(playerNames(b))}</div></td>
        <td class="rink">${esc(match.rink_label || "TBC")}</td>
      </tr>`;
    }).join("");
}

export function exportHenleyTripsDrawPdf({ tournament, teams = [], matches = [] }) {
  if (!tournament) return;
  const roundRobin = matches.filter(m => m.match_type === "round_robin");
  if (teams.length !== 12 || roundRobin.length !== 30) {
    window.alert("Generate the complete 12-team draw before downloading the player draw.");
    return;
  }

  const title = esc(tournament.name || "Henley Trips");
  const venue = esc(tournament.venue || "Venue to be confirmed");
  const roster = [...teams]
    .sort((a, b) => Number(a.team_number) - Number(b.team_number))
    .map(team => `<tr>
      <td class="team-no">${esc(team.team_number)}</td>
      <td><strong>${esc(team.captain_name)}</strong><div class="role">Henley captain</div></td>
      <td>${esc(team.outside_player_1)}</td>
      <td>${esc(team.outside_player_2)}</td>
      <td>${esc(team.section_name ? `Section ${team.section_name}` : "—")}</td>
    </tr>`).join("");

  const fixtures = matchRows(matches);
  const generated = new Date().toLocaleDateString("en-ZA", {
    day: "2-digit", month: "long", year: "numeric"
  });
  const printWindow = window.open("", "_blank", "width=1200,height=850");
  if (!printWindow) {
    window.alert("Please allow pop-ups for BowlPoint to download the draw.");
    return;
  }

  printWindow.document.open();
  printWindow.document.write(`<!doctype html>
<html><head><meta charset="utf-8"><title>${title} – Official Draw</title>
<style>
  @page { size: A4 landscape; margin: 10mm; }
  * { box-sizing: border-box; }
  body { margin:0; color:#17212b; font:10px Arial,Helvetica,sans-serif; }
  header { text-align:center; border-bottom:3px solid #1f513d; padding:0 0 9px; margin-bottom:12px; }
  h1 { margin:0; color:#1f513d; font-size:25px; letter-spacing:.5px; }
  .subtitle { margin-top:4px; font-size:11px; font-weight:bold; letter-spacing:1.5px; }
  .venue { margin-top:5px; color:#53616b; font-size:10px; }
  h2 { margin:14px 0 7px; color:#1f513d; font-size:15px; }
  table { width:100%; border-collapse:collapse; table-layout:fixed; }
  th,td { border:1px solid #b9c4c9; padding:5px 6px; text-align:left; vertical-align:middle; }
  th { background:#e8efeb; color:#173b2d; font-weight:700; }
  .team-no { width:5%; text-align:center; font-weight:bold; }
  .role,.players { color:#64727b; font-size:8px; margin-top:2px; }
  .fixtures th:nth-child(1) { width:15%; }
  .fixtures th:nth-child(2) { width:9%; }
  .fixtures th:nth-child(3),.fixtures th:nth-child(5) { width:29%; }
  .fixtures th:nth-child(4) { width:4%; text-align:center; }
  .fixtures th:nth-child(6) { width:8%; }
  .versus { text-align:center; font-weight:bold; color:#718078; }
  .rink { text-align:center; font-weight:bold; }
  .day-break td { background:#f0f5f2; font-weight:bold; color:#1f513d; }
  .note { margin-top:8px; color:#59666d; font-size:8px; }
  footer { margin-top:10px; text-align:right; color:#75818a; font-size:8px; }
  .keep { break-inside:avoid; }
  @media print { .no-print { display:none!important; } }
</style></head><body>
<header>
  <h1>${title}</h1>
  <div class="subtitle">OFFICIAL PLAYER DRAW</div>
  <div class="venue">${venue} · 12 Trips teams · 2 sections · 15 ends per game</div>
</header>
<h2>Team Registration</h2>
<table class="keep"><thead><tr><th class="team-no">No.</th><th>Henley captain</th><th>Outside player 1</th><th>Outside player 2</th><th>Section</th></tr></thead>
<tbody>${roster}</tbody></table>
<h2>Fixtures, opponents and rink allocations</h2>
<table class="fixtures"><thead><tr><th>Session / Round</th><th>Section</th><th>Team A</th><th></th><th>Team B</th><th>Rink</th></tr></thead>
<tbody>${fixtures}</tbody></table>
<div class="note">Saturday: Rounds 1–3. Sunday: Rounds 4–5, followed by the Bronze Playoff and Final when those fixtures have been generated. The draw shown is the saved BowlPoint draw.</div>
<footer>Generated ${esc(generated)} · BowlPoint</footer>
<script>window.addEventListener("load",()=>setTimeout(()=>window.print(),300));</script>
</body></html>`);
  printWindow.document.close();
}
