"""Publicações do Escritório para as rotas `/publicacoes`.

Extensão de `database.py` num módulo próprio. Toda consulta passa por
`_do_escritorio`: a Publicação não tem Escritório, ele é o do Processo.
"""
import re
from uuid import UUID

from sqlalchemy import and_, delete, false, func, or_, tuple_, update
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from apps.api.src.domain import calendario
from apps.api.src.domain.filtros_publicacoes import FiltrosPublicacoes, SituacaoPublicacao
from apps.api.src.domain.oab import OabNormal
from apps.api.src.infra.database import _as_uuid, _like, paginate
from apps.api.src.models.auth import OabSuplementar, User
from apps.api.src.models.processo import MovimentoProcessual, Processo
from apps.api.src.models.publicacao import Publicacao, PublicacaoLeitura

# Ordem da lista (ADR-0012, emenda), total mesmo com o mesmo id do DJEN em dois
# Processos. A "próxima pendente" segue a mesma.
ORDEM_DA_LISTA = (
    Publicacao.data_disponibilizacao.desc(),
    Publicacao.djen_id.desc(),
    Publicacao.publicacao_id.desc(),
)

TAMANHO_DO_TRECHO = 200
# Ids por comando nas ações em lote: os bancos limitam os parâmetros de cada um.
TAMANHO_DO_BLOCO = 500


def _do_escritorio(stmt, escritorio_id):
    """Restringe um select de Publicação às do Escritório; o Processo fica disponível."""
    return (
        stmt.join(Processo, Processo.processo_id == Publicacao.processo_id)
        .where(Processo.id_escritorio == _as_uuid(escritorio_id))
    )


def digitos_do_numero():
    """Expressão SQL do número CNJ do Processo sem a pontuação."""
    expressao = Processo.numero_processo
    for sinal in ("-", ".", " "):
        expressao = func.replace(expressao, sinal, "")
    return expressao


def oabs_do_usuario(session: Session, user_id) -> set[OabNormal]:
    """As OABs do usuário, principal e suplementares, que dá para ler, na forma normal."""
    user_id = _as_uuid(user_id)
    linhas = [
        *session.exec(select(User.oab_numero, User.oab_uf).where(User.user_id == user_id)),
        *session.exec(select(OabSuplementar.numero, OabSuplementar.uf)
                      .where(OabSuplementar.user_id == user_id)),
    ]
    return {oab for numero, uf in linhas if (oab := OabNormal.ler(numero, uf))}


def select_filtradas(session: Session, escritorio_id, user_id, filtros: FiltrosPublicacoes, *colunas):
    """Select das `colunas` nas Publicações do Escritório que passam pelos filtros, sem ordem.

    É o único lugar que os aplica: lista, totais e ações em lote partem daqui, para que
    cada número seja o da lista que ele abre. Processo e a leitura deste usuário
    (`PublicacaoLeitura`, nula se não abriu) ficam disponíveis para as colunas.
    """
    stmt = _do_escritorio(select(*colunas).select_from(Publicacao), escritorio_id).outerjoin(
        PublicacaoLeitura, and_(
            PublicacaoLeitura.publicacao_id == Publicacao.publicacao_id,
            PublicacaoLeitura.user_id == _as_uuid(user_id),
        ))
    pendente = Publicacao.tratada_em.is_(None)
    if filtros.situacao == SituacaoPublicacao.PENDENTES:
        stmt = stmt.where(pendente)
    elif filtros.situacao == SituacaoPublicacao.TRATADAS:
        stmt = stmt.where(~pendente)
    elif filtros.situacao == SituacaoPublicacao.CANCELADAS:
        stmt = stmt.where(Publicacao.cancelada_em.is_not(None))
    if filtros.nao_lidas:
        stmt = stmt.where(pendente, PublicacaoLeitura.leitura_id.is_(None))
    if filtros.minhas:
        stmt = stmt.where(or_(false(), *(
            _like(Publicacao.oabs, f"|{oab}|") for oab in oabs_do_usuario(session, user_id))))
    if filtros.tipo:
        stmt = stmt.where(_like(Publicacao.tipo, filtros.tipo))
    if filtros.tribunal:
        stmt = stmt.where(func.lower(Publicacao.tribunal) == filtros.tribunal.lower())
    if filtros.data_de:
        stmt = stmt.where(Publicacao.data_disponibilizacao >= filtros.data_de)
    if filtros.data_ate:
        stmt = stmt.where(Publicacao.data_disponibilizacao <= filtros.data_ate)
    if filtros.processo_id:
        stmt = stmt.where(Publicacao.processo_id == filtros.processo_id)
    for termo in (filtros.busca or "").split():
        stmt = stmt.where(_tem_o_termo(termo))
    return stmt


