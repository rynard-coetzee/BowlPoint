import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import "./CustomTournaments.css";
import QRCodeCard from "../../components/quickTournament/QRCodeCard";
import { exportHenleyTripsDrawPdf } from "../../lib/henleyTripsDrawPdf";
import {
  addCustomTournamentTeam, createCustomTournament, createHenleyPlayoffs,
  deleteCustomTournamentTeam, generateHenleyTripsDraw, getCustomTournament,
  getCustomTournamentMatches, getCustomTournamentTeams, getCustomTournamentToucherTotals,
  listCustomTournaments, saveCustomMatchScore, updateCustomTournamentStatus
} from "../../services/supabase/customTournamentService";

const DEFAULT_RINKS = Array.from({length: 12}, (_, index) => `Rink ${index + 1}`);
const slots = [{key:"captain",label:"Henley player / Captain"},{key:"outside_1",label:"Outside player 1"},{key:"outside_2",label:"Outside player 2"}];

function teamLabel(team) {
  return `Team ${team.team_number}: ${team.captain_name} / ${team.outside_player_1} / ${team.outside_player_2}`;
}
function calcStandings(teams, matches, section) {
  return teams.filter(t => t.section_name === section).map(team => {
    const row = {team, played:0,wins:0,draws:0,losses:0,matchPoints:0,skins:0,shotsFor:0,shotsAgainst:0};
    matches.filter(m => m.match_type === "round_robin" && m.completed && (m.team_a_id===team.id || m.team_b_id===team.id)).forEach(m => {
      const isA = m.team_a_id===team.id;
      const ownShots = Number(isA?m.shots_a:m.shots_b||0);
      const oppShots = Number(isA?m.shots_b:m.shots_a||0);
      row.played++; row.shotsFor += ownShots; row.shotsAgainst += oppShots;
      row.skins += Number(isA?m.skins_a:m.skins_b||0);
      if (ownShots>oppShots) {row.wins++;row.matchPoints+=4;}
      else if (ownShots===oppShots) {row.draws++;row.matchPoints+=2;}
      else row.losses++;
    });
    row.totalPoints = row.matchPoints + row.skins;
    row.shotDifference = row.shotsFor-row.shotsAgainst;
    return row;
  }).sort((a,b)=>b.totalPoints-a.totalPoints||b.matchPoints-a.matchPoints||b.skins-a.skins||b.shotDifference-a.shotDifference||b.shotsFor-a.shotsFor);
}
function CustomTournamentList() {
  const [items,setItems]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState("");
  const navigate=useNavigate();
  const refresh=useCallback(async()=>{try{setError("");setItems(await listCustomTournaments());}catch(e){setError(e.message);}finally{setLoading(false);}},[]);
  useEffect(()=>{refresh();},[refresh]);
  const create=async()=>{try{const t=await createCustomTournament({rinkLabels:DEFAULT_RINKS});navigate(`/quick-score/custom/${t.id}`);}catch(e){setError(e.message);}};
  return <div className="container-fluid py-3 henley-page">
    <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
      <div><Link to="/quick-score" className="text-decoration-none">← Quick Score</Link><h2 className="mt-2 mb-1">Custom Tournaments</h2><p className="text-muted mb-0">Specialised annual tournaments with their own formats and scoring.</p></div>
      <button className="btn btn-success btn-lg" onClick={create}><i className="bi bi-plus-lg me-2"/>New Henley Trips</button>
    </div>
    {error&&<div className="alert alert-danger">{error}</div>}
    {loading?<p>Loading custom tournaments…</p>:items.length===0?<div className="card border-0 shadow-sm"><div className="card-body text-center py-5"><i className="bi bi-trophy fs-1 text-muted"/><h5 className="mt-3">No custom tournaments yet</h5><p className="text-muted">Create the first Henley Trips tournament.</p><button className="btn btn-success" onClick={create}>Create Henley Trips</button></div></div>:
    <div className="row g-3">{items.map(t=><div className="col-12 col-md-6 col-xl-4" key={t.id}><div className="card h-100 shadow-sm border-0"><div className="card-body"><div className="d-flex justify-content-between"><h5>{t.name}</h5><span className="badge bg-success">{t.status}</span></div><p className="text-muted mb-2">{t.venue}</p><div className="small text-muted mb-3">12 teams · 2 sections · 15 ends · 5 round-robin rounds</div><button className="btn btn-primary w-100" onClick={()=>navigate(`/quick-score/custom/${t.id}`)}>Open tournament</button>{t.public_code&&<a className="btn btn-link w-100 mt-1" href={`/custom-live/${t.public_code}`} target="_blank" rel="noreferrer">Open live page</a>}</div></div></div>)}</div>}
  </div>;
}

