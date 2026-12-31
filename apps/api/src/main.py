import dataclasses
import logging
from datetime import date, datetime, time, timezone
from typing import Annotated

import os
import secrets
import urllib.parse
from uuid import UUID
from fastapi import FastAPI, HTTPException, Depends, Response, Query, File, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from sqlmodel import Session, select
from apps.api.src.models.audit import LogsAcesso

logger = logging.getLogger(__name__)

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
from apps.api.src.schemas.documento_escritorio import ContratadoForaDoContrato, DocumentoEscritorioSchema
from apps.api.src.models.escritorio import DocumentoEscritorio, Escritorio
from apps.api.src.schemas.vinculo import VinculoEscritorioSchema
from apps.api.src.schemas.processo import MovimentoProcessualSchema, ProcessoSchema
from apps.api.src.schemas.publicacao import MudarHoraDaBusca, TratarEmLote, TratarPublicacao
from apps.api.src.schemas.reclamado import ReclamadoSchema
from apps.api.src.infra.database import (
    create_movimento, create_processo, delete_processo, get_db, get_processo, list_movimentos,
    list_processos, nomes_das_partes, partes_dos_processos, list_processos_do_cliente, list_processos_do_reclamado,
    list_reclamados_do_cliente,
    create_cliente, delete_cliente, get_cliente, update_cliente, list_clientes,
    create_reclamado, delete_reclamado, get_reclamado, update_reclamado, list_reclamados,
    cliente_to_dict, reclamado_to_dict,
    movimento_to_dict, processo_to_dict, update_processo,
    get_escritorio, list_vinculos_by_escritorio, list_vinculos_by_user,
    create_escritorio, escritorio_to_dict, vinculo_to_dict,
    list_escritorios, update_escritorio, delete_escritorio, set_escritorio_logo,
    get_user,
    list_secoes_documento, update_secoes_documento, documento_escritorio_to_dict,
    list_logs_acesso, log_acesso_to_dict,
    get_painel,
)
from apps.api.src.infra.publicacoes import (
    create_leitura, get_proxima_pendente_id, get_publicacao,
    list_publicacoes, oabs_do_usuario, publicacao_item_to_dict, publicacao_to_dict, reabrir_publicacao,
    tratar_publicacao,
)
from apps.api.src.domain.agenda_da_busca import HoraForaDoLimite
from apps.api.src.domain.filtros_publicacoes import FiltrosPublicacoes
from apps.api.src.models.cliente import StatusCliente  # exposto para testes
from apps.api.src.models.auth import Role as UserRole
from apps.api.src.auth.dependencies import (
    current_admin_id, current_user, middleware_log, require_vinculo_role, require_role, require_vinculo,
    resolve_escritorio_ativo,
)
from apps.api.src.models.processo import Processo
from apps.api.src.middleware.lgpd_audit import LGPDAuditMiddleware
from apps.api.src.services.processo_access import can_alter_valor_causa
from apps.api.src.services.auth import (
    decode_token, encode_token, get_user_by_login, hash_password, verify_password,
    password_policy, create_user,
)
from apps.api.src.schemas.user import OabDoUsuario, OabsUpdate, UserCreate, UserCriadoOut, UserOut
from apps.api.src.services.usuario import (
    EscritorioObrigatorio, LoginJaExiste, PapelAdminNaoPermitido, SenhaFraca,
    create_user_with_vinculo,
)
from apps.api.src.services.oabs_do_usuario import OabPrincipalObrigatoria, OabRecusada, edita_oabs
from apps.api.src.services.publicacao import oabs_suplementares
from apps.api.src.services.buscar_agora import BuscaIndisponivel, PedidoRecente, pede_busca
from apps.api.src.services.tratar_em_lote import ListaMudou, PublicacaoNaoEncontrada, trata_em_lote
from apps.api.src.services.hora_da_busca import muda_hora
from apps.api.src.services.status_busca import status_da_busca, status_da_busca_to_dict
from apps.api.src.services.vinculo import (
    EscritorioNaoEncontrado, OabObrigatoria, ResponsavelNaoEncontrado, UltimoVinculo, UsuarioNaoEncontrado,
    VinculoJaExiste, VinculoNaoEncontrado, admin_administra_escritorio, check_responsavel,
    create_vinculo_as_admin, delete_vinculo_as_admin,
    escritorios_administrados, get_usuario_visivel, list_usuarios_visiveis, pode_ver_escritorio,
    vincular_criador, vincular_responsavel,
)
from apps.api.src.models.auth import User as _UserModel
from decimal import Decimal
from fastapi import Request
from fastapi.responses import JSONResponse
from apps.api.src.utils.lgpd_mask import mascara_cpf, mascara_cnpj, mascara_reclamado
from apps.api.src.services.object_storage import (
    ObjectStore, StorageUnavailable, escritorio_logo_key, get_object_store,
)
from apps.api.src.services.escritorio_logo import LogoNotImage, LogoTooLarge, read_logo
from zoneinfo import ZoneInfo
from apps.api.src.domain import calendario
from apps.api.src.infra.database import SensitiveDataError
from apps.api.src.services.access_report import (
    UnreadablePartyError,
    build_advogado_emissor,
    build_objeto_contrato,
    build_processos_por_reclamado,
    build_relatorio_processo,
    build_report_inputs,
    build_contratado,
    build_secoes,
    build_timbre,
    read_escritorio_logo,
)
from apps.api.src.domain.partes import reclamado_display_name
from apps.api.src.services.declaracao_hipossuficiencia import generate_declaracao_hipossuficiencia
from apps.api.src.services.procuracao_por_cliente import generate_procuracao_por_cliente
from apps.api.src.services.contrato_por_cliente import generate_contrato_por_cliente
from apps.api.src.services.processos_por_reclamado import (
    TITLE as TITLE_POR_RECLAMADO,
    TITLE_POR_CLIENTE,
    generate_relatorio_processos,
)
from apps.api.src.services.relatorio_processos_filtrados import gerar_relatorio_processos
from apps.api.src.domain.filtros_processos import FiltrosProcessos
from apps.api.src.services.relatorio_processo import generate_relatorio_processo
from apps.api.src.services.report_format import format_area, format_rito

app.add_middleware(LGPDAuditMiddleware)

# DDL idempotente no boot (create_all é "IF NOT EXISTS") — garante logs_acesso e demais tabelas
from apps.api.src.infra.database import init_db as _init_db
try:
    _init_db()
except Exception:
    # nunca derruba o boot por DDL; erros aparecem no primeiro acesso
    pass


@dataclasses.dataclass(frozen=True)
class Pagination:
    limit: int | None
    offset: int | None


def pagination(
    limit: int | None = Query(default=None, ge=0),
    offset: int | None = Query(default=None, ge=0),
) -> Pagination:
    """Paginação das listas (ADR-0012): `limit`/`offset` opcionais e `total`
    (após os filtros) no envelope; sem `limit` devolve tudo, `limit=0` só o total."""
    return Pagination(limit=limit, offset=offset)


def _tenant_matches(row_escritorio_id, user) -> bool:
    """True se o registro pertence ao escritório do usuário logado (comparação por str)."""
    return user.get("escritorio_id") is not None and str(row_escritorio_id) == str(user["escritorio_id"])


