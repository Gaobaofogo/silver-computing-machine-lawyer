"""Layout da Declaração de Hipossuficiência — réplica do relatório do Access.

Só os textos fixos, a geometria (spec `docs/specs/declaracao-hipossuficiencia.md`,
tabela de geometria; y medido a partir do TOPO da página) e a função pública.
As peças comuns (timbre, ficha, rodapé, paginação, fontes, DTOs) vêm de
`access_report`.

O corpo da declaração são as Seções do Escritório emissor, sem numeração
(spec `escritorio-secoes-dos-documentos`; sem Seções → sem corpo).

`generate_declaracao_hipossuficiencia` recebe dados já formatados e decifrados:
nunca vê o modelo ORM nem texto cifrado (os DTOs vêm de
`access_report.build_report_inputs`).
"""
from collections.abc import Sequence
from datetime import datetime
from functools import partial

from reportlab.lib.utils import simpleSplit

from apps.api.src.services.access_report import (
    CARLITO_FONT_DIR,
    CENTER_X,
    LEFT_MARGIN,
    RIGHT_MARGIN,
    SIGNATURE_RULE_WIDTH,
    THIN_RULE_WIDTH,
    VALUE_GREY,
    DadosCliente,
    FieldStyle,
    Flow,
    Page,
    Secao,
    SecaoStyle,
    TimbreEscritorio,
    draw_author_block,
    draw_footer,
    draw_letterhead,
    draw_secoes,
    draw_spaced_title,
    render_pdf,
    select_fonts,
)

# Nome histórico: os testes e chamadores da Declaração ainda importam daqui.
DadosDeclarante = DadosCliente

__all__ = [
    "CARLITO_FONT_DIR",
    "DadosDeclarante",
    "TimbreEscritorio",
    "generate_declaracao_hipossuficiencia",
]

TITLE = "DECLARAÇÃO DE HIPOSSUFICIÊNCIA"
PLACE = "Mossoró - RN"

# --- Corpos medidos no PDF de referência (Calibri → Carlito) -----------------
_DATE_SIZE = _SIGNER_SIZE = 9
_DECLARATION_SIZE = 9.7  # imagem de Calibri 10 reduzida a ≈ 97 % no Access
_DECLARATION_LEADING = 12
_PARAGRAPH_GAP = 6  # espaço extra entre parágrafos da declaração

_TITLE_Y = 197

# --- Ficha do autor ---------------------------------------------------------
_LEFT_COL = 50
_ESTADO_CIVIL_COL = 324
_PROFISSAO_COL = 417
_RIGHT_COL = 433  # CPF e Telefone (medido no PDF de referência)
_COLUMN_GAP = 5
_NOME_WIDTH = 270
_WIDE_WIDTH = 378
_RIGHT_COL_WIDTH = RIGHT_MARGIN - _RIGHT_COL
_LABEL_ROWS_Y = (246.5, 278, 310.3)
_FIELD_STYLE = FieldStyle(label_to_value=14.6, value_leading=12.05, value_to_next_label=17)

# --- Corpo após a ficha (distâncias entre linhas base) ----------------------
_DECLARATION_RIGHT = 555
_DECLARATION_WIDTH = _DECLARATION_RIGHT - _LEFT_COL
_AUTHOR_TO_RULE = 34.4  # última linha da ficha → régua 2
_RULE_TO_DECLARATION = 50  # régua 2 → 1ª linha da declaração
_DECLARATION_TO_DATE = 62.2
# Sem medida no Access (só havia um corpo sem título): títulos como os da
# Procuração, distância entre Seções como a do Contrato.
_SECOES = SecaoStyle(
    heading_x=_LEFT_COL, heading_size=11,
    heading_to_body=17,
    paragraph_gap=_DECLARATION_LEADING + _PARAGRAPH_GAP,
    secao_gap=23.5,
    first_number=None,
)
_DATE_TO_SIGNATURE = 49
_SIGNATURE_LINE_LEFT, _SIGNATURE_LINE_RIGHT = 176, 423.3
_SIGNATURE_TO_NAME = 11.4

# --- Rodapé e paginação -----------------------------------------------------
_FOOTER_RULE_Y = 804.6
_PAGE_NUMBER_Y = 817.2
_PAGE_NUMBER_RIGHT = 551  # borda direita de "Página X de Y"
_CONTENT_LIMIT_Y = 790  # última linha base utilizável acima do rodapé
_CONTINUATION_TOP_Y = 240  # primeira linha base após o título numa página de continuação

