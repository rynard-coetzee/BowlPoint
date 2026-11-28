import { supabase } from "../../lib/supabaseClient";

const TEAM_SELECT = "id, tournament_id, team_number, captain_name, outside_player_1, outside_player_2, section_name";
const MATCH_SELECT = `
  id, tournament_id, round_number, section_name, match_number, game_day, match_type,
  team_a_id, team_b_id, rink_label, shots_a, shots_b, skins_a, skins_b, completed,
  teamA:custom_tournament_teams!custom_tournament_matches_team_a_id_fkey (${TEAM_SELECT}),
  teamB:custom_tournament_teams!custom_tournament_matches_team_b_id_fkey (${TEAM_SELECT}),
  toucher_entries:custom_tournament_touchers(id, team_id, player_slot, toucher_count)
`;

function makeCode(length = 6) {
  const chars = "ABCDEFGHJKLMNPQRTUVWXYZ2346789";
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return [...bytes].map(b => chars[b % chars.length]).join("");
}

export async function listCustomTournaments() {
  const { data, error } = await supabase.from("custom_tournaments").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function createCustomTournament({ name = "Henley Trips", venue = "Henley-on-Klip Bowling Club", rinkLabels }) {
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!auth?.user) throw new Error("Please sign in to create a custom tournament.");
  const publicCode = makeCode();
  const { data, error } = await supabase.from("custom_tournaments").insert({
    name, tournament_type: "henley_trips", venue, rink_labels: rinkLabels,
    public_code: publicCode, created_by: auth.user.id, status: "setup",
    is_public: true, settings: {
      team_count: 12, section_count: 2, teams_per_section: 6,
      ends_per_game: 15, win_points: 4, draw_points: 2,
      points_per_skin: 1, tied_end_skin: 0,
      round_robin_rounds: 5, saturday_rounds: [1,2,3], sunday_rounds: [4,5],
      playoff_touchers: false
    }
  }).select().single();
  if (error) throw error;
  return data;
}

export async function getCustomTournament(id) {
  const { data, error } = await supabase.from("custom_tournaments").select("*").eq("id", id).single();
  if (error) throw error;
  return data;
}

export async function getCustomTournamentByCode(code) {
  const { data, error } = await supabase.from("custom_tournaments").select("*").eq("public_code", code).eq("is_public", true).single();
  if (error) throw error;
  return data;
}

export async function getCustomTournamentTeams(tournamentId) {
  const { data, error } = await supabase.from("custom_tournament_teams").select(TEAM_SELECT).eq("tournament_id", tournamentId).order("team_number");
  if (error) throw error;
  return data || [];
}

export async function getCustomTournamentMatches(tournamentId) {
  const { data, error } = await supabase.from("custom_tournament_matches").select(MATCH_SELECT).eq("tournament_id", tournamentId).order("round_number").order("section_name").order("match_number");
  if (error) throw error;
  return data || [];
}

export async function addCustomTournamentTeam({ tournamentId, teamNumber, captainName, outsidePlayer1, outsidePlayer2 }) {
  const { data, error } = await supabase.from("custom_tournament_teams").insert({
    tournament_id: tournamentId, team_number: teamNumber,
    captain_name: captainName.trim(), outside_player_1: outsidePlayer1.trim(),
    outside_player_2: outsidePlayer2.trim()
  }).select().single();
  if (error) throw error;
  return data;
}

export async function deleteCustomTournamentTeam(teamId) {
  const { error } = await supabase.from("custom_tournament_teams").delete().eq("id", teamId);
  if (error) throw error;
}

export async function updateCustomTournamentStatus(id, status) {
  const { data, error } = await supabase.from("custom_tournaments").update({ status, updated_at: new Date().toISOString() }).eq("id", id).select().single();
  if (error) throw error;
  return data;
}

export async function saveCustomMatchScore({ matchId, shotsA, shotsB, skinsA, skinsB, touchers }) {
  if (Number(skinsA) < 0 || Number(skinsB) < 0 || Number(skinsA) + Number(skinsB) > 15) {
    throw new Error("Skins must be between 0 and 15 combined. Tied ends award no skin.");
  }
  const { error: matchError } = await supabase.from("custom_tournament_matches").update({
    shots_a: shotsA === "" ? null : Number(shotsA),
    shots_b: shotsB === "" ? null : Number(shotsB),
    skins_a: Number(skinsA), skins_b: Number(skinsB),
    completed: true, completed_at: new Date().toISOString(), updated_at: new Date().toISOString()
  }).eq("id", matchId);
  if (matchError) throw matchError;

  const { error: deleteError } = await supabase.from("custom_tournament_touchers").delete().eq("match_id", matchId);
  if (deleteError) throw deleteError;
  const entries = (touchers || []).filter(item => item.player_slot && Number(item.toucher_count) > 0);
  if (entries.length) {
    const { error } = await supabase.from("custom_tournament_touchers").insert(entries.map(item => ({
      match_id: matchId, team_id: item.team_id, player_slot: item.player_slot,
      toucher_count: Number(item.toucher_count)
    })));
    if (error) throw error;
  }
}

