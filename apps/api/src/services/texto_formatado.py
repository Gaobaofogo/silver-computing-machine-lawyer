"""Texto formatado: o corpo das Seções e o CONTRATADO (ADR-0014; glossário §6.1).

Documento TipTap/ProseMirror em JSON. Este módulo é o dono do formato de ponta
a ponta:

- `validate(corpo)` confere o documento contra a allowlist e o normaliza
  (sem conteúdo visível → None); fora da allowlist → `TextoFormatadoInvalido`
  com mensagem em português.
- `render(corpo, estilo)` → flowables do ReportLab, um por parágrafo (os itens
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


# Listas: com marcadores e numeradas, aninhadas até `MAX_NIVEIS_DE_LISTA` níveis.
_LISTS = frozenset({"bulletList", "orderedList"})
MAX_NIVEIS_DE_LISTA = 3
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
_ALINHAMENTOS: dict[str | None, int] = {
    None: TA_JUSTIFY, "justify": TA_JUSTIFY, "left": TA_LEFT, "center": TA_CENTER, "right": TA_RIGHT,
}


def _inteiro_positivo(valor) -> bool:
    return isinstance(valor, int) and not isinstance(valor, bool) and valor >= 1


# Valores permitidos de um atributo: um conjunto fechado ou um predicado.
_Permitidos = frozenset | Callable[[object], bool]
# Allowlist: nó → atributo → valores permitidos. O editor emite `type: null` na
# lista numerada (só há numeração arábica).
_ATTRS: dict[str, dict[str, _Permitidos]] = {
    "paragraph": {"textAlign": frozenset(_ALINHAMENTOS)},
    "orderedList": {"start": _inteiro_positivo, "type": frozenset({None})},
    # O editor emite `colwidth: null` (colunas sem largura própria: o PDF as divide igualmente).
    "tableCell": {"colspan": frozenset({1}), "rowspan": frozenset({1}), "colwidth": frozenset({None})},
}
# Tamanhos do texto (atributo `fontSize` da marca `textStyle`): token → pontos.
# "normal" (ou sem tamanho) é o tamanho do corpo do layout (`Estilo.font_size`).
# O editor espelha estes tokens (`apps/web/src/fields/textoFormatado.ts`).
TAMANHOS: dict[str, float | None] = {"pequeno": 8, "normal": None, "grande": 12, "titulo": 14}
# Paleta de cores do texto (atributo `color` da marca `textStyle`), em hex minúsculo.
# Sem cor é a cor "Padrão": a do corpo do layout (`Estilo.color`). O editor espelha
# estes valores (`apps/web/src/fields/textoFormatado.ts`).
CORES: dict[str, str] = {
    "preto": "#000000",
    "vermelho-escuro": "#8b0000",
    "azul-escuro": "#00008b",
    "verde-escuro": "#006400",
}
# Allowlist: marca → atributo → valores permitidos (marca sem atributos: {}).
# O realce é só amarelo: o editor emite a marca sem cor; a cor explícita só pode ser o amarelo.
REALCE_AMARELO = "#ffff00"
_MARKS: dict[str, dict[str, frozenset]] = {
    "bold": {},
    "italic": {},
    "underline": {},
    "strike": {},
    "highlight": {"color": frozenset({None, REALCE_AMARELO})},
    "textStyle": {"fontSize": frozenset({None, *TAMANHOS}), "color": frozenset({None, *CORES.values()})},
}


def _invalid(motivo: str) -> TextoFormatadoInvalido:
    return TextoFormatadoInvalido(f"texto formatado inválido: {motivo}")


def _allowed(value, permitidos: _Permitidos) -> bool:
    if callable(permitidos):
        return permitidos(value)
    # Valores não hasheáveis (lista, objeto) nunca estão na allowlist.
    return isinstance(value, (str, int, float, type(None))) and value in permitidos


def _check_attrs(node: dict, type_: str, allowlist: dict[str, dict[str, _Permitidos]] = _ATTRS) -> None:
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
        if list_depth > MAX_NIVEIS_DE_LISTA:
            raise _invalid(f"listas aninhadas em mais de {MAX_NIVEIS_DE_LISTA} níveis")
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
    if type_ in _FORMA_DA_TABELA:
        _FORMA_DA_TABELA[type_](children)
    for child in children:
        _check_node(child, type_, list_depth)


def _check_tabela(linhas: list) -> None:
    if not linhas:
        raise _invalid("tabela sem linhas")
    if len({len(linha.get("content") or []) for linha in linhas if isinstance(linha, dict)}) > 1:
        raise _invalid("linhas da tabela com números de células diferentes")


def _exige_conteudo(motivo: str) -> Callable[[list], None]:
    def check(children: list) -> None:
        if not children:
            raise _invalid(motivo)
    return check


# Forma da tabela (retangular, sem partes vazias), conferida sobre os filhos do nó.
_FORMA_DA_TABELA: dict[str, Callable[[list], None]] = {
    "table": _check_tabela,
    "tableRow": _exige_conteudo("linha da tabela sem células"),
    "tableCell": _exige_conteudo("célula da tabela vazia"),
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
class Estilo:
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
# itálico (<b>/<i>) saem da família da face regular do Estilo (Carlito ou o
# fallback de `ensure_fonts`, ambas registradas com registerFontFamily).
_MARK_TAGS: dict[str, tuple[str, str]] = {
    "bold": ("<b>", "</b>"),
    "italic": ("<i>", "</i>"),
    "underline": ("<u>", "</u>"),
    "strike": ("<strike>", "</strike>"),
    "highlight": (f'<span backColor="{REALCE_AMARELO}">', "</span>"),
}


def _tamanho(mark: dict) -> float | None:
    """Pontos do tamanho da marca `textStyle`; None no tamanho do corpo."""
    return TAMANHOS.get((mark.get("attrs") or {}).get("fontSize"))


def _text_style_tags(mark: dict) -> tuple[str, str]:
    tamanho, cor = _tamanho(mark), (mark.get("attrs") or {}).get("color")
    atributos = (f' size="{tamanho}"' if tamanho is not None else "") + (f' color="{cor}"' if cor else "")
    return (f"<font{atributos}>", "</font>") if atributos else ("", "")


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


def _entrelinha(node: dict, estilo: Estilo) -> float:
    """Entrelinha do parágrafo: a do layout, crescida na proporção do maior tamanho usado."""
    tamanhos = [tamanho for child in node.get("content") or [] for mark in child.get("marks") or []
                if mark.get("type") == "textStyle" and (tamanho := _tamanho(mark)) is not None]
    maior = max(tamanhos, default=estilo.font_size)
    return max(estilo.leading, estilo.leading * maior / estilo.font_size)


# Recuo de cada nível de lista; o marcador fica no início do recuo do seu nível.
RECUO_DA_LISTA = 18
MARCADOR = "\u2022"


def _paragraph_flowable(node: dict, estilo: Estilo, *, level: int = 0,
                        marker: str | None = None) -> Paragraph:
    markup = "".join(_inline_markup(child) for child in node.get("content") or [])
    style = ParagraphStyle(
        "texto_formatado", fontName=estilo.font_name, fontSize=estilo.font_size,
        leading=_entrelinha(node, estilo), textColor=estilo.color,
        alignment=_ALINHAMENTOS[(node.get("attrs") or {}).get("textAlign")],
        leftIndent=level * RECUO_DA_LISTA, bulletIndent=max(level - 1, 0) * RECUO_DA_LISTA,
        bulletFontName=estilo.font_name, bulletFontSize=estilo.font_size, bulletColor=estilo.color,
    )
    return Paragraph(markup, style, bulletText=marker)


def _markers(lista: dict) -> Iterator[str]:
    """Marcadores dos itens: "•" na lista com marcadores; "N." a partir de `start` na numerada."""
    if lista["type"] == "bulletList":
        return repeat(MARCADOR)
    return (f"{numero}." for numero in count((lista.get("attrs") or {}).get("start", 1)))


# Linha só com o marcador: um espaço não separável, que o ReportLab desenha com altura de linha.
_MARKER_ONLY_LINE = {"type": "paragraph", "content": [{"type": "text", "text": "\u00a0"}]}


def _list_flowables(lista: dict, estilo: Estilo, level: int) -> list[Flowable]:
    """Um parágrafo por parágrafo de cada item: o 1º com o marcador; sublistas um nível adentro.

    Item que começa por uma sublista ganha uma linha só com o seu marcador, para
    que a numeração do item continue visível.
    """
    flowables: list[Flowable] = []
    for item, marker in zip(lista.get("content") or [], _markers(lista)):
        blocks = item.get("content") or []
        if blocks and blocks[0]["type"] in _LISTS:
            flowables.append(_paragraph_flowable(_MARKER_ONLY_LINE, estilo, level=level, marker=marker))
        for i, block in enumerate(blocks):
            if block["type"] in _LISTS:
                flowables += _list_flowables(block, estilo, level + 1)
            else:
                flowables.append(_paragraph_flowable(
                    block, estilo, level=level, marker=marker if i == 0 else None))
    return flowables


# Grade e respiro das células da tabela.
ESPESSURA_DA_GRADE = 0.5
RESPIRO_DA_CELULA = 3


class LinhaDaTabela(Flowable):
    """Uma linha de tabela do texto formatado, desenhada como um bloco.

    A tabela vira uma `LinhaDaTabela` por linha, todas na largura do corpo em
    colunas iguais, para que o `Flow` quebre a página só entre linhas (sem
    repetir cabeçalho). `continua_tabela` marca as linhas depois da 1ª: o `Flow`
    as cola na anterior, sem o espaço entre parágrafos.

    Uma linha mais alta que a página se divide dentro das células (`split`),
    em pedaços colados uns nos outros (`continua_tabela`).

    `style` imita o de um `Paragraph` (tamanho e entrelinha do corpo) para o
    `Flow` posicioná-la pela "primeira linha base" como posiciona um parágrafo.
    """

    def __init__(self, celulas: list[list[Paragraph]], estilo: Estilo, *, continua_tabela: bool):
        largura = estilo.width / len(celulas)
        table = Table([celulas], colWidths=[largura] * len(celulas), splitInRow=1, style=TableStyle([
            ("GRID", (0, 0), (-1, -1), ESPESSURA_DA_GRADE, estilo.color),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("TOPPADDING", (0, 0), (-1, -1), RESPIRO_DA_CELULA),
            ("BOTTOMPADDING", (0, 0), (-1, -1), RESPIRO_DA_CELULA),
            ("LEFTPADDING", (0, 0), (-1, -1), RESPIRO_DA_CELULA),
            ("RIGHTPADDING", (0, 0), (-1, -1), RESPIRO_DA_CELULA),
        ]))
        style = ParagraphStyle("tabela", fontName=estilo.font_name,
                               fontSize=estilo.font_size, leading=estilo.leading)
        self._init(celulas, table, style, continua_tabela=continua_tabela)

    def _init(self, celulas, table: Table, style: ParagraphStyle, *, continua_tabela: bool) -> None:
        super().__init__()
        self.celulas = celulas
        self.continua_tabela = continua_tabela
        self.style = style
        self._table = table

    def _piece(self, table: Table, *, continua_tabela: bool) -> "LinhaDaTabela":
        piece = LinhaDaTabela.__new__(LinhaDaTabela)
        piece._init(self.celulas, table, self.style, continua_tabela=continua_tabela)
        return piece

    def wrap(self, availWidth, availHeight):
        self.width, self.height = self._table.wrap(availWidth, availHeight)
        return self.width, self.height

    def split(self, availWidth, availHeight):
        """Divide a linha dentro das células para caber em `availHeight`; [] se não der."""
        tables = self._table.split(availWidth, availHeight)
        return [self._piece(table, continua_tabela=self.continua_tabela or i > 0)
                for i, table in enumerate(tables)]

    def draw(self):
        self._table.drawOn(self.canv, 0, 0)


class QuebraDePagina(Flowable):
    """Quebra de página manual: não desenha nada; o `Flow` do layout fecha a
    página atual (rodapé e número) e segue o documento numa página de continuação.

    `quebra_pagina` é a marca que o `Flow` reconhece.
    """

    quebra_pagina = True

    def wrap(self, availWidth, availHeight):
        return 0, 0

    def draw(self):
        pass


def _table_flowables(tabela: dict, estilo: Estilo) -> list[Flowable]:
    return [
        LinhaDaTabela([[_paragraph_flowable(p, estilo) for p in celula["content"]]
                       for celula in linha["content"]], estilo, continua_tabela=i > 0)
        for i, linha in enumerate(tabela["content"])
    ]


def render(corpo: dict | None, estilo: Estilo) -> list[Flowable]:
    """Corpo (já validado) → flowables do ReportLab, um por parágrafo.

    Cada item de lista vira seu(s) próprio(s) parágrafo(s), recuado(s) pelo nível,
    e cada linha de tabela, uma `LinhaDaTabela`, para que o `Flow` do layout
    possa quebrar a página entre dois itens ou duas linhas.
    """
    if corpo is None:
        return []
    flowables: list[Flowable] = []
    for node in corpo.get("content") or []:
        if node["type"] in _LISTS:
            flowables += _list_flowables(node, estilo, level=1)
        elif node["type"] == "table":
            flowables += _table_flowables(node, estilo)
        elif node["type"] == "pageBreak":
            flowables.append(QuebraDePagina())
        else:
            flowables.append(_paragraph_flowable(node, estilo))
    return flowables


def _text(texto: str) -> dict:
    return {"type": "text", "text": texto}


def _paragraph(*content: dict) -> dict:
    return {"type": "paragraph", "content": list(content)}


def from_plain_text(texto: str | None) -> dict | None:
    """Texto simples → corpo: uma linha aparada por parágrafo, sem as linhas em branco.

    Mesma regra dos textos simples de antes (ADR-0014). Nulo ou só espaços → None.
    """
    linhas = [linha.strip() for linha in (texto or "").splitlines() if linha.strip()]
    if not linhas:
        return None
    return {"type": "doc", "content": [_paragraph(_text(linha)) for linha in linhas]}
