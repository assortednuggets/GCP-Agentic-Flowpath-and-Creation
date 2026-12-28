/**
 * UK SuDS Greenfield Runoff Rate Engine (IH124 & FSSR 6 + FSR Growth Curves)
 * Based on the verified specification in UK_SUDS_GREENFIELD_RUNOFF.md
 */
window.UKSuDS = (function () {
  const RETURN_PERIODS = [1, 2, 5, 10, 25, 50, 100, 500, 1000];

  const GROWTH_CURVES = {
    "1":  [0.85, 0.90, 1.20, 1.45, 1.81, 2.12, 2.48, 3.25, 3.65],
    "2":  [0.87, 0.91, 1.11, 1.42, 1.81, 2.17, 2.63, 3.45, 3.80],
    "3":  [0.86, 0.94, 1.25, 1.45, 1.70, 1.90, 2.08, 2.73, 3.05],
    "4":  [0.83, 0.89, 1.23, 1.49, 1.87, 2.20, 2.57, 3.62, 4.20],
    "5":  [0.87, 0.89, 1.29, 1.65, 2.25, 2.83, 3.56, 5.02, 5.75],
    "6":  [0.85, 0.88, 1.28, 1.62, 2.14, 2.62, 3.19, 4.49, 5.20],
    "7":  [0.85, 0.88, 1.28, 1.62, 2.14, 2.62, 3.19, 4.49, 5.20],
    "8":  [0.78, 0.88, 1.23, 1.49, 1.84, 2.12, 2.42, 3.41, 3.90],
    "9":  [0.88, 0.93, 1.21, 1.42, 1.71, 1.94, 2.18, 2.86, 3.20],
    "10": [0.87, 0.93, 1.19, 1.38, 1.64, 1.85, 2.08, 2.73, 3.05],
    "ie": [0.832, 0.95, 1.20, 1.37, 1.60, 1.77, 1.96, 2.40, 2.60],
  };

  const REGION_NAMES = {
    "1": "Region 1 (North of Scotland)",
    "2": "Region 2 (Edinburgh / Glasgow)",
    "3": "Region 3 (North East England)",
    "4": "Region 4 (Yorkshire / East Midlands)",
    "5": "Region 5 (Cambridge / East Anglia)",
    "6": "Region 6 (Essex / Thames)",
    "7": "Region 7 (Kent / South Coast)",
    "8": "Region 8 (South West England)",
    "9": "Region 9 (Wales / Severn)",
    "10": "Region 10 (North West England)",
    "ie": "Ireland",
  };

  function growthFactor(T, regionKey) {
    const curve = GROWTH_CURVES[regionKey] || GROWTH_CURVES["6"];
    if (T <= RETURN_PERIODS[0]) return curve[0];
    if (T >= RETURN_PERIODS[RETURN_PERIODS.length - 1]) return curve[curve.length - 1];
    for (let i = 1; i < RETURN_PERIODS.length; i++) {
      if (T <= RETURN_PERIODS[i]) {
        const t0 = RETURN_PERIODS[i - 1], t1 = RETURN_PERIODS[i];
        const f0 = curve[i - 1], f1 = curve[i];
        return f0 + ((f1 - f0) * (T - t0)) / (t1 - t0);
      }
    }
    return curve[curve.length - 1];
  }

  function calcQbarM3s(areaKm2, saar, soil, method) {
    if (method === "fssr6") {
      return 0.00066 * Math.pow(areaKm2, 0.92) * Math.pow(saar, 1.22) * Math.pow(soil, 2.0);
    }
    return 0.00108 * Math.pow(areaKm2, 0.89) * Math.pow(saar, 1.17) * Math.pow(soil, 2.17);
  }

  function calculate({ areaHa, saar, soil, region, method = "ih124", extraT = 10 }) {
    const smallSiteRule = areaHa < 50;
    const calcAreaHa = smallSiteRule ? 50 : areaHa;
    const qbarCalcM3s = calcQbarM3s(calcAreaHa / 100, saar, soil, method);
    const qbarLs = smallSiteRule
      ? qbarCalcM3s * 1000 * (areaHa / 50)
      : qbarCalcM3s * 1000;

    const qbarPerHa = areaHa > 0 ? qbarLs / areaHa : 0;
    const f1 = growthFactor(1, region);
    const f30 = growthFactor(30, region);
    const f100 = growthFactor(100, region);
    const fExtra = growthFactor(extraT, region);

    const q1 = qbarLs * f1;
    const q30 = qbarLs * f30;
    const q100 = qbarLs * f100;
    const qExtra = qbarLs * fExtra;

    const curvePoints = RETURN_PERIODS.map((T) => ({
      T,
      qLs: qbarLs * growthFactor(T, region),
    }));

    return {
      qbarLs,
      qbarPerHa,
      q1,
      q30,
      q100,
      qExtra,
      extraT,
      smallSiteRule,
      over200Ha: areaHa > 200,
      lowQ1Flag: q1 < 2.0,
      curvePoints,
    };
  }

  // Coarse lat/lon heuristic to pre-select FSR hydrological region when clicking map
  function guessRegionFromLatLon(lat, lon) {
    if (lon < -5.4 && lat > 51.4 && lat < 55.4) return "ie";
    if (lat >= 56.4) return "1";
    if (lat >= 55.2) return "2";
    if (lat >= 54.4 && lon >= -2.2) return "3";
    if (lat >= 53.0 && lon < -2.2) return "10";
    if (lat >= 52.8 && lon >= -2.2) return "4";
    if (lon < -2.7 && lat >= 51.3 && lat < 53.3) return "9";
    if (lat < 51.4 && lon < -2.0) return "8";
    if (lat >= 51.9 && lon >= -0.2) return "5";
    if (lat < 51.25 && lon >= -2.0) return "7";
    return "6";
  }

  function fmtFlow(val) {
    if (!Number.isFinite(val)) return "—";
    return (val < 10 ? val.toFixed(2) : val.toFixed(1)) + " l/s";
  }

  return { calculate, guessRegionFromLatLon, fmtFlow, REGION_NAMES, RETURN_PERIODS };
})();
