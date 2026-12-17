"""Layout compartilhado dos relatórios do Access (timbre, ficha, rodapé, paginação).

Layout de posição fixa (como um relatório em bandas do Access), A4 retrato.
Coordenadas em pontos medidas a partir do TOPO da página e convertidas para o
sistema do ReportLab apenas na hora de desenhar.

Cada relatório (Declaração de Hipossuficiência, Procuração…) guarda só seus
textos fixos, sua geometria e sua função pública; as peças independentes do
relatório vivem aqui. `build_report_inputs` é o único ponto que converte
Cliente + Escritório nos DTOs: os layouts nunca veem o modelo ORM nem texto
cifrado. Spec: `docs/specs/procuracao-por-cliente-access.md`.
"""
import logging
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path
from typing import Literal, Protocol

from reportlab.lib.colors import Color, HexColor, black
from reportlab.lib.fonts import tt2ps
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader, simpleSplit
from reportlab.pdfbase.pdfmetrics import (
    getRegisteredFontNames,
    registerFont,
    registerFontFamily,
    standardFonts,
    stringWidth,
)
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

from apps.api.src.services import texto_formatado

from apps.api.src.infra.database import SensitiveDataError, decrypt_sensitive
from apps.api.src.domain.partes import reclamado_display_name
from apps.api.src.models.auth import User
from apps.api.src.models.cliente import Cliente
from apps.api.src.models.escritorio import Escritorio, SecaoDocumento
from apps.api.src.models.processo import Processo
from apps.api.src.models.reclamado import Reclamado
from apps.api.src.services.report import ensure_fonts
from apps.api.src.services.object_storage import ObjectStore, StorageUnavailable
from apps.api.src.services.report_format import (
    format_area,
    format_cnpj,
    format_cpf,
    format_data,
    format_endereco,
    format_estado_civil,
    format_office_contact,
    format_phone,
    format_rito,
    format_valor_causa,
)

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class TimbreEscritorio:
    nome: str
    endereco: str
    contato: str
    logo: bytes | None = None


@dataclass(frozen=True)
class DadosCliente:
    nome: str
    estado_civil: str
    profissao: str
    endereco: str
    cpf: str
    telefone: str
    observacoes: str


@dataclass(frozen=True)
class DadosAdvogadoEmissor:
    """Advogado que emite o Contrato (legenda da assinatura): strings prontas, vazias se ausentes."""
    nome: str
    oab_uf: str
    oab_numero: str


@dataclass(frozen=True)
class DadosObjetoContrato:
    """Objeto do Contrato por Cliente: strings prontas para exibição, vazias se ausentes."""
    rito: str
    reclamado_nome: str
    reclamado_documento: str
    area: str


@dataclass(frozen=True)
class Secao:
    """Seção de um Documento do Escritório: título opcional + corpo.

    O corpo é texto formatado (ADR-0014), desenhado no estilo de cada layout.
    O título é impresso em maiúsculas, numerado pela posição.
    """
    titulo: str | None = None
    corpo: dict | None = None


@dataclass(frozen=True)
class DadosReclamadoRelatorio:
    """Reclamado do relatório Processos por Reclamado: strings prontas para exibição."""
    nome: str
    documento: str


@dataclass(frozen=True)
class DadosProcessoReclamado:
    """Um Processo do relatório Processos por Reclamado: strings prontas, vazias se ausentes."""
    numero: str
    rito_descricao: str
    autor_nome: str
    autor_cpf: str
    area: str
    data_autuacao: str
    valor_causa: str
    rito: str
    observacoes: str


Fonts = tuple[str, str, str]  # (regular, negrito, itálico)

# --- Página e eixos ---------------------------------------------------------
PAGE_W, PAGE_H = A4
# As réguas do Access vão de 42,5 a 558,6 pt: o eixo de centralização fica em
# ≈ 300,5 pt, e não no meio exato da folha.
LEFT_MARGIN, RIGHT_MARGIN = 42.5, 558.6
CENTER_X = (LEFT_MARGIN + RIGHT_MARGIN) / 2

