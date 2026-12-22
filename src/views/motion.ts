/**
 * What moves on the inner pages. Each page works without these scripts: everything simply shows, still.
 * They are template strings: no backticks, no dollar-brace, and every backslash doubled.
 */

/**
 * Shared by every inner page. Parts rise in once as they're reached, numbers marked data-count run up, and a canvas
 * .band-scene draws points behind its section: "waves", "skyline" (blocks being built), "order" (scattered points
 * settling into lines) or "bars". Reduced motion gets one still frame and no rising.
 */
export const MOTION_JS = `(function(){
var root=document.documentElement,reduce=window.matchMedia("(prefers-reduced-motion: reduce)").matches,seen="IntersectionObserver" in window;
function all(s,el){return [].slice.call((el||document).querySelectorAll(s));}
function clamp(v,a,b){return Math.max(a,Math.min(b,v));}
/* Numbers run up, keeping their sign, commas and plus. They start with as many digits as they end with, so nothing moves. */
function count(el){var m=/^([~$]?)([0-9,]+)(.*)$/.exec(el.textContent.trim()),t0=0;if(!m)return;
var end=+m[2].replace(/,/g,""),commas=m[2].indexOf(",")>0,from=end<10?0:Math.pow(10,String(end).length-1);
function step(ts){if(!t0)t0=ts;var p=Math.min(1,(ts-t0)/1300),n=Math.round(from+(end-from)*(1-Math.pow(1-p,4)));el.textContent=m[1]+(commas?n.toLocaleString("en-US"):n)+m[3];if(p<1)requestAnimationFrame(step);}
requestAnimationFrame(step);}
/* Each part rises in once, in reading order. */
if(!reduce&&seen){root.classList.add("motion");
var io=new IntersectionObserver(function(list){list.forEach(function(e){if(!e.isIntersecting)return;io.unobserve(e.target);e.target.classList.add("is-in");e.target.dispatchEvent(new Event("risen"));all("[data-count]",e.target).forEach(count);});},{rootMargin:"0px 0px -8% 0px"});
var add=function(el,d){if(!el||el.classList.contains("rise"))return;el.classList.add("rise");el.style.setProperty("--d",d);io.observe(el);};
all(".section-head,.two-col > div,.own-size,[data-rise]").forEach(function(el){add(el,+(el.getAttribute("data-rise")||0));});
all(".problem-set").forEach(function(s){add(s.querySelector(".problem-set-head"),0);all(".problem",s).forEach(function(el,j){add(el,j+1);});});
all(".svc").forEach(function(el,j){add(el,j%3);});
all(".own > *").forEach(function(el,j){add(el,j*2);});
all(".checks-big > li,.tiers > *,.stats > li,.needs > li").forEach(function(el){add(el,[].indexOf.call(el.parentNode.children,el));});
all(".work-grid").forEach(function(g){all(".work-card",g).forEach(function(el,j){add(el,j%4);});});
all(".post").forEach(function(el,j){add(el,j%3);});}
/* The scenes. */
var COL=["#96afff","#c8d6ff","#4fc4be"];
function hash(n){var s=Math.sin(n*127.1+311.7)*43758.5453;return s-Math.floor(s);}
function smooth(v){v=clamp(v,0,1);return v*v*(3-2*v);}
all(".band-scene").forEach(function(cv){
var ctx=cv.getContext&&cv.getContext("2d");if(!ctx)return;
var band=cv.parentNode,kind=cv.getAttribute("data-scene")||"waves",W=0,H=0,dpr=1,raf=0,near=true,mx=-999,my=-999,lift=0,want=0,small=false;
/* Points stay faint behind the heading on the left. */
function shade(x){return kind==="waves"?0.38+0.62*clamp(x/W*2-0.55,0,1):small?0.22:clamp(x/W*2.4-0.95,0,1);}
function put(x,y,w,h,a,k){a*=shade(x);if(a<0.02)return;ctx.globalAlpha=a;ctx.fillStyle=COL[k];ctx.fillRect(x-w/2,y-h/2,w,h);}
function pull(x,y,r){if(lift<0.01)return 0;var dx=x-mx,dy=y-my,d=Math.sqrt(dx*dx+dy*dy);return d<r?(1-d/r)*lift:0;}
var scenes={
/* A field rolling away into the distance. */
waves:function(t){var ROWS=18,COLS=Math.round(clamp(W/8.5,60,170));
for(var r=ROWS-1;r>=0;r--){var z=r/(ROWS-1),p=1/(1+z*1.9),base=H*(1.02-(1-p)*0.98),s=1.1+1.6*p;
for(var c=0;c<COLS;c++){var u=c/(COLS-1)-0.5,X=W/2+u*W*3*p;if(X<-4||X>W+4)continue;
var Y=base+(Math.sin(u*11+z*3+t*0.0007)*20+Math.cos(z*8+u*5-t*0.0009)*13)*p,q=pull(X,Y,170);Y-=q*q*34;
var k=(c*7+r*5)%13;put(X,Y,s,s,0.22+0.68*p,k===0?2:k<4?1:0);}}},
/* A skyline going up floor by floor: lit windows under a bright roof line, nearer blocks in front of farther ones. */
skyline:function(t){var nx=Math.round(clamp(W/78,6,18)),nz=4;
for(var bz=nz-1;bz>=0;bz--){var z=bz/(nz-1),p=1/(1+z*0.75),floor=H*(1.02-z*0.2),cw=W*1.25/nx*p,bw=cw*0.74,sv=13*p,s=1.4+1.1*p,near=0.3+0.7*(1-z);
for(var bx=-1;bx<=nx;bx++){var id=bx*13+bz*71+40,X=W*0.6+((bx+0.5+hash(id+1)*0.3)/nx-0.5)*W*1.25*p;if(X<-cw||X>W+cw)continue;
var h=(H*(0.1+0.4*hash(id))*(0.7+0.3*Math.sin(t*0.0005+hash(id+5)*6.28))+H*0.2*z+pull(X,floor-60,220)*46)/sv,top=floor-h*sv,sh=shade(X);if(sh<0.02)continue;
ctx.globalAlpha=sh*0.9;ctx.fillStyle="#0c1a45";ctx.fillRect(X-bw/2,top,bw,floor-top);
var cols=5;for(var k=1;k<h;k++)for(var c=0;c<cols;c++){var lit=hash(id*7+k*31+c*17);put(X+(c/(cols-1)-0.5)*bw*0.72,floor-k*sv+sv*0.35,s,s,near*(lit>0.72?0.95:0.3),lit>0.965?2:lit>0.72?1:0);}
put(X,top,bw,1.6,near*0.95,hash(id+9)>0.7?2:0);}}},
/* Scattered on the way in, in line on the way out. */
order:function(t){var L=Math.round(clamp(H/27,8,16)),K=Math.round(clamp(W/24,26,64));
for(var l=0;l<L;l++)for(var i=0;i<K;i++){var id=l*97+i*13,f=(i/K+t*0.000021)%1,e=smooth((f-(small?0.3:0.56))/0.26),
x=W*(f*1.04-0.02)+(hash(id+3)-0.5)*70*(1-e),y=H*(hash(id)*1.1-0.05)+Math.sin(t*0.0007+hash(id+7)*6.28)*16;
y+=(H*(l+0.5)/L-y)*e;var q=pull(x,y,150);y-=q*q*22;
put(x,y,2.4+(W/K*0.62-2.4)*e*e,2.4-0.5*e,0.38+0.42*e,l%5===2?2:l%3===0?1:0);}},
/* Columns of points that climb to the right. */
bars:function(t){var gap=small?12:15,from=small?0:W*0.4,n=Math.ceil((W-from)/gap);
for(var i=0;i<n;i++){var x=from+i*gap+gap/2,u=i/n,d=Math.abs(x-mx),q=lift>0.01&&d<130?(1-d/130)*lift:0,
h=H*(0.1+0.6*Math.pow(u,1.3)+0.07*hash(i+2))*(0.88+0.12*Math.sin(t*0.0009+i*0.5))+q*36,m=Math.floor(h/9.5);
for(var k=0;k<m;k++)put(x,H-8-k*9.5,2.5,2.5,0.14+0.5*k/m,0);
put(x,H-8-h,4,4,0.95,i%4===1?2:1);}}};
function draw(t){ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);lift+=(want-lift)*0.08;(scenes[kind]||scenes.waves)(t);ctx.globalAlpha=1;}
function loop(t){raf=0;draw(t);go();}
function go(){if(!raf&&near&&!reduce&&!document.hidden)raf=requestAnimationFrame(loop);}
function refit(){W=band.offsetWidth;H=band.offsetHeight;small=W<900;dpr=Math.min(2,window.devicePixelRatio||1);cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);draw(performance.now());}
band.addEventListener("pointermove",function(e){if(e.pointerType==="touch")return;var b=band.getBoundingClientRect();mx=e.clientX-b.left;my=e.clientY-b.top;want=1;},{passive:true});
band.addEventListener("pointerleave",function(){want=0;});
window.addEventListener("resize",refit);document.addEventListener("visibilitychange",go);
if(seen)new IntersectionObserver(function(l){near=l[l.length-1].isIntersecting;go();}).observe(band);
refit();go();});
})();`;