def _get_escritorio_do_usuario(db, user):
    """Escritório do usuário logado, ou 404 "Escritório do usuário não encontrado"."""
    escritorio = get_escritorio(db, user["escritorio_id"])
    if escritorio is None:
        raise HTTPException(status_code=404, detail="Escritório do usuário não encontrado")
    return escritorio


def _secoes_do_documento(db, escritorio, documento: DocumentoEscritorio):
    """Seções do Escritório do usuário para o documento, prontas para o layout."""
    return build_secoes(list_secoes_documento(db, escritorio.escritorio_id, documento))


def _timbre_do_escritorio(escritorio, store: ObjectStore):
    """Timbre dos relatórios: dados do Escritório + logo dele no armazenamento de objetos."""
    return build_timbre(escritorio, read_escritorio_logo(store, escritorio))


def _agora_fortaleza() -> datetime:
    """Data/hora de emissão dos relatórios, no fuso do escritório (America/Fortaleza)."""
    return datetime.now(ZoneInfo("America/Fortaleza"))


def _pdf_attachment(pdf_bytes: bytes, filename: str) -> Response:
    """Resposta de download do PDF.

    Usa apenas filename= (sem filename*=) para compatibilidade com o test client.
    """
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


def _parte_do_escritorio(db, get_parte, parte_id, user):
    """Cliente/Reclamado de um Processo via `get_parte`, ou None se ausente ou de outro tenant."""
    parte = get_parte(db, parte_id)
    if parte is None or not _tenant_matches(parte.escritorio_id, user):
        return None
    return parte


def _parse_uuid(value: str, field: str, status_code: int = 422) -> UUID:
    """UUID do parâmetro `field`, ou `status_code` "<field> em formato inválido".

    422 nos ids de path dos relatórios; 400 nos filtros de query string de Processos.
    """
    try:
        return UUID(value)
    except (ValueError, AttributeError):
        raise HTTPException(status_code=status_code, detail=f"{field} em formato inválido")


def _get_cliente_do_escritorio(db, cliente_uuid: UUID, user):
    """Cliente do escritório do usuário logado, ou 404 (inexistente ou de outro tenant)."""
    row = get_cliente(db, str(cliente_uuid))
    if row is None or not _tenant_matches(row.escritorio_id, user):
        raise HTTPException(status_code=404, detail="Cliente não encontrado ou não pertence ao seu escritório")
    return row


# Escritório do caminho (ADR-0008 §5): quem não pode vê-lo recebe o mesmo 404 de um
# inexistente, antes de qualquer leitura ou validação do corpo.
def escritorio_administrado(
    id: str, admin_id: UUID = Depends(current_admin_id), db: Session = Depends(get_db),
) -> Escritorio:
    """Dependency: Escritório do caminho que o admin administra, ou 404."""
    if not admin_administra_escritorio(db, admin_id, id):
        raise HTTPException(status_code=404, detail="escritorio nao encontrado")
    return get_escritorio(db, id)


def escritorio_visivel(
    id: str, user=Depends(current_user), db: Session = Depends(get_db),
) -> Escritorio:
    """Dependency: Escritório do caminho que o admin administra ou de que o usuário é membro, ou 404."""
    row = get_escritorio(db, id)
    if row is None or not pode_ver_escritorio(db, user, id):
        raise HTTPException(status_code=404, detail="escritorio nao encontrado")
    return row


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

@app.get("/clientes", dependencies=[Depends(require_vinculo())])
def listar_clientes(
    nome_completo: str | None = None,
    cpf: str | None = None,
    estado_civil: str | None = None,
    status: str | None = None,
    page: Pagination = Depends(pagination),
    user=Depends(current_user),
    db: Session = Depends(get_db),
):
    """Lista clientes do escritório do usuário logado com filtros opcionais,
    em ordem alfabética e paginados (`pagination`)."""
    rows, total = list_clientes(
        db,
        user["escritorio_id"],
        nome_completo=nome_completo,
        cpf=cpf,
        estado_civil=estado_civil,
        status=status,
        limit=page.limit,
        offset=page.offset,
    )
    clientes = [cliente_to_dict(r) for r in rows]
    if user["role"] == "assistente":
        for c in clientes:
            c["cpf"] = mascara_cpf(c["cpf"])
    return {"status": "listado", "clientes": clientes, "total": total}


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

@app.get("/reclamados", dependencies=[Depends(require_vinculo())])
def listar_reclamados(
    tipo: str | None = None,
    cpf: str | None = None,
    cnpj: str | None = None,
    razao: str | None = None,
    nome: str | None = None,
    page: Pagination = Depends(pagination),
    user=Depends(current_user),
    db: Session = Depends(get_db),
):
    """Lista reclamados do escritório do usuário logado com filtros opcionais,
    em ordem alfabética pelo nome exibido e paginados (`pagination`)."""
    rows, total = list_reclamados(
        db,
        user["escritorio_id"],
        tipo=tipo,
        cpf=cpf,
        cnpj=cnpj,
        razao=razao,
        nome=nome,
        limit=page.limit,
        offset=page.offset,
    )
    reclamados = [reclamado_to_dict(r) for r in rows]
    if user["role"] == "assistente":
        reclamados = [mascara_reclamado(r) for r in reclamados]
    return {"status": "listado", "reclamados": reclamados, "total": total}


# Rotas Processo — tenant resolve do vínculo do usuário logado
def _processo_com_historico(db: Session, row) -> dict:
    """Um Processo só, com o estado da busca do seu histórico no DJEN."""
    from apps.api.src.services.historico import estado_do_historico
    return {**processo_to_dict(row), "id": row.processo_id,
            "busca_historico": estado_do_historico(db, row)}


@app.post("/processos", status_code=201, dependencies=[Depends(require_vinculo())])
def criar_processo(p: ProcessoSchema, user=Depends(current_user), db: Session = Depends(get_db)):
    if p.valor_causa is not None and not can_alter_valor_causa(user["role"]):
        raise HTTPException(status_code=403, detail="apenas advogado ou admin pode informar valor da causa")
    cliente = get_cliente(db, p.id_cliente)
    if cliente is None or not _tenant_matches(cliente.escritorio_id, user):
        raise HTTPException(status_code=422, detail="cliente não encontrado no escritório")
    reclamado = get_reclamado(db, p.id_reclamado)
    if reclamado is None or not _tenant_matches(reclamado.escritorio_id, user):
        raise HTTPException(status_code=422, detail="reclamado não encontrado no escritório")
    row = create_processo(db, p, user["escritorio_id"])
    return {"status": "criado", "processo": _processo_com_historico(db, row)}

def _filtros_de_processos(
    area, rito, data_autuacao_de, data_autuacao_ate, id_cliente, id_reclamado,
    status=None, sem_numero=False,
):
    """Valida os filtros de Processos; 400 com mensagem em português se algum for inválido."""
    from apps.api.src.domain.filtros_processos import ATIVOS
    from apps.api.src.models.processo import Area, Rito, StatusProcesso
    de = ate = None
    for nome, valor in (("de", data_autuacao_de), ("ate", data_autuacao_ate)):
        if valor:
            try:
                parseado = date.fromisoformat(valor)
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
    for nome, valor in (("id_cliente", id_cliente), ("id_reclamado", id_reclamado)):
        if valor is not None:
            _parse_uuid(valor, nome, status_code=400)
    status_filtro = None
    if status is not None:
        try:
            status_filtro = ATIVOS if status == ATIVOS else StatusProcesso(status)
        except ValueError:
            raise HTTPException(status_code=400, detail="status invalido")
    return FiltrosProcessos(
        area_enum, rito_enum, de, ate, id_cliente, id_reclamado,
        status=status_filtro, sem_numero=sem_numero,
    )


