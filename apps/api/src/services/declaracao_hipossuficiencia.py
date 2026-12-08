"""Layout da Declaração de Hipossuficiência — réplica do relatório do Access.

Layout de posição fixa (como um relatório em bandas do Access), A4 retrato.
Coordenadas em pontos medidas a partir do TOPO da página (spec
`docs/specs/declaracao-hipossuficiencia.md`, tabela de geometria) e convertidas
para o sistema do ReportLab apenas na hora de desenhar.

`generate_declaracao_hipossuficiencia` recebe dados já formatados e decifrados:
nunca vê o modelo ORM nem texto cifrado. `build_declaracao_inputs` é o único
ponto que converte Cliente + Escritório nesses DTOs.
"""
import logging
import os
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from io import BytesIO
from pathlib import Path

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

from apps.api.src.infra.database import decrypt_sensitive
from apps.api.src.models.cliente import Cliente
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.services.report import ensure_fonts
from apps.api.src.services.report_format import (
    format_cpf,
    format_endereco,
    format_estado_civil,
    format_office_contact,
    format_phone,
)

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class TimbreEscritorio:
    nome: str
    endereco: str
    contato: str
    logo: bytes | None = None


@dataclass(frozen=True)
class DadosDeclarante:
    nome: str
    estado_civil: str
    profissao: str
    endereco: str
    cpf: str
    telefone: str
    observacoes: str


TITLE = "DECLARAÇÃO DE HIPOSSUFICIÊNCIA"
DECLARATION_TEXT = (
    "Declaro para os fins de direito, que devido ao estado de hipossuficiência que me "
    "encontro, não tenho recursos financeiros para litigar ou peticionar em juízo, sem "
    "prejuízo próprio e/ou da família."
)
PLACE = "Mossoró - RN"

# --- Página e eixos ---------------------------------------------------------
_PAGE_W, _PAGE_H = A4
# As réguas do Access vão de 42,5 a 558,6 pt: o eixo de centralização fica em
# ≈ 300,5 pt, e não no meio exato da folha.
_LEFT_MARGIN, _RIGHT_MARGIN = 42.5, 558.6
_CENTER_X = (_LEFT_MARGIN + _RIGHT_MARGIN) / 2

# --- Cores e corpos medidos no PDF de referência (Calibri → Carlito) ---------
_LABEL_GREY = HexColor("#666666")  # timbre, título e rótulos da ficha
_VALUE_GREY = HexColor("#404040")  # valores, data, assinante, rodapé
_LETTERHEAD_NAME_SIZE = _TITLE_SIZE = 16
_LETTERHEAD_LINE_SIZE = _LABEL_SIZE = _DATE_SIZE = _SIGNER_SIZE = _FOOTER_SIZE = 9
_VALUE_SIZE = 10
_DECLARATION_SIZE = 9.7  # imagem de Calibri 10 reduzida a ≈ 97 % no Access
_DECLARATION_LEADING = 12
# Réguas: filetes pretos muito finos (aparecem cinza-claro na tela).
_LETTERHEAD_RULE_WIDTH = _SIGNATURE_RULE_WIDTH = 0.17
_THIN_RULE_WIDTH = 0.1

# --- Timbre (y = linha base; com logotipo) ----------------------------------
# Caixa do logotipo: centralizada no eixo do timbre, topo ≈ 22 pt, ≈ 100 × 62 pt.
_LOGO_TOP, _LOGO_MAX_W, _LOGO_MAX_H = 22, 100, 62
_LETTERHEAD_NAME_Y = 102.4
_LETTERHEAD_ADDRESS_Y = 116.7
_LETTERHEAD_CONTACT_Y = 127.6
_LETTERHEAD_RULE_Y = 134.2

_TITLE_Y = 197
_TITLE_LETTER_SEP = " "
_TITLE_WORD_SEP = "    "