/**
 * Work. The featured projects take turns on the large screen until someone picks one or pauses; the filter sorts the
 * projects in place, with each card sliding to its new spot. Without it the filter links load the filtered page.
 */
export const WORK_JS = `(function(){
var reduce=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function all(s,el){return [].slice.call((el||document).querySelectorAll(s));}
(function(){
var box=document.querySelector(".feature");if(!box)return;
var tabs=all(".feature-tab",box),panels=all(".feature-panel",box),hold=box.querySelector(".feature-hold"),cur=0;
function show(k){cur=k;tabs.forEach(function(t,j){t.setAttribute("aria-expanded",j===k?"true":"false");});
panels.forEach(function(p,j){p.classList.toggle("is-on",j===k);p.inert=j!==k;});}
function stop(on){box.classList.toggle("is-held",on);hold.setAttribute("aria-pressed",on?"true":"false");hold.querySelector("span").textContent=on?"Play":"Pause";}
box.classList.add("is-live");show(0);
tabs.forEach(function(t,j){t.addEventListener("click",function(){show(j);stop(true);});
t.querySelector("i").addEventListener("animationend",function(){show((cur+1)%tabs.length);});});
hold.addEventListener("click",function(){stop(!box.classList.contains("is-held"));});
if(reduce)hold.hidden=true;
if("IntersectionObserver" in window)new IntersectionObserver(function(l){box.classList.toggle("is-near",l[l.length-1].isIntersecting);},{threshold:0.35}).observe(box);
else box.classList.add("is-near");
})();
(function(){
var nav=document.querySelector(".work-filter");if(!nav)return;
var links=all("a",nav),cards=all(".work-card"),groups=all(".work-group");
function pick(type){
var before=cards.map(function(c){return c.hidden?null:c.getBoundingClientRect();});
links.forEach(function(a){var on=(a.getAttribute("data-type")||"")===type;a.classList.toggle("chip-quiet",!on);if(on)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");});
cards.forEach(function(c){c.hidden=!!type&&c.getAttribute("data-type")!==type;});
groups.forEach(function(g){g.hidden=!g.querySelector(".work-card:not([hidden])");});
cards.forEach(function(c,j){if(c.hidden)return;c.classList.add("is-in");if(reduce||!c.animate)return;
var a=before[j],b=c.getBoundingClientRect(),o={duration:520,easing:"cubic-bezier(.2,.7,.2,1)"};
if(!a)c.animate([{opacity:0,transform:"translateY(18px)"},{opacity:1,transform:"none"}],o);
else if(a.left!==b.left||a.top!==b.top)c.animate([{transform:"translate("+(a.left-b.left)+"px,"+(a.top-b.top)+"px)"},{transform:"none"}],o);});}
links.forEach(function(a){a.addEventListener("click",function(e){if(e.metaKey||e.ctrlKey||e.shiftKey||e.button)return;e.preventDefault();
var type=a.getAttribute("data-type")||"";history.pushState({type:type},"",a.getAttribute("href"));pick(type);});});
window.addEventListener("popstate",function(){pick(new URLSearchParams(location.search).get("type")||"");});
})();
})();`;

