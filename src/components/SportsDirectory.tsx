import React, { useState } from 'react';
import { ArrowLeft, ChevronRight, CalendarDays, MapPin, ShieldCheck, Trophy } from 'lucide-react';
import { SPORTS_LEAGUES, findSportsRoute, slugifyTeam, getTeamBranding, getTeamLogoUrl } from '../data/sportsTeams';

type Props = { pathname: string; onNavigate: (path: string) => void };

const TeamLogo: React.FC<{ league: string; team: string; large?: boolean }> = ({ league, team, large = false }) => {
  const [failed, setFailed] = useState(false);
  const url = getTeamLogoUrl(league, team);
  return <div className={`flex shrink-0 items-center justify-center rounded-2xl border border-slate-100 bg-white ${large ? 'h-28 w-28 p-3' : 'h-14 w-14 p-2'}`}>
    {url && !failed ? <img src={url} alt={team + ' official team logo'} loading="lazy" decoding="async" onError={() => setFailed(true)} className="h-full w-full object-contain"/> : <span className="text-sm font-black text-[#315EFB]">{team.split(/\\s+/).map(word=>word[0]).slice(-2).join('')}</span>}
  </div>;
};

const MascotMark: React.FC<{ league: string; team: string }> = ({ league, team }) => {
  const mascot = getTeamBranding(league, team);
  return <div className="flex items-center gap-3 rounded-2xl border border-blue-100 bg-blue-50/60 p-4">
    <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-white text-3xl shadow-sm" aria-hidden="true">{mascot.mascotEmoji}</span>
    <div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#315EFB]">Team mascot</p><p className="mt-1 text-sm font-bold text-slate-900">{mascot.mascot}</p><p className="mt-0.5 text-xs text-slate-500">Mascot identity</p></div>
  </div>;
};

export const SportsDirectory: React.FC<Props> = ({ pathname, onNavigate }) => {
  const route = findSportsRoute(pathname);
  const activeLeague = route?.league;
  const activeTeam = route?.team;

  if (!route || !route.valid) {
    return <section className="mx-auto max-w-6xl px-5 py-16"><h1 className="text-3xl font-bold">Sports directory</h1><p className="mt-2 text-sm text-slate-600">Choose a league to browse its teams.</p><div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{SPORTS_LEAGUES.map(league => <button key={league.slug} onClick={() => onNavigate('/'+league.slug)} className="rounded-2xl border border-slate-200 p-6 text-left hover:border-[#315EFB]"><span className="text-2xl font-extrabold">{league.name}</span><span className="mt-2 block text-sm text-slate-500">{league.teams.length} teams · {league.country}</span></button>)}</div></section>;
  }

  if (activeLeague && activeTeam) {
    return <section className="mx-auto max-w-6xl px-5 py-10">
      <button onClick={() => onNavigate('/'+activeLeague.slug)} className="mb-8 inline-flex items-center gap-2 text-sm font-semibold text-[#315EFB]"><ArrowLeft size={16}/> All {activeLeague.name} teams</button>
      <div className="grid gap-6 rounded-3xl bg-slate-950 p-7 text-white sm:grid-cols-[auto_1fr] sm:items-center sm:p-10">
        <TeamLogo league={activeLeague.slug} team={activeTeam} large/>
        <div><p className="text-xs font-bold uppercase tracking-[.2em] text-blue-300">{activeLeague.name} · Official team profile</p><h1 className="mt-3 text-3xl font-extrabold sm:text-5xl">{activeTeam}</h1><p className="mt-3 max-w-2xl text-sm text-slate-300">Team hub for schedules, fixtures, venues and ticket listings. Official game listings will appear here when published and verified.</p></div>
      </div>
      <div className="mt-6"><MascotMark league={activeLeague.slug} team={activeTeam}/></div>
      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 p-5"><CalendarDays className="text-[#315EFB]"/><h2 className="mt-3 font-bold">Fixtures & games</h2><p className="mt-1 text-sm text-slate-500">Schedule will populate when verified fixture data is connected.</p></div>
        <div className="rounded-2xl border border-slate-200 p-5"><MapPin className="text-[#315EFB]"/><h2 className="mt-3 font-bold">Home venue</h2><p className="mt-1 text-sm text-slate-500">Venue details will be added with the official team and event feed.</p></div>
        <div className="rounded-2xl border border-slate-200 p-5"><ShieldCheck className="text-[#315EFB]"/><h2 className="mt-3 font-bold">Ticket listings</h2><p className="mt-1 text-sm text-slate-500">Only verified event and ticket inventory will be offered.</p></div>
      </div>
      <div className="mt-8"><h2 className="text-lg font-bold">More {activeLeague.name} teams</h2><div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">{activeLeague.teams.filter(team => team !== activeTeam).map(team => <button key={team} onClick={() => onNavigate('/'+activeLeague.slug+'/'+slugifyTeam(team))} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-3 text-left text-sm hover:border-[#315EFB]"><TeamLogo league={activeLeague.slug} team={team}/><span className="min-w-0 flex-1 font-medium">{team}</span><ChevronRight className="h-4 w-4 shrink-0 text-slate-400"/></button>)}</div></div>
    </section>;
  }

  return <section className="mx-auto max-w-6xl px-5 py-10">
    <button onClick={() => onNavigate('/sports')} className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-[#315EFB]"><ArrowLeft size={16}/> All sports</button>
    <div className="border-b border-slate-200 pb-6"><p className="text-xs font-bold uppercase tracking-[.2em] text-[#315EFB]">{activeLeague?.country}</p><h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">{activeLeague?.name} Teams</h1><p className="mt-2 text-sm text-slate-500">Browse every {activeLeague?.name} franchise. Each listing includes its team logo and mascot identity.</p></div>
    <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{activeLeague?.teams.map(team => { const mascot = getTeamBranding(activeLeague.slug,team); return <button key={team} onClick={() => onNavigate('/'+activeLeague.slug+'/'+slugifyTeam(team))} className="group flex min-h-24 items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:-translate-y-0.5 hover:border-[#315EFB] hover:shadow-sm"><TeamLogo league={activeLeague.slug} team={team}/><span className="min-w-0 flex-1"><span className="block text-sm font-bold leading-snug">{team}</span><span className="mt-1 block text-xs text-slate-500">{mascot.mascot}</span></span><ChevronRight className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-[#315EFB]"/></button>;})}</div>
  </section>;
};