function CustomTournamentWorkspace() {
  const {tournamentId}=useParams();
  const [tournament,setTournament]=useState(null),[teams,setTeams]=useState([]),[matches,setMatches]=useState([]),[touchers,setTouchers]=useState([]);
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const [captain,setCaptain]=useState(""),[outside1,setOutside1]=useState(""),[outside2,setOutside2]=useState("");
  const [rinkText,setRinkText]=useState(DEFAULT_RINKS.join(", "));
  const [drafts,setDrafts]=useState({});
  const refresh=useCallback(async()=>{const [t,ts,ms,tt]=await Promise.all([getCustomTournament(tournamentId),getCustomTournamentTeams(tournamentId),getCustomTournamentMatches(tournamentId),getCustomTournamentToucherTotals(tournamentId)]);setTournament(t);setTeams(ts);setMatches(ms);setTouchers(tt);setRinkText((t.rink_labels||DEFAULT_RINKS).join(", "));},[tournamentId]);
  useEffect(()=>{let active=true;(async()=>{try{await refresh();}catch(e){if(active)setError(e.message);}finally{if(active)setLoading(false);}})();return()=>{active=false;};},[refresh]);
  const mutate=async(fn,success)=>{try{setBusy(true);setError("");setNotice("");await fn();await refresh();if(success)setNotice(success);}catch(e){setError(e.message||"Unable to save changes.");}finally{setBusy(false);}};
  const addTeam=()=>mutate(async()=>{
    if(!captain.trim()||!outside1.trim()||!outside2.trim())throw new Error("Enter all three player names.");
    if(teams.length>=12)throw new Error("Henley Trips has exactly 12 teams.");
    const used = new Set(teams.map(team => team.team_number));
    const teamNumber = Array.from({length: 12}, (_, index) => index + 1).find(number => !used.has(number));
    await addCustomTournamentTeam({tournamentId,teamNumber,captainName:captain,outsidePlayer1:outside1,outsidePlayer2:outside2});
    setCaptain("");setOutside1("");setOutside2("");
  },"Team added.");
  const saveRinks=()=>mutate(async()=>{
    const labels=rinkText.split(",").map(x=>x.trim()).filter(Boolean);
    if(labels.length<6)throw new Error("Enter at least six rink labels.");if(new Set(labels).size!==labels.length)throw new Error("Rink labels must be unique.");
    const {error:e}=await (await import("../../lib/supabaseClient")).supabase.from("custom_tournaments").update({rink_labels:labels}).eq("id",tournamentId);
    if(e)throw e;
  },"Rink list saved.");
  const standingsA=useMemo(()=>calcStandings(teams,matches,"A"),[teams,matches]);
  const standingsB=useMemo(()=>calcStandings(teams,matches,"B"),[teams,matches]);
  const roundRobin=matches.filter(m=>m.match_type==="round_robin");
  const allRRComplete=roundRobin.length===30&&roundRobin.every(m=>m.completed);
  const draw=()=>{if(!window.confirm("Generate the random section, fixture and rink draw? This action cannot be undone once fixtures have been created."))return;return mutate(async()=>{if(teams.length!==12)throw new Error("Add all 12 teams before generating the draw.");const labels=rinkText.split(",").map(x=>x.trim()).filter(Boolean);if(labels.length<6)throw new Error("At least six rinks are required.");if(new Set(labels).size!==labels.length)throw new Error("Rink labels must be unique.");
    const {error:e}=await (await import("../../lib/supabaseClient")).supabase.from("custom_tournaments").update({rink_labels:labels}).eq("id",tournamentId);if(e)throw e;
    await generateHenleyTripsDraw(tournamentId,teams,labels);
  },"Random draw generated.");};
  const addPlayoffs=()=>mutate(async()=>{if(!allRRComplete)throw new Error("Complete all 30 section matches before creating the playoffs.");if(matches.some(m=>m.match_type!=="round_robin"))throw new Error("Playoff matches already exist.");await createHenleyPlayoffs(tournamentId,matches,teams);await updateCustomTournamentStatus(tournamentId,"playoffs");},"Bronze playoff and Final created.");
  const setDraft=(id,key,value)=>setDrafts(prev=>({...prev,[id]:{...(prev[id]||{}),[key]:value}}));
  const saveMatch=(m)=>mutate(async()=>{
    const d=drafts[m.id]||{};
    const skinsA=Number(d.skinsA??m.skins_a??0),skinsB=Number(d.skinsB??m.skins_b??0);
    const shotsA=d.shotsA??m.shots_a??"",shotsB=d.shotsB??m.shots_b??"";
    if(shotsA===""||shotsB==="")throw new Error("Enter both teams' shot scores.");
    if(Number(skinsA)+Number(skinsB)>15)throw new Error("Combined skins cannot exceed 15.");
    const touchersList=[];
    if(m.match_type==="round_robin") for(const team of [m.teamA,m.teamB]) for(const slot of slots) {
      const value=Number(d[`t_${team.id}_${slot.key}`]??m.toucher_entries?.find(x=>x.team_id===team.id&&x.player_slot===slot.key)?.toucher_count??0);
      touchersList.push({team_id:team.id,player_slot:slot.key,toucher_count:value});
    }
    await saveCustomMatchScore({matchId:m.id,shotsA,shotsB,skinsA,skinsB,touchers:touchersList});
    if(m.match_type!=="round_robin" && matches.filter(item=>item.match_type!=="round_robin").every(item=>item.id===m.id||item.completed)) {
      await updateCustomTournamentStatus(tournamentId,"completed");
    } else {
      await updateCustomTournamentStatus(tournamentId,"in_progress");
    }
  }, "Match score saved.");
  const copyLive=()=>navigator.clipboard?.writeText(`${window.location.origin}/custom-live/${tournament.public_code}`).then(()=>setNotice("Live page link copied."));
  if(loading)return <div className="p-4">Loading Henley Trips…</div>;
  if(!tournament)return <div className="alert alert-danger m-3">{error||"Tournament not found."}</div>;
  return <div className="container-fluid py-3 henley-page">
    <div className="mb-3"><Link to="/quick-score/custom">← Custom Tournaments</Link></div>
    <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4"><div><div className="text-success fw-semibold small">CUSTOM TOURNAMENT</div><h2 className="mb-1">{tournament.name}</h2><p className="text-muted mb-0">{tournament.venue} · Trips · 12 teams · 2 sections</p></div><div className="d-flex flex-wrap gap-2">
      {matches.filter(m=>m.match_type==="round_robin").length===30&&<button className="btn btn-outline-success" onClick={()=>exportHenleyTripsDrawPdf({tournament,teams,matches})}><i className="bi bi-file-earmark-pdf me-2"/>Download player draw (PDF)</button>}
      <button className="btn btn-outline-primary" onClick={copyLive}><i className="bi bi-qr-code me-2"/>Copy live link</button>
      <a className="btn btn-primary" href={`/custom-live/${tournament.public_code}`} target="_blank" rel="noreferrer">Live page <i className="bi bi-box-arrow-up-right ms-1"/></a>
    </div></div>
    {error&&<div className="alert alert-danger">{error}</div>}{notice&&<div className="alert alert-success">{notice}</div>}
    <QRCodeCard publicCode={tournament.public_code} livePath="/custom-live" />
    <div className="row g-3 mb-4"><div className="col-6 col-lg-3"><div className="card henley-stat"><small>Teams registered</small><strong>{teams.length}/12</strong></div></div><div className="col-6 col-lg-3"><div className="card henley-stat"><small>Section games saved</small><strong>{roundRobin.filter(m=>m.completed).length}/30</strong></div></div><div className="col-6 col-lg-3"><div className="card henley-stat"><small>Touchers leaderboard</small><strong>{touchers.length} players</strong></div></div><div className="col-6 col-lg-3"><div className="card henley-stat"><small>Status</small><strong className="text-capitalize">{tournament.status}</strong></div></div></div>
    <div className="card shadow-sm border-0 mb-4"><div className="card-header bg-white fw-bold">1. Tournament setup and team registration</div><div className="card-body">
      <div className="row g-2 align-items-end mb-3"><div className="col-md-4"><label className="form-label">Henley player / Captain</label><input className="form-control" value={captain} onChange={e=>setCaptain(e.target.value)} placeholder="Captain name"/></div><div className="col-md-4"><label className="form-label">Outside player 1</label><input className="form-control" value={outside1} onChange={e=>setOutside1(e.target.value)} placeholder="Player name"/></div><div className="col-md-4"><label className="form-label">Outside player 2</label><input className="form-control" value={outside2} onChange={e=>setOutside2(e.target.value)} placeholder="Player name"/></div><div className="col-12"><button className="btn btn-primary" disabled={busy||teams.length>=12} onClick={addTeam}>Add team ({teams.length}/12)</button></div></div>
      <div className="table-responsive"><table className="table table-sm align-middle"><thead><tr><th>#</th><th>Henley captain</th><th>Outside player 1</th><th>Outside player 2</th><th>Section</th><th/></tr></thead><tbody>{teams.map(t=><tr key={t.id}><td>{t.team_number}</td><td>{t.captain_name}</td><td>{t.outside_player_1}</td><td>{t.outside_player_2}</td><td>{t.section_name||"Pending draw"}</td><td>{!matches.length&&<button className="btn btn-sm btn-outline-danger" onClick={()=>mutate(()=>deleteCustomTournamentTeam(t.id),"Team removed.")}>Remove</button>}</td></tr>)}</tbody></table></div>
      <div className="mt-3"><label className="form-label fw-semibold">Available rinks (comma separated)</label><input className="form-control" value={rinkText} onChange={e=>setRinkText(e.target.value)}/><div className="form-text">At least six unique rink labels are required. Each round uses six different rinks for its six simultaneous matches.</div><button className="btn btn-outline-secondary btn-sm mt-2" disabled={busy} onClick={saveRinks}>Save rink list</button></div>
      <div className="mt-3"><button className="btn btn-success" disabled={busy||teams.length!==12||matches.length>0} onClick={draw}><i className="bi bi-shuffle me-2"/>Generate random sections, fixtures and rinks</button>{matches.length>0&&<span className="ms-3 text-success small">Draw saved. Existing team pairings are protected from accidental regeneration.</span>}</div>
    </div></div>
    {matches.length>0&&<>
      <div className="card shadow-sm border-0 mb-4"><div className="card-header bg-white fw-bold">2. Section standings</div><div className="card-body"><p className="small text-muted">Points = match points (4 win / 2 draw) + skins (1 per end won). A tied end awards no skin. Ranking currently uses total points, match points, skins, shot difference, then shots scored.</p><div className="row g-4">{[["A",standingsA],["B",standingsB]].map(([section,rows])=><div className="col-lg-6" key={section}><h5>Section {section}</h5><div className="table-responsive"><table className="table table-sm"><thead><tr><th>#</th><th>Team</th><th>P</th><th>W-D-L</th><th>Skins</th><th>Pts</th></tr></thead><tbody>{rows.map((r,i)=><tr key={r.team.id}><td>{i+1}</td><td>{teamLabel(r.team)}</td><td>{r.played}</td><td>{r.wins}-{r.draws}-{r.losses}</td><td>{r.skins}</td><td className="fw-bold">{r.totalPoints}</td></tr>)}</tbody></table></div></div>)}</div></div></div>
      <div className="card shadow-sm border-0 mb-4"><div className="card-header bg-white fw-bold">3. Fixtures and scoring</div><div className="card-body">
        {[1,2,3,4,5,6].map(round=>{const list=matches.filter(m=>m.round_number===round);if(!list.length)return null;return <div className="mb-4" key={round}><h5>{round<=3?`Saturday – Round ${round}`:round<=5?`Sunday – Round ${round}`:"Sunday – Playoffs"}</h5><div className="row g-3">{list.map(m=><div className="col-12 col-xl-6" key={m.id}><MatchEditor match={m} draft={drafts[m.id]||{}} setDraft={setDraft} onSave={()=>saveMatch(m)} busy={busy}/></div>)}</div></div>})}
      </div></div>
      <div className="card shadow-sm border-0 mb-4"><div className="card-header bg-white fw-bold">4. Individual Touchers leaderboard</div><div className="card-body"><p className="small text-muted">Only the five round-robin games count. Bronze playoff and Final touchers are excluded.</p>{touchers.length===0?<p className="text-muted mb-0">No touchers recorded yet.</p>:<div className="table-responsive"><table className="table"><thead><tr><th>Position</th><th>Player</th><th>Team</th><th>Touchers</th></tr></thead><tbody>{touchers.map((p,i)=><tr key={p.key}><td>{i+1}</td><td className="fw-semibold">{p.playerName}</td><td>Team {p.teamNumber}</td><td className="fw-bold">{p.total}</td></tr>)}</tbody></table></div>}</div></div>
      <div className="d-flex flex-wrap gap-2 mb-5"><button className="btn btn-warning" disabled={busy||!allRRComplete||matches.some(m=>m.match_type!=="round_robin")} onClick={addPlayoffs}>Create Bronze Playoff and Final</button><span className="small text-muted align-self-center">Available after all 30 section games are completed. Current playoff pairing: section runners-up for Bronze; section winners for Final (provisional).</span></div>
    </>}
  </div>;
}

function MatchEditor({match,draft,setDraft,onSave,busy}) {
  const isPlayoff=match.match_type!=="round_robin";
  const update=(key,value)=>setDraft(match.id,key,value);
  const savedTouch=(teamId,slot)=>match.toucher_entries?.find(x=>x.team_id===teamId&&x.player_slot===slot)?.toucher_count??0;
  return <div className="card h-100 border"><div className="card-header bg-light d-flex justify-content-between"><strong>{match.match_type==="bronze"?"Bronze playoff":match.match_type==="final"?"Final":`Section ${match.section_name} · Match ${match.match_number}`}</strong><span className="d-flex gap-2"><span className="badge bg-secondary">{match.rink_label||"Rink TBC"}</span><span className="badge bg-info text-dark">15 ends</span></span></div><div className="card-body">
    {[["A",match.teamA,"shotsA","skinsA"],["B",match.teamB,"shotsB","skinsB"]].map(([side,team,shotKey,skinKey])=><div className="row g-2 align-items-end mb-3" key={side}><div className="col-12 fw-semibold">{team?teamLabel(team):"Team TBD"}</div><div className="col-6"><label className="form-label small">Shots</label><input type="number" min="0" className="form-control" value={draft[shotKey]??match[`shots_${side.toLowerCase()}`]??""} onChange={e=>update(shotKey,e.target.value)}/></div><div className="col-6"><label className="form-label small">Skins won (0–15)</label><input type="number" min="0" max="15" className="form-control" value={draft[skinKey]??match[`skins_${side.toLowerCase()}`]??0} onChange={e=>update(skinKey,e.target.value)}/></div></div>)}
    {!isPlayoff&&<div className="border-top pt-2"><div className="fw-semibold small mb-2">Touchers per player</div>{[["A",match.teamA],["B",match.teamB]].map(([side,team])=><div className="mb-2" key={side}><div className="small fw-semibold">Team {team?.team_number} – {side}</div>{slots.map(slot=><div className="d-flex align-items-center gap-2 py-1" key={slot.key}><span className="small flex-grow-1">{slot.key==="captain"?team?.captain_name:slot.key==="outside_1"?team?.outside_player_1:team?.outside_player_2}</span><input aria-label={`${slot.label} touchers`} type="number" min="0" className="form-control form-control-sm" style={{maxWidth:85}} value={draft[`t_${team?.id}_${slot.key}`]??savedTouch(team?.id,slot.key)} onChange={e=>update(`t_${team?.id}_${slot.key}`,e.target.value)}/></div>)}</div>)}</div>}
    {isPlayoff&&<div className="small text-muted mb-2">Touchers are not counted in playoff matches.</div>}
    <div className="d-flex justify-content-between align-items-center mt-3"><span className={`small ${match.completed?"text-success":"text-muted"}`}>{match.completed?"Score saved":"Awaiting score"}</span><button className="btn btn-sm btn-primary" disabled={busy||!teamExists(match)} onClick={onSave}>Save score</button></div>
  </div></div>;
}
function teamExists(match){return Boolean(match.teamA?.id&&match.teamB?.id);}
export default function CustomTournaments() {
  const {tournamentId}=useParams();
  return tournamentId?<CustomTournamentWorkspace/>:<CustomTournamentList/>;
}
