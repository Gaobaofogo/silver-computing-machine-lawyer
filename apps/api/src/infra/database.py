def _like(column, term: str):
    """`column` contém `term`, sem diferenciar maiúsculas. `%` e `_` digitados
    pelo usuário valem como texto, não como curingas do LIKE."""
    escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return column.ilike(f"%{escaped}%", escape="\\")


def _nome_exibido_reclamado():
    """Expressão SQL do nome de exibição do Reclamado: razão social da PJ
    (ou o nome, se a PJ não tem razão), nome da PF; nunca NULL."""
    from sqlalchemy import case, func
    from apps.api.src.models.reclamado import Reclamado
    return case(
        (Reclamado.tipo == "pj", func.coalesce(Reclamado.razao, Reclamado.nome, "")),
        else_=func.coalesce(Reclamado.nome, ""),
    )


from sqlalchemy import Date as _Date
from sqlalchemy.ext.compiler import compiles as _compiles
from sqlalchemy.sql.functions import FunctionElement as _FunctionElement


class _DataEmSaoPaulo(_FunctionElement):
    """Data, em America/Sao_Paulo, de um instante gravado em UTC (ex.: `created_at`)."""
    type = _Date()
    inherit_cache = True
    name = "data_em_sao_paulo"


@_compiles(_DataEmSaoPaulo)
def _data_em_sao_paulo_sqlite(element, compiler, **kw):
    # SQLite (testes) não tem base de fusos: deslocamento fixo de -3h,
    # o de São Paulo desde o fim do horário de verão (2019).
    return "date(%s, '-3 hours')" % compiler.process(element.clauses, **kw)


@_compiles(_DataEmSaoPaulo, "postgresql")
def _data_em_sao_paulo_postgres(element, compiler, **kw):
    # A coluna tem fuso ou não, conforme a versão do SQLModel que a criou. O CAST serve às
    # duas: a sem fuso é lida no fuso da sessão, que é UTC no nosso Postgres.
    return (
        "CAST(timezone('America/Sao_Paulo', CAST(%s AS TIMESTAMP WITH TIME ZONE)) AS DATE)"
        % compiler.process(element.clauses, **kw)
    )


def _numero_cnj_em_branco():
    """Processo sem número CNJ: `numero_processo` nulo, vazio ou só espaços."""
    from sqlalchemy import func, or_
    from apps.api.src.models.processo import Processo
    return or_(
        Processo.numero_processo.is_(None), func.trim(Processo.numero_processo) == "",
    )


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
from uuid import UUID, uuid4

from fastapi import HTTPException
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine, select
from sqlmodel.sql.expression import SelectOfScalar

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
    from apps.api.src.models import auth, cliente, processo, reclamado, escritorio, vinculo, audit, publicacao  # noqa: F401

    SQLModel.metadata.create_all(engine)


def drop_db() -> None:
    from apps.api.src.models import auth, cliente, processo, reclamado, escritorio, vinculo, audit, publicacao  # noqa: F401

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
    from apps.api.src.services.historico import ao_gravar_numero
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
    ao_gravar_numero(session, row, None)
    session.commit()
    session.refresh(row)
    return row