# --- Ficha do autor ---------------------------------------------------------
_LEFT_COL = 50
_ESTADO_CIVIL_COL = 324
_PROFISSAO_COL = 417
_RIGHT_COL = 433  # CPF e Telefone (medido no PDF de referência)
_COLUMN_GAP = 5
_NOME_WIDTH = 270
_WIDE_WIDTH = 378
_RIGHT_COL_WIDTH = _RIGHT_MARGIN - _RIGHT_COL
_LABEL_ROWS_Y = (246.5, 278, 310.3)
_LABEL_TO_VALUE = 14.6
_VALUE_LEADING = 12.05
_VALUE_TO_NEXT_LABEL = 17

# --- Corpo após a ficha (distâncias entre linhas base) ----------------------
_DECLARATION_RIGHT = 555
_DECLARATION_WIDTH = _DECLARATION_RIGHT - _LEFT_COL
_AUTHOR_TO_RULE = 34.4  # última linha da ficha → régua 2
_RULE_TO_DECLARATION = 50  # régua 2 → 1ª linha da declaração
_DECLARATION_TO_DATE = 62.2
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


class _Page:
    """Canvas com y medido a partir do topo da página."""

    def __init__(self, c: canvas.Canvas, fonts: tuple[str, str, str]):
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
        t = self.c.beginText(x, _PAGE_H - y)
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

    def rule(self, x1, x2, y, width):
        self.c.setStrokeColor(black)
        self.c.setLineWidth(width)
        self.c.line(x1, _PAGE_H - y, x2, _PAGE_H - y)


# --- Fontes -----------------------------------------------------------------
# Carlito (OFL, métricas compatíveis com a Calibri do Access) vai junto com a API.
CARLITO_FONT_DIR = Path(__file__).resolve().parent.parent / "assets" / "fonts" / "carlito"
_CARLITO_FACES = ("Carlito-Regular", "Carlito-Bold", "Carlito-Italic", "Carlito-BoldItalic")


def _carlito_fonts() -> tuple[str, str, str] | None:
    """Registra a Carlito se os TTFs existirem; devolve (regular, negrito, itálico) ou None."""
    files = [CARLITO_FONT_DIR / f"{face}.ttf" for face in _CARLITO_FACES]
    if not all(f.is_file() for f in files):
        return None
    registered = set(getRegisteredFontNames())
    for face, file in zip(_CARLITO_FACES, files):
        if face not in registered:
            registerFont(TTFont(face, str(file)))
    regular, bold, italic, bold_italic = _CARLITO_FACES
    registerFontFamily("Carlito", normal=regular, bold=bold, italic=italic, boldItalic=bold_italic)
    return (regular, bold, italic)


def _fonts() -> tuple[str, str, str]:
    """Carlito primeiro; sem os TTFs, a cadeia DejaVu → Vera → Helvetica do report.py."""
    carlito = _carlito_fonts()
    if carlito:
        return carlito
    family = ensure_fonts()
    regular = tt2ps(family, 0, 0)
    registered = set(getRegisteredFontNames()) | set(standardFonts)

    def variant(bold, italic):
        name = tt2ps(family, bold, italic)
        return name if name in registered else regular

    return (regular, variant(1, 0), variant(0, 1))


# --- Blocos do documento ----------------------------------------------------
def _logo(p: _Page, logo: bytes | None) -> bool:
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
    x = _CENTER_X - w / 2
    y_bottom = _LOGO_TOP + (_LOGO_MAX_H - h) / 2 + h
    p.c.drawImage(image, x, _PAGE_H - y_bottom, w, h, mask="auto")
    return True


def _letterhead(p: _Page, timbre: TimbreEscritorio) -> None:
    # Sem logotipo, o texto do timbre sobe para o espaço da caixa.
    dy = 0 if _logo(p, timbre.logo) else -_LOGO_MAX_H
    p.text(_CENTER_X, _LETTERHEAD_NAME_Y + dy, f"Setor Jurídico - {timbre.nome}",
           p.bold, _LETTERHEAD_NAME_SIZE, _LABEL_GREY, "center")
    p.text(_CENTER_X, _LETTERHEAD_ADDRESS_Y + dy, timbre.endereco,
           p.regular, _LETTERHEAD_LINE_SIZE, _LABEL_GREY, "center")
    p.text(_CENTER_X, _LETTERHEAD_CONTACT_Y + dy, timbre.contato,
           p.regular, _LETTERHEAD_LINE_SIZE, _LABEL_GREY, "center")
    p.rule(_LEFT_MARGIN, _RIGHT_MARGIN, _LETTERHEAD_RULE_Y + dy, _LETTERHEAD_RULE_WIDTH)