/** Process. The line fills in beside the steps, and the example proposal keeps up with the step being read. */
export const PROCESS_JS = `(function(){
var list=document.querySelector(".process"),card=document.querySelector(".hero-card[data-states]");if(!list||!card)return;
var steps=[].slice.call(list.children),states=JSON.parse(card.getAttribute("data-states")),chip=card.querySelector(".hero-card-head .chip"),
bars=[].slice.call(card.querySelectorAll(".hero-timeline span")),rows=[].slice.call(card.querySelectorAll(".hero-phases li")),note=document.querySelector(".plan-note"),cur=-1,queued=false;
function apply(k){cur=k;var s=states[k];chip.textContent=s.chip;chip.classList.toggle("chip-ok",!!s.ok);note.textContent=s.note;card.classList.toggle("no-dates",k===0);
rows.forEach(function(li,j){var cls=s.rows[j][1],st=li.querySelector(".hp-status");li.querySelector(".dot").className="dot "+cls;st.className="hp-status "+cls;st.textContent=s.rows[j][0];bars[j].className=cls==="paid"?"done":cls;});
steps.forEach(function(li,j){li.classList.toggle("is-now",j===k);li.classList.toggle("is-past",j<k);});}
function frame(){queued=false;var mark=window.innerHeight*0.52,k=0;
steps.forEach(function(li,j){if(li.getBoundingClientRect().top<=mark)k=j;});
var b=list.getBoundingClientRect(),last=steps[steps.length-1].getBoundingClientRect();
list.style.setProperty("--fill",Math.max(0,Math.min(1,(mark-b.top)/(last.top-b.top||1))).toFixed(4));
if(k!==cur)apply(k);}
function queue(){if(!queued){queued=true;requestAnimationFrame(frame);}}
list.classList.add("is-live");
window.addEventListener("scroll",queue,{passive:true});window.addEventListener("resize",queue);frame();
})();`;

