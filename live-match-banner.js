(() => {
  "use strict";
  const ids = ["liveMatchBanner","liveBannerCompetition","liveBannerHomeLogo","liveBannerHome","liveBannerScore","liveBannerClock","liveBannerAwayLogo","liveBannerAway","liveBannerUpdated","liveBannerLink"];
  const $ = id => document.getElementById(id);
  if (ids.some(id => !$(id))) return;
  const leagues = [
    ["eng.1","الدوري الإنجليزي الممتاز"],
    ["uefa.europa","الدوري الأوروبي"],
    ["eng.league_cup","كأس الرابطة الإنجليزية"],
    ["eng.fa","كأس الاتحاد الإنجليزي"]
  ];
  const normalize = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\b(fc|afc|cf|sc)\b/g,"").replace(/[^a-z0-9]/g,"");
  const isSunderland = team => [team?.displayName,team?.shortDisplayName,team?.name,team?.abbreviation].some(name => {
    const n=normalize(name);
    return n==="sunderland" || n==="sunderlandafc";
  });
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let busy=false, timer=null, lastLiveEvent=null, lastSuccess=null;
  function render(event, leagueName) {
    const competition=event.competitions?.[0];
    const teams=competition?.competitors||[];
    const home=teams.find(t=>t.homeAway==="home");
    const away=teams.find(t=>t.homeAway==="away");
    if(!home||!away)return;
    const status=competition.status||event.status||{};
    const type=status.type||{};
    const clock=status.displayClock||type.shortDetail||type.detail||"";
    const hs=home.score ?? "0", as=away.score ?? "0";
    $("liveBannerCompetition").textContent=leagueName;
    $("liveBannerHome").textContent=home.team?.shortDisplayName||home.team?.displayName||home.team?.name||"الفريق";
    $("liveBannerAway").textContent=away.team?.shortDisplayName||away.team?.displayName||away.team?.name||"الفريق";
    $("liveBannerScore").textContent=hs+" - "+as;
    $("liveBannerClock").textContent=clock ? "مباشر · "+clock : "المباراة جارية";
    const homeLogo=home.team?.logo||"", awayLogo=away.team?.logo||"";
    $("liveBannerHomeLogo").src=homeLogo;
    $("liveBannerAwayLogo").src=awayLogo;
    $("liveBannerHomeLogo").hidden=!homeLogo;
    $("liveBannerAwayLogo").hidden=!awayLogo;
    $("liveBannerHomeLogo").alt=$("liveBannerHome").textContent;
    $("liveBannerAwayLogo").alt=$("liveBannerAway").textContent;
    $("liveBannerUpdated").textContent="آخر تحقق: "+new Intl.DateTimeFormat("ar-SA",{timeZone:"Asia/Riyadh",hour:"numeric",minute:"2-digit",second:"2-digit"}).format(lastSuccess||new Date());
    $("liveBannerLink").href="match-center.html?event="+encodeURIComponent(event.id)+"&league="+encodeURIComponent(leagues.find(([id])=>id===event.__league)?.[0]||event.__league||"eng.1");
    $("liveMatchBanner").hidden=false;
  }
  async function fetchLeague(league) {
    const date=new Date().toISOString().slice(0,10).replace(/-/g,"");
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),9000);
    try {
      const url="https://site.api.espn.com/apis/site/v2/sports/soccer/"+league+"/scoreboard?dates="+date+"&limit=300";
      const response=await fetch(url,{cache:"no-store",signal:controller.signal});
      if(!response.ok)throw new Error("ESPN "+league+" HTTP "+response.status);
      const data=await response.json();
      return (data.events||[]).filter(event=>{
        const game=event.competitions?.[0];
        const teams=game?.competitors||[];
        const hasSunderland=teams.some(t=>isSunderland(t.team));
        const state=game?.status?.type?.state||event.status?.type?.state;
        return hasSunderland && state==="in";
      }).map(event=>({...event,__league:league}));
    } finally { clearTimeout(timeout); }
  }
  async function checkLive() {
    if(busy || document.visibilityState==="hidden")return;
    busy=true;
    try {
      const results=await Promise.allSettled(leagues.map(([league])=>fetchLeague(league)));
      const live=results.filter(r=>r.status==="fulfilled").flatMap(r=>r.value);
      if(live.length) {
        live.sort((a,b)=>new Date(b.date||0)-new Date(a.date||0));
        lastLiveEvent=live[0];
        lastSuccess=new Date();
        const leagueName=leagues.find(([id])=>id===lastLiveEvent.__league)?.[1]||"مباراة سندرلاند";
        render(lastLiveEvent,leagueName);
      } else if(results.every(r=>r.status==="fulfilled")) {
        lastLiveEvent=null;
        $("liveMatchBanner").hidden=true;
      } else if(lastLiveEvent) {
        $("liveBannerUpdated").textContent="تعذر تحديث المصدر الآن · نحتفظ بآخر حالة مؤكدة";
      }
    } catch(error) {
      console.warn("Live match banner:",error);
      if(lastLiveEvent)$("liveBannerUpdated").textContent="تعذر تحديث المصدر الآن · نحتفظ بآخر حالة مؤكدة";
    } finally { busy=false; }
  }
  function start() {
    if(timer)clearInterval(timer);
    checkLive();
    timer=setInterval(checkLive,30000);
  }
  document.addEventListener("visibilitychange",()=>{
    if(document.visibilityState==="visible")checkLive();
  });
  start();
})();