@app.get("/processos", dependencies=[Depends(require_vinculo())])
def listar_processos(
    area: str | None = None,
    rito: str | None = None,
    data_autuacao_de: str | None = None,
    data_autuacao_ate: str | None = None,
    id_reclamado: str | None = None,
    id_cliente: str | None = None,
    cliente: str | None = None,
    reclamado: str | None = None,
    status: str | None = None,
    sem_numero: bool = False,
    page: Pagination = Depends(pagination),
    user=Depends(current_user),
    db: Session = Depends(get_db),
):
    """Lista processos do tenant com filtros (spec.md:24,46), mais recentes
    primeiro e paginados (`pagination`)."""
    filtros = _filtros_de_processos(
        area, rito, data_autuacao_de, data_autuacao_ate, id_cliente, id_reclamado, status, sem_numero,
    )
    rows, total = list_processos(
        db, user["escritorio_id"], **filtros.como_kwargs(),
        cliente=cliente, reclamado=reclamado,
        limit=page.limit, offset=page.offset,
    )
    nomes = nomes_das_partes(db, user["escritorio_id"], rows)
    processos = []
    for row in rows:
        item = {**processo_to_dict(row), **nomes[row.processo_id], "id": row.processo_id}
        if user["role"] == "assistente":
            item.pop("valor_causa", None)
        processos.append(item)
    return {"status": "listado", "processos": processos, "total": total}

@app.get("/processos/{id}", dependencies=[Depends(require_vinculo())])
def consultar_processo(id: str, user=Depends(current_user), db: Session = Depends(get_db)):
    row = get_processo(db, id)
    if row is None:
        raise HTTPException(status_code=404, detail="processo nao encontrado")
    if not _tenant_matches(row.id_escritorio, user):
        raise HTTPException(status_code=404, detail="processo nao encontrado")
    return {"status": "consultado", "processo": _processo_com_historico(db, row)}

@app.put("/processos/{id}", dependencies=[Depends(require_vinculo())])
def atualizar_processo(id: str, p: ProcessoSchema, request: Request, user=Depends(current_user), db: Session = Depends(get_db)):
    current = get_processo(db, id)
    if current is None or not _tenant_matches(current.id_escritorio, user):
        raise HTTPException(status_code=404, detail="processo nao encontrado")
    valor_alterado = p.valor_causa is not None and Decimal(str(p.valor_causa)) != current.valor_causa
    if valor_alterado and not can_alter_valor_causa(user["role"]):
        raise HTTPException(status_code=403, detail="assistente nao pode alterar valor da causa")
    row = update_processo(db, id, p, user["escritorio_id"])
    if row is None:
        raise HTTPException(status_code=404, detail="processo nao encontrado")
    if valor_alterado:
        _log_operacao_sensivel(db, request, user, "PUT_VALOR_CAUSA")
    return {"status": "atualizado", "processo": _processo_com_historico(db, row)}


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
    # Travado: sem isso, uma exclusão no mesmo instante deixaria a Movimentação sem Processo.
    proc = get_processo(db, str(payload.processo_id), trava=True)
    if proc is None or not _tenant_matches(proc.id_escritorio, user):
        raise HTTPException(status_code=404, detail="processo nao encontrado")
    if payload.status_novo == _SP.ARQUIVADO and user["role"] not in ("advogado", "admin"):
        raise HTTPException(status_code=403, detail="somente advogado e admin podem arquivar processo")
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
def listar_movimentos(
    processo_id: str | None = None,
    busca: str | None = None,
    tipo: str | None = None,
    data_de: date | None = None,
    data_ate: date | None = None,
    page: Pagination = Depends(pagination),
    user=Depends(current_user),
    db: Session = Depends(get_db),
):
    """Lista movimentos do escritório do usuário logado com filtros opcionais,
    mais recentes primeiro e paginados (`pagination`)."""
    rows, total = list_movimentos(
        db,
        user["escritorio_id"],
        processo_id=processo_id,
        busca=busca,
        tipo=tipo,
        data_de=data_de,
        data_ate=data_ate,
        limit=page.limit,
        offset=page.offset,
    )
    movimentos = [
        {**movimento_to_dict(m), "numero_processo": numero, "publicacao_cancelada": cancelada}
        for m, numero, cancelada in rows
    ]
    return {"status": "listado", "movimentos": movimentos, "total": total}

# Rotas Publicação (spec publicacoes-djen) — advogado e assistente veem o mesmo, teor
# inclusive (ADR-0017). Rotas de caminho fixo vêm antes de `/publicacoes/{id}`.
def _filtros_de_publicacoes(filtros: Annotated[FiltrosPublicacoes, Query()]) -> FiltrosPublicacoes:
    """Dependência própria: o FastAPI só abre o modelo em parâmetros se ele for o único da função."""
    return filtros

@app.get("/publicacoes", dependencies=[Depends(require_vinculo())])
def listar_publicacoes(
    filtros: FiltrosPublicacoes = Depends(_filtros_de_publicacoes),
    page: Pagination = Depends(pagination), user=Depends(current_user), db: Session = Depends(get_db),
):
    """Publicações do Escritório ativo que passam pelos filtros (sem `situacao`, as pendentes), mais novas primeiro pela data de
    disponibilização e paginadas (`pagination`). Só um trecho do teor."""
    rows, total = list_publicacoes(
        db, user["escritorio_id"], user["user_id"], filtros, limit=page.limit, offset=page.offset,
    )
    return {"status": "listado", "publicacoes": [publicacao_item_to_dict(r) for r in rows], "total": total}

@app.get("/publicacoes/busca", dependencies=[Depends(require_vinculo())])
def consultar_busca(user=Depends(current_user), db: Session = Depends(get_db)):
    """Se a busca no DJEN está em dia: a das próprias OABs, para quem é advogado no
    Escritório ativo, ou a de todas, para o assistente. Sem detalhes técnicos do erro."""
    status = status_da_busca(db, UUID(user["escritorio_id"]), UUID(user["user_id"]))
    return {"status": "ok", "busca": status_da_busca_to_dict(status)}

@app.post(
    "/publicacoes/busca", status_code=202,
    dependencies=[Depends(require_vinculo_role(
        "advogado", "apenas advogados vinculados ao escritório podem buscar agora",
    ))],
)
def buscar_agora(user=Depends(current_user), db: Session = Depends(get_db)):
    """Pede uma busca das próprias OABs; quem a faz é o worker."""
    try:
        pede_busca(db, UUID(user["escritorio_id"]), UUID(user["user_id"]))
    except BuscaIndisponivel as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except PedidoRecente as exc:
        raise HTTPException(status_code=429, detail=str(exc), headers={"Retry-After": str(exc.segundos)})
    return {"status": "pedida"}

