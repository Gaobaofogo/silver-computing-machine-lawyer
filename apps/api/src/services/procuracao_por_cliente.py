"""Layout da Procuração por Cliente — réplica do relatório `RptProcuraçãoPorCliente` do Access.

Só os textos fixos, a geometria (spec `docs/specs/procuracao-por-cliente-access.md`,
tabela de geometria; y medido a partir do TOPO da página) e a função pública.
As peças comuns (timbre, ficha, rodapé, paginação, fontes, DTOs) vêm de
`access_report`.

`generate_procuracao_por_cliente` recebe dados já formatados e decifrados:
nunca vê o modelo ORM nem texto cifrado.
"""
from datetime import datetime
from functools import partial
from xml.sax.saxutils import escape

from reportlab.lib.colors import black
from reportlab.lib.enums import TA_JUSTIFY
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Paragraph

from apps.api.src.services.access_report import (
    CARLITO_FONT_DIR,
    CENTER_X,
    LABEL_GREY,
    LEFT_MARGIN,
    PAGE_H,
    RIGHT_MARGIN,
    SIGNATURE_RULE_WIDTH,
    THIN_RULE_WIDTH,
    VALUE_GREY,
    DadosDeclarante,
    DadosOutorgado,
    FieldStyle,
    Flow,
    Page,
    TimbreEscritorio,
    draw_author_block,
    draw_footer,
    draw_letterhead,
    draw_spaced_title,
    render_pdf,
    select_fonts,
)

__all__ = ["CARLITO_FONT_DIR", "generate_procuracao_por_cliente"]

# --- Textos fixos (palavra por palavra do Access; erros mantidos de propósito) --
TITLE = "PROCURAÇÃO"
OUTORGANTE_HEADING = "1 - OUTORGANTE"
OUTORGADO_HEADING = "2 - OUTORGADO"
AGREEMENT_TEXT = (
    "As partes concordam com o seguinte contrato de serviços advocatícios, na forma e "
    "condições, abaixo que, mutualmente, aceitam, ratificam, e outorgam, por si, herdeiros "
    "e sucessores:"
)
POWERS = (
    "Pelo presente instrumento particular de procuração passada nesta cidade de Mossoró, "
    "Município do RN, o (a) outorgante acima qualificado (a) firmando esta, de seu próprio "
    "punho, constitui e nomeia os Outorgados, supramencionados, como seus procuradores e "
    "advogados, a quem concede todos os amplos poderes da cláusula “ad-judicia” e "
    "“extra-judicia”, para o foro em geral. Inclusive representar o outorgante, perante "
    "cartórios e prefeitura, ficam aqui considerados, bem como, declarar hipossuficiência "
    "financeira, requerendo o reconhecimento dessa condição em juízo ou fora dele. A "
    "procuração, assim firmada dará poderes adicionais para:",
    "Requerer, em nome do outorgante em processos administrativo; e em órgãos públicos, "
    "empresa de economia mista, e privados, ajuizar, e acompanhar processos em todas as "
    "fases; Interpor Recursos em todas as instâncias; em nome do outorgante, solicitar "
    "cópias de documentos e registros cartorários e em órgãos públicos e privados;",
    "Poderes para transigir, desistir, receber e dar quitação, firmar compromisso, "
    "inclusive de inventariante;",
    "Requerer retenção de honorários advocatícios e diligências que se façam necessárias "
    "durante a tramitação administrativa e/ou processual.",
    "O outorgado, poderá nomear preposto, assinando o respectivo termo, do que tudo lhes "
    "concede o outorgante, inclusive requerer revisão de sentença.",
    "Com poderes especiais, para renunciar ao excedente ao teto dos Juizados Especiais, "
    "tendo em vista a inexistência de renúncia tácita, conforme Súmula 17 da TNU.",
    "Poderes para Substabelecimento: O outorgado, poderá substabelecer os poderes aqui "
    "estabelecidos, com ou sem reserva de Poderes.",
    "Tudo pelo qual o outorgante, dar como firme e valioso, para que produza seus efeitos "
    "legais.",
)
PLACE = "Mossoró - RN"
BULLET = "•"

# --- Geometria (pontos, y = linha base a partir do topo) ---------------------
_TITLE_Y = 158
_HEADING_SIZE = 11
_OUTORGANTE_X, _OUTORGANTE_Y = 49, 191