export async function getCustomTournamentToucherTotals(tournamentId) {
  const { data, error } = await supabase.from("custom_tournament_touchers")
    .select("team_id, player_slot, toucher_count, match:custom_tournament_matches!inner(tournament_id, match_type, completed), team:custom_tournament_teams!inner(captain_name, outside_player_1, outside_player_2, team_number)")
    .eq("match.tournament_id", tournamentId)
    .eq("match.match_type", "round_robin")
    .eq("match.completed", true);
  if (error) throw error;
  const totals = new Map();
  (data || []).forEach(entry => {
    const team = entry.team;
    const playerName = entry.player_slot === "captain" ? team.captain_name :
      entry.player_slot === "outside_1" ? team.outside_player_1 : team.outside_player_2;
    const key = `${entry.team_id}:${entry.player_slot}`;
    const current = totals.get(key) || { playerName, teamNumber: team.team_number, total: 0, key };
    current.total += Number(entry.toucher_count || 0);
    totals.set(key, current);
  });
  return [...totals.values()].sort((a,b) => b.total - a.total || a.playerName.localeCompare(b.playerName));
}

export async function generateHenleyTripsDraw(tournamentId, teams, rinkLabels) {
  if (teams.length !== 12) throw new Error("Henley Trips requires exactly 12 teams.");
  if (!Array.isArray(rinkLabels) || rinkLabels.length < 6) throw new Error("Configure at least six available rinks before generating the draw.");
  if (new Set(rinkLabels).size !== rinkLabels.length) throw new Error("Rink labels must be unique.");

  const shuffled = [...teams];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const assignments = shuffled.map((team, index) => ({ ...team, section_name: index < 6 ? "A" : "B" }));
  for (const team of assignments) {
    const { error } = await supabase.from("custom_tournament_teams").update({ section_name: team.section_name }).eq("id", team.id);
    if (error) throw error;
  }

  const matches = [];
  for (const sectionName of ["A", "B"]) {
    const sectionTeams = assignments.filter(t => t.section_name === sectionName);
    const rotation = [...sectionTeams];
    for (let round = 1; round <= 5; round++) {
      const pairs = [];
      for (let i = 0; i < 3; i++) pairs.push([rotation[i], rotation[5-i]]);
      pairs.forEach((pair, idx) => matches.push({
        tournament_id: tournamentId, round_number: round, section_name: sectionName,
        match_number: idx + 1, game_day: round <= 3 ? "Saturday" : "Sunday",
        match_type: "round_robin", team_a_id: pair[0].id, team_b_id: pair[1].id
      }));
      rotation.splice(1, 0, rotation.pop());
    }
  }

  // Henley Trips direction sequence: R1 D1, R2 D1, R3 D2, R4 D1, R5 D1.
  // Each round has six simultaneous fixtures and uses six distinct rink labels.
  // Minimise same-rink repeats only across R1->R2 and R4->R5.
  allocateHenleyRinks(matches, rinkLabels);

  const { error } = await supabase.from("custom_tournament_matches").insert(matches);
  if (error) throw error;
  await updateCustomTournamentStatus(tournamentId, "drawn");
  return assignments;
}

