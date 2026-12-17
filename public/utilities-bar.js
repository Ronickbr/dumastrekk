(function () {
  "use strict";

  var bar = document.getElementById("utilityBar");
  var track = document.getElementById("utilityTrack");
  var baseSet = document.getElementById("utilitySet");
  if (!bar || !track || !baseSet) return;

  // Clona o conjunto uma vez para rolagem contínua sem quebra (marquee -50%).
  var clone = baseSet.cloneNode(true);
  clone.removeAttribute("id");
  clone.setAttribute("aria-hidden", "true");
  var cloneButtons = clone.querySelectorAll("button");
  for (var b = 0; b < cloneButtons.length; b++) {
    cloneButtons[b].setAttribute("tabindex", "-1");
  }
  track.appendChild(clone);

  var tipPopover = document.getElementById("utilTipPopover");
  var tipClose = document.getElementById("utilTipClose");

  var DESTS = ["rio", "lencois", "chapada", "atacama"];
  var DEST_COORDS = {
    rio: { label: "Rio de Janeiro", lat: -22.9068, lon: -43.1729 },
    lencois: { label: "Lençóis", lat: -2.5964, lon: -42.8261 },
    chapada: { label: "Chapada", lat: -12.5621, lon: -41.3894 },
    atacama: { label: "Atacama", lat: -22.9087, lon: -68.1997 }
  };
  var destIdx = 0;

  var WEATHER_ICONS = {
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
    cloud: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg>',
    rain: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M8 19v2M12 19v2M16 19v2"/></svg>',
    storm: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16.326A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.973"/><path d="m13 12-3 5h4l-3 5"/></svg>'
  };

  function weatherVisual(code, isDay) {
    if (code >= 95) return { svg: WEATHER_ICONS.storm, color: "#fbbf24" };
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return { svg: WEATHER_ICONS.rain, color: "#60a5fa" };
    if (code >= 2 && code <= 48) return { svg: WEATHER_ICONS.cloud, color: "#cbd5e1" };
    return isDay
      ? { svg: WEATHER_ICONS.sun, color: "#fbbf24" }
      : { svg: WEATHER_ICONS.moon, color: "#cbd5e1" };
  }

  function updateClocks() {
    var now = new Date();
    var items = track.querySelectorAll(".js-clock-list [data-tz]");
    for (var i = 0; i < items.length; i++) {
      var el = items[i];
      var tz = el.getAttribute("data-tz");
      var timeEl = el.querySelector("time");
      if (!tz || !timeEl) continue;
      try {
        timeEl.textContent = new Intl.DateTimeFormat("pt-BR", {
          timeZone: tz,
          hour: "2-digit",
          minute: "2-digit",
          hour12: false
        }).format(now);
      } catch (e) {
        timeEl.textContent = "--:--";
      }
    }
  }

  function updateTravelStatus() {
    var badges = track.querySelectorAll(".js-season-badge");
    if (!badges.length) return;
    var now = new Date();
    var m = now.getMonth() + 1;
    var d = now.getDate();
    var label;

    if (m === 12 && d >= 15) {
      label = "Alta temporada · Verão";
    } else if (m === 1 || m === 2 || m === 7) {
      label = "Alta temporada · Férias";
    } else if (m >= 4 && m <= 9) {
      label = "Época seca · Ideal p/ trilhas";
    } else {
      label = "Temporada de expedições";
    }

    for (var i = 0; i < badges.length; i++) {
      badges[i].textContent = label;
    }
  }

  function formatRate(code, bid) {
    var decimals = code === "ARS" ? 4 : 2;
    return Number(bid).toLocaleString("pt-BR", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  }

  function buildRateNodes(rates) {
    var frag = document.createDocumentFragment();
    rates.forEach(function (rate) {
      var item = document.createElement("span");
      item.className = "util-item";
      item.title = rate.pair + " comercial";

      var codeEl = document.createElement("b");
      codeEl.textContent = rate.code;

      var valEl = document.createElement("span");
      valEl.className = "util-fx-val";
      valEl.textContent = "R$ " + formatRate(rate.code, rate.bid);

      var pct = Number(rate.pctChange) || 0;
      var pctEl = document.createElement("span");
      if (pct > 0.005) {
        pctEl.className = "util-pct up";
        pctEl.innerHTML = '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M5 1.5 9 7.5H1z" fill="currentColor"/></svg>';
      } else if (pct < -0.005) {
        pctEl.className = "util-pct down";
        pctEl.innerHTML = '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M5 8.5 9 2.5H1z" fill="currentColor"/></svg>';
      } else {
        pctEl.className = "util-pct flat";
      }
      pctEl.appendChild(document.createTextNode((pct > 0 ? "+" : "") + pct.toFixed(2).replace(".", ",") + "%"));

      item.appendChild(codeEl);
      item.appendChild(valEl);
      item.appendChild(pctEl);
      frag.appendChild(item);
    });
    return frag;
  }

  function renderRates(rates) {
    if (!Array.isArray(rates) || !rates.length) return;
    var lists = track.querySelectorAll(".js-fx-list");
    for (var i = 0; i < lists.length; i++) {
      lists[i].textContent = "";
      lists[i].appendChild(buildRateNodes(rates));
    }
  }

  function renderWeather(weather) {
    if (!weather) return;
    var cities = track.querySelectorAll(".js-weather-city");
    var temps = track.querySelectorAll(".js-weather-temp");
    var icons = track.querySelectorAll(".js-weather-icon");
    var visual = weatherVisual(weather.code, weather.isDay !== false);

    for (var i = 0; i < cities.length; i++) {
      cities[i].textContent = weather.label || "Rio de Janeiro";
    }
    for (var j = 0; j < temps.length; j++) {
      temps[j].textContent = typeof weather.temp === "number" ? weather.temp + "°C" : "--°C";
    }
    for (var k = 0; k < icons.length; k++) {
      icons[k].innerHTML = visual.svg;
      icons[k].style.color = visual.color;
    }
  }

  function fetchDirectFallback(dest) {
    var coords = DEST_COORDS[dest] || DEST_COORDS.rio;
    fetch("https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL,GBP-BRL,ARS-BRL")
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (json) {
        if (!json) return;
        var pairs = [
          ["USDBRL", "USD", "USD/BRL"],
          ["EURBRL", "EUR", "EUR/BRL"],
          ["GBPBRL", "GBP", "GBP/BRL"],
          ["ARSBRL", "ARS", "ARS/BRL"]
        ];
        var rates = pairs.map(function (p) {
          var item = json[p[0]];
          if (!item) return null;
          var bid = Number(item.bid);
          var pct = Number(item.pctChange);
          return isFinite(bid) ? { code: p[1], pair: p[2], bid: bid, pctChange: isFinite(pct) ? pct : 0 } : null;
        }).filter(Boolean);
        if (rates.length) renderRates(rates);
      })
      .catch(function () {});

    fetch("https://api.open-meteo.com/v1/forecast?latitude=" + coords.lat + "&longitude=" + coords.lon + "&current=temperature_2m,weather_code,is_day&timezone=auto")
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (json) {
        var cur = json && json.current;
        if (cur && isFinite(Number(cur.temperature_2m))) {
          renderWeather({
            label: coords.label,
            temp: Math.round(Number(cur.temperature_2m)),
            code: Number(cur.weather_code) || 0,
            isDay: cur.is_day !== 0
          });
        }
      })
      .catch(function () {});
  }

  function fetchUtilities() {
    var dest = DESTS[destIdx] || "rio";
    fetch("/api/utilities?dest=" + encodeURIComponent(dest), {
      headers: { Accept: "application/json" }
    })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        if (data && data.rates && data.rates.length) renderRates(data.rates);
        if (data && data.weather) renderWeather(data.weather);
      })
      .catch(function () {
        fetchDirectFallback(dest);
      });
  }

  function setPopover(open) {
    if (!tipPopover) return;
    tipPopover.hidden = !open;
    var btns = track.querySelectorAll(".js-tip-btn");
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute("aria-expanded", open ? "true" : "false");
    }
  }

  track.addEventListener("click", function (e) {
    var weatherTarget = e.target.closest(".js-weather-btn");
    if (weatherTarget) {
      destIdx = (destIdx + 1) % DESTS.length;
      fetchUtilities();
      return;
    }
    var tipTarget = e.target.closest(".js-tip-btn");
    if (tipTarget && tipPopover) {
      e.stopPropagation();
      setPopover(tipPopover.hidden);
    }
  });

  if (tipPopover) {
    if (tipClose) {
      tipClose.addEventListener("click", function () {
        setPopover(false);
        var primaryTip = baseSet.querySelector(".js-tip-btn");
        if (primaryTip) primaryTip.focus();
      });
    }
    document.addEventListener("click", function (e) {
      if (!tipPopover.hidden && !tipPopover.contains(e.target) && !e.target.closest(".js-tip-btn")) {
        setPopover(false);
      }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !tipPopover.hidden) {
        setPopover(false);
        var primaryTip = baseSet.querySelector(".js-tip-btn");
        if (primaryTip) primaryTip.focus();
      }
    });
  }

  updateClocks();
  updateTravelStatus();
  fetchUtilities();

  setInterval(updateClocks, 15000);
  setInterval(fetchUtilities, 5 * 60 * 1000);
})();
