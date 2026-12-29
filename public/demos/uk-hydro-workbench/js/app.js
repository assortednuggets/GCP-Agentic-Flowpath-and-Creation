/**
 * UK Hydrology Workbench — Interactive Leaflet Map, EA/LiDAR Core, SuDS & Gemma 4 Agents
 */
(function () {
  const DEFAULT_LAT = 51.752;
  const DEFAULT_LON = -1.2577; // Oxford (Thames / Cherwell)
  const API_BASE = (window.UK_HYDRO_API_BASE || "").replace(/\/+$/, "");
  const apiUrl = (p) => `${API_BASE}${p}`;

  // --- State ---
  let activeLat = DEFAULT_LAT;
  let activeLon = DEFAULT_LON;
  let drawnAreaHa = null;
  let latestCatchment = null;
  let selectedCatchmentProps = null;
  let selectedCatchmentFeature = null;
  let selectedCatchmentLayer = null;
  let hasSelectedSite = false;
  let catchmentLoadSeq = 0;
  let catchmentAbortController = null;
  let latestLidar = null;
  let latestSoil = null;
  let latestLandCover = null;
  let latestClimate = null;
  let latestSwmmResult = null;
  let latestSwmmInp = "";
  let latestExplorerResult = null;
  let latestFehResult = null;
  let latestHymodResult = null;
  let latestLstmResult = null;
  let latestFlood2dResult = null;
  let latestCatchmentBundle = null;
  let riversLayer = null;
  let streamsLayer = null;
  let f2dCanvasOverlay = null;
  let f2dCanvasEl = document.getElementById("f2dHiddenCanvas") || null;
  let f2dArrowsLayer = null;
  let f2dChart = null;
  let map3d = null;
  let map3dActive = false;
  let map3dReady = false;
  let map3dLabelLayerId = undefined;
  let playTimer = null;
  let playFrameIdx = 0;
  let isPlaying = false;
  let importedFehXmlCds = null;
  let latestQbarLs = 8.85;
  let activeTab = "ea";
  let drawingSite = false;
  let siteVertices = [];
  let activeStation = null;
  let activeSeries = [];
  let eaChart = null;
  let sudsChart = null;
  let swmmChart = null;
  let scsChart = null;
  let fehChart = null;
  let hymodChart = null;
  let lstmChart = null;
  let explorerChart = null;
  let wfdLayer = null;
  let catchmentLoadTimer = null;
  let fzLayer = null;
  let lidarHillLayer = null;
  let lidarElevLayer = null;
  let soilLayer = null;

  // --- Map & Watermark-Free ArcGIS Online Basemaps ---
  const map = L.map("map", { zoomControl: true, doubleClickZoom: false }).setView([DEFAULT_LAT, DEFAULT_LON], 10);

  const basemaps = {
    arcgis_topo: L.tileLayer("https://server.arcgisonline.com/arcgis/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}", {
      attribution: "&copy; Esri World Topo Map",
      maxZoom: 19,
    }),
    arcgis_dark: L.layerGroup([
      L.tileLayer("https://server.arcgisonline.com/arcgis/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
        attribution: "&copy; Esri Dark Gray Canvas",
        maxZoom: 16,
      }),
      L.tileLayer("https://server.arcgisonline.com/arcgis/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 16,
      }),
    ]),
    arcgis_imagery: L.layerGroup([
      L.tileLayer("https://server.arcgisonline.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
        attribution: "&copy; Esri World Imagery",
        maxZoom: 19,
      }),
      L.tileLayer("https://server.arcgisonline.com/arcgis/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 19,
      }),
    ]),
    arcgis_street: L.tileLayer("https://server.arcgisonline.com/arcgis/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", {
      attribution: "&copy; Esri World Street Map",
      maxZoom: 19,
    }),
    arcgis_relief: L.tileLayer("https://server.arcgisonline.com/arcgis/rest/services/World_Shaded_Relief/MapServer/tile/{z}/{y}/{x}", {
      attribution: "&copy; Esri World Shaded Relief",
      maxZoom: 13,
    }),
    arcgis_hillshade: L.tileLayer("https://server.arcgisonline.com/arcgis/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}", {
      attribution: "&copy; Esri World Hillshade",
      maxZoom: 16,
    }),
    arcgis_natgeo: L.tileLayer("https://server.arcgisonline.com/arcgis/rest/services/NatGeo_World_Map/MapServer/tile/{z}/{y}/{x}", {
      attribution: "&copy; National Geographic / Esri",
      maxZoom: 16,
    }),
    osm: L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }),
  };
  let activeBasemap = basemaps.arcgis_topo.addTo(map);

  const stationLayer = L.layerGroup().addTo(map);
  const siteLayer = L.layerGroup().addTo(map);
  let sitePin = null;
  let radiusCircle = null;
  let sitePolygon = null;

  // --- DOM Refs ---
  const statusPill = document.getElementById("statusPill");
  const siteCoordBadge = document.getElementById("siteCoordBadge");
  const drawnAreaReadout = document.getElementById("drawnAreaReadout");
  const stationCountReadout = document.getElementById("stationCountReadout");
  const floodAlertReadout = document.getElementById("floodAlertReadout");
  const catchmentReadout = document.getElementById("catchmentReadout");
  const soilTexReadout = document.getElementById("soilTexReadout");
  const soilWrapReadout = document.getElementById("soilWrapReadout");
  const lcClassReadout = document.getElementById("lcClassReadout");
  const lcImpReadout = document.getElementById("lcImpReadout");
  const climateSaarReadout = document.getElementById("climateSaarReadout");
  const climateDeltaReadout = document.getElementById("climateDeltaReadout");
  const stationList = document.getElementById("stationList");
  const measureSelect = document.getElementById("measureSelect");
  const chartTitle = document.getElementById("chartTitle");
  const seriesMeta = document.getElementById("seriesMeta");
  const btnExportSeriesCsv = document.getElementById("btnExportSeriesCsv");

  function setStatus(msg) {
    statusPill.textContent = msg;
  }

  function geodesicAreaM2(latlngs) {
    if (latlngs.length < 3) return 0;
    const R = 6378137;
    const rad = Math.PI / 180;
    let area = 0;
    for (let i = 0; i < latlngs.length; i++) {
      const p1 = latlngs[i];
      const p2 = latlngs[(i + 1) % latlngs.length];
      area += (p2.lng - p1.lng) * rad * (2 + Math.sin(p1.lat * rad) + Math.sin(p2.lat * rad));
    }
    return Math.abs((area * R * R) / 2);
  }

  function stationKind(st) {
    const blob = JSON.stringify(st.observed_properties || []).toLowerCase() + " " + JSON.stringify(st.measures || []).toLowerCase();
    if (blob.includes("flow") || blob.includes("discharge")) return "flow";
    if (blob.includes("rain")) return "rain";
    return "level";
  }

  function stationColor(kind) {
    if (kind === "flow") return "#06b6d4";
    if (kind === "rain") return "#f59e0b";
    return "#818cf8";
  }

  // --- Active Site Location ---
  async function setSiteLocation(lat, lon, pan = false) {
    activeLat = lat;
    activeLon = lon;
    latestLidar = null;
    latestFehResult = null;
    latestHymodResult = null;
    latestLstmResult = null;
    latestFlood2dResult = null;
    const radKm = Number(document.getElementById("radiusSelect").value || 15);

    siteCoordBadge.textContent = `${lat.toFixed(4)}°N, ${Math.abs(lon).toFixed(4)}°${lon < 0 ? "W" : "E"}`;
    const guessedRegion = UKSuDS.guessRegionFromLatLon(lat, lon);
    document.getElementById("sudsRegion").value = guessedRegion;
    recalcSuDS();

    if (sitePin) siteLayer.removeLayer(sitePin);
    if (radiusCircle) siteLayer.removeLayer(radiusCircle);

    sitePin = L.circleMarker([lat, lon], {
      radius: 7,
      color: "#ffffff",
      weight: 2,
      fillColor: "#22c55e",
      fillOpacity: 1,
    }).addTo(siteLayer);

    radiusCircle = L.circle([lat, lon], {
      radius: radKm * 1000,
      color: "#38bdf8",
      weight: 1,
      dashArray: "5 5",
      fillColor: "#38bdf8",
      fillOpacity: 0.04,
      interactive: false,
    }).addTo(siteLayer);

    if (pan) map.setView([lat, lon], 11);

    await Promise.all([
      fetchEaStations(lat, lon, radKm),
      fetchEaFloods(lat, lon),
      fetchEaCatchment(lat, lon),
      fetchUkSoil(lat, lon),
      fetchUkLandCover(lat, lon),
      fetchUkClimate(lat, lon),
    ]);
    refreshQaAudit();
  }

  async function fetchUkClimate(lat, lon) {
    climateSaarReadout.textContent = "Resolving…";
    climateDeltaReadout.textContent = "Resolving…";
    try {
      const r = await fetch(apiUrl(`/api/climate?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}`));
      const d = await r.json();
      latestClimate = d;
      if (d.status === "ok" && d.saar_mm) {
        climateSaarReadout.textContent = `${Math.round(d.saar_mm)} mm/yr · PET ${Math.round(d.pet_mm_yr || 0)} mm`;
        document.getElementById("sudsSaar").value = String(Math.round(d.saar_mm));
        applyClimateScenario();
        recalcSuDS();
      } else {
        climateSaarReadout.textContent = "Unavailable";
        climateDeltaReadout.textContent = "—";
      }
    } catch {
      climateSaarReadout.textContent = "Unavailable";
      climateDeltaReadout.textContent = "—";
    }
  }

  function applyClimateScenario() {
    const scenKey = document.getElementById("climateScenarioSelect").value;
    const scens = latestClimate?.ukcp18_scenarios || {};
    const sc = scens[scenKey];
    if (!sc) {
      climateDeltaReadout.textContent = scenKey === "baseline_1991_2020" ? "0% (Baseline)" : "—";
      return;
    }
    const w = sc.winter_precip_pct ?? 0;
    const s = sc.summer_precip_pct ?? 0;
    const ext = sc.extreme_rain_uplift_pct ?? 0;
    climateDeltaReadout.textContent = `Win ${w >= 0 ? "+" : ""}${w.toFixed(0)}% / Sum ${s >= 0 ? "+" : ""}${s.toFixed(0)}% (Ext +${ext.toFixed(0)}%)`;
    document.getElementById("attenCc").value = String(Math.round(ext));
    recalcAttenuation();
  }
  document.getElementById("climateScenarioSelect").addEventListener("change", () => {
    applyClimateScenario();
    refreshQaAudit();
  });

  async function fetchUkLandCover(lat, lon) {
    lcClassReadout.textContent = "Resolving…";
    lcImpReadout.textContent = "Resolving…";
    try {
      const r = await fetch(apiUrl(`/api/landcover?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}&radius_m=150`));
      const d = await r.json();
      latestLandCover = d;
      if (d.status === "ok") {
        lcClassReadout.textContent = `${d.site_classification} (${d.sentinel2_10m_class || d.dominant_landuse || "—"})`;
        lcImpReadout.textContent = `${d.existing_impervious_pct.toFixed(1)}% (${d.building_count} bldgs)`;
      } else {
        lcClassReadout.textContent = d.status || "Unavailable";
        lcImpReadout.textContent = "—";
      }
    } catch {
      lcClassReadout.textContent = "Unavailable";
      lcImpReadout.textContent = "—";
    }
  }

  async function fetchUkSoil(lat, lon) {
    soilTexReadout.textContent = "Resolving…";
    soilWrapReadout.textContent = "Resolving…";
    try {
      const r = await fetch(apiUrl(`/api/soil?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}`));
      const d = await r.json();
      latestSoil = d;
      if (d.status === "ok") {
        soilTexReadout.textContent = `${d.soil_texture || "Unknown"} (${d.soil_depth || "—"})`;
        const w = d.indicative_wrap || {};
        soilWrapReadout.textContent = w.wrap_class ? `Type ${w.wrap_class} (SOIL ${w.soil_index.toFixed(2)})` : "—";
        if (w.soil_index) {
          const sel = document.getElementById("sudsSoil");
          const valStr = w.soil_index.toFixed(2);
          if ([...sel.options].some((o) => o.value === valStr)) {
            sel.value = valStr;
            recalcSuDS();
          }
          const hsgMap = { 1: "A", 2: "B", 3: "C", 4: "D", 5: "D" };
          if (w.wrap_class && hsgMap[w.wrap_class]) {
            document.getElementById("scsHsg").value = hsgMap[w.wrap_class];
          }
        }
      } else {
        soilTexReadout.textContent = d.status || "No data";
        soilWrapReadout.textContent = "—";
      }
    } catch {
      soilTexReadout.textContent = "Unavailable";
      soilWrapReadout.textContent = "—";
    }
  }

  async function fetchEaStations(lat, lon, distKm) {
    const prop = document.getElementById("propFilter").value;
    setStatus(`Querying EA Hydrology API (${distKm} km)…`);
    stationList.innerHTML = `<p class="muted">Loading Environment Agency stations…</p>`;
    stationLayer.clearLayers();

    try {
      const qs = new URLSearchParams({ lat: lat.toFixed(5), lon: lon.toFixed(5), dist: String(distKm), limit: "60" });
      if (prop) qs.set("observedProperty", prop);
      const r = await fetch(apiUrl(`/api/ea/stations?${qs.toString()}`));
      const data = await r.json();
      const items = (data.stations || []).filter((s) => typeof s.lat === "number" && typeof s.lon === "number");
      stationCountReadout.textContent = String(items.length);

      if (!items.length) {
        stationList.innerHTML = `<p class="muted">No EA Hydrology stations found within ${distKm} km (EA covers England; try increasing radius).</p>`;
        setStatus("0 EA stations in radius");
        return;
      }

      stationList.innerHTML = "";
      items.forEach((st) => {
        const kind = stationKind(st);
        const color = stationColor(kind);
        L.circleMarker([st.lat, st.lon], {
          radius: 6,
          color: "#ffffff",
          weight: 1.5,
          fillColor: color,
          fillOpacity: 0.9,
        })
          .bindTooltip(`<strong>${st.label || st.notation}</strong><br>${st.river_name || kind.toUpperCase()} (${st.distance_km ?? "?"} km)`, { direction: "top" })
          .on("click", () => selectStation(st))
          .addTo(stationLayer);

        const row = document.createElement("div");
        row.className = "station-item";
        row.dataset.notation = st.notation || "";
        row.innerHTML = `
          <div>
            <strong>${st.label || st.notation}</strong>
            <div class="station-sub">${st.river_name ? st.river_name + " · " : ""}${kind.toUpperCase()} · ${st.distance_km ?? "?"} km</div>
          </div>
          <span class="dot" style="background:${color}"></span>
        `;
        row.addEventListener("click", () => {
          map.panTo([st.lat, st.lon]);
          selectStation(st);
        });
        stationList.appendChild(row);
      });
      setStatus(`Loaded ${items.length} EA stations`);
    } catch (err) {
      stationList.innerHTML = `<p class="muted">EA API error: ${err.message}</p>`;
      setStatus("EA API error");
    }
  }

  async function fetchEaFloods(lat, lon) {
    floodAlertReadout.textContent = "Checking…";
    try {
      const r = await fetch(apiUrl(`/api/ea/floods?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&dist=25`));
      const data = await r.json();
      if (data.status === "ok") {
        const n = data.count || 0;
        floodAlertReadout.textContent = n ? `${n} active alert(s)` : "0 active alerts";
        floodAlertReadout.style.color = n ? "#f59e0b" : "#86efac";
      } else {
        floodAlertReadout.textContent = data.status || "Unavailable";
        floodAlertReadout.style.color = "#94a3b8";
      }
    } catch {
      floodAlertReadout.textContent = "Unavailable";
    }
  }

  async function fetchEaCatchment(lat, lon) {
    catchmentReadout.textContent = "Resolving…";
    try {
      const r = await fetch(apiUrl(`/api/ea/catchment?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`));
      const data = await r.json();
      latestCatchment = data;
      const c = data.catchment || {};
      const cc = data.climate_change_2070s || {};
      const name = c.operational_catchment || c.management_catchment || c.river_basin_district || "Outside EA WFD";
      const uplift = cc.recommended_screening_uplift_pct;
      catchmentReadout.textContent = uplift ? `${name} (+${uplift}% CC)` : name;
      if (uplift) {
        document.getElementById("attenCc").value = String(uplift);
        recalcAttenuation();
      }
    } catch {
      catchmentReadout.textContent = "Unavailable";
    }
  }

  async function scanLidarProfile() {
    const btn = document.getElementById("btnScanLidar");
    const note = document.getElementById("lidarNote");
    btn.disabled = true;
    btn.textContent = "Scanning WCS…";
    note.textContent = "Fetching 1 m bare-earth GeoTIFF from Defra WCS 2.0.1…";
    try {
      const r = await fetch(apiUrl(`/api/lidar/profile?lat=${activeLat.toFixed(5)}&lon=${activeLon.toFixed(5)}&radius_m=150`));
      const d = await r.json();
      latestLidar = d;
      if (d.status === "ok") {
        document.getElementById("lidarElev").textContent = `${d.min_m_aod.toFixed(1)} / ${d.mean_m_aod.toFixed(1)} / ${d.max_m_aod.toFixed(1)} m AOD`;
        document.getElementById("lidarSlope").textContent = `${d.relief_m.toFixed(2)} m · ${d.mean_slope_pct.toFixed(2)}%`;
        document.getElementById("lidarAspect").textContent = `${d.dominant_drainage_aspect_deg.toFixed(0)}° (${d.dominant_drainage_cardinal})`;
        document.getElementById("lidarOsgb").textContent = `E ${Math.round(d.easting)}, N ${Math.round(d.northing)}`;
        document.getElementById("swmmSlope").value = Math.max(0.2, Math.min(25, d.mean_slope_pct)).toFixed(1);
        note.textContent = `Defra 1 m LiDAR Composite DTM (${d.valid_pixel_pct.toFixed(1)}% valid pixels, 300×300 m window) — synced slope to SWMM 5.2.`;
      } else {
        note.textContent = d.error || d.message || "No 1 m LiDAR coverage at this location.";
      }
    } catch (err) {
      note.textContent = `LiDAR scan error: ${err.message}`;
    } finally {
      btn.disabled = false;
      btn.textContent = "Scan 1 m LiDAR (150 m)";
    }
  }

  async function selectStation(st) {
    activeStation = st;
    document.querySelectorAll(".station-item").forEach((el) => {
      el.classList.toggle("selected", el.dataset.notation === (st.notation || ""));
    });

    chartTitle.textContent = st.label || st.notation;
    seriesMeta.textContent = "Loading station measures from EA Hydrology API…";
    measureSelect.innerHTML = "";
    measureSelect.disabled = true;
    btnExportSeriesCsv.disabled = true;

    try {
      const r = await fetch(apiUrl(`/api/ea/station?notation=${encodeURIComponent(st.notation)}`));
      const detail = await r.json();
      const measures = detail.measures || [];

      if (!measures.length) {
        seriesMeta.textContent = "No telemetry measures published for this station.";
        return;
      }

      measures.forEach((m, idx) => {
        const opt = document.createElement("option");
        opt.value = m.uri || m.measure_id || "";
        opt.textContent = m.label || `${m.parameter || "Measure"} (${m.unit || idx + 1})`;
        opt.dataset.unit = m.unit || "";
        measureSelect.appendChild(opt);
      });
      measureSelect.disabled = false;
      await loadMeasureReadings(measureSelect.value, measureSelect.selectedOptions[0]?.dataset.unit || "");
    } catch (err) {
      seriesMeta.textContent = `Could not load station details: ${err.message}`;
    }
  }

  async function loadMeasureReadings(measureId, unit) {
    seriesMeta.textContent = "Fetching latest EA Hydrology readings…";
    try {
      const r = await fetch(apiUrl(`/api/ea/readings?measure=${encodeURIComponent(measureId)}&limit=96`));
      const data = await r.json();
      const items = (data.readings || [])
        .filter((d) => typeof d.value === "number" && d.date_time)
        .slice()
        .reverse();
      activeSeries = items;

      if (!items.length) {
        seriesMeta.textContent = "No recent numeric readings returned for this measure.";
        btnExportSeriesCsv.disabled = true;
        return;
      }

      const labels = items.map((d) => String(d.date_time).replace("T", " ").slice(0, 16));
      const values = items.map((d) => d.value);
      const maxVal = Math.max(...values);
      const minVal = Math.min(...values);

      renderEaChart(labels, values, unit || "value");
      seriesMeta.textContent = `${items.length} readings · Min: ${minVal.toFixed(3)} · Max: ${maxVal.toFixed(3)} ${unit} · Latest: ${labels[labels.length - 1]}`;
      btnExportSeriesCsv.disabled = false;
    } catch (err) {
      seriesMeta.textContent = `Readings error: ${err.message}`;
    }
  }

  function renderEaChart(labels, values, unit) {
    const ctx = document.getElementById("eaChart").getContext("2d");
    if (eaChart) eaChart.destroy();
    eaChart = new Chart(ctx, {
      type: "line",
      data: {
        labels,
        datasets: [{
          label: unit,
          data: values,
          borderColor: "#38bdf8",
          backgroundColor: "rgba(56, 189, 248, 0.16)",
          fill: true,
          pointRadius: 1.5,
          borderWidth: 2,
          tension: 0.2,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: "#93a6c8", maxTicksLimit: 6, font: { size: 10 } }, grid: { color: "rgba(255,255,255,0.05)" } },
          y: { ticks: { color: "#93a6c8", font: { size: 10 } }, grid: { color: "rgba(255,255,255,0.06)" } },
        },
      },
    });
  }

  // --- Site Polygon Drawing ---
  const btnDrawSite = document.getElementById("btnDrawSite");
  btnDrawSite.addEventListener("click", () => {
    drawingSite = !drawingSite;
    btnDrawSite.classList.toggle("active", drawingSite);
    btnDrawSite.textContent = drawingSite ? "Finish Drawing (Click Map)" : "Draw Site Polygon";
    map.getContainer().style.cursor = drawingSite ? "crosshair" : "";
    if (drawingSite) {
      siteVertices = [];
      if (sitePolygon) siteLayer.removeLayer(sitePolygon);
      setStatus("Click vertices on map to draw site boundary");
    }
  });

  document.getElementById("btnClearSite").addEventListener("click", () => {
    drawingSite = false;
    siteVertices = [];
    drawnAreaHa = null;
    btnDrawSite.classList.remove("active");
    btnDrawSite.textContent = "Draw Site Polygon";
    map.getContainer().style.cursor = "";

    // Stop & clear 2D Flood playback and overlays
    stopPlayback();
    if (f2dCanvasOverlay) { map.removeLayer(f2dCanvasOverlay); f2dCanvasOverlay = null; }
    if (f2dArrowsLayer) { map.removeLayer(f2dArrowsLayer); f2dArrowsLayer = null; }
    latestFlood2dResult = null;
    const bSumEl = document.getElementById("f2dBuildingSummary");
    if (bSumEl) bSumEl.style.display = "none";
    if (playScrubber) playScrubber.value = "0";
    if (playFrameLabel) playFrameLabel.textContent = "T+0.0h";
    if (playStats) playStats.innerHTML = "Run <strong>8. 2D Flood</strong> (or any hydrograph tab) then press Play";
    const f2dBadge = document.getElementById("f2dBadge");
    if (f2dBadge) { f2dBadge.textContent = "Ready"; f2dBadge.className = "badge-info"; }

    // Close 3D view & remove 3D flood/building/catchment layers
    if (typeof close3dStreetView === "function") close3dStreetView();
    if (map3d && map3dReady) {
      ["f2d-flood-layer", "flood-buildings-3d", "selected-catchment-3d"].forEach((lid) => {
        if (map3d.getLayer(lid)) map3d.removeLayer(lid);
      });
      ["f2d-flood-canvas", "f2d-buildings-src", "selected-catchment-3d-src"].forEach((sid) => {
        if (map3d.getSource(sid)) map3d.removeSource(sid);
      });
    }

    // Clear all site, pin, station, river & WMS overlays
    if (sitePolygon) { siteLayer.removeLayer(sitePolygon); sitePolygon = null; }
    if (sitePin) { siteLayer.removeLayer(sitePin); sitePin = null; }
    if (radiusCircle) { siteLayer.removeLayer(radiusCircle); radiusCircle = null; }
    stationLayer.clearLayers();
    if (riversLayer) { map.removeLayer(riversLayer); riversLayer = null; }
    if (streamsLayer) { map.removeLayer(streamsLayer); streamsLayer = null; }
    if (fzLayer) { map.removeLayer(fzLayer); fzLayer = null; }
    if (lidarHillLayer) { map.removeLayer(lidarHillLayer); lidarHillLayer = null; }
    if (lidarElevLayer) { map.removeLayer(lidarElevLayer); lidarElevLayer = null; }
    if (soilLayer) { map.removeLayer(soilLayer); soilLayer = null; }
    [
      "btnToggleRivers", "btnToggleStreams", "btnToggleFz",
      "btnToggleLidarHill", "btnToggleLidarElev", "btnToggleSoil", "btnToggle3dMap",
    ].forEach((id) => document.getElementById(id)?.classList.remove("active"));

    // Reset cached site/model state and UI controls back to defaults
    latestCatchment = null;
    latestCatchmentBundle = null;
    latestLidar = null;
    latestSoil = null;
    latestLandCover = null;
    latestClimate = null;
    latestFehResult = null;
    latestHymodResult = null;
    latestLstmResult = null;
    hasSelectedSite = false;
    activeLat = DEFAULT_LAT;
    activeLon = DEFAULT_LON;

    const strip = document.getElementById("catchmentReadinessStrip");
    if (strip) strip.style.display = "none";
    const climSel = document.getElementById("climateScenarioSelect");
    if (climSel) climSel.value = "baseline_1991_2020";
    const f2dModeSel = document.getElementById("f2dMode");
    if (f2dModeSel) f2dModeSel.value = "catchment";
    const f2dGridSel = document.getElementById("f2dGrid");
    if (f2dGridSel) f2dGridSel.value = "48";
    drawnAreaReadout.textContent = "— (click Draw Site)";
    siteCoordBadge.textContent = "—";
    if (stationList) stationList.innerHTML = `<p class="muted">Double-click a catchment on the map to load stations.</p>`;

    map.setView([DEFAULT_LAT, DEFAULT_LON], 10);
    clearSelectedCatchment(true);
    setStatus("Map reset — double-click any catchment / water body to start");
  });

  map.on("click", (e) => {
    if (drawingSite) {
      siteVertices.push(e.latlng);
      if (sitePolygon) siteLayer.removeLayer(sitePolygon);
      sitePolygon = L.polygon(siteVertices, {
        color: "#22c55e",
        weight: 2,
        fillColor: "#22c55e",
        fillOpacity: 0.22,
      }).addTo(siteLayer);

      if (siteVertices.length >= 3) {
        const m2 = geodesicAreaM2(siteVertices);
        const ha = m2 / 10000;
        drawnAreaHa = Number(ha.toFixed(2));
        drawnAreaReadout.textContent = `${ha.toFixed(2)} ha (${Math.round(m2).toLocaleString()} m²)`;
        document.getElementById("sudsArea").value = ha.toFixed(2);
        recalcSuDS();
        setStatus(`Site polygon: ${ha.toFixed(2)} ha synced to UK SuDS`);
      }
      return;
    }
    // Single-click does not trigger downloads; double-click a catchment to isolate & load data
  });

  // --- UK SuDS Greenfield Runoff & CIRIA C753 Attenuation ---
  function recalcSuDS(withAttenuation = true) {
    const areaHa = Math.max(0.01, parseFloat(document.getElementById("sudsArea").value) || 2.0);
    const saar = Math.max(400, parseFloat(document.getElementById("sudsSaar").value) || 650);
    const soil = parseFloat(document.getElementById("sudsSoil").value) || 0.47;
    const region = document.getElementById("sudsRegion").value || "6";
    const method = document.getElementById("sudsMethod").value || "ih124";
    const extraT = Math.max(1, Math.min(1000, parseFloat(document.getElementById("sudsExtraT").value) || 10));

    const res = UKSuDS.calculate({ areaHa, saar, soil, region, method, extraT });
    latestQbarLs = res.qbarLs;
    document.getElementById("outQbar").textContent = UKSuDS.fmtFlow(res.qbarLs);
    document.getElementById("outQbarHa").textContent = `${res.qbarPerHa.toFixed(2)} l/s/ha`;
    document.getElementById("outQ1").textContent = UKSuDS.fmtFlow(res.q1);
    document.getElementById("outQ30").textContent = UKSuDS.fmtFlow(res.q30);
    document.getElementById("outQ100").textContent = UKSuDS.fmtFlow(res.q100);
    document.getElementById("outExtraReadout").textContent = `Q${extraT}: ${UKSuDS.fmtFlow(res.qExtra)}`;

    const notes = [];
    notes.push(res.smallSiteRule ? "Small-site rule applied (calculated at 50 ha and scaled proportionally)." : "Site area ≥ 50 ha used directly.");
    if (res.over200Ha) notes.push("Site > 200 ha: use FEH Statistical / ReFH2 methods.");
    if (res.lowQ1Flag) notes.push("1-in-1 yr rate < 2 l/s: most LLFAs permit a 2–5 l/s practical throttle to prevent blockage.");
    document.getElementById("sudsNotes").textContent = notes.join(" ");

    const ctx = document.getElementById("sudsChart").getContext("2d");
    if (sudsChart) sudsChart.destroy();
    sudsChart = new Chart(ctx, {
      type: "line",
      data: {
        labels: res.curvePoints.map((p) => `${p.T} yr`),
        datasets: [{
          label: "Greenfield Runoff (l/s)",
          data: res.curvePoints.map((p) => Number(p.qLs.toFixed(2))),
          borderColor: "#22c55e",
          backgroundColor: "rgba(34, 197, 94, 0.16)",
          fill: true,
          borderWidth: 2,
          pointRadius: 3,
          tension: 0.25,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: "#93a6c8", font: { size: 10 } }, grid: { color: "rgba(255,255,255,0.05)" } },
          y: { ticks: { color: "#93a6c8", font: { size: 10 } }, grid: { color: "rgba(255,255,255,0.06)" } },
        },
      },
    });
    if (withAttenuation) recalcAttenuation();
  }

  async function recalcAttenuation() {
    const area_ha = Math.max(0.01, parseFloat(document.getElementById("sudsArea").value) || 2.0);
    const impermeable_fraction = Math.min(1, Math.max(0.05, parseFloat(document.getElementById("attenImp").value) || 0.6));
    const climate_change_pct = parseFloat(document.getElementById("attenCc").value) || 40;
    const rainfall_100yr_6hr_mm = parseFloat(document.getElementById("attenRain").value) || 75;
    const urban_creep_pct = parseFloat(document.getElementById("attenCreep").value) || 10;
    const allowable_discharge_ls = Math.max(2.0, Number(latestQbarLs.toFixed(2)));

    try {
      const r = await fetch(apiUrl("/api/suds/attenuation"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          area_ha,
          impermeable_fraction,
          allowable_discharge_ls,
          rainfall_100yr_6hr_mm,
          climate_change_pct,
          urban_creep_pct,
          interception_mm: 5.0,
        }),
      });
      const d = await r.json();
      if (d.status === "ok") {
        const a = d.attenuation_summary;
        const ic = d.interception_2025_defra;
        document.getElementById("outAttenVol").textContent = `${Math.round(a.recommended_attenuation_m3).toLocaleString()} m³`;
        document.getElementById("outAttenRange").textContent = `Range: ${Math.round(a.screening_range_m3[0])}–${Math.round(a.screening_range_m3[1])} m³ (Q=${allowable_discharge_ls} l/s)`;
        document.getElementById("outInterception").textContent = `${ic.interception_volume_m3.toFixed(1)} m³`;
        document.getElementById("outCritDur").textContent = `Crit dur: ${a.critical_duration_hr} hr`;
      }
    } catch {
      // ignore transient errors
    }
  }

  ["sudsArea", "sudsSaar", "sudsSoil", "sudsRegion", "sudsMethod", "sudsExtraT"].forEach((id) => {
    document.getElementById(id).addEventListener("input", recalcSuDS);
    document.getElementById(id).addEventListener("change", recalcSuDS);
  });
  document.getElementById("btnCalcAtten").addEventListener("click", recalcAttenuation);

  // --- Authentic US EPA SWMM 5.2.4 Simulator ---
  async function runSwmmSimulation() {
    const btn = document.getElementById("btnRunSwmm");
    const dlBtn = document.getElementById("btnDownloadInp");
    const note = document.getElementById("swmmNote");
    btn.disabled = true;
    btn.textContent = "Running SWMM 5.2…";
    note.textContent = "Running US EPA SWMM 5.2.4 dynamic hydraulic simulation…";

    const soilVal = parseFloat(document.getElementById("sudsSoil").value) || 0.47;
    const wrapMap = { "0.10": 1, "0.30": 2, "0.37": 3, "0.47": 4, "0.53": 5 };
    const soil_wrap_class = wrapMap[soilVal.toFixed(2)] || 4;
    const area_ha = Math.max(0.05, parseFloat(document.getElementById("sudsArea").value) || 2.0);
    const slope_pct = Math.max(0.1, parseFloat(document.getElementById("swmmSlope").value) || 2.0);
    const impervious_pct = Math.min(95, Math.max(5, parseFloat(document.getElementById("swmmImp").value) || 60));
    const allowable_discharge_ls = Math.max(2.0, Number(latestQbarLs.toFixed(2)));
    const storm_depth_mm = parseFloat(document.getElementById("attenRain").value) || 75;
    const storm_duration_hr = parseFloat(document.getElementById("swmmDur").value) || 6;
    const storm_profile = document.getElementById("swmmProfile").value || "summer_50";
    const climate_change_pct = parseFloat(document.getElementById("attenCc").value) || 40;
    const urban_creep_pct = parseFloat(document.getElementById("attenCreep").value) || 10;
    const lid_type = document.getElementById("swmmLid").value || "none";
    const lid_coverage_pct = lid_type === "none" ? 0 : (parseFloat(document.getElementById("swmmLidCov").value) || 25);
    const n_perv = latestLandCover?.swmm_defaults?.n_perv || 0.25;

    try {
      const r = await fetch(apiUrl("/api/swmm/run"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          area_ha, slope_pct, impervious_pct, soil_wrap_class,
          allowable_discharge_ls, storm_depth_mm, storm_duration_hr,
          storm_profile, climate_change_pct, urban_creep_pct,
          lid_type, lid_coverage_pct, n_perv,
        }),
      });
      const d = await r.json();
      if (d.status !== "ok") {
        note.textContent = `SWMM error: ${d.error || "failed"}`;
        return;
      }
      const s = d.summary;
      latestSwmmResult = d;
      latestSwmmInp = d.inp_text || "";
      dlBtn.disabled = !latestSwmmInp;
      document.getElementById("swmmPeaks").textContent = `${s.peak_inflow_ls.toFixed(1)} → ${s.peak_outflow_ls.toFixed(2)} L/s`;
      document.getElementById("swmmRed").textContent = `${s.peak_reduction_pct.toFixed(1)}% peak attenuation`;
      document.getElementById("swmmStorage").textContent = `${Math.round(s.max_storage_volume_m3).toLocaleString()} m³`;
      document.getElementById("swmmCont").textContent = `${s.max_storage_depth_m.toFixed(2)} m · ${s.storage_utilization_pct.toFixed(0)}% util · err ${s.routing_continuity_err_pct.toFixed(3)}%`;
      note.textContent = `EPA SWMM ${s.swmm_engine_version} · Rain ${s.total_rainfall_mm.toFixed(1)} mm · Runoff ${s.total_runoff_mm.toFixed(1)} mm · Infil ${s.total_infiltration_mm.toFixed(1)} mm · Flood ${s.flooding_volume_m3.toFixed(1)} m³.`;
      refreshQaAudit();

      const ctx = document.getElementById("swmmChart").getContext("2d");
      if (swmmChart) swmmChart.destroy();
      swmmChart = new Chart(ctx, {
        type: "line",
        data: {
          labels: d.timestamps_min.map((m) => `${(m / 60).toFixed(1)}h`),
          datasets: [
            {
              label: "Basin Inflow (L/s)",
              data: d.inflow_ls,
              borderColor: "#f59e0b",
              backgroundColor: "rgba(245, 158, 11, 0.14)",
              fill: true,
              borderWidth: 2,
              pointRadius: 0,
            },
            {
              label: "Attenuated Outflow (L/s)",
              data: d.outflow_ls,
              borderColor: "#22c55e",
              borderWidth: 2,
              pointRadius: 0,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { labels: { color: "#cbd5e1", font: { size: 10 } } } },
          scales: {
            x: { ticks: { color: "#93a6c8", maxTicksLimit: 8, font: { size: 10 } }, grid: { color: "rgba(255,255,255,0.05)" } },
            y: { ticks: { color: "#93a6c8", font: { size: 10 } }, grid: { color: "rgba(255,255,255,0.06)" } },
          },
        },
      });
    } catch (err) {
      note.textContent = `SWMM request failed: ${err.message}`;
    } finally {
      btn.disabled = false;
      btn.textContent = "Run SWMM 5.2";
    }
  }

  document.getElementById("btnRunSwmm").addEventListener("click", runSwmmSimulation);
  document.getElementById("btnDownloadInp").addEventListener("click", () => {
    if (!latestSwmmInp) return;
    const blob = new Blob([latestSwmmInp], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "uk_site_swmm5.inp";
    a.click();
  });

  // --- Gemma 4 Strictly Scoped Specialist Agents ---
  async function runGemmaAgent(agentId, message) {
    const btn = document.getElementById("btnSendAgent");
    const outCard = document.getElementById("agentOutputCard");
    const traceEl = document.getElementById("agentToolTrace");
    const ansEl = document.getElementById("agentAnswer");
    const titleEl = document.getElementById("agentRespTitle");
    const elapsedEl = document.getElementById("agentElapsedBadge");

    btn.disabled = true;
    btn.textContent = "Running Gemma 4 31B…";
    outCard.style.display = "block";
    titleEl.textContent = agentId === "feh_librarian" ? "FEH & EA Regulatory Librarian" : "UK SuDS & Site Screening Engineer";
    elapsedEl.textContent = "Thinking…";
    traceEl.innerHTML = `<div class="trace-item">Invoking local gemma4:31b with strict tool whitelist…</div>`;
    ansEl.textContent = "";

    const site_context = {
      lat: Number(activeLat.toFixed(5)),
      lon: Number(activeLon.toFixed(5)),
      site_area_ha: drawnAreaHa || parseFloat(document.getElementById("sudsArea").value) || 2.0,
      fsr_region: document.getElementById("sudsRegion").value,
      catchment: selectedCatchmentProps || latestCatchment?.catchment || null,
      lidar: latestLidar?.status === "ok" ? latestLidar : null,
      soil: latestSoil?.status === "ok" ? latestSoil : null,
      land_cover: latestLandCover?.status === "ok" ? latestLandCover : null,
      climate: latestClimate?.status === "ok" ? { saar_mm: latestClimate.saar_mm, pet_mm_yr: latestClimate.pet_mm_yr, uk_region: latestClimate.uk_region } : null,
    };

    try {
      const r = await fetch(apiUrl("/api/agent/chat"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agent_id: agentId, message, site_context }),
      });
      const data = await r.json();
      if (data.error) {
        traceEl.innerHTML = `<div class="trace-item blocked">Error: ${data.error}</div>`;
        return;
      }

      elapsedEl.textContent = `${data.elapsed_s ?? "?"}s · ${(data.tool_trace || []).length} tool call(s)`;
      traceEl.innerHTML = "";
      if (!data.tool_trace || !data.tool_trace.length) {
        traceEl.innerHTML = `<div class="trace-item">0 tool calls executed</div>`;
      } else {
        data.tool_trace.forEach((t) => {
          const div = document.createElement("div");
          div.className = "trace-item" + (t.blocked ? " blocked" : "");
          div.textContent = `${t.blocked ? "[BLOCKED] " : "[TOOL] "}${t.tool}(${JSON.stringify(t.args || {})}) — ${t.elapsed_ms ?? 0}ms`;
          traceEl.appendChild(div);
        });
      }
      ansEl.textContent = data.answer || "(Empty response)";
    } catch (err) {
      traceEl.innerHTML = `<div class="trace-item blocked">Request error: ${err.message}</div>`;
    } finally {
      btn.disabled = false;
      btn.textContent = "Ask Gemma 4 31B";
    }
  }

  document.getElementById("agentForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const agentId = document.getElementById("agentSelect").value;
    const msg = document.getElementById("agentInput").value.trim();
    if (!msg) return;
    runGemmaAgent(agentId, msg);
  });

  document.querySelectorAll(".qp-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById("agentSelect").value = btn.dataset.agent;
      document.getElementById("agentInput").value = btn.dataset.q;
      runGemmaAgent(btn.dataset.agent, btn.dataset.q);
    });
  });

  // --- FEH XML Client-Side Parser ---
  function handleFehXmlFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      const xml = new DOMParser().parseFromString(String(reader.result || ""), "application/xml");
      const tags = ["AREA", "SAAR", "BFIHOST19", "BFIHOST", "SPRHOST", "FARL", "PROPWET", "URBEXT2000", "URBEXT2015", "DPLBAR", "DPSBAR"];
      const out = document.getElementById("fehParsedOut");
      out.innerHTML = "";
      let found = 0;
      const xmlCds = {};
      tags.forEach((tag) => {
        const el = xml.getElementsByTagName(tag)[0] || xml.querySelector(tag.toLowerCase());
        if (el && el.textContent.trim()) {
          found++;
          const val = el.textContent.trim();
          const numVal = Number(val);
          if (!isNaN(numVal)) xmlCds[tag.toLowerCase()] = numVal;
          const div = document.createElement("div");
          div.className = "kv";
          div.innerHTML = `<span class="k">${tag}</span><strong>${val}</strong>`;
          out.appendChild(div);
          if (tag === "SAAR" && !isNaN(numVal)) document.getElementById("sudsSaar").value = Math.round(numVal);
          if (tag === "AREA" && !isNaN(numVal)) {
            document.getElementById("sudsArea").value = (numVal * 100).toFixed(2);
            const fehAreaEl = document.getElementById("fehAreaKm2");
            if (fehAreaEl) fehAreaEl.value = numVal.toFixed(2);
          }
        }
      });
      if (!found) {
        importedFehXmlCds = null;
        out.innerHTML = `<div class="kv" style="grid-column:1/-1"><span class="k">Notice</span><strong>No standard FEH descriptor tags found in ${file.name}</strong></div>`;
      } else {
        importedFehXmlCds = xmlCds;
        recalcSuDS();
        setStatus(`Imported ${found} FEH descriptors from ${file.name} (ready for SuDS & FEH 2025)`);
      }
    };
    reader.readAsText(file);
  }

  const fehDropZone = document.getElementById("fehDropZone");
  const fehFileInput = document.getElementById("fehFileInput");
  fehFileInput.addEventListener("change", (e) => { if (e.target.files[0]) handleFehXmlFile(e.target.files[0]); });
  fehDropZone.addEventListener("dragover", (e) => { e.preventDefault(); fehDropZone.classList.add("dragover"); });
  fehDropZone.addEventListener("dragleave", () => fehDropZone.classList.remove("dragover"));
  fehDropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    fehDropZone.classList.remove("dragover");
    if (e.dataTransfer.files[0]) handleFehXmlFile(e.dataTransfer.files[0]);
  });

  // --- Toolbar & Controls ---
  document.getElementById("basemapSelect").addEventListener("change", (e) => {
    map.removeLayer(activeBasemap);
    activeBasemap = basemaps[e.target.value].addTo(map);
  });

  document.getElementById("radiusSelect").addEventListener("change", () => setSiteLocation(activeLat, activeLon, false));
  document.getElementById("propFilter").addEventListener("change", () => setSiteLocation(activeLat, activeLon, false));
  document.getElementById("btnRefreshEa").addEventListener("click", () => setSiteLocation(activeLat, activeLon, false));
  document.getElementById("btnScanLidar")?.addEventListener("click", scanLidarProfile);
  measureSelect.addEventListener("change", () => loadMeasureReadings(measureSelect.value, measureSelect.selectedOptions[0]?.dataset.unit || ""));

  // --- Hidden-until-toggled EA Rivers & OSM Streams layers (instant from cached bundle) ---
  function renderCachedRiverLayer(kind, btn) {
    const isMain = kind === "main";
    const existing = isMain ? riversLayer : streamsLayer;
    if (existing) {
      map.removeLayer(existing);
      if (isMain) riversLayer = null; else streamsLayer = null;
      btn.classList.remove("active");
      return;
    }
    const rData = latestCatchmentBundle?.rivers;
    const gj = isMain ? rData?.main_rivers_geojson : rData?.waterways_geojson;
    if (!gj || !gj.features?.length) {
      setStatus(`No cached ${isMain ? "EA Main Rivers" : "OSM Streams"} yet — click a catchment first`);
      return;
    }
    const lyr = L.geoJSON(gj, {
      style: isMain
        ? { color: "#0ea5e9", weight: 2.6, opacity: 0.92 }
        : { color: "#38bdf8", weight: 1.4, opacity: 0.72, dashArray: "3,3" },
      onEachFeature: (feat, l) => {
        const name = feat.properties?.name || feat.properties?.waterway || (isMain ? "EA Main River" : "Watercourse");
        l.bindTooltip(`<strong>${name}</strong>`, { sticky: true });
      },
    }).addTo(map);
    if (isMain) riversLayer = lyr; else streamsLayer = lyr;
    btn.classList.add("active");
  }
  document.getElementById("btnToggleRivers")?.addEventListener("click", (e) => renderCachedRiverLayer("main", e.currentTarget));
  document.getElementById("btnToggleStreams")?.addEventListener("click", (e) => renderCachedRiverLayer("osm", e.currentTarget));

  // --- One-Click Catchment Pre-Fetch Bundle + Hover-Reveal Popovers ---
  function setReadinessPills(stateMap) {
    const strip = document.getElementById("catchmentReadinessStrip");
    if (!strip) return;
    strip.style.display = "flex";
    strip.querySelectorAll(".r-pill").forEach((pill) => {
      const k = pill.dataset.r;
      const val = stateMap[k];
      pill.classList.remove("loading", "ready", "warn");
      if (val === "loading") pill.classList.add("loading");
      else if (val === true) pill.classList.add("ready");
      else if (val === false) pill.classList.add("warn");
    });
  }

  function populateBundlePopovers(bundle) {
    if (!bundle || bundle.status !== "ok") return;
    latestCatchmentBundle = bundle;

    // Update readiness pills
    if (bundle.readiness) setReadinessPills(bundle.readiness);

    // 1. Predominant Land Use + 6-Class Hover Breakdown
    const lcScs = bundle.landcover_scs || {};
    const lcSite = bundle.landcover_site || {};
    const pcts = lcScs.landuse_pcts || {};
    const pred = bundle.predominant_landuse;
    if (pred) {
      document.getElementById("lcClassReadout").textContent = `${pred.label} (${pred.pct}%)`;
    } else if (lcSite.site_classification) {
      document.getElementById("lcClassReadout").textContent = lcSite.site_classification;
    }
    if (lcSite.existing_impervious_pct != null) {
      document.getElementById("lcImpReadout").textContent = `${lcSite.existing_impervious_pct}%`;
      const swmmImp = document.getElementById("swmmImp");
      if (swmmImp) swmmImp.value = String(Math.min(95, Math.max(5, Math.round(lcSite.existing_impervious_pct))));
    }
    const lcLabels = [
      ["woodland", "Woodland", "#22c55e"],
      ["arable", "Arable", "#eab308"],
      ["grassland", "Grassland", "#84cc16"],
      ["heath_peat", "Heath/Peat", "#a855f7"],
      ["suburban", "Suburban", "#fb923c"],
      ["urban_roads", "Urban/Roads", "#f43f5e"],
    ];
    const lcPop = document.getElementById("lcHoverPopover");
    if (lcPop && Object.keys(pcts).length) {
      lcPop.innerHTML = `<div class="pop-title">6-Class UK Land Use (Hover View)</div>` +
        lcLabels.map(([k, lbl, col]) => {
          const v = Number(pcts[k] ?? pcts[`${k}_pct`] ?? 0);
          return `<div class="lc-bar-row"><span>${lbl}</span><div class="lc-bar-track"><div class="lc-bar-fill" style="width:${Math.min(100, v)}%;background:${col};"></div></div><strong>${v.toFixed(1)}%</strong></div>`;
        }).join("") +
        (lcSite.existing_impervious_pct != null ? `<div class="pop-row" style="margin-top:4px;"><span>Site Impervious (OSM/S2)</span><strong>${lcSite.existing_impervious_pct}%</strong></div>` : "");
    }

    // 2. Soil Hover Popover
    const soil = bundle.soil || {};
    if (soil.status === "ok" || soil.soil_texture) {
      latestSoil = soil;
      document.getElementById("soilTexReadout").textContent = soil.soil_texture || soil.parent_material || "UKSO Loaded";
      document.getElementById("soilWrapReadout").textContent = soil.indicative_wrap_class ? `Type ${soil.indicative_wrap_class} (HSG ${lcScs.hsg || "—"})` : "—";
      const sp = document.getElementById("soilHoverPopover");
      if (sp) {
        sp.innerHTML = `<div class="pop-title">BGS UKSO Soil &amp; Infiltration</div>` +
          `<div class="pop-row"><span>Texture</span><strong>${soil.soil_texture || "—"}</strong></div>` +
          `<div class="pop-row"><span>Depth</span><strong>${soil.soil_depth || "—"}</strong></div>` +
          `<div class="pop-row"><span>Parent Material</span><strong>${soil.parent_material || "—"}</strong></div>` +
          `<div class="pop-row"><span>WRAP / HSG</span><strong>Class ${soil.indicative_wrap_class || "—"} / HSG ${lcScs.hsg || "—"}</strong></div>` +
          (soil.bgs_permeability ? `<div class="pop-row"><span>Permeability</span><strong>${soil.bgs_permeability}</strong></div>` : "");
      }
    }

    // 3. Rivers + Kirpich Tc / Bransby-Williams / SCS Lag / ReFH1 Tp Hover Popover
    const rv = bundle.rivers || {};
    const bh = bundle.base_hydrology || {};
    const tcKirpVal = bh.tc_kirpich_min ?? bh.kirpich_tc_min;
    const tcKirpHr = bh.tc_kirpich_hr ?? bh.kirpich_tc_hr;
    const tLagVal = bh.t_lag_scs_min ?? bh.scs_lag_min;
    const tLagHr = bh.t_lag_scs_hr ?? bh.scs_lag_hr;
    const bwTcVal = bh.tc_bransby_williams_min ?? bh.bransby_williams_tc_min;
    const tpVal = bh.tp_refh1_hr ?? bh.indicative_refh_tp_hr;
    const durVal = bh.critical_storm_duration_hr ?? bh.recommended_storm_dur_hr;
    const tcKirp = tcKirpVal != null ? `${tcKirpVal} min` : "—";
    const tLag = tLagVal != null ? `${tLagVal} min` : "—";
    const riverLagEl = document.getElementById("riverLagReadout");
    if (riverLagEl) {
      riverLagEl.textContent = `${Number(rv.total_watercourse_km || 0).toFixed(1)} km · Tc ${tcKirp}`;
    }
    const rp = document.getElementById("riverHoverPopover");
    if (rp) {
      rp.innerHTML = `<div class="pop-title">Watercourses, Kirpich Tc &amp; SCS Lag</div>` +
        `<div class="pop-row"><span>EA Main Rivers</span><strong>${Number(rv.main_river_length_km || 0).toFixed(2)} km (${rv.main_river_count || 0})</strong></div>` +
        `<div class="pop-row"><span>OSM Streams/Ditches</span><strong>${Number(rv.osm_waterway_length_km || 0).toFixed(2)} km (${rv.osm_waterway_count || 0})</strong></div>` +
        `<div class="pop-row"><span>Drainage Density</span><strong>${Number(rv.drainage_density_km_per_km2 || 0).toFixed(2)} km/km²</strong></div>` +
        `<div class="pop-row"><span>Longest Flow Path (L)</span><strong>${Number(rv.longest_flow_path_km || 0).toFixed(2)} km</strong></div>` +
        `<div class="pop-row"><span>Kirpich Tc</span><strong>${tcKirp} (${tcKirpHr ?? "—"} hr)</strong></div>` +
        `<div class="pop-row"><span>Bransby-Williams Tc</span><strong>${bwTcVal ?? "—"} min</strong></div>` +
        `<div class="pop-row"><span>SCS Lag (0.6·Tc)</span><strong>${tLag} (${tLagHr ?? "—"} hr)</strong></div>` +
        `<div class="pop-row"><span>ReFH1 Tp / Crit Dur</span><strong>${tpVal ?? "—"} hr / ${durVal ?? "—"} hr</strong></div>`;
    }

    // 4. Buffered Cropped LiDAR Hover Popover + Card
    const ld = bundle.lidar || {};
    if (ld.elev_mean_m != null) {
      latestLidar = ld;
      const sumEl = document.getElementById("lidarHoverSummary");
      if (sumEl) sumEl.textContent = `${ld.elev_mean_m} m · ${ld.slope_mean_pct}%`;
      document.getElementById("lidarElev").textContent = `${ld.elev_min_m} / ${ld.elev_mean_m} / ${ld.elev_max_m} m`;
      document.getElementById("lidarSlope").textContent = `${ld.relief_m} m / ${ld.slope_mean_pct}%`;
      document.getElementById("lidarAspect").textContent = ld.dominant_aspect_compass || "—";
      document.getElementById("lidarOsgb").textContent = ld.osgb_easting ? `${Math.round(ld.osgb_easting)}, ${Math.round(ld.osgb_northing)}` : "—";
      const badge = document.getElementById("lidarAutoBadge");
      if (badge) {
        badge.textContent = `${ld.effective_res_m || 1} m · +${ld.buffer_m || 300} m Buffer`;
        badge.className = "badge-ok";
      }
      const lp = document.getElementById("lidarHoverPopover");
      if (lp) {
        const hyp = ld.hypsometry_m || {};
        lp.innerHTML = `<div class="pop-title">Cropped Defra LiDAR DTM</div>` +
          `<div class="pop-row"><span>Resolution / Buffer</span><strong>${ld.effective_res_m || 1} m / +${ld.buffer_m || 300} m</strong></div>` +
          `<div class="pop-row"><span>Min / Mean / Max</span><strong>${ld.elev_min_m} / ${ld.elev_mean_m} / ${ld.elev_max_m} m</strong></div>` +
          `<div class="pop-row"><span>Hypsometry (p10/50/90)</span><strong>${hyp.p10 ?? "—"} / ${hyp.p50 ?? "—"} / ${hyp.p90 ?? "—"} m</strong></div>` +
          `<div class="pop-row"><span>Slope Mean / Med / Max</span><strong>${ld.slope_mean_pct}% / ${ld.slope_median_pct ?? "—"}% / ${ld.slope_max_pct ?? "—"}%</strong></div>` +
          `<div class="pop-row"><span>Aspect</span><strong>${ld.dominant_aspect_compass || "—"}</strong></div>`;
      }
      const swmmSlope = document.getElementById("swmmSlope");
      if (swmmSlope && ld.slope_mean_pct > 0) swmmSlope.value = String(Math.min(30, Math.max(0.2, ld.slope_mean_pct)));
    }

    // 5. Auto-sync climate & SCS baseline
    if (bundle.climate?.saar_mm) {
      latestClimate = bundle.climate;
      document.getElementById("sudsSaar").value = String(Math.round(bundle.climate.saar_mm));
      document.getElementById("climateSaarReadout").textContent = `${Math.round(bundle.climate.saar_mm)} / ${Math.round(bundle.climate.pet_mm_yr || 0)} mm`;
    }
    if (Object.keys(pcts).length && typeof scsBaselinePcts !== "undefined") {
      Object.keys(pcts).forEach((k) => {
        const shortK = k.replace("_pct", "");
        if (shortK in scsBaselinePcts) scsBaselinePcts[shortK] = Number(pcts[k]);
      });
    }

    // Refresh any currently-on river/stream layers for the new catchment
    const btnR = document.getElementById("btnToggleRivers");
    const btnS = document.getElementById("btnToggleStreams");
    if (riversLayer) { map.removeLayer(riversLayer); riversLayer = null; if (btnR) renderCachedRiverLayer("main", btnR); }
    if (streamsLayer) { map.removeLayer(streamsLayer); streamsLayer = null; if (btnS) renderCachedRiverLayer("osm", btnS); }

    recalcSuDS();
    setStatus(`Bundle ready (${bundle.elapsed_s}s${bundle.cached ? " cached" : ""}) — rivers, LiDAR, soil, land use & Tc/Lag loaded`);
  }

  async function fetchCatchmentBundle(lat, lon, feat = null, props = null) {
    setReadinessPills({ rivers: "loading", lidar: "loading", soil: "loading", landcover: "loading", climate: "loading", donors: "loading", hydrology: "loading" });
    try {
      const r = await fetch(apiUrl("/api/catchment/bundle"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lat,
          lon,
          catchment_id: props?.id || null,
          catchment_name: props?.name || null,
          catchment_geojson: feat || null,
          area_km2: props?.area_km2 || null,
          buffer_m: 300,
        }),
      });
      const bundle = await r.json();
      populateBundlePopovers(bundle);
    } catch (err) {
      setStatus(`Bundle pre-fetch error: ${err.message}`);
    }
  }

  btnExportSeriesCsv.addEventListener("click", () => {
    if (!activeSeries.length) return;
    const rows = ["dateTime,value", ...activeSeries.map((d) => `${d.date_time},${d.value}`)];
    const blob = new Blob([rows.join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${(activeStation?.notation || "ea_station").replace(/[^a-zA-Z0-9_-]/g, "_")}_readings.csv`;
    a.click();
  });

  // Postcode lookup
  document.getElementById("postcodeForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const q = document.getElementById("postcodeInput").value.trim();
    if (!q) return;
    setStatus(`Looking up ${q}…`);
    try {
      const r = await fetch(apiUrl(`/api/postcode?q=${encodeURIComponent(q)}`));
      const data = await r.json();
      if (data.status === "ok") {
        clearSelectedCatchment(false);
        map.setView([data.lat, data.lon], 11);
        setStatus(`Jumped to ${data.postcode} (${data.admin_district || ""}) — double-click a catchment to download data`);
      } else {
        setStatus(`Postcode not found: ${q}`);
      }
    } catch {
      setStatus("Postcode lookup failed");
    }
  });

  // EA 1m LiDAR DTM Hillshade WMS Toggle
  document.getElementById("btnToggleLidarHill").addEventListener("click", (e) => {
    const btn = e.currentTarget;
    if (lidarHillLayer) {
      map.removeLayer(lidarHillLayer);
      lidarHillLayer = null;
      btn.classList.remove("active");
    } else {
      lidarHillLayer = L.tileLayer.wms("https://environment.data.gov.uk/spatialdata/lidar-composite-digital-terrain-model-dtm-1m/wms", {
        layers: "Lidar_Composite_Hillshade_DTM_1m",
        format: "image/png",
        transparent: true,
        opacity: 0.7,
        attribution: "&copy; Environment Agency 1m LiDAR DTM",
      }).addTo(map);
      btn.classList.add("active");
    }
  });

  // EA 1m LiDAR DTM Elevation WMS Toggle
  document.getElementById("btnToggleLidarElev").addEventListener("click", (e) => {
    const btn = e.currentTarget;
    if (lidarElevLayer) {
      map.removeLayer(lidarElevLayer);
      lidarElevLayer = null;
      btn.classList.remove("active");
    } else {
      lidarElevLayer = L.tileLayer.wms("https://environment.data.gov.uk/spatialdata/lidar-composite-digital-terrain-model-dtm-1m/wms", {
        layers: "Lidar_Composite_Elevation_DTM_1m",
        format: "image/png",
        transparent: true,
        opacity: 0.6,
        attribution: "&copy; Environment Agency 1m LiDAR DTM",
      }).addTo(map);
      btn.classList.add("active");
    }
  });

  // Whole-UK BGS UKSO Soil Texture WMS Toggle
  document.getElementById("btnToggleSoil").addEventListener("click", (e) => {
    const btn = e.currentTarget;
    if (soilLayer) {
      map.removeLayer(soilLayer);
      soilLayer = null;
      btn.classList.remove("active");
    } else {
      soilLayer = L.tileLayer.wms("https://map.bgs.ac.uk/arcgis/services/UKSO/UKSO_BGS/MapServer/WMSServer", {
        layers: "Parent.Material.Soil.texture.simple",
        format: "image/png",
        transparent: true,
        opacity: 0.55,
        attribution: "&copy; BGS UK Soil Observatory (UKSO)",
      }).addTo(map);
      btn.classList.add("active");
    }
  });

  // EA Flood Zones WMS Toggle
  document.getElementById("btnToggleFz").addEventListener("click", (e) => {
    const btn = e.currentTarget;
    if (fzLayer) {
      map.removeLayer(fzLayer);
      fzLayer = null;
      btn.classList.remove("active");
    } else {
      fzLayer = L.tileLayer.wms("https://environment.data.gov.uk/spatialdata/flood-map-for-planning-rivers-and-sea-flood-zone-3/wms", {
        layers: "Flood_Map_for_Planning_Rivers_and_Sea_Flood_Zone_3",
        format: "image/png",
        transparent: true,
        opacity: 0.45,
        attribution: "&copy; Environment Agency",
      }).addTo(map);
      btn.classList.add("active");
    }
  });

  // --- Continuous Multi-Level EA WFD Catchments Mosaic & Click-to-Select Cascade ---
  const CATCHMENT_STYLES = {
    water_body: { color: "#1e1b2e", weight: 1.1, fillColor: "#f43f5e", fillOpacity: 0.38 },
    operational: { color: "#0f172a", weight: 1.5, fillColor: "#0ea5e9", fillOpacity: 0.28 },
    management: { color: "#1e293b", weight: 2.0, fillColor: "#f59e0b", fillOpacity: 0.24 },
    rbd: { color: "#1e293b", weight: 2.5, fillColor: "#a855f7", fillOpacity: 0.2 },
  };
  const SELECTED_STYLE = { color: "#f43f5e", weight: 3.0, fillColor: "#f43f5e", fillOpacity: 0.14 };

  const catchmentMosaicGroup = L.layerGroup().addTo(map);
  const selectedCatchmentGroup = L.layerGroup().addTo(map);

  function cancelPendingCatchmentLoads() {
    clearTimeout(catchmentLoadTimer);
    catchmentLoadTimer = null;
    catchmentLoadSeq++;
    if (catchmentAbortController) {
      try { catchmentAbortController.abort(); } catch {}
      catchmentAbortController = null;
    }
  }

  function clearSelectedCatchment(reloadMosaic = true) {
    cancelPendingCatchmentLoads();
    selectedCatchmentGroup.clearLayers();
    selectedCatchmentLayer = null;
    selectedCatchmentProps = null;
    selectedCatchmentFeature = null;
    if (reloadMosaic) hasSelectedSite = false;
    const banner = document.getElementById("selectedCatchmentBanner");
    banner.style.display = "none";
    banner.innerHTML = "";
    if (reloadMosaic) {
      setStatus("Double-click any catchment / water body on the map to isolate & download");
      loadCatchmentsLayer();
    }
  }

  async function loadCatchmentsLayer() {
    cancelPendingCatchmentLoads();
    catchmentMosaicGroup.clearLayers();
    wfdLayer = null;

    // Never draw the full mosaic while a single catchment is isolated
    if (selectedCatchmentLayer) return;

    const level = document.getElementById("catchmentLevelSelect").value;
    if (level === "off") {
      setStatus("Catchment layer hidden");
      return;
    }

    const zoom = map.getZoom();
    if (level === "water_body" && zoom < 8) {
      setStatus("Zoom in (≥ 8) for Water Body Mosaic, or switch to Management Catchments (92)");
      return;
    }

    const seq = ++catchmentLoadSeq;
    const controller = new AbortController();
    catchmentAbortController = controller;

    const b = map.getBounds();
    const bbox = `${b.getSouth().toFixed(3)},${b.getWest().toFixed(3)},${b.getNorth().toFixed(3)},${b.getEast().toFixed(3)}`;
    setStatus(`Loading continuous EA ${level.replace("_", " ")} catchments…`);

    try {
      const qs = new URLSearchParams({ level });
      if (level === "water_body" || level === "operational") qs.set("bbox", bbox);
      const r = await fetch(apiUrl(`/api/ea/catchments-layer?${qs.toString()}`), { signal: controller.signal });
      const gj = await r.json();

      // Abort if superseded by another move, dropdown change, or user isolating a catchment
      if (seq !== catchmentLoadSeq || selectedCatchmentLayer) return;

      if (gj.status !== "ok" || !gj.features?.length) {
        setStatus(`No EA ${level} polygons in view (EA covers England)`);
        return;
      }

      const baseStyle = CATCHMENT_STYLES[level] || CATCHMENT_STYLES.water_body;
      catchmentMosaicGroup.clearLayers();
      wfdLayer = L.geoJSON(gj, {
        style: () => baseStyle,
        onEachFeature: (feat, layer) => {
          const p = feat.properties || {};
          const areaStr = p.area_km2 ? `${p.area_km2} km² (${p.area_ha} ha)` : "";
          layer.bindTooltip(
            `<strong>${p.name}</strong><br>${p.category || level}${areaStr ? " · " + areaStr : ""}` +
            (p.management_catchment ? `<br>Mgmt: ${p.management_catchment}` : "") +
            `<br><em>Double-click to isolate &amp; download catchment data</em>`,
            { sticky: true }
          );

          layer.on("mouseover", () => {
            layer.setStyle({ weight: baseStyle.weight + 1.2, fillOpacity: Math.min(0.65, baseStyle.fillOpacity + 0.18) });
          });
          layer.on("mouseout", () => {
            layer.setStyle(baseStyle);
          });
          layer.on("dblclick", async (ev) => {
            if (drawingSite) return;
            L.DomEvent.stopPropagation(ev);
            L.DomEvent.preventDefault(ev);
            hasSelectedSite = true;

            // Cancel any pending/in-flight mosaic fetches and wipe ALL other catchments
            cancelPendingCatchmentLoads();
            catchmentMosaicGroup.clearLayers();
            wfdLayer = null;

            selectedCatchmentGroup.clearLayers();
            selectedCatchmentLayer = L.geoJSON(feat, {
              style: () => SELECTED_STYLE,
              interactive: false,
            }).addTo(selectedCatchmentGroup);
            if (selectedCatchmentLayer.bringToBack) selectedCatchmentLayer.bringToBack();

            selectedCatchmentProps = p;
            selectedCatchmentFeature = feat;
            const banner = document.getElementById("selectedCatchmentBanner");
            banner.style.display = "block";
            banner.innerHTML =
              `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">` +
              `<div><strong>Selected: ${p.name}</strong> (${p.id || p.level})` +
              (p.area_km2 ? ` · <strong>${p.area_km2} km² (${p.area_ha} ha)</strong>` : "") +
              (p.management_catchment ? `<br>Management: ${p.management_catchment} · RBD: ${p.river_basin_district || "—"}` : `<br>RBD: ${p.river_basin_district || "—"}`) +
              `</div>` +
              `<div style="display:flex;flex-direction:column;gap:4px;flex-shrink:0;">` +
              `<button id="btnZoomCatchment" class="btn btn-secondary btn-xs">Zoom</button>` +
              `<button id="btnShowAllCatchments" class="btn btn-accent btn-xs">Show All</button>` +
              `</div></div>`;

            document.getElementById("btnZoomCatchment").addEventListener("click", () => {
              if (selectedCatchmentLayer) map.fitBounds(selectedCatchmentLayer.getBounds(), { padding: [30, 30] });
            });
            document.getElementById("btnShowAllCatchments").addEventListener("click", () => {
              clearSelectedCatchment(true);
            });

            if (p.area_ha && p.area_ha > 0) {
              drawnAreaReadout.textContent = `${p.area_ha} ha (${p.area_km2} km² — catchment)`;
              document.getElementById("sudsArea").value = String(Math.min(5000, p.area_ha));
              const fehAreaEl = document.getElementById("fehAreaKm2");
              if (fehAreaEl && p.area_km2 > 0) fehAreaEl.value = Number(p.area_km2).toFixed(2);
              recalcSuDS();
            }

            const clickLat = ev.latlng.lat;
            const clickLon = ev.latlng.lng;
            setStatus(`Isolated "${p.name}" — auto-fetching rivers, cropped LiDAR, soils, land use & Tc/Lag…`);
            setSiteLocation(clickLat, clickLon, false);
            fetchCatchmentBundle(clickLat, clickLon, feat, p);
          });
        },
      }).addTo(catchmentMosaicGroup);
      if (wfdLayer.bringToBack) wfdLayer.bringToBack();
      setStatus(`Loaded ${gj.count} continuous EA ${level.replace("_", " ")} catchments${gj.truncated ? " (zoom in for more)" : ""}`);
    } catch (err) {
      if (err && err.name === "AbortError") return;
      setStatus(`Catchments load failed: ${err.message}`);
    }
  }

  document.getElementById("catchmentLevelSelect").addEventListener("change", () => {
    clearSelectedCatchment(false);
    loadCatchmentsLayer();
  });
  map.on("moveend", () => {
    // Do not reload other catchments while a single catchment is isolated on screen
    if (selectedCatchmentLayer) return;
    const level = document.getElementById("catchmentLevelSelect").value;
    if (level === "water_body" || level === "operational") {
      clearTimeout(catchmentLoadTimer);
      catchmentLoadTimer = setTimeout(loadCatchmentsLayer, 400);
    }
  });

  // --- Pattern C: Instant Deterministic QA Auditor + On-Demand RAG Explainer ---
  function buildCurrentStateForQa() {
    const areaHa = parseFloat(document.getElementById("sudsArea").value) || 2.0;
    const soilVal = parseFloat(document.getElementById("sudsSoil").value) || 0.47;
    const wrapMap = { "0.10": 1, "0.30": 2, "0.37": 3, "0.47": 4, "0.53": 5 };
    return {
      area_ha: areaHa,
      existing_impervious_pct: latestLandCover?.existing_impervious_pct ?? 0,
      impervious_pct: parseFloat(document.getElementById("swmmImp").value) || 60,
      q1_ls: latestQbarLs * 0.85,
      wrap_class: wrapMap[soilVal.toFixed(2)] || 4,
      climate_change_pct: parseFloat(document.getElementById("attenCc").value) || 40,
      routing_continuity_err_pct: latestSwmmResult?.summary?.routing_continuity_err_pct ?? 0,
      storage_utilization_pct: latestSwmmResult?.summary?.storage_utilization_pct ?? 0,
    };
  }

  async function refreshQaAudit() {
    const banner = document.getElementById("qaBanner");
    const mode = activeTab === "swmm" ? "swmm" : activeTab === "scs" ? "scs" : "suds";
    if (activeTab === "ea" || activeTab === "agents") {
      banner.style.display = "none";
      return;
    }
    try {
      const r = await fetch(apiUrl("/api/qa/audit"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toggle_mode: mode, state: buildCurrentStateForQa() }),
      });
      const d = await r.json();
      const flags = [...(d.hard_blocks || []), ...(d.warnings || []), ...(d.info || [])];
      if (!flags.length) {
        banner.style.display = "none";
        return;
      }
      banner.style.display = "flex";
      banner.innerHTML = "";
      flags.slice(0, 4).forEach((f) => {
        const row = document.createElement("div");
        row.className = `qa-flag ${f.severity || "info"}`;
        row.innerHTML = `<span><strong>${f.title}:</strong> ${f.message}</span><button class="btn btn-secondary btn-xs">Explain</button>`;
        row.querySelector("button").addEventListener("click", async (ev) => {
          const b = ev.currentTarget;
          b.disabled = true;
          b.textContent = "RAG…";
          const er = await fetch(apiUrl("/api/qa/explain"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ flag_code: f.code, flag_message: f.message, toggle_mode: mode }),
          });
          const ed = await er.json();
          b.textContent = "Cited";
          document.querySelector('[data-tab="agents"]').click();
          const outCard = document.getElementById("agentOutputCard");
          outCard.style.display = "block";
          document.getElementById("agentRespTitle").textContent = `QA Explanation: ${f.title}`;
          document.getElementById("agentElapsedBadge").textContent = `${(ed.citations || []).length} citations`;
          document.getElementById("agentToolTrace").innerHTML = `<div class="trace-item">[RAG] Explained ${f.code} from 50-doc UK library</div>`;
          document.getElementById("agentAnswer").textContent = ed.explanation || JSON.stringify(ed);
        });
        banner.appendChild(row);
      });
    } catch {
      banner.style.display = "none";
    }
  }

  // --- Tab 4: SCS-CN Weighted-Q & 6 Locked-100% Land-Use Sliders ---
  const SCS_CATS = [
    { key: "woodland_pct", label: "Woodland / Trees" },
    { key: "arable_pct", label: "Arable / Crops" },
    { key: "grassland_pct", label: "Grassland" },
    { key: "heath_peat_pct", label: "Heath / Peat" },
    { key: "suburban_pct", label: "Suburban" },
    { key: "urban_roads_pct", label: "Urban / Roads" },
  ];
  let scsBaselinePcts = { woodland_pct: 15, arable_pct: 45, grassland_pct: 25, heath_peat_pct: 0, suburban_pct: 10, urban_roads_pct: 5 };
  let scsScenarioPcts = { ...scsBaselinePcts };
  const scsLocks = { woodland_pct: false, arable_pct: false, grassland_pct: false, heath_peat_pct: false, suburban_pct: false, urban_roads_pct: true };

  function renderScsSliders() {
    const wrap = document.getElementById("scsSliders");
    wrap.innerHTML = "";
    let total = 0;
    SCS_CATS.forEach((c) => {
      const val = Number((scsScenarioPcts[c.key] || 0).toFixed(1));
      total += val;
      const row = document.createElement("div");
      row.className = "scs-row";
      row.innerHTML = `
        <span>${c.label}</span>
        <input type="range" min="0" max="100" step="1" value="${Math.round(val)}" data-key="${c.key}" ${scsLocks[c.key] ? "disabled" : ""} />
        <strong>${val.toFixed(0)}%</strong>
        <input type="checkbox" title="Lock category" data-lock="${c.key}" ${scsLocks[c.key] ? "checked" : ""} />
      `;
      row.querySelector('input[type="checkbox"]').addEventListener("change", (e) => {
        scsLocks[c.key] = e.target.checked;
        renderScsSliders();
      });
      row.querySelector('input[type="range"]').addEventListener("input", (e) => {
        const newVal = parseFloat(e.target.value);
        const lockedSum = SCS_CATS.filter((x) => x.key !== c.key && scsLocks[x.key]).reduce((a, x) => a + (scsScenarioPcts[x.key] || 0), 0);
        const maxAllowed = Math.max(0, 100 - lockedSum);
        const clamped = Math.min(maxAllowed, newVal);
        const others = SCS_CATS.filter((x) => x.key !== c.key && !scsLocks[x.key]);
        const remainingTarget = Math.max(0, 100 - lockedSum - clamped);
        const othersSum = others.reduce((a, x) => a + (scsScenarioPcts[x.key] || 0), 0);
        scsScenarioPcts[c.key] = clamped;
        if (others.length) {
          others.forEach((x) => {
            scsScenarioPcts[x.key] = othersSum > 0 ? (scsScenarioPcts[x.key] / othersSum) * remainingTarget : remainingTarget / others.length;
          });
        }
        renderScsSliders();
        runScsCompare();
      });
      wrap.appendChild(row);
    });
    document.getElementById("scsTotalPct").value = `${total.toFixed(1)}%`;
  }

  async function loadScsSentinelBaseline() {
    setStatus("Sampling Sentinel-2 10 m land cover for SCS-CN…");
    try {
      const r = await fetch(apiUrl(`/api/scs/landcover?lat=${activeLat.toFixed(5)}&lon=${activeLon.toFixed(5)}&radius_m=1000`));
      const d = await r.json();
      if (d.status === "ok" && d.landuse_pcts) {
        scsBaselinePcts = { ...d.landuse_pcts };
        scsScenarioPcts = { ...d.landuse_pcts };
        if (d.hsg) document.getElementById("scsHsg").value = d.hsg;
        renderScsSliders();
        await runScsCompare();
        setStatus(`Loaded Sentinel-2 SCS baseline (${d.hsg})`);
      }
    } catch (err) {
      setStatus(`SCS land cover failed: ${err.message}`);
    }
  }

  async function runScsCompare() {
    const area_ha = Math.max(1, parseFloat(document.getElementById("sudsArea").value) || 100);
    const rainfall_mm = parseFloat(document.getElementById("scsRain").value) || 75;
    const hsg = document.getElementById("scsHsg").value || "D";
    const amc = document.getElementById("scsAmc").value || "II";
    const slope_pct = parseFloat(document.getElementById("swmmSlope").value) || 2.0;
    try {
      const r = await fetch(apiUrl("/api/scs/compare"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ area_ha, rainfall_mm, baseline_pcts: scsBaselinePcts, scenario_pcts: scsScenarioPcts, hsg, amc, slope_pct, storm_duration_hr: 6.0 }),
      });
      const d = await r.json();
      if (d.status !== "ok") return;
      const b = d.baseline;
      const s = d.scenario;
      const bq = b.runoff?.weighted_q_mm ?? 0;
      const sq = s.runoff?.weighted_q_mm ?? 0;
      const bp = b.unit_hydrograph?.peak_discharge_ls ?? 0;
      const sp = s.unit_hydrograph?.peak_discharge_ls ?? 0;
      document.getElementById("scsQDelta").textContent = `${bq.toFixed(1)} → ${sq.toFixed(1)} mm`;
      document.getElementById("scsVolDelta").textContent = `${d.delta_volume_m3 >= 0 ? "+" : ""}${Math.round(d.delta_volume_m3).toLocaleString()} m³ (${d.delta_runoff_pct >= 0 ? "+" : ""}${d.delta_runoff_pct.toFixed(1)}%)`;
      document.getElementById("scsPeakDelta").textContent = `${d.delta_peak_pct >= 0 ? "+" : ""}${d.delta_peak_pct.toFixed(1)}%`;
      document.getElementById("scsNaiveNote").textContent = `${Math.round(bp)} → ${Math.round(sp)} L/s`;

      const ch = d.comparison_hydrograph || {};
      const ctx = document.getElementById("scsChart").getContext("2d");
      if (scsChart) scsChart.destroy();
      scsChart = new Chart(ctx, {
        type: "line",
        data: {
          labels: (ch.timestamps_hr || []).map((t) => `${Number(t).toFixed(1)}h`),
          datasets: [
            { label: "Baseline (L/s)", data: ch.baseline_discharge_ls || [], borderColor: "#f59e0b", borderWidth: 2, pointRadius: 0 },
            { label: "Scenario (L/s)", data: ch.scenario_discharge_ls || [], borderColor: "#22c55e", backgroundColor: "rgba(34,197,94,0.15)", fill: true, borderWidth: 2, pointRadius: 0 },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { labels: { color: "#cbd5e1", font: { size: 10 } } } },
          scales: {
            x: { ticks: { color: "#93a6c8", maxTicksLimit: 8, font: { size: 10 } }, grid: { color: "rgba(255,255,255,0.05)" } },
            y: { ticks: { color: "#93a6c8", font: { size: 10 } }, grid: { color: "rgba(255,255,255,0.06)" } },
          },
        },
      });
    } catch {
      // ignore transient
    }
  }

  document.getElementById("btnScsRefreshLc").addEventListener("click", loadScsSentinelBaseline);
  document.getElementById("btnScsPlus60Trees").addEventListener("click", () => {
    const locked = scsLocks.urban_roads_pct ? (scsScenarioPcts.urban_roads_pct || 0) : 0;
    const targetWood = Math.min(100 - locked, (scsBaselinePcts.woodland_pct || 0) + 60);
    const rem = Math.max(0, 100 - locked - targetWood);
    const others = SCS_CATS.filter((c) => c.key !== "woodland_pct" && !(c.key === "urban_roads_pct" && scsLocks.urban_roads_pct));
    const oSum = others.reduce((a, c) => a + (scsBaselinePcts[c.key] || 0), 0);
    scsScenarioPcts = { ...scsBaselinePcts, woodland_pct: targetWood };
    others.forEach((c) => {
      scsScenarioPcts[c.key] = oSum > 0 ? ((scsBaselinePcts[c.key] || 0) / oSum) * rem : rem / others.length;
    });
    renderScsSliders();
    runScsCompare();
  });
  ["scsRain", "scsHsg", "scsAmc"].forEach((id) => {
    document.getElementById(id).addEventListener("change", runScsCompare);
    document.getElementById(id).addEventListener("input", runScsCompare);
  });

  // --- Pattern B: Multi-Run Scenario Explorer & Pattern D Audit Drafter ---
  function buildExplorerBaseParams() {
    const soilVal = parseFloat(document.getElementById("sudsSoil").value) || 0.47;
    const wrapMap = { "0.10": 1, "0.30": 2, "0.37": 3, "0.47": 4, "0.53": 5 };
    return {
      area_ha: Math.max(0.1, parseFloat(document.getElementById("sudsArea").value) || 2.0),
      slope_pct: parseFloat(document.getElementById("swmmSlope").value) || 2.0,
      impervious_pct: parseFloat(document.getElementById("swmmImp").value) || 60,
      impermeable_fraction: (parseFloat(document.getElementById("swmmImp").value) || 60) / 100,
      soil_wrap_class: wrapMap[soilVal.toFixed(2)] || 4,
      allowable_discharge_ls: Math.max(2.0, Number(latestQbarLs.toFixed(2))),
      storm_depth_mm: parseFloat(document.getElementById("attenRain").value) || 75,
      rainfall_100yr_6hr_mm: parseFloat(document.getElementById("attenRain").value) || 75,
      rainfall_mm: parseFloat(document.getElementById("scsRain").value) || 75,
      climate_change_pct: parseFloat(document.getElementById("attenCc").value) || 40,
      urban_creep_pct: parseFloat(document.getElementById("attenCreep").value) || 10,
      hsg: document.getElementById("scsHsg").value || "D",
      amc: document.getElementById("scsAmc").value || "II",
      baseline_pcts: scsBaselinePcts,
    };
  }

  function renderExplorerResult(d) {
    latestExplorerResult = d;
    const out = document.getElementById("explorerOutput");
    out.style.display = "block";
    const banner = document.getElementById("explorerWinnerBanner");
    const applyBtn = document.getElementById("btnApplyWinner");
    const takeEl = document.getElementById("explorerTakeaway");

    if (d.status === "refused") {
      banner.textContent = "Refused (Out of Scope)";
      applyBtn.style.display = "none";
      document.getElementById("explorerTableWrap").innerHTML = "";
      takeEl.style.display = "block";
      takeEl.textContent = d.message || d.takeaway || "Request outside UK hydrology scope.";
      return;
    }

    const winLabel = d.winner?.winner_label || d.winner_label || "Complete";
    banner.textContent = `Winner / Critical: ${winLabel}`;
    applyBtn.style.display = (d.winner?.winner_params || d.winner_params) ? "inline-block" : "none";

    const rows = d.table || d.comparison_table || [];
    if (rows.length) {
      const cols = Object.keys(rows[0]).slice(0, 5);
      let html = `<table class="cmp-table"><thead><tr>${cols.map((c) => `<th>${c.replace(/_/g, " ")}</th>`).join("")}</tr></thead><tbody>`;
      rows.forEach((r) => {
        const isWin = r.label === winLabel;
        html += `<tr class="${isWin ? "winner-row" : ""}">${cols.map((c) => `<td>${r[c] ?? "—"}</td>`).join("")}</tr>`;
      });
      html += "</tbody></table>";
      document.getElementById("explorerTableWrap").innerHTML = html;
    }

    const cs = d.chart || d.chart_series || {};
    const labels = cs.labels || cs.timestamps_min?.map((m) => `${(m / 60).toFixed(1)}h`) || rows.map((r) => r.label);
    const palette = ["#f59e0b", "#22c55e", "#38bdf8", "#a855f7", "#f43f5e", "#14b8a6"];
    let datasets = [];
    if (Array.isArray(cs.datasets) && cs.datasets.length) {
      datasets = cs.datasets.map((ds, i) => ({
        label: ds.label,
        data: ds.data,
        borderColor: palette[i % palette.length],
        backgroundColor: palette[i % palette.length] + "33",
        borderWidth: 2,
        pointRadius: 0,
      }));
    } else if (rows.length) {
      const numCol = Object.keys(rows[0]).find((k) => k !== "label" && typeof rows[0][k] === "number");
      if (numCol) {
        datasets = [{ label: numCol, data: rows.map((r) => r[numCol]), backgroundColor: rows.map((_, i) => palette[i % palette.length]) }];
      }
    }

    const ctx = document.getElementById("explorerChart").getContext("2d");
    if (explorerChart) explorerChart.destroy();
    explorerChart = new Chart(ctx, {
      type: Array.isArray(cs.datasets) && cs.datasets.length ? "line" : "bar",
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: "#cbd5e1", font: { size: 9.5 } } } },
        scales: {
          x: { ticks: { color: "#93a6c8", maxTicksLimit: 7, font: { size: 9.5 } }, grid: { color: "rgba(255,255,255,0.05)" } },
          y: { ticks: { color: "#93a6c8", font: { size: 9.5 } }, grid: { color: "rgba(255,255,255,0.06)" } },
        },
      },
    });

    if (d.takeaway) {
      takeEl.style.display = "block";
      takeEl.textContent = d.takeaway;
    } else {
      takeEl.style.display = "none";
    }
  }

  document.querySelectorAll(".preset-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const pid = btn.dataset.preset;
      setStatus(`Running multi-run sweep: ${pid}…`);
      const r = await fetch(apiUrl("/api/scenario/preset"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preset_id: pid, base_params: buildExplorerBaseParams() }),
      });
      const d = await r.json();
      renderExplorerResult(d);
      setStatus(`Preset sweep complete: ${pid}`);
    });
  });

  document.getElementById("explorerForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const q = document.getElementById("explorerInput").value.trim();
    const mode = document.getElementById("explorerModeSelect").value;
    if (!q) return;
    const btn = document.getElementById("btnRunExplorer");
    btn.disabled = true;
    btn.textContent = "Running…";
    setStatus("Gemma 4 planning & running multi-scenario simulations…");
    try {
      const r = await fetch(apiUrl("/api/scenario/explore"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toggle_mode: mode, user_question: q, base_params: buildExplorerBaseParams() }),
      });
      renderExplorerResult(await r.json());
      setStatus("Scenario Explorer complete");
    } finally {
      btn.disabled = false;
      btn.textContent = "Explore";
    }
  });

  document.getElementById("btnApplyWinner").addEventListener("click", () => {
    const wp = latestExplorerResult?.winner?.winner_params || latestExplorerResult?.winner_params;
    if (!wp) return;
    if (wp.lid_type) document.getElementById("swmmLid").value = wp.lid_type;
    if (wp.lid_coverage_pct != null) document.getElementById("swmmLidCov").value = String(wp.lid_coverage_pct);
    if (wp.storm_duration_hr != null) document.getElementById("swmmDur").value = String(wp.storm_duration_hr);
    if (wp.storm_profile) document.getElementById("swmmProfile").value = wp.storm_profile;
    if (latestExplorerResult?.winner?.winner_inp_text) {
      latestSwmmInp = latestExplorerResult.winner.winner_inp_text;
      document.getElementById("btnDownloadInp").disabled = false;
    }
    setStatus("Applied winning scenario parameters to SWMM 5.2!");
  });

  document.getElementById("btnDraftAudit").addEventListener("click", async () => {
    const btn = document.getElementById("btnDraftAudit");
    btn.disabled = true;
    btn.textContent = "Drafting…";
    try {
      const r = await fetch(apiUrl("/api/qa/audit-note"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          toggle_mode: document.getElementById("explorerModeSelect").value || "swmm",
          session_state: {
            lat: activeLat, lon: activeLon,
            catchment: selectedCatchmentProps || latestCatchment?.catchment,
            soil: latestSoil, lidar: latestLidar, climate: latestClimate ? { saar_mm: latestClimate.saar_mm, pet_mm_yr: latestClimate.pet_mm_yr } : null,
            swmm_summary: latestSwmmResult?.summary,
            explorer_winner: latestExplorerResult?.winner?.winner_label,
          },
        }),
      });
      const d = await r.json();
      const outCard = document.getElementById("agentOutputCard");
      outCard.style.display = "block";
      document.getElementById("agentRespTitle").textContent = "Draft UK Hydrology Calculation Record (Pattern D)";
      document.getElementById("agentElapsedBadge").textContent = `${(d.citations || []).length} RAG citations`;
      document.getElementById("agentToolTrace").innerHTML = `<div class="trace-item">[AUDIT DRAFTER] Grounded strictly in verified session JSON + 50-doc RAG</div>`;
      document.getElementById("agentAnswer").textContent = d.audit_note_markdown || d.note || JSON.stringify(d);
    } finally {
      btn.disabled = false;
      btn.textContent = "Draft Audit Note";
    }
  });

  // --- Toggle 5: FEH 2025 Statistical & Open ReFH1 Hydrograph Reconciliation ---
  async function runFeh2025Analysis() {
    const btn = document.getElementById("btnRunFeh");
    const qaBadge = document.getElementById("fehQaBadge");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Computing…";
    }
    const areaKm2 = parseFloat(document.getElementById("fehAreaKm2")?.value) || 45.0;
    const rp = parseInt(document.getElementById("fehReturnPeriod")?.value || "100", 10);
    const season = document.getElementById("fehSeason")?.value || "winter";
    const ccPct = parseFloat(document.getElementById("fehCcPct")?.value) || 40.0;

    setStatus(`Running FEH 2025 (800-yr pool + 8-donor GLS) & ReFH1 (+${ccPct}% CC)…`);
    try {
      const r = await fetch(apiUrl("/api/feh/run"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lat: activeLat,
          lon: activeLon,
          area_km2: areaKm2,
          custom_cds: importedFehXmlCds || null,
          target_return_period: rp,
          climate_change_pct: ccPct,
          season,
          use_donor: true,
        }),
      });
      const d = await r.json();
      if (d.error) {
        document.getElementById("fehNote").textContent = `FEH error: ${d.error}`;
        return;
      }
      latestFehResult = d;

      const qa = d.quality_assurance || {};
      const feh = d.feh_statistical || {};
      const refh = d.refh_reconciliation || {};
      const qmed = feh.qmed || {};
      const pool = feh.pooling_group || {};
      const recon = refh.reconciliation || {};
      const hyd = refh.hydrograph || {};

      if (qaBadge) {
        qaBadge.textContent = qa.badge || "Screening Complete";
        qaBadge.className = qa.verified ? "badge-ok" : "badge-info";
      }
      const srcBadge = document.getElementById("fehSourceBadge");
      if (srcBadge) {
        const src = feh.descriptors_source || "open_screening";
        srcBadge.textContent = src === "custom_cds" ? "Imported FEH .xml" : "Master CD Screening";
      }

      document.getElementById("fehQmedOut").textContent =
        `${Number(qmed.qmed_cds_urban_m3s || qmed.qmed_cds_rural_m3s || 0).toFixed(2)} → ${Number(qmed.qmed_final_m3s || 0).toFixed(2)} m³/s`;
      const nd = feh.donor_transfer?.nearest_donor;
      document.getElementById("fehDonorSub").textContent = nd
        ? `Nearest donor: ${nd.station_id} (${nd.distance_km} km)`
        : "No donor applied";

      document.getElementById("fehPoolOut").textContent = `${pool.n_sites || 0} sites / ${pool.total_station_years || 0} yrs`;
      document.getElementById("fehLmomSub").textContent =
        `L-CV ${Number(pool.pooled_lcv_urbanized || 0).toFixed(3)} · L-skew ${Number(pool.pooled_lskew || 0).toFixed(3)}`;

      const gevT = (feh.ffc_gev_m3s || {})[String(rp)] ?? (feh.ffc_gev_m3s || {})[rp];
      document.getElementById("fehPeakPresentOut").textContent = `${Number(recon.reconciled_present_peak_m3s || 0).toFixed(2)} m³/s`;
      document.getElementById("fehGevSub").textContent = gevT != null ? `GEV Q${rp}: ${Number(gevT).toFixed(2)} m³/s` : `T=${rp} yr`;

      document.getElementById("fehPeakFutureOut").textContent = `${Number(recon.reconciled_future_peak_m3s || 0).toFixed(2)} m³/s`;
      const volMm3 = Number(recon.future_volume_m3 || 0) / 1e6;
      document.getElementById("fehVolSub").textContent = `Vol: ${volMm3.toFixed(2)} Mm³ (scale ${recon.scaling_factor}×)`;

      const ffcGl = feh.ffc_gl_m3s || {};
      const ffcGev = feh.ffc_gev_m3s || {};
      const gfGl = feh.growth_factors_gl || {};
      const rps = Object.keys(ffcGl).map(Number).sort((a, b) => a - b);
      document.getElementById("fehFfcTableWrap").innerHTML =
        `<table class="cmp-table"><thead><tr><th>Return Period</th><th>GL Growth</th><th>GL Peak (m³/s)</th><th>GEV Peak (m³/s)</th><th>+${ccPct}% Future GL</th></tr></thead><tbody>` +
        rps.map((t) => {
          const gl = Number(ffcGl[String(t)] ?? ffcGl[t] ?? 0);
          const gev = Number(ffcGev[String(t)] ?? ffcGev[t] ?? 0);
          const gf = Number(gfGl[String(t)] ?? gfGl[t] ?? 0);
          const fut = gl * (1 + ccPct / 100);
          const cls = t === rp ? ' class="winner-row"' : "";
          return `<tr${cls}><td>1 in ${t} yr</td><td>${gf.toFixed(2)}×</td><td>${gl.toFixed(2)}</td><td>${gev.toFixed(2)}</td><td>${fut.toFixed(2)}</td></tr>`;
        }).join("") +
        `</tbody></table>`;

      const donors = feh.donor_transfer?.donors || [];
      document.getElementById("fehPoolCountBadge").textContent = `${donors.length} Donors · ${pool.n_sites || 0} Pooled`;
      document.getElementById("fehDonorsTableWrap").innerHTML =
        `<table class="cmp-table"><thead><tr><th>Station</th><th>Name</th><th>Dist (km)</th><th>QMED Obs</th><th>Ratio</th><th>GLS α</th></tr></thead><tbody>` +
        donors.slice(0, 6).map((dn) =>
          `<tr><td>${dn.station_id}</td><td>${dn.name}</td><td>${dn.distance_km}</td><td>${dn.qmed_obs_m3s}</td><td>${dn.adjustment_ratio}</td><td>${dn.alpha_weight}</td></tr>`
        ).join("") +
        `</tbody></table>`;

      const ts = (hyd.timestamps_hr || []).map((t) => `${Number(t).toFixed(1)}h`);
      if (fehChart) fehChart.destroy();
      fehChart = new Chart(document.getElementById("fehChart"), {
        type: "line",
        data: {
          labels: ts,
          datasets: [
            {
              label: `Future +${ccPct}% CC Q${rp} (m³/s)`,
              data: hyd.reconciled_future_m3s || [],
              borderColor: "#f43f5e",
              backgroundColor: "rgba(244,63,94,0.12)",
              fill: true,
              tension: 0.25,
              pointRadius: 0,
            },
            {
              label: `Present Reconciled Q${rp} (m³/s)`,
              data: hyd.reconciled_present_m3s || [],
              borderColor: "#38bdf8",
              backgroundColor: "rgba(56,189,248,0.14)",
              fill: true,
              tension: 0.25,
              pointRadius: 0,
            },
            {
              label: "Unscaled ReFH1 (m³/s)",
              data: hyd.unscaled_total_m3s || [],
              borderColor: "#94a3b8",
              borderDash: [4, 4],
              fill: false,
              tension: 0.25,
              pointRadius: 0,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { labels: { color: "#cbd5e1", font: { size: 10 } } } },
          scales: {
            x: { ticks: { color: "#93a6c8", maxTicksLimit: 8, font: { size: 9.5 } }, grid: { color: "rgba(255,255,255,0.05)" } },
            y: { ticks: { color: "#93a6c8", font: { size: 9.5 } }, title: { display: true, text: "Flow (m³/s)", color: "#93a6c8" }, grid: { color: "rgba(255,255,255,0.06)" } },
          },
        },
      });

      const p = refh.parameters || {};
      document.getElementById("fehNote").textContent =
        `ReFH1 Tp=${p.tp_hr} hr, D=${p.duration_final_hr} hr, Design Rain=${p.design_rainfall_depth_mm} mm (${p.runoff_percentage}% runoff), Reconciled to FEH 2025 GL Q${rp} (${recon.scaling_factor}×). ${qa.badge || ""}`;
      setStatus(`FEH 2025 complete: QMED ${Number(qmed.qmed_final_m3s || 0).toFixed(2)} m³/s, Q${rp} ${Number(recon.reconciled_present_peak_m3s || 0).toFixed(2)} → ${Number(recon.reconciled_future_peak_m3s || 0).toFixed(2)} m³/s`);
    } catch (err) {
      document.getElementById("fehNote").textContent = `FEH request failed: ${err.message}`;
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Run FEH 2025";
      }
    }
  }

  const btnRunFeh = document.getElementById("btnRunFeh");
  if (btnRunFeh) btnRunFeh.addEventListener("click", runFeh2025Analysis);

  // --- Toggle 6: UK HYMOD 5-Parameter Conceptual Model & Auto-Calibrator ---
  function readHymodSliders() {
    return {
      cmax: parseFloat(document.getElementById("hyCmax")?.value || "220"),
      bexp: parseFloat(document.getElementById("hyBexp")?.value || "0.45"),
      alpha: parseFloat(document.getElementById("hyAlpha")?.value || "0.60"),
      rs: parseFloat(document.getElementById("hyRs")?.value || "0.040"),
      rq: parseFloat(document.getElementById("hyRq")?.value || "0.60"),
    };
  }

  function syncHymodSliders(p) {
    if (!p) return;
    const setPair = (id, valId, v, dec) => {
      const el = document.getElementById(id);
      const out = document.getElementById(valId);
      if (el && v != null) el.value = String(v);
      if (out && v != null) out.textContent = Number(v).toFixed(dec);
    };
    setPair("hyCmax", "hyCmaxVal", p.cmax, 0);
    setPair("hyBexp", "hyBexpVal", p.bexp, 2);
    setPair("hyAlpha", "hyAlphaVal", p.alpha, 2);
    setPair("hyRs", "hyRsVal", p.rs, 3);
    setPair("hyRq", "hyRqVal", p.rq, 2);
  }

  ["hyCmax", "hyBexp", "hyAlpha", "hyRs", "hyRq"].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener("input", () => {
      const dec = id === "hyCmax" ? 0 : id === "hyRs" ? 3 : 2;
      const out = document.getElementById(`${id}Val`);
      if (out) out.textContent = Number(el.value).toFixed(dec);
    });
    el.addEventListener("change", () => runHymod(false));
  });

  function renderHymodResult(d) {
    if (!d || d.error) {
      document.getElementById("hymodNote").textContent = `HYMOD error: ${d?.error || "Unknown error"}`;
      return;
    }
    latestHymodResult = d;
    syncHymodSliders(d.params);

    const b = d.basin || {};
    const m = d.metrics || {};
    const sc = d.scenario || null;
    const cal = d.calibration || null;

    const basinBadge = document.getElementById("hymodBasinBadge");
    if (basinBadge) {
      basinBadge.textContent = `${b.gauge_id} · ${b.distance_km} km`;
      basinBadge.className = (m.nse != null && m.nse >= 0.65) ? "badge-ok" : "badge-info";
    }
    const winBadge = document.getElementById("hymodWindowBadge");
    if (winBadge && b.eval_start && b.eval_end) {
      winBadge.textContent = `${b.eval_start} → ${b.eval_end}`;
    }

    document.getElementById("hyFitOut").textContent =
      m.nse != null ? `NSE ${m.nse.toFixed(2)} / KGE ${Number(m.kge || 0).toFixed(2)}` : "Ungauged";
    document.getElementById("hyFitSub").textContent = cal?.calibrated
      ? `Prior NSE ${cal.prior_nse} → ${cal.calibrated_nse} (${cal.elapsed_s}s)`
      : `PBIAS ${m.pbias_pct ?? "—"}% · r=${m.r_pearson ?? "—"}`;

    if (sc) {
      const pkDelta = sc.deltas?.peak_flow_delta_pct;
      document.getElementById("hyPeakOut").textContent =
        `${m.peak_flow_m3s.toFixed(2)} → ${sc.metrics.peak_flow_m3s.toFixed(2)}`;
      document.getElementById("hyPeakSub").textContent =
        `Scenario Peak Δ: ${pkDelta >= 0 ? "+" : ""}${pkDelta}%`;
    } else {
      document.getElementById("hyPeakOut").textContent = `${Number(m.peak_flow_m3s || 0).toFixed(2)} m³/s`;
      document.getElementById("hyPeakSub").textContent =
        m.obs_peak_m3s != null ? `Observed peak: ${m.obs_peak_m3s.toFixed(2)} m³/s` : `${b.target_area_km2} km²`;
    }

    const q95 = m.fdc_m3s?.Q95 ?? 0;
    document.getElementById("hyMeanOut").textContent = `${Number(m.mean_flow_m3s || 0).toFixed(2)} / ${Number(q95).toFixed(2)}`;
    document.getElementById("hyQ95Sub").textContent = sc
      ? `Scenario Mean Δ: ${sc.deltas.mean_flow_delta_pct >= 0 ? "+" : ""}${sc.deltas.mean_flow_delta_pct}%`
      : `Obs mean: ${m.obs_mean_m3s != null ? m.obs_mean_m3s.toFixed(2) + " m³/s" : "—"}`;

    document.getElementById("hyRatioOut").textContent = `${(Number(m.runoff_ratio || 0) * 100).toFixed(0)}% / ${(Number(m.simulated_bfi || 0) * 100).toFixed(0)}%`;
    document.getElementById("hyBfiSub").textContent = b.bfi_observed != null ? `Observed BFI: ${(b.bfi_observed * 100).toFixed(0)}%` : "Slow-flow share";

    // Flow Duration Curve Table
    const fdcKeys = ["Q5", "Q10", "Q50", "Q70", "Q95"];
    const obsFdc = m.obs_fdc_m3s || {};
    const simFdc = m.fdc_m3s || {};
    const scFdc = sc?.metrics?.fdc_m3s || null;
    document.getElementById("hymodFdcWrap").innerHTML =
      `<table class="cmp-table"><thead><tr><th>Exceedance</th><th>Observed (m³/s)</th><th>HYMOD Base</th>${scFdc ? "<th>Scenario</th>" : ""}</tr></thead><tbody>` +
      fdcKeys.map((k) =>
        `<tr><td>${k}</td><td>${obsFdc[k] != null ? Number(obsFdc[k]).toFixed(2) : "—"}</td><td>${Number(simFdc[k] || 0).toFixed(2)}</td>${scFdc ? `<td>${Number(scFdc[k] || 0).toFixed(2)}</td>` : ""}</tr>`
      ).join("") +
      `</tbody></table>`;

    // Multi-year daily hydrograph Chart
    const ser = d.series || {};
    const datasets = [
      {
        label: `Observed (${b.gauge_id})`,
        data: ser.obs_m3s || [],
        borderColor: "#94a3b8",
        borderWidth: 1.5,
        fill: false,
        pointRadius: 0,
        tension: 0.15,
      },
      {
        label: "HYMOD Simulated (m³/s)",
        data: ser.sim_m3s || [],
        borderColor: "#38bdf8",
        backgroundColor: "rgba(56,189,248,0.12)",
        borderWidth: 1.8,
        fill: true,
        pointRadius: 0,
        tension: 0.15,
      },
      {
        label: "HYMOD Slow Baseflow",
        data: ser.slow_m3s || [],
        borderColor: "#22c55e",
        borderDash: [4, 3],
        borderWidth: 1.2,
        fill: false,
        pointRadius: 0,
        tension: 0.15,
      },
    ];
    if (ser.scenario_m3s) {
      datasets.unshift({
        label: "Perturbed Scenario (m³/s)",
        data: ser.scenario_m3s,
        borderColor: "#f43f5e",
        borderWidth: 1.7,
        fill: false,
        pointRadius: 0,
        tension: 0.15,
      });
    }

    if (hymodChart) hymodChart.destroy();
    hymodChart = new Chart(document.getElementById("hymodChart"), {
      type: "line",
      data: { labels: ser.dates || [], datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: "#cbd5e1", font: { size: 9.5 } } } },
        scales: {
          x: { ticks: { color: "#93a6c8", maxTicksLimit: 7, font: { size: 9.5 } }, grid: { color: "rgba(255,255,255,0.05)" } },
          y: { ticks: { color: "#93a6c8", font: { size: 9.5 } }, title: { display: true, text: "Discharge (m³/s)", color: "#93a6c8" }, grid: { color: "rgba(255,255,255,0.06)" } },
        },
      },
    });

    document.getElementById("hymodNote").textContent =
      `Gauge ${b.gauge_id} (${b.gauge_name}, ${b.distance_km} km, ${b.gauge_area_km2} km²). ` +
      `Params: Cmax=${d.params.cmax}, b=${d.params.bexp}, α=${d.params.alpha}, Rs=${d.params.rs}, Rq=${d.params.rq}.`;
    setStatus(`HYMOD ${cal?.calibrated ? "calibrated" : "simulated"} on ${b.gauge_name}: NSE=${m.nse}, KGE=${m.kge}`);
  }

  async function runHymod(autoCalibrate = false) {
    const btnCal = document.getElementById("btnHymodCalibrate");
    const btnRun = document.getElementById("btnHymodRun");
    if (btnCal) btnCal.disabled = true;
    if (btnRun) btnRun.disabled = true;

    const soilVal = parseFloat(document.getElementById("sudsSoil")?.value || "0.47");
    const wrapMap = { "0.10": 1, "0.30": 2, "0.37": 3, "0.47": 4, "0.53": 5 };
    const wrapClass = wrapMap[soilVal.toFixed(2)] || 4;
    const payload = {
      lat: activeLat,
      lon: activeLon,
      wrap_class: wrapClass,
      impervious_pct: latestLandCover?.existing_impervious_pct ?? 10.0,
      woodland_pct: scsBaselinePcts?.woodland ?? 15.0,
      rain_scale_pct: parseFloat(document.getElementById("hyRainScale")?.value || "0") || 0,
      temp_shift_c: parseFloat(document.getElementById("hyTempShift")?.value || "0") || 0,
      woodland_delta_pct: parseFloat(document.getElementById("hyWoodDelta")?.value || "0") || 0,
      urban_delta_pct: parseFloat(document.getElementById("hyUrbanDelta")?.value || "0") || 0,
    };
    if (!autoCalibrate && latestHymodResult) {
      payload.params = readHymodSliders();
    }

    setStatus(autoCalibrate ? "Auto-calibrating UK HYMOD (NSE/KGE) on nearest CAMELS-GB gauge…" : "Running UK HYMOD conceptual simulation…");
    try {
      const endpoint = apiUrl(autoCalibrate ? "/api/hymod/calibrate" : "/api/hymod/run");
      const r = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      renderHymodResult(await r.json());
    } catch (err) {
      document.getElementById("hymodNote").textContent = `HYMOD request failed: ${err.message}`;
    } finally {
      if (btnCal) btnCal.disabled = false;
      if (btnRun) btnRun.disabled = false;
    }
  }

  document.getElementById("btnHymodCalibrate")?.addEventListener("click", () => runHymod(true));
  document.getElementById("btnHymodRun")?.addEventListener("click", () => runHymod(false));
  document.getElementById("btnHyPresetBase")?.addEventListener("click", () => {
    document.getElementById("hyRainScale").value = "0";
    document.getElementById("hyTempShift").value = "0";
    document.getElementById("hyWoodDelta").value = "0";
    document.getElementById("hyUrbanDelta").value = "0";
    runHymod(false);
  });
  document.getElementById("btnHyPreset2070")?.addEventListener("click", () => {
    document.getElementById("hyRainScale").value = "20";
    document.getElementById("hyTempShift").value = "3.0";
    document.getElementById("hyWoodDelta").value = "0";
    document.getElementById("hyUrbanDelta").value = "0";
    runHymod(false);
  });
  document.getElementById("btnHyPresetNfm")?.addEventListener("click", () => {
    document.getElementById("hyRainScale").value = "0";
    document.getElementById("hyTempShift").value = "0";
    document.getElementById("hyWoodDelta").value = "40";
    document.getElementById("hyUrbanDelta").value = "0";
    runHymod(false);
  });
  document.getElementById("btnHyPresetUrban")?.addEventListener("click", () => {
    document.getElementById("hyRainScale").value = "0";
    document.getElementById("hyTempShift").value = "0";
    document.getElementById("hyWoodDelta").value = "0";
    document.getElementById("hyUrbanDelta").value = "25";
    runHymod(false);
  });

  // --- Toggle 7: UK Catchment LSTM (ONNX Runtime) & HYMOD Benchmark ---
  function renderLstmResult(d) {
    if (!d || d.error) {
      document.getElementById("lstmNote").textContent = `LSTM error: ${d?.error || "Unknown error"}`;
      return;
    }
    latestLstmResult = d;
    const mod = d.model || {};
    const b = d.basin || {};
    const m = d.metrics || {};
    const sc = d.scenario || null;
    const bm = d.hymod_benchmark || null;

    const modBadge = document.getElementById("lstmModelBadge");
    if (modBadge) {
      modBadge.textContent = `${mod.n_basins || "?"} GB Basins · ${mod.inference_ms || "—"} ms`;
      modBadge.className = (mod.n_basins >= 600) ? "badge-ok" : "badge-info";
    }
    const basBadge = document.getElementById("lstmBasinBadge");
    if (basBadge) {
      basBadge.textContent = `${b.gauge_id} · ${b.distance_km} km`;
    }

    const fullNse = b.full_test_metrics?.NSE;
    document.getElementById("lstmFitOut").textContent =
      m.nse != null ? `NSE ${m.nse.toFixed(2)} / KGE ${Number(m.kge || 0).toFixed(2)}` : "Ungauged";
    document.getElementById("lstmFitSub").textContent =
      fullNse != null ? `7-yr Test NSE ${fullNse} · GB med ${mod.gb_median_nse}` : `GB med NSE ${mod.gb_median_nse}`;

    if (sc) {
      const pkDelta = sc.deltas?.peak_flow_delta_pct;
      document.getElementById("lstmPeakOut").textContent =
        `${m.peak_flow_m3s.toFixed(2)} → ${sc.metrics.peak_flow_m3s.toFixed(2)}`;
      document.getElementById("lstmPeakSub").textContent =
        `Scenario Peak Δ: ${pkDelta >= 0 ? "+" : ""}${pkDelta}%`;
    } else {
      document.getElementById("lstmPeakOut").textContent = `${Number(m.peak_flow_m3s || 0).toFixed(2)} m³/s`;
      document.getElementById("lstmPeakSub").textContent =
        m.obs_peak_m3s != null ? `Observed peak: ${m.obs_peak_m3s.toFixed(2)} m³/s` : `${b.area_km2} km²`;
    }

    const q95 = m.fdc_m3s?.Q95 ?? 0;
    document.getElementById("lstmMeanOut").textContent = `${Number(m.mean_flow_m3s || 0).toFixed(2)} / ${Number(q95).toFixed(2)}`;
    document.getElementById("lstmQ95Sub").textContent = sc
      ? `Scenario Mean Δ: ${sc.deltas.mean_flow_delta_pct >= 0 ? "+" : ""}${sc.deltas.mean_flow_delta_pct}%`
      : `Obs mean: ${m.obs_mean_m3s != null ? m.obs_mean_m3s.toFixed(2) + " m³/s" : "—"}`;

    if (bm && !bm.error) {
      document.getElementById("lstmBenchOut").textContent = `${bm.winner} (${bm.lstm_nse ?? "—"} vs ${bm.hymod_nse ?? "—"})`;
      document.getElementById("lstmBenchSub").textContent =
        `KGE: LSTM ${bm.lstm_kge ?? "—"} vs HYMOD ${bm.hymod_kge ?? "—"}`;
    } else {
      document.getElementById("lstmBenchOut").textContent = "—";
      document.getElementById("lstmBenchSub").textContent = 'Click "vs HYMOD" to benchmark';
    }

    // FDC Table
    const fdcKeys = ["Q5", "Q10", "Q50", "Q70", "Q95"];
    const obsFdc = m.obs_fdc_m3s || {};
    const simFdc = m.fdc_m3s || {};
    const scFdc = sc?.metrics?.fdc_m3s || null;
    document.getElementById("lstmFdcWrap").innerHTML =
      `<table class="cmp-table"><thead><tr><th>Exceedance</th><th>Observed (m³/s)</th><th>LSTM Base</th>${scFdc ? "<th>LSTM Scenario</th>" : ""}</tr></thead><tbody>` +
      fdcKeys.map((k) =>
        `<tr><td>${k}</td><td>${obsFdc[k] != null ? Number(obsFdc[k]).toFixed(2) : "—"}</td><td>${Number(simFdc[k] || 0).toFixed(2)}</td>${scFdc ? `<td>${Number(scFdc[k] || 0).toFixed(2)}</td>` : ""}</tr>`
      ).join("") +
      `</tbody></table>`;

    // Hydrograph Chart
    const ser = d.series || {};
    const datasets = [
      {
        label: `Observed (${b.gauge_id})`,
        data: ser.obs_m3s || [],
        borderColor: "#94a3b8",
        borderWidth: 1.5,
        fill: false,
        pointRadius: 0,
        tension: 0.15,
      },
      {
        label: "LSTM Baseline (m³/s)",
        data: ser.lstm_base_m3s || [],
        borderColor: "#a855f7",
        backgroundColor: "rgba(168,85,247,0.12)",
        borderWidth: 1.8,
        fill: true,
        pointRadius: 0,
        tension: 0.15,
      },
    ];
    if (ser.lstm_scenario_m3s) {
      datasets.unshift({
        label: "LSTM Scenario (m³/s)",
        data: ser.lstm_scenario_m3s,
        borderColor: "#f43f5e",
        borderWidth: 1.7,
        fill: false,
        pointRadius: 0,
        tension: 0.15,
      });
    }
    if (ser.hymod_m3s) {
      datasets.push({
        label: "HYMOD Calibrated (m³/s)",
        data: ser.hymod_m3s,
        borderColor: "#38bdf8",
        borderDash: [4, 3],
        borderWidth: 1.4,
        fill: false,
        pointRadius: 0,
        tension: 0.15,
      });
    }

    if (lstmChart) lstmChart.destroy();
    lstmChart = new Chart(document.getElementById("lstmChart"), {
      type: "line",
      data: { labels: ser.dates || [], datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: "#cbd5e1", font: { size: 9.5 } } } },
        scales: {
          x: { ticks: { color: "#93a6c8", maxTicksLimit: 7, font: { size: 9.5 } }, grid: { color: "rgba(255,255,255,0.05)" } },
          y: { ticks: { color: "#93a6c8", font: { size: 9.5 } }, title: { display: true, text: "Discharge (m³/s)", color: "#93a6c8" }, grid: { color: "rgba(255,255,255,0.06)" } },
        },
      },
    });

    document.getElementById("lstmNote").textContent =
      `Gauge ${b.gauge_id} (${b.gauge_name}, ${b.distance_km} km, ${b.area_km2} km², 2022 Urban ${b.urban_perc_2022}%, Wood ${b.woodland_perc_2022}%). Model: ${mod.n_basins} basins (${mod.epoch}).`;
    setStatus(`UK LSTM complete on ${b.gauge_name}: NSE=${m.nse}, KGE=${m.kge} (${mod.inference_ms} ms)`);
  }

  async function runLstm(compareHymod = false) {
    const btnR = document.getElementById("btnLstmRun");
    const btnB = document.getElementById("btnLstmBenchmark");
    if (btnR) btnR.disabled = true;
    if (btnB) btnB.disabled = true;
    setStatus(compareHymod ? "Running UK LSTM (ONNX) + HYMOD head-to-head benchmark…" : "Running UK Catchment LSTM (ONNX)…");
    try {
      const r = await fetch(apiUrl("/api/lstm/run"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lat: activeLat,
          lon: activeLon,
          rain_scale_pct: parseFloat(document.getElementById("lstmRainScale")?.value || "0") || 0,
          temp_shift_c: parseFloat(document.getElementById("lstmTempShift")?.value || "0") || 0,
          urban_shift_pct: parseFloat(document.getElementById("lstmUrbanShift")?.value || "0") || 0,
          woodland_shift_pct: parseFloat(document.getElementById("lstmWoodShift")?.value || "0") || 0,
          compare_with_hymod: compareHymod,
        }),
      });
      renderLstmResult(await r.json());
    } catch (err) {
      document.getElementById("lstmNote").textContent = `LSTM request failed: ${err.message}`;
    } finally {
      if (btnR) btnR.disabled = false;
      if (btnB) btnB.disabled = false;
    }
  }

  document.getElementById("btnLstmRun")?.addEventListener("click", () => runLstm(false));
  document.getElementById("btnLstmBenchmark")?.addEventListener("click", () => runLstm(true));
  document.getElementById("btnLstmPresetBase")?.addEventListener("click", () => {
    document.getElementById("lstmRainScale").value = "0";
    document.getElementById("lstmTempShift").value = "0";
    document.getElementById("lstmUrbanShift").value = "0";
    document.getElementById("lstmWoodShift").value = "0";
    runLstm(false);
  });
  document.getElementById("btnLstmPreset2070")?.addEventListener("click", () => {
    document.getElementById("lstmRainScale").value = "25";
    document.getElementById("lstmTempShift").value = "3.0";
    document.getElementById("lstmUrbanShift").value = "0";
    document.getElementById("lstmWoodShift").value = "0";
    runLstm(false);
  });
  document.getElementById("btnLstmPresetUrban")?.addEventListener("click", () => {
    document.getElementById("lstmRainScale").value = "0";
    document.getElementById("lstmTempShift").value = "0";
    document.getElementById("lstmUrbanShift").value = "20";
    document.getElementById("lstmWoodShift").value = "0";
    runLstm(false);
  });
  document.getElementById("btnLstmPresetWood")?.addEventListener("click", () => {
    document.getElementById("lstmRainScale").value = "0";
    document.getElementById("lstmTempShift").value = "0";
    document.getElementById("lstmUrbanShift").value = "0";
    document.getElementById("lstmWoodShift").value = "30";
    runLstm(false);
  });

  // --- P3: Demountable / Draggable Storm & Flood Playback Dock + P4: 2D Flood Engine ---
  const dockEl = document.getElementById("playbackDock");
  const dragHandle = document.getElementById("dockDragHandle");
  const btnPlayPause = document.getElementById("btnPlayPause");
  const playScrubber = document.getElementById("playScrubber");
  const playFrameLabel = document.getElementById("playFrameLabel");
  const playStats = document.getElementById("playStats");

  const dockState = { depth: true, rain: true, arrows: false, hazard: false };

  function setDockMode(mode) {
    if (!dockEl) return;
    dockEl.dataset.mode = mode;
    dockEl.classList.remove("dock-float", "dock-mini");
    if (mode === "float") {
      dockEl.classList.add("dock-float");
      if (!dockEl.style.left) {
        dockEl.style.left = "64px";
        dockEl.style.top = "92px";
      }
    } else if (mode === "mini") {
      dockEl.classList.add("dock-mini");
      dockEl.style.left = "";
      dockEl.style.top = "";
    } else {
      dockEl.style.left = "";
      dockEl.style.top = "";
    }
    dockEl.querySelectorAll("[data-dock-mode]").forEach((b) => {
      b.classList.toggle("active", b.dataset.dockMode === mode);
    });
  }
  dockEl?.querySelectorAll("[data-dock-mode]").forEach((b) => {
    b.addEventListener("click", () => setDockMode(b.dataset.dockMode));
  });

  // Pointer-events drag for demountable Float mode (1:1 tracking, viewport-clamped)
  if (dragHandle && dockEl) {
    let dragging = false;
    let startX = 0, startY = 0, origLeft = 0, origTop = 0;
    dragHandle.addEventListener("pointerdown", (e) => {
      if (dockEl.dataset.mode !== "float") return;
      dragging = true;
      dragHandle.setPointerCapture(e.pointerId);
      const rect = dockEl.getBoundingClientRect();
      const parentRect = dockEl.parentElement.getBoundingClientRect();
      startX = e.clientX;
      startY = e.clientY;
      origLeft = rect.left - parentRect.left;
      origTop = rect.top - parentRect.top;
    });
    dragHandle.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const parentRect = dockEl.parentElement.getBoundingClientRect();
      const nextLeft = Math.max(8, Math.min(parentRect.width - dockEl.offsetWidth - 8, origLeft + (e.clientX - startX)));
      const nextTop = Math.max(58, Math.min(parentRect.height - dockEl.offsetHeight - 8, origTop + (e.clientY - startY)));
      dockEl.style.left = `${nextLeft}px`;
      dockEl.style.top = `${nextTop}px`;
    });
    dragHandle.addEventListener("pointerup", () => { dragging = false; });
    dragHandle.addEventListener("pointercancel", () => { dragging = false; });
  }

  function renderFlood2dFrame(frameIdx) {
    const d = latestFlood2dResult;
    if (!d || !d.frames_depth_mm?.length || !d.bounds_latlon) return;
    const nFrames = d.frames_depth_mm.length;
    const idx = Math.max(0, Math.min(nFrames - 1, frameIdx));
    playFrameIdx = idx;
    if (playScrubber) playScrubber.value = String(idx);

    const tl = d.timeline || {};
    const tHr = Number((tl.timestamps_hr || [])[idx] ?? idx);
    const rainMmHr = Number((tl.rain_mm_hr || [])[idx] ?? 0);
    const qIn = Number((tl.inflow_m3s || [])[idx] ?? 0);
    const dMax = Number((tl.max_depth_m || [])[idx] ?? 0);
    const fHa = Number((tl.flooded_area_ha || [])[idx] ?? 0);

    if (playFrameLabel) playFrameLabel.textContent = `T+${tHr.toFixed(1)}h`;
    if (playStats) {
      playStats.innerHTML = `Rain <strong>${rainMmHr.toFixed(1)} mm/h</strong> · Q <strong>${qIn.toFixed(1)} m³/s</strong> · Max d <strong>${dMax.toFixed(2)} m</strong> · <strong>${fHa.toFixed(2)} ha</strong>`;
    }

    const ny = d.grid_ny;
    const nx = d.grid_nx;
    if (!f2dCanvasEl) {
      f2dCanvasEl = document.getElementById("f2dHiddenCanvas") || document.createElement("canvas");
    }
    f2dCanvasEl.width = nx;
    f2dCanvasEl.height = ny;
    const ctx = f2dCanvasEl.getContext("2d");
    const img = ctx.createImageData(nx, ny);
    const px = img.data;

    const frame = d.frames_depth_mm[idx];
    const hz = d.max_hazard_cls;
    const mask = d.active_mask;
    const sweepPos = (idx / Math.max(1, nFrames - 1)) * nx;

    for (let r = 0; r < ny; r++) {
      for (let c = 0; c < nx; c++) {
        const o = (r * nx + c) * 4;
        // Strictly clip depth, hazard, AND storm rain pixels to the catchment polygon (+ buffer)
        if (mask && mask[r] && !mask[r][c]) {
          px[o] = 0; px[o + 1] = 0; px[o + 2] = 0; px[o + 3] = 0;
          continue;
        }
        let red = 0, grn = 0, blu = 0, alp = 0;

        if (dockState.hazard && hz && hz[r] && hz[r][c] > 0) {
          const cls = hz[r][c];
          if (cls === 1) { red = 56; grn = 189; blu = 248; alp = 140; }
          else if (cls === 2) { red = 234; grn = 179; blu = 8; alp = 165; }
          else if (cls === 3) { red = 249; grn = 115; blu = 22; alp = 185; }
          else { red = 239; grn = 68; blu = 68; alp = 205; }
        } else if (dockState.depth && frame && frame[r]) {
          const mm = frame[r][c] || 0;
          if (mm >= 15) {
            const norm = Math.min(1, mm / 850);
            red = Math.round(14 + (1 - norm) * 42);
            grn = Math.round(116 + (1 - norm) * 90);
            blu = Math.round(235 + norm * 20);
            alp = Math.round(70 + norm * 165);
          }
        }

        // Animated storm rain-band sweep synced to rain_mm_hr
        if (dockState.rain && rainMmHr > 1.0) {
          const dist = Math.abs(c - sweepPos);
          const band = Math.max(0, 1 - dist / (nx * 0.45));
          const rAlpha = Math.min(95, rainMmHr * 3.2 * band);
          if (rAlpha > 8 && alp < 140) {
            red = Math.min(255, Math.round((red * alp + 125 * rAlpha) / Math.max(1, alp + rAlpha)));
            grn = Math.min(255, Math.round((grn * alp + 211 * rAlpha) / Math.max(1, alp + rAlpha)));
            blu = Math.min(255, Math.round((blu * alp + 252 * rAlpha) / Math.max(1, alp + rAlpha)));
            alp = Math.min(220, Math.max(alp, Math.round(rAlpha)));
          }
        }

        px[o] = red; px[o + 1] = grn; px[o + 2] = blu; px[o + 3] = alp;
      }
    }
    ctx.putImageData(img, 0, 0);
    const dataUrl = f2dCanvasEl.toDataURL();

    if (!f2dCanvasOverlay) {
      f2dCanvasOverlay = L.imageOverlay(dataUrl, d.bounds_latlon, { opacity: 0.9, interactive: false }).addTo(map);
    } else {
      f2dCanvasOverlay.setUrl(dataUrl);
      f2dCanvasOverlay.setBounds(d.bounds_latlon);
    }
    if (f2dCanvasOverlay.bringToFront) f2dCanvasOverlay.bringToFront();

    // Velocity arrows layer toggle
    if (f2dArrowsLayer) { map.removeLayer(f2dArrowsLayer); f2dArrowsLayer = null; }
    if (dockState.arrows && d.velocity_arrows?.length) {
      const grp = L.layerGroup();
      d.velocity_arrows.slice(0, 90).forEach(([lat, lon, vx, vy, spd]) => {
        const scale = 0.00045 * Math.min(2.2, Math.max(0.4, spd));
        grp.addLayer(L.polyline([[lat, lon], [lat - vy * scale, lon + vx * scale]], {
          color: "#fef08a", weight: 1.5, opacity: 0.85, interactive: false,
        }));
      });
      f2dArrowsLayer = grp.addTo(map);
    }

    // Keep MapLibre 3D Buildings Street View synced on every frame
    syncFloodToMap3d(d);
  }

  // --- MapLibre GL JS + OpenFreeMap 3D Buildings Street Flood View ---
  function initMap3dIfNeeded(lat, lon) {
    if (map3d || typeof maplibregl === "undefined") return;
    map3d = new maplibregl.Map({
      container: "map3d",
      style: "https://tiles.openfreemap.org/styles/bright",
      center: [lon, lat],
      zoom: 16.4,
      pitch: 52,
      bearing: -20,
      antialias: true,
    });
    map3d.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");

    map3d.on("load", () => {
      const layers = map3d.getStyle().layers || [];
      for (let i = 0; i < layers.length; i++) {
        if (layers[i].type === "symbol" && layers[i].layout && layers[i].layout["text-field"]) {
          map3dLabelLayerId = layers[i].id;
          break;
        }
      }
      if (!map3d.getSource("openfreemap")) {
        map3d.addSource("openfreemap", {
          type: "vector",
          url: "https://tiles.openfreemap.org/planet",
        });
      }
      if (!map3d.getLayer("3d-buildings-context")) {
        map3d.addLayer({
          id: "3d-buildings-context",
          source: "openfreemap",
          "source-layer": "building",
          type: "fill-extrusion",
          minzoom: 14,
          paint: {
            "fill-extrusion-color": "#e2d6c5",
            "fill-extrusion-height": ["coalesce", ["get", "render_height"], ["get", "height"], 7],
            "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], ["get", "min_height"], 0],
            "fill-extrusion-opacity": 0.78,
          },
        }, map3dLabelLayerId);
      }

      map3d.on("click", "flood-buildings-3d", (e) => {
        const feat = e.features?.[0];
        if (!feat) return;
        const p = feat.properties || {};
        const dMax = Number(p.max_perimeter_depth_m || 0).toFixed(2);
        const risk = String(p.risk_class || "dry").toUpperCase();
        new maplibregl.Popup()
          .setLngLat(e.lngLat)
          .setHTML(
            `<strong>${p.name || "Building"}</strong><br>` +
            `Type: ${p.building_type || "building"} · Height: ${Number(p.height_m || 7.5).toFixed(1)} m<br>` +
            `Peak Wall Depth: <strong>${dMax} m</strong> (${risk})`
          )
          .addTo(map3d);
      });
      map3d.on("mouseenter", "flood-buildings-3d", () => { map3d.getCanvas().style.cursor = "pointer"; });
      map3d.on("mouseleave", "flood-buildings-3d", () => { map3d.getCanvas().style.cursor = ""; });

      map3dReady = true;
      if (latestFlood2dResult) syncFloodToMap3d(latestFlood2dResult);
    });
  }

  function syncFloodToMap3d(d) {
    if (!map3d || !map3dReady || !d?.bounds_latlon || !f2dCanvasEl) return;
    const [[south, west], [north, east]] = d.bounds_latlon;
    const coords = [
      [west, north],
      [east, north],
      [east, south],
      [west, south],
    ];

    const cSrc = map3d.getSource("f2d-flood-canvas");
    if (!cSrc) {
      map3d.addSource("f2d-flood-canvas", {
        type: "canvas",
        canvas: f2dCanvasEl.id || "f2dHiddenCanvas",
        coordinates: coords,
        animate: true,
      });
    } else {
      cSrc.setCoordinates(coords);
    }
    if (!map3d.getLayer("f2d-flood-layer")) {
      // Place 2D water flow ON TOP of the 3D map & buildings so water flow is always clearly visible
      map3d.addLayer({
        id: "f2d-flood-layer",
        type: "raster",
        source: "f2d-flood-canvas",
        paint: {
          "raster-opacity": 0.85,
          "raster-resampling": "linear",
          "raster-fade-duration": 0,
        },
      });
    }

    if (selectedCatchmentFeature) {
      const cGeoSrc = map3d.getSource("selected-catchment-3d-src");
      if (!cGeoSrc) {
        map3d.addSource("selected-catchment-3d-src", { type: "geojson", data: selectedCatchmentFeature });
      } else {
        cGeoSrc.setData(selectedCatchmentFeature);
      }
      if (!map3d.getLayer("selected-catchment-3d")) {
        map3d.addLayer({
          id: "selected-catchment-3d",
          type: "line",
          source: "selected-catchment-3d-src",
          paint: { "line-color": "#f43f5e", "line-width": 2.5 },
        }, map3dLabelLayerId);
      }
    } else if (map3d.getLayer("selected-catchment-3d")) {
      map3d.removeLayer("selected-catchment-3d");
    }

    if (d.buildings_geojson?.features?.length) {
      const bSrc = map3d.getSource("f2d-buildings-src");
      if (!bSrc) {
        map3d.addSource("f2d-buildings-src", {
          type: "geojson",
          data: d.buildings_geojson,
        });
      } else {
        bSrc.setData(d.buildings_geojson);
      }
      if (!map3d.getLayer("flood-buildings-3d")) {
        map3d.addLayer({
          id: "flood-buildings-3d",
          type: "fill-extrusion",
          source: "f2d-buildings-src",
          paint: {
            "fill-extrusion-color": [
              "match",
              ["get", "risk_class"],
              "severe", "#ef4444",
              "flooded", "#f97316",
              "watch", "#f59e0b",
              "#e5d5c0",
            ],
            "fill-extrusion-height": ["coalesce", ["get", "height_m"], 7.5],
            "fill-extrusion-base": 0,
            "fill-extrusion-opacity": 0.94,
          },
        }, map3dLabelLayerId);
      }
    } else if (map3d.getLayer("flood-buildings-3d")) {
      map3d.removeLayer("flood-buildings-3d");
    }

    // Guarantee 2D water flow stays the very top layer above the 3D map & buildings
    if (map3d.getLayer("f2d-flood-layer")) {
      map3d.moveLayer("f2d-flood-layer");
    }
  }

  function open3dStreetView() {
    map3dActive = true;
    const m3 = document.getElementById("map3d");
    const ctrl = document.getElementById("map3dControls");
    if (m3) { m3.classList.add("active"); m3.setAttribute("aria-hidden", "false"); }
    if (ctrl) ctrl.style.display = "flex";
    document.getElementById("btnToggle3dMap")?.classList.add("active");

    initMap3dIfNeeded(activeLat, activeLon);
    if (map3d) {
      map3d.resize();
      if (selectedCatchmentLayer) {
        const b = selectedCatchmentLayer.getBounds();
        map3d.fitBounds(
          [[b.getWest(), b.getSouth()], [b.getEast(), b.getNorth()]],
          { padding: 40, pitch: 50, bearing: -20, duration: 750 }
        );
      } else {
        map3d.flyTo({ center: [activeLon, activeLat], zoom: 16.4, pitch: 52, bearing: -20, duration: 750 });
      }
    }
    if (latestFlood2dResult) {
      syncFloodToMap3d(latestFlood2dResult);
    } else if (selectedCatchmentFeature) {
      runFlood2d();
    }
  }

  function close3dStreetView() {
    map3dActive = false;
    const m3 = document.getElementById("map3d");
    const ctrl = document.getElementById("map3dControls");
    if (m3) { m3.classList.remove("active"); m3.setAttribute("aria-hidden", "true"); }
    if (ctrl) ctrl.style.display = "none";
    document.getElementById("btnToggle3dMap")?.classList.remove("active");
    map.invalidateSize();
  }

  document.getElementById("btnToggle3dMap")?.addEventListener("click", () => {
    if (map3dActive) close3dStreetView();
    else open3dStreetView();
  });
  document.getElementById("btnOpen3dView")?.addEventListener("click", open3dStreetView);
  document.getElementById("btnBackTo2d")?.addEventListener("click", close3dStreetView);
  document.getElementById("btnReset3dAngle")?.addEventListener("click", () => {
    if (map3d) map3d.flyTo({ center: [activeLon, activeLat], zoom: 16.4, pitch: 52, bearing: -20, duration: 600 });
  });

  function stopPlayback() {
    isPlaying = false;
    if (playTimer) { clearInterval(playTimer); playTimer = null; }
    if (btnPlayPause) btnPlayPause.textContent = "▶ Play";
  }

  function togglePlayback() {
    if (isPlaying) { stopPlayback(); return; }
    if (!latestFlood2dResult) {
      runFlood2d();
      return;
    }
    isPlaying = true;
    if (btnPlayPause) btnPlayPause.textContent = "⏸ Pause";
    const speed = parseFloat(document.getElementById("playSpeed")?.value || "1") || 1;
    const ms = Math.max(80, Math.round(320 / speed));
    playTimer = setInterval(() => {
      const n = latestFlood2dResult?.frames_depth_mm?.length || 1;
      renderFlood2dFrame((playFrameIdx + 1) % n);
    }, ms);
  }

  btnPlayPause?.addEventListener("click", togglePlayback);
  playScrubber?.addEventListener("input", () => {
    stopPlayback();
    renderFlood2dFrame(parseInt(playScrubber.value, 10) || 0);
  });
  document.getElementById("playSpeed")?.addEventListener("change", () => {
    if (isPlaying) { stopPlayback(); togglePlayback(); }
  });
  [
    ["btnLayDepth", "depth"],
    ["btnLayRain", "rain"],
    ["btnLayArrows", "arrows"],
    ["btnLayHazard", "hazard"],
  ].forEach(([id, key]) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener("click", () => {
      dockState[key] = !dockState[key];
      el.classList.toggle("active", dockState[key]);
      if (latestFlood2dResult) renderFlood2dFrame(playFrameIdx);
    });
  });

  async function runFlood2d() {
    const mode = document.getElementById("f2dMode")?.value || "catchment";
    if (mode === "catchment" && !selectedCatchmentFeature) {
      setStatus("Double-click a catchment on the map first to run full-catchment 2D Flood");
      return;
    }

    const btn = document.getElementById("btnRunFlood2d");
    const badge = document.getElementById("f2dBadge");
    if (btn) { btn.disabled = true; btn.textContent = "Simulating…"; }
    if (badge) { badge.textContent = "Running 2D SWE…"; badge.className = "badge-info"; }
    stopPlayback();

    const engine = document.getElementById("f2dEngine")?.value || "rust_hydr";
    const coupling = document.getElementById("f2dCoupling")?.value || "rain_only";
    const payload = {
      lat: activeLat,
      lon: activeLon,
      mode,
      street_radius_m: 200,
      engine,
      area_km2: selectedCatchmentProps?.area_km2 || null,
      catchment_geojson: mode === "street_3d" ? null : (selectedCatchmentFeature || null),
      buffer_m: 200,
      storm_depth_mm: parseFloat(document.getElementById("f2dRain")?.value || "75") || 75,
      storm_duration_hr: parseFloat(document.getElementById("f2dDur")?.value || "6") || 6,
      climate_change_pct: parseFloat(document.getElementById("f2dCc")?.value || "40") || 40,
      grid_size: parseInt(document.getElementById("f2dGrid")?.value || "48", 10) || 48,
      n_frames: 16,
    };

    if (coupling === "feh" && latestFehResult?.refh_reconciliation?.hydrograph) {
      const h = latestFehResult.refh_reconciliation.hydrograph;
      payload.inflow_hydrograph_m3s = h.reconciled_future_m3s || h.reconciled_present_m3s;
      payload.inflow_timestamps_hr = h.timestamps_hr;
    } else if (coupling === "hymod" && latestHymodResult?.metrics?.peak_flow_m3s) {
      const pk = Number(latestHymodResult.metrics.peak_flow_m3s);
      payload.inflow_hydrograph_m3s = [0, pk * 0.35, pk, pk * 0.65, pk * 0.2, 0];
      payload.inflow_timestamps_hr = [0, 1.5, 3, 4.5, 6, 9];
    } else if (coupling === "lstm" && latestLstmResult?.metrics?.peak_flow_m3s) {
      const pk = Number(latestLstmResult.metrics.peak_flow_m3s);
      payload.inflow_hydrograph_m3s = [0, pk * 0.3, pk, pk * 0.7, pk * 0.25, 0];
      payload.inflow_timestamps_hr = [0, 1.5, 3, 4.5, 6, 9];
    }

    setStatus(`Running ${engine === "rust_hydr" ? "Pure-Rust 2D SWE" : "SFINCS 2D SWE"}…`);
    try {
      const r = await fetch(apiUrl("/api/flood2d/run"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = await r.json();
      if (d.error) {
        document.getElementById("f2dNote").textContent = `2D error: ${d.error}`;
        return;
      }
      latestFlood2dResult = d;
      const sm = d.summary || {};
      const hp = sm.hazard_pcts || {};

      if (badge) {
        badge.textContent = `${d.engine_used} · ${Math.round(d.elapsed_ms || 0)} ms`;
        badge.className = "badge-ok";
      }
      document.getElementById("f2dMaxDepth").textContent = `${Number(sm.max_depth_m || 0).toFixed(2)} m`;
      document.getElementById("f2dMassErr").textContent = `Mass err: ${Number(d.mass_balance_err_pct || 0).toFixed(3)}%`;
      document.getElementById("f2dMaxVel").textContent = `${Number(sm.peak_velocity_ms || 0).toFixed(2)} m/s`;
      document.getElementById("f2dElapsed").textContent = `${d.engine_label || d.engine_used}`;
      document.getElementById("f2dArea").textContent = `${Number(sm.flooded_area_ha || 0).toFixed(2)} ha`;
      document.getElementById("f2dGridSub").textContent = `${d.grid_nx}×${d.grid_ny} (${Number(d.dx_m || 0).toFixed(1)} m cells)`;
      document.getElementById("f2dHazard").textContent = String(sm.max_hazard_class || "—").toUpperCase();
      document.getElementById("f2dHazSub").textContent = `Peak HR: ${Number(sm.max_hazard_rating || 0).toFixed(2)}`;

      document.getElementById("hzLow").style.width = `${hp.low || 0}%`;
      document.getElementById("hzMod").style.width = `${hp.moderate || 0}%`;
      document.getElementById("hzSig").style.width = `${hp.significant || 0}%`;
      document.getElementById("hzExt").style.width = `${hp.extreme || 0}%`;

      const bSumEl = document.getElementById("f2dBuildingSummary");
      if (bSumEl) {
        if (d.building_stats && d.building_stats.total > 0) {
          const bs = d.building_stats;
          bSumEl.style.display = "flex";
          bSumEl.innerHTML =
            `<strong>${bs.total} Buildings</strong>` +
            `<span class="b-pill dry">Dry ${bs.dry}</span>` +
            `<span class="b-pill watch">Watch ${bs.watch}</span>` +
            `<span class="b-pill flooded">Flooded ${bs.flooded}</span>` +
            `<span class="b-pill severe">Severe ${bs.severe}</span>`;
        } else {
          bSumEl.style.display = "none";
        }
      }

      if (playScrubber) {
        playScrubber.max = String(Math.max(0, (d.frames_depth_mm?.length || 1) - 1));
      }
      renderFlood2dFrame(Math.floor((d.frames_depth_mm?.length || 1) * 0.45));
      if (d.bounds_latlon) map.fitBounds(d.bounds_latlon, { padding: [45, 45] });

      const tl = d.timeline || {};
      if (f2dChart) f2dChart.destroy();
      f2dChart = new Chart(document.getElementById("f2dChart"), {
        type: "line",
        data: {
          labels: (tl.timestamps_hr || []).map((t) => `${Number(t).toFixed(1)}h`),
          datasets: [
            { label: "Max Depth (m)", data: tl.max_depth_m || [], borderColor: "#38bdf8", backgroundColor: "rgba(56,189,248,0.14)", fill: true, tension: 0.25, pointRadius: 1.5 },
            { label: "Flooded Area (ha)", data: tl.flooded_area_ha || [], borderColor: "#f43f5e", fill: false, tension: 0.25, pointRadius: 1.5 },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { labels: { color: "#cbd5e1", font: { size: 9.5 } } } },
          scales: {
            x: { ticks: { color: "#93a6c8", font: { size: 9.5 } }, grid: { color: "rgba(255,255,255,0.05)" } },
            y: { ticks: { color: "#93a6c8", font: { size: 9.5 } }, grid: { color: "rgba(255,255,255,0.06)" } },
          },
        },
      });

      document.getElementById("f2dNote").textContent =
        `DEM: ${d.dem_source || "LiDAR"} (${d.elev_min_m}–${d.elev_max_m} m AOD). Total rain ${sm.total_rain_mm} mm. Click ▶ Play on the map dock to animate!`;
      setStatus(`2D Flood (${d.engine_used}) complete in ${Math.round(d.elapsed_ms || 0)} ms — Max d=${Number(sm.max_depth_m || 0).toFixed(2)} m`);
    } catch (err) {
      document.getElementById("f2dNote").textContent = `2D Flood failed: ${err.message}`;
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = "Run 2D Flood"; }
    }
  }
  document.getElementById("btnRunFlood2d")?.addEventListener("click", runFlood2d);

  // Tabs (Mode-Driven Toggle Shell)
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      activeTab = btn.dataset.tab;
      document.getElementById(`tab-${activeTab}`).classList.add("active");
      if (!hasSelectedSite) {
        setStatus("Double-click a catchment on the map first to download data & run models");
        return;
      }
      if (activeTab === "scs") {
        renderScsSliders();
        runScsCompare();
      }
      if (activeTab === "feh" && !latestFehResult) {
        runFeh2025Analysis();
      }
      if (activeTab === "hymod" && !latestHymodResult) {
        runHymod(true);
      }
      if (activeTab === "lstm" && !latestLstmResult) {
        runLstm(true);
      }
      if (activeTab === "flood2d" && !latestFlood2dResult) {
        runFlood2d();
      }
      refreshQaAudit();
    });
  });

  // Initial Boot (no site/hydrology downloads until user double-clicks a catchment)
  renderScsSliders();
  recalcSuDS(false);
  loadCatchmentsLayer();
  setStatus("Double-click any catchment / water body on the map to isolate & download");
})();
