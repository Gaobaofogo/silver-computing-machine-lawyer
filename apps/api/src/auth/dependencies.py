"""Dependencies do MVP: require_vinculo, current_user, auditoria middleware.

Tenant (ADR-0008 variante a): URLs flat; `escritorio_id` é resolvido do
primeiro vínculo do usuário logado (mais antigo por `created_at`), nunca do
payload. Admin global só atua em rotas de negócio mediante auto-vínculo
`advogado` (ADR-0008 D6); `logs_acesso.escritorio_id` fica nulo apenas em
operações globais de admin (sem vínculo)."""
from datetime import datetime, timezone
from typing import List
from uuid import UUID

from fastapi import Depends, HTTPException, Request
from sqlmodel import Session, select

from apps.api.src.infra.database import get_db, get_vinculo_by_user_escritorio
from apps.api.src.models.auth import Role, User
from apps.api.src.models.audit import LogsAcesso
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.src.services.auth import decode_token


def _resolve_escritorio_id(db: Session, user_id: UUID) -> str | None:
    """Primeiro vínculo do usuário (mais antigo), ou None (admin sem vínculo)."""
    vin = db.exec(
        select(VinculoEscritorio)
        .where(VinculoEscritorio.user_id == user_id)
        .order_by(VinculoEscritorio.created_at, VinculoEscritorio.vinculo_id)
    ).first()
    if vin is None:
        return None
    return str(vin.escritorio_id)


def current_user(request: Request, db: Session = Depends(get_db)):
    cookie = request.cookies.get("access_token")
    if not cookie:
        raise HTTPException(status_code=401, detail="nao autenticado")
    try:
        payload = decode_token(cookie)
    except Exception:
        raise HTTPException(status_code=401, detail="token invalido")
    try:
        u = db.get(User, UUID(payload["sub"]))
    except Exception:
        raise HTTPException(status_code=401, detail="usuario nao encontrado")
    if not u:
        raise HTTPException(status_code=401, detail="usuario nao encontrado")
    # Resolve escritório do vínculo do usuário logado (variante a).
    # Admin global sem vínculo: None (bypass só em operações globais de admin).
    escritorio_id = _resolve_escritorio_id(db, u.user_id)
    return {
        "user_id": str(u.user_id),
        "login": u.login,
        "nome": u.nome,
        "role": u.role.value,
        "escritorio_id": escritorio_id,
    }


def require_role(*allowed: str):
    """Guard de papel global (não é RBAC de tenant;ADR-0007 superseded nas rotas de negócio)."""
    def check(user=Depends(current_user)):
        if user["role"] not in allowed:
            raise HTTPException(status_code=403, detail="acesso negado")
        return user
    return check


NO_VINCULO_DETAIL = "sem vínculo com o escritório"


def require_vinculo(role: str | list[str] | None = None):
    """Dependency — exige vínculo com o escritório (tenant) e, opcionalmente,
    papel específico no vínculo (`advogado`/`assistente`).

    Admin global sem vínculo é rejeitado (403) em rotas de negócio: para
    operar ele se auto-vincula como `advogado` (ADR-0008 D6)."""
    def check(user=Depends(current_user)):
        if user["escritorio_id"] is None:
            raise HTTPException(status_code=403, detail=NO_VINCULO_DETAIL)

        if role is not None:
            allowed = role if isinstance(role, (list, tuple)) else [role]
            if user["role"] not in allowed:
                raise HTTPException(status_code=403, detail="papel inadequado para o escritório")

        return user

    return check


def require_vinculo_role(papel: str, detail: str):
    """Dependency — exige vínculo com o escritório do usuário com o `papel` dado.

    Lê `VinculoEscritorio.role` do escritório resolvido por `current_user`, e não o
    papel global do `User`: um admin global auto-vinculado como `advogado` passa."""
    def check(user=Depends(current_user), db: Session = Depends(get_db)):
        if user["escritorio_id"] is None:
            raise HTTPException(status_code=403, detail=NO_VINCULO_DETAIL)
        vinculo = get_vinculo_by_user_escritorio(db, user["user_id"], user["escritorio_id"])
        if vinculo is None:
            raise HTTPException(status_code=403, detail=NO_VINCULO_DETAIL)
        if vinculo.role != papel:
            raise HTTPException(status_code=403, detail=detail)
        return user

    return check


def middleware_log(request: Request, response_status: int):
    """Escreve uma linha em logs_acesso — usado pelo middleware.

    `escritorio_id` vem do vínculo do usuário logado, não do prefixo do path;
    nulo apenas em operações globais de admin (usuário sem vínculo)."""
    path = request.url.path
    if not _tracked_path(path):
        return
    user_id, role, escritorio_id = None, None, None
    try:
        cookie = request.cookies.get("access_token")
        if cookie:
            payload = decode_token(cookie)
            role = payload.get("role")
            try:
                user_id = UUID(payload["sub"])
            except Exception:
                user_id = None
    except Exception:
        role, user_id = None, None
    if user_id is not None:
        from apps.api.src.infra.database import engine as _engine
        with Session(_engine) as s:
            escritorio_id = _resolve_escritorio_id(s, user_id)
    from apps.api.src.infra.database import engine as _engine
    with Session(_engine) as s:
        s.add(LogsAcesso(
            ts=datetime.now(timezone.utc),
            ip=(request.client.host if request.client else None),
            user_id=user_id,
            role=role,
            escritorio_id=escritorio_id,
            op=request.method,
            path=path,
            status_code=response_status,
        ))
        s.commit()


def _tracked_path(path: str) -> bool:
    return path.startswith(("/clientes", "/reclamados", "/processos", "/movimentos", "/reports"))