# --- Cores e corpos comuns (Calibri → Carlito) ------------------------------
LABEL_GREY = HexColor("#666666")  # timbre, título e rótulos da ficha
VALUE_GREY = HexColor("#404040")  # valores, data, assinante, rodapé
TITLE_SIZE = 16
LABEL_SIZE = FOOTER_SIZE = 9
VALUE_SIZE = 10
# Réguas: filetes pretos muito finos (aparecem cinza-claro na tela).
LETTERHEAD_RULE_WIDTH = SIGNATURE_RULE_WIDTH = 0.17
THIN_RULE_WIDTH = 0.1

# --- Timbre (y = linha base; com logotipo) ----------------------------------
# Caixa do logotipo: centralizada no eixo do timbre, topo ≈ 22 pt, ≈ 100 × 62 pt.
_LOGO_TOP, _LOGO_MAX_W, _LOGO_MAX_H = 22, 100, 62
_LETTERHEAD_NAME_SIZE = 16
_LETTERHEAD_LINE_SIZE = 9
_LETTERHEAD_NAME_Y = 102.4
_LETTERHEAD_ADDRESS_Y = 116.7
_LETTERHEAD_CONTACT_Y = 127.6
_LETTERHEAD_RULE_Y = 134.2

_TITLE_LETTER_SEP = " "
_TITLE_WORD_SEP = "    "


class Page:
    """Canvas com y medido a partir do topo da página."""

    def __init__(self, c: canvas.Canvas, fonts: Fonts):
        self.c = c
        self.regular, self.bold, self.italic = fonts

    def text(self, x, y, s, font, size, color: Color = black, align="left", char_space=0):
        if not s:
            return
        width = stringWidth(s, font, size) + char_space * max(len(s) - 1, 0)
        if align == "center":
            x -= width / 2
        elif align == "right":
            x -= width
        t = self.c.beginText(x, PAGE_H - y)
        t.setFont(font, size)
        t.setFillColor(color)
        t.setCharSpace(char_space)
        t.textOut(s)
        self.c.drawText(t)

    def paragraph(self, x, y, width, s, font, size, leading, color: Color = black):
        """Desenha texto quebrado em `width`; devolve o y da última linha base."""
        lines = simpleSplit(s or "", font, size, width)
        for i, line in enumerate(lines):
            self.text(x, y + i * leading, line, font, size, color)
        return y + max(len(lines) - 1, 0) * leading

    def rule(self, x1, x2, y, width, color: Color = black):
        self.c.setStrokeColor(color)
        self.c.setLineWidth(width)
        self.c.line(x1, PAGE_H - y, x2, PAGE_H - y)


# --- Fontes -----------------------------------------------------------------
# Carlito (OFL, métricas compatíveis com a Calibri do Access) vai junto com a API.
CARLITO_FONT_DIR = Path(__file__).resolve().parent.parent / "assets" / "fonts" / "carlito"
_CARLITO_FACES = ("Carlito-Regular", "Carlito-Bold", "Carlito-Italic", "Carlito-BoldItalic")


def _carlito_fonts(font_dir: Path) -> Fonts | None:
    """Registra a Carlito se os TTFs existirem; devolve (regular, negrito, itálico) ou None."""
    files = [font_dir / f"{face}.ttf" for face in _CARLITO_FACES]
    if not all(f.is_file() for f in files):
        return None
    registered = set(getRegisteredFontNames())
    for face, file in zip(_CARLITO_FACES, files):
        if face not in registered:
            registerFont(TTFont(face, str(file)))
    regular, bold, italic, bold_italic = _CARLITO_FACES
    registerFontFamily("Carlito", normal=regular, bold=bold, italic=italic, boldItalic=bold_italic)
    return (regular, bold, italic)


def select_fonts(carlito_dir: Path = CARLITO_FONT_DIR) -> Fonts:
    """Carlito primeiro; sem os TTFs, a cadeia DejaVu → Vera → Helvetica do report.py."""
    carlito = _carlito_fonts(carlito_dir)
    if carlito:
        return carlito
    family = ensure_fonts()
    regular = tt2ps(family, 0, 0)
    registered = set(getRegisteredFontNames()) | set(standardFonts)

    def variant(bold, italic):
        name = tt2ps(family, bold, italic)
        return name if name in registered else regular

    return (regular, variant(1, 0), variant(0, 1))


