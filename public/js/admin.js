// Built Once admin: small progressive enhancements. Every page works without this file.
(function () {
  "use strict";

  /* ---------- Copy to clipboard ---------- */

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

  function flashLabel(btn, label) {
    if (!btn.dataset.label) btn.dataset.label = btn.textContent;
    btn.textContent = label;
    clearTimeout(btn._t);
    btn._t = setTimeout(function () {
      btn.textContent = btn.dataset.label;
    }, 1600);
  }

  document.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-copy], [data-copy-target]");
    if (!btn) return;
    e.preventDefault();
    var text = btn.getAttribute("data-copy");
    if (text == null) {
      var sel = btn.getAttribute("data-copy-target");
      var scope = btn.closest("form") || document;
      var el = scope.querySelector(sel) || document.querySelector(sel);
      text = el ? ("value" in el ? el.value : el.textContent) : "";
    }
    copyText(text).then(
      function () {
        flashLabel(btn, "Copied ✓");
      },
      function () {
        flashLabel(btn, "Press ⌘C");
      },
    );
  });

  /* ---------- Confirm & busy states on forms ---------- */

  document.addEventListener(
    "submit",
    function (e) {
      var form = e.target;
      if (!(form instanceof HTMLFormElement)) return;
      var msg = form.getAttribute("data-confirm");
      if (msg && !window.confirm(msg)) {
        e.preventDefault();
        return;
      }
      if (form.dataset.submitting === "1") {
        e.preventDefault();
        return;
      }
      form.dataset.submitting = "1";
      if (form.hasAttribute("data-phases")) dirty = false;
      var busy = form.getAttribute("data-busy");
      var submitter = e.submitter;
      // Disable after the browser has captured the submitter's name/value.
      setTimeout(function () {
        form.querySelectorAll("button[type=submit], button:not([type])").forEach(function (b) {
          b.disabled = true;
        });
        if (busy && submitter) {
          submitter.setAttribute("aria-busy", "true");
          submitter.textContent = busy;
        }
      }, 0);
    },
    false,
  );

  // Re-enable forms when the page is restored from the back/forward cache.
  window.addEventListener("pageshow", function (e) {
    if (!e.persisted) return;
    document.querySelectorAll("form[data-submitting]").forEach(function (f) {
      delete f.dataset.submitting;
      f.querySelectorAll("button").forEach(function (b) {
        b.disabled = false;
        b.removeAttribute("aria-busy");
      });
    });
  });

  // Pickers that filter a list do it as soon as they change.
  document.addEventListener("change", function (e) {
    var form = e.target.closest("form[data-auto]");
    if (form) form.requestSubmit();
  });

  // A quote opens the transcript where it was said.
  document.addEventListener("click", function (e) {
    var quote = e.target.closest("[data-turn]");
    var panel = document.getElementById("transcript");
    if (!quote || !panel) return;
    panel.querySelectorAll(".is-said").forEach(function (el) {
      el.classList.remove("is-said");
    });
    var turn = document.getElementById("t" + quote.dataset.turn);
    if (!turn) return;
    turn.classList.add("is-said");
    // After the button itself has opened it.
    requestAnimationFrame(function () {
      turn.scrollIntoView({ block: "center" });
      turn.focus({ preventScroll: true });
    });
  });

  // Marks the part of the page you're on in the bar at the top.
  var jump = document.querySelector(".jump");
  if (jump) {
    var links = [].slice.call(jump.querySelectorAll("a"));
    var mark = function () {
      var line = jump.getBoundingClientRect().bottom + 40;
      var end = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      var on = links[0];
      links.forEach(function (a) {
        var part = document.getElementById(a.hash.slice(1));
        if (part && (end || part.getBoundingClientRect().top <= line)) on = a;
      });
      if (on.hasAttribute("aria-current")) return;
      links.forEach(function (a) {
        a.removeAttribute("aria-current");
      });
      on.setAttribute("aria-current", "true");
      var box = on.parentNode;
      box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
    };
    window.addEventListener("scroll", mark, { passive: true });
    mark();
  }

  /* ---------- Lists, a line to each thing ---------- */

  // Without this it's one box with a line to each. The box stays, out of sight, and is what the form sends.
  function listEditor(field) {
    var label = field.closest("label");
    var box = document.createElement("div");
    var head = document.createElement("div");
    var list = document.createElement("ul");
    var add = document.createElement("button");
    label.querySelectorAll(".one-per").forEach(function (el) {
      el.remove();
    });
    [].slice.call(label.childNodes).forEach(function (el) {
      if (el !== field) head.appendChild(el);
    });
    var name = field.getAttribute("aria-label") || (head.firstChild ? head.firstChild.textContent.trim() : "");
    var grows = window.CSS && CSS.supports("field-sizing", "content");
    box.className = "lines";
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", name);
    head.className = "lines-head";
    add.type = "button";
    add.className = "lines-add";
    add.textContent = field.getAttribute("data-lines");
    label.replaceWith(box);
    if (head.textContent.trim()) box.appendChild(head);
    box.append(list, add, field);
    field.hidden = true;

    var save = function () {
      field.value = [].map
        .call(list.querySelectorAll("textarea"), function (x) {
          return x.value.trim();
        })
        .filter(Boolean)
        .join("\n");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    };
    var fit = function (input) {
      if (grows) return;
      input.style.height = "auto";
      input.style.height = input.scrollHeight + 2 + "px";
    };
    var row = function (value, after) {
      var li = document.createElement("li");
      var input = document.createElement("textarea");
      var out = document.createElement("button");
      input.className = "lines-row";
      input.rows = 1;
      input.value = value;
      input.maxLength = 500;
      input.autocomplete = "off";
      input.placeholder = field.placeholder || " ";
      input.setAttribute("aria-label", name);
      out.type = "button";
      out.className = "lines-out";
      out.title = "Remove";
      out.setAttribute("aria-label", "Remove this line");
      out.textContent = "×";
      li.append(input, out);
      list.insertBefore(li, after ? after.nextSibling : null);
      fit(input);
      return li;
    };
    var enter = function (li, at) {
      var input = li.querySelector("textarea");
      input.focus();
      input.setSelectionRange(at, at);
    };
    var drop = function (li) {
      var near = li.previousElementSibling || li.nextElementSibling;
      li.remove();
      if (near) enter(near, near.querySelector("textarea").value.length);
      else add.focus();
      save();
    };

    var had = field.value.split("\n").filter(function (x) {
      return x.trim();
    });
    (had.length ? had : [""]).forEach(function (x) {
      row(x);
    });
    if (!grows && window.ResizeObserver) {
      new ResizeObserver(function () {
        list.querySelectorAll("textarea").forEach(fit);
      }).observe(box);
    }
    list.addEventListener("input", function (e) {
      var li = e.target.closest("li");
      // Return starts a new line, and a pasted list becomes one line each.
      var parts = e.target.value.split("\n");
      if (parts.length > 1) {
        var typed = parts.length === 2 && e.inputType !== "insertFromPaste";
        if (!typed)
          parts = parts
            .map(function (x) {
              return x.replace(/^\s*(?:[-*•–]|\d+[.)])\s+/, "").trim();
            })
            .filter(Boolean);
        e.target.value = parts[0] || "";
        parts.slice(1).forEach(function (x) {
          li = row(x, li);
        });
        enter(li, typed ? 0 : li.querySelector("textarea").value.length);
      }
      fit(e.target);
      save();
    });
    list.addEventListener("keydown", function (e) {
      if (e.key !== "Backspace" || e.target.value || list.children.length < 2) return;
      e.preventDefault();
      drop(e.target.closest("li"));
    });
    list.addEventListener("click", function (e) {
      if (e.target.closest(".lines-out")) drop(e.target.closest("li"));
    });
    add.addEventListener("click", function () {
      enter(row("", list.lastElementChild), 0);
    });
  }

  document.querySelectorAll("textarea[data-lines]").forEach(listEditor);

  // The page to check: rows say what their panel says, and the bar says how much is ticked.
  var check = document.getElementById("check");
  if (check) {
    var ticked = check.querySelector("[data-ticked]");
    var count = function () {
      var n = function (group) {
        return check.querySelectorAll('.found-tick input[name^="' + group + '"]:checked').length;
      };
      var say = function (count, one, more) {
        return count ? [count + " " + (count === 1 ? one : more)] : [];
      };
      var parts = say(n("c"), "update", "updates").concat(say(n("f"), "requirement", "requirements"), say(n("s"), "next step", "next steps"));
      ticked.textContent = parts.length ? parts.join(", ") + " ticked" : "Nothing ticked";
    };
    var day = function (value, none) {
      if (!value) return none;
      var at = new Date(value + "T12:00:00");
      var near = Math.abs(at - Date.now()) < 200 * 86400000;
      return at.toLocaleDateString("en-US", near ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
    };
    var words = function (field) {
      if (field.type === "date") return day(field.value, "No date");
      if (field.tagName !== "SELECT") return field.value.trim();
      if (field.value === "moved") return day(check.elements[field.name.replace(/_to$/, "_due")].value, "Pick a date");
      return field.options[field.selectedIndex].text;
    };
    // Into the group it belongs to now.
    var move = function (row, group) {
      var from = row.closest("[data-group]");
      var to = from && from.parentNode.querySelector('[data-group="' + group + '"]');
      if (!to || to === from) return;
      to.querySelector("ul").append(row);
      [from, to].forEach(function (band) {
        var n = band.querySelectorAll("li").length;
        band.querySelector(".count").textContent = n;
        band.hidden = !n;
      });
    };
    var show = function (field) {
      var list = check.querySelector('[data-list="' + field.name + '"]');
      if (list) {
        var lines = field.value.split("\n").filter(function (x) {
          return x.trim();
        });
        list.replaceChildren.apply(
          list,
          lines.map(function (x) {
            var li = document.createElement("li");
            li.textContent = x.trim();
            return li;
          }),
        );
        list.parentNode.querySelector(".count").textContent = lines.length;
        return;
      }
      // A new date shows where the change does.
      var from = /^c\d+_due$/.test(field.name) ? check.elements[field.name.replace(/_due$/, "_to")] || field : field;
      var spots = [].slice.call(document.querySelectorAll('[data-from="' + from.name + '"]'));
      spots.forEach(function (spot) {
        spot.textContent = words(from);
      });
      var picked = field.tagName === "SELECT" && field.options[field.selectedIndex].dataset.group;
      var row = picked && check.querySelector('[data-row="' + field.name.split("_")[0] + '"]');
      if (!row) return;
      if (/_to$/.test(field.name)) spots[0].className = "chip t-" + picked;
      move(row, picked);
    };
    check.addEventListener("input", function (e) {
      if (e.target.name && e.target.type !== "checkbox") show(e.target);
    });
    check.addEventListener("change", count);

    // The follow-up is written again whenever something it says changes, until someone edits it.
    var letter = check.querySelector("[data-letter]");
    var typed = document.getElementById("followup-text");
    var turn = 0;
    var wait;
    typed.removeAttribute("name");
    typed.addEventListener("input", function () {
      typed.name = "followup";
      document.querySelector("#followup .sect-note").textContent = "Edited";
      check.elements.tell_ours.disabled = true;
    });
    var rewrite = function () {
      clearTimeout(wait);
      wait = setTimeout(function () {
        var mine = ++turn;
        fetch(check.dataset.followup, { method: "POST", body: new FormData(check) })
          .then(function (res) {
            return res.ok ? res.json() : Promise.reject(res);
          })
          .then(function (got) {
            if (mine !== turn) return;
            letter.innerHTML = got.html;
            if (!typed.name) typed.value = got.text;
          })
          .catch(function () {});
      }, 200);
    };
    check.addEventListener("input", rewrite);
    // The browser can put back what was typed before.
    window.addEventListener("pageshow", function () {
      check.querySelectorAll(".panel :is(input, select, textarea)").forEach(function (field) {
        if (field.tagName === "SELECT" ? !field.options[field.selectedIndex].defaultSelected : field.value !== field.defaultValue) show(field);
      });
      count();
      // Ticks can come back the way they were left, too.
      if (check.querySelector(".found-tick input") && [].some.call(check.querySelectorAll("input[type=checkbox]"), function (x) { return x.checked !== x.defaultChecked; })) rewrite();
    });
    count();
  }

  /* ---------- Meeting transcripts ---------- */

  // The server's idea of today can be tomorrow's date here.
  document.querySelectorAll("input[data-today]").forEach(function (input) {
    var d = new Date();
    if (input.value === input.defaultValue)
      input.value = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  });

  // A Word file is a zip with the text in word/document.xml.
  function readDocx(buffer) {
    var bytes = new Uint8Array(buffer);
    var view = new DataView(buffer);
    var end = bytes.length - 22;
    while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) return Promise.reject(new Error("Not a Word file"));
    var at = view.getUint32(end + 16, true);
    for (var n = view.getUint16(end + 10, true); n > 0; n--) {
      var nameLength = view.getUint16(at + 28, true);
      var name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
      if (name === "word/document.xml") {
        var local = view.getUint32(at + 42, true);
        var from = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
        var data = new Blob([bytes.subarray(from, from + view.getUint32(at + 20, true))]);
        var packed = view.getUint16(at + 10, true) === 8;
        return new Response(packed ? data.stream().pipeThrough(new DecompressionStream("deflate-raw")) : data).text().then(function (xml) {
          var doc = new DOMParser().parseFromString(xml, "application/xml");
          return Array.from(doc.getElementsByTagName("w:p"))
            .map(function (p) {
              return Array.from(p.getElementsByTagName("*"))
                .map(function (el) {
                  return el.tagName === "w:t" ? el.textContent : el.tagName === "w:tab" && el.parentNode.tagName === "w:r" ? "\t" : el.tagName === "w:br" ? "\n" : "";
                })
                .join("");
            })
            .join("\n");
        });
      }
      at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    }
    return Promise.reject(new Error("No text in it"));
  }

  document.querySelectorAll("textarea[data-transcript]").forEach(function (box) {
    var form = box.form;
    var pick = form.querySelector("[data-open-transcript]");
    var say = document.createElement("p");
    say.className = "hint";
    say.setAttribute("role", "status");
    say.hidden = true;
    (pick || box.parentNode).after(say);

    function open(file) {
      var word = /\.docx$/i.test(file.name);
      if (!word && !/\.(txt|vtt|srt|md|csv|log)$/i.test(file.name) && !/^text\//.test(file.type)) {
        say.textContent = file.name + " can't be opened here. Use a .txt, .vtt, .srt or .docx file.";
        say.hidden = false;
        return;
      }
      (word ? file.arrayBuffer().then(readDocx) : file.text()).then(
        function (text) {
          box.value = text.trim();
          say.textContent = box.value ? file.name + " is in the box above." : "There's no text in " + file.name + ".";
          say.hidden = false;
          var title = form.querySelector("input[name=title]");
          if (title && !title.value) title.value = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").slice(0, 200);
        },
        function () {
          say.textContent = file.name + " couldn't be read. Copy the text and paste it instead.";
          say.hidden = false;
        },
      );
    }

    if (pick) {
      pick.hidden = false;
      pick.querySelector("input").addEventListener("change", function () {
        if (this.files[0]) open(this.files[0]);
        this.value = "";
      });
    }
    box.addEventListener("dragover", function (e) {
      if (Array.from(e.dataTransfer.types).includes("Files")) e.preventDefault();
    });
    box.addEventListener("drop", function (e) {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      open(e.dataTransfer.files[0]);
    });
  });

  /* ---------- Phase editor ---------- */

  var dirty = false;

  function money(cents) {
    var dollars = cents / 100;
    return dollars.toLocaleString("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: Number.isInteger(dollars) ? 0 : 2,
      maximumFractionDigits: 2,
    });
  }

  function priceFor(hours, rateCents) {
    return Math.round((hours * rateCents) / 5000) * 5000;
  }

  function num(input) {
    var v = parseFloat(String(input && input.value ? input.value : "").replace(/[$,\s]/g, ""));
    return isFinite(v) ? v : 0;
  }

  function setupPhases(form) {
    var rate = parseInt(form.getAttribute("data-rate"), 10) || 0;
    var editor = form.querySelector(".phase-editor");
    var tpl = form.querySelector("template#phase-template") || document.getElementById("phase-template");
    if (!editor) return;

    function totals() {
      var hours = 0;
      var cents = 0;
      editor.querySelectorAll(".phase-row").forEach(function (row) {
        hours += num(row.querySelector("[data-hours]"));
        cents += Math.round(num(row.querySelector("[data-price]")) * 100);
      });
      var th = form.querySelector("[data-total-hours]");
      var tp = form.querySelector("[data-total-price]");
      if (th) th.textContent = String(Math.round(hours * 10) / 10);
      if (tp) tp.textContent = money(cents);
    }

    function markExisting(row) {
      var h = row.querySelector("[data-hours]");
      var p = row.querySelector("[data-price]");
      if (!h || !p) return;
      if (Math.abs(Math.round(num(p) * 100) - priceFor(num(h), rate)) > 0) p.dataset.manual = "true";
    }

    editor.querySelectorAll(".phase-row").forEach(markExisting);

    form.addEventListener("input", function (e) {
      dirty = true;
      var t = e.target;
      if (t.matches("[data-price]")) {
        t.dataset.manual = "true";
      } else if (t.matches("[data-hours]")) {
        var row = t.closest(".phase-row");
        var p = row && row.querySelector("[data-price]");
        if (p && p.dataset.manual !== "true") p.value = String(priceFor(num(t), rate) / 100);
      }
      totals();
    });

    form.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-add-phase], [data-move], [data-remove-phase]");
      if (!btn || !form.contains(btn)) return;
      e.preventDefault();
      dirty = true;
      if (btn.hasAttribute("data-add-phase")) {
        if (!tpl) return;
        var frag = tpl.content.cloneNode(true);
        editor.appendChild(frag);
        var rows = editor.querySelectorAll(".phase-row");
        var last = rows[rows.length - 1];
        if (last) last.querySelectorAll("textarea[data-lines]").forEach(listEditor);
        var name = last && last.querySelector(".phase-name");
        if (name) name.focus();
      } else {
        var row = btn.closest(".phase-row");
        if (!row) return;
        if (btn.hasAttribute("data-remove-phase")) {
          var nm = row.querySelector(".phase-name");
          if (nm && nm.value.trim() && !window.confirm('Remove "' + nm.value.trim() + '"?')) return;
          row.remove();
        } else if (btn.getAttribute("data-move") === "up" && row.previousElementSibling) {
          editor.insertBefore(row, row.previousElementSibling);
          btn.focus();
        } else if (btn.getAttribute("data-move") === "down" && row.nextElementSibling) {
          editor.insertBefore(row.nextElementSibling, row);
          btn.focus();
        }
      }
      totals();
    });

    totals();
  }

  document.querySelectorAll("form[data-phases]").forEach(setupPhases);

  window.addEventListener("beforeunload", function (e) {
    if (!dirty) return;
    e.preventDefault();
    e.returnValue = "";
  });

  /* ---------- Chart tooltips ---------- */

  document.querySelectorAll(".chart").forEach(function (chart) {
    var tip = document.createElement("div");
    tip.className = "chart-tip";
    tip.setAttribute("role", "status");
    tip.hidden = true;
    chart.appendChild(tip);

    function show(group) {
      var parts = (group.getAttribute("data-tip") || "").split(" · ");
      tip.textContent = "";
      parts.forEach(function (part, i) {
        var line = document.createElement("div");
        if (i === 0) {
          var b = document.createElement("strong");
          b.textContent = part;
          line.appendChild(b);
        } else {
          line.textContent = part;
        }
        tip.appendChild(line);
      });
      var bars = group.querySelectorAll("path");
      var target = bars.length ? bars[bars.length - 1] : group;
      var box = target.getBoundingClientRect();
      if (!bars.length) {
        var hit = group.querySelector(".hit");
        if (hit) box = hit.getBoundingClientRect();
      }
      var cbox = chart.getBoundingClientRect();
      var x = box.left + box.width / 2 - cbox.left;
      var y = (bars.length ? box.top : box.bottom - 30) - cbox.top;
      var half = 120;
      x = Math.max(half / 2, Math.min(cbox.width - half / 2, x));
      tip.style.left = x + "px";
      tip.style.top = Math.max(0, y) + "px";
      tip.hidden = false;
    }

    function hide() {
      tip.hidden = true;
    }

    chart.querySelectorAll(".bar-group[data-tip]").forEach(function (g) {
      g.addEventListener("mouseenter", function () {
        show(g);
      });
      g.addEventListener("focus", function () {
        show(g);
      });
      g.addEventListener("mouseleave", hide);
      g.addEventListener("blur", hide);
      g.addEventListener("click", function () {
        show(g);
      });
    });
  });
})();
