"""Daily assignments CRUD service — SQLAlchemy."""

from __future__ import annotations
from sqlalchemy.orm import Session
from datetime import date
from models.tables import DailyAssignment, Worker


def get_by_date(db: Session, fecha: date) -> list[dict]:
    rows = (
        db.query(DailyAssignment, Worker)
        .join(Worker, DailyAssignment.worker_id == Worker.id)
        .filter(DailyAssignment.fecha == fecha)
        .order_by(Worker.n_lista)
        .all()
    )
    return [_ser(a, w) for a, w in rows]


def get_by_month(db: Session, mes: str) -> list[dict]:
    rows = (
        db.query(DailyAssignment, Worker)
        .join(Worker, DailyAssignment.worker_id == Worker.id)
        .filter(DailyAssignment.mes == mes)
        .order_by(DailyAssignment.fecha, Worker.n_lista)
        .all()
    )
    return [_ser(a, w) for a, w in rows]


def get_by_worker_and_date_range(db: Session, worker_id: int, start_date: str, end_date: str) -> list[dict]:
    rows = (
        db.query(DailyAssignment, Worker)
        .join(Worker, DailyAssignment.worker_id == Worker.id)
        .filter(
            DailyAssignment.worker_id == worker_id,
            DailyAssignment.fecha >= start_date,
            DailyAssignment.fecha <= end_date
        )
        .order_by(DailyAssignment.fecha)
        .all()
    )
    return [_ser(a, w) for a, w in rows]


def create(db: Session, data: dict) -> dict:
    a = DailyAssignment(**data)
    db.add(a)
    db.commit()
    db.refresh(a)
    w = db.query(Worker).filter(Worker.id == a.worker_id).first()
    return _ser(a, w)


def update(db: Session, assignment_id: int, data: dict) -> dict | None:
    a = db.query(DailyAssignment).filter(DailyAssignment.id == assignment_id).first()
    if not a:
        return None
    for k, v in data.items():
        if hasattr(a, k):
            setattr(a, k, v)
    db.commit()
    db.refresh(a)
    w = db.query(Worker).filter(Worker.id == a.worker_id).first()
    return _ser(a, w)


def upsert_assignment(db: Session, worker_id: int, fecha: date, data: dict) -> dict:
    existing = (
        db.query(DailyAssignment)
        .filter(DailyAssignment.worker_id == worker_id, DailyAssignment.fecha == fecha)
        .first()
    )
    if existing:
        for k, v in data.items():
            if hasattr(existing, k):
                setattr(existing, k, v)
        db.commit()
        db.refresh(existing)
        w = db.query(Worker).filter(Worker.id == existing.worker_id).first()
        return _ser(existing, w)
    row = {**data, "worker_id": worker_id, "fecha": fecha}
    return create(db, row)


def bulk_create(db: Session, rows: list[dict]) -> list[dict]:
    objs = [DailyAssignment(**r) for r in rows]
    db.add_all(objs)
    db.commit()
    return [{"id": o.id} for o in objs]


def delete(db: Session, assignment_id: int):
    a = db.query(DailyAssignment).filter(DailyAssignment.id == assignment_id).first()
    if a:
        db.delete(a)
        db.commit()


def get_date_range(db: Session) -> dict:
    from sqlalchemy import func
    min_d = db.query(func.min(DailyAssignment.fecha)).scalar()
    max_d = db.query(func.max(DailyAssignment.fecha)).scalar()
    return {"min": str(min_d) if min_d else None, "max": str(max_d) if max_d else None}


def _ser(a: DailyAssignment, w: Worker | None = None) -> dict:
    d = {
        "id": a.id,
        "worker_id": a.worker_id,
        "fecha": str(a.fecha),
        "mes": a.mes,
        "terminal": a.terminal,
        "hora_citacion": a.hora_citacion,
        "frente": a.frente,
        "estado": a.estado,
        "bodega": a.bodega,
    }
    if w:
        d["codigo"] = w.codigo
        d["n_lista"] = w.n_lista
        d["nombre"] = w.nombre
    return d
