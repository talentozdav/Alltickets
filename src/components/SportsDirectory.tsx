import React, { useMemo, useState } from 'react';

type Team = { name: string; slug: string };
type League = { id: string; name: string; region: string; teams: Team[] };

const leagues: League[] = [
  { id: 'nba', name: 'NBA', region: 'United States', teams: [
    ['Atlanta Hawks','atlanta-hawks'],['Boston Celtics','boston-celtics'],['Brooklyn Nets','brooklyn-nets'],['Charlotte Hornets','charlotte-hornets'],['Chicago Bulls','chicago-bulls'],['Cleveland Cavaliers','cleveland-cavaliers'],['Dallas Mavericks','dallas-mavericks'],['Denver Nuggets','denver-nuggets'],['Detroit Pistons','detroit-pistons'],['Golden State Warriors','golden-state-warriors'],['Houston Rockets','houston-rockets'],['Indiana Pacers','indiana-pacers'],['LA Clippers','la-clippers'],['Los Angeles Lakers','los-angeles-lakers'],['Memphis Grizzlies','memphis-grizzlies'],['Miami Heat','miami-heat'],['Milwaukee Bucks','milwaukee-bucks'],['Minnesota Timberwolves','minnesota-timberwolves'],['New Orleans Pelicans','new-orleans-pelicans'],['New York Knicks','new-york-knicks'],['Oklahoma City Thunder','oklahoma-city-thunder'],['Orlando Magic','orlando-magic'],['Philadelphia 76ers','philadelphia-76ers'],['Phoenix Suns','phoenix-suns'],['Portland Trail Blazers','portland-trail-blazers'],['Sacramento Kings','sacramento-kings'],['San Antonio Spurs','san-antonio-spurs'],['Toronto Raptors','toronto-raptors'],['Utah Jazz','utah-jazz'],['Washington Wizards','washington-wizards']
  ].map(([name,slug])=>({name,slug})) },
  { id: 'nfl', name: 'NFL', region: 'United States', teams: [
    ['Arizona Cardinals','arizona-cardinals'],['Atlanta Falcons','atlanta-falcons'],['Baltimore Ravens','baltimore-ravens'],['Buffalo Bills','buffalo-bills'],['Carolina Panthers','carolina-panthers'],['Chicago Bears','chicago-bears'],['Cincinnati Bengals','cincinnati-bengals'],['Cleveland Browns','cleveland-browns'],['Dallas Cowboys','dallas-cowboys'],['Denver Broncos','denver-broncos'],['Detroit Lions','detroit-lions'],['Green Bay Packers','green-bay-packers'],['Houston Texans','houston-texans'],['Indianapolis Colts','indianapolis-colts'],['Jacksonville Jaguars','jacksonville-jaguars'],['Kansas City Chiefs','kansas-city-chiefs'],['Las Vegas Raiders','las-vegas-raiders'],['Los Angeles Chargers','los-angeles-chargers'],['Los Angeles Rams','los-angeles-rams'],['Miami Dolphins','miami-dolphins'],['Minnesota Vikings','minnesota-vikings'],['New England Patriots','new-england-patriots'],['New Orleans Saints','new-orleans-saints'],['New York Giants','new-york-giants'],['New York Jets','new-york-jets'],['Philadelphia Eagles','philadelphia-eagles'],['Pittsburgh Steelers','pittsburgh-steelers'],['San Francisco 49ers','san-francisco-49ers'],['Seattle Seahawks','seattle-seahawks'],['Tampa Bay Buccaneers','tampa-bay-buccaneers'],['Tennessee Titans','tennessee-titans'],['Washington Commanders','washington-commanders']
  ].map(([name,slug])=>({name,slug})) },
  { id: 'mlb', name: 'MLB', region: 'United States', teams: [
    ['Arizona Diamondbacks','arizona-diamondbacks'],['Athletics','athletics'],['Atlanta Braves','atlanta-braves'],['Baltimore Orioles','baltimore-orioles'],['Boston Red Sox','boston-red-sox'],['Chicago Cubs','chicago-cubs'],['Chicago White Sox','chicago-white-sox'],['Cincinnati Reds','cincinnati-reds'],['Cleveland Guardians','cleveland-guardians'],['Colorado Rockies','colorado-rockies'],['Detroit Tigers','detroit-tigers'],['Houston Astros','houston-astros'],['Kansas City Royals','kansas-city-royals'],['Los Angeles Angels','los-angeles-angels'],['Los Angeles Dodgers','los-angeles-dodgers'],['Miami Marlins','miami-marlins'],['Milwaukee Brewers','milwaukee-brewers'],['Minnesota Twins','minnesota-twins'],['New York Mets','new-york-mets'],['New York Yankees','new-york-yankees'],['Philadelphia Phillies','philadelphia-phillies'],['Pittsburgh Pirates','pittsburgh-pirates'],['San Diego Padres','san-diego-padres'],['San Francisco Giants','san-francisco-giants'],['Seattle Mariners','seattle-mariners'],['St. Louis Cardinals','st-louis-cardinals'],['Tampa Bay Rays','tampa-bay-rays'],['Texas Rangers','texas-rangers'],['Toronto Blue Jays','toronto-blue-jays'],['Washington Nationals','washington-nationals']
  ].map(([name,slug])=>({name,slug})) },
  { id: 'nhl', name: 'NHL', region: 'United States & Canada', teams: [
    ['Anaheim Ducks','anaheim-ducks'],['Boston Bruins','boston-bruins'],['Buffalo Sabres','buffalo-sabres'],['Calgary Flames','calgary-flames'],['Carolina Hurricanes','carolina-hurricanes'],['Chicago Blackhawks','chicago-blackhawks'],['Colorado Avalanche','colorado-avalanche'],['Columbus Blue Jackets','columbus-blue-jackets'],['Dallas Stars','dallas-stars'],['Detroit Red Wings','detroit-red-wings'],['Edmonton Oilers','edmonton-oilers'],['Florida Panthers','florida-panthers'],['Los Angeles Kings','los-angeles-kings'],['Minnesota Wild','minnesota-wild'],['Montreal Canadiens','montreal-canadiens'],['Nashville Predators','nashville-predators'],['New Jersey Devils','new-jersey-devils'],['New York Islanders','new-york-islanders'],['New York Rangers','new-york-rangers'],['Ottawa Senators','ottawa-senators'],['Philadelphia Flyers','philadelphia-flyers'],['Pittsburgh Penguins','pittsburgh-penguins'],['San Jose Sharks','san-jose-sharks'],['Seattle Kraken','seattle-kraken'],['St. Louis Blues','st-louis-blues'],['Tampa Bay Lightning','tampa-bay-lightning'],['Toronto Maple Leafs','toronto-maple-leafs'],['Utah Mammoth','utah-mammoth'],['Vancouver Canucks','vancouver-canucks'],['Vegas Golden Knights','vegas-golden-knights'],['Washington Capitals','washington-capitals'],['Winnipeg Jets','winnipeg-jets']
  ].map(([name,slug])=>({name,slug})) },
  { id: 'premier-league', name: 'Premier League', region: 'England', teams: [
    ['AFC Bournemouth','bournemouth'],['Arsenal','arsenal'],['Aston Villa','aston-villa'],['Brentford','brentford'],['Brighton & Hove Albion','brighton-hove-albion'],['Chelsea','chelsea'],['Coventry City','coventry-city'],['Crystal Palace','crystal-palace'],['Everton','everton'],['Fulham','fulham'],['Hull City','hull-city'],['Ipswich Town','ipswich-town'],['Leeds United','leeds-united'],['Liverpool','liverpool'],['Manchester City','manchester-city'],['Manchester United','manchester-united'],['Newcastle United','newcastle-united'],['Nottingham Forest','nottingham-forest'],['Sunderland','sunderland'],['Tottenham Hotspur','tottenham-hotspur']
  ].map(([name,slug])=>({name,slug})) },
  { id: 'la-liga', name: 'La Liga', region: 'Spain', teams: [
    ['Athletic Club','athletic-club'],['Atlético de Madrid','atletico-madrid'],['CA Osasuna','osasuna'],['Celta','celta-vigo'],['Deportivo Alavés','deportivo-alaves'],['Elche CF','elche'],['FC Barcelona','barcelona'],['Getafe CF','getafe'],['Levante UD','levante'],['Málaga CF','malaga'],['Racing Santander','racing-santander'],['Rayo Vallecano','rayo-vallecano'],['RC Deportivo','deportivo-la-coruna'],['RCD Espanyol','espanyol'],['Real Betis','real-betis'],['Real Madrid','real-madrid'],['Real Sociedad','real-sociedad'],['Sevilla FC','sevilla'],['Valencia CF','valencia'],['Villarreal CF','villarreal']
  ].map(([name,slug])=>({name,slug})) },
  { id: 'bundesliga', name: 'Bundesliga', region: 'Germany', teams: [
    ['FC Bayern Munich','bayern-munich'],['Borussia Dortmund','borussia-dortmund'],['RB Leipzig','rb-leipzig'],['VfB Stuttgart','vfb-stuttgart'],['TSG Hoffenheim','tsg-hoffenheim'],['Bayer Leverkusen','bayer-leverkusen'],['SC Freiburg','sc-freiburg'],['Eintracht Frankfurt','eintracht-frankfurt'],['FC Augsburg','augsburg'],['Mainz 05','mainz-05'],['Union Berlin','union-berlin'],['Borussia Mönchengladbach','borussia-monchengladbach'],['Hamburger SV','hamburger-sv'],['FC Köln','fc-koln'],['Werder Bremen','werder-bremen'],['FC Schalke 04','schalke-04'],['SV Elversberg','elversberg'],['SC Paderborn 07','paderborn-07']
  ].map(([name,slug])=>({name,slug})) },
  { id: 'serie-a', name: 'Serie A', region: 'Italy', teams: [
    ['Atalanta','atalanta'],['Bologna','bologna'],['Cagliari','cagliari'],['Como','como'],['Fiorentina','fiorentina'],['Frosinone','frosinone'],['Genoa','genoa'],['Inter','inter'],['Juventus','juventus'],['Lazio','lazio'],['Lecce','lecce'],['Milan','milan'],['Monza','monza'],['Napoli','napoli'],['Parma','parma'],['Roma','roma'],['Sassuolo','sassuolo'],['Torino','torino'],['Udinese','udinese'],['Venezia','venezia']
  ].map(([name,slug])=>({name,slug})) },
  { id: 'mls', name: 'MLS', region: 'United States & Canada', teams: [
    ['Atlanta United FC','atlanta-united'],['Austin FC','austin-fc'],['Charlotte FC','charlotte-fc'],['Chicago Fire FC','chicago-fire'],['FC Cincinnati','fc-cincinnati'],['Colorado Rapids','colorado-rapids'],['Columbus Crew','columbus-crew'],['D.C. United','dc-united'],['FC Dallas','fc-dallas'],['Houston Dynamo FC','houston-dynamo'],['Inter Miami CF','inter-miami'],['LA Galaxy','la-galaxy'],['Los Angeles FC','lafc'],['Minnesota United FC','minnesota-united'],['CF Montréal','cf-montreal'],['Nashville SC','nashville-sc'],['New England Revolution','new-england-revolution'],['New York City FC','new-york-city-fc'],['New York Red Bulls','new-york-red-bulls'],['Orlando City SC','orlando-city'],['Philadelphia Union','philadelphia-union'],['Portland Timbers','portland-timbers'],['Real Salt Lake','real-salt-lake'],['San Diego FC','san-diego-fc'],['San Jose Earthquakes','san-jose-earthquakes'],['Seattle Sounders FC','seattle-sounders'],['Sporting Kansas City','sporting-kansas-city'],['St. Louis City SC','st-louis-city'],['Toronto FC','toronto-fc'],['Vancouver Whitecaps FC','vancouver-whitecaps']
  ].map(([name,slug])=>({name,slug})) },
];

