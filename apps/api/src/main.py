import os
from fastapi import FastAPI, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
from sqlmodel import Session

app = FastAPI(title="Judis-Advocacia API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

from apps.api.src.schemas.cliente import ClienteSchema
from apps.api.src.schemas.escritorio import EscritorioSchema
from apps.api.src.schemas.processo import MovimentoProcessualSchema, ProcessoSchema
from apps.api.src.schemas.reclamado import ReclamadoSchema
from apps.api.src.infra.database import (
    create_movimento, create_processo, delete_processo, get_db, get_processo, list_movimentos,
    list_processos,
    create_cliente, delete_cliente, get_cliente, update_cliente,
    create_reclamado, delete_reclamado, get_reclamado, update_reclamado,
    cliente_to_dict, reclamado_to_dict,
    movimento_to_dict, processo_to_dict, update_processo,
    get_escritorio, list_vinculos_by_escritorio,
    create_escritorio, escritorio_to_dict, vinculo_to_dict,
)
from apps.api.src.models.cliente import StatusCliente  # exposto para testes
from apps.api.src.models.auth import Role as UserRole
from apps.api.src.auth.dependencies import require_vinculo, current_user, require_role, middleware_log
from apps.api.src.models.processo import Processo
from apps.api.src.middleware.lgpd_audit import LGPDAuditMiddleware
from apps.api.src.services.auth import (
    decode_token, encode_token, get_user_by_login, hash_password, verify_password,
)
from decimal import Decimal
from fastapi import Request
from fastapi.responses import JSONResponse
from apps.api.src.utils.lgpd_mask import mascara_cpf, mascara_cnpj, mascara_reclamado

app.add_middleware(LGPDAuditMiddleware)

# DDL idempotente no boot (create_all é "IF NOT EXISTS") — garante logs_acesso e demais tabelas
from apps.api.src.infra.database import init_db as _init_db
try:
    _init_db()
except Exception:
    # nunca derruba o boot por DDL; erros aparecem no primeiro acesso
    pass


def _tenant_matches(row_escritorio_id, user) -> bool:
    """True se o registro pertence ao escritório do usuário logado (comparação por str)."""
    return user.get("escritorio_id") is not None and str(row_escritorio_id) == str(user["escritorio_id"])


def _membro_ou_admin(user, escritorio_id: str, db) -> bool:
    """Admin global, ou usuário com vínculo (membro) no escritório."""
    if user["role"] == "admin":
        return True
    from apps.api.src.models.vinculo import VinculoEscritorio
    from apps.api.src.infra.database import list_vinculos_by_user
    uid = user["user_id"]
    for v in list_vinculos_by_user(db, uid):
        if str(v.escritorio_id) == str(escritorio_id):
            return True
    return False

# Rotas Cliente — tenant resolve do vínculo do usuário logado
@app.post("/clientes", status_code=201, dependencies=[Depends(require_vinculo())])
def criar_cliente(cliente: ClienteSchema, user=Depends(current_user), db: Session = Depends(get_db)):
    """ADR-0001: Cliente sempre PF; CPF via middleware LGPD."""
    row = create_cliente(db, cliente, user["escritorio_id"])
    body = {"status": "criado", "cliente": {**cliente_to_dict(row), "id": str(row.cliente_id)}}
    if user["role"] == "assistente":
        body["cliente"]["cpf"] = mascara_cpf(body["cliente"]["cpf"])
    return body

@app.get("/clientes/{id}", dependencies=[Depends(require_vinculo())])
def consultar_cliente(id: str, user=Depends(current_user), db: Session = Depends(get_db)):
    row = get_cliente(db, id)
    if row is None:
        raise HTTPException(status_code=404, detail="cliente nao encontrado")
    # Isolamento cross-tenant: 404 se registro pertencer a outro escritório
    if not _tenant_matches(row.escritorio_id, user):
        raise HTTPException(status_code=404, detail="cliente nao encontrado")
    body = {"status": "consultado", "cliente": {**cliente_to_dict(row), "id": str(row.cliente_id)}}
    if user["role"] == "assistente":
        body["cliente"]["cpf"] = mascara_cpf(body["cliente"]["cpf"])
    return body

@app.put("/clientes/{id}", dependencies=[Depends(require_vinculo())])
def atualizar_cliente(id: str, cliente: ClienteSchema, user=Depends(current_user), db: Session = Depends(get_db)):
    if user["role"] == "assistente":
        current = get_cliente(db, id)
        if current is None:
            raise HTTPException(status_code=404, detail="cliente nao encontrado")
        if not _tenant_matches(current.escritorio_id, user):
            raise HTTPException(status_code=404, detail="cliente nao encontrado")
        if cliente.cpf and cliente.cpf != current.cpf:
            raise HTTPException(status_code=403, detail="assistente nao pode alterar CPF")
    row = update_cliente(db, id, cliente, user["escritorio_id"])
    if row is None:
        raise HTTPException(status_code=404, detail="cliente nao encontrado")
    body = {"status": "atualizado", "cliente": {**cliente_to_dict(row), "id": str(row.cliente_id)}}
    if user["role"] == "assistente":
        body["cliente"]["cpf"] = mascara_cpf(body["cliente"]["cpf"])
    return body

@app.delete("/clientes/{id}", dependencies=[Depends(require_vinculo()), Depends(require_role("advogado", "admin"))])
def deletar_cliente(id: str, user=Depends(current_user), db: Session = Depends(get_db)):
    ok = delete_cliente(db, id, user["escritorio_id"])
    if not ok:
        raise HTTPException(status_code=404, detail="cliente nao encontrado")
    return {"status": "deletado", "cliente": {"id": id}}

# Rotas Reclamado — tenant resolve do vínculo do usuário logado
@app.post("/reclamados", status_code=201, dependencies=[Depends(require_vinculo())])
def criar_reclamado(r: ReclamadoSchema, user=Depends(current_user), db: Session = Depends(get_db)):
    row = create_reclamado(db, r, user["escritorio_id"])
    body = {"status": "criado", "reclamado": {**reclamado_to_dict(row), "id": str(row.reclamado_id)}}
    if user["role"] == "assistente":
        body["reclamado"] = mascara_reclamado(body["reclamado"])
    return body

@app.get("/reclamados/{id}", dependencies=[Depends(require_vinculo())])
def consultar_reclamado(id: str, user=Depends(current_user), db: Session = Depends(get_db)):
    row = get_reclamado(db, id)
    if row is None:
        raise HTTPException(status_code=404, detail="reclamado nao encontrado")
    if not _tenant_matches(row.escritorio_id, user):
        raise HTTPException(status_code=404, detail="reclamado nao encontrado")
    body = {"status": "consultado", "reclamado": {**reclamado_to_dict(row), "id": str(row.reclamado_id)}}
    if user["role"] == "assistente":
        body["reclamado"] = mascara_reclamado(body["reclamado"])
    return body

@app.put("/reclamados/{id}", dependencies=[Depends(require_vinculo())])
def atualizar_reclamado(id: str, r: ReclamadoSchema, user=Depends(current_user), db: Session = Depends(get_db)):
    row = update_reclamado(db, id, r, user["escritorio_id"])
    if row is None:
        raise HTTPException(status_code=404, detail="reclamado nao encontrado")
    body = {"status": "atualizado", "reclamado": {**reclamado_to_dict(row), "id": str(row.reclamado_id)}}
    if user["role"] == "assistente":
        body["reclamado"] = mascara_reclamado(body["reclamado"])
    return body

@app.delete("/reclamados/{id}", dependencies=[Depends(require_vinculo()), Depends(require_role("advogado", "admin"))])
def deletar_reclamado(id: str, user=Depends(current_user), db: Session = Depends(get_db)):
    ok = delete_reclamado(db, id, user["escritorio_id"])
    if not ok:
        raise HTTPException(status_code=404, detail="reclamado nao encontrado")
    return {"status": "deletado", "reclamado": {"id": id}}

# Rotas Processo — tenant resolve do vínculo do usuário logado
@app.post("/processos", status_code=201, dependencies=[Depends(require_vinculo())])
def criar_processo(p: ProcessoSchema, user=Depends(current_user), db: Session = Depends(get_db)):
    row = create_processo(db, p, user["escritorio_id"])
    return {"status": "criado", "processo": {**processo_to_dict(row), "id": row.processo_id}}

@app.get("/processos", dependencies=[Depends(require_vinculo())])
def listar_processos(
    area: str | None = None,
    rito: str | None = None,
    data_autuacao_de: str | None = None,
    data_autuacao_ate: str | None = None,
    id_reclamado: str | None = None,
    user=Depends(current_user),
    db: Session = Depends(get_db),
):
    """Lista processos do tenant com filtros (spec.md:24,46)."""
    from datetime import date as _date
    from apps.api.src.models.processo import Area, Rito
    de = ate = None
    for nome, valor in (("de", data_autuacao_de), ("ate", data_autuacao_ate)):
        if valor:
            try:
                parseado = _date.fromisoformat(valor)
            except ValueError:
                raise HTTPException(status_code=400, detail=f"data_autuacao_{nome} invalida (YYYY-MM-DD)")
            if nome == "de":
                de = parseado
            else:
                ate = parseado
    if de and ate and de > ate:
        raise HTTPException(status_code=400, detail="data_autuacao_de nao pode ser maior que data_autuacao_ate")
    area_enum = None
    if area is not None:
        try:
            area_enum = Area(area)
        except ValueError:
            raise HTTPException(status_code=400, detail="area invalida")
    rito_enum = None
    if rito is not None:
        try:
            rito_enum = Rito(rito)
        except ValueError:
            raise HTTPException(status_code=400, detail="rito invalida")
    rows = list_processos(
        db, user["escritorio_id"], area=area_enum, rito=rito_enum,
        data_autuacao_de=de, data_autuacao_ate=ate, id_reclamado=id_reclamado,
    )
    processos = []
    for row in rows:
        item = {**processo_to_dict(row), "id": row.processo_id}
        if user["role"] == "assistente":
            item.pop("valor_causa", None)
        processos.append(item)
    return {"status": "listado", "processos": processos}

@app.get("/processos/{id}", dependencies=[Depends(require_vinculo())])
def consultar_processo(id: str, user=Depends(current_user), db: Session = Depends(get_db)):
    row = get_processo(db, id)
    if row is None:
        raise HTTPException(status_code=404, detail="processo nao encontrado")
    if not _tenant_matches(row.id_escritorio, user):
        raise HTTPException(status_code=404, detail="processo nao encontrado")
    return {"status": "consultado", "processo": {**processo_to_dict(row), "id": row.processo_id}}

@app.put("/processos/{id}", dependencies=[Depends(require_vinculo())])
def atualizar_processo(id: str, p: ProcessoSchema, request: Request, user=Depends(current_user), db: Session = Depends(get_db)):
    current = get_processo(db, id)
    if current is None or not _tenant_matches(current.id_escritorio, user):
        raise HTTPException(status_code=404, detail="processo nao encontrado")
    valor_alterado = Decimal(str(p.valor_causa)) != current.valor_causa
    if user["role"] == "assistente" and valor_alterado:
        raise HTTPException(status_code=403, detail="assistente nao pode alterar valor da causa")
    row = update_processo(db, id, p, user["escritorio_id"])
    if row is None:
        raise HTTPException(status_code=404, detail="processo nao encontrado")
    if valor_alterado:
        _log_operacao_sensivel(db, request, user, "PUT_VALOR_CAUSA")
    return {"status": "atualizado", "processo": {**processo_to_dict(row), "id": row.processo_id}}


def _log_operacao_sensivel(db: Session, request: Request, user: dict, op: str):
    """logs_acesso: operação sensível (alteração de valor_causa) com op detalhado."""
    from datetime import datetime, timezone
    from uuid import UUID
    from apps.api.src.models.audit import LogsAcesso
    try:
        sub = user.get("user_id") or user.get("sub")
        try:
            uid = UUID(str(sub)) if sub else None
        except Exception:
            uid = None
        db.add(LogsAcesso(
            ts=datetime.now(timezone.utc),
            ip=(request.client.host if request.client else None),
            user_id=uid,
            role=user.get("role"),
            escritorio_id=user.get("escritorio_id"),
            op=op,
            path=request.url.path,
            status_code=200,
        ))
        db.commit()
    except Exception:
        # auditoria nunca derruba a request (mesma política do middleware LGPD)
        db.rollback()

@app.delete("/processos/{id}", dependencies=[Depends(require_vinculo()), Depends(require_role("advogado", "admin"))])
def deletar_processo(id: str, user=Depends(current_user), db: Session = Depends(get_db)):
    ok = delete_processo(db, id, user["escritorio_id"])
    if not ok:
        raise HTTPException(status_code=404, detail="processo nao encontrado")
    return {"status": "deletado", "processo": {"id": id}}

# Rotas MovimentoProcessual — tenant resolve do vínculo do usuário logado
@app.post("/movimentos", status_code=201, dependencies=[Depends(require_vinculo())])
def criar_movimento(m: MovimentoProcessualSchema, user=Depends(current_user), db: Session = Depends(get_db)):
    from apps.api.src.services.processo import transicionar_status
    from apps.api.src.models.processo import Processo as _ProcModel, StatusProcesso as _SP
    payload = MovimentoProcessualSchema.model_validate(m.model_dump())
    proc = get_processo(db, str(payload.processo_id))
    if proc is None or not _tenant_matches(proc.id_escritorio, user):
        raise HTTPException(status_code=404, detail="processo nao encontrado")
    if payload.status_novo is not None:
        try:
            target = transicionar_status(proc.status, payload.status_novo)
        except ValueError as exc:
            raise HTTPException(status_code=409, detail=str(exc))
        if target != proc.status:
            proc.status = target
            from datetime import datetime as _dt
            proc.updated_at = _dt.now().astimezone()
    row = create_movimento(db, payload)
    return {"status": "criado", "movimento": {**movimento_to_dict(row), "id": row.movimento_id}}

@app.get("/movimentos", dependencies=[Depends(require_vinculo())])
def listar_movimentos(processo_id: str | None = None, user=Depends(current_user), db: Session = Depends(get_db)):
    rows = list_movimentos(db, processo_id, user["escritorio_id"])
    return {"status": "listado", "movimentos": [movimento_to_dict(r) for r in rows]}

# Rotas Escritório/Vínculo (ADR-0008) — admin global OU membro do escritório
@app.post("/escritorios", status_code=201, dependencies=[Depends(require_role("admin"))])
def criar_escritorio(payload: EscritorioSchema, db: Session = Depends(get_db)):
    row = create_escritorio(db, payload)
    return {"status": "criado", "escritorio": {**escritorio_to_dict(row), "id": str(row.escritorio_id)}}

@app.get("/escritorios/{id}", dependencies=[Depends(current_user)])
def consultar_escritorio(id: str, user=Depends(current_user), db: Session = Depends(get_db)):
    row = get_escritorio(db, id)
    if row is None or not _membro_ou_admin(user, id, db):
        raise HTTPException(status_code=404, detail="escritorio nao encontrado")
    return {"status": "consultado", "escritorio": escritorio_to_dict(row)}

@app.get("/vinculos/escritorio/{id}", dependencies=[Depends(current_user)])
def listar_vinculos_escritorio(id: str, user=Depends(current_user), db: Session = Depends(get_db)):
    if not _membro_ou_admin(user, id, db):
        raise HTTPException(status_code=404, detail="escritorio nao encontrado")
    rows = list_vinculos_by_escritorio(db, id)
    return {"status": "listado", "vinculos": [vinculo_to_dict(r) for r in rows]}

@app.post("/auth/login")
def auth_login(payload: dict, response: JSONResponse = None, db: Session = Depends(get_db)):
    login = str(payload.get("login", "") or "")
    password = str(payload.get("password", "") or "")
    if not login or not password:
        raise HTTPException(status_code=400, detail="login/password obrigatorios")
    user = get_user_by_login(db, login)
    if user is None or not verify_password(password, user.senha_hash):
        raise HTTPException(status_code=401, detail="credenciais invalidas")
    token = encode_token(user.user_id, user.nome, user.role.value)
    secure = (os.getenv("COOKIE_SECURE", "true").lower() != "false")
    resp = JSONResponse({"user": {"login": user.login, "nome": user.nome, "role": user.role.value}})
    resp.set_cookie(
        "access_token", token,
        httponly=True, samesite="strict", secure=secure,
        max_age=28800, path="/",
    )
    return resp

@app.get("/me")
def me(request: Request, db: Session = Depends(get_db)):
    cookie = request.cookies.get("access_token")
    if not cookie:
        raise HTTPException(status_code=401, detail="nao autenticado")
    try:
        payload = decode_token(cookie)
    except Exception:
        raise HTTPException(status_code=401, detail="token invalido")
    return {"sub": payload["sub"], "nome": payload["nome"], "role": payload["role"]}

@app.get("/health")
def health():
    return {"status": "ok", "project": "judis-advocacia"}

@app.get("/admin/logs_acesso", dependencies=[Depends(require_role("admin"))])
def admin_logs_acesso(db: Session = Depends(get_db)):
    """LogsAcesso — somente Administrador (ADR-0007)."""
    from sqlmodel import select
    from apps.api.src.models.audit import LogsAcesso
    rows = list(db.exec(select(LogsAcesso).order_by(LogsAcesso.ts.desc())))
    logs = [
        {
            "ts": r.ts.isoformat() if r.ts else None,
            "ip": r.ip,
            "user_id": str(r.user_id) if r.user_id else None,
            "role": r.role,
            "escritorio_id": r.escritorio_id,
            "op": r.op,
            "path": r.path,
            "status_code": r.status_code,
        }
        for r in rows
    ]
    return {"status": "ok", "logs": logs}