@app.put(
    "/publicacoes/busca/hora",
    dependencies=[Depends(require_vinculo_role(
        "advogado", "apenas advogados vinculados ao escritório podem escolher a hora da busca",
    ))],
)
def mudar_hora_da_busca(payload: MudarHoraDaBusca, user=Depends(current_user), db: Session = Depends(get_db)):
    """Muda a hora da busca diária de quem pede, e de mais ninguém. Responde como `GET /publicacoes/busca`."""
    try:
        muda_hora(db, UUID(user["escritorio_id"]), UUID(user["user_id"]), time.fromisoformat(payload.hora))
    except HoraForaDoLimite as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    return consultar_busca(user, db)

@app.post("/publicacoes/tratar-em-lote", dependencies=[Depends(require_vinculo())])
def tratar_em_lote(payload: TratarEmLote, user=Depends(current_user), db: Session = Depends(get_db)):
    """Marca várias Publicações como tratadas, por ids ou pelos filtros da lista: tudo ou nada."""
    try:
        alteradas = trata_em_lote(db, user["escritorio_id"], user["user_id"], payload)
    except PublicacaoNaoEncontrada:
        raise HTTPException(status_code=404, detail="publicacao nao encontrada")
    except ListaMudou:
        raise HTTPException(status_code=409, detail="a lista mudou; confira e tente de novo")
    return {"status": "tratadas", "alteradas": alteradas}

def _publicacao_ou_404(db: Session, id: str, user: dict, trava: bool = False):
    achada = get_publicacao(db, id, user["escritorio_id"], trava=trava)
    if achada is None:
        raise HTTPException(status_code=404, detail="publicacao nao encontrada")
    return achada

def _publicacao_completa(db: Session, id: str, user: dict, trava: bool = False) -> dict:
    """A Publicação como a página a mostra, com a próxima pendente da lista."""
    achada = _publicacao_ou_404(db, id, user, trava)
    return publicacao_to_dict(*achada, get_proxima_pendente_id(db, achada[0], user["escritorio_id"]))

@app.get("/publicacoes/{id}", dependencies=[Depends(require_vinculo())])
def consultar_publicacao(id: str, user=Depends(current_user), db: Session = Depends(get_db)):
    """A Publicação inteira, menos o texto original. Marca-a como lida para quem pediu."""
    publicacao = _publicacao_completa(db, id, user, trava=True)
    create_leitura(db, UUID(publicacao["publicacao_id"]), user["user_id"])
    return {"status": "consultado", "publicacao": publicacao}

@app.post("/publicacoes/{id}/tratar", dependencies=[Depends(require_vinculo())])
def tratar_publicacao_rota(
    id: str, payload: TratarPublicacao | None = None,
    user=Depends(current_user), db: Session = Depends(get_db),
):
    """Marca a Publicação como tratada para todo o Escritório, com nota opcional."""
    publicacao, *_ = _publicacao_ou_404(db, id, user)
    nota = payload.nota if payload else None
    if not tratar_publicacao(db, publicacao.publicacao_id, user["user_id"], nota):
        raise HTTPException(status_code=409, detail="publicacao ja tratada")
    return {"status": "tratada", "publicacao": _publicacao_completa(db, id, user)}

@app.post("/publicacoes/{id}/reabrir", dependencies=[Depends(require_vinculo())])
def reabrir_publicacao_rota(id: str, user=Depends(current_user), db: Session = Depends(get_db)):
    """Volta a Publicação a pendente, sem autor, data e nota."""
    publicacao, *_ = _publicacao_ou_404(db, id, user)
    reabrir_publicacao(db, publicacao.publicacao_id)
    return {"status": "reaberta", "publicacao": _publicacao_completa(db, id, user)}

@app.get("/painel", dependencies=[Depends(require_vinculo())])
def painel(user=Depends(current_user), db: Session = Depends(get_db)):
    """Números do Dashboard do Escritório ativo (spec dashboard-visao-do-escritorio).

    Uma requisição só, com agregações no banco; nunca devolve Dados Sensíveis."""
    numeros = get_painel(db, user["escritorio_id"], user["user_id"], calendario.hoje())
    if user["role"] == "assistente":
        numeros.pop("valor_ativo", None)
    return {"status": "ok", **numeros}

# Rotas Escritório/Vínculo (ADR-0008 §5) — o admin só alcança os Escritórios que administra;
# os outros usuários só leem aqueles de que são membros
@app.post("/escritorios", status_code=201, dependencies=[Depends(require_role("admin"))])
def criar_escritorio(
    payload: EscritorioSchema, admin_id: UUID = Depends(current_admin_id), db: Session = Depends(get_db),
):
    try:
        check_responsavel(db, admin_id, payload.responsavel_id)
    except ResponsavelNaoEncontrado as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    row = create_escritorio(db, payload)
    vincular_responsavel(db, row)
    vincular_criador(db, row, admin_id)
    return {"status": "criado", "escritorio": {**escritorio_to_dict(row), "id": str(row.escritorio_id)}}

@app.get("/escritorios/{id}")
def consultar_escritorio(row: Escritorio = Depends(escritorio_visivel)):
    return {"status": "consultado", "escritorio": escritorio_to_dict(row)}

@app.get("/vinculos/escritorio/{id}")
def listar_vinculos_escritorio(escritorio: Escritorio = Depends(escritorio_visivel), db: Session = Depends(get_db)):
    rows = list_vinculos_by_escritorio(db, escritorio.escritorio_id)
    return {"status": "listado", "vinculos": [vinculo_to_dict(r) for r in rows]}

@app.get("/vinculos/me", dependencies=[Depends(current_user)])
def listar_vinculos_me(user=Depends(current_user), db: Session = Depends(get_db)):
    rows = list_vinculos_by_user(db, user["user_id"])
    return {"status": "listado", "vinculos": [vinculo_to_dict(r) for r in rows]}

@app.get("/escritorios", dependencies=[Depends(require_role("admin"))])
def listar_escritorios(admin_id: UUID = Depends(current_admin_id), db: Session = Depends(get_db)):
    rows = list_escritorios(db, escritorios_administrados(admin_id))
    return {"status": "listado", "escritorios": [escritorio_to_dict(r) for r in rows]}

@app.put("/escritorios/{id}")
def atualizar_escritorio(
    payload: EscritorioSchema, row: Escritorio = Depends(escritorio_administrado),
    admin_id: UUID = Depends(current_admin_id), db: Session = Depends(get_db),
):
    try:
        check_responsavel(db, admin_id, payload.responsavel_id, atual=row.responsavel_id)
    except ResponsavelNaoEncontrado as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    row = update_escritorio(db, row.escritorio_id, payload)
    return {"status": "atualizado", "escritorio": escritorio_to_dict(row)}

@app.delete("/escritorios/{id}")
def deletar_escritorio(
    row: Escritorio = Depends(escritorio_administrado),
    db: Session = Depends(get_db),
    store: ObjectStore = Depends(get_object_store),
):
    logo_key = row.logo
    delete_escritorio(db, row.escritorio_id)
    if logo_key:
        try:
            store.delete(logo_key)
        except StorageUnavailable:
            # o Escritório já foi apagado; o objeto órfão fica registrado no log
            logger.warning("logo %s nao apagado: armazenamento indisponivel", logo_key)
    return {"status": "deletado"}


# Logo do Escritório (ADR-0013) — a API faz o proxy do armazenamento de objetos.
_STORAGE_DOWN = "armazenamento indisponivel"


