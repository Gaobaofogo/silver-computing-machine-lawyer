"""Layouts dos Documentos do Escritório imprimem uma lista de Seções (spec escritorio-secoes-dos-documentos).

Seam: as funções públicas dos três layouts (`generate_declaracao_hipossuficiencia`,
`generate_procuracao_por_cliente`, `generate_contrato_por_cliente`) recebendo
DTOs prontos; o que se observa é o texto e a ordem de leitura do PDF.
"""
import io
import re
from datetime import datetime, timedelta, timezone

from pypdf import PdfReader

from apps.api.src.services.access_report import (
    DadosAdvogadoEmissor,
    DadosCliente,
    DadosObjetoContrato,
    Secao,
    TimbreEscritorio,
)
from apps.api.src.services.contrato_por_cliente import generate_contrato_por_cliente
from apps.api.src.services.declaracao_hipossuficiencia import generate_declaracao_hipossuficiencia
from apps.api.src.services.procuracao_por_cliente import generate_procuracao_por_cliente
from apps.api.src.services.texto_formatado import from_plain_text

TIMBRE = TimbreEscritorio("Escritório Teste", "Rua do Escritório, 1", "(84) 3321-4225")
CLIENTE = DadosCliente(
    "Maria da Silva", "Casada", "Professora", "Rua A, 10", "123.456.789-09", "(84) 99999-0000", "",
)
ADVOGADO = DadosAdvogadoEmissor("Dra. Ana Souza", "RN", "1.851")
OBJETO = DadosObjetoContrato("Ordinário", "Empresa Ré Ltda", "11.111.111/0001-11", "Trabalhista")


def _corpo(*paragrafos: str) -> dict | None:
    """Corpo em texto formatado: um parágrafo justificado por item."""
    return from_plain_text("\n".join(paragrafos))


AGORA = datetime(2026, 3, 4, 10, 30, tzinfo=timezone(timedelta(hours=-3)))


def _linhas(pdf_bytes: bytes) -> list[str]:
    """Linhas de texto do PDF, em ordem de leitura, com espaços normalizados."""
    reader = PdfReader(io.BytesIO(pdf_bytes))
    texto = "\n".join(page.extract_text() for page in reader.pages)
    return [re.sub(r"\s+", " ", linha).strip() for linha in texto.splitlines() if linha.strip()]


def _contrato(secoes, corpo_contratado=None):
    return generate_contrato_por_cliente(
        TIMBRE, CLIENTE, ADVOGADO, OBJETO, corpo_contratado, secoes, AGORA,
    )


def test_contrato_numera_as_secoes_pela_posicao_a_partir_de_3():
    pdf = _contrato([
        Secao("Foro", _corpo("Comarca de Mossoró.")),
        Secao("Honorários", _corpo("Trinta por cento.")),
    ])

    linhas = _linhas(pdf)
    assert "3 - FORO" in linhas
    assert "4 - HONORÁRIOS" in linhas
    assert linhas.index("3 - FORO") < linhas.index("Comarca de Mossoró.") \
        < linhas.index("4 - HONORÁRIOS") < linhas.index("Trinta por cento.")


def test_procuracao_numera_as_secoes_pela_posicao_a_partir_de_2():
    pdf = generate_procuracao_por_cliente(TIMBRE, CLIENTE, [
        Secao("Poderes", _corpo("Poderes da cláusula ad judicia.")),
        Secao("Outorgado", _corpo("Dra. Ana Souza, OAB/RN 1.851.")),
    ], AGORA)

    linhas = _linhas(pdf)
    assert linhas.index("2 - PODERES") < linhas.index("Poderes da cláusula ad judicia.") \
        < linhas.index("3 - OUTORGADO") < linhas.index("Dra. Ana Souza, OAB/RN 1.851.")


def test_declaracao_nao_numera_e_secao_sem_titulo_imprime_so_o_corpo():
    pdf = generate_declaracao_hipossuficiencia(TIMBRE, CLIENTE, [
        Secao(None, _corpo("Declaro que não posso pagar as custas.")),
        Secao("Ressalva", _corpo("Sob as penas da lei.")),
    ], AGORA)

    linhas = _linhas(pdf)
    corpo = linhas.index("Declaro que não posso pagar as custas.")
    assert linhas[corpo - 1] == "(84) 99999-0000"  # último valor da ficha: nenhum título antes
    assert linhas.index("RESSALVA") == corpo + 1
    assert linhas.index("Sob as penas da lei.") == corpo + 2


def test_secao_sem_titulo_nao_consome_numero():
    linhas = _linhas(_contrato([
        Secao("Atividade", _corpo("Atuar no processo.")),
        Secao(None, _corpo("Parágrafo solto entre as cláusulas.")),
        Secao("Foro", _corpo("Comarca de Mossoró.")),
    ]))

    solto = linhas.index("Parágrafo solto entre as cláusulas.")
    assert linhas[solto - 1] == "Atuar no processo."
    assert linhas[solto + 1] == "4 - FORO"


def test_secao_so_com_titulo_imprime_so_o_titulo():
    linhas = _linhas(_contrato([Secao("Duração e rescisão", None), Secao("Foro", _corpo("Comarca."))]))

    titulo = linhas.index("3 - DURAÇÃO E RESCISÃO")
    assert linhas[titulo + 1] == "4 - FORO"


def test_lista_vazia_mantem_os_blocos_fixos():
    linhas = _linhas(_contrato([], corpo_contratado=_corpo("Dra. Ana Souza, advogada.")))
    assert "CONTRATADO" in linhas
    assert "Dra. Ana Souza, advogada." in linhas
    assert "2 - O OBJETO DO CONTRATO" in linhas
    assert "Mossoró - RN, 04/03/2026 10:30:00" in linhas
    assert "Testemunha 1:" in linhas
    assert not any(re.match(r"\d+ - ", linha) and linha != "2 - O OBJETO DO CONTRATO"
                   for linha in linhas)

    for pdf in (generate_procuracao_por_cliente(TIMBRE, CLIENTE, [], AGORA),
                generate_declaracao_hipossuficiencia(TIMBRE, CLIENTE, [], AGORA)):
        linhas = _linhas(pdf)
        assert linhas[-3:] == ["Mossoró - RN, 04/03/2026 10:30:00", "Maria da Silva", "Página 1 de 1"]
        assert "2 - OUTORGADO" not in linhas


def test_corpo_em_texto_formatado_quebra_linha_no_hard_break_nos_tres_documentos():
    corpo = {"type": "doc", "content": [{"type": "paragraph", "content": [
        {"type": "text", "text": "Primeira linha & cia"}, {"type": "hardBreak"},
        {"type": "text", "text": "Segunda <linha>"},
    ]}]}
    secoes = [Secao("Foro", corpo)]

    for pdf in (_contrato(secoes, corpo_contratado=corpo),
                generate_procuracao_por_cliente(TIMBRE, CLIENTE, secoes, AGORA),
                generate_declaracao_hipossuficiencia(TIMBRE, CLIENTE, secoes, AGORA)):
        linhas = _linhas(pdf)
        primeira = linhas.index("Primeira linha & cia")
        assert linhas[primeira + 1] == "Segunda <linha>"
