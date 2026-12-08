"""Layout da Declaração de Hipossuficiência — réplica do relatório do Access.

Layout de posição fixa (como um relatório em bandas do Access), A4 retrato.
Coordenadas em pontos medidas a partir do TOPO da página (spec
`docs/specs/declaracao-hipossuficiencia.md`, tabela de geometria) e convertidas
para o sistema do ReportLab apenas na hora de desenhar.

O módulo recebe dados já formatados e decifrados: nunca vê o modelo ORM
nem texto cifrado.
"""
from dataclasses import dataclass
from datetime import datetime
from io import BytesIO
from pathlib import Path

from reportlab.lib.colors import HexColor, black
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

from apps.api.src.services import report as _report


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


TITULO = "DECLARAÇÃO DE HIPOSSUFICIÊNCIA"
TEXTO_DECLARACAO = (
    "Declaro para os fins de direito, que devido ao estado de hipossuficiência que me "
    "encontro, não tenho recursos financeiros para litigar ou peticionar em juízo, sem "
    "prejuízo próprio e/ou da família."
)
LOCAL = "Mossoró - RN"

_PAGE_W, _PAGE_H = A4
# As réguas do Access vão de 42,5 a 558,6 pt: o eixo de centralização fica em
# ≈ 300,5 pt, e não no meio exato da folha.
_MARGEM_ESQ, _MARGEM_DIR = 42.5, 558.6
_CENTRO = (_MARGEM_ESQ + _MARGEM_DIR) / 2

# Cores e corpos medidos no PDF de referência (Calibri → Carlito).
_CINZA_ESCURO = HexColor("#666666")  # timbre, título
_CINZA_ROTULO = HexColor("#666666")
_CINZA_VALOR = HexColor("#404040")  # valores, data, assinante, rodapé
_CORPO_TIMBRE_NOME = _CORPO_TITULO = 16
_CORPO_TIMBRE_LINHA = _CORPO_ROTULO = _CORPO_DATA = _CORPO_ASSINANTE = _CORPO_RODAPE = 9
_CORPO_VALOR = 10
_CORPO_DECLARACAO = 9.7  # imagem de Calibri 10 reduzida a ≈ 97 % no Access
# Réguas: filetes pretos muito finos (aparecem cinza-claro na tela).
_FILETE_TIMBRE = _FILETE_ASSINATURA = 0.17
_FILETE_FINO = 0.1
_X_PAGINACAO = 551  # borda direita de "Página X de Y"

# Ficha do autor
_COL_ESQ = 50
_COL_ESTADO_CIVIL = 324
_COL_PROFISSAO = 417
_COL_DIR = 433  # CPF e Telefone (medido no PDF de referência)
_LARGURA_NOME = 270
_LARGURA_LARGA = 378
_LARGURA_DIR = _MARGEM_DIR - _COL_DIR
_LINHAS_ROTULO = (246.5, 278, 310.3)
_ROTULO_PARA_VALOR = 14.6
_ENTRELINHA_VALOR = 12.05
_VALOR_PARA_PROXIMO_ROTULO = 17


class _Pagina:
    """Canvas com y medido a partir do topo da página."""

    def __init__(self, c, fontes):
        self.c = c
        self.regular, self.negrito, self.italico = fontes

    def texto(self, x, y, s, fonte, tamanho, cor=black, alinhamento="esq", espaco=0):
        if not s:
            return
        largura = stringWidth(s, fonte, tamanho) + espaco * max(len(s) - 1, 0)
        if alinhamento == "centro":
            x -= largura / 2
        elif alinhamento == "dir":
            x -= largura
        t = self.c.beginText(x, _PAGE_H - y)
        t.setFont(fonte, tamanho)
        t.setFillColor(cor)
        t.setCharSpace(espaco)
        t.textOut(s)
        self.c.drawText(t)

    def paragrafo(self, x, y, largura, s, fonte, tamanho, entrelinha, cor=black):
        """Desenha texto quebrado em `largura`; devolve o y da última linha base."""
        linhas = simpleSplit(s or "", fonte, tamanho, largura)
        for i, linha in enumerate(linhas):
            self.texto(x, y + i * entrelinha, linha, fonte, tamanho, cor)
        return y + max(len(linhas) - 1, 0) * entrelinha

    def linha(self, x1, x2, y, espessura):
        self.c.setStrokeColor(black)
        self.c.setLineWidth(espessura)
        self.c.line(x1, _PAGE_H - y, x2, _PAGE_H - y)


# Carlito (OFL, métricas compatíveis com a Calibri do Access) vai junto com a API.
DIR_FONTES_CARLITO = Path(__file__).resolve().parent.parent / "assets" / "fonts" / "carlito"
_CARLITO = ("Carlito-Regular", "Carlito-Bold", "Carlito-Italic", "Carlito-BoldItalic")