def documento_do_caminho(documento: str) -> DocumentoEscritorio:
    """Dependency: Documento do Escritório do caminho, ou 404."""
    doc = DocumentoEscritorio.from_slug(documento)
    if doc is None:
        raise HTTPException(status_code=404, detail="documento nao encontrado")
    return doc


@app.get("/escritorios/{id}/documentos/{documento}")
def consultar_documento_escritorio(
    escritorio: Escritorio = Depends(escritorio_administrado),
    doc: DocumentoEscritorio = Depends(documento_do_caminho),
    db: Session = Depends(get_db),
):
    """Seções do Documento do Escritório (e o CONTRATADO, no Contrato), na ordem."""
    return documento_escritorio_to_dict(escritorio, doc, list_secoes_documento(db, escritorio.escritorio_id, doc))


@app.put("/escritorios/{id}/documentos/{documento}")
def atualizar_documento_escritorio(
    payload: DocumentoEscritorioSchema,
    escritorio: Escritorio = Depends(escritorio_administrado),
    doc: DocumentoEscritorio = Depends(documento_do_caminho),
    db: Session = Depends(get_db),
):
    """Troca a lista inteira de Seções (e o CONTRATADO, no Contrato); devolve o estado salvo."""
    try:
        payload.check_documento(doc)
    except ContratadoForaDoContrato as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    secoes = update_secoes_documento(
        db, escritorio, doc, [(s.titulo, s.corpo) for s in payload.secoes], payload.contratado,
    )
    return documento_escritorio_to_dict(escritorio, doc, secoes)


@app.put("/escritorios/{id}/logo")
async def enviar_logo_escritorio(
    arquivo: UploadFile = File(...),
    row: Escritorio = Depends(escritorio_administrado),
    db: Session = Depends(get_db),
    store: ObjectStore = Depends(get_object_store),
):
    try:
        logo = await read_logo(arquivo)
    except LogoTooLarge as e:
        raise HTTPException(status_code=413, detail=str(e))
    except LogoNotImage as e:
        raise HTTPException(status_code=422, detail=str(e))
    key = escritorio_logo_key(row.escritorio_id)
    try:
        store.put(key, logo.data, logo.content_type)
    except StorageUnavailable:
        raise HTTPException(status_code=503, detail=_STORAGE_DOWN)
    row = set_escritorio_logo(db, row, key)
    return {"status": "atualizado", "escritorio": escritorio_to_dict(row)}


@app.delete("/escritorios/{id}/logo")
def remover_logo_escritorio(
    row: Escritorio = Depends(escritorio_administrado),
    db: Session = Depends(get_db),
    store: ObjectStore = Depends(get_object_store),
):
    if row.logo:
        try:
            store.delete(row.logo)
        except StorageUnavailable:
            raise HTTPException(status_code=503, detail=_STORAGE_DOWN)
        row = set_escritorio_logo(db, row, None)
    return {"status": "atualizado", "escritorio": escritorio_to_dict(row)}


@app.get("/escritorios/{id}/logo")
def obter_logo_escritorio(
    row: Escritorio = Depends(escritorio_visivel),
    store: ObjectStore = Depends(get_object_store),
):
    if not row.logo:
        raise HTTPException(status_code=404, detail="logo nao encontrado")
    try:
        obj = store.get(row.logo)
    except StorageUnavailable:
        raise HTTPException(status_code=503, detail=_STORAGE_DOWN)
    if obj is None:
        raise HTTPException(status_code=404, detail="logo nao encontrado")
    return Response(
        content=obj.data,
        media_type=obj.content_type,
        headers={"Cache-Control": "private, no-cache"},
    )

@app.post("/vinculos", status_code=201, dependencies=[Depends(require_role("admin"))])
def criar_vinculo(
    payload: VinculoEscritorioSchema, admin_id: UUID = Depends(current_admin_id), db: Session = Depends(get_db),
):
    """Regras em `services/vinculo.py::create_vinculo_as_admin`."""
    try:
        row = create_vinculo_as_admin(
            db, admin_id, payload.user_id, payload.escritorio_id, payload.role
        )
    except UsuarioNaoEncontrado:
        raise HTTPException(status_code=404, detail="usuario nao encontrado")
    except EscritorioNaoEncontrado:
        # ADR-0008 §5: escritório alheio responde como inexistente (anti-enumeração).
        raise HTTPException(status_code=404, detail="escritorio nao encontrado")
    except OabObrigatoria as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except VinculoJaExiste:
        raise HTTPException(status_code=409, detail="vinculo ja existe")
    return {"status": "criado", "vinculo": vinculo_to_dict(row)}

@app.delete("/vinculos/{id}", dependencies=[Depends(require_role("admin"))])
def deletar_vinculo(id: str, admin_id: UUID = Depends(current_admin_id), db: Session = Depends(get_db)):
    """Regras em `services/vinculo.py::delete_vinculo_as_admin`."""
    try:
        delete_vinculo_as_admin(db, admin_id, id)
    except VinculoNaoEncontrado:
        # ADR-0008 §5: vínculo de escritório alheio responde como inexistente (anti-enumeração).
        raise HTTPException(status_code=404, detail="vinculo nao encontrado")
    except UltimoVinculo:
        raise HTTPException(status_code=409, detail="ultimo vinculo do usuario; desative o usuario")
    return {"status": "deletado"}

@app.post("/auth/login")
def auth_login(payload: dict, response: JSONResponse = None, db: Session = Depends(get_db)):
    login = str(payload.get("login", "") or "")
    password = str(payload.get("password", "") or "")
    if not login or not password:
        raise HTTPException(status_code=400, detail="login/password obrigatorios")
    user = get_user_by_login(db, login)
    if user is None or not verify_password(password, user.senha_hash):
        raise HTTPException(status_code=401, detail="credenciais invalidas")
    if not user.ativo:
        raise HTTPException(status_code=403, detail="usuario desativado")
    token = encode_token(user.user_id, user.nome, user.role.value)
    secure = (os.getenv("COOKIE_SECURE", "true").lower() != "false")
    resp = JSONResponse({"user": {"login": user.login, "nome": user.nome, "role": user.role.value}})
    resp.set_cookie(
        "access_token", token,
        httponly=True, samesite="strict", secure=secure,
        max_age=28800, path="/",
    )
    return resp

@app.post("/auth/logout")
def auth_logout(request: Request, db: Session = Depends(get_db), user=Depends(current_user)):
    resp = JSONResponse({"status": "logged_out"})
    resp.delete_cookie("access_token", path="/", httponly=True, samesite="strict")
    try:
        ip = request.client.host if request.client else None
        db.add(LogsAcesso(
            ts=datetime.now(timezone.utc),
            ip=ip,
            user_id=UUID(user["user_id"]),
            role=user.get("role"),
            escritorio_id=user.get("escritorio_id"),
            op="LOGOUT",
            path="/auth/logout",
            status_code=200,
        ))
        db.commit()
    except Exception:
        db.rollback()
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
    from uuid import UUID
    u = db.get(_UserModel, UUID(payload["sub"]))
    if not u:
        raise HTTPException(status_code=401, detail="usuario nao encontrado")
    escritorio_id = resolve_escritorio_ativo(db, request, u.user_id)
    return {
        "sub": payload["sub"],
        "nome": payload["nome"],
        "role": payload["role"],
        "escritorio_id": escritorio_id,
        "tem_oab_valida": bool(oabs_do_usuario(db, u.user_id)),
    }

