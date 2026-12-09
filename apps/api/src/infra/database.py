def _as_uuid(value):
    """Converte str/UUID para UUID (tenant ids chegam como str do request)."""
    from uuid import UUID
    if isinstance(value, UUID):
        return value
    try:
        return UUID(str(value))
    except (ValueError, AttributeError, TypeError):
        return None


"""Infra de persistência — engine, sessão e DDL baseado em SQLModel.

Em produção `DATABASE_URL` (docker-compose) → Postgres.
Em testes, default in-memory SQLite com `StaticPool` para compartilhar o banco
entre conexões da mesma thread."""
import os
from decimal import Decimal
from datetime import date, datetime
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine, select

SQLITE_DEFAULT = "sqlite://"
URL = os.getenv("DATABASE_URL", SQLITE_DEFAULT)

IS_SQLITE = URL.startswith("sqlite")

engine = create_engine(
    URL,
    echo=False,
    connect_args={"check_same_thread": False} if IS_SQLITE else {},
    poolclass=StaticPool if IS_SQLITE else None,
)


def init_db() -> None:
    """Cria todas as tabelas registradas nos modelos SQLModel."""
    from apps.api.src.models import auth, cliente, processo, reclamado, escritorio, vinculo, audit  # noqa: F401

    SQLModel.metadata.create_all(engine)


def drop_db() -> None:
    from apps.api.src.models import auth, cliente, processo, reclamado, escritorio, vinculo, audit  # noqa: F401

    SQLModel.metadata.drop_all(engine)


def get_db():
    """FastAPI Dependency — yield Session; caller disposes."""
    with Session(engine) as session:
        yield session


# ------------------------------------------------------------------
# Helpers de persistência (consumo por rotas FastAPI)
# ------------------------------------------------------------------
def create_processo(session, payload, escritorio_id):
    from apps.api.src.models.processo import Processo
    row = Processo(
        id_cliente=payload.id_cliente,
        id_escritorio=_as_uuid(escritorio_id),
        id_reclamado=payload.id_reclamado,
        numero_processo=payload.numero_processo,
        data_autua=payload.data_autua,
        id_area=payload.id_area,
        id_rito=payload.id_rito,
        status=payload.status,
        observacao=payload.observacao,
    )
    if payload.valor_causa is not None:
        row.valor_causa = Decimal(str(payload.valor_causa))
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


def list_processos(
    session,
    escritorio_id,
    area=None,
    rito=None,
    status=None,
    data_autuacao_de=None,
    data_autuacao_ate=None,
    id_reclamado=None,
):
    from apps.api.src.models.processo import Processo
    from uuid import UUID
    stmt = select(Processo).where(Processo.id_escritorio == _as_uuid(escritorio_id))
    if area is not None:
        stmt = stmt.where(Processo.id_area == area)
    if rito is not None:
        stmt = stmt.where(Processo.id_rito == rito)
    if status is not None:
        stmt = stmt.where(Processo.status == status)
    if data_autuacao_de is not None:
        stmt = stmt.where(Processo.data_autua >= data_autuacao_de)
    if data_autuacao_ate is not None:
        stmt = stmt.where(Processo.data_autua <= data_autuacao_ate)
    if id_reclamado is not None:
        try:
            rid = UUID(str(id_reclamado))
        except ValueError:
            rid = None
        if rid is not None:
            stmt = stmt.where(Processo.id_reclamado == rid)
        else:
            stmt = stmt.where(False)
    return list(session.exec(stmt.order_by(Processo.created_at)))


