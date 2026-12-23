// Attachments: makes large pictures smaller before they're sent, lists what's chosen, and takes pasted and dropped files.
// Mockups: comments pinned to a spot. Pictures: full size, over the page.
// Every form works without it.
(function () {
  var MAX = 8 * 1024 * 1024;
  document.documentElement.classList.add("js-files");

  function shrink(file) {
    var phone = /^image\/hei[cf]$/.test(file.type);
    if (!window.createImageBitmap || !(phone || (/^image\/(png|jpeg|webp)$/.test(file.type) && file.size >= 400 * 1024))) return Promise.resolve(file);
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
              done(blob && (phone || blob.size < file.size) ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file);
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

  function size(bytes) {
    return bytes > 1048576 ? (bytes / 1048576).toFixed(1) + " MB" : Math.ceil(bytes / 1024) + " KB";
  }

  function put(input, files) {
    var box = new DataTransfer();
    files.forEach(function (f) {
      box.items.add(f);
    });
    input.files = box.files;
  }

  function hold(form, on) {
    [].forEach.call(form.querySelectorAll("button[type=submit]"), function (b) {
      b.disabled = on;
    });
  }

  // Mockup and tutorial forms: the hint under the field says what's chosen.
  [].forEach.call(document.querySelectorAll("input[type=file][data-shrink]"), function (input) {
    var hint = input.parentElement.querySelector(".hint");
    input.addEventListener("change", function () {
      var files = [].slice.call(input.files);
      if (!files.length) return;
      hold(input.form, true);
      Promise.all(files.map(shrink)).then(function (out) {
        put(input, out);
        var bytes = out.reduce(function (n, f) {
          return n + f.size;
        }, 0);
        if (hint) hint.textContent = out.length + (out.length === 1 ? " file, " : " files, ") + size(bytes);
        hold(input.form, false);
      });
    });
  });

  // A phone screen shown the full width of the page would be enormous.
  [].forEach.call(document.querySelectorAll(".screen img"), function (img) {
    var size = function () {
      if (img.naturalWidth <= 1320 && img.naturalHeight > img.naturalWidth * 1.4) img.closest(".screen").classList.add("screen-phone");
    };
    if (img.complete) size();
    else img.addEventListener("load", size);
  });

  // A click on a mockup leaves a comment on that spot.
  var pinForm = document.getElementById("pin-form");
  if (pinForm) {
    document.body.classList.add("can-pin");
    var open = null;
    var shut = function () {
      if (open)
        [].forEach.call(open.querySelectorAll(".pin-form, .pin-new"), function (el) {
          el.remove();
        });
      open = null;
    };
    document.addEventListener("click", function (e) {
      if (e.target.closest("[data-pin-cancel]")) return shut();
      if (!e.target.matches("[data-pin-file] > img")) return;
      var on = e.target.parentNode;
      var words = open && open.querySelector("textarea").value.trim();
      if (words && !window.confirm("Drop the comment you're writing?")) return;
      shut();
      open = on;
      var box = e.target.getBoundingClientRect();
      var x = (e.clientX - box.left) / box.width;
      var y = (e.clientY - box.top) / box.height;
      var form = pinForm.content.firstElementChild.cloneNode(true);
      form.elements.pin_file.value = on.getAttribute("data-pin-file");
      form.elements.pin_x.value = x.toFixed(4);
      form.elements.pin_y.value = y.toFixed(4);
      var pin = document.createElement("span");
      pin.className = "pin pin-new is-here";
      pin.textContent = "+";
      pin.style.left = x * 100 + "%";
      pin.style.top = y * 100 + "%";
      on.appendChild(pin);
      on.appendChild(form);
      // Beside the spot, and always inside the screen.
      form.style.left = Math.max(0, Math.min(x * box.width + 34, box.width - form.offsetWidth - 8)) + "px";
      form.style.top = y * box.height + 10 + "px";
      form.querySelector("textarea").focus({ preventScroll: true });
      form.scrollIntoView({ block: "nearest" });
    });
    document.addEventListener("keydown", function (e) {
      if (!open) return;
      if (e.key === "Escape" && !open.querySelector("textarea").value.trim()) shut();
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && e.target.closest(".pin-form")) open.querySelector("form").requestSubmit();
    });
  }

  // Pictures open over the page, with the others beside them a key press away.
  var viewer, shots, at;
  function build() {
    viewer = document.createElement("dialog");
    viewer.className = "viewer";
    viewer.setAttribute("aria-label", "Picture");
    viewer.innerHTML =
      '<div class="viewer-top"><span aria-live="polite"></span><button type="button" data-go="-1" aria-label="Previous">←</button><button type="button" data-go="1" aria-label="Next">→</button>' +
      '<a target="_blank" rel="noopener">Open in a tab</a><button type="button" data-close aria-label="Close">×</button></div><div class="viewer-on" tabindex="0"><img alt=""></div>';
    document.body.appendChild(viewer);
    viewer.addEventListener("click", function (e) {
      var go = e.target.closest("[data-go]");
      if (go) show(at + Number(go.getAttribute("data-go")));
      else if (e.target.closest("[data-close]") || !e.target.closest("img, .viewer-top")) viewer.close();
    });
    viewer.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft") show(at - 1);
      if (e.key === "ArrowRight") show(at + 1);
    });
  }
  function show(i) {
    if (!shots[i]) return;
    at = i;
    var link = shots[i];
    var img = link.querySelector("img") || link.closest("figure").querySelector("img");
    viewer.querySelector("img").src = link.href;
    viewer.querySelector("img").alt = img.alt;
    var name = img.alt || link.title;
    // A mockup's screens already say which one it is.
    var place = shots.length > 1 && !/ of \d+$/.test(name) ? i + 1 + " of " + shots.length : "";
    viewer.querySelector("span").textContent = [name, place].filter(Boolean).join(", ");
    viewer.querySelector("a").href = link.href;
    viewer.querySelector('[data-go="-1"]').disabled = i === 0;
    viewer.querySelector('[data-go="1"]').disabled = i === shots.length - 1;
    viewer.querySelector(".viewer-on").scrollTop = 0;
  }
  document.addEventListener("click", function (e) {
    var link = e.target.closest("a[data-view]");
    if (!link || e.metaKey || e.ctrlKey || e.shiftKey || !window.HTMLDialogElement) return;
    e.preventDefault();
    if (!viewer) build();
    // Inside the side panel it came from, so opening a picture doesn't close the panel.
    (link.closest("[popover]") || document.body).appendChild(viewer);
    var group = link.closest(".attached-images, .screens, .tutorial") || link.parentNode;
    shots = [].slice.call(group.querySelectorAll("a[data-view]"));
    show(shots.indexOf(link));
    viewer.showModal();
    viewer.querySelector(".viewer-on").focus();
  });

  // Comments and messages: files add up as they're picked, pasted or dropped, and each can be taken out again.
  [].forEach.call(document.querySelectorAll("input[type=file][data-attach]"), function (input) {
    var form = input.form;
    var list = input.closest(".attach").querySelector(".attach-list");
    var error = input.closest(".attach").querySelector(".attach-error");
    var words = form.querySelector("textarea[name=body]");
    var needed = words && words.required;
    var most = Number(input.getAttribute("data-attach"));
    var chosen = [];

    function show() {
      put(input, chosen);
      // A file can be sent without a word.
      if (needed) words.required = !chosen.length;
      list.hidden = !chosen.length;
      list.textContent = "";
      chosen.forEach(function (f, i) {
        var li = document.createElement("li");
        if (/^image\/(png|jpeg|gif|webp)$/.test(f.type)) {
          var img = document.createElement("img");
          img.alt = "";
          img.src = URL.createObjectURL(f);
          img.onload = function () {
            URL.revokeObjectURL(img.src);
          };
          li.appendChild(img);
        }
        var name = document.createElement("span");
        name.textContent = f.name;
        name.title = f.name + ", " + size(f.size);
        li.appendChild(name);
        var out = document.createElement("button");
        out.type = "button";
        out.textContent = "×";
        out.setAttribute("aria-label", "Remove " + f.name);
        out.addEventListener("click", function () {
          chosen.splice(i, 1);
          say("");
          show();
          input.focus();
        });
        li.appendChild(out);
        list.appendChild(li);
      });
    }

    function say(text) {
      error.textContent = text;
      error.hidden = !text;
    }

    function add(files) {
      if (!files.length) return;
      hold(form, true);
      Promise.all(files.map(shrink)).then(function (out) {
        var big = out.filter(function (f) {
          return f.size > MAX;
        });
        out = out.filter(function (f) {
          return f.size <= MAX;
        });
        var over = chosen.length + out.length > most;
        chosen = chosen.concat(out).slice(0, most);
        say(big.length ? big[0].name + " is over 8 MB. Send a smaller one, or a link to it." : over ? "Attach up to " + most + " files at a time." : "");
        show();
        hold(form, false);
      });
    }

    input.addEventListener("change", function () {
      add([].slice.call(input.files));
    });
    form.addEventListener("paste", function (e) {
      var files = [].slice.call((e.clipboardData && e.clipboardData.files) || []);
      if (!files.length) return;
      e.preventDefault();
      add(files);
    });
    ["dragover", "dragleave", "drop"].forEach(function (type) {
      form.addEventListener(type, function (e) {
        if (!e.dataTransfer || [].indexOf.call(e.dataTransfer.types, "Files") < 0) return;
        e.preventDefault();
        form.classList.toggle("is-over", type === "dragover");
        if (type === "drop") add([].slice.call(e.dataTransfer.files));
      });
    });

    // Files take a moment to send: say so, and don't send them twice.
    form.addEventListener("submit", function (e) {
      if (form.dataset.sending) return e.preventDefault();
      if (e.defaultPrevented || !chosen.length) return;
      form.dataset.sending = "1";
      var button = e.submitter || form.querySelector("button[type=submit]");
      if (!form.hasAttribute("data-busy")) {
        button.dataset.label = button.textContent;
        button.textContent = "Sending…";
      }
    });
    window.addEventListener("pageshow", function (e) {
      if (!e.persisted) return;
      delete form.dataset.sending;
      var button = form.querySelector("button[data-label]");
      if (button) button.textContent = button.dataset.label;
    });
  });
})();