# --- Blocos comuns ----------------------------------------------------------
def _logo(p: Page, logo: bytes | None) -> bool:
    """Desenha o logotipo na caixa do timbre; devolve False se não houver imagem válida."""
    if not logo:
        return False
    try:
        image = ImageReader(BytesIO(logo))
        img_w, img_h = image.getSize()
    except (OSError, ValueError):  # PIL.UnidentifiedImageError é um OSError
        return False
    scale = min(_LOGO_MAX_W / img_w, _LOGO_MAX_H / img_h)
    w, h = img_w * scale, img_h * scale
    x = CENTER_X - w / 2
    y_bottom = _LOGO_TOP + (_LOGO_MAX_H - h) / 2 + h
    p.c.drawImage(image, x, PAGE_H - y_bottom, w, h, mask="auto")
    return True


def draw_letterhead(p: Page, timbre: TimbreEscritorio) -> None:
    """Logotipo, nome, endereço, contato e régua 1."""
    # Sem logotipo, o texto do timbre sobe para o espaço da caixa.
    dy = 0 if _logo(p, timbre.logo) else -_LOGO_MAX_H
    p.text(CENTER_X, _LETTERHEAD_NAME_Y + dy, f"Setor Jurídico - {timbre.nome}",
           p.bold, _LETTERHEAD_NAME_SIZE, LABEL_GREY, "center")
    p.text(CENTER_X, _LETTERHEAD_ADDRESS_Y + dy, timbre.endereco,
           p.regular, _LETTERHEAD_LINE_SIZE, LABEL_GREY, "center")
    p.text(CENTER_X, _LETTERHEAD_CONTACT_Y + dy, timbre.contato,
           p.regular, _LETTERHEAD_LINE_SIZE, LABEL_GREY, "center")
    p.rule(LEFT_MARGIN, RIGHT_MARGIN, _LETTERHEAD_RULE_Y + dy, LETTERHEAD_RULE_WIDTH)


def draw_spaced_title(p: Page, title: str, y: float) -> None:
    """Título centralizado como no Access: um espaço entre letras e quatro entre palavras."""
    spaced = _TITLE_WORD_SEP.join(_TITLE_LETTER_SEP.join(word) for word in title.split())
    p.text(CENTER_X, y, spaced, p.bold, TITLE_SIZE, LABEL_GREY, "center")


@dataclass(frozen=True)
class FieldStyle:
    """Distâncias da ficha: rótulo → valor, entrelinha do valor e valor → próximo rótulo."""
    label_to_value: float
    value_leading: float
    value_to_next_label: float


def draw_field(p: Page, style: FieldStyle, x, label_y, width, label, value) -> float:
    """Rótulo + valor (quebrado em `width`); devolve a última linha base usada."""
    p.text(x, label_y, label, p.regular, LABEL_SIZE, LABEL_GREY)
    return p.paragraph(
        x, label_y + style.label_to_value, width, value,
        p.bold, VALUE_SIZE, style.value_leading, VALUE_GREY,
    )


# Uma linha da ficha: (y nominal do rótulo, [(x, largura, rótulo, valor), ...]).
AuthorRow = tuple[float, Sequence[tuple[float, float, str, str]]]


def draw_author_block(p: Page, style: FieldStyle, rows: Sequence[AuthorRow]) -> float:
    """Desenha a ficha descrita por `rows`; devolve a última linha base usada.

    Uma linha desce além do seu y nominal quando a anterior cresceu (valor longo).
    """
    last = 0.0
    for nominal_y, fields in rows:
        y = max(nominal_y, last + style.value_to_next_label) if last else nominal_y
        last = max(draw_field(p, style, x, y, w, label, value) for x, w, label, value in fields)
    return last


# Ficha do Cliente da Procuração e do Contrato: mesmas colunas nos dois
# relatórios (sem Telefone; Observações em toda a largura). Só os y das linhas
# de rótulo e o FieldStyle mudam.
_CLIENTE_LEFT_COL = 50
_CLIENTE_ESTADO_CIVIL_COL = 324
_CLIENTE_PROFISSAO_COL = 417
_CLIENTE_RIGHT_COL = 433  # CPF
_CLIENTE_COLUMN_GAP = 5
_CLIENTE_NOME_WIDTH = 270
_CLIENTE_WIDE_WIDTH = 378
_CLIENTE_FULL_WIDTH = 552 - _CLIENTE_LEFT_COL