def _title(p: _Page) -> None:
    # Como no Access: um espaço entre letras e quatro entre palavras.
    spaced = _TITLE_WORD_SEP.join(_TITLE_LETTER_SEP.join(word) for word in TITLE.split())
    p.text(_CENTER_X, _TITLE_Y, spaced, p.bold, _TITLE_SIZE, _LABEL_GREY, "center")


def _field(p: _Page, x, label_y, width, label, value) -> float:
    """Rótulo + valor (quebrado em `width`); devolve a última linha base usada."""
    p.text(x, label_y, label, p.regular, _LABEL_SIZE, _LABEL_GREY)
    return p.paragraph(
        x, label_y + _LABEL_TO_VALUE, width, value,
        p.bold, _VALUE_SIZE, _VALUE_LEADING, _VALUE_GREY,
    )


def _author_block(p: _Page, d: DadosDeclarante) -> float:
    """Desenha a ficha do autor; devolve a última linha base usada."""
    rows = [
        [(_LEFT_COL, _NOME_WIDTH, "Informações do Autor", d.nome),
         (_ESTADO_CIVIL_COL, _PROFISSAO_COL - _ESTADO_CIVIL_COL - _COLUMN_GAP, "Estado Civil", d.estado_civil),
         (_PROFISSAO_COL, _RIGHT_MARGIN - _PROFISSAO_COL, "Profissão", d.profissao)],
        [(_LEFT_COL, _WIDE_WIDTH, "Endereço", d.endereco),
         (_RIGHT_COL, _RIGHT_COL_WIDTH, "CPF", d.cpf)],
        [(_LEFT_COL, _WIDE_WIDTH, "Observações", d.observacoes),
         (_RIGHT_COL, _RIGHT_COL_WIDTH, "Telefone", d.telefone)],
    ]
    last = 0.0
    for nominal_y, fields in zip(_LABEL_ROWS_Y, rows):
        y = max(nominal_y, last + _VALUE_TO_NEXT_LABEL) if last else nominal_y
        last = max(_field(p, x, y, w, label, value) for x, w, label, value in fields)
    return last


def _footer(p: _Page, page: int, total: int) -> None:
    p.rule(_LEFT_MARGIN, _RIGHT_MARGIN, _FOOTER_RULE_Y, _THIN_RULE_WIDTH)
    p.text(_PAGE_NUMBER_RIGHT, _PAGE_NUMBER_Y, f"Página {page} de {total}",
           p.regular, _FOOTER_SIZE, _VALUE_GREY, "right")


# Paginação: o conteúdo após a ficha flui em blocos indivisíveis. Um bloco que
# não cabe acima do rodapé vai para uma nova página que repete o título (sem
# timbre), como o cabeçalho de página do Access.
class _Flow:
    """Posiciona blocos em sequência, quebrando página quando não cabem."""

    def __init__(self, p: _Page, y: float, total: int):
        self.p = p
        self.y = y
        self.total = total
        self.page = 1

    def close_page(self) -> None:
        _footer(self.p, self.page, self.total)
        self.p.c.showPage()

    def block(self, gap: float, height: float, draw: Callable[[float], object]) -> None:
        """Desenha um bloco `gap` abaixo do anterior; `height` é sua extensão
        abaixo da linha base inicial. Nunca divide o bloco entre páginas."""
        y = self.y + gap
        if y + height > _CONTENT_LIMIT_Y:
            self.close_page()
            self.page += 1
            _title(self.p)
            y = _CONTINUATION_TOP_Y
        draw(y)
        self.y = y + height


