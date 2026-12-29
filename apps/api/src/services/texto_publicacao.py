"""Texto limpo do teor de uma Publicação.

Cada tribunal manda o teor de um jeito: HTML, texto puro ou uma mistura. `texto_limpo`
devolve só texto: sem tags, sem scripts e estilos, entidades decodificadas, parágrafos
e quebras de linha mantidos, espaços repetidos reduzidos a um e células de tabela
separadas por " | ". O resultado é para ser mostrado como texto, nunca como HTML.
"""
from html.parser import HTMLParser
import re

_TAGS = (
    "a abbr acronym address area article aside audio b base basefont bdi bdo big blink blockquote "
    "body br button canvas caption center cite code col colgroup data datalist dd del details dfn "
    "dialog dir div dl dt em embed fieldset figcaption figure font footer form frame frameset h1 h2 "
    "h3 h4 h5 h6 head header hr html i iframe img input ins kbd label legend li link main map mark "
    "marquee menu meta meter nav nobr noframes noscript object ol optgroup option output p param "
    "picture pre progress q s samp script section select small source span strike strong style sub "
    "summary sup svg table tbody td template textarea tfoot th thead time title tr track tt u ul "
    "var video wbr xml"
).split()
# "<" que não abre uma tag conhecida, ou cuja tag não fecha antes do próximo "<", é
# texto: "valor <100", "<fulano@exemplo.com>", "se a<b então...". Sem isso o parser
# engoliria o que vem depois. "<o:p>" é marcação do Word.
_MENOR_QUE_LITERAL = re.compile(
    rf"<(?!/?(?:{'|'.join(_TAGS)})(?=[\s/>])[^<]*>|/?[a-z][a-z0-9]*:[a-z][^<]*>|!--|!doctype|!\[|\?xml)",
    re.IGNORECASE)

_PARAGRAFO = {"p", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "table", "ul", "ol", "hr"}
_LINHA = {"div", "tr", "li", "section", "article", "header", "footer", "pre", "dt", "dd",
          "caption", "center", "address", "title"}
_DESCARTADAS = {"script", "style"}
# Só com alguma destas as quebras de linha do código-fonte deixam de valer como quebras.
_TEM_LAYOUT = re.compile(rf"<(?:br|{'|'.join(sorted(_PARAGRAFO | _LINHA))})(?=[\s/>])", re.IGNORECASE)


class _Extrator(HTMLParser):
    def __init__(self, tem_layout: bool):
        super().__init__(convert_charrefs=True)
        self.partes: list[str] = []
        self._tem_layout = tem_layout
        self._descartando = False
        self._quebras = 0
        self._linha_com_celula = False
        self._nova_celula = False

    def handle_starttag(self, tag, attrs):
        if tag in _DESCARTADAS:
            self._descartando = True
        elif tag == "br":
            self._quebras += 1
        elif tag in ("td", "th"):
            self._nova_celula = self._linha_com_celula
        else:
            self._quebra_bloco(tag)

    def handle_endtag(self, tag):
        if tag in _DESCARTADAS:
            self._descartando = False
        else:
            self._quebra_bloco(tag)

    def _quebra_bloco(self, tag):
        if tag == "tr":
            self._linha_com_celula = self._nova_celula = False
        if tag in _PARAGRAFO:
            self._quebras = max(self._quebras, 2)
        elif tag in _LINHA:
            self._quebras = max(self._quebras, 1)

    def handle_data(self, data):
        if self._descartando:
            return
        if self._tem_layout:
            data = re.sub(r"\s+", " ", data)
        if not data.strip():
            self.partes.append(data)
            return
        if self._quebras:
            self.partes.append("\n" * self._quebras)
        elif self._nova_celula:
            self.partes.append(" | ")
        self._quebras = 0
        self._nova_celula = False
        self._linha_com_celula = True
        self.partes.append(data)


def texto_limpo(original: str) -> str:
    original = original.replace("\r\n", "\n").replace("\r", "\n")
    extrator = _Extrator(tem_layout=_TEM_LAYOUT.search(original) is not None)
    extrator.feed(_MENOR_QUE_LITERAL.sub("&lt;", original))
    extrator.close()
    texto = re.sub(r"[^\S\n]+", " ", "".join(extrator.partes))
    texto = re.sub(r" ?\n ?", "\n", texto)
    return re.sub(r"\n{3,}", "\n\n", texto).strip()
