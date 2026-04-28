"""REST API endpoints with role-based access control."""

from __future__ import annotations
from fastapi import APIRouter, Depends, HTTPException, Header, Query
from pydantic import BaseModel
from typing import Optional
from sqlalchemy.orm import Session
from datetime import date

from models.database import get_db
from services import workers as wk_svc
from services import assignments as asn_svc
from services import demand as dm_svc
from services import forecast as fc_svc
from services import analytics as an_svc
from services import auth as auth_svc

router = APIRouter(prefix="/api", tags=["api"])


# ── Auth dependency ──────────────────────────────────────────
def get_current_user(authorization: str = Header(None)) -> dict:
    """Extract and validate JWT token from Authorization header."""
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Token requerido")
    token = authorization.split(" ", 1)[1]
    payload = auth_svc.decode_token(token)
    if not payload:
        raise HTTPException(401, "Token inválido o expirado")
    return payload


def optional_user(authorization: str = Header(None)) -> dict | None:
    """Same as get_current_user but returns None if no token."""
    if not authorization or not authorization.startswith("Bearer "):
        return None
    token = authorization.split(" ", 1)[1]
    return auth_svc.decode_token(token)


def require_role(*roles):
    """Return a dependency that enforces specific roles."""
    def checker(user: dict = Depends(get_current_user)):
        if user.get("role") not in roles:
            raise HTTPException(403, "No tienes permisos para esta acción")
        return user
    return checker


require_admin = require_role("admin")
require_editor = require_role("admin", "editor")


# ── Pydantic schemas ─────────────────────────────────────────
class LoginIn(BaseModel):
    username: str
    password: str


class AssignmentIn(BaseModel):
    worker_id: int
    fecha: date
    mes: str
    terminal: Optional[str] = None
    hora_citacion: Optional[str] = None
    frente: str = "N/A"
    estado: str = "SIN_PROG"
    bodega: bool = False


class AssignmentUpdate(BaseModel):
    terminal: Optional[str] = None
    hora_citacion: Optional[str] = None
    frente: Optional[str] = None
    estado: Optional[str] = None
    bodega: Optional[bool] = None


class BulkAssignmentIn(BaseModel):
    assignments: list[AssignmentIn]


class DemandIn(BaseModel):
    fecha: str
    valor: float


class UserIn(BaseModel):
    username: str
    password: str
    role: str = "viewer"
    nombre: str = ""


class UserUpdate(BaseModel):
    password: Optional[str] = None
    role: Optional[str] = None
    nombre: Optional[str] = None
    activo: Optional[bool] = None


class WorkerIn(BaseModel):
    codigo: str
    n_lista: int
    nombre: str
    activo: bool = True


class WorkerUpdate(BaseModel):
    codigo: Optional[str] = None
    n_lista: Optional[int] = None
    nombre: Optional[str] = None
    activo: Optional[bool] = None


# ── Auth ─────────────────────────────────────────────────────
@router.post("/auth/login")
def login(data: LoginIn, db: Session = Depends(get_db)):
    result = auth_svc.authenticate(db, data.username, data.password)
    if not result:
        print("flag")
        raise HTTPException(401, "Credenciales inválidas")
    return result


@router.get("/auth/me")
def me(user: dict = Depends(get_current_user)):
    return user


# ── Users (admin only) ───────────────────────────────────────
@router.get("/users")
def list_users(db: Session = Depends(get_db), _=Depends(require_admin)):
    return auth_svc.get_all_users(db)


@router.post("/users")
def create_user(data: UserIn, db: Session = Depends(get_db), _=Depends(require_admin)):
    try:
        return auth_svc.create_user(db, data.username, data.password, data.role, data.nombre)
    except Exception as e:
        raise HTTPException(400, str(e))


@router.put("/users/{user_id}")
def update_user(user_id: int, data: UserUpdate, db: Session = Depends(get_db), _=Depends(require_admin)):
    payload = {k: v for k, v in data.model_dump().items() if v is not None}
    result = auth_svc.update_user(db, user_id, payload)
    if not result:
        raise HTTPException(404, "Usuario no encontrado")
    return result


@router.delete("/users/{user_id}")
def delete_user(user_id: int, db: Session = Depends(get_db), _=Depends(require_admin)):
    if not auth_svc.delete_user(db, user_id):
        raise HTTPException(404, "Usuario no encontrado")
    return {"ok": True}


# ── Workers (read = all, write = editor+) ─────────────────────
@router.get("/workers")
def list_workers(db: Session = Depends(get_db), _=Depends(get_current_user)):
    return wk_svc.get_all(db)