def list_processos(
    session,
    escritorio_id,
    area=None,
    rito=None,
    status=None,
    sem_numero=False,
    data_autuacao_de=None,
    data_autuacao_ate=None,
    id_reclamado=None,
    id_cliente=None,
    cliente=None,
    reclamado=None,
    limit=None,
    offset=None,
):
    """Página de processos do escritório: `(linhas, total)`.

    `cliente`/`reclamado`: parte do nome (sem diferenciar caixa) do Cliente
    (`nome_completo`) ou do Reclamado (nome de exibição) do mesmo escritório;
    Processos sem essa parte ficam de fora só quando o filtro é dado. Espaços
    nas pontas são ignorados; valor vazio ou só espaços não filtra.

    `status`: um StatusProcesso ou um conjunto deles (ex.: `STATUS_ATIVOS`).
    `sem_numero`: só Processos com número CNJ nulo, vazio ou só espaços.

    Ordem: mais recentes primeiro (`created_at` desc), `processo_id` como
    desempate (ADR-0012). Sem `limit` devolve tudo; `limit=0` só o total.
    """
    from apps.api.src.models.cliente import Cliente
    from apps.api.src.models.processo import Processo
    from apps.api.src.models.reclamado import Reclamado
    from uuid import UUID
    tenant = _as_uuid(escritorio_id)
    stmt = select(Processo).where(Processo.id_escritorio == tenant)

    def parte_com_nome(stmt, parte, liga_ao_processo, nome, termo):
        """Só Processos cuja `parte` (do mesmo escritório) tem `termo` em `nome`."""
        termo = (termo or "").strip()
        if not termo:
            return stmt
        return stmt.join(
            parte, liga_ao_processo & (parte.escritorio_id == tenant),
        ).where(_like(nome, termo))

    stmt = parte_com_nome(
        stmt, Cliente, Cliente.cliente_id == Processo.id_cliente,
        Cliente.nome_completo, cliente,
    )
    stmt = parte_com_nome(
        stmt, Reclamado, Reclamado.reclamado_id == Processo.id_reclamado,
        _nome_exibido_reclamado(), reclamado,
    )
    if area is not None:
        stmt = stmt.where(Processo.id_area == area)
    if rito is not None:
        stmt = stmt.where(Processo.id_rito == rito)
    if isinstance(status, (set, frozenset)):
        stmt = stmt.where(Processo.status.in_(status))
    elif status is not None:
        stmt = stmt.where(Processo.status == status)
    if sem_numero:
        stmt = stmt.where(_numero_cnj_em_branco())
    if data_autuacao_de is not None:
        stmt = stmt.where(Processo.data_autua >= data_autuacao_de)
    if data_autuacao_ate is not None:
        stmt = stmt.where(Processo.data_autua <= data_autuacao_ate)
    if id_reclamado is not None:
        try:
            stmt = stmt.where(Processo.id_reclamado == UUID(str(id_reclamado)))
        except ValueError:
            return [], 0  # id malformado: nenhum processo casa com o filtro
    if id_cliente is not None:
        stmt = stmt.where(Processo.id_cliente == _as_uuid(id_cliente))
    stmt = stmt.order_by(Processo.created_at.desc(), Processo.processo_id.desc())
    return paginate(session, stmt, limit, offset)


def partes_dos_processos(session, escritorio_id, processos):
    """Clientes e Reclamados de `processos`, só do mesmo escritório.

    `(clientes, reclamados)`: dicts id → linha ORM; parte ausente ou de outro
    escritório fica de fora. Duas consultas.
    """
    from apps.api.src.models.cliente import Cliente
    from apps.api.src.models.reclamado import Reclamado
    tenant = _as_uuid(escritorio_id)
    ids_cliente = {p.id_cliente for p in processos}
    ids_reclamado = {p.id_reclamado for p in processos}
    clientes = {
        c.cliente_id: c
        for c in session.exec(select(Cliente).where(
            Cliente.escritorio_id == tenant, Cliente.cliente_id.in_(ids_cliente),
        ))
    } if ids_cliente else {}
    reclamados = {
        r.reclamado_id: r
        for r in session.exec(select(Reclamado).where(
            Reclamado.escritorio_id == tenant, Reclamado.reclamado_id.in_(ids_reclamado),
        ))
    } if ids_reclamado else {}
    return clientes, reclamados


