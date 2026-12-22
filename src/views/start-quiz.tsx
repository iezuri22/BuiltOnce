import { raw } from "hono/html";
import type { ProjectType } from "../lib/requirements";
import { TIMELINES } from "./project-form";

/*
 * Start a project, one question to a screen. The form is an ordinary one: without
 * the script every question shows at once and it posts the same fields. With it,
 * each answer adds a floor to the building in the side panel and a line to the
 * client's brief, and unanswered optional questions can be skipped.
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
  ["details", "What you need"],
  ["goals", "Goal"],
  ["timeline", "Timing"],
  ["website", "Website"],
  ["name", "You"],
  ["source", "Found us"],
  ["email", "Contact"],
] as const;
export type QuizStep = (typeof QUESTIONS)[number][0];

/** The second question, asked to suit the kind of project. */
const DETAIL_QUESTIONS: Partial<Record<ProjectType, string>> = {
  web_app: "What do you need to manage in one place?",
  website: "What should the website do for you?",
  advertising: "Who are you trying to reach?",
  automation: "What do you keep doing by hand?",
  mobile_app: "What should people be able to do in the app?",
  dashboard: "Which numbers do you need to see?",
  elearning: "Who needs training, and in what?",
  ai_tool: "What work would you like help with?",
  small_job: "What needs fixing?",
  process_audit: "What takes up too much time?",
};
const DETAIL_DEFAULT = "What do you want to build or fix?";

/** Ways to begin, for anyone looking at an empty box. */
const STARTERS = ["Right now we use ", "It takes too long to ", "I want to be able to "];

const GOALS = [
  ["goal_time", "Save staff time"],
  ["goal_clients", "Bring in more clients"],
  ["goal_paid", "Get paid faster"],
  ["goal_compliance", "Stay on top of compliance"],
  ["goal_costs", "Cut software costs"],
  ["goal_calls", "Fewer calls and emails"],
] as const;

const SOURCES = ["Someone referred me", "Google search", "Social media", "An ad", "Met in person", "Somewhere else"];

/** Folds the ticked goals into the one goals field the rest of the app reads. */
export function withGoals(values: Record<string, string>): Record<string, string> {
  const out = { ...values };
  const picked = GOALS.filter(([k]) => out[k]).map(([, label]) => label);
  for (const [k] of GOALS) delete out[k];
  out.goals = [picked.join(", "), out.goals].filter(Boolean).join(". ");
  return out;
}