export function SportsDirectory({ onSelectTeam }: { onSelectTeam: (league: string, team: string, teamName: string) => void }) {
  const [activeLeague, setActiveLeague] = useState('nba');
  const [query, setQuery] = useState('');
  const league = leagues.find((item) => item.id === activeLeague) || leagues[0];
  const visibleTeams = useMemo(() => league.teams.filter((team) => team.name.toLowerCase().includes(query.trim().toLowerCase())), [league, query]);

  return (
    <section id="sports-teams" className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#315EFB]">Teams directory</p>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#111111]">Browse teams by league</h2>
          <p className="mt-1 text-xs text-[#717171]">Choose a team to open its page. Fixtures and ticket listings will appear when verified schedules and inventory are connected.</p>
        </div>
        <label className="text-xs text-[#717171]">Search teams
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search this league" className="mt-1 block w-full sm:w-64 rounded-lg border border-[#EAEAEA] px-3 py-2 text-sm text-[#111111] outline-none focus:border-[#315EFB]" />
        </label>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Sports leagues">
        {leagues.map((item) => (
          <button key={item.id} type="button" role="tab" aria-selected={activeLeague === item.id} onClick={() => { setActiveLeague(item.id); setQuery(''); }} className={`shrink-0 rounded-lg border px-4 py-2 text-xs font-semibold transition-colors ${activeLeague === item.id ? 'border-[#315EFB] bg-blue-50 text-[#315EFB]' : 'border-[#EAEAEA] text-[#444] hover:border-[#315EFB]'}`}>
            {item.name}<span className="ml-2 text-[10px] font-normal opacity-70">{item.teams.length}</span>
          </button>
        ))}
      </div>
      <div className="flex items-center justify-between text-xs text-[#717171]">
        <span>{league.name} · {league.region}</span><span>{visibleTeams.length} teams</span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        {visibleTeams.map((team) => (
          <button key={team.slug} type="button" onClick={() => onSelectTeam(league.id, team.slug, team.name)} className="group flex min-h-14 items-center justify-between gap-2 rounded-xl border border-[#EAEAEA] bg-white px-3 py-3 text-left text-xs font-semibold text-[#111111] transition-colors hover:border-[#315EFB] hover:bg-blue-50/40">
            <span>{team.name}</span><span aria-hidden="true" className="text-[#315EFB] opacity-60 group-hover:opacity-100">↗</span>
          </button>
        ))}
        {visibleTeams.length === 0 && <p className="col-span-full rounded-xl border border-dashed border-[#EAEAEA] p-6 text-center text-sm text-[#717171]">No teams match that search.</p>}
      </div>
    </section>
  );
}