# Ficha do outorgante (sem Telefone; Observações em toda a largura).
_LEFT_COL = 50
_ESTADO_CIVIL_COL = 324
_PROFISSAO_COL = 417
_RIGHT_COL = 433  # CPF
_COLUMN_GAP = 5
_NOME_WIDTH = 270
_WIDE_WIDTH = 378
_FULL_WIDTH = 552 - _LEFT_COL
_LABEL_ROWS_Y = (209, 241, 273)
_FIELD_STYLE = FieldStyle(label_to_value=14.5, value_leading=12.5, value_to_next_label=17.5)

# Corpo do "2 - OUTORGADO".
_AUTHOR_TO_RULE = 19  # última linha das Observações → régua 2
_RULE_TO_HEADING = 17
_OUTORGADO_X = 50
_HEADING_TO_BODY = 17
_BODY_X, _BODY_RIGHT = 50, 557
_BODY_WIDTH = _BODY_RIGHT - _BODY_X
_BODY_SIZE = 9.7
# Medidos na imagem do corpo no PDF de referência: entrelinha ≈ 11,8 pt; ≈ 6 pt
# extras só após a qualificação e após o parágrafo de acordo (os itens com
# marcador seguem colados, só com a entrelinha); a data fica ≈ 40 pt abaixo da
# última linha base dos poderes (≈ 30 pt abaixo da borda inferior da imagem).
_BODY_LEADING = 11.8
_PARAGRAPH_GAP = 6
_BULLET_X = 52
_BULLET_TEXT_X = 69

_DATE_SIZE = _SIGNER_SIZE = 9
_POWERS_TO_DATE = 40
_DATE_TO_SIGNATURE = 36
_SIGNATURE_LINE_LEFT, _SIGNATURE_LINE_RIGHT = 172, 419
_SIGNATURE_TO_NAME = 13

# Rodapé e paginação.
_FOOTER_RULE_Y = 787
_PAGE_NUMBER_Y = 799
_PAGE_NUMBER_RIGHT = 551
_CONTENT_LIMIT_Y = 775  # última linha base utilizável acima do rodapé
_CONTINUATION_TOP_Y = 191  # primeira linha base após o título numa página de continuação

_DATE_FORMAT = "%d/%m/%Y %H:%M:%S"


def _title(p: Page) -> None:
    draw_spaced_title(p, TITLE, _TITLE_Y)


_footer = partial(
    draw_footer, rule_y=_FOOTER_RULE_Y, number_y=_PAGE_NUMBER_Y, number_right=_PAGE_NUMBER_RIGHT,
)


def _author_block(p: Page, d: DadosDeclarante) -> float:
    """Desenha a ficha do outorgante; devolve a última linha base usada."""
    rows = [
        [(_LEFT_COL, _NOME_WIDTH, "Informações do Autor", d.nome),
         (_ESTADO_CIVIL_COL, _PROFISSAO_COL - _ESTADO_CIVIL_COL - _COLUMN_GAP, "Estado Civil", d.estado_civil),
         (_PROFISSAO_COL, RIGHT_MARGIN - _PROFISSAO_COL, "Profissão", d.profissao)],
        [(_LEFT_COL, _WIDE_WIDTH, "Endereço", d.endereco),
         (_RIGHT_COL, RIGHT_MARGIN - _RIGHT_COL, "CPF", d.cpf)],
        [(_LEFT_COL, _FULL_WIDTH, "Observações", d.observacoes)],
    ]
    return draw_author_block(p, _FIELD_STYLE, list(zip(_LABEL_ROWS_Y, rows)))


def _qualification(o: DadosOutorgado, bold_font: str) -> str:
    """Frase de qualificação do outorgado (markup do Paragraph; valores escapados)."""
    clauses = [
        f'<font name="{bold_font}">{escape(o.nome.upper())}</font>',
        "advogado(a)",
        f"inscrito(a) na OAB/{escape(o.oab_uf)} sob o nº {escape(o.oab_numero)}",
    ]
    if o.endereco_profissional:
        clauses.append(f"com escritório profissional situado à {escape(o.endereco_profissional)}")
    if o.telefone:
        clauses.append(f"Fone: {escape(o.telefone)}")
    if o.email:
        clauses.append(f"e-mail {escape(o.email)}")
    return ", ".join(clauses) + "."


