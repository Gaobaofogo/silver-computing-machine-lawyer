"""Texto formatado: o corpo das Seções e o CONTRATADO (ADR-0014; glossário §6.1).

Documento TipTap/ProseMirror em JSON. Este módulo é o dono do formato de ponta
a ponta:

- `validate(corpo)` confere o documento contra a allowlist e o normaliza
  (sem conteúdo visível → None); fora da allowlist → `TextoFormatadoInvalido`
  com mensagem em português.
- `render(corpo, body_style)` → flowables do ReportLab, um por parágrafo (os itens
  de lista também), um por linha de tabela e um por quebra de página, para o
  `Flow` de cada layout poder levá-los a páginas de continuação, inclusive no
  meio de uma lista ou tabela.
- `from_plain_text(texto)` → um parágrafo justificado por linha não vazia.

Spec: `docs/specs/escritorio-secoes-dos-documentos.md`.
"""
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from itertools import count, repeat
from xml.sax.saxutils import escape

from reportlab.lib.colors import Color
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT, TA_RIGHT
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Flowable, Paragraph, Table, TableStyle


class TextoFormatadoInvalido(ValueError):
    """Corpo fora da allowlist do texto formatado; a mensagem (em português) nomeia o problema."""


# Listas: com marcadores e numeradas, aninhadas até `MAX_LIST_DEPTH` níveis.
_LISTS = frozenset({"bulletList", "orderedList"})
MAX_LIST_DEPTH = 3
# Allowlist: nó → nós filhos permitidos (None: nó folha).
# Tabelas: só no topo do documento (nunca em lista nem em outra tabela);
# células só com parágrafos e sem mesclagem (colspan = rowspan = 1).
# Quebra de página: só no topo do documento, sem atributos nem conteúdo.
_CHILDREN: dict[str, frozenset[str] | None] = {
    "doc": frozenset({"paragraph", *_LISTS, "table", "pageBreak"}),
    "paragraph": frozenset({"text", "hardBreak"}),
    "bulletList": frozenset({"listItem"}),
    "orderedList": frozenset({"listItem"}),
    "listItem": frozenset({"paragraph", *_LISTS}),
    "table": frozenset({"tableRow"}),
    "tableRow": frozenset({"tableCell"}),
    "tableCell": frozenset({"paragraph"}),
    "text": None,
    "hardBreak": None,
    "pageBreak": None,
}
# Alinhamento do parágrafo → alinhamento do ReportLab; sem alinhamento: justificado.
_ALIGNMENTS: dict[str | None, int] = {
    None: TA_JUSTIFY, "justify": TA_JUSTIFY, "left": TA_LEFT, "center": TA_CENTER, "right": TA_RIGHT,
}


def _positive_int(value) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and value >= 1


# Valores permitidos de um atributo: um conjunto fechado ou um predicado.
_Allowed = frozenset | Callable[[object], bool]
# Allowlist: nó → atributo → valores permitidos. O editor emite `type: null` na
# lista numerada (só há numeração arábica).
_ATTRS: dict[str, dict[str, _Allowed]] = {
    "paragraph": {"textAlign": frozenset(_ALIGNMENTS)},
    "orderedList": {"start": _positive_int, "type": frozenset({None})},
    # O editor emite `colwidth: null` (colunas sem largura própria: o PDF as divide igualmente).
    "tableCell": {"colspan": frozenset({1}), "rowspan": frozenset({1}), "colwidth": frozenset({None})},
}
# Tamanhos do texto (atributo `fontSize` da marca `textStyle`): token → pontos.
# "normal" (ou sem tamanho) é o tamanho do corpo do layout (`BodyStyle.font_size`).
# O editor espelha estes tokens (`apps/web/src/fields/textoFormatado.ts`).
TAMANHOS: dict[str, float | None] = {"pequeno": 8, "normal": None, "grande": 12, "titulo": 14}
# Paleta de cores do texto (atributo `color` da marca `textStyle`), em hex minúsculo.
# Sem cor é a cor "Padrão": a do corpo do layout (`BodyStyle.color`). O editor espelha
# estes valores (`apps/web/src/fields/textoFormatado.ts`).
CORES: dict[str, str] = {
    "preto": "#000000",
    "vermelho-escuro": "#8b0000",
    "azul-escuro": "#00008b",
    "verde-escuro": "#006400",
}
# Allowlist: marca → atributo → valores permitidos (marca sem atributos: {}).
# O realce é só amarelo: o editor emite a marca sem cor; a cor explícita só pode ser o amarelo.
HIGHLIGHT_YELLOW = "#ffff00"
_MARKS: dict[str, dict[str, frozenset]] = {
    "bold": {},
    "italic": {},
    "underline": {},
    "strike": {},
    "highlight": {"color": frozenset({None, HIGHLIGHT_YELLOW})},
    "textStyle": {"fontSize": frozenset({None, *TAMANHOS}), "color": frozenset({None, *CORES.values()})},
}


