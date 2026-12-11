"""Registro de fontes Unicode de reserva para os relatórios PDF (ReportLab).

Os relatórios do Access (`access_report`) usam a Carlito; sem os TTFs, caem na
cadeia DejaVuSans → Vera → Helvetica registrada aqui por `ensure_fonts()`.
"""
import os

from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

_FONT_REGISTERED = False
_FONT_FAMILY = "Helvetica"


def _ensure_fonts():
    """Registra fontes para suporte a português (DejaVu / Vera / Helvetica)."""
    global _FONT_REGISTERED, _FONT_FAMILY
    if _FONT_REGISTERED:
        return

    import reportlab

    found = {}

    # 1) System DejaVuSans (host dev) — registrar TODAS as variantes da família
    # (incluindo Bold), caso contrário a tag <b> do Paragraph não encontra a face
    # e levanta "getTypeFace: no afm found for faceName='DejaVuSans-Bold'".
    for fam in ["DejaVuSans", "DejaVuSans-Bold", "DejaVuSans-Oblique", "DejaVuSans-BoldOblique"]:
        path = os.path.join("/usr/share/fonts/truetype/dejavu/", fam + ".ttf")
        if os.path.exists(path):
            pdfmetrics.registerFont(TTFont(fam, path))
            found[fam] = path

    if found:
        pdfmetrics.registerFontFamily(
            "DejaVuSans",
            normal="DejaVuSans",
            bold="DejaVuSans-Bold",
            italic="DejaVuSans-Oblique",
            boldItalic="DejaVuSans-BoldOblique",
        )
        _FONT_REGISTERED = True
        _FONT_FAMILY = "DejaVuSans"
    else:
        # 2) Bundled Vera (ships with ReportLab itself — always available in Docker)
        base_dir = os.path.join(os.path.dirname(reportlab.__file__), "fonts")
        # Nomes de arquivo reais do ReportLab: Vera.ttf, VeraBd.ttf, VeraIt.ttf, VeraBI.ttf
        vera_files = {
            "Vera": "Vera.ttf",
            "Vera-Bold": "VeraBd.ttf",
            "Vera-Oblique": "VeraIt.ttf",
            "Vera-BoldOblique": "VeraBI.ttf",
        }
        for fam, filename in vera_files.items():
            path = os.path.join(base_dir, filename)
            if os.path.exists(path):
                pdfmetrics.registerFont(TTFont(fam, path))
                found[fam] = path

        if found:
            pdfmetrics.registerFontFamily(
                "Vera",
                normal="Vera",
                bold="Vera-Bold",
                italic="Vera-Oblique",
                boldItalic="Vera-BoldOblique",
            )
            _FONT_REGISTERED = True
            _FONT_FAMILY = "Vera"
        else:
            # 3) Built-in Helvetica (last resort — no external files at all)
            pdfmetrics.registerFont("Helvetica")
            pdfmetrics.registerFontFamily(
                "Helvetica",
                normal="Helvetica",
                bold="Helvetica-Bold",
                italic="Helvetica-Oblique",
                boldItalic="Helvetica-BoldOblique",
            )
            _FONT_REGISTERED = True
            _FONT_FAMILY = "Helvetica"


def ensure_fonts() -> str:
    """Registra a cadeia DejaVu → Vera → Helvetica e devolve o nome da família registrada."""
    _ensure_fonts()
    return _FONT_FAMILY
