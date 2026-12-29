"""Leitura das Publicações do Escritório para as rotas `/publicacoes`.

Extensão de `database.py` num módulo próprio. Toda consulta passa por
`_do_escritorio`: a Publicação não tem Escritório, ele é o do Processo.
"""
from uuid import UUID

from sqlalchemy import and_, func
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from apps.api.src.infra.database import _as_uuid, paginate
from apps.api.src.models.auth import User
from apps.api.src.models.processo import Processo
from apps.api.src.models.publicacao import Publicacao, PublicacaoLeitura

# Ordem da lista (ADR-0012, emenda), total mesmo com o mesmo id do DJEN em dois
# Processos. A "próxima pendente" segue a mesma.
ORDEM_DA_LISTA = (
    Publicacao.data_disponibilizacao.desc(),
    Publicacao.djen_id.desc(),
    Publicacao.publicacao_id.desc(),
)

TAMANHO_DO_TRECHO = 200


def _do_escritorio(stmt, escritorio_id):
    """Restringe um select de Publicação às do Escritório; o Processo fica disponível."""
    return (
        stmt.join(Processo, Processo.processo_id == Publicacao.processo_id)
        .where(Processo.id_escritorio == _as_uuid(escritorio_id))
    )


def list_publicacoes(session: Session, escritorio_id, user_id, limit=None, offset=None):
    """Página das Publicações pendentes do Escritório: `(linhas, total)` (ADR-0012).

    Só as colunas da lista: do teor sai apenas o começo. `lida` é a deste usuário.
    """
    stmt = _do_escritorio(select(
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
    ), escritorio_id).outerjoin(PublicacaoLeitura, and_(
        PublicacaoLeitura.publicacao_id == Publicacao.publicacao_id,
        PublicacaoLeitura.user_id == _as_uuid(user_id),
    )).where(Publicacao.tratada_em.is_(None))
    return paginate(session, stmt.order_by(*ORDEM_DA_LISTA), limit, offset)


def get_publicacao(session: Session, publicacao_id, escritorio_id):
    """`(Publicacao, numero_processo, nome de quem marcou como tratada)`, ou None se o
    Escritório não tem essa Publicação."""
    stmt = (
        _do_escritorio(select(Publicacao, Processo.numero_processo, User.nome), escritorio_id)
        .outerjoin(User, User.user_id == Publicacao.tratada_por)
        .where(Publicacao.publicacao_id == _as_uuid(publicacao_id))
    )
    return session.exec(stmt).first()


def create_leitura(session: Session, publicacao_id: UUID, user_id) -> None:
    """Registra que o usuário abriu a Publicação. A primeira leitura é a que vale."""
    leitura = PublicacaoLeitura(publicacao_id=publicacao_id, user_id=_as_uuid(user_id))
    ja_lida = session.exec(select(PublicacaoLeitura.leitura_id).where(
        PublicacaoLeitura.publicacao_id == leitura.publicacao_id,
        PublicacaoLeitura.user_id == leitura.user_id,
    )).first()
    if ja_lida:
        return
    session.add(leitura)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()  # outra requisição do mesmo usuário gravou antes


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


def publicacao_to_dict(p: Publicacao, numero_processo: str | None, tratada_por: str | None) -> dict:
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
    }
