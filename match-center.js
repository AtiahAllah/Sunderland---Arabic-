(() => {
  const $ = id => document.getElementById(id);
  const state = { fixtures: [], selected: null, eventId: null, league: null, timer: null, busy: false, lastPayload: null, lastSuccess: null };
  const LEAGUES = {
    "الدوري الإنجليزي الممتاز":"eng.1",
    "الدوري الأوروبي":"uefa.europa",
    "كأس الرابطة الإنجليزية":"eng.league_cup",
    "كأس الاتحاد الإنجليزي":"eng.fa"
  };
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const norm = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\b(fc|afc|cf|sc)\b/g,"").replace(/[^a-z0-9]/g,"");
  const fmtDate = value => value ? new Intl.DateTimeFormat("ar-SA",{timeZone:"Asia/Riyadh",weekday:"long",day:"numeric",month:"long",hour:"numeric",minute:"2-digit"}).format(new Date(value)) : "";
  const isLive = status => ["IN_PLAY","LIVE","PAUSED"].includes(status);
  const setFresh = (message,active=false) => {
    $("mcUpdateText").textContent = message;
    $("mcFreshness").querySelector(".mc-dot").classList.toggle("active",active);
  };
  function allMatches(data) {
    const list = [...(data.upcomingFixtures||[]),...(data.recentResults||[])];
    if(data.nextMatch) list.unshift(data.nextMatch);
    const seen = new Set();
    return list.filter(m => {
      const key = String(m.id || (m.home+"-"+m.away+"-"+m.date));
      if(seen.has(key)) return false; seen.add(key); return true;
    }).sort((a,b) => {
      const liveA=isLive(a.status), liveB=isLive(b.status);
      if(liveA!==liveB) return liveA?-1:1;
      const futureA=a.status!=="FINISHED", futureB=b.status!=="FINISHED";
      if(futureA!==futureB) return futureA?-1:1;
      const delta=new Date(a.date)-new Date(b.date);
      return futureA?delta:-delta;
    });
  }
  function fillPicker(matches) {
    const select=$("mcMatchSelect");
    select.innerHTML=matches.map((m,i)=> {
      const score=Number.isFinite(m.homeScore)&&Number.isFinite(m.awayScore) ? " — "+m.homeScore+":"+m.awayScore : "";
      return '<option value="'+esc(m.id)+'">'+esc(m.home+" × "+m.away+score+" · "+fmtDate(m.date))+'</option>';
    }).join("");
    const params=new URLSearchParams(location.search);\n    const requested=params.get("match") || (params.get("event") ? "espn-"+params.get("event") : null);
    const chosen=matches.find(m=>String(m.id)===requested) || matches.find(m=>isLive(m.status)) || matches.find(m=>m.status!=="FINISHED") || matches[0];
    if(chosen){select.value=String(chosen.id);selectMatch(chosen.id);}
  }
  function selectMatch(id) {
    state.selected=state.fixtures.find(m=>String(m.id)===String(id));
    state.eventId=null; state.league=null; state.lastPayload=null;
    if(!state.selected)return;
    history.replaceState(null,"","?match="+encodeURIComponent(state.selected.id));
    renderScore(state.selected,null);
    $("mcEvents").innerHTML='<p class="mc-empty">جارٍ جلب أحداث المباراة...</p>';
    $("mcStats").innerHTML='<p class="mc-empty">جارٍ تحميل الإحصائيات...</p>';
    $("mcLineups").innerHTML='<p class="mc-empty">جارٍ تحميل التشكيلات...</p>';
    refresh(true);
    schedule(60000);
  }
  function renderScore(match, summary) {
    const header=summary?.header?.competitions?.[0];
    const competitors=header?.competitors||[];
    const home=competitors.find(x=>x.homeAway==="home");
    const away=competitors.find(x=>x.homeAway==="away");
    const homeName=home?.team?.displayName||match.home;
    const awayName=away?.team?.displayName||match.away;
    const hs=home?.score!=null?Number(home.score):match.homeScore;
    const as=away?.score!=null?Number(away.score):match.awayScore;
    const status=header?.status?.type||{};
    const statusText=status.detail||status.shortDetail||match.status||"";
    const live=String(status.state||"") === "in" || isLive(match.status);
    const score=Number.isFinite(hs)&&Number.isFinite(as) ? hs+" - "+as : "VS";
    const homeLogo=home?.team?.logo||match.homeCrest||"";
    const awayLogo=away?.team?.logo||match.awayCrest||"";
    const clock=header?.status?.displayClock||match.clock||"";
    $("mcScoreboard").innerHTML=
      '<div class="mc-score-top"><span>'+esc(match.competition||"مباراة سندرلاند")+'</span><span class="mc-status '+(live?"live":"")+'">'+(live?"● مباشر":esc(statusText))+'</span></div>'+
      '<div class="mc-score-teams"><div class="mc-team">'+(homeLogo?'<img src="'+esc(homeLogo)+'" alt="" onerror="this.style.display=\'none\'">':"")+'<strong>'+esc(homeName)+'</strong></div><div class="mc-score">'+esc(score)+'</div><div class="mc-team">'+(awayLogo?'<img src="'+esc(awayLogo)+'" alt="" onerror="this.style.display=\'none\'">':"")+'<strong>'+esc(awayName)+'</strong></div></div>'+
      '<div class="mc-score-meta">'+esc(clock?clock+" · ":"")+esc(fmtDate(match.date))+'</div>';
  }
  async function getEventId(match) {
    const league=LEAGUES[match.competition];
    if(!league)return null;
    state.league=league;
    if(String(match.id||"").startsWith("espn-"))return String(match.id).slice(5);
    const date=new Date(match.date).toISOString().slice(0,10).replace(/-/g,"");
    const url="https://site.api.espn.com/apis/site/v2/sports/soccer/"+league+"/scoreboard?dates="+date+"&limit=300";
    const response=await fetch(url,{cache:"no-store"});
    if(!response.ok)throw new Error("تعذر قراءة جدول ESPN ("+response.status+")");
    const data=await response.json();
    const event=(data.events||[]).find(item=>{
      const teams=item.competitions?.[0]?.competitors||[];
      const h=teams.find(t=>t.homeAway==="home"),a=teams.find(t=>t.homeAway==="away");
      return h&&a&&norm(h.team?.displayName)===norm(match.home)&&norm(a.team?.displayName)===norm(match.away);
    });
    return event?.id||null;
  }
  function eventArray(payload) {
    const arrays=[payload?.keyEvents,payload?.commentary?.items,payload?.commentary,payload?.plays,payload?.scoringPlays];
    for(const value of arrays){if(Array.isArray(value)&&value.length)return value;}
    return [];
  }
  function classifyEvent(item) {
    const raw=[item.type?.text,item.type?.name,item.type,item.text,item.shortText,item.description].filter(x=>typeof x==="string").join(" ").toLowerCase();
    if(/goal|scor|penalty.*(scored|goal)|own.goal/.test(raw))return ["⚽","هدف"];
    if(/red.card|yellow.card|caution|send.off/.test(raw))return ["🟥","بطاقة"];
    if(/substitut|replaced|comes on|comes off/.test(raw))return ["🔁","تبديل"];
    if(/var|video review/.test(raw))return ["📺","تقنية الفيديو"];
    if(/half.time|kick.off|full.time|match.end/.test(raw))return ["⏱️","توقف اللعب"];
    return ["•","حدث"];
  }
  function eventTime(item) {
    return item.clock?.displayValue||item.clock?.value||item.time||item.minute||item.period?.displayValue||"";
  }
  function renderEvents(payload) {
    let events=eventArray(payload);
    events=events.filter(item=>item && (item.text||item.shortText||item.description||item.type));
    const meaningful=events.filter(item=>{
      const [icon,label]=classifyEvent(item);
      return label!=="حدث" || /goal|card|substitut|var|half.time|full.time|kick.off/i.test(String(item.text||item.shortText||item.type?.text||""));
    });
    $("mcEventCount").textContent=meaningful.length+" حدث";
    if(!meaningful.length){$("mcEvents").innerHTML='<p class="mc-empty">لا توجد أحداث مسجلة من المصدر حتى الآن.</p>';return;}
    $("mcEvents").innerHTML=meaningful.slice().reverse().map(item=>{
      const [icon,label]=classifyEvent(item);
      const text=item.text||item.shortText||item.description||item.type?.text||label;
      const time=eventTime(item);
      return '<article class="mc-event"><time class="mc-event-time">'+esc(time)+'</time><span class="mc-event-icon">'+icon+'</span><div class="mc-event-text">'+esc(text)+'<span class="mc-event-type">'+esc(label)+'</span></div></article>';
    }).join("");
  }
  function renderStats(payload) {
    const teams=payload?.boxscore?.teams||[];
    if(teams.length<2){$("mcStats").innerHTML='<p class="mc-empty">إحصائيات المباراة غير متاحة من المصدر حاليًا.</p>';return;}
    const home=teams[0],away=teams[1];
    const hstats=home.statistics||[],astats=away.statistics||[];
    const pairs=[];
    for(const hs of hstats){
      const as=astats.find(x=>x.name===hs.name);
      if(!as)continue;
      const name=hs.label||hs.displayName||hs.name;
      const hv=Number(hs.value),av=Number(as.value);
      pairs.push({name,h:hs.displayValue??hs.value,a:as.displayValue??as.value,hv:Number.isFinite(hv)?hv:null,av:Number.isFinite(av)?av:null});
    }
    if(!pairs.length){$("mcStats").innerHTML='<p class="mc-empty">لا توجد إحصائيات منشورة لهذه المباراة حتى الآن.</p>';return;}
    $("mcStats").innerHTML=pairs.map(s=>{
      const total=(s.hv??0)+(s.av??0),hp=total>0?(s.hv/total*100):50,ap=100-hp;
      return '<div class="mc-stat"><div class="mc-stat-label"><span>'+esc(s.name)+'</span></div><div class="mc-stat-values"><b>'+esc(s.h)+'</b><div class="mc-stat-track"><i class="mc-stat-home" style="width:'+hp+'%"></i><i class="mc-stat-away" style="width:'+ap+'%"></i></div><b>'+esc(s.a)+'</b></div></div>';
    }).join("");
  }
  function renderLineups(payload) {
    const rosters=payload?.rosters||[];
    if(!rosters.length){$("mcLineups").innerHTML='<p class="mc-empty">لم تصل التشكيلات الرسمية من المصدر بعد.</p>';return;}
    const groups=rosters.slice(0,2).map((team,index)=>{
      const roster=team.roster||team.players||[];
      const starters=roster.filter(p=>p.starter===true||p.starter==="true"||p.type?.name==="Starter");
      const subs=roster.filter(p=>!starters.includes(p));
      const name=team.team?.displayName||team.displayName||(index===0?state.selected.home:state.selected.away);
      const renderList=list=>list.length?list.map(p=>{
        const athlete=p.athlete||p;
        const nm=athlete.displayName||athlete.fullName||athlete.name||"لاعب";
        const pos=p.position?.abbreviation||p.position?.displayName||"";
        return '<div class="mc-player">'+esc(nm)+'<small>'+esc(pos)+'</small></div>';
      }).join(""):'<p class="mc-empty">غير متاح</p>';
      return '<div class="mc-lineup-team"><div class="mc-lineup-title">'+esc(name)+'</div><div class="mc-player-list">'+renderList(starters)+'</div><div class="mc-lineup-title" style="margin-top:14px">البدلاء</div><div class="mc-player-list">'+renderList(subs)+'</div></div>';
    }).join("");
    $("mcLineups").innerHTML='<div class="mc-lineup-columns">'+groups+'</div>';
  }
  async function refresh(force=false) {
    if(state.busy||!state.selected)return;
    state.busy=true;
    try{
      if(!state.eventId)state.eventId=await getEventId(state.selected);
      if(!state.eventId){
        renderScore(state.selected,null);
        $("mcEvents").innerHTML='<p class="mc-empty">لم تتوفر تغطية تفصيلية لهذه المباراة في مصدر البيانات بعد. ستتم إعادة المحاولة تلقائيًا.</p>';
        setFresh("تعذر العثور على تغطية تفصيلية — إعادة المحاولة لاحقًا",false);
        return;
      }
      const url="https://site.api.espn.com/apis/site/v2/sports/soccer/"+state.league+"/summary?event="+encodeURIComponent(state.eventId);
      const response=await fetch(url,{cache:"no-store"});
      if(!response.ok)throw new Error("ESPN summary HTTP "+response.status);
      const payload=await response.json();
      state.lastPayload=payload;state.lastSuccess=new Date();
      renderScore(state.selected,payload);renderEvents(payload);renderStats(payload);renderLineups(payload);
      const detail=payload.header?.competitions?.[0]?.status?.type?.detail||"";
      setFresh("آخر جلب من المصدر: "+new Intl.DateTimeFormat("ar-SA",{timeZone:"Asia/Riyadh",hour:"numeric",minute:"2-digit",second:"2-digit"}).format(state.lastSuccess)+(detail?" · "+detail:""),true);
      const matchState=payload.header?.competitions?.[0]?.status?.type?.state;
      if(matchState==="post"){if(state.timer)clearInterval(state.timer);state.timer=null;}
      else schedule(matchState==="in"?20000:60000);
    }catch(error){
      console.warn("Match centre refresh:",error);
      setFresh("تعذر جلب تحديث جديد؛ نحتفظ بآخر بيانات مؤكدة",false);
    }finally{state.busy=false;}
  }
  function schedule(interval=60000){
    if(state.timer)clearInterval(state.timer);
    state.timer=setInterval(()=>{
      if(document.visibilityState==="visible")refresh();
    },interval);
  }
  async function init(){
    $("mcRefresh").addEventListener("click",()=>refresh(true));
    $("mcMatchSelect").addEventListener("change",e=>selectMatch(e.target.value));
    document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")refresh();});
    try{
      const response=await fetch("fixtures.json?v="+Date.now(),{cache:"no-store"});
      if(!response.ok)throw new Error("fixtures.json HTTP "+response.status);
      const data=await response.json();
      state.fixtures=allMatches(data);
      const params=new URLSearchParams(location.search);
      const directEvent=params.get("event");
      const directLeague=params.get("league");
      if(directEvent && directLeague && Object.values(LEAGUES).includes(directLeague)) {
        try {
          const summaryResponse=await fetch("https://site.api.espn.com/apis/site/v2/sports/soccer/"+encodeURIComponent(directLeague)+"/summary?event="+encodeURIComponent(directEvent),{cache:"no-store"});
          if(summaryResponse.ok) {
            const payload=await summaryResponse.json();
            const game=payload.header?.competitions?.[0];
            const teams=game?.competitors||[];
            const home=teams.find(t=>t.homeAway==="home"), away=teams.find(t=>t.homeAway==="away");
            if(home && away) {
              const stateValue=game.status?.type?.state;
              const competition=Object.entries(LEAGUES).find(([,id])=>id===directLeague)?.[0]||"مباراة سندرلاند";
              state.fixtures.unshift({
                id:"espn-"+directEvent,
                date:game.date||payload.header?.date||new Date().toISOString(),
                status:stateValue==="in"?"IN_PLAY":stateValue==="post"?"FINISHED":"SCHEDULED",
                competition,
                home:home.team?.displayName||home.team?.name||"الفريق المضيف",
                away:away.team?.displayName||away.team?.name||"الفريق الضيف",
                homeCrest:home.team?.logo||"",
                awayCrest:away.team?.logo||"",
                homeScore:home.score==null?null:Number(home.score),
                awayScore:away.score==null?null:Number(away.score),
                clock:game.status?.displayClock||null
              });
            }
          }
        } catch(directError) {
          console.warn("تعذر تحميل المباراة المحددة من رابط التغطية:",directError);
        }
      }
      if(!state.fixtures.length)throw new Error("لا توجد مباريات");
      fillPicker(state.fixtures);
    }catch(error){
      $("mcScoreboard").innerHTML='<p class="mc-empty">تعذر تحميل قائمة المباريات حاليًا. حاول تحديث الصفحة.</p>';
      setFresh("قائمة المباريات غير متاحة",false);
    }
  }
  init();
})();