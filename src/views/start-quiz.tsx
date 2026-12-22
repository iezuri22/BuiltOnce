import { raw } from "hono/html";
import { BUSINESSES, NEED_MAX, NEED_SETS, SEVERAL, TALK, foldNeeds, isBusiness, needSetsFor, needValue, needsFor, type NeedKey } from "../content/needs";
import { projectTypes } from "../lib/requirements";
import { TIMELINES } from "./project-form";

/*
 * Start a project, one question to a screen. The form is an ordinary one: without
 * the script every question shows at once and it posts the same fields. With it,
 * each answer adds a floor to the building in the side panel and a line to the
 * client's brief, and unanswered optional questions can be skipped. Almost
 * everything is a tap: what they're offered to choose from depends on the kind of
 * project and the kind of business (content/needs.ts).
 */

export interface QuizChoice {
  value: string;
  label: string;
  /** What they'd get from it, in a few words. */
  note: string;
  glyph: string;
}

/** The questions in order: [key, its line in the brief]. */
const QUESTIONS = [
  ["type", "Project"],
  ["business", "Business"],
  ["details", "What you need"],
  ["goals", "Goal"],
  ["timeline", "Timing"],
  ["name", "You"],
  ["source", "Found us"],
  ["email", "Contact"],
] as const;
export type QuizStep = (typeof QUESTIONS)[number][0];

const GOALS = [
  ["goal_time", "Save staff time"],
  ["goal_clients", "Bring in more clients"],
  ["goal_paid", "Get paid faster"],
  ["goal_compliance", "Stay on top of compliance"],
  ["goal_costs", "Cut software costs"],
  ["goal_calls", "Fewer calls and emails"],
  ["goal_ontime", "Finish work on time"],
  ["goal_evenings", "Get my evenings back"],
] as const;

const SOURCES = ["Someone referred me", "Google search", "Social media", "An ad", "Met in person", "Somewhere else"];

/** Folds everything ticked into the fields the rest of the app reads. */
export function foldAnswers(values: Record<string, string>): Record<string, string> {
  const out = foldNeeds(values);
  const picked = GOALS.filter(([k]) => out[k]).map(([, label]) => label);
  for (const [k] of GOALS) delete out[k];
  out.goals = [picked.join(", "), out.goals].filter(Boolean).join(". ");
  return out;
}

function Pick({ type, name, value, label, note, glyph, checked }: { type: "radio" | "checkbox"; name: string; value: string; label: string; note?: string; glyph?: string; checked?: boolean }) {
  return (
    <label class="pick">
      <input type={type} name={name} value={value} checked={checked} data-label={label} />
      {glyph && (
        <svg class="pick-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d={glyph} />
        </svg>
      )}
      <span class="pick-text">
        <span>{label}</span>
        {note && <small>{note}</small>}
      </span>
      <i class="pick-mark" aria-hidden="true" />
    </label>
  );
}

/** What they need: one set of answers for each kind of project they chose. QUIZ_JS redraws it when those change. */
function Needs({ values, sets }: { values: Record<string, string>; sets: NeedKey[] }) {
  const business = isBusiness(values.business) ? values.business : undefined;
  const ticked = (values.need ?? "").split("\n");
  const one = sets.length === 1;
  return (
    <div class={one ? "need-list is-one" : "need-list"} data-for={`${sets.join(",")}/${values.business ?? ""}`}>
      {sets.map((key) => (
        <div class="need-set" role="group" aria-label={NEED_SETS[key].ask}>
          {!one && <p class="need-ask">{NEED_SETS[key].ask}</p>}
          <div class="need-picks">
            {needsFor(key, business, one ? NEED_MAX.one : NEED_MAX.several).map((text) => (
              <Pick type="checkbox" name="need" value={needValue(key, text)} label={text} checked={ticked.includes(needValue(key, text))} />
            ))}
          </div>
        </div>
      ))}
      <Pick type="checkbox" name="need" value={needValue("talk", TALK)} label={TALK} checked={ticked.includes(needValue("talk", TALK))} />
    </div>
  );
}

function Question({ id, title, hint, children }: { id: QuizStep; title: any; hint?: any; children: any }) {
  return (
    <div class="q" data-q={id} role="group" aria-labelledby={`q-${id}`}>
      <h2 id={`q-${id}`} tabindex={-1}>
        {title}
      </h2>
      {hint && <p class="q-hint">{hint}</p>}
      {children}
      <p class="q-error" role="alert" hidden />
    </div>
  );
}