def list_processos_do_cliente(session, escritorio_id, cliente_id):
    """Processos de um Cliente no tenant, com o Reclamado de cada um (ou None).

    Ordem: data de autuação decrescente (nulas por último), depois criação decrescente.
    """
    from apps.api.src.models.processo import Processo
    from apps.api.src.models.reclamado import Reclamado
    stmt = (
        select(Processo, Reclamado)
        .join(Reclamado, Reclamado.reclamado_id == Processo.id_reclamado, isouter=True)
        .where(Processo.id_escritorio == _as_uuid(escritorio_id))
        .where(Processo.id_cliente == _as_uuid(cliente_id))
        .order_by(
            Processo.data_autua.is_(None),
            Processo.data_autua.desc(),
            Processo.created_at.desc(),
        )
    )
    return list(session.exec(stmt))


def get_processo(session, processo_id: str):
    from apps.api.src.models.processo import Processo
    from uuid import UUID
    try:
        pid = UUID(processo_id)
    except ValueError:
        return None
    try:
        return session.get(Processo, pid)
    except Exception:
        return None


def update_processo(session, processo_id: str, payload, escritorio_id=None):
    from apps.api.src.models.processo import Processo
    from uuid import UUID
    try:
        pid = UUID(processo_id)
    except ValueError:
        return None
    row = session.get(Processo, pid)
    if row is None:
        return None
    if not _pertence_ao_escritorio(row.id_escritorio, escritorio_id):
        return None
    row.id_cliente = payload.id_cliente
    row.id_escritorio = row.id_escritorio  # tenant imutável (ADR-0008)
    row.id_reclamado = payload.id_reclamado
    row.numero_processo = payload.numero_processo
    row.data_autua = payload.data_autua
    row.valor_causa = Decimal(str(payload.valor_causa))
    row.id_area = payload.id_area
    row.id_rito = payload.id_rito
    row.status = payload.status
    row.observacao = payload.observacao
    row.updated_at = datetime.now().astimezone()
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


def delete_processo(session, processo_id: str, escritorio_id=None) -> bool:
    from apps.api.src.models.processo import Processo
    from uuid import UUID
    try:
        pid = UUID(processo_id)
    except ValueError:
        return False
    row = session.get(Processo, pid)
    if row is None:
        return False
    if not _pertence_ao_escritorio(row.id_escritorio, escritorio_id):
        return False
    session.delete(row)
    session.commit()
    return True


def create_movimento(session, payload):
    from apps.api.src.models.processo import MovimentoProcessual
    row = MovimentoProcessual(
        processo_id=payload.processo_id,
        data_movimento=payload.data_movimento,
        tipo=payload.tipo,
        descricao=payload.descricao,
        status_anterior=payload.status_anterior,
        status_novo=payload.status_novo,
    )
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


def list_movimentos(session, processo_id=None, escritorio_id=None):
    from apps.api.src.models.processo import MovimentoProcessual, Processo
    from uuid import UUID
    if escritorio_id is not None:
        try:
            eid = UUID(str(escritorio_id))
        except ValueError:
            return []
        stmt = (
            select(MovimentoProcessual)
            .join(Processo, Processo.processo_id == MovimentoProcessual.processo_id)
            .where(Processo.id_escritorio == eid)
        )
        if processo_id is not None:
            try:
                pid = UUID(processo_id)
            except ValueError:
                return []
            stmt = stmt.where(MovimentoProcessual.processo_id == pid)
        return list(session.exec(stmt))
    stmt = select(MovimentoProcessual)
    if processo_id is not None:
        try:
            pid = UUID(processo_id)
        except ValueError:
            return []
        stmt = stmt.where(MovimentoProcessual.processo_id == pid)
    return list(session.exec(stmt))


