"""Analytics service — KPIs, alerts, and operational metrics (uses SQLAlchemy via assignments service)."""

from __future__ import annotations
from sqlalchemy.orm import Session
from datetime import date
from services import assignments as asn_svc


def compute_day_kpis(db: Session, fecha: date) -> dict:
    """Compute KPIs for a single day."""
    rows = asn_svc.get_by_date(db, fecha)
    total = len(rows)
    if total == 0:
        return _empty_kpis()

    bodega = sum(1 for r in rows if _is_bodega(r))
    activos = sum(1 for r in rows if r.get("estado") == "TRABAJANDO")
    sin_prog = sum(1 for r in rows if r.get("estado") == "SIN_PROG")
    ausentes = sum(
        1
        for r in rows
        if r.get("estado") in ("VACACIONES", "INCAPACIDAD", "DISCIPLINARIA", "PERMISO", "CITA_MED", "CURSO")
    )
    pbs = sum(1 for r in rows if _normalize_frente(r.get("frente")) == "PBS")
    aforo = sum(1 for r in rows if _normalize_frente(r.get("frente")) == "AFORO")
    c_trafico = sum(1 for r in rows if _normalize_frente(r.get("frente")) == "C. TRAFICO")
    ociosos = max(0, activos - bodega - pbs - aforo - c_trafico)

    return {
        "fecha": fecha,
        "total_roster": total,
        "bodega": bodega,
        "pbs": pbs,
        "aforo": aforo,
        "c_trafico": c_trafico,
        "sin_prog": sin_prog,
        "ausentes": ausentes,
        "activos": activos,
        "ociosos": ociosos,
        "pct_bodega": _pct(bodega, total),
        "pct_pbs": _pct(pbs, total),
        "pct_aforo": _pct(aforo, total),
        "pct_c_trafico": _pct(c_trafico, total),
        "pct_sin_prog": _pct(sin_prog, total),
        "pct_ausentes": _pct(ausentes, total),
        "pct_ociosos": _pct(ociosos, activos) if activos else 0,
    }


def _normalize_frente(frente: str | None) -> str:
    if not frente:
        return ""
    return frente.strip().upper()


def _is_bodega(row: dict) -> bool:
    return bool(row.get("bodega") or _normalize_frente(row.get("frente")) == "BODEGA")


def compute_alerts(kpis: dict) -> list[dict]:
    alerts = []
    if kpis["bodega"] < 8:
        alerts.append({
            "type": "danger",
            "icon": "🔴",
            "msg": f"Bodega con solo {kpis['bodega']} tarjadores — por debajo del mínimo histórico (8).",
        })
    if kpis["sin_prog"] > 12:
        alerts.append({
            "type": "warning",
            "icon": "🟡",
            "msg": f"{kpis['sin_prog']} personas sin programación. Considere asignar a frentes alternativos.",
        })
    if kpis["pct_ausentes"] > 30:
        alerts.append({
            "type": "warning",
            "icon": "🟠",
            "msg": f"Ausentismo alto: {kpis['pct_ausentes']}% del roster.",
        })
    if kpis["bodega"] >= 20:
        alerts.append({
            "type": "success",
            "icon": "🟢",
            "msg": f"Buena cobertura de Bodega: {kpis['bodega']} tarjadores.",
        })
    if not alerts:
        alerts.append({
            "type": "info",
            "icon": "ℹ️",
            "msg": "Operación dentro de parámetros normales.",
        })
    return alerts


def compute_frente_distribution(db: Session, fecha: date) -> dict:
    rows = asn_svc.get_by_date(db, fecha)
    dist: dict[str, int] = {}
    for r in rows:
        frente = r.get("frente", "N/A")
        dist[frente] = dist.get(frente, 0) + 1
    return dist


def get_timeline(db: Session, fecha: date) -> list[dict]:
    rows = asn_svc.get_by_date(db, fecha)
    timeline = [
        {
            "codigo": r.get("codigo", ""),
            "n_lista": r.get("n_lista", 0),
            "hora": r.get("hora_citacion", ""),
            "terminal": r.get("terminal", ""),
            "frente": r.get("frente", "N/A"),
            "estado": r.get("estado", ""),
            "bodega": r.get("bodega", False),
        }
        for r in rows
        if r.get("hora_citacion")
    ]
    timeline.sort(key=lambda x: x["hora"] or "99:99")
    return timeline


def _pct(part: int, total: int) -> float:
    return round(part / total * 100, 1) if total else 0.0


def _empty_kpis() -> dict:
    return {
        "fecha": "",
        "total_roster": 0,
        "bodega": 0,
        "pbs": 0,
        "aforo": 0,
        "c_trafico": 0,
        "sin_prog": 0,
        "ausentes": 0,
        "activos": 0,
        "ociosos": 0,
        "pct_bodega": 0,
        "pct_pbs": 0,
        "pct_aforo": 0,
        "pct_c_trafico": 0,
        "pct_sin_prog": 0,
        "pct_ausentes": 0,
        "pct_ociosos": 0,
    }