def _invalid(reason: str) -> TextoFormatadoInvalido:
    return TextoFormatadoInvalido(f"texto formatado inválido: {reason}")


def _allowed(value, allowed_values: _Allowed) -> bool:
    if callable(allowed_values):
        return allowed_values(value)
    # Valores não hasheáveis (lista, objeto) nunca estão na allowlist.
    return isinstance(value, (str, int, float, type(None))) and value in allowed_values


def _check_attrs(node: dict, type_: str, allowlist: dict[str, dict[str, _Allowed]] = _ATTRS) -> None:
    allowed = allowlist.get(type_, {})
    for name, value in (node.get("attrs") or {}).items():
        if name not in allowed or not _allowed(value, allowed[name]):
            raise _invalid(f"atributo {name!r} inválido em {type_!r}: {value!r}")


def _check_marks(node: dict) -> None:
    for mark in node.get("marks") or []:
        type_ = mark.get("type") if isinstance(mark, dict) else mark
        if type_ not in _MARKS:
            raise _invalid(f"marca {type_!r} não permitida")
        _check_attrs(mark, type_, _MARKS)


def _check_node(node, parent: str, list_depth: int = 0) -> None:
    type_ = node.get("type") if isinstance(node, dict) else None
    if type_ not in _CHILDREN:
        raise _invalid(f"nó {type_!r} não permitido")
    if type_ not in (_CHILDREN[parent] or ()):
        raise _invalid(f"nó {type_!r} não permitido em {parent!r}")
    if type_ in _LISTS:
        list_depth += 1
        if list_depth > MAX_LIST_DEPTH:
            raise _invalid(f"listas aninhadas em mais de {MAX_LIST_DEPTH} níveis")
    _check_attrs(node, type_)
    if type_ == "text":
        if not isinstance(node.get("text"), str) or not node["text"]:
            raise _invalid("texto vazio")
        _check_marks(node)
    elif node.get("marks"):
        raise _invalid(f"marcas não permitidas em {type_!r}")
    children = _content(node, type_)
    if children and _CHILDREN[type_] is None:
        raise _invalid(f"nó {type_!r} não pode ter conteúdo")
    if type_ in _TABLE_SHAPE:
        _TABLE_SHAPE[type_](children)
    for child in children:
        _check_node(child, type_, list_depth)


def _check_table(rows: list) -> None:
    if not rows:
        raise _invalid("tabela sem linhas")
    if len({len(row.get("content") or []) for row in rows if isinstance(row, dict)}) > 1:
        raise _invalid("linhas da tabela com números de células diferentes")


def _requires_content(reason: str) -> Callable[[list], None]:
    def check(children: list) -> None:
        if not children:
            raise _invalid(reason)
    return check


# Forma da tabela (retangular, sem partes vazias), conferida sobre os filhos do nó.
_TABLE_SHAPE: dict[str, Callable[[list], None]] = {
    "table": _check_table,
    "tableRow": _requires_content("linha da tabela sem células"),
    "tableCell": _requires_content("célula da tabela vazia"),
}


def _content(node: dict, type_: str) -> list:
    children = node.get("content")
    if children is None:
        return []
    if not isinstance(children, list):
        raise _invalid(f"conteúdo de {type_!r} deve ser uma lista")
    return children


# Nós que contam como conteúdo visível mesmo sem texto.
_VISIBLE_NODES: frozenset[str] = frozenset({"table", "pageBreak"})


def _has_visible_content(node: dict) -> bool:
    type_ = node["type"]
    if type_ == "text":
        return bool(node["text"].strip())
    return type_ in _VISIBLE_NODES or any(
        _has_visible_content(child) for child in node.get("content") or [])


def validate(corpo: dict | None) -> dict | None:
    """Confere `corpo` contra a allowlist; devolve-o normalizado (sem conteúdo visível → None)."""
    if corpo is None:
        return None
    if not isinstance(corpo, dict) or corpo.get("type") != "doc":
        raise _invalid("o corpo deve ser um documento ('doc')")
    _check_attrs(corpo, "doc")
    for child in _content(corpo, "doc"):
        _check_node(child, "doc")
    return corpo if _has_visible_content(corpo) else None


@dataclass(frozen=True)
class BodyStyle:
    """Estilo do corpo de um layout: o tamanho "Normal", a entrelinha, a cor padrão e a largura.

    `font_name` é a face regular da família registrada (Carlito ou o fallback de
    `ensure_fonts`); negrito e itálico saem da mesma família.
    """

    font_name: str
    font_size: float
    leading: float
    color: Color
    width: float


