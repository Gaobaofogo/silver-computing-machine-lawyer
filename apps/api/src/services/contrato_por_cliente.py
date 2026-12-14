"""Layout do Contrato por Cliente — réplica do relatório `RptContratoPorCliente` do Access.

Só os textos fixos, a geometria (spec `docs/specs/contrato-por-cliente.md`; y
medido a partir do TOPO da página, linhas base) e a função pública. Os corpos
de CONTRATADO e das seções 3 a 8 são os textos do Escritório (`TextosContrato`).
O advogado emissor só aparece na legenda da assinatura. As peças comuns
(timbre, ficha, rodapé, paginação, fontes, parágrafo de acordo, DTOs) vêm de
`access_report`.

`generate_contrato_por_cliente` recebe dados já formatados e decifrados: nunca
vê o modelo ORM nem texto cifrado.
"""
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from functools import partial
from xml.sax.saxutils import escape

from apps.api.src.services.access_report import (
    AGREEMENT_TEXT,
    CARLITO_FONT_DIR,
    CENTER_X,
    LABEL_GREY,
    LEFT_MARGIN,
    PAGE_H,
    RIGHT_MARGIN,
    SIGNATURE_RULE_WIDTH,
    THIN_RULE_WIDTH,
    TITLE_SIZE,
    VALUE_GREY,
    BaselineParagraph,
    DadosAdvogadoEmissor,
    DadosCliente,
    DadosObjetoContrato,
    FieldStyle,
    Flow,
    Page,
    TimbreEscritorio,
    draw_cliente_block,
    draw_footer,
    draw_letterhead,
    render_pdf,
    select_fonts,
    text_paragraphs,
)

__all__ = ["CARLITO_FONT_DIR", "TextosContrato", "generate_contrato_por_cliente"]


@dataclass(frozen=True)
class TextosContrato:
    """Textos do Escritório que o contrato imprime, como cadastrados (nulo = seção vazia)."""
    contratado: str | None = None
    atividade: str | None = None
    das_despesas: str | None = None
    atos_processuais: str | None = None
    honorarios: str | None = None
    duracao_e_rescisao: str | None = None
    foro: str | None = None

# --- Textos fixos (palavra por palavra do Access; erros mantidos de propósito) --
TITLE = "CONTRATO DE PRESTAÇÃO DE SERVIÇOS ADVOCATÍCIOS"
PARTES_HEADING = "1- DAS PARTES"
CONTRATANTE_HEADING = "CONTRATANTE"
CONTRATADO_HEADING = "CONTRATADO"
OBJETO_HEADING = "2 - O OBJETO DO CONTRATO"
OBJETO_LABELS = (
    "O advogado prestará serviço para propor ação judicial de:",
    "A ser movida contra:",
    "CPF ou CNPJ:",
    "Cujo objeto consiste em:",
)
# Seções 3 a 8: (título, campo de `TextosContrato` com o corpo).
CLAUSES = (
    ("3 - ATIVIDADE", "atividade"),
    ("4 - DAS DESPESAS", "das_despesas"),
    ("5 - ATOS PROCESSUAIS", "atos_processuais"),
    ("6 - HONORÁRIOS", "honorarios"),
    ("7 - DURAÇÃO E RESCISÃO", "duracao_e_rescisao"),
    ("8 - FORO", "foro"),
)
PLACE = "Mossoró - RN"
WITNESSES = ("Testemunha 1:", "Testemunha 2:")
CPF_CAPTION = "CPF:"

# --- Geometria (pontos, y = linha base a partir do topo) ---------------------
# Medida no PDF de referência (texto e raster das partes que lá são imagens).
_TITLE_Y = 159
_HEADING_SIZE = 11
_HEADING_X = 50
_PARTES_Y = 185
_CONTRATANTE_Y = 205

# Ficha do contratante (colunas em `access_report.draw_cliente_block`).
_LABEL_ROWS_Y = (223, 254.5, 286.5)
_FIELD_STYLE = FieldStyle(label_to_value=14.5, value_leading=12.1, value_to_next_label=17)

# Corpo (CONTRATADO e cláusulas): justificado, x 50 → 557.
_BODY_X, _BODY_RIGHT = 50, 557
_BODY_WIDTH = _BODY_RIGHT - _BODY_X
_BODY_SIZE = 9.7
_BODY_LEADING = 11.9

_AUTHOR_TO_RULE = 19.5  # última linha das Observações → régua 2
_RULE_TO_HEADING = 16.5
_HEADING_TO_BODY = 19.5
_PARAGRAPH_GAP = 6  # entre parágrafos do CONTRATADO e até o parágrafo de acordo (além da entrelinha)
_BODY_TO_RULE = 8.5  # parágrafo de acordo → régua 3
_RULE_TO_OBJETO = 18.5

# "2 - O OBJETO DO CONTRATO".
_OBJETO_SIZE = 10
_OBJETO_HEADING_TO_ROW = 19
_OBJETO_ROW_STEP = 15
_OBJETO_VALUE_X = 303
_OBJETO_TO_HEADING = 20.5  # última linha do objeto → "3 - ATIVIDADE"