def _draw(c, fonts, timbre, declarante, generated_at, total) -> int:
    """Desenha o documento inteiro; devolve o número de páginas usadas."""
    p = _Page(c, fonts)

    _letterhead(p, timbre)
    _title(p)
    flow = _Flow(p, _author_block(p, declarante), total)

    # Régua 2 + declaração formam um só bloco: a régua nunca fica sozinha no
    # fim de uma página enquanto o texto vai para a seguinte.
    declaration_lines = len(simpleSplit(DECLARATION_TEXT, p.regular, _DECLARATION_SIZE, _DECLARATION_WIDTH))

    def rule_and_declaration(y):
        p.rule(_LEFT_MARGIN, _RIGHT_MARGIN, y, _THIN_RULE_WIDTH)
        p.paragraph(_LEFT_COL, y + _RULE_TO_DECLARATION, _DECLARATION_WIDTH, DECLARATION_TEXT,
                    p.regular, _DECLARATION_SIZE, _DECLARATION_LEADING)

    flow.block(
        _AUTHOR_TO_RULE,
        _RULE_TO_DECLARATION + (declaration_lines - 1) * _DECLARATION_LEADING,
        rule_and_declaration,
    )

    date_line = f"{PLACE}, {generated_at.strftime(_DATE_FORMAT)}"
    flow.block(_DECLARATION_TO_DATE, 0,
               lambda y: p.text(_CENTER_X, y, date_line, p.regular, _DATE_SIZE, _VALUE_GREY, "center"))

    def signature(y):
        p.rule(_SIGNATURE_LINE_LEFT, _SIGNATURE_LINE_RIGHT, y, _SIGNATURE_RULE_WIDTH)
        p.text(_CENTER_X, y + _SIGNATURE_TO_NAME, declarante.nome,
               p.italic, _SIGNER_SIZE, _VALUE_GREY, "center")

    flow.block(_DATE_TO_SIGNATURE, _SIGNATURE_TO_NAME, signature)

    flow.close_page()
    return flow.page


def generate_declaracao_hipossuficiencia(
    timbre: TimbreEscritorio, declarante: DadosDeclarante, generated_at: datetime
) -> bytes:
    """Timbre + declarante + data/hora (com fuso) → bytes do PDF.

    Duas passagens: a primeira só conta as páginas, para que o rodapé
    "Página X de Y" saia correto em todas na segunda.
    """
    fonts = _fonts()

    # Fonte inicial = a do relatório, para o PDF não embutir a Helvetica padrão.
    def new_canvas(target):
        return canvas.Canvas(target, pagesize=A4, initialFontName=fonts[0])

    total = _draw(new_canvas(BytesIO()), fonts, timbre, declarante, generated_at, 0)
    buffer = BytesIO()
    c = new_canvas(buffer)
    c.setTitle(TITLE.title())
    _draw(c, fonts, timbre, declarante, generated_at, total)
    c.save()
    return buffer.getvalue()


# --- Entrada: Cliente + Escritório → DTOs ------------------------------------
def read_report_logo() -> bytes | None:
    """Bytes do logotipo em REPORT_LOGO_PATH; None se não configurado ou ilegível."""
    path = os.getenv("REPORT_LOGO_PATH")
    if not path:
        return None
    try:
        with open(path, "rb") as f:
            return f.read()
    except OSError as exc:
        logger.warning(
            "REPORT_LOGO_PATH configurado, mas o arquivo não pôde ser lido (%s): %s",
            type(exc).__name__, path,
        )
        return None


def build_declaracao_inputs(
    cliente: Cliente, escritorio: Escritorio, logo: bytes | None
) -> tuple[TimbreEscritorio, DadosDeclarante]:
    """Cliente + Escritório → DTOs formatados e decifrados para o layout.

    Levanta `SensitiveDataError` se o CPF cifrado não puder ser decifrado.
    """
    timbre = TimbreEscritorio(
        nome=escritorio.nome_fantasia or "",
        endereco=escritorio.endereco or "",
        contato=format_office_contact(escritorio.telefone),
        logo=logo,
    )
    declarante = DadosDeclarante(
        nome=cliente.nome_completo or "",
        estado_civil=format_estado_civil(cliente.estado_civil),
        profissao=cliente.profissao or "",
        endereco=format_endereco(cliente.endereco),
        cpf=format_cpf(decrypt_sensitive(cliente.cpf)),
        telefone=format_phone(cliente.telefone),
        observacoes=cliente.observacao or "",
    )
    return timbre, declarante
