"""Semeia as Seções de um Escritório a partir de textos simples, uma kwarg por texto.

Mesmas regras da cópia da migração 0006 (spec escritorio-secoes-dos-documentos,
seção Migration): Declaração só se preenchida, Procuração sempre "OUTORGADO",
Contrato sempre as seis cláusulas; cada linha não vazia vira um parágrafo. Assim
os testes de relatório continuam semeando o texto de sempre e o PDF sai igual.
"""
from uuid import UUID

from sqlmodel import Session

from apps.api.src.infra import database
from apps.api.src.models.escritorio import DocumentoEscritorio, Escritorio
from apps.api.src.services.texto_formatado import from_plain_text

CLAUSULAS_CONTRATO = (
    ("ATIVIDADE", "atividade"),
    ("DAS DESPESAS", "das_despesas"),
    ("ATOS PROCESSUAIS", "atos_processuais"),
    ("HONORÁRIOS", "honorarios"),
    ("DURAÇÃO E RESCISÃO", "duracao_e_rescisao"),
    ("FORO", "foro"),
)


def semear_secoes(escritorio_id, *, declaracao_hipossuficiencia=None, outorgado=None,
                  contratado=None, **clausulas) -> None:
    """Grava (substituindo) as Seções dos três documentos e o CONTRATADO do Escritório."""
    desconhecidas = set(clausulas) - {coluna for _, coluna in CLAUSULAS_CONTRATO}
    assert not desconhecidas, desconhecidas
    declaracao = from_plain_text(declaracao_hipossuficiencia)
    with Session(database.engine) as s:
        escritorio = s.get(Escritorio, UUID(str(escritorio_id)))
        database.update_secoes_documento(
            s, escritorio, DocumentoEscritorio.DECLARACAO_HIPOSSUFICIENCIA,
            [(None, declaracao)] if declaracao is not None else [],
        )
        database.update_secoes_documento(
            s, escritorio, DocumentoEscritorio.PROCURACAO,
            [("OUTORGADO", from_plain_text(outorgado))],
        )
        database.update_secoes_documento(
            s, escritorio, DocumentoEscritorio.CONTRATO,
            [(titulo, from_plain_text(clausulas.get(coluna)))
             for titulo, coluna in CLAUSULAS_CONTRATO],
            from_plain_text(contratado),
        )