def nomes_das_partes(session, escritorio_id, processos):
    """Nomes de exibição das partes de `processos`, só do mesmo escritório.

    `{processo_id: {"nome_cliente", "nome_reclamado"}}`; parte ausente ou de
    outro escritório vira "". Cliente: `nome_completo`; Reclamado: regra dos
    relatórios (`reclamado_display_name`). Sem documentos.
    """
    from apps.api.src.domain.partes import reclamado_display_name
    clientes, reclamados = partes_dos_processos(session, escritorio_id, processos)
    return {
        p.processo_id: {
            "nome_cliente": (clientes[p.id_cliente].nome_completo or "")
            if p.id_cliente in clientes else "",
            "nome_reclamado": reclamado_display_name(reclamados[p.id_reclamado])
            if p.id_reclamado in reclamados else "",
        }
        for p in processos
    }


def get_painel(session, escritorio_id, user_id, hoje):
    """Números do Dashboard do escritório (`GET /painel`), só com consultas de
    agregação: nada de carregar listas. Um bloco por chave; cada bloco é uma
    função `_painel_*` que recebe `(session, tenant)` (e `hoje`, a data do
    escritório, quando depende do dia; e `user_id`, quando depende de quem
    olha). Sem Dados Sensíveis."""
    tenant = _as_uuid(escritorio_id)
    return {
        "totais": _painel_totais(session, tenant),
        "publicacoes": _painel_publicacoes(session, tenant, user_id),
        "por_status": _painel_por_status(session, tenant),
        "sem_numero": _painel_sem_numero(session, tenant),
        "parados": _painel_parados(session, tenant, hoje),
        "ultimas_movimentacoes": _painel_ultimas_movimentacoes(session, tenant),
        "valor_ativo": _painel_valor_ativo(session, tenant),
        "por_area": _painel_por_area(session, tenant),
        "novos_por_mes": _painel_novos_por_mes(session, tenant, hoje),
    }


def _painel_publicacoes(session, tenant, user_id):
    """Publicações Pendentes do escritório e, delas, as que este usuário não abriu."""
    from apps.api.src.infra.publicacoes import conta_pendentes

    pendentes, nao_lidas = conta_pendentes(session, tenant, user_id)
    return {"pendentes": pendentes, "nao_lidas": nao_lidas}


MESES_NOVOS_POR_MES = 12


def _painel_novos_por_mes(session, tenant, hoje):
    """Processos por mês de `data_autua` nos últimos `MESES_NOVOS_POR_MES`
    meses (o atual e os anteriores), do mais antigo ao atual, zero incluído.
    Sem data de autuação ou fora da janela não conta."""
    from datetime import date
    from sqlalchemy import extract, func
    from apps.api.src.models.processo import Processo

    def primeiro_dia(indice):
        """Dia 1 do mês de índice `ano * 12 + mês - 1`."""
        ano, mes = divmod(indice, 12)
        return date(ano, mes + 1, 1)

    indice_atual = hoje.year * 12 + hoje.month - 1
    meses = [
        primeiro_dia(i)
        for i in range(indice_atual - MESES_NOVOS_POR_MES + 1, indice_atual + 1)
    ]
    inicio, fim = meses[0], primeiro_dia(indice_atual + 1)

    ano = extract("year", Processo.data_autua)
    mes = extract("month", Processo.data_autua)
    contagem = {
        (int(a), int(m)): n
        for a, m, n in session.exec(
            select(ano, mes, func.count())
            .where(Processo.id_escritorio == tenant)
            .where(Processo.data_autua >= inicio)
            .where(Processo.data_autua < fim)
            .group_by(ano, mes)
        )
    }
    return [
        {"mes": f"{m.year:04d}-{m.month:02d}", "total": contagem.get((m.year, m.month), 0)}
        for m in meses
    ]


def _painel_por_area(session, tenant):
    """Processos ativos por Área: sempre as cinco, na ordem do enum, zero incluído."""
    from sqlalchemy import func
    from apps.api.src.models.processo import Area, Processo, STATUS_ATIVOS
    contagem = {
        Area(area).value: n
        for area, n in session.exec(
            select(Processo.id_area, func.count())
            .where(Processo.id_escritorio == tenant)
            .where(Processo.status.in_(STATUS_ATIVOS))
            .group_by(Processo.id_area)
        )
    }
    return [{"area": a.value, "total": contagem.get(a.value, 0)} for a in Area]