@router.get("/workers/{worker_id}")
def get_worker(worker_id: int, db: Session = Depends(get_db), _=Depends(get_current_user)):
    w = wk_svc.get_by_id(db, worker_id)
    if not w:
        raise HTTPException(404, "Worker not found")
    return w


@router.post("/workers")
def create_worker(data: WorkerIn, db: Session = Depends(get_db), _=Depends(require_editor)):
    return wk_svc.create(db, data.model_dump())


@router.put("/workers/{worker_id}")
def update_worker(worker_id: int, data: WorkerUpdate, db: Session = Depends(get_db), _=Depends(require_editor)):
    payload = {k: v for k, v in data.model_dump().items() if v is not None}
    if not payload:
        raise HTTPException(400, "No fields to update")
    w = wk_svc.update(db, worker_id, payload)
    if not w:
        raise HTTPException(404, "Worker not found")
    return w


@router.delete("/workers/{worker_id}")
def delete_worker(worker_id: int, db: Session = Depends(get_db), _=Depends(require_editor)):
    if not wk_svc.delete(db, worker_id):
        raise HTTPException(404, "Worker not found")
    return {"message": "Worker deleted"}


# ── Assignments (read = all, write = editor+) ─────────────────
@router.get("/assignments")
def list_assignments(
    fecha: Optional[str] = Query(None),
    mes: Optional[str] = Query(None),
    worker_id: Optional[int] = Query(None),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    _=Depends(get_current_user),
):
    if fecha:
        return asn_svc.get_by_date(db, fecha)
    if mes:
        return asn_svc.get_by_month(db, mes)
    if worker_id and start_date and end_date:
        return asn_svc.get_by_worker_and_date_range(db, worker_id, start_date, end_date)
    return {"error": "Provide fecha, mes, or worker_id with start_date and end_date parameters"}


@router.post("/assignments")
def create_assignment(data: AssignmentIn, db: Session = Depends(get_db), _=Depends(require_editor)):
    return asn_svc.upsert_assignment(
        db,
        data.worker_id,
        data.fecha,
        data.model_dump(exclude={"worker_id", "fecha"}),
    )


@router.put("/assignments/{assignment_id}")
def update_assignment(assignment_id: int, data: AssignmentUpdate, db: Session = Depends(get_db), _=Depends(require_editor)):
    payload = {k: v for k, v in data.model_dump().items() if v is not None}
    if not payload:
        raise HTTPException(400, "No fields to update")
    return asn_svc.update(db, assignment_id, payload)


@router.post("/assignments/bulk")
def bulk_create_assignments(data: BulkAssignmentIn, db: Session = Depends(get_db), _=Depends(require_editor)):
    rows = [a.model_dump() for a in data.assignments]
    return asn_svc.bulk_create(db, rows)


@router.get("/assignments/dates")
def get_date_range(db: Session = Depends(get_db), _=Depends(get_current_user)):
    return asn_svc.get_date_range(db)


# ── Demand (read = all, write = editor+) ──────────────────────
@router.get("/demand")
def list_demand(db: Session = Depends(get_db), _=Depends(get_current_user)):
    return dm_svc.get_all(db)


@router.post("/demand")
def upsert_demand(data: DemandIn, db: Session = Depends(get_db), _=Depends(require_editor)):
    return dm_svc.upsert(db, data.fecha, data.valor)


# ── Forecast (read only) ─────────────────────────────────────
@router.get("/forecast")
def get_forecast(db: Session = Depends(get_db), _=Depends(get_current_user)):
    return fc_svc.compute_forecast(db)


# ── Analytics (read only) ────────────────────────────────────
@router.get("/kpis")
def get_kpis(fecha: date, db: Session = Depends(get_db), _=Depends(get_current_user)):
    kpis = an_svc.compute_day_kpis(db, fecha)
    alerts = an_svc.compute_alerts(kpis)
    return {"kpis": kpis, "alerts": alerts}


@router.get("/distribution")
def get_distribution(fecha: date, db: Session = Depends(get_db), _=Depends(get_current_user)):
    return an_svc.compute_frente_distribution(db, fecha)


@router.get("/timeline")
def get_timeline(fecha: date, db: Session = Depends(get_db), _=Depends(get_current_user)):
    return an_svc.get_timeline(db, fecha)


# ── Export (read only) ───────────────────────────────────────
@router.get("/export/json")
def export_json(fecha: Optional[str] = None, db: Session = Depends(get_db), _=Depends(get_current_user)):
    data = {
        "workers": wk_svc.get_all(db),
        "demand": fc_svc.compute_forecast(db),
    }
    if fecha:
        data["assignments"] = asn_svc.get_by_date(db, fecha)
    return data