def _tem_o_termo(termo: str):
    """O termo está no texto limpo ou, se for só dígitos e pontuação, no número do Processo."""
    no_texto = _like(Publicacao.texto, termo)
    digitos = re.sub(r"[.-]", "", termo)
    if not re.fullmatch(r"[0-9]+", digitos):
        return no_texto
    return or_(no_texto, _like(digitos_do_numero(), digitos))


def list_publicacoes(session: Session, escritorio_id, user_id,
                     filtros: FiltrosPublicacoes = FiltrosPublicacoes(), limit=None, offset=None):
    """Página das Publicações filtradas do Escritório: `(linhas, total)` (ADR-0012).

    Só as colunas da lista: do teor sai apenas o começo. `lida` é a deste usuário.
    """
    stmt = select_filtradas(
        session, escritorio_id, user_id, filtros,
        Publicacao.publicacao_id,
        Publicacao.processo_id,
        Processo.numero_processo,
        Publicacao.data_disponibilizacao,
        Publicacao.tribunal,
        Publicacao.orgao,
        Publicacao.tipo,
        # Um caractere a mais denuncia que o texto continua.
        func.substr(Publicacao.texto, 1, TAMANHO_DO_TRECHO + 1).label("trecho"),
        PublicacaoLeitura.leitura_id.is_not(None).label("lida"),
        Publicacao.tratada_em,
        Publicacao.cancelada_em,
        Publicacao.historico,
    )
    return paginate(session, stmt.order_by(*ORDEM_DA_LISTA), limit, offset)


def conta_pendentes(session: Session, escritorio_id, user_id) -> tuple[int, int]:
    """`(pendentes, não lidas por este usuário)`: os totais das duas listas, contados no banco."""
    pendentes, nao_lidas = (
        session.exec(select_filtradas(session, escritorio_id, user_id, filtros, func.count())).one()
        for filtros in (FiltrosPublicacoes(), FiltrosPublicacoes(nao_lidas=True))
    )
    return pendentes, nao_lidas


def get_publicacao(session: Session, publicacao_id, escritorio_id, trava: bool = False):
    """`(Publicacao, numero_processo, nome de quem marcou como tratada)`, ou None se o
    Escritório não tem essa Publicação.

    `trava` impede que ela mude até o commit: a leitura registrada em seguida é a do que
    foi mostrado, e um cancelamento simultâneo a apaga em vez de se perder."""
    stmt = (
        _do_escritorio(select(Publicacao, Processo.numero_processo, User.nome), escritorio_id)
        .outerjoin(User, User.user_id == Publicacao.tratada_por)
        .where(Publicacao.publicacao_id == _as_uuid(publicacao_id))
    )
    if trava:
        stmt = stmt.with_for_update(read=True, of=Publicacao)
    return session.exec(stmt).first()


