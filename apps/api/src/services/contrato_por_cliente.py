"""Layout do Contrato por Cliente — réplica do relatório `RptContratoPorCliente` do Access.

Só os textos fixos, a geometria (spec `docs/specs/contrato-por-cliente.md`; y
medido a partir do TOPO da página, linhas base), a linha da tabela de
honorários e a função pública. As peças comuns (timbre, ficha, rodapé,
paginação, fontes, qualificação do advogado, DTOs) vêm de `access_report`.

`generate_contrato_por_cliente` recebe dados já formatados e decifrados: nunca
vê o modelo ORM nem texto cifrado.
"""
from collections.abc import Callable
from datetime import datetime
from functools import partial
from xml.sax.saxutils import escape

from reportlab.lib.colors import HexColor, black
from reportlab.lib.enums import TA_JUSTIFY, TA_LEFT
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Paragraph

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
    DadosCliente,
    DadosObjetoContrato,
    DadosOutorgado,
    FieldStyle,
    Flow,
    Page,
    TimbreEscritorio,
    draw_author_block,
    draw_footer,
    draw_letterhead,
    qualification_markup,
    render_pdf,
    select_fonts,
)

__all__ = ["CARLITO_FONT_DIR", "generate_contrato_por_cliente"]

# --- Textos fixos (palavra por palavra do Access; erros mantidos de propósito) --
TITLE = "CONTRATO DE PRESTAÇÃO DE SERVIÇOS ADVOCATÍCIOS"
PARTES_HEADING = "1- DAS PARTES"
CONTRATANTE_HEADING = "CONTRATANTE"
CONTRATADO_HEADING = "CONTRATADO"
QUALIFICATION_ENDING = (
    ", na forma e condição abaixo que, mutualmente, aceitam, ratificam, e outorgam, "
    "por si, herdeiros e sucessores:"
)
OBJETO_HEADING = "2 - O OBJETO DO CONTRATO"
OBJETO_LABELS = (
    "O advogado prestará serviço para propor ação judicial de:",
    "A ser movida contra:",
    "CPF ou CNPJ:",
    "Cujo objeto consiste em:",
)
CLAUSES = (
    ("3 - ATIVIDADE", (
        "O advogado realizará todas as ações relacionadas a profissão, que são obrigações "
        "de meio, e não de fim, de acordo com as normas da OAB e procuração concedida pelo "
        "cliente.",
    )),
    ("4 - DAS DESPESAS", (
        "O (A) contratante arcará com o pagamento de todas as despesas processuais, além "
        "pagamento de eventuais ônus sucumbenciais em caso de indeferimento do pedido de "
        "gratuidade bem com, em caso de improcedência de cada pedido.",
    )),
    ("5 - ATOS PROCESSUAIS", (
        "O advogado será responsável pela gestão do processo e poderá repassar os poderes, "
        "aqui conferidos, a outro advogado, se necessário.",
    )),
    ("6 - HONORÁRIOS", ("Disposição das obrigações a respeito dos honorários:",)),
)
# (célula esquerda, célula direita). As células de valor saem em branco: o
# advogado preenche à mão (spec, Out of Scope).
HONORARIOS = (
    ("Valor do serviço da consultoria", "R$"),
    ("Valor do Serviço de Advocacia", "R$"),
    ("Valor do Serviço da advocacia no êxito", "Percentual sobre o valor da condenação:"),
    ("Valor mínimo a título de prolabore", "Fixado da tabela da OAB – 30 URV"),
    ("Formas de Pagamento", "Cartão de crédito no ato da contratação"),
    ("Morte ou incapacidade do advogado",
     "Seus sucessores honorários proporcionais ao trabalho realizados"),
    ("Em caso de desistência da ação",
     "Multa de 10%, acrescidos de juros de mora de 5% ao mês, calculadas sobre o valor da "
     "causa e atualizados pelo Indice IGPM"),
    ("Atraso superior à 30 (trinta) dias",
     "Possibilidade de rescisão contratual, e cobrança das obrigações pendentes."),
    ("Se necessário ação judicial para cobrança de honorários",
     "Acrescimento de juros, multas e honorários advocatícios (20% do valor cobrado)"),
    ("Negócio jurídico processual",
     "Com base no art. 190 do Código de Processo Civil, a parte contratante concorda e "
     "autoriza, a realização arresto cautelar e penhora de 30% do salário vencimento que "
     "estiver recebendo, aí incluso o próprio provento do BPC/LOAS. Portanto, a partir do "
     "ajustado, o contratante, renuncia a impenhorabilidade de seu salário/vencimento até o "
     "limite de 30%."),
    ("Da faculdade de retenção de honorários",
     "Os honorários pactuados, poderá ficar retido nos autos do processo, mediante simples "
     "requerimento das partes acordantes"),
    ("Do Título Executivo Extrajudicial",
     "O contrato assim formalizado valerá como título extrajudicial e dará direito à "
     "execução por quantia certa."),
)
FINAL_CLAUSES = (
    ("7 - DURAÇÃO E RESCISÃO", (
        "O contrato é valido até o cumprimento das obrigações e pode ser rescindido por "
        "ambas as partes com aviso prévio de 30 dias.",
        "Se o advogado rescindir antecipadamente, cobrará honorários proporcionais aos "
        "serviços prestados.",
        "O cliente, autoriza o advogado a tratar e armazenar seus dados digitais, conforme a "
        "lei 13.709/2018, podendo ser revogada a qualquer momento.",
    )),
    ("8 - FORO", (
        "Em caso de disputa, as partes resolverão no foro da Comarca de Mossoró – Estado do "
        "Rio Grande do Norte",
        "As partes assinam este contrato em duas vias de igual teor.",
    )),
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

# Ficha do contratante: mesmas colunas da Procuração.
_LEFT_COL = 50
_ESTADO_CIVIL_COL = 324
_PROFISSAO_COL = 417
_RIGHT_COL = 433  # CPF
_COLUMN_GAP = 5
_NOME_WIDTH = 270
_WIDE_WIDTH = 378
_FULL_WIDTH = 552 - _LEFT_COL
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
_PARAGRAPH_GAP = 6  # qualificação → parágrafo de acordo (além da entrelinha)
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

# Tabela de honorários (y = borda superior da linha).
_TABLE_LEFT, _TABLE_SPLIT, _TABLE_RIGHT = 46.5, 285, 555
_TABLE_PAD = 4
_TABLE_FILL = HexColor("#E2EFD9")
_TABLE_BORDER = HexColor("#262626")
_TABLE_BORDER_WIDTH = 0.5
_CELL_SIZE = 9.2
_CELL_LEADING = 11.8
_CELL_TOP_TO_BASELINE = 12  # borda superior → 1ª linha base
_CELL_BOTTOM_PAD = 5.2  # última linha base → borda inferior
_INTRO_TO_TABLE = 14  # "Disposição…" → borda superior da tabela
_TABLE_TO_HEADING = 22  # borda inferior da tabela → "7 - DURAÇÃO E RESCISÃO"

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


class _Text:
    """Parágrafo do ReportLab posicionado pela primeira linha base."""

    def __init__(self, p: Page, markup: str, *, x: float, width: float, size: float,
                 leading: float, alignment=TA_JUSTIFY):
        style = ParagraphStyle(
            "contrato", fontName=p.regular, fontSize=size, leading=leading,
            alignment=alignment, textColor=black,
        )
        self._p = p
        self._x = x
        self._size = size
        self._para = Paragraph(markup, style)
        _, self._height = self._para.wrap(width, PAGE_H)
        self.lines = max(len(self._para.blPara.lines), 1)
        # Extensão abaixo da primeira linha base.
        self.depth = self._height - leading

    def draw(self, first_baseline: float) -> None:
        top = first_baseline - self._size  # o Paragraph põe a 1ª linha base fontSize abaixo do topo
        self._para.drawOn(self._p.c, self._x, PAGE_H - top - self._height)


def _body(p: Page, markup: str) -> _Text:
    return _Text(p, markup, x=_BODY_X, width=_BODY_WIDTH, size=_BODY_SIZE,
                 leading=_BODY_LEADING)


def _heading(p: Page, y: float, text: str) -> None:
    p.text(_HEADING_X, y, text, p.regular, _HEADING_SIZE, LABEL_GREY)


def _author_block(p: Page, d: DadosCliente) -> float:
    """Desenha a ficha do contratante; devolve a última linha base usada."""
    rows = [
        [(_LEFT_COL, _NOME_WIDTH, "Informações do Autor", d.nome),
         (_ESTADO_CIVIL_COL, _PROFISSAO_COL - _ESTADO_CIVIL_COL - _COLUMN_GAP, "Estado Civil", d.estado_civil),
         (_PROFISSAO_COL, RIGHT_MARGIN - _PROFISSAO_COL, "Profissão", d.profissao)],
        [(_LEFT_COL, _WIDE_WIDTH, "Endereço", d.endereco),
         (_RIGHT_COL, RIGHT_MARGIN - _RIGHT_COL, "CPF", d.cpf)],
        [(_LEFT_COL, _FULL_WIDTH, "Observações", d.observacoes)],
    ]
    return draw_author_block(p, _FIELD_STYLE, list(zip(_LABEL_ROWS_Y, rows)))


class _TableRow:
    """Linha da tabela de honorários: duas células com borda e fundo verde-claro.

    `draw(y)` recebe a borda superior da linha; `height` vai até a borda inferior.
    """

    def __init__(self, p: Page, left: str, right: str):
        def cell(text, x0, x1, alignment):
            return _Text(p, escape(text), x=x0 + _TABLE_PAD, width=x1 - x0 - 2 * _TABLE_PAD,
                         size=_CELL_SIZE, leading=_CELL_LEADING, alignment=alignment)

        self._p = p
        self._cells = (cell(left, _TABLE_LEFT, _TABLE_SPLIT, TA_LEFT),
                       cell(right, _TABLE_SPLIT, _TABLE_RIGHT, TA_JUSTIFY))
        self._lines = max(c.lines for c in self._cells)
        self.height = _CELL_TOP_TO_BASELINE + (self._lines - 1) * _CELL_LEADING + _CELL_BOTTOM_PAD

    def draw(self, top: float) -> None:
        c = self._p.c
        c.setFillColor(_TABLE_FILL)
        c.setStrokeColor(_TABLE_BORDER)
        c.setLineWidth(_TABLE_BORDER_WIDTH)
        for x0, x1 in ((_TABLE_LEFT, _TABLE_SPLIT), (_TABLE_SPLIT, _TABLE_RIGHT)):
            c.rect(x0, PAGE_H - top - self.height, x1 - x0, self.height, stroke=1, fill=1)
        # Como no Access, o texto mais curto fica centralizado na altura da linha.
        for cell in self._cells:
            offset = (self._lines - cell.lines) * _CELL_LEADING / 2
            cell.draw(top + _CELL_TOP_TO_BASELINE + offset)


def _section(flow: Flow, p: Page, gap: float, heading: str, paragraphs) -> None:
    """Título + 1º parágrafo num bloco; cada parágrafo seguinte em seu próprio bloco."""
    first, *rest = (_body(p, escape(t)) for t in paragraphs)

    def heading_block(y):
        _heading(p, y, heading)
        first.draw(y + _SECTION_HEADING_TO_BODY)

    flow.block(gap, _SECTION_HEADING_TO_BODY + first.depth, heading_block)
    for para in rest:
        flow.block(_SECTION_PARAGRAPH_STEP, para.depth, para.draw)


def _draw(p: Page, timbre, contratante, contratado, objeto, generated_at, total) -> int:
    """Desenha o documento inteiro; devolve o número de páginas usadas."""
    draw_letterhead(p, timbre)
    p.text(CENTER_X, _TITLE_Y, TITLE, p.bold, TITLE_SIZE, LABEL_GREY, "center")
    _heading(p, _PARTES_Y, PARTES_HEADING)
    _heading(p, _CONTRATANTE_Y, CONTRATANTE_HEADING)
    flow = Flow(
        p, _author_block(p, contratante), total,
        content_limit_y=_CONTENT_LIMIT_Y, continuation_top_y=_CONTINUATION_TOP_Y,
        draw_title=None, draw_footer=_footer,
    )

    # 1. Régua 2 + "CONTRATADO" + qualificação.
    qualification = _body(p, qualification_markup(contratado, p.bold, QUALIFICATION_ENDING))

    def contratado_block(y):
        p.rule(LEFT_MARGIN, RIGHT_MARGIN, y, THIN_RULE_WIDTH)
        _heading(p, y + _RULE_TO_HEADING, CONTRATADO_HEADING)
        qualification.draw(y + _RULE_TO_HEADING + _HEADING_TO_BODY)

    flow.block(_AUTHOR_TO_RULE, _RULE_TO_HEADING + _HEADING_TO_BODY + qualification.depth,
               contratado_block)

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

    # 4-5. Seções 3 a 6.
    gap = _OBJETO_TO_HEADING
    for heading, paragraphs in CLAUSES:
        _section(flow, p, gap, heading, paragraphs)
        gap = _SECTION_TO_HEADING

    # 6. Tabela de honorários: cada linha é um bloco (a tabela só quebra entre linhas).
    gap = _INTRO_TO_TABLE
    for left, right in HONORARIOS:
        row = _TableRow(p, left, right)
        flow.block(gap, row.height, row.draw)
        gap = 0

    # 7-8. Seções 7 e 8.
    gap = _TABLE_TO_HEADING
    for heading, paragraphs in FINAL_CLAUSES:
        _section(flow, p, gap, heading, paragraphs)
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
    timbre: TimbreEscritorio, contratante: DadosCliente, contratado: DadosOutorgado,
    objeto: DadosObjetoContrato, generated_at: datetime,
) -> bytes:
    """Timbre + contratante + contratado + objeto + data/hora (com fuso) → bytes do PDF."""
    # CARLITO_FONT_DIR lido aqui (e não no import) para poder ser trocado em teste.
    fonts = select_fonts(CARLITO_FONT_DIR)
    return render_pdf(
        "Contrato de Prestação de Serviços Advocatícios", fonts,
        lambda p, total: _draw(p, timbre, contratante, contratado, objeto, generated_at, total),
    )