export function StartQuiz({
  values,
  type,
  business,
  verify,
  choices,
  error,
  errorStep,
  contact,
}: {
  values: Record<string, string>;
  type?: string;
  business?: string;
  verify: boolean;
  choices: QuizChoice[];
  error?: any;
  errorStep?: QuizStep;
  contact: any;
}) {
  const v = (k: string) => values[k] ?? "";
  const picked = (v("type") || type || "").split(",");
  const trade = v("business") || business;
  const sets = needSetsFor(projectTypes(picked.join(",")));
  const start = errorStep ?? (!type ? "type" : business ? "details" : "business");
  return (
    <section class="quiz" data-start={start} data-fresh={error ? undefined : ""}>
      <div class="quiz-main">
        <form method="post" action="/start" class="quiz-form" novalidate>
          <div class="quiz-top">
            <h1>Start a project</h1>
            <p class="quiz-count" aria-live="polite">
              Eight short questions
            </p>
            <div class="quiz-bar" aria-hidden="true">
              {QUESTIONS.map(() => (
                <i />
              ))}
            </div>
          </div>
          {error && (
            <p class="alert alert-error" role="alert">
              {error}
            </p>
          )}
          <div class="quiz-stage">
            <Question id="type" title="What can we help you with?" hint="Choose as many as you like.">
              <div class="picks picks-tiles">
                {choices.map((o) => (
                  <Pick type="checkbox" name="type" value={o.value} label={o.label} note={o.note} glyph={o.glyph} checked={picked.includes(o.value)} />
                ))}
              </div>
            </Question>
            <Question id="business" title="What kind of business do you run?">
              <div class="picks picks-tiles">
                {BUSINESSES.map((b) => (
                  <Pick type="radio" name="business" value={b.key} label={b.label} note={b.note} glyph={b.glyph} checked={trade === b.key} />
                ))}
              </div>
            </Question>
            <Question id="details" title={sets.length === 1 ? NEED_SETS[sets[0]!].ask : SEVERAL} hint="Choose as many as you like.">
              <Needs values={{ ...values, business: trade ?? "" }} sets={sets} />
              <template class="pick-blank">
                <Pick type="checkbox" name="need" value="" label="" />
              </template>
              <label class="q-more">
                <span>
                  Anything else? <span class="opt">optional</span>
                </span>
                <textarea name="details" rows={2} placeholder="Add a few words, or paste in your notes">
                  {v("details")}
                </textarea>
              </label>
            </Question>
            <Question id="goals" title="What would make this worth it?" hint="Choose as many as you like.">
              <div class="picks picks-2">
                {GOALS.map(([k, label]) => (
                  <Pick type="checkbox" name={k} value="on" label={label} checked={Boolean(v(k))} />
                ))}
              </div>
              <label class="q-more">
                <span>
                  Anything else? <span class="opt">optional</span>
                </span>
                <input name="goals" value={v("goals")} />
              </label>
            </Question>
            <Question id="timeline" title="When do you need it?">
              <div class="picks picks-2">
                {TIMELINES.map((t) => (
                  <Pick type="radio" name="timeline" value={t} label={t} checked={v("timeline") === t} />
                ))}
              </div>
            </Question>
            <Question id="name" title="Who will we be working with?">
              <div class="field-row">
                <label>
                  Your name
                  <input name="name" required autocomplete="name" value={v("name")} />
                </label>
                <label>
                  <span>
                    Company or organization <span class="opt">optional</span>
                  </span>
                  <input name="company" autocomplete="organization" value={v("company")} />
                </label>
              </div>
              <label>
                <span>
                  Website, if you have one <span class="opt">optional</span>
                </span>
                <input name="website" inputmode="url" autocomplete="url" autocapitalize="none" spellcheck={false} placeholder="yourcompany.com" value={v("website")} />
              </label>
            </Question>
            <Question id="source" title="How did you hear about us?">
              <div class="picks picks-2">
                {SOURCES.map((s) => (
                  <Pick type="radio" name="source" value={s} label={s} checked={v("source") === s} />
                ))}
              </div>
            </Question>
            <Question
              id="email"
              title="Where can we reach you?"
              hint={verify ? "We’ll email you a code to confirm it’s you. There’s no password to remember." : "This sets up your client portal. There’s no password to remember."}
            >
              <div class="field-row">
                <label>
                  Work email
                  <input name="email" type="email" required autocomplete="email" value={v("email")} />
                </label>
                <label>
                  <span>
                    Phone <span class="opt">optional</span>
                  </span>
                  <input name="phone" type="tel" autocomplete="tel" value={v("phone")} />
                </label>
              </div>
            </Question>
          </div>
          <label class="hp" aria-hidden="true">
            Leave this empty
            <input name="company_url" tabindex={-1} autocomplete="off" />
          </label>
          <div class="quiz-nav">
            <button type="button" class="btn quiz-next" hidden>
              Continue
            </button>
            <button class="btn quiz-send" type="submit">
              Send my project
            </button>
            <button type="button" class="quiz-back" hidden>
              Back
            </button>
            <p class="quiz-key" aria-hidden="true" hidden />
          </div>
        </form>
        <div class="quiz-contact">{contact}</div>
      </div>
      <aside class="quiz-side" aria-label="Your project brief">
        <div class="quiz-tower">
          <canvas aria-hidden="true" />
        </div>
        <div class="quiz-brief">
          <p class="quiz-brief-head">
            <span>Your project brief</span>
            <span class="quiz-pct">0%</span>
          </p>
          <ol>
            {QUESTIONS.map(([k, label]) => (
              <li data-line={k}>
                <button type="button" disabled>
                  <i aria-hidden="true" />
                  <span>{label}</span>
                  <b />
                </button>
              </li>
            ))}
          </ol>
        </div>
      </aside>
      <script>{raw(`var QUIZ_NEEDS=${JSON.stringify({ sets: NEED_SETS, several: SEVERAL, max: NEED_MAX, talk: TALK })};`)}</script>
      <script>{raw(QUIZ_JS)}</script>
    </section>
  );
}