def _fontes_carlito():
    """Registra a Carlito se os TTFs existirem; devolve (regular, negrito, itálico) ou None."""
    arquivos = [DIR_FONTES_CARLITO / f"{nome}.ttf" for nome in _CARLITO]
    if not all(a.is_file() for a in arquivos):
        return None
    registradas = set(getRegisteredFontNames())
    for nome, arquivo in zip(_CARLITO, arquivos):
        if nome not in registradas:
            registerFont(TTFont(nome, str(arquivo)))
    regular, negrito, italico, negrito_italico = _CARLITO
    registerFontFamily(
        "Carlito", normal=regular, bold=negrito, italic=italico, boldItalic=negrito_italico
    )
    return (regular, negrito, italico)


def _fontes():
    carlito = _fontes_carlito()
    if carlito:
        return carlito
    _report._ensure_fonts()
    familia = _report._FONT_FAMILY
    regular = tt2ps(familia, 0, 0)
    registradas = set(getRegisteredFontNames()) | set(standardFonts)

    def variante(negrito, italico):
        nome = tt2ps(familia, negrito, italico)
        return nome if nome in registradas else regular

    return (regular, variante(1, 0), variante(0, 1))


# Caixa do logotipo: centralizada, topo ≈ 22 pt, ≈ 100 × 62 pt, proporção preservada.
_LOGO_TOPO, _LOGO_LARGURA, _LOGO_ALTURA = 22, 100, 62


def _logo(p, logo):
    """Desenha o logotipo na caixa do timbre; devolve False se não houver imagem válida."""
    if not logo:
        return False
    try:
        imagem = ImageReader(BytesIO(logo))
        largura, altura = imagem.getSize()
    except Exception:
        return False
    escala = min(_LOGO_LARGURA / largura, _LOGO_ALTURA / altura)
    w, h = largura * escala, altura * escala
    x = (_PAGE_W - w) / 2
    y_base = _LOGO_TOPO + (_LOGO_ALTURA - h) / 2 + h
    p.c.drawImage(imagem, x, _PAGE_H - y_base, w, h, mask="auto")
    return True


def _timbre(p, timbre):
    # Sem logotipo, o texto do timbre sobe para o espaço da caixa.
    dy = 0 if _logo(p, timbre.logo) else -_LOGO_ALTURA
    centro = _CENTRO
    p.texto(centro, 102.4 + dy, f"Setor Jurídico - {timbre.nome}", p.negrito, _CORPO_TIMBRE_NOME, _CINZA_ESCURO, "centro")
    p.texto(centro, 116.7 + dy, timbre.endereco, p.regular, _CORPO_TIMBRE_LINHA, _CINZA_ESCURO, "centro")
    p.texto(centro, 127.6 + dy, timbre.contato, p.regular, _CORPO_TIMBRE_LINHA, _CINZA_ESCURO, "centro")
    p.linha(_MARGEM_ESQ, _MARGEM_DIR, 134.2 + dy, _FILETE_TIMBRE)


def _titulo(p):
    # Como no Access: um espaço entre letras e quatro entre palavras.
    espacado = "    ".join(" ".join(palavra) for palavra in TITULO.split())
    p.texto(_CENTRO, 197, espacado, p.negrito, _CORPO_TITULO, _CINZA_ESCURO, "centro")


def _campo(p, x, y_rotulo, largura, rotulo, valor):
    """Rótulo + valor (quebrado em `largura`); devolve a última linha base usada."""
    p.texto(x, y_rotulo, rotulo, p.regular, _CORPO_ROTULO, _CINZA_ROTULO)
    return p.paragrafo(
        x, y_rotulo + _ROTULO_PARA_VALOR, largura, valor,
        p.negrito, _CORPO_VALOR, _ENTRELINHA_VALOR, _CINZA_VALOR,
    )


def _ficha_autor(p, d):
    """Desenha a ficha do autor; devolve a última linha base usada."""
    linhas = [
        [(_COL_ESQ, _LARGURA_NOME, "Informações do Autor", d.nome),
         (_COL_ESTADO_CIVIL, _COL_PROFISSAO - _COL_ESTADO_CIVIL - 5, "Estado Civil", d.estado_civil),
         (_COL_PROFISSAO, _MARGEM_DIR - _COL_PROFISSAO, "Profissão", d.profissao)],
        [(_COL_ESQ, _LARGURA_LARGA, "Endereço", d.endereco),
         (_COL_DIR, _LARGURA_DIR, "CPF", d.cpf)],
        [(_COL_ESQ, _LARGURA_LARGA, "Observações", d.observacoes),
         (_COL_DIR, _LARGURA_DIR, "Telefone", d.telefone)],
    ]
    ultima = 0
    for y_nominal, campos in zip(_LINHAS_ROTULO, linhas):
        y = max(y_nominal, ultima + _VALOR_PARA_PROXIMO_ROTULO) if ultima else y_nominal
        ultima = max(_campo(p, x, y, w, r, v) for x, w, r, v in campos)
    return ultima


