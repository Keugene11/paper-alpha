// Floating design switcher shown on every mockup. Keys: [ and ] (or ← → with Alt) to flip designs.
(function () {
  var NAMES = ["Robinhood", "Google Finance", "Bloomberg", "FT editorial", "Linear SaaS", "Trading desk", "Apple glass", "Brutalist", "AI's head", "Social feed"];
  var m = location.pathname.match(/(\d+)\.html$/);
  var cur = m ? Number(m[1]) : 0;
  var go = function (n) { location.href = "./" + n + ".html" + location.search; };
  var prev = cur <= 1 ? 10 : cur - 1, next = cur >= 10 ? 1 : cur + 1;

  var css = document.createElement("style");
  css.textContent =
    "#dp{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:2147483647;display:flex;align-items:center;gap:4px;padding:6px;border-radius:999px;" +
    "background:rgba(17,17,19,.92);color:#fff;font:600 13px/1 Inter,system-ui,-apple-system,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35),0 0 0 1px rgba(255,255,255,.08);" +
    "backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);max-width:calc(100vw - 16px);letter-spacing:0;text-transform:none}" +
    "#dp button,#dp a{all:unset;cursor:pointer;display:inline-grid;place-items:center;min-width:30px;height:30px;padding:0 6px;border-radius:999px;color:#d4d4d8;box-sizing:border-box}" +
    "#dp button:hover,#dp a:hover{background:rgba(255,255,255,.12);color:#fff}" +
    "#dp .on{background:#fff!important;color:#111!important}" +
    "#dp .nm{padding:0 10px 0 6px;color:#fff;white-space:nowrap}" +
    "#dp .sep{width:1px;height:18px;background:rgba(255,255,255,.15);margin:0 2px}" +
    "#dp.min .full{display:none}" +
    "@media (max-width:640px){#dp .num{display:none}#dp{bottom:84px}}";
  document.head.appendChild(css);

  var bar = document.createElement("div");
  bar.id = "dp";
  if (sessionStorage.getItem("dp-min") === "1") bar.className = "min";
  var nums = "";
  for (var i = 1; i <= 10; i++) nums += '<button class="num full' + (i === cur ? " on" : "") + '" data-n="' + i + '" title="' + NAMES[i - 1] + '">' + i + "</button>";
  bar.innerHTML =
    '<button data-n="' + prev + '" title="Previous: ' + NAMES[prev - 1] + ' ( [ )" aria-label="Previous design">&#8249;</button>' +
    '<span class="nm">' + (cur ? cur + ". " + NAMES[cur - 1] : "Designs") + "</span>" +
    '<button data-n="' + next + '" title="Next: ' + NAMES[next - 1] + ' ( ] )" aria-label="Next design">&#8250;</button>' +
    '<span class="sep full"></span>' + nums +
    '<span class="sep full"></span><a class="full" href="./index.html" title="All designs">&#9638;</a>' +
    '<button id="dp-min" title="Minimize" aria-label="Minimize picker">' + (bar.className ? "&#9652;" : "&#9662;") + "</button>";
  bar.addEventListener("click", function (e) {
    var b = e.target.closest("[data-n]");
    if (b) return go(Number(b.getAttribute("data-n")));
    if (e.target.closest("#dp-min")) {
      var min = bar.classList.toggle("min");
      sessionStorage.setItem("dp-min", min ? "1" : "0");
      document.getElementById("dp-min").innerHTML = min ? "&#9652;" : "&#9662;";
    }
  });
  document.addEventListener("keydown", function (e) {
    var t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (e.key === "[") go(prev);
    if (e.key === "]") go(next);
  });
  (document.body ? Promise.resolve() : new Promise(function (r) { addEventListener("DOMContentLoaded", r); })).then(function () { document.body.appendChild(bar); });
})();