def get_proxima_pendente_id(session: Session, p: Publicacao, escritorio_id) -> UUID | None:
    """A pendente que vem logo depois desta na ordem da lista, ou None se não há."""
    # Todas as chaves de ORDEM_DA_LISTA são decrescentes: "depois" é menor.
    stmt = (
        _do_escritorio(select(Publicacao.publicacao_id), escritorio_id)
        .where(Publicacao.tratada_em.is_(None))
        .where(
            tuple_(Publicacao.data_disponibilizacao, Publicacao.djen_id, Publicacao.publicacao_id)
            < (p.data_disponibilizacao, p.djen_id, p.publicacao_id)
        )
        .order_by(*ORDEM_DA_LISTA)
        .limit(1)
    )
    return session.exec(stmt).first()


def tratar_publicacao(session: Session, publicacao_id: UUID, user_id, nota: str | None) -> bool:
    """Marca como tratada e como lida por quem marcou, num commit só. False, sem mudar
    nada, se já estava tratada: a condição no UPDATE garante que o primeiro autor fica."""
    marcada = session.exec(
        update(Publicacao)
        .where(Publicacao.publicacao_id == publicacao_id, Publicacao.tratada_em.is_(None))
        .values(tratada_em=calendario.agora_utc(), tratada_por=_as_uuid(user_id), nota=nota)
    ).rowcount
    if marcada:
        _registra_leitura(session, publicacao_id, user_id)
    session.commit()
    return bool(marcada)


def ids_do_escritorio(session: Session, escritorio_id, ids: list[str]) -> set[UUID] | None:
    """Os `ids` já convertidos, ou None se algum não é de uma Publicação do Escritório."""
    pedidos = {_as_uuid(id_) for id_ in ids}
    if None in pedidos:
        return None
    achados = set(session.exec(
        _do_escritorio(select(Publicacao.publicacao_id), escritorio_id)
        .where(Publicacao.publicacao_id.in_(pedidos))
    ).all())
    return achados if achados == pedidos else None


def ids_filtrados(session: Session, escritorio_id, user_id, filtros: FiltrosPublicacoes) -> set[UUID]:
    """Ids de todas as Publicações que a lista com estes filtros mostra, em todas as páginas."""
    return set(session.exec(
        select_filtradas(session, escritorio_id, user_id, filtros, Publicacao.publicacao_id)
    ).all())


def tratar_publicacoes(session: Session, ids: set[UUID], user_id) -> int:
    """Marca como tratadas as pendentes entre `ids`, num commit só, e devolve quantas mudaram.

    As já tratadas ficam como estão. Não registra leitura: ninguém as abriu.
    """
    agora = calendario.agora_utc()
    em_ordem = sorted(ids)
    alteradas = 0
    for inicio in range(0, len(em_ordem), TAMANHO_DO_BLOCO):
        # Trava sempre na mesma ordem, para dois lotes ao mesmo tempo não se bloquearem.
        pendentes = session.exec(
            select(Publicacao.publicacao_id)
            .where(Publicacao.publicacao_id.in_(em_ordem[inicio:inicio + TAMANHO_DO_BLOCO]),
                   Publicacao.tratada_em.is_(None))
            .order_by(Publicacao.publicacao_id)
            .with_for_update()
        ).all()
        if pendentes:
            alteradas += session.exec(
                update(Publicacao)
                .where(Publicacao.publicacao_id.in_(pendentes), Publicacao.tratada_em.is_(None))
                .values(tratada_em=agora, tratada_por=_as_uuid(user_id), nota=None)
            ).rowcount
    session.commit()
    return alteradas


def reabrir_publicacao(session: Session, publicacao_id: UUID) -> None:
    """Desfaz a tratada: apaga autor, data e nota. Numa pendente não muda nada."""
    session.exec(
        update(Publicacao)
        .where(Publicacao.publicacao_id == publicacao_id, Publicacao.tratada_em.is_not(None))
        .values(tratada_em=None, tratada_por=None, nota=None)
    )
    session.commit()


def create_leitura(session: Session, publicacao_id: UUID, user_id) -> None:
    """Registra que o usuário abriu a Publicação. A primeira leitura é a que vale."""
    _registra_leitura(session, publicacao_id, user_id)
    session.commit()


