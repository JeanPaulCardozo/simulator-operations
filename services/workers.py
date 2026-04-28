"""Workers CRUD service — SQLAlchemy."""

from sqlalchemy.orm import Session
from models.tables import Worker


def get_all(db: Session) -> list[dict]:
    workers = db.query(Worker).order_by(Worker.n_lista).all()
    return [_ser(w) for w in workers]


def get_by_id(db: Session, worker_id: int) -> dict | None:
    w = db.query(Worker).filter(Worker.id == worker_id).first()
    return _ser(w) if w else None


def get_by_codigo(db: Session, codigo: str) -> dict | None:
    w = db.query(Worker).filter(Worker.codigo == codigo).first()
    return _ser(w) if w else None


def _ser(w: Worker) -> dict:
    return {
        "id": w.id,
        "codigo": w.codigo,
        "n_lista": w.n_lista,
        "nombre": w.nombre,
        "apellido": None,
        "dni": None,
        "telefono": None,
        "email": None,
        "activo": w.activo,
    }


def create(db: Session, data: dict) -> dict:
    # Only include fields that exist in the table
    allowed_fields = {'codigo', 'n_lista', 'nombre', 'activo'}
    filtered_data = {k: v for k, v in data.items() if k in allowed_fields}
    w = Worker(**filtered_data)
    db.add(w)
    db.commit()
    db.refresh(w)
    return _ser(w)


def update(db: Session, worker_id: int, data: dict) -> dict | None:
    allowed_fields = {'codigo', 'n_lista', 'nombre', 'activo'}
    filtered_data = {k: v for k, v in data.items() if k in allowed_fields}
    w = db.query(Worker).filter(Worker.id == worker_id).first()
    if not w:
        return None
    for k, v in filtered_data.items():
        setattr(w, k, v)
    db.commit()
    db.refresh(w)
    return _ser(w)


def delete(db: Session, worker_id: int) -> bool:
    w = db.query(Worker).filter(Worker.id == worker_id).first()
    if not w:
        return False
    db.delete(w)
    db.commit()
    return True