def _painel_valor_ativo(session, tenant):
    """Soma de `valor_causa` dos Processos ativos, como string decimal com
    duas casas ("0.00" sem nenhum). Quem esconde do `assistente` é a rota."""
    from decimal import Decimal
    from sqlalchemy import func
    from apps.api.src.models.processo import Processo, STATUS_ATIVOS

    soma = session.exec(
        select(func.coalesce(func.sum(Processo.valor_causa), 0))
        .where(Processo.id_escritorio == tenant)
        .where(Processo.status.in_(STATUS_ATIVOS))
    ).one()
    return str(Decimal(str(soma)).quantize(Decimal("0.01")))


LIMITE_ULTIMAS_MOVIMENTACOES = 10


def _painel_ultimas_movimentacoes(session, tenant):
    """Até `LIMITE_ULTIMAS_MOVIMENTACOES` Movimentações do escritório, as de
    `data_movimento` mais recente primeiro e, na mesma data, as cadastradas
    por último (`created_at`)."""
    from apps.api.src.models.processo import (
        MovimentoProcessual, Processo, StatusProcesso,
    )

    def _status(valor):
        return StatusProcesso(valor).value if valor else None

    rows = session.exec(
        select(MovimentoProcessual, Processo.numero_processo)
        .join(Processo, Processo.processo_id == MovimentoProcessual.processo_id)
        .where(Processo.id_escritorio == tenant)
        .order_by(
            MovimentoProcessual.data_movimento.desc(),
            MovimentoProcessual.created_at.desc(),
        )
        .limit(LIMITE_ULTIMAS_MOVIMENTACOES)
    ).all()
    return [
        {
            "movimento_id": str(m.movimento_id),
            "processo_id": str(m.processo_id),
            "numero_processo": numero,
            "data_movimento": m.data_movimento.isoformat(),
            "tipo": m.tipo,
            "status_anterior": _status(m.status_anterior),
            "status_novo": _status(m.status_novo),
        }
        for m, numero in rows
    ]


DIAS_PARADO = 30
LIMITE_PARADOS = 10


def _painel_parados(session, tenant, hoje):
    """Processos parados: ativos cuja referência (última `data_movimento` ou,
    sem Movimentação, a data de `created_at` em São Paulo) é de `DIAS_PARADO` dias ou mais
    antes de `hoje`. `total` conta todos; `processos` traz até
    `LIMITE_PARADOS`, os mais antigos primeiro, `processo_id` como desempate."""
    from datetime import timedelta
    from sqlalchemy import Date, func
    from apps.api.src.models.processo import (
        MovimentoProcessual, Processo, STATUS_ATIVOS, StatusProcesso,
    )

    ultima = (
        select(
            MovimentoProcessual.processo_id,
            func.max(MovimentoProcessual.data_movimento).label("ultima"),
        )
        .group_by(MovimentoProcessual.processo_id)
        .subquery()
    )
    referencia = func.coalesce(
        ultima.c.ultima, _DataEmSaoPaulo(Processo.created_at), type_=Date,
    ).label("referencia")
    parados = (
        select(Processo, ultima.c.ultima, referencia)
        .join(ultima, ultima.c.processo_id == Processo.processo_id, isouter=True)
        .where(Processo.id_escritorio == tenant)
        .where(Processo.status.in_(STATUS_ATIVOS))
        .where(referencia <= hoje - timedelta(days=DIAS_PARADO))
    )
    total = session.exec(select(func.count()).select_from(parados.subquery())).one()
    rows = session.exec(
        parados.order_by(referencia, Processo.processo_id).limit(LIMITE_PARADOS)
    ).all()
    nomes = nomes_das_partes(session, tenant, [p for p, _, _ in rows])
    return {
        "dias": DIAS_PARADO,
        "total": total,
        "processos": [
            {
                "processo_id": str(p.processo_id),
                "numero_processo": p.numero_processo,
                "status": StatusProcesso(p.status).value,
                **nomes[p.processo_id],
                "ultima_movimentacao": ultima_mov.isoformat() if ultima_mov else None,
                "referencia": ref.isoformat(),
                "dias_parado": (hoje - ref).days,
            }
            for p, ultima_mov, ref in rows
        ],
    }


