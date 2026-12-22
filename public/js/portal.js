// Client portal and client documents: copy and print buttons, "are you sure?", local times, and where you are in a proposal.
// Every page works without it.
(function () {
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
    } finally {
      document.body.removeChild(ta);
    }
    return Promise.resolve();
  }

  document.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-copy]");
    if (!btn) return;
    e.preventDefault();
    copyText(btn.getAttribute("data-copy")).then(function () {
      var label = btn.textContent;
      btn.textContent = "Copied";
      setTimeout(function () {
        btn.textContent = label;
      }, 1600);
    });
  });

  document.addEventListener("submit", function (e) {
    var msg = e.target.getAttribute && e.target.getAttribute("data-confirm");
    if (msg && !window.confirm(msg)) e.preventDefault();
  });

  // The server writes times in UTC. Show the reader's own.
  function localTimes(root) {
    [].forEach.call(root.querySelectorAll("time[data-local]"), function (el) {
      var d = new Date(el.getAttribute("datetime"));
      if (!isNaN(d)) el.textContent = d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    });
  }
  localTimes(document);

  // A link to a note opens it.
  function openLinked() {
    var target = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (target && target.tagName === "DETAILS" && !target.open) {
      target.open = true;
      target.scrollIntoView();
    }
  }
  window.addEventListener("hashchange", openLinked);
  openLinked();

  // "New request" opens the form it leads to and puts the cursor in it.
  function openNew() {
    var form = location.hash === "#new" && document.getElementById("new");
    if (!form) return;
    if (form.tagName === "DETAILS") form.open = true;
    var subject = form.querySelector("input[name=title]");
    if (subject) subject.focus();
  }
  window.addEventListener("hashchange", openNew);
  document.addEventListener("click", function (e) {
    if (e.target.closest('a[href="#new"]') && location.hash === "#new") openNew();
  });
  openNew();

  // On a phone the project's pages slide sideways. Bring the one being read into view.
  var here = document.querySelector(".project-tabs [aria-current]");
  if (here) here.parentNode.scrollLeft = here.offsetLeft - (here.parentNode.clientWidth - here.offsetWidth) / 2;

  // A conversation opens at what's new, or at the end, and new messages arrive while it's open.
  var chat = document.querySelector(".chat-scroll");
  if (chat) {
    var fresh = chat.querySelector(".chat-new");
    var linked = /^#m\d+$/.test(location.hash) && document.getElementById(location.hash.slice(1));
    chat.scrollTop = linked ? linked.offsetTop - 60 : fresh ? fresh.offsetTop - 16 : chat.scrollHeight;
    var list = chat.querySelector(".chat-list");
    var shown = function () {
      return chat.offsetParent !== null && document.visibilityState === "visible";
    };
    // One at a time, or the same message could be added twice.
    var asking = false;
    var ask = function () {
      if (asking || !shown()) return;
      asking = true;
      var all = list.querySelectorAll("[data-id]");
      var last = all.length ? all[all.length - 1].getAttribute("data-id") : 0;
      fetch(chat.parentNode.getAttribute("data-chat") + "?after=" + last, { redirect: "error" })
        .then(function (r) {
          return r.status === 200 ? r.text() : "";
        })
        .then(function (html) {
          if (!html) return;
          var end = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 80;
          list.insertAdjacentHTML("beforeend", html);
          localTimes(list);
          var none = chat.querySelector(".chat-none");
          if (none) none.remove();
          if (end) chat.scrollTop = chat.scrollHeight;
        })
        .catch(function () {})
        .then(function () {
          asking = false;
        });
    };
    setInterval(ask, 15000);
    document.addEventListener("visibilitychange", ask);

    // Beside the list of conversations, this one counts as read if it's on the screen.
    var inbox = document.querySelector("[data-read]");
    if (inbox && shown()) {
      var read = new FormData();
      read.set("to", inbox.getAttribute("data-read-to"));
      fetch(inbox.getAttribute("data-read"), { method: "POST", body: read });
    }
  }

  // Ctrl or Command with Enter sends a message, and the box grows as it's typed in.
  function sendWithKeys(box) {
    box.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && box.value.trim()) {
        e.preventDefault();
        box.form.requestSubmit();
      }
    });
    box.addEventListener("input", function () {
      box.style.height = "auto";
      box.style.height = Math.min(box.scrollHeight + 2, 200) + "px";
    });
  }
  [].forEach.call(document.querySelectorAll("textarea[data-send]"), sendWithKeys);

  [].forEach.call(document.querySelectorAll("[data-print]"), function (btn) {
    btn.hidden = false;
    btn.addEventListener("click", function () {
      window.print();
    });
  });

  // Beside a proposal, mark the part being read.
  var links = [].slice.call(document.querySelectorAll(".rail nav a"));
  var parts = links.map(function (a) {
    return document.getElementById(a.getAttribute("href").slice(1));
  });
  if (links.length) {
    var mark = function () {
      var here = 0;
      parts.forEach(function (el, i) {
        if (el && el.getBoundingClientRect().top < window.innerHeight * 0.4) here = i;
      });
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) here = links.length - 1;
      links.forEach(function (a, i) {
        a.classList.toggle("is-here", i === here);
      });
    };
    window.addEventListener("scroll", mark, { passive: true });
    window.addEventListener("resize", mark);
    mark();
  }
})();