@app.post("/users", status_code=201, response_model=UserCriadoOut,
          dependencies=[Depends(require_role("admin"))])
def criar_usuario(payload: UserCreate, admin_id: UUID = Depends(current_admin_id), db: Session = Depends(get_db)):
    """Cria o User (advogado ou assistente) e o Vínculo no Escritório no mesmo
    commit (regras em `services/usuario.py`)."""
    try:
        criado = create_user_with_vinculo(db, payload, admin_id)
    except SenhaFraca as exc:
        raise HTTPException(status_code=422, detail=exc.issues)
    except LoginJaExiste:
        raise HTTPException(status_code=409, detail="login ja existe")
    except EscritorioNaoEncontrado:
        # ADR-0008 §5: escritório alheio responde como inexistente (anti-enumeração).
        raise HTTPException(status_code=404, detail="escritorio nao encontrado")
    except (PapelAdminNaoPermitido, EscritorioObrigatorio, OabObrigatoria) as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    return UserCriadoOut.from_models(criado.user, criado.vinculo)

@app.get("/users", dependencies=[Depends(require_role("admin"))])
def listar_usuarios(admin_id: UUID = Depends(current_admin_id), db: Session = Depends(get_db)):
    """Só os Users que o admin pode ver (`services/vinculo.py::usuarios_visiveis`)."""
    rows = list_usuarios_visiveis(db, admin_id)
    extras = oabs_suplementares(db, [row.user_id for row in rows])
    return {"users": [_user_com_oabs(row, extras.get(row.user_id, [])).model_dump() for row in rows]}

def _user_com_oabs(row: _UserModel, suplementares) -> UserOut:
    return UserOut(
        user_id=row.user_id, login=row.login, nome=row.nome, role=row.role.value, ativo=row.ativo,
        oab_numero=row.oab_numero, oab_uf=row.oab_uf,
        oabs_suplementares=[OabDoUsuario.model_validate(oab) for oab in suplementares])

def _usuario_visivel(
    id: str, admin_id: UUID = Depends(current_admin_id), db: Session = Depends(get_db),
) -> _UserModel:
    """User do path que o admin pode ver. ADR-0008 §5: os outros respondem como
    inexistentes (anti-enumeração)."""
    try:
        row = get_usuario_visivel(db, admin_id, UUID(id))
    except ValueError:
        row = None
    if row is None:
        raise HTTPException(status_code=404, detail="usuario nao encontrado")
    return row


@app.put("/users/{id}/oabs", dependencies=[Depends(require_role("admin"))])
def editar_oabs(payload: OabsUpdate, row: _UserModel = Depends(_usuario_visivel), db: Session = Depends(get_db)):
    """Substitui a OAB principal e as suplementares (regras em `services/oabs_do_usuario.py`)."""
    try:
        edita_oabs(db, row, payload)
    except OabRecusada as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except OabPrincipalObrigatoria as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    return _user_com_oabs(row, oabs_suplementares(db, [row.user_id]).get(row.user_id, [])).model_dump()


def _gerar_senha_temporaria() -> str:
    """Senha temporária que sempre passa por password_policy (ADR-0006 §5)."""
    while True:
        candidata = "Tmp#" + secrets.token_urlsafe(8) + "9"
        if not password_policy(candidata):
            return candidata


@app.patch("/users/{id}/desativar", dependencies=[Depends(require_role("admin"))])
def desativar_usuario(row: _UserModel = Depends(_usuario_visivel), db: Session = Depends(get_db)):
    """Desativa usuário (ativo=false; nunca DELETE físico). Bloqueia a desativação
    do último admin ativo (409) — inclusive auto-desativação — para evitar lockout."""
    if row.role == UserRole.ADMIN and row.ativo:
        outros = db.exec(
            select(_UserModel).where(_UserModel.role == UserRole.ADMIN, _UserModel.ativo.is_(True))
        ).all()
        if len(outros) <= 1:
            raise HTTPException(status_code=409, detail="ultimo admin ativo nao pode ser desativado")
    row.ativo = False
    db.commit()
    db.refresh(row)
    return UserOut(user_id=row.user_id, login=row.login, nome=row.nome, role=row.role.value, ativo=row.ativo).model_dump()


@app.post("/users/{id}/resetar-senha", dependencies=[Depends(require_role("admin"))])
def resetar_senha_usuario(row: _UserModel = Depends(_usuario_visivel), db: Session = Depends(get_db)):
    """Redefine senha com temporária válida pela policy; senha retornada uma única vez."""
    temp = _gerar_senha_temporaria()
    row.senha_hash = hash_password(temp)
    db.commit()
    return {"login": row.login, "senha_temporaria": temp}


@app.get("/health")
def health():
    return {"status": "ok", "project": "judis-advocacia"}

@app.get("/reports/hipossufencia/{id_cliente}", dependencies=[Depends(require_vinculo())])
def relatorio_hipossufencia(
    id_cliente: str,
    user=Depends(current_user),
    db: Session = Depends(get_db),
    store: ObjectStore = Depends(get_object_store),
):
    """Gera Declaração de Hipossuficiência em PDF para um cliente específico.

    Isolamento de tenant: o cliente é filtrado pelo escritório do usuário logado.
    """

    # Valida formato do UUID do cliente
    try:
        cliente_uuid = UUID(id_cliente)
    except (ValueError, AttributeError):
        raise HTTPException(status_code=422, detail="id_cliente em formato inválido")

    # Busca cliente com isolamento de tenant
    row = get_cliente(db, str(id_cliente))
    if row is None:
        raise HTTPException(status_code=404, detail="Cliente não encontrado ou não pertence ao seu escritório")

    # Isolamento cross-tenant: 404 se registro pertencer a outro escritório
    if not _tenant_matches(row.escritorio_id, user):
        raise HTTPException(status_code=404, detail="Cliente não encontrado ou não pertence ao seu escritório")

    escritorio = _get_escritorio_do_usuario(db, user)

    try:
        timbre, declarante = build_report_inputs(row, escritorio, read_escritorio_logo(store, escritorio))
    except SensitiveDataError:
        raise HTTPException(
            status_code=500,
            detail="Não foi possível decifrar os dados sensíveis do cliente",
        )
    pdf_bytes = generate_declaracao_hipossuficiencia(
        timbre, declarante, _secoes_do_documento(db, escritorio, DocumentoEscritorio.DECLARACAO_HIPOSSUFICIENCIA),
        _agora_fortaleza(),
    )

    return _pdf_attachment(pdf_bytes, f"declaracao_hipossufencia_{id_cliente}.pdf")