def draw_cliente_block(p: Page, style: FieldStyle, label_rows_y: Sequence[float],
                       d: DadosCliente) -> float:
    """Ficha do Cliente (Procuração e Contrato) nas linhas `label_rows_y`; devolve a última linha base."""
    rows = [
        [(_CLIENTE_LEFT_COL, _CLIENTE_NOME_WIDTH, "Informações do Autor", d.nome),
         (_CLIENTE_ESTADO_CIVIL_COL,
          _CLIENTE_PROFISSAO_COL - _CLIENTE_ESTADO_CIVIL_COL - _CLIENTE_COLUMN_GAP,
          "Estado Civil", d.estado_civil),
         (_CLIENTE_PROFISSAO_COL, RIGHT_MARGIN - _CLIENTE_PROFISSAO_COL, "Profissão", d.profissao)],
        [(_CLIENTE_LEFT_COL, _CLIENTE_WIDE_WIDTH, "Endereço", d.endereco),
         (_CLIENTE_RIGHT_COL, RIGHT_MARGIN - _CLIENTE_RIGHT_COL, "CPF", d.cpf)],
        [(_CLIENTE_LEFT_COL, _CLIENTE_FULL_WIDTH, "Observações", d.observacoes)],
    ]
    return draw_author_block(p, style, list(zip(label_rows_y, rows)))


class BaselineFlowable:
    """Bloco de `texto_formatado.render` (`RenderedBlock`) posicionado
    pela primeira linha base, como o `Flow` espera.

    `depth` é a extensão abaixo da primeira linha base. Num `Paragraph`, a 1ª
    linha base fica `fontSize` abaixo do topo e a última, `leading` acima do fundo;
    uma linha de tabela (`TableRow`) tem o mesmo `style` e se mede igual.

    `gap_before` substitui o espaço entre parágrafos do layout (None: o do
    layout). As linhas de uma tabela depois da 1ª o fixam em `leading`, para
    que cada uma comece exatamente no fundo da anterior.
    """

    def __init__(self, p: Page, block: texto_formatado.RenderedBlock, *, x: float, width: float):
        self._p = p
        self._x = x
        self._width = width
        self._block = block
        _, self._height = block.wrap(width, PAGE_H)
        self.gap_before: float | None = None
        # Quebra de página manual: o `Flow` não a desenha, fecha a página.
        self.page_break = isinstance(block, texto_formatado.PageBreak)
        if self.page_break:
            self._ascent = self.depth = 0
            return
        self._ascent = block.style.fontSize
        self.depth = self._height - block.style.leading
        if isinstance(block, texto_formatado.TableRow) and block.continues_table:
            self.gap_before = block.style.leading

    def split(self, max_depth: float) -> list["BaselineFlowable"]:
        """Pedaços de no máximo `max_depth` (o 1º) colados uns nos outros; [] se não divide."""
        leading = self._height - self.depth
        pieces = self._block.split(self._width, max_depth + leading)
        if len(pieces) < 2:
            return []
        out = [BaselineFlowable(self._p, piece, x=self._x, width=self._width) for piece in pieces]
        out[0].gap_before = self.gap_before
        for piece in out[1:]:
            piece.gap_before = leading
        return out

    def draw(self, first_baseline: float) -> None:
        top = first_baseline - self._ascent
        self._block.drawOn(self._p.c, self._x, PAGE_H - top - self._height)


def body_paragraphs(p: Page, corpo: dict | None, *, x: float, width: float, size: float,
                    leading: float, color: Color = black) -> list["BaselineFlowable"]:
    """Corpo em texto formatado → blocos que o `Flow` posiciona, no estilo do layout.

    `size` é o tamanho "Normal" do documento; `color`, a cor padrão do corpo.
    """
    body_style = texto_formatado.BodyStyle(font_name=p.regular, font_size=size, leading=leading,
                                           color=color, width=width)
    return [BaselineFlowable(p, f, x=x, width=width)
            for f in texto_formatado.render(corpo, body_style)]


def fit_text(text: str, font: str, size: float, width: float) -> str:
    """Corta `text` para caber em `width` numa linha (como o Access, sem reticências)."""
    while text and stringWidth(text, font, size) > width:
        text = text[:-1]
    return text


