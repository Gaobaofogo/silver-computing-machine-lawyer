"""Seções dos Documentos do Escritório: o modelo que o `create_all` cria
(spec escritorio-secoes-dos-documentos; ADR-0014; glossário §6.1).

A API de Seções vem num ticket próprio; aqui só o armazenamento.
"""
from uuid import uuid4

import pytest
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from apps.api.src.models.escritorio import DocumentoEscritorio, Escritorio, SecaoDocumento

CORPO = {"type": "doc", "content": [
    {"type": "paragraph", "content": [{"type": "text", "text": "Comarca de Mossoró."}]}]}


def _escritorio(session) -> Escritorio:
    escritorio = Escritorio(
        razao_social="Escritório Teste", nome_fantasia="Teste", cnpj="11.222.333/0001-81",
        endereco="Rua A, 1", responsavel_id=uuid4(),
    )
    session.add(escritorio)
    session.commit()
    return escritorio


def test_secoes_e_contratado_guardam_titulo_e_corpo_em_json(_isolated_db):
    with Session(_isolated_db) as session:
        escritorio = _escritorio(session)
        escritorio.contratado = CORPO
        session.add_all([
            SecaoDocumento(escritorio_id=escritorio.escritorio_id,
                           documento=DocumentoEscritorio.CONTRATO, posicao=1,
                           titulo="FORO", corpo=CORPO),
            SecaoDocumento(escritorio_id=escritorio.escritorio_id,
                           documento=DocumentoEscritorio.CONTRATO, posicao=0,
                           titulo="ATIVIDADE", corpo=None),
        ])
        session.commit()
        escritorio_id = escritorio.escritorio_id

    with Session(_isolated_db) as session:
        secoes = session.exec(
            select(SecaoDocumento)
            .where(SecaoDocumento.escritorio_id == escritorio_id)
            .order_by(SecaoDocumento.posicao)
        ).all()
        escritorio = session.get(Escritorio, escritorio_id)

        assert [(s.documento, s.titulo, s.corpo) for s in secoes] == [
            (DocumentoEscritorio.CONTRATO, "ATIVIDADE", None),
            (DocumentoEscritorio.CONTRATO, "FORO", CORPO),
        ]
        assert escritorio.contratado == CORPO


def test_posicao_e_unica_por_escritorio_e_documento(_isolated_db):
    with Session(_isolated_db) as session:
        escritorio = _escritorio(session)
        e_id = escritorio.escritorio_id
        session.add_all([
            SecaoDocumento(escritorio_id=e_id, documento=DocumentoEscritorio.PROCURACAO,
                           posicao=0, titulo="OUTORGADO"),
            # mesma posição em outro documento: permitido
            SecaoDocumento(escritorio_id=e_id, documento=DocumentoEscritorio.CONTRATO,
                           posicao=0, titulo="ATIVIDADE"),
        ])
        session.commit()

        session.add(SecaoDocumento(escritorio_id=e_id, documento=DocumentoEscritorio.PROCURACAO,
                                   posicao=0, titulo="OUTRA"))
        with pytest.raises(IntegrityError):
            session.commit()


def test_documentos_do_escritorio_sao_os_tres():
    assert [d.value for d in DocumentoEscritorio] == [
        "declaracao_hipossuficiencia", "procuracao", "contrato",
    ]


def test_so_o_contrato_tem_contratado():
    assert [d for d in DocumentoEscritorio if d.tem_contratado] == [DocumentoEscritorio.CONTRATO]