/* No backticks, backslashes or dollar-braces in here: it's inside a template string. */
const QUIZ_JS = `(function(){
var root=document.querySelector(".quiz");if(!root)return;
var form=root.querySelector("form"),qs=[].slice.call(form.querySelectorAll(".q")),N=qs.length,keys=qs.map(function(q){return q.getAttribute("data-q");});
var $=function(s,el){return (el||root).querySelector(s);},all=function(s,el){return [].slice.call((el||root).querySelectorAll(s));};
var next=$(".quiz-next"),send=$(".quiz-send"),back=$(".quiz-back"),count=$(".quiz-count"),hint=$(".quiz-key"),bars=all(".quiz-bar i"),pct=$(".quiz-pct"),alertBox=$(".alert");
var reduce=matchMedia("(prefers-reduced-motion: reduce)").matches,mouse=matchMedia("(hover: hover) and (pointer: fine)").matches;
var at=0,far=0,sending=false,tower=null,KEY="builtonce-start",store=null;
try{store=window.sessionStorage;}catch(e){}
function f(n){return form.elements[n];}
function val(n){var e=f(n);return e&&e.value?e.value.trim():"";}
function on(n){return form.querySelector("input[name="+n+"]:checked");}
function short(s,n){s=s.split(/[ ]+/).join(" ");return s.length>n?s.slice(0,n-1).trim()+"\\u2026":s;}
function mailOk(s){return /^[^ @]+@[^ @]+[.][^ @.]+$/.test(s);}
function ticks(k){return all("[data-q="+k+"] input[type=checkbox]:checked");}
function names(l){return l.map(function(i){return i.getAttribute("data-label");});}
var REQUIRED={details:1,name:1,email:1};
/* What each question has been answered with, for the brief; empty when it hasn't. */
function answer(k){
if(k==="type")return names(ticks(k)).join(", ");
if(k==="business"||k==="timeline"||k==="source"){var r=on(k);return r?r.getAttribute("data-label"):"";}
if(k==="details"||k==="goals"){var g=names(ticks(k)),x=val(k);if(k==="goals"?x:x.length>=10)g.push(x);return g.length>1?g[0]+" and "+(g.length-1)+" more":g[0]||"";}
if(k==="name")return val("name")?val("name")+(val("company")?", "+val("company"):""):"";
if(k==="email")return mailOk(val("email"))?val("email"):"";
return val(k);}
function problem(k){
if(k==="details"&&!answer(k))return "Choose at least one, or add a few words of your own.";
if(k==="name"&&!answer(k))return "Please add your name.";
if(k==="email"&&!answer(k))return "Please add a valid email address.";
return "";}
function complain(i){var m=problem(keys[i]),e=$(".q-error",qs[i]);e.textContent=m;e.hidden=!m;var x=$("[required]",qs[i]);if(x){if(m)x.setAttribute("aria-invalid","true");else x.removeAttribute("aria-invalid");if(m)x.focus();}return !m;}
function countText(){var left=N-at,m=Math.max(1,Math.round(left*0.35));
return "Question "+(at+1)+" of "+N+" \\u00b7 "+(left===1?"last one":at===N/2?"halfway there":"about "+m+(m===1?" minute":" minutes")+" left");}
function refresh(){var done=0;
keys.forEach(function(k,i){var a=answer(k),li=$("[data-line="+k+"]"),seen=i<=far,ok=Boolean(a)&&seen;if(ok)done++;
li.classList.toggle("is-done",ok);li.classList.toggle("is-now",i===at);$("b",li).textContent=ok?short(a,64):i<far&&i!==at?"Skipped":"";
$("button",li).disabled=!seen||sending;
bars[i].className=(ok?"is-done":i<far?"is-skipped":"")+(i===at?" is-now":"");
if(tower)tower.floor(i,ok,i===at,i<far&&!ok);});
pct.textContent=Math.round(done/N*100)+"%";root.setAttribute("data-done",String(done));
var k=keys[at],n=ticks(k).length;hint.textContent=$("input[type=checkbox]",qs[at])?(n?n+" selected":""):$("input[type=radio]",qs[at])?"":"Press Enter";
next.textContent=REQUIRED[k]||answer(k)?"Continue":"Skip";next.classList.toggle("btn-ghost",!REQUIRED[k]&&!answer(k));
if(tower)tower.part(0);}
/* The answers on offer: this kind of business's own first, then the ones that suit anybody (needsFor in content/needs.ts). */
var ticked=null;
function offer(){var Q=QUIZ_NEEDS,t=ticks("type").map(function(i){return i.value;}).filter(function(v){return Q.sets[v];}),b=on("business"),box=$(".need-list"),blank=$(".pick-blank"),was=ticked||ticks("details").map(function(i){return i.value;});
b=b?b.value:"";ticked=null;if(!t.length)t=["general"];var one=t.length===1,key=t.join(",")+"/"+b;
$("#q-details").textContent=one?Q.sets[t[0]].ask:Q.several;
function pick(v,text){var l=blank.content.firstElementChild.cloneNode(true),i=$("input",l);i.value=v;i.setAttribute("data-label",text);$(".pick-text span",l).textContent=text;return l;}
if(box.getAttribute("data-for")!==key){box.setAttribute("data-for",key);box.textContent="";box.classList.toggle("is-one",one);
t.forEach(function(k){var s=Q.sets[k],gone={},list=(s.by[b]||[]).map(function(o){if(typeof o==="string")return o;gone[o[1]]=1;return o[0];});
list=list.concat(s.all.filter(function(o){return !gone[o];})).slice(0,one?Q.max.one:Q.max.several);
var set=document.createElement("div"),row=document.createElement("div");set.className="need-set";set.setAttribute("role","group");set.setAttribute("aria-label",s.ask);row.className="need-picks";
if(!one){var p=document.createElement("p");p.className="need-ask";p.textContent=s.ask;set.appendChild(p);}
list.forEach(function(o){row.appendChild(pick(k+"|"+o,o));});set.appendChild(row);box.appendChild(set);});
box.appendChild(pick("talk|"+Q.talk,Q.talk));}
all("input",box).forEach(function(i){i.checked=was.indexOf(i.value)>=0;});}
function personal(){offer();var n=val("name").split(" ")[0];n=n&&n.length<20?", "+n:"";
$("#q-source").textContent="How did you hear about us"+n+"?";$("#q-email").textContent="Where can we reach you"+n+"?";}
function show(i,dir,quiet){at=i;far=Math.max(far,i);personal();
qs.forEach(function(q,j){q.hidden=j!==i;q.classList.remove("is-fwd","is-back");});
var q=qs[i];if(dir&&!reduce){void q.offsetWidth;q.classList.add(dir>0?"is-fwd":"is-back");}
var last=i===N-1,text=$("textarea,input:not([type=radio]):not([type=checkbox])",q),tiles=$(".pick",q);
next.hidden=last;send.hidden=!last;back.hidden=i===0;count.textContent=countText();
refresh();save();
if(!quiet){if(mouse&&text&&!tiles)text.focus({preventScroll:true});else $("h2",q).focus({preventScroll:true});
var y=root.getBoundingClientRect().top;if(y<0||y>200)window.scrollTo({top:Math.max(0,y+pageYOffset-80),behavior:reduce?"auto":"smooth"});}}
function go(i,push){if(sending||i<0||i>=N||i===at)return;var d=i>at?1:-1;if(alertBox){alertBox.hidden=true;}
try{if(push)history.pushState({q:i},"");else history.replaceState({q:i},"");}catch(e){}
show(i,d);}
/* A link that already says what kind of business it is saves them that question. */
var given=on("business");
function forward(){if(!complain(at))return;if(at===N-1)submit();else go(given&&keys[at+1]==="business"&&far<=at?at+2:at+1,true);}
function save(){if(!store)return;var o={};[].forEach.call(form.elements,function(e){if(!e.name||e.name==="company_url")return;if(e.type==="radio"||e.type==="checkbox"){if(e.checked)o[e.name]=o[e.name]?[].concat(o[e.name],e.value):e.value;}else if(e.value)o[e.name]=e.value;});
try{store.setItem(KEY,JSON.stringify({at:at,far:far,link:location.search,v:o}));}catch(e){}}
/* A reload picks up where they left off. A new link that names the project or the business wins over the saved one. */
function restore(){if(!store||!root.hasAttribute("data-fresh"))return null;var s=null;try{s=JSON.parse(store.getItem(KEY)||"null");}catch(e){}
if(!s||!s.v)return null;s.same=s.link===location.search;var linked=s.same?{}:{type:on("type"),business:on("business")};if(s.same)ticks("type").forEach(function(i){i.checked=false;});
ticked=[].concat(s.v.need||[]);
Object.keys(s.v).forEach(function(n){if(n==="need"||linked[n])return;var e=f(n);if(!e)return;if(e.length&&!e.tagName||e.type==="checkbox"||e.type==="radio")[].concat(s.v[n]).forEach(function(x){var r=form.querySelector("input[name="+n+"][value="+JSON.stringify(x)+"]");if(r)r.checked=true;});else e.value=s.v[n];});
return s;}
function submit(){if(sending)return;for(var i=0;i<N;i++)if(problem(keys[i])){if(i!==at)go(i,true);complain(i);return;}
sending=true;send.disabled=true;back.hidden=true;send.textContent="Sending\\u2026";refresh();try{if(store)store.removeItem(KEY);}catch(e){}
if(tower)tower.finish();setTimeout(function(){form.submit();},reduce||!tower?0:900);}
form.addEventListener("submit",function(e){e.preventDefault();forward();});
next.addEventListener("click",forward);back.addEventListener("click",function(){go(at-1,false);});
window.addEventListener("popstate",function(e){if(e.state&&e.state.q!=null&&e.state.q!==at&&!sending){var i=e.state.q;show(i,i>at?1:-1);}});
form.addEventListener("input",function(){var e=$(".q-error",qs[at]);if(!e.hidden&&!problem(keys[at]))complain(at);refresh();save();});
/* "Not sure yet" and the rest rule each other out. A building already standing lights up again for each extra choice. */
form.addEventListener("change",function(e){var t=e.target;if(t.type!=="checkbox")return;
if(t.name==="type"&&t.checked)ticks("type").forEach(function(i){if(i!==t&&(t.value==="unsure"||i.value==="unsure"))i.checked=false;});
if(t.checked&&tower)tower.hit(at);refresh();save();});
/* Where only one answer fits, choosing it with a tap or click moves on by itself; arrow keys only move the choice. */
var tapped=0,timer=0;
form.addEventListener("pointerdown",function(e){if(e.target.closest(".pick"))tapped=Date.now();});
function pickNext(){clearTimeout(timer);var was=at;timer=setTimeout(function(){if(at===was)forward();},reduce?0:340);}
form.addEventListener("click",function(e){var t=e.target;if(t.type==="radio"&&Date.now()-tapped<900){tapped=0;refresh();save();pickNext();}});
document.addEventListener("keydown",function(e){if(e.defaultPrevented||e.isComposing||sending)return;var t=e.target,tag=t.tagName;
if(!root.contains(t)&&t!==document.body)return;
if(e.key==="Enter"){if(tag==="BUTTON"||tag==="A"||tag==="SUMMARY")return;if(tag==="TEXTAREA"&&!(e.metaKey||e.ctrlKey))return;e.preventDefault();forward();}
});
all("[data-line]").forEach(function(li,i){$("button",li).addEventListener("click",function(){go(i,true);});});
window.addEventListener("pageshow",function(e){if(e.persisted&&sending){sending=false;send.disabled=false;send.textContent="Send my project";show(at,0,true);}});

/* The building: one floor for each answer, turning slowly on a field of points. */
tower=(function(){var cv=$("canvas"),ctx=cv&&cv.getContext("2d");if(!ctx)return null;
var W=0,H=0,D=1,spin=0.5,last=0,raf=0,now=0,done=0,near=true,bits=[],fl=[],TAU=Math.PI*2;
var RAMP=[[37,84,230],[82,98,240],[128,110,238],[70,150,232],[64,196,204]];
function hue(t){var p=t*(RAMP.length-1),i=Math.min(RAMP.length-2,Math.floor(p)),m=p-i;return RAMP[i].map(function(c,j){return Math.round(c+(RAMP[i+1][j]-c)*m);});}
function css(c,a,l){l=l||0;return "rgba("+c.map(function(x){return Math.round(l<0?x*(1+l):x+(255-x)*l);}).join(",")+","+a+")";}
for(var i=0;i<N;i++)fl.push({c:hue(i/(N-1)),on:false,cur:false,skip:false,v:0,glow:0,part:0,y:0});
var part=0,dust=[];for(i=0;i<34;i++)dust.push([Math.random(),Math.random(),0.2+Math.random()*0.8]);
function size(){D=Math.min(2,window.devicePixelRatio||1);var b=cv.getBoundingClientRect();W=b.width;H=b.height;cv.width=Math.round(W*D);cv.height=Math.round(H*D);ctx.setTransform(D,0,0,D,0,0);}
function geo(){var fh=Math.min(H*0.74/N,46),r=Math.min(W*0.3,fh*3.1);return {fh:fh,r:r,x:W/2,y:H*0.5+fh*N/2-fh*0.05};}
function corners(g,k,s){var a=spin+k*0.12,o=[];for(var j=0;j<4;j++){var t=a+j*TAU/4;o.push([g.x+Math.cos(t)*g.r*s,Math.sin(t)*g.r*s*0.4,t]);}return o;}
function poly(p){ctx.beginPath();p.forEach(function(q,i){if(i)ctx.lineTo(q[0],q[1]);else ctx.moveTo(q[0],q[1]);});ctx.closePath();}
function burst(k){if(reduce)return;var g=geo(),c=corners(g,k,1),y=g.y-k*g.fh;c.forEach(function(p){for(var n=0;n<9;n++){var a=Math.random()*TAU,s=0.03+Math.random()*0.13;bits.push({x:p[0],y:y+p[1],u:Math.cos(a)*s,w:Math.sin(a)*s*0.5-0.03,l:1,c:fl[k].c});}});}
function draw(dt){ctx.clearRect(0,0,W,H);if(!W)return;var g=geo();spin+=dt*0.00016;
/* the ground */
for(var a=-7;a<=7;a++)for(var b=-7;b<=7;b++){var d=Math.sqrt(a*a+b*b);if(d>7.4)continue;var ca=Math.cos(spin),sa=Math.sin(spin),u=g.r*0.36,X=(a*ca-b*sa)*u,Y=(a*sa+b*ca)*u*0.4;ctx.fillStyle="rgba(170,190,255,"+(0.34*(1-d/7.6)).toFixed(3)+")";ctx.fillRect(g.x+X-0.8,g.y+g.fh*0.1+Y-0.8,1.6,1.6);}
dust.forEach(function(p){p[1]-=dt*0.000025*p[2];if(p[1]<0)p[1]=1;ctx.fillStyle="rgba(190,206,255,"+(0.3*p[2]).toFixed(2)+")";ctx.fillRect(p[0]*W,p[1]*H,1.4,1.4);});
fl.forEach(function(o,k){var was=o.v;o.v+=((o.on?1:0)-o.v)*(reduce?1:1-Math.exp(-dt*(o.on?0.011:0.008)));if(o.on&&o.v>0.995)o.v=1;if(o.on&&was<0.9&&o.v>=0.9){o.glow=1;burst(k);}
o.glow*=reduce?0:Math.exp(-dt*0.0028);o.part+=((o.cur&&!o.on?part:0)-o.part)*Math.min(1,dt*0.01);
if(done){var w=(now-done)/520*N-k;if(w>0&&w<2)o.glow=Math.max(o.glow,1-w/2);}
var s=1-k*0.028,h=g.fh*0.74,y=g.y-k*g.fh-(o.on?(1-o.v)*g.fh*2.2:0),p=corners(g,k,s),pulse=o.cur?0.5+0.2*Math.sin(now*0.004):0.13;
var top=p.map(function(q){return [q[0],y+q[1]-h];}),bot=p.map(function(q){return [q[0],y+q[1]];});
var fill=Math.max(o.v,o.part*0.4);
for(var j=0;j<4;j++){var n=(j+1)%4,mid=p[j][2]+TAU/8,face=Math.sin(mid);if(face<=0)continue;var quad=[top[j],top[n],bot[n],bot[j]],lit=0.5+0.5*Math.cos(mid-0.5);
if(fill>0.02){poly(quad);ctx.fillStyle=css(o.c,(0.92*fill).toFixed(3),-0.42+0.34*lit+0.5*o.glow);ctx.fill();
/* a row of windows */
for(var m=1;m<8;m++){var t=m/8,wx=bot[j][0]+(bot[n][0]-bot[j][0])*t,wy=bot[j][1]+(bot[n][1]-bot[j][1])*t-h*0.5,tw=0.45+0.4*Math.sin(m*2.3+k*1.7+j*4+now*0.0007);ctx.fillStyle="rgba(235,242,255,"+(fill*Math.min(1,tw+o.glow)).toFixed(3)+")";ctx.fillRect(wx-0.9,wy-h*0.17,1.8,h*0.34);}}
poly(quad);ctx.strokeStyle=o.v>0.5?css(o.c,0.7,0.35):"rgba(190,206,255,"+(o.skip&&!o.cur?0.26:pulse).toFixed(3)+")";ctx.lineWidth=1;ctx.stroke();}
poly(top);if(fill>0.02){ctx.fillStyle=css(o.c,(0.96*fill).toFixed(3),0.14+0.5*o.glow);ctx.fill();}
ctx.strokeStyle=o.v>0.5?css(o.c,0.9,0.5):"rgba(190,206,255,"+(o.skip&&!o.cur?0.26:pulse).toFixed(3)+")";ctx.stroke();
if(o.glow>0.03&&o.v>0.5){var e=1+(1-o.glow)*0.7;poly(p.map(function(q){return [g.x+(q[0]-g.x)*e,y+q[1]*e];}));ctx.strokeStyle=css(o.c,(0.7*o.glow).toFixed(3),0.4);ctx.stroke();}});
bits=bits.filter(function(q){q.l-=dt*0.0013;q.x+=q.u*dt;q.y+=q.w*dt;q.w+=dt*0.00012;if(q.l<=0)return false;ctx.fillStyle=css(q.c,q.l.toFixed(2),0.5);ctx.fillRect(q.x-1,q.y-1,2,2);return true;});}
function loop(t){raf=0;var dt=last?Math.min(50,t-last):16;last=t;now=t;draw(dt);start();}
function start(){if(!raf&&!reduce&&near&&!document.hidden)raf=requestAnimationFrame(loop);}
function still(){if(reduce)requestAnimationFrame(function(){draw(16);});}
size();if(window.ResizeObserver)new ResizeObserver(function(){size();draw(0);}).observe(cv);else window.addEventListener("resize",size);
document.addEventListener("visibilitychange",function(){last=0;start();});
if(window.IntersectionObserver)new IntersectionObserver(function(l){near=l[l.length-1].isIntersecting;last=0;start();}).observe(cv);
start();
return {floor:function(i,ok,cur,skip){var o=fl[i];o.on=ok;o.cur=cur;o.skip=skip;still();},part:function(x){part=x;still();},hit:function(i){if(fl[i].v>0.9){fl[i].glow=1;burst(i);still();}},finish:function(){done=now||1;}};})();

root.classList.add("is-on");hint.hidden=!mouse;
var s=restore(),first=Math.max(0,keys.indexOf(root.getAttribute("data-start")));
if(s){far=Math.min(N-1,Math.max(s.far||0,first));first=Math.min(N-1,s.same?s.at||0:Math.max(first,s.at||0));}
if(alertBox){far=N-1;}
try{history.replaceState({q:first},"");}catch(e){}
show(first,0,true);
})();`;