function Pick({ type, name, value, label, note, glyph, checked, letter }: { type: "radio" | "checkbox"; name: string; value: string; label: string; note?: string; glyph?: string; checked: boolean; letter: number }) {
  return (
    <label class="pick">
      <input type={type} name={name} value={value} checked={checked} data-label={label} />
      {glyph && (
        <svg class="pick-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d={glyph} />
        </svg>
      )}
      <span class="pick-text">
        {label}
        {note && <small>{note}</small>}
      </span>
      <kbd aria-hidden="true">{String.fromCharCode(65 + letter)}</kbd>
    </label>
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
  verify,
  choices,
  error,
  errorStep,
  contact,
}: {
  values: Record<string, string>;
  type?: string;
  verify: boolean;
  choices: QuizChoice[];
  error?: any;
  errorStep?: QuizStep;
  contact: any;
}) {
  const v = (k: string) => values[k] ?? "";
  const picked = v("type") || type;
  const start = errorStep ?? (type ? "details" : "type");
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
            <Question id="type" title="What can we help you with?">
              <div class="picks picks-3">
                {choices.map((o, i) => (
                  <Pick type="radio" name="type" value={o.value} label={o.label} note={o.note} glyph={o.glyph} checked={picked === o.value} letter={i} />
                ))}
              </div>
            </Question>
            <Question id="details" title={(picked && DETAIL_QUESTIONS[picked as ProjectType]) || DETAIL_DEFAULT} hint="A sentence or two is enough. You can also paste in notes.">
              <textarea name="details" rows={6} required aria-labelledby="q-details">
                {v("details")}
              </textarea>
              <div class="q-starters" hidden>
                <span>Start with</span>
                {STARTERS.map((s) => (
                  <button type="button" data-text={s}>
                    {s.trim()}…
                  </button>
                ))}
              </div>
            </Question>
            <Question id="goals" title="What would make this worth it?" hint="Choose as many as you like.">
              <div class="picks picks-2">
                {GOALS.map(([k, label], i) => (
                  <Pick type="checkbox" name={k} value="on" label={label} checked={Boolean(v(k))} letter={i} />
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
                {TIMELINES.map((t, i) => (
                  <Pick type="radio" name="timeline" value={t} label={t} checked={v("timeline") === t} letter={i} />
                ))}
              </div>
            </Question>
            <Question id="website" title="Do you have a website now?" hint="We’ll look at it before we talk. Skip this if you don’t have one.">
              <label>
                <span>
                  Website address <span class="opt">optional</span>
                </span>
                <input name="website" inputmode="url" autocomplete="url" autocapitalize="none" spellcheck={false} placeholder="yourcompany.com" value={v("website")} />
              </label>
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
            </Question>
            <Question id="source" title="How did you hear about us?">
              <div class="picks picks-2">
                {SOURCES.map((s, i) => (
                  <Pick type="radio" name="source" value={s} label={s} checked={v("source") === s} letter={i} />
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
      <script>{raw(`var QUIZ_ASK=${JSON.stringify({ ...DETAIL_QUESTIONS, "": DETAIL_DEFAULT })};`)}</script>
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
var REQUIRED={details:1,name:1,email:1};
/* What each question has been answered with, for the brief; empty when it hasn't. */
function answer(k){
if(k==="type"||k==="timeline"||k==="source"){var r=on(k);return r?r.getAttribute("data-label"):"";}
if(k==="details"){var d=val("details");return d.length>=10?d:"";}
if(k==="goals"){var g=all("[data-q=goals] input:checked").map(function(i){return i.getAttribute("data-label");});if(val("goals"))g.push(val("goals"));return g.length>1?g[0]+" and "+(g.length-1)+" more":g[0]||"";}
if(k==="name")return val("name")?val("name")+(val("company")?", "+val("company"):""):"";
if(k==="email")return mailOk(val("email"))?val("email"):"";
return val(k);}
function problem(k){
if(k==="details"&&!answer(k))return "Please add a sentence about what you need.";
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
var k=keys[at];next.textContent=REQUIRED[k]||answer(k)?"Continue":"Skip";next.classList.toggle("btn-ghost",!REQUIRED[k]&&!answer(k));
if(tower)tower.part(k==="details"?Math.min(1,val("details").length/60):0);}
function personal(){var n=val("name").split(" ")[0],t=on("type");n=n&&n.length<20?", "+n:"";
$("#q-details").textContent=QUIZ_ASK[t?t.value:""]||QUIZ_ASK[""];
$("#q-source").textContent="How did you hear about us"+n+"?";$("#q-email").textContent="Where can we reach you"+n+"?";}
function show(i,dir,quiet){at=i;far=Math.max(far,i);personal();
qs.forEach(function(q,j){q.hidden=j!==i;q.classList.remove("is-fwd","is-back");});
var q=qs[i];if(dir&&!reduce){void q.offsetWidth;q.classList.add(dir>0?"is-fwd":"is-back");}
var last=i===N-1,text=$("textarea,input:not([type=radio]):not([type=checkbox])",q),tiles=$(".pick",q);
next.hidden=last;send.hidden=!last;back.hidden=i===0;count.textContent=countText();
hint.hidden=!mouse;hint.textContent=tiles?"Press a letter to choose":keys[i]==="details"?"Ctrl or \\u2318 + Enter":"Press Enter";
refresh();save();
if(!quiet){if(mouse&&text&&!tiles)text.focus({preventScroll:true});else $("h2",q).focus({preventScroll:true});
var y=root.getBoundingClientRect().top;if(y<0||y>200)window.scrollTo({top:Math.max(0,y+pageYOffset-80),behavior:reduce?"auto":"smooth"});}}
function go(i,push){if(sending||i<0||i>=N||i===at)return;var d=i>at?1:-1;if(alertBox){alertBox.hidden=true;}
try{if(push)history.pushState({q:i},"");else history.replaceState({q:i},"");}catch(e){}
show(i,d);}
function forward(){if(!complain(at))return;if(at===N-1)submit();else go(at+1,true);}
function save(){if(!store)return;var o={};[].forEach.call(form.elements,function(e){if(!e.name||e.name==="company_url")return;if(e.type==="radio"||e.type==="checkbox"){if(e.checked)o[e.name]=e.value;}else if(e.value)o[e.name]=e.value;});
try{store.setItem(KEY,JSON.stringify({at:at,far:far,v:o}));}catch(e){}}
/* A reload picks up where they left off. A link that names the kind of project wins over the saved one. */
function restore(){if(!store||!root.hasAttribute("data-fresh"))return null;var s=null;try{s=JSON.parse(store.getItem(KEY)||"null");}catch(e){}
if(!s||!s.v)return null;var linked=on("type");
Object.keys(s.v).forEach(function(n){if(n==="type"&&linked)return;var e=f(n);if(!e)return;if(e.length&&!e.tagName||e.type==="checkbox"){var r=form.querySelector("input[name="+n+"][value="+JSON.stringify(s.v[n])+"]");if(r)r.checked=true;}else e.value=s.v[n];});
return s;}
function submit(){if(sending)return;for(var i=0;i<N;i++)if(problem(keys[i])){if(i!==at)go(i,true);complain(i);return;}
sending=true;send.disabled=true;back.hidden=true;send.textContent="Sending\\u2026";refresh();try{if(store)store.removeItem(KEY);}catch(e){}
if(tower)tower.finish();setTimeout(function(){form.submit();},reduce||!tower?0:900);}
form.addEventListener("submit",function(e){e.preventDefault();forward();});
next.addEventListener("click",forward);back.addEventListener("click",function(){go(at-1,false);});
window.addEventListener("popstate",function(e){if(e.state&&e.state.q!=null&&e.state.q!==at&&!sending){var i=e.state.q;show(i,i>at?1:-1);}});
form.addEventListener("input",function(){var e=$(".q-error",qs[at]);if(!e.hidden&&!problem(keys[at]))complain(at);refresh();save();});
/* Choosing one of several with a tap or click moves on by itself; arrow keys only move the choice. */
var tapped=0,timer=0;
form.addEventListener("pointerdown",function(e){if(e.target.closest(".pick"))tapped=Date.now();});
function pickNext(){clearTimeout(timer);var was=at;timer=setTimeout(function(){if(at===was)forward();},reduce?0:340);}
form.addEventListener("click",function(e){var t=e.target;if(t.type==="radio"&&Date.now()-tapped<900){tapped=0;refresh();save();pickNext();}});
document.addEventListener("keydown",function(e){if(e.defaultPrevented||e.isComposing||sending)return;var t=e.target,tag=t.tagName,box=tag==="TEXTAREA"||tag==="INPUT"&&t.type!=="radio"&&t.type!=="checkbox";
if(!root.contains(t)&&t!==document.body)return;
if(e.key==="Enter"){if(tag==="BUTTON"||tag==="A"||tag==="SUMMARY")return;if(tag==="TEXTAREA"&&!(e.metaKey||e.ctrlKey))return;e.preventDefault();forward();return;}
if(box||e.metaKey||e.ctrlKey||e.altKey||e.key.length!==1)return;
var i=e.key.toLowerCase().charCodeAt(0)-97,p=all(".pick input",qs[at])[i];if(!p)return;e.preventDefault();
if(p.type==="radio"){p.checked=true;refresh();save();pickNext();}else{p.checked=!p.checked;refresh();save();}});
all(".q-starters button").forEach(function(b){b.addEventListener("click",function(){var d=f("details"),x=d.value;d.value=(x&&!/[ ]$/.test(x)?x+(/[.!?]$/.test(x)?" ":". "):x)+b.getAttribute("data-text");d.focus();d.setSelectionRange(d.value.length,d.value.length);refresh();save();});});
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
return {floor:function(i,ok,cur,skip){var o=fl[i];o.on=ok;o.cur=cur;o.skip=skip;still();},part:function(x){part=x;still();},finish:function(){done=now||1;}};})();

root.classList.add("is-on");hint.hidden=!mouse;$(".q-starters").hidden=false;
var s=restore(),first=Math.max(0,keys.indexOf(root.getAttribute("data-start")));
if(s){far=Math.min(N-1,Math.max(s.far||0,first));first=on("type")&&first===1&&s.at<1?1:Math.min(N-1,s.at||0);}
if(alertBox){far=N-1;}
try{history.replaceState({q:first},"");}catch(e){}
show(first,0,true);
})();`;