function allocateHenleyRinks(matches, rinkLabels) {
  const rinkPool = rinkLabels.slice(0, 6);
  const shuffle = values => {
    const result = [...values];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  };
  const sortedRound = round => matches.filter(match => match.round_number === round)
    .sort((a, b) => String(a.section_name).localeCompare(String(b.section_name)) || a.match_number - b.match_number);
  const teamRinks = (roundMatches, assigned) => {
    const result = new Map();
    roundMatches.forEach((match, index) => {
      result.set(match.team_a_id, assigned[index]);
      result.set(match.team_b_id, assigned[index]);
    });
    return result;
  };
  const bestNextRound = (roundMatches, previousRinks) => {
    let bestScore = Number.POSITIVE_INFINITY;
    let best = [];
    for (const candidate of permutationsOfSix(rinkPool)) {
      let score = 0;
      roundMatches.forEach((match, index) => {
        const rink = candidate[index];
        if (previousRinks.get(match.team_a_id) === rink) score++;
        if (previousRinks.get(match.team_b_id) === rink) score++;
      });
      if (score < bestScore) { bestScore = score; best = [candidate]; }
      else if (score === bestScore) best.push(candidate);
    }
    return best[Math.floor(Math.random() * best.length)];
  };

  const roundAssignments = {};
  for (let round = 1; round <= 5; round++) {
    const roundMatches = sortedRound(round);
    if (roundMatches.length !== 6) throw new Error(`Round ${round} must contain exactly six fixtures to allocate six rinks.`);
    if (round === 2) {
      roundAssignments[round] = bestNextRound(roundMatches, teamRinks(sortedRound(1), roundAssignments[1]));
    } else if (round === 5) {
      roundAssignments[round] = bestNextRound(roundMatches, teamRinks(sortedRound(4), roundAssignments[4]));
    } else {
      // Rounds 1, 3 and 4 start a new direction sequence.
      roundAssignments[round] = shuffle(rinkPool);
    }
  }
  const byMatchId = new Map();
  for (let round = 1; round <= 5; round++) {
    sortedRound(round).forEach((match, index) => byMatchId.set(match.id || `${round}:${index}`, roundAssignments[round][index]));
  }
  // New fixtures do not have IDs until inserted, so also set rink_label on the passed objects.
  for (let round = 1; round <= 5; round++) {
    sortedRound(round).forEach((match, index) => { match.rink_label = roundAssignments[round][index]; });
  }
  return byMatchId;
}

export async function createHenleyPlayoffs(tournamentId, matches, teams) {
  const rr = matches.filter(m => m.match_type === "round_robin" && m.completed);
  const standings = ["A", "B"].map(section => {
    const rows = teams.filter(t => t.section_name === section).map(team => ({
      team, points: 0, skins: 0, played: 0, shotsFor: 0, shotsAgainst: 0
    }));
    rr.filter(m => m.section_name === section).forEach(m => {
      const a = rows.find(r => r.team.id === m.team_a_id);
      const b = rows.find(r => r.team.id === m.team_b_id);
      if (!a || !b) return;
      a.played++; b.played++;
      a.skins += Number(m.skins_a || 0); b.skins += Number(m.skins_b || 0);
      a.shotsFor += Number(m.shots_a || 0); a.shotsAgainst += Number(m.shots_b || 0);
      b.shotsFor += Number(m.shots_b || 0); b.shotsAgainst += Number(m.shots_a || 0);
      if (m.shots_a > m.shots_b) a.points += 4;
      else if (m.shots_b > m.shots_a) b.points += 4;
      else { a.points += 2; b.points += 2; }
    });
    return rows.sort((a,b) => b.points-a.points || b.skins-a.skins || (b.shotsFor-b.shotsAgainst)-(a.shotsFor-a.shotsAgainst) || b.shotsFor-a.shotsFor);
  });
  const [a,b] = standings;
  const playoffRinks = [...(teams.rinkLabels || [])];
  const { data: tournament } = await supabase.from("custom_tournaments").select("rink_labels").eq("id", tournamentId).single();
  const pool = tournament?.rink_labels || [];
  const rows = [
    { tournament_id: tournamentId, round_number: 6, section_name: null, match_number: 1, game_day: "Sunday", match_type: "bronze", team_a_id: a[1]?.team.id, team_b_id: b[1]?.team.id, rink_label: pool[0] || null },
    { tournament_id: tournamentId, round_number: 6, section_name: null, match_number: 2, game_day: "Sunday", match_type: "final", team_a_id: a[0]?.team.id, team_b_id: b[0]?.team.id, rink_label: pool[1] || pool[0] || null }
  ];
  const { error } = await supabase.from("custom_tournament_matches").insert(rows);
  if (error) throw error;
  return rows;
}



function permutationsOfSix(values) {
  const result = [];
  const visit = (prefix, remaining) => {
    if (!remaining.length) {
      result.push(prefix);
      return;
    }
    remaining.forEach((value, index) => {
      visit([...prefix, value], [...remaining.slice(0, index), ...remaining.slice(index + 1)]);
    });
  };
  visit([], [...values]);
  return result;
}