def _rodape(p, pagina, total):
    p.linha(_MARGEM_ESQ, _MARGEM_DIR, 804.6, _FILETE_FINO)
    p.texto(_X_PAGINACAO, 817.2, f"Página {pagina} de {total}", p.regular, _CORPO_RODAPE, _CINZA_VALOR, "dir")


# Paginação: o conteúdo após a ficha flui em blocos indivisíveis. Um bloco que
# não cabe acima do rodapé vai para uma nova página que repete o título (sem
# timbre), como o cabeçalho de página do Access.
_LIMITE_CONTEUDO = 790  # última linha base utilizável (rodapé em 805)
_TOPO_CONTINUACAO = 240  # primeira linha base após o título numa página de continuação


class _Fluxo:
    """Posiciona blocos em sequência, quebrando página quando não cabem."""

    def __init__(self, p, y, total):
        self.p = p
        self.y = y
        self.total = total
        self.pagina = 1

    def fechar_pagina(self):
        _rodape(self.p, self.pagina, self.total)
        self.p.c.showPage()

    def bloco(self, distancia, altura, desenhar):
        """Desenha um bloco `distancia` abaixo do anterior; `altura` é sua extensão
        abaixo da linha base inicial. Nunca divide o bloco entre páginas."""
        y = self.y + distancia
        if y + altura > _LIMITE_CONTEUDO:
            self.fechar_pagina()
            self.pagina += 1
            _titulo(self.p)
            y = _TOPO_CONTINUACAO
        desenhar(y)
        self.y = y + altura


def _desenhar(c, fontes, timbre, declarante, gerado_em, total):
    """Desenha o documento inteiro; devolve o número de páginas usadas."""
    p = _Pagina(c, fontes)
    centro = _CENTRO

    _timbre(p, timbre)
    _titulo(p)
    fluxo = _Fluxo(p, _ficha_autor(p, declarante), total)

    fluxo.bloco(34.4, 0, lambda y: p.linha(_MARGEM_ESQ, _MARGEM_DIR, y, _FILETE_FINO))

    largura_declaracao = 555 - _COL_ESQ
    linhas_declaracao = len(simpleSplit(TEXTO_DECLARACAO, p.regular, _CORPO_DECLARACAO, largura_declaracao))
    fluxo.bloco(
        50, (linhas_declaracao - 1) * 12,
        lambda y: p.paragrafo(_COL_ESQ, y, largura_declaracao, TEXTO_DECLARACAO, p.regular, _CORPO_DECLARACAO, 12),
    )

    data = f"{LOCAL}, {gerado_em.strftime('%d/%m/%Y %H:%M:%S')}"
    fluxo.bloco(62.2, 0, lambda y: p.texto(centro, y, data, p.regular, _CORPO_DATA, _CINZA_VALOR, "centro"))

    def assinatura(y):
        p.linha(176, 423.3, y, _FILETE_ASSINATURA)
        p.texto(centro, y + 11.4, declarante.nome, p.italico, _CORPO_ASSINANTE, _CINZA_VALOR, "centro")

    fluxo.bloco(49, 11.4, assinatura)

    fluxo.fechar_pagina()
    return fluxo.pagina


def gerar_declaracao_hipossuficiencia(
    timbre: TimbreEscritorio, declarante: DadosDeclarante, gerado_em: datetime
) -> bytes:
    """Timbre + declarante + data/hora (com fuso) → bytes do PDF.

    Duas passagens: a primeira só conta as páginas, para que o rodapé
    "Página X de Y" saia correto em todas na segunda.
    """
    fontes = _fontes()
    # Fonte inicial = a do relatório, para o PDF não embutir a Helvetica padrão.
    def novo_canvas(destino):
        return canvas.Canvas(destino, pagesize=A4, initialFontName=fontes[0])

    total = _desenhar(novo_canvas(BytesIO()), fontes, timbre, declarante, gerado_em, 0)
    buffer = BytesIO()
    c = novo_canvas(buffer)
    c.setTitle(TITULO.title())
    _desenhar(c, fontes, timbre, declarante, gerado_em, total)
    c.save()
    return buffer.getvalue()