/** Insights. The cost calculator: three sliders, the yearly total, and a year of working days with the lost ones lit. */
export const CALC_JS = `(function(){
var box=document.querySelector(".calc");if(!box)return;
var reduce=window.matchMedia("(prefers-reduced-motion: reduce)").matches,form=box.querySelector(".calc-form"),inputs=[].slice.call(form.querySelectorAll("input")),
cv=box.querySelector("canvas"),ctx=cv.getContext&&cv.getContext("2d"),WEEKS=52,ROWS=25,W=0,H=0,dpr=1,at=0,to=0,raf=0;
function out(k,v){box.querySelector("[data-out="+k+"]").textContent=v;}
function money(n){return "$"+Math.round(n).toLocaleString("en-US");}
function read(){var v={};inputs.forEach(function(el){v[el.name]=+el.value;el.style.setProperty("--f",((el.value-el.min)/(el.max-el.min)*100).toFixed(2)+"%");
var text=el.name==="rate"?"$"+el.value:el.value;form.querySelector("[data-for="+el.name+"]").textContent=text;el.setAttribute("aria-valuetext",text+" "+el.getAttribute("data-unit"));});
var hours=v.people*v.hours*WEEKS,jobs=v.people*v.hours/40;
out("cost",money(hours*v.rate));out("hours",hours.toLocaleString("en-US"));out("days",Math.round(hours/8).toLocaleString("en-US"));
out("jobs",jobs<0.1?"Under 0.1":String(Math.round(jobs*10)/10));out("jobs-word",Math.round(jobs*10)===10?"full-time job":"full-time jobs");
to=Math.round(hours/8);go();}
function draw(){if(!ctx)return;var gx=W/WEEKS,gy=H/ROWS,s=Math.min(gx,gy)*0.56;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
for(var n=0;n<WEEKS*ROWS;n++){var c=n%WEEKS,r=Math.floor(n/WEEKS),on=n<at,fresh=on&&n>=at-WEEKS;
ctx.globalAlpha=on?1:0.17;ctx.fillStyle=fresh?"#5fd3cb":on?"#8fa9ff":"#c8d6ff";var z=on?s:s*0.7;ctx.fillRect(c*gx+(gx-z)/2,H-(r+1)*gy+(gy-z)/2,z,z);}ctx.globalAlpha=1;}
function step(){raf=0;var d=to-at;at=Math.abs(d)<1?to:at+d*0.14;draw();if(at!==to)raf=requestAnimationFrame(step);}
function go(){if(reduce){at=to;draw();}else if(!raf)raf=requestAnimationFrame(step);}
function refit(){W=cv.offsetWidth;H=Math.round(Math.max(130,W/WEEKS*ROWS));cv.style.height=H+"px";dpr=Math.min(2,window.devicePixelRatio||1);cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);draw();}
form.hidden=false;refit();window.addEventListener("resize",refit);
form.addEventListener("input",read);form.addEventListener("submit",function(e){e.preventDefault();});read();
})();`;