def _painel_totais(session, tenant):
    from sqlalchemy import func
    from apps.api.src.models.cliente import Cliente
    from apps.api.src.models.processo import MovimentoProcessual, Processo
    from apps.api.src.models.reclamado import Reclamado

    def total(stmt):
        return session.exec(stmt).one()

    return {
        "processos": total(select(func.count()).select_from(Processo)
                           .where(Processo.id_escritorio == tenant)),
        "clientes": total(select(func.count()).select_from(Cliente)
                          .where(Cliente.escritorio_id == tenant)),
        "reclamados": total(select(func.count()).select_from(Reclamado)
                            .where(Reclamado.escritorio_id == tenant)),
        "movimentos": total(
            select(func.count()).select_from(MovimentoProcessual)
            .join(Processo, Processo.processo_id == MovimentoProcessual.processo_id)
            .where(Processo.id_escritorio == tenant)
        ),
    }


def _painel_por_status(session, tenant):
    """Processos por StatusProcesso: sempre as quatro chaves, zero incluído."""
    from sqlalchemy import func
    from apps.api.src.models.processo import Processo, StatusProcesso
    contagem = {
        StatusProcesso(status).value: n
        for status, n in session.exec(
            select(Processo.status, func.count())
            .where(Processo.id_escritorio == tenant)
            .group_by(Processo.status)
        )
    }
    return {s.value: contagem.get(s.value, 0) for s in StatusProcesso}


def _painel_sem_numero(session, tenant):
    """Processos (todos os status) com número CNJ nulo, vazio ou em branco."""
    from sqlalchemy import func
    from apps.api.src.models.processo import Processo
    return session.exec(
        select(func.count()).select_from(Processo)
        .where(Processo.id_escritorio == tenant)
        .where(_numero_cnj_em_branco())
    ).one()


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


def list_reclamados_do_cliente(session, escritorio_id, cliente_id):
    """Reclamados contra os quais o Cliente tem Processos no tenant, com a contagem.

    Um dict por Reclamado: `reclamado_id`, `nome` (nome de exibição) e
    `quantidade_processos`. Ordem: nome sem distinção de caixa; empates por
    `reclamado_id`. Processos sem Reclamado ficam de fora.
    """
    from apps.api.src.domain.partes import reclamado_display_name
    opcoes: dict[str, dict] = {}
    for _, reclamado in list_processos_do_cliente(session, escritorio_id, cliente_id):
        if reclamado is None:
            continue
        reclamado_id = str(reclamado.reclamado_id)
        opcao = opcoes.setdefault(reclamado_id, {
            "reclamado_id": reclamado_id,
            "nome": reclamado_display_name(reclamado),
            "quantidade_processos": 0,
        })
        opcao["quantidade_processos"] += 1
    return sorted(opcoes.values(), key=lambda o: (o["nome"].casefold(), o["reclamado_id"]))


