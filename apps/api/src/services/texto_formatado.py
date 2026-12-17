"""Texto formatado: o corpo das Seções e o CONTRATADO (ADR-0014; glossário §6.1).

Documento TipTap/ProseMirror em JSON. Este módulo é o dono do formato de ponta
a ponta:

- `validate(corpo)` confere o documento contra a allowlist e o normaliza
  (sem conteúdo visível → None); fora da allowlist → `TextoFormatadoInvalido`
  com mensagem em português.
- `render(corpo, estilo)` → flowables do ReportLab, um por bloco de topo, para
  o `Flow` de cada layout poder levá-los a páginas de continuação.
- `from_plain_text(texto)` → um parágrafo justificado por linha não vazia.

Spec: `docs/specs/escritorio-secoes-dos-documentos.md`.
"""
from dataclasses import dataclass
from xml.sax.saxutils import escape

from reportlab.lib.colors import Color
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT, TA_RIGHT
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Flowable, Paragraph


class TextoFormatadoInvalido(ValueError):
    """Corpo fora da allowlist do texto formatado; a mensagem (em português) nomeia o problema."""


# Allowlist: nó → nós filhos permitidos (None: nó folha).
_CHILDREN: dict[str, frozenset[str] | None] = {
    "doc": frozenset({"paragraph"}),
    "paragraph": frozenset({"text", "hardBreak"}),
    "text": None,
    "hardBreak": None,
}
# Alinhamento do parágrafo → alinhamento do ReportLab; sem alinhamento: justificado.
_ALINHAMENTOS: dict[str | None, int] = {
    None: TA_JUSTIFY, "justify": TA_JUSTIFY, "left": TA_LEFT, "center": TA_CENTER, "right": TA_RIGHT,
}
# Allowlist: nó → atributo → valores permitidos.
_ATTRS: dict[str, dict[str, frozenset]] = {
    "paragraph": {"textAlign": frozenset(_ALINHAMENTOS)},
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


def _check_attrs(node: dict, type_: str, allowlist: dict[str, dict[str, frozenset]] = _ATTRS) -> None:
    allowed = allowlist.get(type_, {})
    for name, value in (node.get("attrs") or {}).items():
        # Valores não hasheáveis (lista, objeto) nunca estão na allowlist.
        if name not in allowed or not isinstance(value, (str, int, float, type(None))) \
                or value not in allowed[name]:
            raise _invalid(f"atributo {name!r} inválido em {type_!r}: {value!r}")


def _check_marks(node: dict) -> None:
    for mark in node.get("marks") or []:
        type_ = mark.get("type") if isinstance(mark, dict) else mark
        if type_ not in _MARKS:
            raise _invalid(f"marca {type_!r} não permitida")
        _check_attrs(mark, type_, _MARKS)


def _check_node(node, parent: str) -> None:
    type_ = node.get("type") if isinstance(node, dict) else None
    if type_ not in _CHILDREN:
        raise _invalid(f"nó {type_!r} não permitido")
    if type_ not in (_CHILDREN[parent] or ()):
        raise _invalid(f"nó {type_!r} não permitido em {parent!r}")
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
    for child in children:
        _check_node(child, type_)


def _content(node: dict, type_: str) -> list:
    children = node.get("content")
    if children is None:
        return []
    if not isinstance(children, list):
        raise _invalid(f"conteúdo de {type_!r} deve ser uma lista")
    return children


# Nós que contam como conteúdo visível mesmo sem texto (tabela, quebra de página)
# entram aqui nas próximas fatias da allowlist.
_VISIBLE_NODES: frozenset[str] = frozenset()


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


def _paragraph_flowable(node: dict, estilo: Estilo) -> Paragraph:
    markup = "".join(_inline_markup(child) for child in node.get("content") or [])
    style = ParagraphStyle(
        "texto_formatado", fontName=estilo.font_name, fontSize=estilo.font_size,
        leading=_entrelinha(node, estilo), textColor=estilo.color,
        alignment=_ALINHAMENTOS[(node.get("attrs") or {}).get("textAlign")],
    )
    return Paragraph(markup, style)


def render(corpo: dict | None, estilo: Estilo) -> list[Flowable]:
    """Corpo (já validado) → flowables do ReportLab, um por bloco de topo."""
    if corpo is None:
        return []
    return [_paragraph_flowable(node, estilo) for node in corpo.get("content") or []]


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
