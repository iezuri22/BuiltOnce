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

  /* ---------- Uploads: make large pictures smaller before they're sent ---------- */

  function shrink(file) {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type) || !window.createImageBitmap || file.size < 400 * 1024) return Promise.resolve(file);
    return createImageBitmap(file)
      .then(function (img) {
        var scale = Math.min(1, 2200 / img.width, 12000 / img.height);
        var canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        var ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        return new Promise(function (done) {
          canvas.toBlob(
            function (blob) {
              done(blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file);
            },
            "image/jpeg",
            0.88,
          );
        });
      })
      .catch(function () {
        return file;
      });
  }

  document.querySelectorAll("input[type=file][data-shrink]").forEach(function (input) {
    var hint = input.parentElement.querySelector(".hint");
    input.addEventListener("change", function () {
      var buttons = input.form.querySelectorAll("button[type=submit]");
      var files = [].slice.call(input.files);
      if (!files.length) return;
      buttons.forEach(function (b) {
        b.disabled = true;
      });
      Promise.all(files.map(shrink)).then(function (out) {
        var box = new DataTransfer();
        out.forEach(function (f) {
          box.items.add(f);
        });
        input.files = box.files;
        var bytes = out.reduce(function (n, f) {
          return n + f.size;
        }, 0);
        if (hint) hint.textContent = out.length + (out.length === 1 ? " file, " : " files, ") + (bytes > 1048576 ? (bytes / 1048576).toFixed(1) + " MB" : Math.ceil(bytes / 1024) + " KB");
        buttons.forEach(function (b) {
          b.disabled = false;
        });
      });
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
