"""Demand history CRUD service — SQLAlchemy."""

from sqlalchemy.orm import Session
from models.tables import DemandHistory


def get_all(db: Session) -> list[dict]:
    rows = db.query(DemandHistory).order_by(DemandHistory.fecha).all()
    return [{"id": r.id, "fecha": str(r.fecha), "valor": r.valor} for r in rows]


def get_by_date(db: Session, fecha: str) -> dict | None:
    r = db.query(DemandHistory).filter(DemandHistory.fecha == fecha).first()
    if not r:
        return None
    return {"id": r.id, "fecha": str(r.fecha), "valor": r.valor}


def upsert(db: Session, fecha: str, valor: float) -> dict:
    existing = db.query(DemandHistory).filter(DemandHistory.fecha == fecha).first()
    if existing:
        existing.valor = valor
        db.commit()
        db.refresh(existing)
        return {"id": existing.id, "fecha": str(existing.fecha), "valor": existing.valor}
    row = DemandHistory(fecha=fecha, valor=valor)
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "fecha": str(row.fecha), "valor": row.valor}