@app.get(
    "/reports/procuracao/{id_cliente}",
    dependencies=[Depends(require_vinculo_role(
        "advogado", "apenas advogados vinculados ao escritório podem gerar a procuração",
    ))],
)
def relatorio_procuracao(
    id_cliente: str,
    user=Depends(current_user),
    db: Session = Depends(get_db),
    store: ObjectStore = Depends(get_object_store),
):
    """Gera a Procuração por Cliente em PDF; as Seções vêm do Escritório do usuário.

    Só advogado vinculado com OAB cadastrada emite.

    Isolamento de tenant: o cliente é filtrado pelo escritório do usuário logado.
    """
    cliente_uuid = _parse_uuid(id_cliente, "id_cliente")
    row = _get_cliente_do_escritorio(db, cliente_uuid, user)

    escritorio = _get_escritorio_do_usuario(db, user)

    advogado = get_user(db, user["user_id"])
    if advogado is None or not advogado.oab_numero or not advogado.oab_uf:
        raise HTTPException(status_code=409, detail="OAB do advogado não cadastrada")

    try:
        timbre, outorgante = build_report_inputs(row, escritorio, read_escritorio_logo(store, escritorio))
    except SensitiveDataError:
        raise HTTPException(
            status_code=500,
            detail="Não foi possível decifrar os dados sensíveis do cliente",
        )
    pdf_bytes = generate_procuracao_por_cliente(
        timbre, outorgante, _secoes_do_documento(db, escritorio, DocumentoEscritorio.PROCURACAO), _agora_fortaleza(),
    )

    return _pdf_attachment(pdf_bytes, f"procuracao_por_cliente_{cliente_uuid}.pdf")

@app.get(
    "/reports/contrato/{id_cliente}/processos",
    dependencies=[Depends(require_vinculo_role(
        "advogado", "apenas advogados vinculados ao escritório podem gerar o contrato",
    ))],
)
def relatorio_contrato_processos(
    id_cliente: str,
    user=Depends(current_user),
    db: Session = Depends(get_db)
):
    """Processos selecionáveis do Cliente para o diálogo do Contrato por Cliente.

    Só rótulos de exibição e o nome do Reclamado: nunca valor da causa,
    documentos ou observações.
    """
    cliente_uuid = _parse_uuid(id_cliente, "id_cliente")
    _get_cliente_do_escritorio(db, cliente_uuid, user)

    processos = [
        {
            "processo_id": str(processo.processo_id),
            "numero_processo": processo.numero_processo,
            "data_autua": processo.data_autua.isoformat() if processo.data_autua else None,
            "area": format_area(processo.id_area),
            "rito": format_rito(processo.id_rito),
            "reclamado_nome": reclamado_display_name(reclamado),
        }
        for processo, reclamado in list_processos_do_cliente(db, user["escritorio_id"], cliente_uuid)
    ]
    return {"processos": processos}

@app.get(
    "/reports/contrato/{id_cliente}",
    dependencies=[Depends(require_vinculo_role(
        "advogado", "apenas advogados vinculados ao escritório podem gerar o contrato",
    ))],
)
def relatorio_contrato(
    id_cliente: str,
    id_processo: str,
    user=Depends(current_user),
    db: Session = Depends(get_db),
    store: ObjectStore = Depends(get_object_store),
):
    """Gera o Contrato por Cliente em PDF para um Processo do Cliente.

    O contratado é o advogado logado. Cliente e Processo são filtrados pelo
    escritório do usuário; um Processo de outro Cliente é tratado como inexistente.
    """
    cliente_uuid = _parse_uuid(id_cliente, "id_cliente")
    processo_uuid = _parse_uuid(id_processo, "id_processo")
    cliente = _get_cliente_do_escritorio(db, cliente_uuid, user)

    processo = get_processo(db, str(processo_uuid))
    if (
        processo is None
        or not _tenant_matches(processo.id_escritorio, user)
        or processo.id_cliente != cliente_uuid
    ):
        raise HTTPException(status_code=404, detail="Processo não encontrado para este cliente")

    reclamado = get_reclamado(db, processo.id_reclamado)
    if reclamado is None or not _tenant_matches(reclamado.escritorio_id, user):
        raise HTTPException(status_code=404, detail="Reclamado do processo não encontrado")

    escritorio = _get_escritorio_do_usuario(db, user)

    advogado = get_user(db, user["user_id"])
    if advogado is None or not advogado.oab_numero or not advogado.oab_uf:
        raise HTTPException(status_code=409, detail="OAB do advogado não cadastrada")

    try:
        timbre, contratante = build_report_inputs(cliente, escritorio, read_escritorio_logo(store, escritorio))
    except SensitiveDataError:
        raise HTTPException(
            status_code=500,
            detail="Não foi possível decifrar os dados sensíveis do cliente",
        )
    try:
        objeto = build_objeto_contrato(processo, reclamado)
    except SensitiveDataError:
        raise HTTPException(
            status_code=500,
            detail="Não foi possível decifrar os dados sensíveis do reclamado",
        )
    # No contrato, as Observações da ficha são as do Processo, não as do Cliente.
    contratante = dataclasses.replace(contratante, observacoes=processo.observacao or "")
    pdf_bytes = generate_contrato_por_cliente(
        timbre, contratante, build_advogado_emissor(advogado), objeto,
        build_contratado(escritorio), _secoes_do_documento(db, escritorio, DocumentoEscritorio.CONTRATO),
        _agora_fortaleza(),
    )

    return _pdf_attachment(pdf_bytes, f"contrato_por_cliente_{cliente_uuid}_{processo_uuid}.pdf")


_UNREADABLE_PARTY_DETAIL = {
    "reclamado": "Não foi possível decifrar os dados sensíveis do reclamado",
    "cliente": "Não foi possível decifrar os dados sensíveis do cliente",
}


def _get_reclamado_do_escritorio(db, reclamado_uuid: UUID, user):
    """Reclamado do escritório do usuário logado, ou 404 (inexistente ou de outro tenant)."""
    reclamado = get_reclamado(db, reclamado_uuid)
    if reclamado is None or not _tenant_matches(reclamado.escritorio_id, user):
        raise HTTPException(
            status_code=404, detail="Reclamado não encontrado ou não pertence ao seu escritório",
        )
    return reclamado


def _processos_por_reclamado_pdf(db, store, user, reclamado, processos, titulo: str, filename: str) -> Response:
    """Processos (já filtrados) de um Reclamado → resposta com o PDF do relatório.

    Comum a Processos por Reclamado e Processos por Cliente: 404 sem escritório,
    valor da causa em branco para assistentes, 500 se um documento não decifra.
    """
    escritorio = _get_escritorio_do_usuario(db, user)

    try:
        dados_reclamado, dados_processos = build_processos_por_reclamado(
            reclamado, processos, mostrar_valor_causa=user["role"] != "assistente",
        )
    except UnreadablePartyError as exc:
        raise HTTPException(status_code=500, detail=_UNREADABLE_PARTY_DETAIL[exc.parte])
    pdf_bytes = generate_relatorio_processos(
        _timbre_do_escritorio(escritorio, store), [(dados_reclamado, d) for d in dados_processos],
        _agora_fortaleza(), titulo=titulo,
    )
    return _pdf_attachment(pdf_bytes, filename)


@app.get("/reports/processos-por-reclamado/{id_reclamado}", dependencies=[Depends(require_vinculo())])
def relatorio_processos_por_reclamado(
    id_reclamado: str,
    user=Depends(current_user),
    db: Session = Depends(get_db),
    store: ObjectStore = Depends(get_object_store),
):
    """Gera o relatório Processos por Reclamado em PDF (qualquer vínculo).

    Reclamado, Processos e Clientes são filtrados pelo escritório do usuário;
    para assistentes o valor da causa sai em branco, como em `GET /processos`.
    """
    reclamado_uuid = _parse_uuid(id_reclamado, "id_reclamado")
    reclamado = _get_reclamado_do_escritorio(db, reclamado_uuid, user)

    processos = list_processos_do_reclamado(db, user["escritorio_id"], reclamado_uuid)
    if not processos:
        raise HTTPException(status_code=404, detail="Nenhum processo cadastrado para este reclamado")

    return _processos_por_reclamado_pdf(
        db, store, user, reclamado, processos, TITLE_POR_RECLAMADO,
        f"processos_por_reclamado_{reclamado_uuid}.pdf",
    )