class _BodyParagraph:
    """Parágrafo justificado do corpo, posicionado pela primeira linha base."""

    def __init__(self, p: Page, markup: str, bullet: bool = False):
        indent = _BULLET_TEXT_X - _BODY_X if bullet else 0
        style = ParagraphStyle(
            "body", fontName=p.regular, fontSize=_BODY_SIZE, leading=_BODY_LEADING,
            alignment=TA_JUSTIFY, textColor=black, leftIndent=indent,
            bulletIndent=_BULLET_X - _BODY_X, bulletFontName=p.regular, bulletFontSize=_BODY_SIZE,
        )
        self._p = p
        self._para = Paragraph(markup, style, bulletText=BULLET if bullet else None)
        _, self._height = self._para.wrap(_BODY_WIDTH, PAGE_H)
        # Extensão abaixo da primeira linha base.
        self.depth = self._height - _BODY_LEADING

    def draw(self, first_baseline: float) -> None:
        top = first_baseline - _BODY_SIZE  # o Paragraph põe a 1ª linha base fontSize abaixo do topo
        self._para.drawOn(self._p.c, _BODY_X, PAGE_H - top - self._height)


def _draw(p: Page, timbre, outorgante, outorgado, generated_at, total) -> int:
    """Desenha o documento inteiro; devolve o número de páginas usadas."""
    draw_letterhead(p, timbre)
    _title(p)
    p.text(_OUTORGANTE_X, _OUTORGANTE_Y, OUTORGANTE_HEADING, p.regular, _HEADING_SIZE, LABEL_GREY)
    flow = Flow(
        p, _author_block(p, outorgante), total,
        content_limit_y=_CONTENT_LIMIT_Y, continuation_top_y=_CONTINUATION_TOP_Y,
        draw_title=_title, draw_footer=_footer,
    )

    # Régua 2 + "2 - OUTORGADO" + qualificação: um só bloco, o título da seção
    # nunca fica separado do seu primeiro parágrafo.
    qualification = _BodyParagraph(p, _qualification(outorgado, p.bold))

    def outorgado_block(y):
        p.rule(LEFT_MARGIN, RIGHT_MARGIN, y, THIN_RULE_WIDTH)
        heading_y = y + _RULE_TO_HEADING
        p.text(_OUTORGADO_X, heading_y, OUTORGADO_HEADING, p.regular, _HEADING_SIZE, LABEL_GREY)
        qualification.draw(heading_y + _HEADING_TO_BODY)

    flow.block(_AUTHOR_TO_RULE, _RULE_TO_HEADING + _HEADING_TO_BODY + qualification.depth,
               outorgado_block)

    agreement = _BodyParagraph(p, escape(AGREEMENT_TEXT))
    flow.block(_BODY_LEADING + _PARAGRAPH_GAP, agreement.depth, agreement.draw)

    for i, power in enumerate(POWERS):
        item = _BodyParagraph(p, escape(power), bullet=True)
        gap = _BODY_LEADING + (_PARAGRAPH_GAP if i == 0 else 0)
        flow.block(gap, item.depth, item.draw)

    date_line = f"{PLACE}, {generated_at.strftime(_DATE_FORMAT)}"
    flow.block(_POWERS_TO_DATE, 0,
               lambda y: p.text(CENTER_X, y, date_line, p.regular, _DATE_SIZE, VALUE_GREY, "center"))

    def signature(y):
        p.rule(_SIGNATURE_LINE_LEFT, _SIGNATURE_LINE_RIGHT, y, SIGNATURE_RULE_WIDTH)
        p.text(CENTER_X, y + _SIGNATURE_TO_NAME, outorgante.nome,
               p.italic, _SIGNER_SIZE, VALUE_GREY, "center")

    flow.block(_DATE_TO_SIGNATURE, _SIGNATURE_TO_NAME, signature)

    flow.close_page()
    return flow.page


def generate_procuracao_por_cliente(
    timbre: TimbreEscritorio, outorgante: DadosDeclarante, outorgado: DadosOutorgado,
    generated_at: datetime,
) -> bytes:
    """Timbre + outorgante + outorgado + data/hora (com fuso) → bytes do PDF."""
    # CARLITO_FONT_DIR lido aqui (e não no import) para poder ser trocado em teste.
    fonts = select_fonts(CARLITO_FONT_DIR)
    return render_pdf(
        "Procuração", fonts,
        lambda p, total: _draw(p, timbre, outorgante, outorgado, generated_at, total),
    )