def list_processos_do_reclamado(session, escritorio_id, reclamado_id, cliente_id=None):
    """Processos de um Reclamado no tenant, com o Cliente de cada um (ou None).

    Com `cliente_id`, só os Processos desse Cliente (Processos por Cliente).
    Sem paginação (relatório). Ordem: data de autuação decrescente (nulas por
    último), depois criação crescente.
    """
    from apps.api.src.models.cliente import Cliente
    from apps.api.src.models.processo import Processo
    tenant = _as_uuid(escritorio_id)
    stmt = (
        select(Processo, Cliente)
        .join(
            Cliente,
            (Cliente.cliente_id == Processo.id_cliente) & (Cliente.escritorio_id == tenant),
            isouter=True,
        )
        .where(Processo.id_escritorio == tenant)
        .where(Processo.id_reclamado == _as_uuid(reclamado_id))
        .order_by(
            Processo.data_autua.is_(None),
            Processo.data_autua.desc(),
            Processo.created_at.asc(),
        )
    )
    if cliente_id is not None:
        stmt = stmt.where(Processo.id_cliente == _as_uuid(cliente_id))
    return list(session.exec(stmt))


def get_processo(session, processo_id: str, trava: bool = False):
    """O Processo, ou None. Com `trava`, a linha fica travada até o commit: ninguém o
    exclui enquanto se grava algo dele."""
    from apps.api.src.models.processo import Processo
    from uuid import UUID
    try:
        pid = UUID(processo_id)
    except ValueError:
        return None
    try:
        return session.get(Processo, pid, with_for_update=trava or None)
    except Exception:
        return None


def update_processo(session, processo_id: str, payload, escritorio_id=None):
    from apps.api.src.models.processo import Processo
    from apps.api.src.services.historico import ao_gravar_numero
    from uuid import UUID
    try:
        pid = UUID(processo_id)
    except ValueError:
        return None
    # Travado e relido: a busca que está gravando Publicações dele termina antes, a próxima
    # já vê a mudança, e o número comparado é o que está mesmo no banco.
    row = session.get(Processo, pid, with_for_update=True, populate_existing=True)
    if row is None:
        return None
    if not _pertence_ao_escritorio(row.id_escritorio, escritorio_id):
        return None
    numero_anterior = row.numero_processo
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
    ao_gravar_numero(session, row, numero_anterior)
    session.commit()
    session.refresh(row)
    return row


def delete_processo(session, processo_id: str, escritorio_id=None) -> bool:
    """Exclui o Processo e tudo que é só dele, num só commit: Movimentações (digitadas e
    do DJEN), Publicações, leituras e buscas."""
    from sqlalchemy import delete
    from apps.api.src.models.processo import MovimentoProcessual, Processo
    from apps.api.src.services.historico import ao_excluir_processo
    from uuid import UUID
    try:
        pid = UUID(processo_id)
    except ValueError:
        return False
    # Travado: ninguém grava Publicação nem Movimentação dele enquanto sai.
    row = session.get(Processo, pid, with_for_update=True, populate_existing=True)
    if row is None:
        return False
    if not _pertence_ao_escritorio(row.id_escritorio, escritorio_id):
        return False
    ao_excluir_processo(session, row)
    session.exec(delete(MovimentoProcessual).where(MovimentoProcessual.processo_id == pid))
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