# Marca → (abertura, fechamento) no markup de Paragraph do ReportLab. Negrito e
# itálico (<b>/<i>) saem da família da face regular do BodyStyle (Carlito ou o
# fallback de `ensure_fonts`, ambas registradas com registerFontFamily).
_MARK_TAGS: dict[str, tuple[str, str]] = {
    "bold": ("<b>", "</b>"),
    "italic": ("<i>", "</i>"),
    "underline": ("<u>", "</u>"),
    "strike": ("<strike>", "</strike>"),
    "highlight": (f'<span backColor="{HIGHLIGHT_YELLOW}">', "</span>"),
}


def _font_size(mark: dict) -> float | None:
    """Pontos do tamanho da marca `textStyle`; None no tamanho do corpo."""
    return TAMANHOS.get((mark.get("attrs") or {}).get("fontSize"))


def _text_style_tags(mark: dict) -> tuple[str, str]:
    size, color = _font_size(mark), (mark.get("attrs") or {}).get("color")
    attributes = (f' size="{size}"' if size is not None else "") + (f' color="{color}"' if color else "")
    return (f"<font{attributes}>", "</font>") if attributes else ("", "")


def _mark_tags(mark: dict) -> tuple[str, str]:
    if mark["type"] == "textStyle":
        return _text_style_tags(mark)
    return _MARK_TAGS[mark["type"]]


def _inline_markup(node: dict) -> str:
    if node["type"] == "hardBreak":
        return "<br/>"
    markup = escape(node["text"])
    for mark in node.get("marks") or []:
        opening, closing = _mark_tags(mark)
        markup = f"{opening}{markup}{closing}"
    return markup


def _leading(node: dict, body_style: BodyStyle) -> float:
    """Entrelinha do parágrafo: a do layout, crescida na proporção do maior tamanho usado."""
    sizes = [size for child in node.get("content") or [] for mark in child.get("marks") or []
                if mark.get("type") == "textStyle" and (size := _font_size(mark)) is not None]
    largest = max(sizes, default=body_style.font_size)
    return max(body_style.leading, body_style.leading * largest / body_style.font_size)


# Recuo de cada nível de lista; o marcador fica no início do recuo do seu nível.
LIST_INDENT = 18
BULLET = "\u2022"


def _paragraph_flowable(node: dict, body_style: BodyStyle, *, level: int = 0,
                        marker: str | None = None) -> Paragraph:
    markup = "".join(_inline_markup(child) for child in node.get("content") or [])
    style = ParagraphStyle(
        "texto_formatado", fontName=body_style.font_name, fontSize=body_style.font_size,
        leading=_leading(node, body_style), textColor=body_style.color,
        alignment=_ALIGNMENTS[(node.get("attrs") or {}).get("textAlign")],
        leftIndent=level * LIST_INDENT, bulletIndent=max(level - 1, 0) * LIST_INDENT,
        bulletFontName=body_style.font_name, bulletFontSize=body_style.font_size, bulletColor=body_style.color,
    )
    return Paragraph(markup, style, bulletText=marker)


def _markers(list_node: dict) -> Iterator[str]:
    """Marcadores dos itens: "•" na lista com marcadores; "N." a partir de `start` na numerada."""
    if list_node["type"] == "bulletList":
        return repeat(BULLET)
    return (f"{number}." for number in count((list_node.get("attrs") or {}).get("start", 1)))


# Linha só com o marcador: um espaço não separável, que o ReportLab desenha com altura de linha.
_MARKER_ONLY_LINE = {"type": "paragraph", "content": [{"type": "text", "text": "\u00a0"}]}


def _list_flowables(list_node: dict, body_style: BodyStyle, level: int) -> list[Paragraph]:
    """Um parágrafo por parágrafo de cada item: o 1º com o marcador; sublistas um nível adentro.

    Item que começa por uma sublista ganha uma linha só com o seu marcador, para
    que a numeração do item continue visível.
    """
    flowables: list[Paragraph] = []
    for item, marker in zip(list_node.get("content") or [], _markers(list_node)):
        blocks = item.get("content") or []
        if blocks and blocks[0]["type"] in _LISTS:
            flowables.append(_paragraph_flowable(_MARKER_ONLY_LINE, body_style, level=level, marker=marker))
        for i, block in enumerate(blocks):
            if block["type"] in _LISTS:
                flowables += _list_flowables(block, body_style, level + 1)
            else:
                flowables.append(_paragraph_flowable(
                    block, body_style, level=level, marker=marker if i == 0 else None))
    return flowables


# Grade e respiro das células da tabela.
GRID_WIDTH = 0.5
CELL_PADDING = 3


