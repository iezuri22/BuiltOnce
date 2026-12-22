import { BUSINESSES, type BusinessKey } from "../content/needs";
import { DAYS, WANTS } from "../content/owners";

/*
 * Services, told from the owner's side: a day that goes well in their kind of
 * business, what they'd like more of, and what a few more customers would be
 * worth to them. Each has its own shape, and works without scripts.
 */

/** How high the day's line is at a point along it (both 0 to 1), so the moments sit on the curve. */
const arc = (x: number) => (1 - x) ** 2 * 0.95 + 2 * x * (1 - x) * -0.75 + x ** 2 * 0.95;

export function DayPlanner({ picked }: { picked: BusinessKey }) {
  return (
    <div class="day">
      <nav class="day-tabs" aria-label="Kind of business">
        {BUSINESSES.map((b) => (
          <a href={`/services?for=${b.key}#day`} data-for={b.key} aria-current={b.key === picked ? "true" : undefined}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={b.glyph} />
            </svg>
            <span>{b.key === "other" ? "Other" : b.name}</span>
          </a>
        ))}
      </nav>
      <div class="day-card" data-rise="1">
        <svg class="day-arc" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 95Q50 -75 100 95" vector-effect="non-scaling-stroke" />
        </svg>
        {BUSINESSES.map((b) => (
          <div class="day-panel" data-day={b.key} hidden={b.key !== picked}>
            <ol>
              {DAYS[b.key].map(([time, moment], i) => (
                <li style={`--i:${i};--y:${arc((i + 0.5) / 4).toFixed(3)}`}>
                  <b>{time}</b>
                  <span>{moment}</span>
                </li>
              ))}
            </ol>
            <div class="day-foot">
              <p>{b.helps}</p>
              <a class="btn" href={`/start${b.key === "other" ? "" : `?business=${b.key}`}`}>
                Plan a day like this
              </a>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Wants() {
  return (
    <div class="wants">
      {WANTS.map((w, i) => (
        <details class="want" name="want" id={w.key} open={i === 0} data-rise={String(i % 3)}>
          <summary>
            <h3>{w.title}</h3>
            <i aria-hidden="true" />
          </summary>
          <div class="want-body">
            <p>{w.body}</p>
            <ul>
              {w.starts.map(([label, type]) => (
                <li>
                  <a href={`/start?type=${type}`}>
                    {label}
                    <span aria-hidden="true">→</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </details>
      ))}
    </div>
  );
}

const WORTH = [
  { name: "more", label: "Extra customers a month", min: 1, max: 30, step: 1, value: 4 },
  { name: "spend", label: "What each one spends", min: 20, max: 3000, step: 20, value: 260 },
];
const worth = WORTH[0].value * WORTH[1].value * 12;

/** What a few more customers would add up to. The sliders need OWNERS_JS; without it the example stands. */
export function Worth() {
  return (
    <div class="calc worth" data-rise="1">
      <form class="calc-form" hidden>
        {WORTH.map((f) => (
          <div class="calc-field">
            <label for={`worth-${f.name}`}>{f.label}</label>
            <output for={`worth-${f.name}`} data-for={f.name}>
              {f.name === "spend" ? `$${f.value}` : f.value}
            </output>
            <input class="slider" id={`worth-${f.name}`} name={f.name} type="range" min={String(f.min)} max={String(f.max)} step={String(f.step)} value={String(f.value)} autocomplete="off" />
          </div>
        ))}
        <p class="calc-note">Customers × what they spend × 12 months.</p>
      </form>
      <div class="calc-out">
        <div class="calc-top">
          <p class="calc-total">
            <strong data-worth>${worth.toLocaleString("en-US")}</strong> <span>a year</span>
          </p>
          <a class="btn" href="/start?type=website,advertising">
            Get more customers
          </a>
        </div>
        <div class="worth-bars" aria-hidden="true">
          {"JFMAMJJASOND".split("").map((m, i) => (
            <span style={`--h:${(i + 1) / 12}`}>
              <i />
              {m}
            </span>
          ))}
        </div>
        <p class="worth-note">
          Losing hours instead? <a href="/insights#cost">See what repeated work costs you</a>
        </p>
      </div>
    </div>
  );
}

/* No backticks, backslashes or dollar-braces in here: it's inside a template string. */
export const OWNERS_JS = `(function(){
function all(s,el){return [].slice.call((el||document).querySelectorAll(s));}
/* Choosing a business swaps the day in place, and the sun crosses it again. */
var tabs=all(".day-tabs a"),card=document.querySelector(".day-card"),row=document.querySelector(".day-tabs");
function pick(a,quiet){tabs.forEach(function(t){if(t===a)t.setAttribute("aria-current","true");else t.removeAttribute("aria-current");});
all(".day-panel").forEach(function(p){p.hidden=p.getAttribute("data-day")!==a.getAttribute("data-for");});
if(row.scrollWidth>row.clientWidth)row.scrollTo({left:a.offsetLeft-(row.clientWidth-a.offsetWidth)/2,behavior:quiet?"instant":"smooth"});
if(!quiet){card.classList.remove("is-new");void card.offsetWidth;card.classList.add("is-new");}}
tabs.forEach(function(a){a.addEventListener("click",function(e){if(e.metaKey||e.ctrlKey||e.shiftKey)return;e.preventDefault();pick(a);history.replaceState(null,"",a.getAttribute("href"));});});
if(card){pick(tabs.filter(function(a){return a.hasAttribute("aria-current");})[0]||tabs[0],true);card.addEventListener("risen",function(){card.classList.add("is-new");});}
/* Opening a goal closes the one before it. The one just opened stays where it was tapped. */
all(".want summary").forEach(function(s){s.addEventListener("click",function(){var y=s.getBoundingClientRect().top,hold=function(){var d=s.getBoundingClientRect().top-y;if(Math.abs(d)>1)scrollBy({top:d,behavior:"instant"});};
requestAnimationFrame(function(){hold();requestAnimationFrame(hold);});});});
var box=document.querySelector(".worth");if(!box)return;
var form=box.querySelector("form"),inputs=all("input",form);
function money(n){return "$"+n.toLocaleString("en-US");}
function read(){var v={};inputs.forEach(function(el){v[el.name]=+el.value;el.style.setProperty("--f",((el.value-el.min)/(el.max-el.min)*100).toFixed(2)+"%");
var text=el.name==="spend"?money(+el.value):el.value;form.querySelector("[data-for="+el.name+"]").textContent=text;el.setAttribute("aria-valuetext",text);});
var y=v.more*v.spend*12;box.querySelector("[data-worth]").textContent=money(y);
/* A square-root scale, so small totals still show and large ones still grow. */
box.style.setProperty("--top",(0.42+0.58*Math.sqrt(Math.min(1,y/400000))).toFixed(3));}
form.hidden=false;form.addEventListener("input",read);form.addEventListener("submit",function(e){e.preventDefault();});read();
})();`;
