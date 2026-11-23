import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { getCustomTournamentByCode, getCustomTournamentMatches, getCustomTournamentTeams, getCustomTournamentToucherTotals } from "../../services/supabase/customTournamentService";
import "./CustomTournamentLive.css";

function teamPlayers(team) {
  if (!team) return [];
  return [
    team.captain_name,
    team.outside_player_1,
    team.outside_player_2
  ].filter(name => Boolean(name && String(name).trim()));
}

function TeamPlayerNames({ team }) {
  const players = teamPlayers(team);
  return <small className="ct-live-player-list">
    {players.map((name, index) => <span key={`${team.id}-${index}`}>{name}</span>)}
  </small>;
}

function standings(teams,matches,section) {
  return teams.filter(t=>t.section_name===section).map(team=>{
    const row={team,played:0,matchPoints:0,skins:0,shotsFor:0,shotsAgainst:0};
    matches.filter(m=>m.match_type==="round_robin"&&m.completed&&(m.team_a_id===team.id||m.team_b_id===team.id)).forEach(m=>{
      const a=m.team_a_id===team.id, own=Number(a?m.shots_a:m.shots_b||0),opp=Number(a?m.shots_b:m.shots_a||0);
      row.played++;row.shotsFor+=own;row.shotsAgainst+=opp;row.skins+=Number(a?m.skins_a:m.skins_b||0);
      row.matchPoints+=own>opp?4:own===opp?2:0;
    });
    row.points=row.matchPoints+row.skins;row.diff=row.shotsFor-row.shotsAgainst;return row;
  }).sort((a,b)=>b.points-a.points||b.matchPoints-a.matchPoints||b.skins-a.skins||b.diff-a.diff||b.shotsFor-a.shotsFor);
}
export default function CustomTournamentLive(){
  const {publicCode}=useParams();const [data,setData]=useState(null);const [error,setError]=useState("");const [updated,setUpdated]=useState(null);
  const load=useCallback(async()=>{try{const t=await getCustomTournamentByCode(publicCode);const [teams,matches,touchers]=await Promise.all([getCustomTournamentTeams(t.id),getCustomTournamentMatches(t.id),getCustomTournamentToucherTotals(t.id)]);setData({t,teams,matches,touchers});setUpdated(new Date());setError("");}catch(e){setError(e.message||"Unable to load live tournament.");}},[publicCode]);
  useEffect(()=>{load();const timer=setInterval(load,10000);return()=>clearInterval(timer);},[load]);
  if(error&&!data)return <main className="ct-live"><h2>Tournament unavailable</h2><p>{error}</p></main>;
  if(!data)return <main className="ct-live"><p>Loading Henley Trips live scores…</p></main>;
  const {t,teams,matches,touchers}=data;
  const done=matches.filter(m=>m.match_type==="round_robin"&&m.completed).length;
  return <main className="ct-live">
    <header className="ct-live-header"><div className="ct-live-brand">BowlPoint <span>LIVE</span></div><h1>{t.name}</h1><p>{t.venue} · Henley Trips Annual Tournament</p><div className="ct-live-meta"><span>{teams.length} teams</span><span>{done}/30 section games completed</span><span>Updated {updated?.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</span></div></header>
    <section className="ct-live-section"><h2><i className="bi bi-trophy-fill"/> Section standings</h2><div className="ct-live-grid">{["A","B"].map(section=><div className="ct-live-card" key={section}><h3>Section {section}</h3><div className="table-responsive"><table className="table table-sm align-middle"><thead><tr><th>#</th><th>Team</th><th>P</th><th>MP</th><th>Skins</th><th>Pts</th></tr></thead><tbody>{standings(teams,matches,section).map((r,i)=><tr key={r.team.id}><td>{i+1}</td><td><strong>Team {r.team.team_number}</strong><TeamPlayerNames team={r.team}/></td><td>{r.played}</td><td>{r.matchPoints}</td><td>{r.skins}</td><td><strong>{r.points}</strong></td></tr>)}</tbody></table></div></div>)}</div></section>
    <section className="ct-live-section"><h2><i className="bi bi-stars"/> Touchers leaderboard</h2><p className="ct-live-muted">Individual totals from the five section games only. Playoff touchers are excluded.</p><div className="ct-live-card"><div className="table-responsive"><table className="table align-middle mb-0"><thead><tr><th>Position</th><th>Player</th><th>Team</th><th className="text-end">Touchers</th></tr></thead><tbody>{touchers.length?touchers.map((p,i)=><tr key={p.key}><td>{i+1}</td><td><strong>{p.playerName}</strong></td><td>Team {p.teamNumber}</td><td className="text-end fw-bold">{p.total}</td></tr>):<tr><td colSpan="4" className="text-center text-muted py-4">Touchers will appear as games are scored.</td></tr>}</tbody></table></div></div></section>
    <section className="ct-live-section"><h2><i className="bi bi-calendar2-week"/> Fixtures and results</h2>{[1,2,3,4,5,6].map(round=>{const list=matches.filter(m=>m.round_number===round);if(!list.length)return null;return <div className="ct-live-round" key={round}><h3>{round<=3?`Saturday · Round ${round}`:round<=5?`Sunday · Round ${round}`:"Sunday · Playoffs"}</h3><div className="ct-live-grid">{list.map(m=><article className="ct-live-match" key={m.id}><div className="d-flex justify-content-between"><span>{m.match_type==="bronze"?"Bronze playoff":m.match_type==="final"?"Final":`Section ${m.section_name}`}</span><b>{m.rink_label}</b></div><div className="ct-live-team"><div className="ct-live-fixture-team"><strong>Team {m.teamA?.team_number}</strong><TeamPlayerNames team={m.teamA}/></div><strong className="ct-live-score">{m.completed?m.shots_a:"—"}</strong></div><div className="ct-live-vs" aria-label="versus"><span>VS</span></div><div className="ct-live-team"><div className="ct-live-fixture-team"><strong>Team {m.teamB?.team_number}</strong><TeamPlayerNames team={m.teamB}/></div><strong className="ct-live-score">{m.completed?m.shots_b:"—"}</strong></div>{m.completed&&<small>Skins: {m.skins_a} – {m.skins_b}</small>}</article>)}</div></div>})}</section>
    <footer className="ct-live-footer">BowlPoint · Live updates automatically every 10 seconds</footer>
  </main>;
}