class TableRow(Flowable):
    """Uma linha de tabela do texto formatado, desenhada como um bloco.

    A tabela vira uma `TableRow` por linha, todas na largura do corpo em
    colunas iguais, para que o `Flow` quebre a página só entre linhas (sem
    repetir cabeçalho). `continues_table` marca as linhas depois da 1ª: o `Flow`
    as cola na anterior, sem o espaço entre parágrafos.

    Uma linha mais alta que a página se divide dentro das células (`split`),
    em pedaços colados uns nos outros (`continues_table`).

    `style` imita o de um `Paragraph` (tamanho e entrelinha do corpo) para o
    `Flow` posicioná-la pela "primeira linha base" como posiciona um parágrafo.
    """

    def __init__(self, cells: list[list[Paragraph]], body_style: BodyStyle, *, continues_table: bool):
        width = body_style.width / len(cells)
        table = Table([cells], colWidths=[width] * len(cells), splitInRow=1, style=TableStyle([
            ("GRID", (0, 0), (-1, -1), GRID_WIDTH, body_style.color),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("TOPPADDING", (0, 0), (-1, -1), CELL_PADDING),
            ("BOTTOMPADDING", (0, 0), (-1, -1), CELL_PADDING),
            ("LEFTPADDING", (0, 0), (-1, -1), CELL_PADDING),
            ("RIGHTPADDING", (0, 0), (-1, -1), CELL_PADDING),
        ]))
        style = ParagraphStyle("tabela", fontName=body_style.font_name,
                               fontSize=body_style.font_size, leading=body_style.leading)
        self._init(cells, table, style, continues_table=continues_table)

    def _init(self, cells, table: Table, style: ParagraphStyle, *, continues_table: bool) -> None:
        super().__init__()
        self.cells = cells
        self.continues_table = continues_table
        self.style = style
        self._table = table

    def _piece(self, table: Table, *, continues_table: bool) -> "TableRow":
        piece = TableRow.__new__(TableRow)
        piece._init(self.cells, table, self.style, continues_table=continues_table)
        return piece

    def wrap(self, availWidth, availHeight):
        self.width, self.height = self._table.wrap(availWidth, availHeight)
        return self.width, self.height

    def split(self, availWidth, availHeight):
        """Divide a linha dentro das células para caber em `availHeight`; [] se não der."""
        tables = self._table.split(availWidth, availHeight)
        return [self._piece(table, continues_table=self.continues_table or i > 0)
                for i, table in enumerate(tables)]

    def draw(self):
        self._table.drawOn(self.canv, 0, 0)


class PageBreak(Flowable):
    """Quebra de página manual: não desenha nada; o `Flow` do layout fecha a
    página atual (rodapé e número) e segue o documento numa página de continuação.
    """

    def wrap(self, availWidth, availHeight):
        return 0, 0

    def draw(self):
        pass


# O que `render` devolve, e o contrato com o `Flow` dos layouts: `Paragraph` e
# `TableRow` têm `style` (tamanho e entrelinha para posicionar pela 1ª linha
# base); `TableRow.continues_table` cola a linha na anterior; `PageBreak` não
# desenha, fecha a página.
RenderedBlock = Paragraph | TableRow | PageBreak


def _table_flowables(table_node: dict, body_style: BodyStyle) -> list[TableRow]:
    return [
        TableRow([[_paragraph_flowable(p, body_style) for p in cell["content"]]
                       for cell in row["content"]], body_style, continues_table=i > 0)
        for i, row in enumerate(table_node["content"])
    ]


def render(corpo: dict | None, body_style: BodyStyle) -> list[RenderedBlock]:
    """Corpo (já validado) → flowables do ReportLab, um por parágrafo.

    Cada item de lista vira seu(s) próprio(s) parágrafo(s), recuado(s) pelo nível,
    e cada linha de tabela, uma `TableRow`, para que o `Flow` do layout
    possa quebrar a página entre dois itens ou duas linhas.
    """
    if corpo is None:
        return []
    flowables: list[RenderedBlock] = []
    for node in corpo.get("content") or []:
        if node["type"] in _LISTS:
            flowables += _list_flowables(node, body_style, level=1)
        elif node["type"] == "table":
            flowables += _table_flowables(node, body_style)
        elif node["type"] == "pageBreak":
            flowables.append(PageBreak())
        else:
            flowables.append(_paragraph_flowable(node, body_style))
    return flowables


def _text(text: str) -> dict:
    return {"type": "text", "text": text}


def _paragraph(*content: dict) -> dict:
    return {"type": "paragraph", "content": list(content)}


def from_plain_text(text: str | None) -> dict | None:
    """Texto simples → corpo: uma linha aparada por parágrafo, sem as linhas em branco.

    Mesma regra dos textos simples de antes (ADR-0014). Nulo ou só espaços → None.
    """
    lines = [line.strip() for line in (text or "").splitlines() if line.strip()]
    if not lines:
        return None
    return {"type": "doc", "content": [_paragraph(_text(line)) for line in lines]}