def draw_footer(p: Page, page: int, total: int, *, rule_y: float, number_y: float,
                number_right: float, rule_right: float = RIGHT_MARGIN,
                left_text: str = "", left_x: float = LEFT_MARGIN) -> None:
    """Régua do rodapé + `left_text` opcional à esquerda + "Página X de Y" à direita."""
    p.rule(LEFT_MARGIN, rule_right, rule_y, THIN_RULE_WIDTH)
    p.text(left_x, number_y, left_text, p.regular, FOOTER_SIZE, VALUE_GREY)
    p.text(number_right, number_y, f"Página {page} de {total}",
           p.regular, FOOTER_SIZE, VALUE_GREY, "right")


class FlowParagraph(Protocol):
    """Parágrafo que o `Flow` sabe posicionar (ex.: `BaselineFlowable`)."""

    depth: float  # extensão abaixo da primeira linha base
    gap_before: float | None  # espaço até o bloco anterior; None: o do layout
    page_break: bool  # quebra de página manual: `Flow.break_page` em vez de desenhar

    def split(self, max_depth: float) -> Sequence["FlowParagraph"]:
        """Pedaços colados, o 1º de extensão até `max_depth`; vazio se não divide."""
        ...

    def draw(self, first_baseline: float) -> None: ...


# Paginação: o conteúdo após a ficha flui em blocos indivisíveis. Um bloco que
# não cabe acima do rodapé vai para uma nova página que começa com
# `draw_title` (sem timbre), como o cabeçalho de página do Access; com
# `draw_title=None` a página de continuação começa direto no conteúdo.
class Flow:
    """Posiciona blocos em sequência, quebrando página quando não cabem."""

    def __init__(self, p: Page, y: float, total: int, *,
                 content_limit_y: float, continuation_top_y: float,
                 draw_title: Callable[[Page], None] | None,
                 draw_footer: Callable[[Page, int, int], None]):
        self.p = p
        self.y = y
        self.total = total
        self.page = 1
        self._content_limit_y = content_limit_y
        self._continuation_top_y = continuation_top_y
        self._draw_title = draw_title
        self._draw_footer = draw_footer
        # True enquanto o bloco atual (o último passado a `block`) abriu uma
        # página de continuação; já vale dentro de `draw(y)`.
        self.opened_page = False
        # Quebra de página manual à espera do próximo bloco (`break_page`).
        self._break_pending = False

    def close_page(self) -> None:
        self._draw_footer(self.p, self.page, self.total)
        self.p.c.showPage()

    def block(self, gap: float, height: float, draw: Callable[[float], object]) -> bool:
        """Desenha um bloco `gap` abaixo do anterior; `height` é sua extensão
        abaixo da linha base inicial. Nunca divide o bloco entre páginas.

        Devolve (e expõe em `opened_page`, já durante `draw`) se o bloco abriu
        uma página de continuação."""
        y = self.y + gap
        self.opened_page = self._break_pending or y + height > self._content_limit_y
        self._break_pending = False
        if self.opened_page:
            self.close_page()
            self.page += 1
            if self._draw_title is not None:
                self._draw_title(self.p)
            y = self._continuation_top_y
        draw(y)
        self.y = y + height
        return self.opened_page

    def break_page(self) -> None:
        """Quebra de página manual: o próximo bloco abre uma página de continuação.

        A quebra só vale quando chega o próximo bloco: quebras seguidas valem
        uma só, e uma quebra sem nada depois não deixa página em branco.
        """
        self._break_pending = True

    def _fit_to_page(self, paragraphs: list[FlowParagraph], reserved: float) -> list[FlowParagraph]:
        """Divide cada parágrafo de extensão maior que a página (menos `reserved`)."""
        max_depth = self._content_limit_y - self._continuation_top_y - reserved
        fitted: list[FlowParagraph] = []
        for paragraph in paragraphs:
            while paragraph.depth > max_depth and (pieces := paragraph.split(max_depth)):
                *done, paragraph = pieces
                fitted += done
            fitted.append(paragraph)
        return fitted

    def section(self, gap: float, heading: Callable[[float], object], body_offset: float,
                paragraphs: Sequence[FlowParagraph], paragraph_gap: float, *,
                empty_depth: float = 0,
                closing_gap: float = 0,
                draw_closing: Callable[[float], object] | None = None) -> None:
        """Título + 1º parágrafo num só bloco (o título nunca fica sozinho no fim
        da página); cada parágrafo seguinte em seu próprio bloco, `paragraph_gap`
        (ou o `gap_before` do parágrafo) abaixo do anterior. Uma tabela chega
        como um parágrafo por linha: a página só quebra entre linhas. Uma
        quebra de página manual (`page_break`) vira `break_page`; no início
        do corpo, leva a seção inteira à página seguinte.

        `heading(y)` desenha o título (e o que mais vier com ele, como uma régua)
        a partir de y; o 1º parágrafo começa em y + `body_offset`. Sem
        parágrafos, o bloco é só o título, com extensão `empty_depth`.

        `draw_closing(y)`, se dado, desenha o fecho da seção (ex.: uma régua)
        `closing_gap` abaixo da última linha base, no mesmo bloco do último
        parágrafo (ou do título), para nunca abrir uma página sozinho.
        """
        paragraphs = list(paragraphs)
        # Quebra de página no início do corpo leva a seção inteira, com o
        # título, à página seguinte.
        while paragraphs and paragraphs[0].page_break:
            paragraphs.pop(0)
            self.break_page()
        # Parágrafo (ou linha de tabela) mais alto que uma página inteira se
        # divide em pedaços que cabem nela, para nunca passar do rodapé.
        paragraphs = self._fit_to_page(paragraphs, body_offset + closing_gap)
        first = paragraphs.pop(0) if paragraphs else None

        def head(y):
            heading(y)
            if first is not None:
                first.draw(y + body_offset)

        # Blocos a desenhar; None marca uma quebra de página manual.
        blocks: list[tuple[float, float, Callable[[float], object]] | None] = [
            (gap, body_offset + first.depth if first is not None else empty_depth, head)]
        blocks += [None if paragraph.page_break else
                   (paragraph_gap if paragraph.gap_before is None else paragraph.gap_before,
                    paragraph.depth, paragraph.draw) for paragraph in paragraphs]
        if draw_closing is not None:
            # O fecho vai com o último bloco desenhado, antes de qualquer quebra final.
            last = max(i for i, block in enumerate(blocks) if block is not None)
            last_gap, last_depth, draw_last = blocks[last]

            def last_with_closing(y):
                draw_last(y)
                draw_closing(y + last_depth + closing_gap)

            blocks[last] = (last_gap, last_depth + closing_gap, last_with_closing)
        for block in blocks:
            if block is None:
                self.break_page()
            else:
                self.block(*block)


