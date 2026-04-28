"""
Forecasting service — implements PMS(3), PMS(5), Simple Exponential Smoothing,
Holt's double exponential smoothing, and Linear Regression.
All models are re-computed from demand_history rows stored in PostgreSQL via SQLAlchemy.
"""

from __future__ import annotations
from sqlalchemy import func
from sqlalchemy.orm import Session
from models.tables import DailyAssignment


# ---------------------------------------------------------------------------
# Helper: fetch sorted assignment counts from DB
# ---------------------------------------------------------------------------
def _fetch_demand(db: Session) -> tuple[list[str], list[float]]:
    """Return (dates[], values[]) ordered by fecha ASC based on daily assignments."""
    rows = (
        db.query(DailyAssignment.fecha, func.count(DailyAssignment.id).label('count'))
        .group_by(DailyAssignment.fecha)
        .order_by(DailyAssignment.fecha)
        .all()
    )
    dates = [str(r.fecha) for r in rows]
    values = [float(r.count) for r in rows]
    return dates, values


# ---------------------------------------------------------------------------
# Model implementations
# ---------------------------------------------------------------------------
def pms(values: list[float], n: int) -> list[float | None]:
    """Promedio Móvil Simple de orden *n*."""
    result: list[float | None] = [None] * min(n - 1, len(values))
    for i in range(n - 1, len(values)):
        window = values[i - n + 1 : i + 1]
        result.append(round(sum(window) / n, 2))
    return result


def se_optimize(values: list[float]) -> tuple[float, list[float | None]]:
    """Suavización exponencial simple — busca α óptimo en [0.05..0.95]."""
    best_alpha = 0.1
    best_score = float("inf")
    best_series: list[float | None] = []

    for a_int in range(5, 100, 5):
        alpha = a_int / 100.0
        series = _se_series(values, alpha)
        score = _score(values, series)
        if score < best_score:
            best_score = score
            best_alpha = alpha
            best_series = series

    return best_alpha, best_series


def _se_series(values: list[float], alpha: float) -> list[float | None]:
    result: list[float | None] = [None]
    if not values:
        return result
    forecast = values[0]
    for i in range(1, len(values)):
        result.append(round(forecast, 2))
        forecast = alpha * values[i] + (1 - alpha) * forecast
    return result


def holt(values: list[float], alpha: float = 0.3, beta: float = 0.3) -> list[float | None]:
    """Holt's double exponential smoothing."""
    if len(values) < 2:
        return [None] * len(values)
    level = values[0]
    trend = values[1] - values[0]
    result: list[float | None] = [None]
    for i in range(1, len(values)):
        forecast = level + trend
        result.append(round(forecast, 2))
        new_level = alpha * values[i] + (1 - alpha) * (level + trend)
        new_trend = beta * (new_level - level) + (1 - beta) * trend
        level = new_level
        trend = new_trend
    return result


def linear_regression(values: list[float]) -> tuple[float, float, float, list[float]]:
    """Returns (a, b, r2, fitted_values)."""
    n = len(values)
    if n == 0:
        return 0.0, 0.0, 0.0, []
    xs = list(range(n))
    sum_x = sum(xs)
    sum_y = sum(values)
    sum_xy = sum(x * y for x, y in zip(xs, values))
    sum_x2 = sum(x * x for x in xs)
    denom = n * sum_x2 - sum_x ** 2
    if denom == 0:
        b = 0.0
    else:
        b = (n * sum_xy - sum_x * sum_y) / denom
    a = (sum_y - b * sum_x) / n
    fitted = [round(a + b * x, 2) for x in xs]
    mean_y = sum_y / n
    ss_tot = sum((y - mean_y) ** 2 for y in values) or 1
    ss_res = sum((y - f) ** 2 for y, f in zip(values, fitted))
    r2 = round(1 - ss_res / ss_tot, 4) if ss_tot else 0.0
    return round(a, 2), round(b, 4), r2, fitted


# ---------------------------------------------------------------------------
# Scoring (MAE% + |Bias%|)
# ---------------------------------------------------------------------------
def _score(actual: list[float], forecast: list[float | None]) -> float:
    pairs = [
        (a, f)
        for a, f in zip(actual, forecast)
        if f is not None and a > 0
    ]
    if not pairs:
        return 999.0
    errors = [abs(a - f) / a * 100 for a, f in pairs]
    bias_vals = [(f - a) / a * 100 for a, f in pairs]
    mae_pct = sum(errors) / len(errors)
    bias_pct = abs(sum(bias_vals) / len(bias_vals))
    return round(mae_pct + bias_pct, 2)