@app.get(
    "/reports/processos-por-cliente/{id_cliente}/reclamados",
    dependencies=[Depends(require_vinculo())],
)
def relatorio_processos_por_cliente_reclamados(
    id_cliente: str,
    user=Depends(current_user),
    db: Session = Depends(get_db)
):
    """Reclamados selecionáveis no diálogo do Processos por Cliente (qualquer vínculo).

    Um item por Reclamado contra o qual o Cliente tem Processos no escritório,
    com a contagem; só o nome de exibição, nunca documentos, valores ou observações.
    """
    cliente_uuid = _parse_uuid(id_cliente, "id_cliente")
    _get_cliente_do_escritorio(db, cliente_uuid, user)
    return {"reclamados": list_reclamados_do_cliente(db, user["escritorio_id"], cliente_uuid)}


@app.get("/reports/processos-por-cliente/{id_cliente}", dependencies=[Depends(require_vinculo())])
def relatorio_processos_por_cliente(
    id_cliente: str,
    id_reclamado: str,
    user=Depends(current_user),
    db: Session = Depends(get_db),
    store: ObjectStore = Depends(get_object_store),
):
    """Gera o Processos por Cliente em PDF (qualquer vínculo).

    É o Processos por Reclamado com o título "Processo por Cliente" e só os
    Processos do Reclamado cujo autor é o Cliente; tudo filtrado pelo escritório.
    """
    cliente_uuid = _parse_uuid(id_cliente, "id_cliente")
    reclamado_uuid = _parse_uuid(id_reclamado, "id_reclamado")
    _get_cliente_do_escritorio(db, cliente_uuid, user)
    reclamado = _get_reclamado_do_escritorio(db, reclamado_uuid, user)

    processos = list_processos_do_reclamado(
        db, user["escritorio_id"], reclamado_uuid, cliente_id=cliente_uuid,
    )
    if not processos:
        raise HTTPException(status_code=404, detail="Nenhum processo deste cliente contra este reclamado")

    return _processos_por_reclamado_pdf(
        db, store, user, reclamado, processos, TITLE_POR_CLIENTE,
        f"processos_por_cliente_{cliente_uuid}_{reclamado_uuid}.pdf",
    )


@app.get("/reports/processos", dependencies=[Depends(require_vinculo())])
def relatorio_processos(
    id_cliente: str | None = None,
    id_reclamado: str | None = None,
    area: str | None = None,
    rito: str | None = None,
    data_autuacao_de: str | None = None,
    data_autuacao_ate: str | None = None,
    status: str | None = None,
    sem_numero: bool = False,
    user=Depends(current_user),
    db: Session = Depends(get_db),
    store: ObjectStore = Depends(get_object_store),
):
    """Gera o relatório dos Processos filtrados em PDF (qualquer vínculo).

    Mesmos filtros e mesma consulta de `GET /processos` (sem paginação), para a
    tabela de /relatorios e o PDF nunca divergirem. Título e nome do arquivo
    dependem das partes filtradas; Área, Rito, Status, Sem número CNJ e período
    saem numa linha sob o título.
    """
    filtros = _filtros_de_processos(
        area, rito, data_autuacao_de, data_autuacao_ate, id_cliente, id_reclamado,
        status, sem_numero,
    )
    if id_reclamado is not None:
        _get_reclamado_do_escritorio(db, UUID(id_reclamado), user)
    if id_cliente is not None:
        _get_cliente_do_escritorio(db, UUID(id_cliente), user)

    processos, _ = list_processos(db, user["escritorio_id"], **filtros.como_kwargs())
    if not processos:
        raise HTTPException(status_code=404, detail="Nenhum processo encontrado para os filtros informados")

    escritorio = _get_escritorio_do_usuario(db, user)
    clientes, reclamados = partes_dos_processos(db, user["escritorio_id"], processos)
    try:
        relatorio = gerar_relatorio_processos(
            _timbre_do_escritorio(escritorio, store), processos, clientes, reclamados, filtros,
            _agora_fortaleza(), mostrar_valor_causa=user["role"] != "assistente",
        )
    except UnreadablePartyError as exc:
        raise HTTPException(status_code=500, detail=_UNREADABLE_PARTY_DETAIL[exc.parte])
    return _pdf_attachment(relatorio.pdf, relatorio.filename)


@app.get("/reports/processo/{id_processo}", dependencies=[Depends(require_vinculo())])
def relatorio_processo(
    id_processo: str,
    user=Depends(current_user),
    db: Session = Depends(get_db),
    store: ObjectStore = Depends(get_object_store),
):
    """Gera o Relatório do Processo em PDF (qualquer vínculo; `RptProcessoPorCliente`).

    Cliente e Reclamado só entram se forem do escritório do usuário; ausentes,
    seus campos saem em branco. Para assistentes o valor da causa sai em branco.
    """
    processo_uuid = _parse_uuid(id_processo, "id_processo")
    processo = get_processo(db, str(processo_uuid))
    if processo is None or not _tenant_matches(processo.id_escritorio, user):
        raise HTTPException(
            status_code=404, detail="Processo não encontrado ou não pertence ao seu escritório",
        )
    escritorio = _get_escritorio_do_usuario(db, user)

    cliente = _parte_do_escritorio(db, get_cliente, processo.id_cliente, user)
    reclamado = _parte_do_escritorio(db, get_reclamado, processo.id_reclamado, user)

    try:
        dados_reclamado, dados_processo = build_relatorio_processo(
            processo, cliente, reclamado, mostrar_valor_causa=user["role"] != "assistente",
        )
    except UnreadablePartyError as exc:
        raise HTTPException(status_code=500, detail=_UNREADABLE_PARTY_DETAIL[exc.parte])
    pdf_bytes = generate_relatorio_processo(
        _timbre_do_escritorio(escritorio, store), dados_reclamado, dados_processo,
        _agora_fortaleza(),
    )
    return _pdf_attachment(pdf_bytes, f"processo_{processo_uuid}.pdf")


@app.get("/admin/logs_acesso", dependencies=[Depends(require_role("admin"))])
def admin_logs_acesso(
    busca: str | None = None,
    page: Pagination = Depends(pagination),
    user=Depends(current_user),
    db: Session = Depends(get_db),
):
    """LogsAcesso — somente Administrador (ADR-0007), paginado (`pagination`).

    Só os logs dos Escritórios dos quais o admin logado é responsável
    (ADR-0008 §5). Mais novo primeiro; `busca` filtra por operação ou path;
    `total` conta as linhas visíveis após o filtro, antes de limit/offset.
    """
    rows, total = list_logs_acesso(db, user["user_id"], busca=busca, limit=page.limit, offset=page.offset)
    return {"status": "ok", "logs": [log_acesso_to_dict(r) for r in rows], "total": total}