@dataclass(frozen=True)
class SecaoStyle:
    """Como um layout desenha sua lista de Seções (distâncias entre linhas base).

    `first_number` é o número da 1ª Seção com título (None = sem numeração).
    `secao_gap` vai da última linha base de uma Seção ao início da seguinte.
    """
    heading_x: float
    heading_size: float
    heading_to_body: float
    paragraph_gap: float
    secao_gap: float
    first_number: int | None


def secao_heading(titulo: str, number: int | None) -> str:
    """Título impresso de uma Seção: "N - TÍTULO" (ou só "TÍTULO" sem numeração)."""
    titulo = titulo.upper()
    return titulo if number is None else f"{number} - {titulo}"


def draw_secoes(flow: Flow, secoes: Sequence[Secao], style: SecaoStyle,
                body: Callable[[dict | None], Sequence[FlowParagraph]], *, gap: float,
                lead: Callable[[float], object] | None = None, lead_depth: float = 0) -> None:
    """Desenha as Seções em sequência no `flow`, a primeira `gap` abaixo do conteúdo anterior.

    Título "N - TÍTULO" no estilo do layout, numerado pela posição entre as
    Seções com título; Seção sem título imprime só o corpo; Seção sem corpo,
    só o título. Cada Seção é uma `Flow.section` (o título nunca fica sozinho
    no fim da página). `body(corpo)` desenha o corpo em blocos no estilo do layout.

    `lead(y)`, se dado, desenha o que abre a lista (ex.: uma régua) no mesmo
    bloco da 1ª Seção, que começa `lead_depth` abaixo dele; sem Seções, o
    `lead` sai sozinho num bloco de extensão `lead_depth`.
    """
    number = style.first_number
    pending_lead = lead
    for secao in secoes:
        titulo = (secao.titulo or "").strip()
        paragraphs = list(body(secao.corpo))
        if not titulo and not paragraphs:
            continue
        heading_text = None
        if titulo:
            heading_text = secao_heading(titulo, number)
            if number is not None:
                number += 1
        offset = lead_depth if pending_lead is not None else 0
        draw_lead = pending_lead

        def heading(y, heading_text=heading_text, offset=offset, draw_lead=draw_lead):
            if draw_lead is not None:
                draw_lead(y)
            if heading_text is not None:
                flow.p.text(style.heading_x, y + offset, heading_text,
                            flow.p.regular, style.heading_size, LABEL_GREY)

        body_offset = offset + (style.heading_to_body if heading_text is not None else 0)
        flow.section(gap, heading, body_offset, paragraphs, style.paragraph_gap,
                     empty_depth=offset)
        gap = style.secao_gap
        pending_lead = None
    if pending_lead is not None:
        flow.block(gap, lead_depth, pending_lead)


