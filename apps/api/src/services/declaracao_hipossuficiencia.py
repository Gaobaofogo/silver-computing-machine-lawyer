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

from reportlab.lib.colors import HexColor, black
from reportlab.lib.fonts import tt2ps
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader, simpleSplit
from reportlab.pdfbase.pdfmetrics import getRegisteredFontNames, standardFonts, stringWidth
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
_MARGEM_ESQ, _MARGEM_DIR = 43, _PAGE_W - 43

_CINZA_ESCURO = HexColor("#595959")
_CINZA_ROTULO = HexColor("#7F7F7F")
_CINZA_VALOR = HexColor("#404040")

# Ficha do autor
_COL_ESQ = 50
_COL_ESTADO_CIVIL = 324
_COL_PROFISSAO = 417
_COL_DIR = 433  # CPF e Telefone (medido no PDF de referência)
_LARGURA_NOME = 270
_LARGURA_LARGA = 378
_LARGURA_DIR = _MARGEM_DIR - _COL_DIR
_LINHAS_ROTULO = (247, 278, 311)
_ROTULO_PARA_VALOR = 14.5
_ENTRELINHA_VALOR = 12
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


def _fontes():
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
    centro = _PAGE_W / 2
    p.texto(centro, 100 + dy, f"Setor Jurídico - {timbre.nome}", p.negrito, 15, _CINZA_ESCURO, "centro")
    p.texto(centro, 116 + dy, timbre.endereco, p.regular, 8, _CINZA_ESCURO, "centro")
    p.texto(centro, 127 + dy, timbre.contato, p.regular, 8, _CINZA_ESCURO, "centro")
    p.linha(_MARGEM_ESQ, _MARGEM_DIR, 135 + dy, 0.75)


def _titulo(p):
    p.texto(_PAGE_W / 2, 195, TITULO, p.negrito, 13, _CINZA_ESCURO, "centro", espaco=4)


def _campo(p, x, y_rotulo, largura, rotulo, valor):
    """Rótulo + valor (quebrado em `largura`); devolve a última linha base usada."""
    p.texto(x, y_rotulo, rotulo, p.regular, 7.5, _CINZA_ROTULO)
    return p.paragrafo(
        x, y_rotulo + _ROTULO_PARA_VALOR, largura, valor,
        p.negrito, 8.5, _ENTRELINHA_VALOR, _CINZA_VALOR,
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
    p.linha(_MARGEM_ESQ, _MARGEM_DIR, 805, 0.75)
    p.texto(_MARGEM_DIR - 1, 817.5, f"Página {pagina} de {total}", p.regular, 7.5, black, "dir")


def gerar_declaracao_hipossuficiencia(
    timbre: TimbreEscritorio, declarante: DadosDeclarante, gerado_em: datetime
) -> bytes:
    """Timbre + declarante + data/hora (com fuso) → bytes do PDF."""
    buffer = BytesIO()
    c = canvas.Canvas(buffer, pagesize=A4)
    c.setTitle(TITULO.title())
    p = _Pagina(c, _fontes())
    centro = _PAGE_W / 2

    _timbre(p, timbre)
    _titulo(p)
    fim_ficha = _ficha_autor(p, declarante)

    y_regua = fim_ficha + 35
    p.linha(_MARGEM_ESQ, _MARGEM_DIR, y_regua, 0.75)

    fim_declaracao = p.paragrafo(
        _COL_ESQ, y_regua + 47, 555 - _COL_ESQ, TEXTO_DECLARACAO, p.regular, 8.5, 12.5
    )

    y_data = fim_declaracao + 63
    p.texto(centro, y_data, f"{LOCAL}, {gerado_em.strftime('%d/%m/%Y %H:%M:%S')}", p.regular, 8, black, "centro")

    y_assinatura = y_data + 50
    p.linha(177, 425, y_assinatura, 0.5)
    p.texto(centro, y_assinatura + 11, declarante.nome, p.italico, 8, black, "centro")

    _rodape(p, 1, 1)
    c.showPage()
    c.save()
    return buffer.getvalue()