def processo_to_dict(row) -> dict:
    area_val = row.id_area.value if hasattr(row.id_area, "value") else str(row.id_area)
    rito_val = row.id_rito.value if hasattr(row.id_rito, "value") else str(row.id_rito)
    status_val = row.status.value if hasattr(row.status, "value") else str(row.status)
    return {
        "processo_id": str(row.processo_id),
        "id_cliente": str(row.id_cliente),
        "id_reclamado": str(row.id_reclamado),
        "numero_processo": row.numero_processo,
        "data_autua": row.data_autua.isoformat() if row.data_autua else None,
        "valor_causa": str(row.valor_causa),
        "id_area": area_val,
        "id_rito": rito_val,
        "status": status_val,
        "observacao": row.observacao,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


def movimento_to_dict(row) -> dict:
    status_val = row.status_novo.value if (row.status_novo and hasattr(row.status_novo, "value")) else str(row.status_novo)
    status_a_val = row.status_anterior.value if (row.status_anterior and hasattr(row.status_anterior, "value")) else str(row.status_anterior)
    return {
        "movimento_id": str(row.movimento_id),
        "processo_id": str(row.processo_id),
        "data_movimento": row.data_movimento.isoformat() if row.data_movimento else None,
        "tipo": row.tipo,
        "descricao": row.descricao,
        "status_anterior": status_a_val,
        "status_novo": status_val,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }




def _endereco_to_dict(endereco) -> dict | None:
    if endereco is None:
        return None
    if isinstance(endereco, dict):
        data = dict(endereco)
    else:
        data = endereco.model_dump(mode="json") if hasattr(endereco, "model_dump") else dict(endereco)
    uf = data.get("uf")
    if hasattr(uf, "value"):
        data["uf"] = uf.value
    return data


def _endereco_for_payload(payload_endereco) -> dict:
    return _endereco_to_dict(payload_endereco)

# ------------------------------------------------------------------
# Cliente helpers
# ------------------------------------------------------------------

# ------------------------------------------------------------------
# Criptografia em repouso (ADR-0009) — helper único services/crypto.py
# ------------------------------------------------------------------
def _enc_sensivel(v):
    if v is None:
        return v
    from apps.api.src.services.crypto import encrypt, is_encrypted
    return v if is_encrypted(v) else encrypt(v)


def _dec_sensivel(v):
    if v is None:
        return v
    from apps.api.src.services.crypto import decrypt, is_encrypted
    return decrypt(v) if is_encrypted(v) else v


class SensitiveDataError(Exception):
    """Um campo sensível cifrado (ADR-0009) não pôde ser decifrado."""


def decrypt_sensitive(v):
    """Wrapper público de `_dec_sensivel` que traduz falhas de decifração."""
    try:
        return _dec_sensivel(v)
    except Exception as exc:  # InvalidTag, base64 inválido, chave ausente…
        raise SensitiveDataError(type(exc).__name__) from exc


def create_cliente(session, payload, escritorio_id):
    from apps.api.src.models.cliente import Cliente
    row = Cliente(
        escritorio_id=_as_uuid(escritorio_id),
        nome_completo=payload.nome_completo,
        cpf=_enc_sensivel(payload.cpf),
        telefone=payload.telefone,
        email=payload.email,
        endereco=_endereco_for_payload(payload.endereco),
        estado_civil=payload.estado_civil,
        status=payload.status,
        observacao=payload.observacao,
        profissao=payload.profissao,
    )
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


def get_cliente(session, cliente_id):
    from apps.api.src.models.cliente import Cliente
    from uuid import UUID
    try:
        cid = UUID(str(cliente_id))
    except ValueError:
        return None
    return session.get(Cliente, cid)


def _pertence_ao_escritorio(row_escritorio_id, escritorio_id) -> bool:
    """Isolamento cross-tenant: True se o registro pertence ao escritório dado."""
    from uuid import UUID
    if escritorio_id is None:
        return True
    try:
        eid = UUID(str(escritorio_id))
    except ValueError:
        return False
    return row_escritorio_id == eid


def update_cliente(session, cliente_id, payload, escritorio_id=None):
    from apps.api.src.models.cliente import Cliente
    from uuid import UUID
    try:
        cid = UUID(str(cliente_id))
    except ValueError:
        return None
    row = session.get(Cliente, cid)
    if row is None:
        return None
    if not _pertence_ao_escritorio(row.escritorio_id, escritorio_id):
        return None
    row.nome_completo = payload.nome_completo
    row.cpf = _enc_sensivel(payload.cpf)
    row.escritorio_id = row.escritorio_id  # tenant imutável (ADR-0008)
    row.telefone = payload.telefone
    row.email = payload.email
    row.endereco = _endereco_for_payload(payload.endereco)
    row.estado_civil = payload.estado_civil
    row.status = payload.status
    row.observacao = payload.observacao
    row.updated_at = datetime.now().astimezone()
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


def delete_cliente(session, cliente_id, escritorio_id=None) -> bool:
    from apps.api.src.models.cliente import Cliente
    from uuid import UUID
    try:
        cid = UUID(str(cliente_id))
    except ValueError:
        return False
    row = session.get(Cliente, cid)
    if row is None:
        return False
    if not _pertence_ao_escritorio(row.escritorio_id, escritorio_id):
        return False
    session.delete(row)
    session.commit()
    return True


def cliente_to_dict(row) -> dict:
    endereco_dict = _endereco_to_dict(row.endereco)
    return {
        "cliente_id": str(row.cliente_id),
        "nome_completo": row.nome_completo,
        "cpf": _dec_sensivel(row.cpf),
        "telefone": row.telefone,
        "email": row.email,
        "endereco": endereco_dict,
        "estado_civil": row.estado_civil.value if hasattr(row.estado_civil, "value") else str(row.estado_civil),
        "status": row.status.value if hasattr(row.status, "value") else str(row.status),
        "observacao": row.observacao,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


# ------------------------------------------------------------------
# Reclamado helpers
# ------------------------------------------------------------------
def create_reclamado(session, payload, escritorio_id):
    from apps.api.src.models.reclamado import Reclamado
    row = Reclamado(
        escritorio_id=_as_uuid(escritorio_id),
        tipo=payload.tipo,
        cpf=_enc_sensivel(payload.cpf),
        cnpj=_enc_sensivel(payload.cnpj),
        razao=payload.razao,
        nome=payload.nome,
        endereco=_endereco_for_payload(payload.endereco),
    )
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


def get_reclamado(session, reclamado_id):
    from apps.api.src.models.reclamado import Reclamado
    from uuid import UUID
    try:
        rid = UUID(str(reclamado_id))
    except ValueError:
        return None
    return session.get(Reclamado, rid)


def update_reclamado(session, reclamado_id, payload, escritorio_id=None):
    from apps.api.src.models.reclamado import Reclamado
    from uuid import UUID
    try:
        rid = UUID(str(reclamado_id))
    except ValueError:
        return None
    row = session.get(Reclamado, rid)
    if row is None:
        return None
    if not _pertence_ao_escritorio(row.escritorio_id, escritorio_id):
        return None
    row.tipo = payload.tipo
    row.cpf = _enc_sensivel(payload.cpf)
    row.cnpj = _enc_sensivel(payload.cnpj)
    row.razao = payload.razao
    row.nome = payload.nome
    row.endereco = _endereco_for_payload(payload.endereco)
    row.updated_at = datetime.now().astimezone()
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


def delete_reclamado(session, reclamado_id, escritorio_id=None) -> bool:
    from apps.api.src.models.reclamado import Reclamado
    from uuid import UUID
    try:
        rid = UUID(str(reclamado_id))
    except ValueError:
        return False
    row = session.get(Reclamado, rid)
    if row is None:
        return False
    if not _pertence_ao_escritorio(row.escritorio_id, escritorio_id):
        return False
    session.delete(row)
    session.commit()
    return True


def reclamado_to_dict(row) -> dict:
    endereco_dict = _endereco_to_dict(row.endereco)
    return {
        "reclamado_id": str(row.reclamado_id),
        "tipo": row.tipo,
        "cpf": _dec_sensivel(row.cpf),
        "cnpj": _dec_sensivel(row.cnpj),
        "razao": row.razao,
        "nome": row.nome,
        "endereco": endereco_dict,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }

# ------------------------------------------------------------------
# Helpers de Escritório e Vínculo (ADR-0008)
# ------------------------------------------------------------------
def create_escritorio(session, payload):
    from apps.api.src.models.escritorio import Escritorio
    row = Escritorio(
        razao_social=payload.razao_social,
        nome_fantasia=payload.nome_fantasia,
        cnpj=_enc_sensivel(payload.cnpj),
        endereco=payload.endereco,
        telefone=payload.telefone,
        email=payload.email,
        responsavel_id=payload.responsavel_id,
    )
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


def get_escritorio(session, escritorio_id):
    from apps.api.src.models.escritorio import Escritorio
    from uuid import UUID
    try:
        eid = UUID(str(escritorio_id))
    except Exception:
        return None
    try:
        return session.get(Escritorio, eid)
    except Exception:
        return None


def update_escritorio(session, escritorio_id, payload):
    from apps.api.src.models.escritorio import Escritorio
    from uuid import UUID
    try:
        eid = UUID(str(escritorio_id))
    except Exception:
        return None
    row = session.get(Escritorio, eid)
    if row is None:
        return None
    row.razao_social = payload.razao_social
    row.nome_fantasia = payload.nome_fantasia
    row.cnpj = _enc_sensivel(payload.cnpj)
    row.endereco = payload.endereco
    row.telefone = payload.telefone
    row.email = payload.email
    row.responsavel_id = payload.responsavel_id
    row.updated_at = datetime.now().astimezone()
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


def delete_escritorio(session, escritorio_id) -> bool:
    from apps.api.src.models.escritorio import Escritorio
    from uuid import UUID
    try:
        eid = UUID(str(escritorio_id))
    except Exception:
        return False
    row = session.get(Escritorio, eid)
    if row is None:
        return False
    session.delete(row)
    session.commit()
    return True


def list_escritorios(session, ids=None) -> list:
    from apps.api.src.models.escritorio import Escritorio
    from sqlmodel import select
    if ids is not None:
        from uuid import UUID
        try:
            uuids = [UUID(str(i)) for i in ids]
        except Exception:
            return []
        return list(session.exec(select(Escritorio).where(Escritorio.escritorio_id.in_(uuids))))
    return list(session.exec(select(Escritorio)))


def escritorio_to_dict(row) -> dict:
    return {
        "escritorio_id": str(row.escritorio_id),
        "razao_social": row.razao_social,
        "nome_fantasia": row.nome_fantasia,
        "cnpj": _dec_sensivel(row.cnpj),
        "endereco": row.endereco,
        "telefone": row.telefone,
        "email": row.email,
        "responsavel_id": str(row.responsavel_id),
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


def get_user(session, user_id):
    from apps.api.src.models.auth import User
    from uuid import UUID
    try:
        uid = UUID(str(user_id))
    except Exception:
        return None
    return session.get(User, uid)


def create_vinculo(session, payload):
    from apps.api.src.models.vinculo import VinculoEscritorio
    row = VinculoEscritorio(
        user_id=payload.user_id,
        escritorio_id=payload.escritorio_id,
        role=payload.role,
    )
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


def get_vinculo(session, vinculo_id):
    from apps.api.src.models.vinculo import VinculoEscritorio
    from uuid import UUID
    try:
        vid = UUID(str(vinculo_id))
    except Exception:
        return None
    row = session.get(VinculoEscritorio, vid)
    return row


def list_vinculos_by_escritorio(session, escritorio_id):
    from apps.api.src.models.vinculo import VinculoEscritorio
    from sqlmodel import select
    from uuid import UUID
    try:
        eid = UUID(str(escritorio_id))
    except Exception:
        return []
    return list(session.exec(select(VinculoEscritorio).where(VinculoEscritorio.escritorio_id == eid)))


def list_vinculos_by_user(session, user_id):
    from apps.api.src.models.vinculo import VinculoEscritorio
    from sqlmodel import select
    from uuid import UUID
    try:
        uid = UUID(str(user_id))
    except Exception:
        return []
    return list(session.exec(select(VinculoEscritorio).where(VinculoEscritorio.user_id == uid)))


def get_vinculo_by_user_escritorio(session, user_id, escritorio_id):
    from apps.api.src.models.vinculo import VinculoEscritorio
    from sqlmodel import select
    from uuid import UUID
    try:
        uid = UUID(str(user_id))
        eid = UUID(str(escritorio_id))
    except Exception:
        return None
    row = session.exec(
        select(VinculoEscritorio).where(
            VinculoEscritorio.user_id == uid,
            VinculoEscritorio.escritorio_id == eid,
        )
    ).first()
    return row


def delete_vinculo(session, vinculo_id) -> bool:
    from apps.api.src.models.vinculo import VinculoEscritorio
    from uuid import UUID
    try:
        vid = UUID(str(vinculo_id))
    except Exception:
        return False
    row = session.get(VinculoEscritorio, vid)
    if row is None:
        return False
    session.delete(row)
    session.commit()
    return True


def vinculo_to_dict(row) -> dict:
    return {
        "vinculo_id": str(row.vinculo_id),
        "user_id": str(row.user_id),
        "escritorio_id": str(row.escritorio_id),
        "role": row.role,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


def paginate(session, stmt, limit=None, offset=None, keep=None):
    """Executa `stmt` (já ordenado) e devolve `(linhas_da_pagina, total)` (ADR-0012).

    `total` conta as linhas após os filtros, antes de limit/offset. Sem `limit`
    devolve todas as linhas; `limit=0` devolve só o total. `keep` é um predicado
    Python opcional para filtros que o SQL não consegue aplicar (campos cifrados,
    ADR-0009); quando presente, filtra e fatia em memória.
    """
    from sqlalchemy import func

    start = offset or 0
    if keep is not None:
        rows = [r for r in session.exec(stmt) if keep(r)]
        stop = None if limit is None else start + limit
        return rows[start:stop], len(rows)

    total = session.exec(select(func.count()).select_from(stmt.order_by(None).subquery())).one()
    if limit == 0:
        return [], total
    if start:
        stmt = stmt.offset(start)
    if limit is not None:
        stmt = stmt.limit(limit)
    return list(session.exec(stmt)), total


def list_logs_acesso(session, busca=None, limit=None, offset=None):
    """Página do log de acesso LGPD: `(linhas, total)` (ADR-0007, ADR-0012).

    Mais novo primeiro (`ts` desc), `log_id` como desempate. `busca` casa, sem
    diferenciar maiúsculas, com a operação ou o path.
    """
    from sqlalchemy import or_

    from apps.api.src.models.audit import LogsAcesso

    stmt = select(LogsAcesso)
    if busca:
        stmt = stmt.where(or_(LogsAcesso.op.ilike(f"%{busca}%"), LogsAcesso.path.ilike(f"%{busca}%")))
    stmt = stmt.order_by(LogsAcesso.ts.desc(), LogsAcesso.log_id.desc())
    return paginate(session, stmt, limit, offset)


def log_acesso_to_dict(r) -> dict:
    """Serializa uma linha de logs_acesso (somente metadados de acesso)."""
    return {
        "log_id": str(r.log_id),
        "ts": r.ts.isoformat() if r.ts else None,
        "ip": r.ip,
        "user_id": str(r.user_id) if r.user_id else None,
        "role": r.role,
        "escritorio_id": r.escritorio_id,
        "op": r.op,
        "path": r.path,
        "status_code": r.status_code,
    }


def list_clientes(session, escritorio_id, nome_completo=None, cpf=None, estado_civil=None, status=None, limit=None, offset=None):
    """Página de clientes do escritório: `(linhas, total)`.

    Ordem alfabética por nome, `cliente_id` como desempate (ADR-0012). Os
    filtros se somam; CPF é cifrado (ADR-0009), então é filtrado em Python.
    """
    from apps.api.src.models.cliente import Cliente, EstadoCivil, StatusCliente

    stmt = select(Cliente).where(Cliente.escritorio_id == _as_uuid(escritorio_id))
    if nome_completo:
        stmt = stmt.where(Cliente.nome_completo.ilike(f"%{nome_completo}%"))
    try:
        if estado_civil:
            stmt = stmt.where(Cliente.estado_civil == EstadoCivil(estado_civil))
        if status:
            stmt = stmt.where(Cliente.status == StatusCliente(status))
    except ValueError:
        return [], 0  # valor fora do enum: nenhum cliente casa com o filtro
    stmt = stmt.order_by(Cliente.nome_completo, Cliente.cliente_id)

    keep = None
    if cpf:
        keep = lambda r: bool(r.cpf) and _contains_document(_dec_sensivel(r.cpf), cpf)  # noqa: E731
    return paginate(session, stmt, limit, offset, keep)


def _contains_document(value: str, filtro: str) -> bool:
    """Busca parcial de documento: casa com ou sem pontuação ("529.982" ou "529982")."""
    if filtro in value:
        return True
    digitos = "".join(ch for ch in filtro if ch.isdigit())
    return bool(digitos) and digitos in "".join(ch for ch in value if ch.isdigit())


def list_reclamados(session, escritorio_id, tipo=None, cpf=None, cnpj=None, razao=None, nome=None, estado_civil=None, telefone=None, email=None):
    """Lista reclamados do escritório com filtros opcionais (tenant via escritorio_id)."""
    from apps.api.src.models.reclamado import Reclamado
    from apps.api.src.services.crypto import decrypt, is_encrypted
    stmt = select(Reclamado).where(Reclamado.escritorio_id == _as_uuid(escritorio_id))
    
    # Filtrar CPF em Python pois está cifrado no banco
    if cpf is not None:
        filtro = decrypt(cpf) if is_encrypted(cpf) else cpf
        rows = list(session.exec(stmt.order_by(Reclamado.created_at)))
        return [r for r in rows if r.cpf and filtro in (decrypt(r.cpf) if is_encrypted(r.cpf) else r.cpf)]
    
    # Filtrar CNPJ em Python pois está cifrado no banco
    if cnpj is not None:
        filtro = decrypt(cnpj) if is_encrypted(cnpj) else cnpj
        rows = list(session.exec(stmt.order_by(Reclamado.created_at)))
        return [r for r in rows if r.cnpj and filtro in (decrypt(r.cnpj) if is_encrypted(r.cnpj) else r.cnpj)]
    
    if razao is not None:
        filtro = decrypt(razao) if is_encrypted(razao) else razao
        rows = list(session.exec(stmt.order_by(Reclamado.created_at)))
        return [r for r in rows if r.razao and filtro in str(r.razao)]
    
    if nome is not None:
        filtro = decrypt(nome) if is_encrypted(nome) else nome
        rows = list(session.exec(stmt.order_by(Reclamado.created_at)))
        return [r for r in rows if r.nome and filtro in str(r.nome)]
    
    if estado_civil is not None:
        filtro = decrypt(estado_civil) if is_encrypted(estado_civil) else estado_civil
        rows = list(session.exec(stmt.order_by(Reclamado.created_at)))
        return [r for r in rows if r.estado_civil and str(r.estado_civil) == str(filtro)]
    
    if telefone is not None:
        filtro = decrypt(telefone) if is_encrypted(telefone) else telefone
        rows = list(session.exec(stmt.order_by(Reclamado.created_at)))
        return [r for r in rows if r.telefone and filtro in str(r.telefone)]
    
    if email is not None:
        filtro = decrypt(email) if is_encrypted(email) else email
        rows = list(session.exec(stmt.order_by(Reclamado.created_at)))
        return [r for r in rows if r.email and filtro in str(r.email)]
    
    return list(session.exec(stmt.order_by(Reclamado.created_at)))