def render_pdf(document_title: str, fonts: Fonts, draw: Callable[[Page, int], int]) -> bytes:
    """Renderiza em duas passagens e devolve os bytes do PDF.

    `draw(page, total)` desenha o documento inteiro e devolve o número de
    páginas usadas. A primeira passagem só conta as páginas, para que o rodapé
    "Página X de Y" saia correto em todas na segunda.
    """
    # Fonte inicial = a do relatório, para o PDF não embutir a Helvetica padrão.
    def new_canvas(target):
        return canvas.Canvas(target, pagesize=A4, initialFontName=fonts[0])

    total = draw(Page(new_canvas(BytesIO()), fonts), 0)
    buffer = BytesIO()
    c = new_canvas(buffer)
    c.setTitle(document_title)
    draw(Page(c, fonts), total)
    c.save()
    return buffer.getvalue()


# --- Entrada: Cliente/User + Escritório → DTOs -------------------------------
def read_escritorio_logo(store: ObjectStore, escritorio: Escritorio) -> bytes | None:
    """Bytes do logo do Escritório no armazenamento de objetos (ADR-0013).

    None sem logo, com o objeto ausente ou com o storage fora do ar (registra
    um aviso): o relatório sai sem logo e o texto do timbre sobe.
    """
    if not escritorio.logo:
        return None
    try:
        stored = store.get(escritorio.logo)
    except StorageUnavailable:
        logger.warning(
            "logo %s fora do relatorio: armazenamento indisponivel", escritorio.logo,
        )
        return None
    return stored.data if stored is not None else None


def build_timbre(escritorio: Escritorio, logo: bytes | None) -> TimbreEscritorio:
    """Escritório + logotipo → timbre dos relatórios."""
    return TimbreEscritorio(
        nome=escritorio.nome_fantasia or "",
        endereco=escritorio.endereco or "",
        contato=format_office_contact(escritorio.telefone),
        logo=logo,
    )


def build_report_inputs(
    cliente: Cliente, escritorio: Escritorio, logo: bytes | None
) -> tuple[TimbreEscritorio, DadosCliente]:
    """Cliente + Escritório → DTOs formatados e decifrados para os layouts.

    Levanta `SensitiveDataError` se o CPF cifrado não puder ser decifrado.
    """
    timbre = build_timbre(escritorio, logo)
    declarante = DadosCliente(
        nome=cliente.nome_completo or "",
        estado_civil=format_estado_civil(cliente.estado_civil),
        profissao=cliente.profissao or "",
        endereco=format_endereco(cliente.endereco),
        cpf=format_cpf(decrypt_sensitive(cliente.cpf)),
        telefone=format_phone(cliente.telefone),
        observacoes=cliente.observacao or "",
    )
    return timbre, declarante


def build_advogado_emissor(user: User) -> DadosAdvogadoEmissor:
    """User → advogado emissor do Contrato (nome e OAB da assinatura).

    A OAB é texto puro hoje; se passar a ser cifrada, a decifração entra aqui.
    """
    return DadosAdvogadoEmissor(
        nome=user.nome or "",
        oab_uf=user.oab_uf or "",
        oab_numero=user.oab_numero or "",
    )


