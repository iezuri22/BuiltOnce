// Attachments: makes large pictures smaller before they're sent, lists what's chosen, and takes pasted and dropped files.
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