def _mae(actual: list[float], forecast: list[float | None]) -> float:
    pairs = [(a, f) for a, f in zip(actual, forecast) if f is not None and a > 0]
    if not pairs:
        return 0.0
    return round(sum(abs(a - f) for a, f in pairs) / len(pairs), 2)


def _bias(actual: list[float], forecast: list[float | None]) -> float:
    pairs = [(a, f) for a, f in zip(actual, forecast) if f is not None and a > 0]
    if not pairs:
        return 0.0
    return round(sum(f - a for a, f in pairs) / len(pairs), 2)


# ---------------------------------------------------------------------------
# Future projection (30 days)
# ---------------------------------------------------------------------------
def _project_pms(values: list[float], n: int, days: int = 30) -> list[float]:
    buf = list(values[-n:])
    result = []
    for _ in range(days):
        val = round(sum(buf[-n:]) / n, 1)
        result.append(val)
        buf.append(val)
    return result


def _project_se(values: list[float], alpha: float, days: int = 30) -> list[float]:
    if not values:
        return [0.0] * days
    last = values[-1]
    result = []
    forecast = last
    for _ in range(days):
        forecast = alpha * last + (1 - alpha) * forecast
        result.append(round(forecast, 1))
        last = forecast
    return result


def _project_holt(values: list[float], alpha: float = 0.3, beta: float = 0.3, days: int = 30) -> list[float]:
    if len(values) < 2:
        return [round(values[0], 1)] * days if values else [0.0] * days
    level = values[0]
    trend = values[1] - values[0]
    for v in values[1:]:
        new_level = alpha * v + (1 - alpha) * (level + trend)
        new_trend = beta * (new_level - level) + (1 - beta) * trend
        level = new_level
        trend = new_trend
    result = []
    for k in range(1, days + 1):
        result.append(round(level + k * trend, 1))
    return result


def _project_rl(a: float, b: float, start_idx: int, days: int = 30) -> list[float]:
    return [round(a + b * (start_idx + i), 1) for i in range(days)]


def _future_dates(last_date: str, days: int = 30) -> list[str]:
    from datetime import datetime, timedelta
    dt = datetime.strptime(last_date, "%Y-%m-%d")
    return [(dt + timedelta(days=i + 1)).strftime("%Y-%m-%d") for i in range(days)]


# ---------------------------------------------------------------------------
# Main entry: compute everything
# ---------------------------------------------------------------------------
def compute_forecast(db: Session) -> dict:
    """Full forecast computation. Returns a dict ready for the frontend."""
    dates, values = _fetch_demand(db)
    if not values:
        return {"dates": [], "values": [], "ranking": [], "metrics": {}}

    pms3 = pms(values, 3)
    pms5 = pms(values, 5)
    best_alpha, se_vals = se_optimize(values)
    holt_vals = holt(values)
    a, b, r2, rl_vals = linear_regression(values)

    s_pms3 = _score(values, pms3)
    s_pms5 = _score(values, pms5)
    s_se = _score(values, se_vals)
    s_holt = _score(values, holt_vals)
    s_rl = _score(values, rl_vals)

    ranking = sorted(
        [
            ("PMS(3)", s_pms3),
            ("PMS(5)", s_pms5),
            ("SE(α={})".format(best_alpha), s_se),
            ("Holt", s_holt),
            ("Reg. Lineal", s_rl),
        ],
        key=lambda x: x[1],
    )

    fd = _future_dates(dates[-1])
    fp3 = _project_pms(values, 3)
    fp5 = _project_pms(values, 5)
    fse = _project_se(values, best_alpha)
    fholt = _project_holt(values)
    frl = _project_rl(a, b, len(values))

    return {
        "dates": dates,
        "values": values,
        "pms3": pms3,
        "pms5": pms5,
        "se_opt": se_vals,
        "holt": holt_vals,
        "rl": rl_vals,
        "best_alpha": best_alpha,
        "r2": r2,
        "future_dates_30": fd,
        "future_pms3_30": fp3,
        "future_pmp_30": fp5,
        "future_se_30": fse,
        "future_holt_30": fholt,
        "future_rl_30": frl,
        "ranking": ranking,
        "metrics": {
            "pms3": {"mae": _mae(values, pms3), "sesgo": _bias(values, pms3), "score": s_pms3},
            "pms5": {"score": s_pms5},
            "se_opt": {"score": s_se, "alpha": best_alpha},
            "holt": {"score": s_holt},
            "rl": {"score": s_rl, "a": a, "b": b, "r2": r2},
        },
    }