def build_secoes(secoes: Sequence[SecaoDocumento]) -> list[Secao]:
    """Seções do Escritório (já na ordem) → DTOs que o documento imprime."""
    return [Secao(secao.titulo, secao.corpo) for secao in secoes]


def build_contratado(escritorio: Escritorio) -> dict | None:
    """Escritório → corpo do CONTRATADO do Contrato, em texto formatado."""
    return escritorio.contratado


def build_objeto_contrato(processo: Processo, reclamado: Reclamado) -> DadosObjetoContrato:
    """Processo + Reclamado → objeto do Contrato por Cliente.

    Pessoa física: `nome` + CPF; pessoa jurídica: `razao` + CNPJ. Levanta
    `SensitiveDataError` se o documento cifrado do Reclamado não puder ser decifrado.
    """
    return DadosObjetoContrato(
        rito=format_rito(processo.id_rito),
        reclamado_nome=reclamado_display_name(reclamado),
        reclamado_documento=_reclamado_documento(reclamado),
        area=format_area(processo.id_area),
    )


def _reclamado_documento(reclamado: Reclamado) -> str:
    """CPF (pessoa física) ou CNPJ (jurídica) decifrado e formatado."""
    if reclamado.tipo == "pf":
        return format_cpf(decrypt_sensitive(reclamado.cpf))
    return format_cnpj(decrypt_sensitive(reclamado.cnpj))


class UnreadablePartyError(SensitiveDataError):
    """Documento cifrado que não decifra; `parte` diz de qual parte ele é."""

    def __init__(self, parte: Literal["reclamado", "cliente"]):
        super().__init__(parte)
        self.parte = parte


def build_processos_por_reclamado(
    reclamado: Reclamado | None,
    processos: Sequence[tuple[Processo, Cliente | None]],
    mostrar_valor_causa: bool,
) -> tuple[DadosReclamadoRelatorio, list[DadosProcessoReclamado]]:
    """Reclamado + [(Processo, Cliente)] → DTOs do relatório Processos por Reclamado.

    O valor da causa sai vazio quando `mostrar_valor_causa` é falso (assistente);
    sem Reclamado (ou Cliente), os campos dele saem vazios. Levanta
    `UnreadablePartyError` indicando qual documento não pôde ser decifrado.
    """
    try:
        dados_reclamado = DadosReclamadoRelatorio(
            nome=reclamado_display_name(reclamado),
            documento=_reclamado_documento(reclamado) if reclamado else "",
        )
    except SensitiveDataError as exc:
        raise UnreadablePartyError("reclamado") from exc

    itens = []
    for processo, cliente in processos:
        try:
            autor_cpf = format_cpf(decrypt_sensitive(cliente.cpf)) if cliente else ""
        except SensitiveDataError as exc:
            raise UnreadablePartyError("cliente") from exc
        area = format_area(processo.id_area)
        rito = format_rito(processo.id_rito)
        itens.append(DadosProcessoReclamado(
            numero=processo.numero_processo or "",
            rito_descricao=f"Ação sobre {area} - Rito {rito}",
            autor_nome=(cliente.nome_completo or "") if cliente else "",
            autor_cpf=autor_cpf,
            area=area,
            data_autuacao=format_data(processo.data_autua),
            valor_causa=format_valor_causa(processo.valor_causa) if mostrar_valor_causa else "",
            rito=rito,
            observacoes=processo.observacao or "",
        ))
    return dados_reclamado, itens


def build_relatorio_processo(
    processo: Processo, cliente: Cliente | None, reclamado: Reclamado | None,
    mostrar_valor_causa: bool,
) -> tuple[DadosReclamadoRelatorio, DadosProcessoReclamado]:
    """Um Processo (com Cliente e Reclamado, cada um opcional) → DTOs do Relatório do Processo.

    Mesmas regras de `build_processos_por_reclamado`, para um único Processo.
    """
    dados_reclamado, [dados_processo] = build_processos_por_reclamado(
        reclamado, [(processo, cliente)], mostrar_valor_causa,
    )
    return dados_reclamado, dados_processo