_DATE_FORMAT = "%d/%m/%Y %H:%M:%S"


def _title(p: Page) -> None:
    draw_spaced_title(p, TITLE, _TITLE_Y)


_footer = partial(
    draw_footer, rule_y=_FOOTER_RULE_Y, number_y=_PAGE_NUMBER_Y, number_right=_PAGE_NUMBER_RIGHT,
)


def _author_block(p: Page, d: DadosDeclarante) -> float:
    """Desenha a ficha do autor; devolve a última linha base usada."""
    rows = [
        [(_LEFT_COL, _NOME_WIDTH, "Informações do Autor", d.nome),
         (_ESTADO_CIVIL_COL, _PROFISSAO_COL - _ESTADO_CIVIL_COL - _COLUMN_GAP, "Estado Civil", d.estado_civil),
         (_PROFISSAO_COL, RIGHT_MARGIN - _PROFISSAO_COL, "Profissão", d.profissao)],
        [(_LEFT_COL, _WIDE_WIDTH, "Endereço", d.endereco),
         (_RIGHT_COL, _RIGHT_COL_WIDTH, "CPF", d.cpf)],
        [(_LEFT_COL, _WIDE_WIDTH, "Observações", d.observacoes),
         (_RIGHT_COL, _RIGHT_COL_WIDTH, "Telefone", d.telefone)],
    ]
    return draw_author_block(p, _FIELD_STYLE, list(zip(_LABEL_ROWS_Y, rows)))


class _DeclarationParagraph:
    """Parágrafo da declaração (texto simples quebrado na largura do corpo)."""

    def __init__(self, p: Page, text: str):
        self._p = p
        self._text = text
        lines = simpleSplit(text, p.regular, _DECLARATION_SIZE, _DECLARATION_WIDTH)
        self.depth = max(len(lines) - 1, 0) * _DECLARATION_LEADING

    def draw(self, first_baseline: float) -> None:
        self._p.paragraph(_LEFT_COL, first_baseline, _DECLARATION_WIDTH, self._text,
                          self._p.regular, _DECLARATION_SIZE, _DECLARATION_LEADING)


def _draw(p: Page, timbre, declarante, secoes, generated_at, total) -> int:
    """Desenha o documento inteiro; devolve o número de páginas usadas."""
    draw_letterhead(p, timbre)
    _title(p)
    flow = Flow(
        p, _author_block(p, declarante), total,
        content_limit_y=_CONTENT_LIMIT_Y, continuation_top_y=_CONTINUATION_TOP_Y,
        draw_title=_title, draw_footer=_footer,
    )

    # Régua 2 + Seções do Escritório: a régua vai no bloco da 1ª Seção e nunca
    # fica sozinha no fim de uma página. Sem Seções: a régua e o espaço do
    # corpo ficam, sem parágrafo.
    draw_secoes(flow, secoes, _SECOES, lambda t: _DeclarationParagraph(p, t),
                gap=_AUTHOR_TO_RULE,
                lead=lambda y: p.rule(LEFT_MARGIN, RIGHT_MARGIN, y, THIN_RULE_WIDTH),
                lead_depth=_RULE_TO_DECLARATION)

    date_line = f"{PLACE}, {generated_at.strftime(_DATE_FORMAT)}"
    flow.block(_DECLARATION_TO_DATE, 0,
               lambda y: p.text(CENTER_X, y, date_line, p.regular, _DATE_SIZE, VALUE_GREY, "center"))

    def signature(y):
        p.rule(_SIGNATURE_LINE_LEFT, _SIGNATURE_LINE_RIGHT, y, SIGNATURE_RULE_WIDTH)
        p.text(CENTER_X, y + _SIGNATURE_TO_NAME, declarante.nome,
               p.italic, _SIGNER_SIZE, VALUE_GREY, "center")

    flow.block(_DATE_TO_SIGNATURE, _SIGNATURE_TO_NAME, signature)

    flow.close_page()
    return flow.page


def generate_declaracao_hipossuficiencia(
    timbre: TimbreEscritorio,
    declarante: DadosDeclarante,
    secoes: Sequence[Secao],
    generated_at: datetime,
) -> bytes:
    """Timbre + declarante + Seções do Escritório + data/hora (com fuso) → PDF."""
    # CARLITO_FONT_DIR lido aqui (e não no import) para poder ser trocado em teste.
    fonts = select_fonts(CARLITO_FONT_DIR)
    return render_pdf(
        TITLE.title(), fonts,
        lambda p, total: _draw(p, timbre, declarante, secoes, generated_at, total),
    )

