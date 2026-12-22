"""Real NeuralHydrology UK-LSTM ONNX inference engine (CPU via onnxruntime).

Replicates exact scaler parity with the portfolio's UK Catchment LSTM demo
(`uk_lstm.onnx`, 332 KB, trained on 200 CAMELS-GB v2 catchments).
"""
from __future__ import annotations

import json
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import onnxruntime as ort

from app.config import ASSETS_DIR


@dataclass
class LstmForecastResult:
    basin_id: str
    basin_name: str
    model_id: str
    window_start: str
    window_end: str
    n_days: int
    rain_scale_pct: float
    temp_shift_c: float
    urban_shift_pct: float
    baseline_peak_mm: float
    scenario_peak_mm: float
    peak_shift_pct: float
    mean_discharge_mm: float
    inference_ms: float
    sample_dates: list[str]
    sample_baseline_mm: list[float]
    sample_scenario_mm: list[float]


class UkLstmOnnxEngine:
    """Thread-safe wrapper around the exported 332 KB UK-LSTM ONNX model."""

    def __init__(self, assets_dir: Path = ASSETS_DIR) -> None:
        self.assets_dir = assets_dir
        self.meta_path = assets_dir / "model_meta.json"
        self.model_path = assets_dir / "uk_lstm.onnx"
        with self.meta_path.open("r", encoding="utf-8") as fh:
            self.meta: dict[str, Any] = json.load(fh)
        self.session = ort.InferenceSession(
            str(self.model_path), providers=["CPUExecutionProvider"]
        )

    def _run_raw(
        self,
        basin_data: dict[str, Any],
        rain_scale_pct: float = 0.0,
        temp_shift_c: float = 0.0,
        pet_scale_pct: float = 0.0,
        urban_shift_pct: float = 0.0,
    ) -> tuple[np.ndarray, float]:
        t0 = time.perf_counter()
        scaler = self.meta["scaler"]
        dyn_inputs = self.meta["dynamic_inputs"]
        stat_attrs = self.meta["static_attributes"]
        target_var = self.meta["target_variable"]

        dates = basin_data["dates"]
        n_steps = len(dates)
        n_dyn = len(dyn_inputs)
        n_stat = len(stat_attrs)

        rain_mult = 1.0 + rain_scale_pct / 100.0
        pet_mult = 1.0 + pet_scale_pct / 100.0

        p_center, p_scale = scaler["x_center"][dyn_inputs[0]], scaler["x_scale"][dyn_inputs[0]]
        pet_center, pet_scale = scaler["x_center"][dyn_inputs[1]], scaler["x_scale"][dyn_inputs[1]]
        t_center, t_scale = scaler["x_center"][dyn_inputs[2]], scaler["x_scale"][dyn_inputs[2]]

        p_raw = np.array(
            [p_center if v is None else float(v) for v in basin_data["precip"]],
            dtype=np.float32,
        )
        pet_raw = np.array(
            [pet_center if v is None else float(v) for v in basin_data["pet"]],
            dtype=np.float32,
        )
        t_raw = np.array(
            [t_center if v is None else float(v) for v in basin_data["temp"]],
            dtype=np.float32,
        )

        p_adj = np.maximum(0.0, p_raw * rain_mult)
        pet_adj = np.maximum(0.0, pet_raw * pet_mult)
        t_adj = t_raw + temp_shift_c

        x_dyn = np.zeros((1, n_steps, n_dyn), dtype=np.float32)
        x_dyn[0, :, 0] = (p_adj - p_center) / p_scale
        x_dyn[0, :, 1] = (pet_adj - pet_center) / pet_scale
        x_dyn[0, :, 2] = (t_adj - t_center) / t_scale

        stat_raw = list(basin_data["static_raw"])
        if "urban_perc_2022" in stat_attrs and urban_shift_pct != 0.0:
            u_idx = stat_attrs.index("urban_perc_2022")
            g_idx = stat_attrs.index("grass_perc_2022") if "grass_perc_2022" in stat_attrs else -1
            prev_u = float(stat_raw[u_idx])
            next_u = max(0.0, min(100.0, prev_u + urban_shift_pct))
            delta = next_u - prev_u
            stat_raw[u_idx] = next_u
            if g_idx >= 0:
                stat_raw[g_idx] = max(0.0, min(100.0, float(stat_raw[g_idx]) - delta))

        x_stat = np.zeros((1, n_stat), dtype=np.float32)
        for j, name in enumerate(stat_attrs):
            mean = float(scaler["attr_means"][name])
            std = float(scaler["attr_stds"][name]) or 1.0
            x_stat[0, j] = (float(stat_raw[j]) - mean) / std

        y_hat = self.session.run(None, {"x_dyn": x_dyn, "x_stat": x_stat})[0].reshape(-1)
        q_center = float(scaler["x_center"][target_var])
        q_scale = float(scaler["x_scale"][target_var])
        q_sim = np.maximum(0.0, y_hat * q_scale + q_center)
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        return q_sim, elapsed_ms

    def run_forecast(
        self,
        basin_id: str = "39001",
        rain_scale_pct: float = 25.0,
        temp_shift_c: float = 1.0,
        urban_shift_pct: float = 0.0,
        window_start: str = "2019-10-01",
        window_end: str = "2020-03-31",
    ) -> LstmForecastResult:
        basin_path = self.assets_dir / "basins" / f"{basin_id}.json"
        with basin_path.open("r", encoding="utf-8") as fh:
            basin_data = json.load(fh)

        q_base, base_ms = self._run_raw(basin_data, 0.0, 0.0, 0.0, 0.0)
        q_scen, scen_ms = self._run_raw(
            basin_data, rain_scale_pct, temp_shift_c, 0.0, urban_shift_pct
        )

        dates: list[str] = basin_data["dates"]
        idxs = [i for i, d in enumerate(dates) if window_start <= d <= window_end]
        if not idxs:
            idxs = list(range(max(0, len(dates) - 180), len(dates)))

        b_win = q_base[idxs]
        s_win = q_scen[idxs]
        d_win = [dates[i] for i in idxs]

        base_peak = float(np.max(b_win))
        scen_peak = float(np.max(s_win))
        shift_pct = ((scen_peak - base_peak) / base_peak * 100.0) if base_peak > 0 else 0.0

        # Subsample ~30 points around the storm peak for compact UI visualization
        peak_pos = int(np.argmax(s_win))
        lo = max(0, peak_pos - 14)
        hi = min(len(d_win), peak_pos + 16)

        basin_names = {
            "39001": "Thames at Kingston (39001)",
            "28009": "Trent at Colwick (28009)",
            "54001": "Severn at Bewdley (54001)",
        }

        return LstmForecastResult(
            basin_id=basin_id,
            basin_name=basin_names.get(basin_id, f"UK Catchment {basin_id}"),
            model_id=f"{self.meta['experiment_name']}:{self.meta['epoch']}",
            window_start=d_win[0],
            window_end=d_win[-1],
            n_days=len(d_win),
            rain_scale_pct=rain_scale_pct,
            temp_shift_c=temp_shift_c,
            urban_shift_pct=urban_shift_pct,
            baseline_peak_mm=round(base_peak, 3),
            scenario_peak_mm=round(scen_peak, 3),
            peak_shift_pct=round(shift_pct, 2),
            mean_discharge_mm=round(float(np.mean(s_win)), 3),
            inference_ms=round(base_ms + scen_ms, 2),
            sample_dates=d_win[lo:hi],
            sample_baseline_mm=[round(float(x), 3) for x in b_win[lo:hi]],
            sample_scenario_mm=[round(float(x), 3) for x in s_win[lo:hi]],
        )