def list_movimentos(session, escritorio_id, processo_id=None, busca=None, tipo=None, data_de=None, data_ate=None, limit=None, offset=None):
    """Página de movimentos do escritório: `(linhas, total)`.

    Cada linha é `(MovimentoProcessual, numero_processo, publicacao_cancelada)`; o
    último é sempre False na Movimentação digitada. Mais recentes
    primeiro por `created_at`, `movimento_id` como desempate (ADR-0012). O
    tenant vem do Processo dono do movimento. Os filtros se somam; `busca`
    casa tipo, descrição ou número do processo.
    """
    from uuid import UUID

    from sqlalchemy import or_

    from apps.api.src.models.processo import MovimentoProcessual, Processo
    from apps.api.src.models.publicacao import Publicacao

    stmt = (
        select(MovimentoProcessual, Processo.numero_processo,
               Publicacao.cancelada_em.is_not(None).label("publicacao_cancelada"))
        .join(Processo, Processo.processo_id == MovimentoProcessual.processo_id)
        .outerjoin(Publicacao, Publicacao.publicacao_id == MovimentoProcessual.publicacao_id)
        .where(Processo.id_escritorio == _as_uuid(escritorio_id))
    )
    if processo_id:
        try:
            stmt = stmt.where(MovimentoProcessual.processo_id == UUID(str(processo_id)))
        except ValueError:
            return [], 0  # id malformado: nenhum movimento casa com o filtro
    if busca:
        stmt = stmt.where(or_(
            _like(MovimentoProcessual.tipo, busca),
            _like(MovimentoProcessual.descricao, busca),
            _like(Processo.numero_processo, busca),
        ))
    if tipo:
        stmt = stmt.where(_like(MovimentoProcessual.tipo, tipo))
    if data_de:
        stmt = stmt.where(MovimentoProcessual.data_movimento >= data_de)
    if data_ate:
        stmt = stmt.where(MovimentoProcessual.data_movimento <= data_ate)
    stmt = stmt.order_by(MovimentoProcessual.created_at.desc(), MovimentoProcessual.movimento_id.desc())
    return paginate(session, stmt, limit, offset)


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
    from apps.api.src.models.processo import StatusProcesso

    def _status(valor):
        return StatusProcesso(valor).value if valor else None

    return {
        "movimento_id": str(row.movimento_id),
        "processo_id": str(row.processo_id),
        "data_movimento": row.data_movimento.isoformat() if row.data_movimento else None,
        "tipo": row.tipo,
        "descricao": row.descricao,
        "status_anterior": _status(row.status_anterior),
        "status_novo": _status(row.status_novo),
        "publicacao_id": str(row.publicacao_id) if row.publicacao_id else None,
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
    # Erro de banco (ex.: coluna ausente por migração não aplicada) não é "não
    # encontrado": deixa propagar, senão a rota responde 404 a um escritório existente.
    return session.get(Escritorio, eid)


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


def set_escritorio_logo(session, row, logo_key: str | None):
    """Grava (ou limpa, com None) a chave do logo; atualiza `updated_at` (cache-busting do preview)."""
    row.logo = logo_key
    row.updated_at = datetime.now().astimezone()
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


def list_escritorios(session, ids: SelectOfScalar[UUID]) -> list:
    """Escritórios cujo `escritorio_id` está na subconsulta `ids`."""
    from apps.api.src.models.escritorio import Escritorio
    from sqlmodel import select
    return list(session.exec(
        select(Escritorio).where(Escritorio.escritorio_id.in_(ids))
    ))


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
        "logo_url": f"/escritorios/{row.escritorio_id}/logo" if row.logo else None,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


def list_secoes_documento(session, escritorio_id, documento) -> list:
    """Seções do Documento do Escritório, na ordem (`posicao`)."""
    from apps.api.src.models.escritorio import SecaoDocumento
    return list(session.exec(
        select(SecaoDocumento)
        .where(SecaoDocumento.escritorio_id == _as_uuid(escritorio_id))
        .where(SecaoDocumento.documento == documento)
        .order_by(SecaoDocumento.posicao)
    ))


def update_secoes_documento(session, escritorio, documento, secoes, contratado=None) -> list:
    """Troca a lista inteira de Seções do documento numa só transação.

    `secoes`: [(titulo, corpo), ...] já validadas, na ordem. No Contrato,
    `contratado` substitui também o CONTRATADO. Devolve as Seções salvas.
    """
    from sqlmodel import delete
    from apps.api.src.models.escritorio import SecaoDocumento
    session.exec(
        delete(SecaoDocumento)
        .where(SecaoDocumento.escritorio_id == escritorio.escritorio_id)
        .where(SecaoDocumento.documento == documento)
    )
    session.add_all([
        SecaoDocumento(escritorio_id=escritorio.escritorio_id, documento=documento,
                       posicao=posicao, titulo=titulo, corpo=corpo)
        for posicao, (titulo, corpo) in enumerate(secoes)
    ])
    if documento.tem_contratado:
        escritorio.contratado = contratado
        session.add(escritorio)
    session.commit()
    session.refresh(escritorio)
    return list_secoes_documento(session, escritorio.escritorio_id, documento)


def documento_escritorio_to_dict(escritorio, documento, secoes) -> dict:
    """Seções (e, no Contrato, o CONTRATADO) no formato da API."""
    out = {
        "documento": documento.slug,
        "secoes": [{"titulo": s.titulo, "corpo": s.corpo} for s in secoes],
    }
    if documento.tem_contratado:
        out["contratado"] = escritorio.contratado
    return out


def get_user(session, user_id):
    from apps.api.src.models.auth import User
    from uuid import UUID
    try:
        uid = UUID(str(user_id))
    except Exception:
        return None
    return session.get(User, uid)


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


def list_logs_acesso(session, responsavel_id, busca=None, limit=None, offset=None):
    """Página do log de acesso LGPD: `(linhas, total)` (ADR-0007, ADR-0012).

    Só entram as linhas dos Escritórios dos quais `responsavel_id` é o
    responsável (ADR-0008 §5); linhas sem Escritório ficam de fora. Mais novo
    primeiro (`ts` desc), `log_id` como desempate. `busca` casa, sem
    diferenciar maiúsculas, com a operação ou o path.
    """
    from sqlalchemy import or_

    from apps.api.src.models.audit import LogsAcesso
    from apps.api.src.models.escritorio import Escritorio

    escritorios = session.exec(
        select(Escritorio.escritorio_id).where(Escritorio.responsavel_id == _as_uuid(responsavel_id))
    ).all()
    stmt = select(LogsAcesso).where(LogsAcesso.escritorio_id.in_([str(e) for e in escritorios]))
    if busca:
        stmt = stmt.where(or_(_like(LogsAcesso.op, busca), _like(LogsAcesso.path, busca)))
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
        stmt = stmt.where(_like(Cliente.nome_completo, nome_completo))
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
        keep = lambda r: _doc_matches(r.cpf, cpf)  # noqa: E731
    return paginate(session, stmt, limit, offset, keep)


def _doc_matches(cifrado, filtro: str) -> bool:
    """O documento cifrado (ADR-0009) contém `filtro`; documento ausente não casa."""
    return bool(cifrado) and _contains_document(_dec_sensivel(cifrado), filtro)


def _contains_document(value: str, filtro: str) -> bool:
    """Busca parcial de documento: casa com ou sem pontuação ("529.982" ou "529982")."""
    if filtro in value:
        return True
    digitos = "".join(ch for ch in filtro if ch.isdigit())
    return bool(digitos) and digitos in "".join(ch for ch in value if ch.isdigit())


def list_reclamados(session, escritorio_id, tipo=None, cpf=None, cnpj=None, razao=None, nome=None, limit=None, offset=None):
    """Página de reclamados do escritório: `(linhas, total)`.

    Ordem alfabética pelo nome exibido (razão social da PJ, nome da PF),
    `reclamado_id` como desempate (ADR-0012). Os filtros se somam; CPF e CNPJ
    são cifrados (ADR-0009), então são filtrados em Python.
    """
    from apps.api.src.models.reclamado import Reclamado

    stmt = select(Reclamado).where(Reclamado.escritorio_id == _as_uuid(escritorio_id))
    if tipo:
        stmt = stmt.where(Reclamado.tipo == tipo)
    if nome:
        stmt = stmt.where(_like(Reclamado.nome, nome))
    if razao:
        stmt = stmt.where(_like(Reclamado.razao, razao))
    stmt = stmt.order_by(_nome_exibido_reclamado(), Reclamado.reclamado_id)

    def keep(r):
        return (not cpf or _doc_matches(r.cpf, cpf)) and (not cnpj or _doc_matches(r.cnpj, cnpj))

    return paginate(session, stmt, limit, offset, keep if (cpf or cnpj) else None)