# Seções 3 a 8.
_SECTION_HEADING_TO_BODY = 20
_SECTION_TO_HEADING = 23.5  # última linha do corpo → próximo título
_SECTION_PARAGRAPH_STEP = 22  # última linha de um parágrafo → 1ª linha do seguinte

# Data, assinaturas e testemunhas.
_SMALL_SIZE = 9
_BODY_TO_DATE = 33
_DATE_TO_SIGNATURE = 37
_SIGNATURE_LEFT, _SIGNATURE_RIGHT = 173, 420.5
_SIGNATURE_CENTER = (_SIGNATURE_LEFT + _SIGNATURE_RIGHT) / 2
_SIGNATURE_TO_CAPTION = 11.7
_CAPTION_TO_SIGNATURE = 42.3
_CAPTION_LEADING = 11
_CAPTION_TO_WITNESS = 28.5
_WITNESS_X = 53.5
_WITNESS_LINE_LEFT = 114
_WITNESS_LINE_RIGHT, _CPF_LINE_RIGHT = 448.3, 306.5
_CPF_CAPTION_RIGHT = 108
_WITNESS_TO_CPF = 21  # "Testemunha N:" → sua linha de CPF
_CPF_TO_WITNESS = 21.7  # linha de CPF → próxima testemunha
_LINE_ABOVE_BASELINE = 1.2  # linhas das testemunhas ficam um pouco acima da linha base

# Rodapé e paginação.
_FOOTER_RULE_Y = 786.6
_PAGE_NUMBER_Y = 799
_PAGE_NUMBER_RIGHT = 551
_CONTENT_LIMIT_Y = 775  # última linha base utilizável acima do rodapé
_CONTINUATION_TOP_Y = 24  # página de continuação: sem timbre nem título

_DATE_FORMAT = "%d/%m/%Y %H:%M:%S"

_footer = partial(
    draw_footer, rule_y=_FOOTER_RULE_Y, number_y=_PAGE_NUMBER_Y, number_right=_PAGE_NUMBER_RIGHT,
)


def _body(p: Page, markup: str) -> BaselineParagraph:
    return BaselineParagraph(p, markup, x=_BODY_X, width=_BODY_WIDTH, size=_BODY_SIZE,
                 leading=_BODY_LEADING)


def _paragraphs(p: Page, texto: str | None) -> list[BaselineParagraph]:
    """Texto do Escritório → parágrafos do corpo, prontos para desenhar."""
    return [_body(p, escape(t)) for t in text_paragraphs(texto)]


def _heading(p: Page, y: float, text: str) -> None:
    p.text(_HEADING_X, y, text, p.regular, _HEADING_SIZE, LABEL_GREY)


def _section(flow: Flow, p: Page, gap: float, heading: str, texto: str | None) -> None:
    """Título + 1º parágrafo num bloco; cada parágrafo seguinte em seu próprio bloco.

    Sem texto, só o título.
    """
    first, *rest = _paragraphs(p, texto) or [None]

    def heading_block(y):
        _heading(p, y, heading)
        if first is not None:
            first.draw(y + _SECTION_HEADING_TO_BODY)

    flow.block(gap, _SECTION_HEADING_TO_BODY + first.depth if first is not None else 0,
               heading_block)
    for para in rest:
        flow.block(_SECTION_PARAGRAPH_STEP, para.depth, para.draw)