def _registra_leitura(session: Session, publicacao_id: UUID, user_id) -> None:
    """`create_leitura` sem o commit, para caber no de quem chama."""
    leitura = PublicacaoLeitura(publicacao_id=publicacao_id, user_id=_as_uuid(user_id))
    ja_lida = session.exec(select(PublicacaoLeitura.leitura_id).where(
        PublicacaoLeitura.publicacao_id == leitura.publicacao_id,
        PublicacaoLeitura.user_id == leitura.user_id,
    )).first()
    if ja_lida:
        return
    try:
        with session.begin_nested():  # a falha desfaz só a leitura
            session.add(leitura)
    except IntegrityError:
        pass  # outra requisição do mesmo usuário gravou antes


def delete_publicacoes_do_processo(session: Session, processo_id: UUID) -> None:
    """Apaga as Publicações do Processo, com suas leituras e Movimentações, sem commit.
    As Movimentações digitadas ficam.

    Quem chama já travou o Processo, e assim nenhuma busca grava outra até o commit. As
    linhas são travadas na mesma ordem do tratar em lote e do cancelamento.
    """
    ids = select(Publicacao.publicacao_id).where(Publicacao.processo_id == processo_id)
    session.exec(ids.order_by(Publicacao.publicacao_id).with_for_update()).all()
    # Explícito, sem contar com o ON DELETE CASCADE: o SQLite dos testes não o aplica.
    session.exec(delete(PublicacaoLeitura).where(PublicacaoLeitura.publicacao_id.in_(ids)))
    session.exec(delete(MovimentoProcessual).where(MovimentoProcessual.publicacao_id.in_(ids)))
    session.exec(delete(Publicacao).where(Publicacao.processo_id == processo_id))


def _iso(valor) -> str | None:
    return valor.isoformat() if valor else None


def publicacao_item_to_dict(row) -> dict:
    """Linha de `list_publicacoes`."""
    trecho = row.trecho[:TAMANHO_DO_TRECHO]
    return {
        "publicacao_id": str(row.publicacao_id),
        "processo_id": str(row.processo_id),
        "numero_processo": row.numero_processo,
        "data_disponibilizacao": _iso(row.data_disponibilizacao),
        "tribunal": row.tribunal,
        "orgao": row.orgao,
        "tipo": row.tipo,
        "trecho": " ".join(trecho.split()) + ("…" if len(row.trecho) > TAMANHO_DO_TRECHO else ""),
        "lida": row.lida,
        "tratada_em": _iso(row.tratada_em),
        "cancelada_em": _iso(row.cancelada_em),
        "historico": row.historico,
    }


def publicacao_to_dict(p: Publicacao, numero_processo: str | None, tratada_por: str | None,
                       proxima_pendente_id: UUID | None) -> dict:
    """A Publicação inteira, menos o texto original (pode ser HTML do tribunal)."""
    return {
        "publicacao_id": str(p.publicacao_id),
        "processo_id": str(p.processo_id),
        "numero_processo": numero_processo,
        "data_disponibilizacao": _iso(p.data_disponibilizacao),
        "tribunal": p.tribunal,
        "orgao": p.orgao,
        "tipo": p.tipo,
        "tipo_documento": p.tipo_documento,
        "classe": p.classe,
        "meio": p.meio,
        "link": p.link,
        "texto": p.texto,
        "destinatarios": p.destinatarios,
        "advogados": p.advogados,
        "tratada_em": _iso(p.tratada_em),
        "tratada_por": tratada_por,
        "nota": p.nota,
        "cancelada_em": _iso(p.cancelada_em),
        "motivo_cancelamento": p.motivo_cancelamento,
        "historico": p.historico,
        "proxima_pendente_id": str(proxima_pendente_id) if proxima_pendente_id else None,
    }