def _draw(p: Page, timbre, contratante, contratado, objeto, textos, generated_at,
          total) -> int:
    """Desenha o documento inteiro; devolve o número de páginas usadas."""
    draw_letterhead(p, timbre)
    p.text(CENTER_X, _TITLE_Y, TITLE, p.bold, TITLE_SIZE, LABEL_GREY, "center")
    _heading(p, _PARTES_Y, PARTES_HEADING)
    _heading(p, _CONTRATANTE_Y, CONTRATANTE_HEADING)
    flow = Flow(
        p, draw_cliente_block(p, _FIELD_STYLE, _LABEL_ROWS_Y, contratante), total,
        content_limit_y=_CONTENT_LIMIT_Y, continuation_top_y=_CONTINUATION_TOP_Y,
        draw_title=None, draw_footer=_footer,
    )

    # 1. Régua 2 + "CONTRATADO" + texto do Escritório (cada parágrafo num bloco).
    first, *rest = _paragraphs(p, textos.contratado) or [None]

    def contratado_block(y):
        p.rule(LEFT_MARGIN, RIGHT_MARGIN, y, THIN_RULE_WIDTH)
        _heading(p, y + _RULE_TO_HEADING, CONTRATADO_HEADING)
        if first is not None:
            first.draw(y + _RULE_TO_HEADING + _HEADING_TO_BODY)

    flow.block(_AUTHOR_TO_RULE,
               _RULE_TO_HEADING + (_HEADING_TO_BODY + first.depth if first is not None else 0),
               contratado_block)
    for para in rest:
        flow.block(_BODY_LEADING + _PARAGRAPH_GAP, para.depth, para.draw)

    # 2. Parágrafo de acordo + régua 3.
    agreement = _body(p, escape(AGREEMENT_TEXT))

    def agreement_block(y):
        agreement.draw(y)
        p.rule(LEFT_MARGIN, RIGHT_MARGIN, y + agreement.depth + _BODY_TO_RULE, THIN_RULE_WIDTH)

    flow.block(_BODY_LEADING + _PARAGRAPH_GAP, agreement.depth + _BODY_TO_RULE, agreement_block)

    # 3. "2 - O OBJETO DO CONTRATO" + quatro linhas.
    values = (objeto.rito, objeto.reclamado_nome, objeto.reclamado_documento, objeto.area)

    def objeto_block(y):
        _heading(p, y, OBJETO_HEADING)
        for i, (label, value) in enumerate(zip(OBJETO_LABELS, values)):
            row_y = y + _OBJETO_HEADING_TO_ROW + i * _OBJETO_ROW_STEP
            p.text(_HEADING_X, row_y, label, p.regular, _OBJETO_SIZE, LABEL_GREY)
            p.text(_OBJETO_VALUE_X, row_y, value, p.bold, _OBJETO_SIZE, VALUE_GREY)

    objeto_depth = _OBJETO_HEADING_TO_ROW + (len(OBJETO_LABELS) - 1) * _OBJETO_ROW_STEP
    flow.block(_RULE_TO_OBJETO, objeto_depth, objeto_block)

    # 4. Seções 3 a 8, com os textos do Escritório.
    gap = _OBJETO_TO_HEADING
    for heading, campo in CLAUSES:
        _section(flow, p, gap, heading, getattr(textos, campo))
        gap = _SECTION_TO_HEADING

    # 9. Data.
    date_line = f"{PLACE}, {generated_at.strftime(_DATE_FORMAT)}"
    flow.block(_BODY_TO_DATE, 0,
               lambda y: p.text(CENTER_X, y, date_line, p.regular, _SMALL_SIZE, VALUE_GREY, "center"))

    # 10-11. Assinaturas do Cliente e do advogado (linha + legendas em itálico).
    def signature(captions) -> Callable[[float], None]:
        def draw(y):
            p.rule(_SIGNATURE_LEFT, _SIGNATURE_RIGHT, y, SIGNATURE_RULE_WIDTH)
            for i, caption in enumerate(captions):
                p.text(_SIGNATURE_CENTER, y + _SIGNATURE_TO_CAPTION + i * _CAPTION_LEADING,
                       caption, p.italic, _SMALL_SIZE, VALUE_GREY, "center")
        return draw

    cliente_captions = [f"{contratante.nome} - CPF: {contratante.cpf}"]
    advogado_captions = [contratado.nome, f"OAB/{contratado.oab_uf} - {contratado.oab_numero}"]
    flow.block(_DATE_TO_SIGNATURE, _SIGNATURE_TO_CAPTION, signature(cliente_captions))
    flow.block(_CAPTION_TO_SIGNATURE, _SIGNATURE_TO_CAPTION + _CAPTION_LEADING,
               signature(advogado_captions))

    # 12. Testemunhas (as duas num só bloco).
    def witnesses(y):
        for i, label in enumerate(WITNESSES):
            wy = y + i * (_WITNESS_TO_CPF + _CPF_TO_WITNESS)
            p.text(_WITNESS_X, wy, label, p.regular, _SMALL_SIZE, LABEL_GREY)
            p.rule(_WITNESS_LINE_LEFT, _WITNESS_LINE_RIGHT, wy - _LINE_ABOVE_BASELINE,
                   SIGNATURE_RULE_WIDTH)
            cy = wy + _WITNESS_TO_CPF
            p.text(_CPF_CAPTION_RIGHT, cy, CPF_CAPTION, p.regular, _SMALL_SIZE, LABEL_GREY, "right")
            p.rule(_WITNESS_LINE_LEFT, _CPF_LINE_RIGHT, cy - _LINE_ABOVE_BASELINE,
                   SIGNATURE_RULE_WIDTH)

    flow.block(_CAPTION_TO_WITNESS, 2 * _WITNESS_TO_CPF + _CPF_TO_WITNESS, witnesses)

    flow.close_page()
    return flow.page


def generate_contrato_por_cliente(
    timbre: TimbreEscritorio, contratante: DadosCliente, contratado: DadosAdvogadoEmissor,
    objeto: DadosObjetoContrato, textos: TextosContrato, generated_at: datetime,
) -> bytes:
    """Timbre + contratante + advogado emissor (legenda de assinatura) + objeto + textos
    do Escritório + data/hora (com fuso) → bytes do PDF."""
    # CARLITO_FONT_DIR lido aqui (e não no import) para poder ser trocado em teste.
    fonts = select_fonts(CARLITO_FONT_DIR)
    return render_pdf(
        "Contrato de Prestação de Serviços Advocatícios", fonts,
        lambda p, total: _draw(p, timbre, contratante, contratado, objeto, textos, generated_at,
                               total),
    )
