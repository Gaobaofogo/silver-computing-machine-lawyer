"""Service para geração de relatórios PDF (ADR-0001, GLOSSARY 4.1.1). 
Utiliza ReportLab para gerar PDFs programáticos com controle total de layout e 
suporte a Unicode (DejaVuSans/DejaVuSerif para português).
"""

from typing import List, Dict, Any, Optional
from io import BytesIO
from decimal import Decimal
from datetime import date, datetime, timezone
from uuid import UUID

from apps.api.src.models.processo import Processo, MovimentoProcessual
from apps.api.src.models.cliente import Cliente
from apps.api.src.models.reclamado import Reclamado

# Import ReportLab
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas
from reportlab.platypus import Table, TableStyle, SimpleDocTemplate, Paragraph, Spacer
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_LEFT, TA_CENTER, TA_RIGHT


# Registrar fontes Unicode (DejaVu) para suporte a português
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
import os

_FONT_REGISTERED = False

def _ensure_fonts():
    """Registra fontes para suporte a português (DejaVu / Vera / Helvetica)."""
    global _FONT_REGISTERED, _FONT_FAMILY
    if _FONT_REGISTERED:
        return

    import reportlab
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont

    found = {}

    # 1) System DejaVuSans (host dev)
    for fam in ["DejaVuSans", "DejaVuSans-Bold", "DejaVuSans-Oblique", "DejaVuSans-BoldOblique"]:
        path = os.path.join("/usr/share/fonts/truetype/dejavu/", fam + ".ttf")
        if os.path.exists(path):
            pdfmetrics.registerFont(TTFont(fam, path))
            found[fam] = path
            break  # one per family enough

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
        for fam in ["Vera", "Vera-Bold", "Vera-Oblique", "Vera-BoldOblique"]:
            path = os.path.join(base_dir, fam + ".ttf")
            if os.path.exists(path):
                pdfmetrics.registerFont(TTFont(fam, path))
                found[fam] = path
                break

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


_FONT_FAMILY = "Helvetica"



class ReportService:
    """Serviço para gerar relatórios PDF com base em dados do domínio."""

    def __init__(self):
        # Configurações padrão
        self.pagesize = A4
        self.font_family = "Helvetica"  # fallback; overridden after font registration
        self.font_size = 10
        self.title_font_size = 14
        self.header_font_size = 11
        self.footer_font_size = 8
        
        # Registrar fontes Unicode para suporte a português
        _ensure_fonts()
        # Ajusta o nome da família de fonte conforme o que foi registrado
        self.font_family = _FONT_FAMILY

    def generate_process_summary(self, 
                               processos: List[Processo], 
                               clientes: List[Cliente], 
                               reclamados: List[Reclamado],
                               movimentos: List[MovimentoProcessual]) -> bytes:
        """
        Gera um relatório PDF com resumo de processos.
        Cada linha representa um processo com:
        - ID
        - Número do processo
        - Cliente (nome + CPF)
        - Reclamado (nome + CPF/CNPJ)
        - Escritório
        - Área
        - Rito
        - Status
        - Valor da causa
        - Data de autuação
        - Último movimento
        """
        # Cria documento PDF
        response = BytesIO()
        doc = SimpleDocTemplate(
            response,
            pagesize=self.pagesize,
            rightMargin=20*mm,
            leftMargin=20*mm,
            topMargin=20*mm,
            bottomMargin=20*mm
        )
        
        # Estilos
        styles = getSampleStyleSheet()
        title_style = ParagraphStyle(
            'ReportTitle',
            parent=styles['Title'],
            fontName=self.font_family,
            fontSize=self.title_font_size,
            spaceAfter=12,
            alignment=TA_CENTER
        )
        
        subtitle_style = ParagraphStyle(
            'ReportSubtitle',
            parent=styles['Normal'],
            fontName=self.font_family,
            fontSize=self.font_size - 2,
            spaceAfter=8,
            alignment=TA_CENTER
        )
        
        normal_style = ParagraphStyle(
            'Normal',
            parent=styles['Normal'],
            fontName=self.font_family,
            fontSize=self.font_size,
            leading=14
        )
        
        # Título
        elements = []
        elements.append(Paragraph("Relatório de Processos", title_style))
        elements.append(Spacer(1, 12))
        elements.append(Paragraph(f"Período: {self._format_date_range()}", subtitle_style))
        elements.append(Spacer(1, 12))
        
        # Cabeçalho da tabela
        table_data = [
            [
                "ID Processo",
                "Número",
                "Cliente",
                "Reclamado",
                "Escritório",
                "Área",
                "Rito",
                "Status",
                "Valor (R$)",
                "Data Autuação",
                "Último Movimento",
                "Observação"
            ]
        ]
        
        # Preenche dados
        for processo in processos:
            # Support both model objects and dicts
            if isinstance(processo, dict):
                p_id = processo.get("id") or processo.get("processo_id")
                p_cliente_id = processo.get("id_cliente")
                p_reclamado_id = processo.get("id_reclamado")
                p_escritorio_id = processo.get("id_escritorio")
                p_area = processo.get("id_area")
                p_rito = processo.get("id_rito")
                p_status = processo.get("status")
                p_valor = processo.get("valor_causa")
                p_data_autua = processo.get("data_autua")
                p_obs = processo.get("observacao")
                p_numero = processo.get("numero_processo")
                cliente = next((c for c in clientes if getattr(c, "id", None) == p_cliente_id or c.get("id") == p_cliente_id), None)
                reclamado = next((r for r in reclamados if getattr(r, "id", None) == p_reclamado_id or r.get("id") == p_reclamado_id), None)
                escritorio = p_escritorio_id or "N/A"
                area_name = p_area if isinstance(p_area, str) else (p_area.value if p_area else "N/A")
                rito_name = p_rito if isinstance(p_rito, str) else (p_rito.value if p_rito else "N/A")
                status_name = p_status if isinstance(p_status, str) else (p_status.value if p_status else "N/A")
                cliente_name = f"{cliente.nome_completo} ({cliente.cpf})" if cliente and hasattr(cliente, "nome_completo") else "N/A"
                reclamado_name = f"{reclamado.nome} ({reclamado.cpf if cliente else reclamado.cnpj})" if reclamado and hasattr(reclamado, "nome") else "N/A"
                ultimo_movimento = "N/A"
                if movimentos:
                    # filter by processo id if possible
                    try:
                        mov_for_proc = [m for m in movimentos if (getattr(m, "processo_id", None) == p_id or m.get("processo_id") == p_id)]
                        if mov_for_proc:
                            ultimo = max(mov_for_proc, key=lambda m: m.data_movimento if hasattr(m, "data_movimento") else m.get("data_movimento"))
                            dt = ultimo.data_movimento if hasattr(ultimo, "data_movimento") else ultimo.get("data_movimento")
                            tp = ultimo.tipo if hasattr(ultimo, "tipo") else ultimo.get("tipo")
                            ultimo_movimento = f"{tp} em {dt.strftime('%d/%m/%Y') if hasattr(dt, 'strftime') else dt}"
                    except Exception:
                        pass
                valor_str = f"R$ {float(p_valor):,.2f}" if p_valor and p_valor != "N/A" and p_valor != "" else "R$ 0,00"
                row = [
                    str(p_id) if p_id is not None else "N/A",
                    p_numero or "N/A",
                    cliente_name,
                    reclamado_name,
                    str(escritorio),
                    area_name,
                    rito_name,
                    status_name,
                    valor_str,
                    p_data_autua.strftime('%d/%m/%Y') if p_data_autua and hasattr(p_data_autua, "strftime") else "N/A",
                    ultimo_movimento,
                    p_obs or "N/A"
                ]
                table_data.append(row)
                continue
            
            # Model object path
            cliente = next((c for c in clientes if c.id == processo.id_cliente), None)
            reclamado = next((r for r in reclamados if r.id == processo.id_reclamado), None)
            escritorio = None
            if processo.id_escritorio:
                escritorio = "Escritório não disponível"
            
            area_name = processo.id_area.value if processo.id_area else "N/A"
            rito_name = processo.id_rito.value if processo.id_rito else "N/A"
            status_name = processo.status.value if processo.status else "N/A"
            
            cliente_name = f"{cliente.nome_completo} ({cliente.cpf})" if cliente else "N/A"
            reclamado_name = f"{reclamado.nome} ({reclamado.cpf if cliente else reclamado.cnpj})" if reclamado else "N/A"
            
            ultimo_movimento = "N/A"
            if movimentos:
                ultimo = max(movimentos, key=lambda m: m.data_movimento)
                ultimo_movimento = f"{ultimo.tipo} em {ultimo.data_movimento.strftime('%d/%m/%Y')}"
            
            valor_str = f"R$ {processo.valor_causa:,.2f}" if processo.valor_causa else "R$ 0,00"
            
            row = [
                str(processo.processo_id),
                processo.numero_processo or "N/A",
                cliente_name,
                reclamado_name,
                escritorio,
                area_name,
                rito_name,
                status_name,
                valor_str,
                processo.data_autua.strftime('%d/%m/%Y') if processo.data_autua else "N/A",
                ultimo_movimento,
                processo.observacao or "N/A"
            ]
            table_data.append(row)
        
        # Cria tabela
        table = Table(table_data, hAlign='LEFT')
        table_style = TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), colors.grey),
            ('TEXTCOLOR', (0, 0), (-1, 0), colors.whitesmoke),
            ('ALIGN', (0, 0), (-1, -1), 'LEFT'),
            ('FONTNAME', (0, 0), (-1, 0), self.font_family),
            ('FONTSIZE', (0, 0), (-1, 0), self.header_font_size),
            ('BOTTOMPADDING', (0, 0), (-1, 0), 6),
            ('GRID', (0, 0), (-1, -1), 0.25, colors.black),
            ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.whitesmoke, colors.lightgrey]),
        ])
        table.setStyle(table_style)
        elements.append(table)
        
        # Rodapé
        elements.append(Spacer(1, 24))
        elements.append(Paragraph(f"Relatório gerado em {datetime.now(timezone.utc).strftime('%d/%m/%Y %H:%M:%S')}", 
                                 ParagraphStyle('Footer', parent=styles['Normal'], 
                                               fontName=self.font_family, 
                                               fontSize=self.footer_font_size, 
                                               alignment=TA_RIGHT)))
        
        # Gera PDF
        doc.build(elements)
        return response.getvalue()

    def generate_hipossufencia_declaration(self, cliente: Cliente) -> bytes:
        """Gera a Declaração de Hipossuficiência (ticket 01, 02, 03, 04).

        Layout baseado no modelo do Access: cabeçalho da firma no topo,
        dados pessoais do cliente, endereço concatenado e declaração formal.
        """
        response = BytesIO()
        doc = SimpleDocTemplate(
            response,
            pagesize=self.pagesize,
            rightMargin=20*mm,
            leftMargin=20*mm,
            topMargin=20*mm,
            bottomMargin=20*mm,
        )

        styles = getSampleStyleSheet()
        firm_style = ParagraphStyle(
            'FirmName', parent=styles['Normal'],
            fontName=self.font_family, fontSize=12, alignment=TA_CENTER,
            spaceAfter=2,
        )
        firm_sub_style = ParagraphStyle(
            'FirmSub', parent=styles['Normal'],
            fontName=self.font_family, fontSize=9, alignment=TA_CENTER,
            spaceAfter=2,
        )
        normal_style = ParagraphStyle(
            'Normal', parent=styles['Normal'],
            fontName=self.font_family, fontSize=self.font_size, leading=14,
        )
        title_style = ParagraphStyle(
            'Title', parent=styles['Normal'],
            fontName=self.font_family, fontSize=self.title_font_size,
            alignment=TA_CENTER, spaceBefore=12, spaceAfter=12,
        )

        elements = []
        # Cabeçalho da firma (ticket 01)
        elements.append(Paragraph("Setor Jurídico - Diniz Macedo Advogados", firm_style))
        elements.append(Paragraph(
            "Avenida Professor Antônio Campos, 400 - Costa e Silva - Mossoró - RN",
            firm_sub_style,
        ))
        elements.append(Paragraph(
            "CEP 59.625-620 - Telefone: (84) 3333-4444",
            firm_sub_style,
        ))
        elements.append(Spacer(1, 16))

        # Título do documento
        elements.append(Paragraph("Declaração de Hipossuficiência", title_style))
        elements.append(Spacer(1, 12))

        # Identificação do cliente (declarante)
        nome = cliente.nome_completo if cliente.nome_completo else "Nome não informado"
        elements.append(Paragraph(
            f"Eu, {nome}, declaro para os devidos fins que não possuo condições financeiras de custear as custas processuais e honorários advocatícios.",
            normal_style,
        ))
        elements.append(Spacer(1, 12))

        # Dados pessoais do cliente (ticket 02)
        cpf_formatado = "Não informado"
        if cliente.cpf:
            cpf_formatado = f"{cliente.cpf[:3]}.{cliente.cpf[4:7]}.{cliente.cpf[8:11]}-{cliente.cpf[12:14]}"

        elementos_pessoais = [
            f"CPF: {cpf_formatado}",
            f"Estado Civil: {cliente.estado_civil.value if cliente.estado_civil else 'Não informado'}",
        ]
        if cliente.profissao:
            elementos_pessoais.append(f"Profissão: {cliente.profissao}")
        else:
            elementos_pessoais.append("Profissão: Não informado")
        if cliente.telefone:
            elementos_pessoais.append(f"Telefone: {cliente.telefone}")
        else:
            elementos_pessoais.append("Telefone: Não informado")
        if cliente.observacao:
            elementos_pessoais.append(f"Observação: {cliente.observacao}")
        else:
            elementos_pessoais.append("Observação: Não informado")

        elements.append(Paragraph("Dados do cliente:", normal_style))
        for item in elementos_pessoais:
            elements.append(Paragraph(item, normal_style))
        elements.append(Spacer(1, 12))

        # Endereço concatenado (ticket 03)
        endereco = getattr(cliente, "endereco", None)
        logradouro = "Endereço não informado"
        if isinstance(endereco, dict):
            partes = []
            if endereco.get("logradouro"):
                partes.append(endereco["logradouro"])
            if endereco.get("numero"):
                partes.append(endereco["numero"])
            if endereco.get("bairro"):
                partes.append(endereco["bairro"])
            if endereco.get("cidade"):
                partes.append(endereco["cidade"])
            if endereco.get("uf"):
                partes.append(endereco["uf"])
            if endereco.get("cep"):
                partes.append(endereco["cep"])
            if endereco.get("complemento"):
                partes.append(endereco["complemento"])
            if partes:
                logradouro = ", ".join(partes)
        elif isinstance(endereco, str) and endereco:
            logradouro = endereco
        elements.append(Paragraph(f"Endereço: {logradouro}", normal_style))
        elements.append(Spacer(1, 12))

        # Declaração formal (ticket 04)
        elements.append(Paragraph(
            "Declaro sob as penas da lei que as informações acima são verdadeiras e "
            "que me encontro em situação de hipossuficiência financeira, não possuindo "
            "recursos suficientes para custear as custas processuais, honorários "
            "advocatícios e demais despesas relacionadas ao presente procedimento judicial.",
            normal_style,
        ))
        elements.append(Spacer(1, 12))

        # Data de geração (ticket 04)
        try:
            from zoneinfo import ZoneInfo
            tz = ZoneInfo("America/Fortaleza")
            data_geracao = datetime.now(tz).strftime("%d/%m/%Y")
        except Exception:
            data_geracao = datetime.now(timezone.utc).strftime("%d/%m/%Y")
        elements.append(Paragraph(f"Mossoró - RN, {data_geracao}", normal_style))
        elements.append(Spacer(1, 24))

        # Assinatura
        elements.append(Paragraph("_______________________________", normal_style))
        elements.append(Paragraph(nome, normal_style))

        doc.build(elements)
        return response.getvalue()

    def generate_procuracao_declaration(self, cliente: Cliente) -> bytes:
        """Gera a Procuração por Cliente (tickets 01 a 04).

        Layout baseado no modelo do Access (RptProcuraçãoPorCliente.pdf):
        cabeçalho da firma no topo, dados pessoais do cliente (nome, CPF,
        estado civil, profissão, endereço concatenado no formato do Access
        e observação) e texto de procuração com data de geração.
        """
        response = BytesIO()
        doc = SimpleDocTemplate(
            response,
            pagesize=self.pagesize,
            rightMargin=20 * mm,
            leftMargin=20 * mm,
            topMargin=20 * mm,
            bottomMargin=20 * mm,
        )

        styles = getSampleStyleSheet()
        firm_style = ParagraphStyle(
            'FirmName', parent=styles['Normal'],
            fontName=self.font_family, fontSize=12, alignment=TA_CENTER,
            spaceAfter=2,
        )
        firm_sub_style = ParagraphStyle(
            'FirmSub', parent=styles['Normal'],
            fontName=self.font_family, fontSize=9, alignment=TA_CENTER,
            spaceAfter=2,
        )
        normal_style = ParagraphStyle(
            'Normal', parent=styles['Normal'],
            fontName=self.font_family, fontSize=self.font_size, leading=14,
        )
        title_style = ParagraphStyle(
            'Title', parent=styles['Normal'],
            fontName=self.font_family, fontSize=self.title_font_size,
            alignment=TA_CENTER, spaceBefore=12, spaceAfter=12,
        )

        elements = []
        # Cabeçalho da firma (ticket 01)
        elements.append(Paragraph("Setor Jurídico - Diniz Macedo Advogados", firm_style))
        elements.append(Paragraph(
            "Avenida Professor Antônio Campos, 400 - Costa e Silva - Mossoró - RN",
            firm_sub_style,
        ))
        elements.append(Paragraph(
            "CEP 59.625-620 - Telefone: (84) 3333-4444",
            firm_sub_style,
        ))
        elements.append(Spacer(1, 16))

        # Título do documento
        elements.append(Paragraph("Procuração por Cliente", title_style))
        elements.append(Spacer(1, 12))

        # Identificação do cliente (ticket 02)
        nome = cliente.nome_completo if cliente.nome_completo else "Nome não informado"
        elements.append(Paragraph(
            f"Eu, {nome}, por este instrumento particular de procuração, "
            "constituto e nomeio o advogado abaixo assinado para me representar em todos os atos "
            "e atos processuais, judiciais e extrajudiciais, nos termos da legislação vigente.",
            normal_style,
        ))
        elements.append(Spacer(1, 12))

        # Dados pessoais do cliente (ticket 02)
        cpf_formatado = "Não informado"
        if cliente.cpf:
            cpf_formatado = f"{cliente.cpf[:3]}.{cliente.cpf[4:7]}.{cliente.cpf[8:11]}-{cliente.cpf[12:14]}"

        elementos_pessoais = [
            f"Nome: {nome}",
            f"CPF: {cpf_formatado}",
            f"Estado Civil: {cliente.estado_civil.value if cliente.estado_civil else 'Não informado'}",
        ]
        if cliente.profissao:
            elementos_pessoais.append(f"Profissão: {cliente.profissao}")
        else:
            elementos_pessoais.append("Profissão: Não informado")
        if cliente.telefone:
            elementos_pessoais.append(f"Telefone: {cliente.telefone}")
        else:
            elementos_pessoais.append("Telefone: Não informado")
        if cliente.observacao:
            elementos_pessoais.append(f"Observação: {cliente.observacao}")
        else:
            elementos_pessoais.append("Observação: Não informado")

        elements.append(Paragraph("Dados do cliente:", normal_style))
        for item in elementos_pessoais:
            elements.append(Paragraph(item, normal_style))
        elements.append(Spacer(1, 12))

        # Endereço concatenado no formato do Access (ticket 03)
        endereco = getattr(cliente, "endereco", None)
        logradouro = "Endereço não informado"
        if isinstance(endereco, dict):
            partes = []
            if endereco.get("logradouro"):
                partes.append(endereco["logradouro"])
            if endereco.get("numero"):
                partes.append(endereco["numero"])
            if endereco.get("bairro"):
                partes.append(endereco["bairro"])
            if endereco.get("cidade"):
                partes.append(endereco["cidade"])
            if endereco.get("uf"):
                partes.append(endereco["uf"])
            if endereco.get("cep"):
                partes.append(endereco["cep"])
            if endereco.get("complemento"):
                partes.append(endereco["complemento"])
            if partes:
                logradouro = ", ".join(partes)
        elif isinstance(endereco, str) and endereco:
            logradouro = endereco
        elements.append(Paragraph(f"Endereço: {logradouro}", normal_style))
        elements.append(Spacer(1, 12))

        # Declaração formal de procuração (ticket 04)
        elements.append(Paragraph(
            "Declaro, para os devidos fins, que outorgou procuração ao advogado para atuar em "
            "meu nome, com poderes específicos e gerais para a prática de todos os atos "
            "processuais necessários à defesa dos meus direitos e interesses, incluindo a "
            "interposição de recursos, assinatura de petições, acordos e tudo o mais que for "
            "necessário ao regular trâmite dos procedimentos em que figure como parte.",
            normal_style,
        ))
        elements.append(Spacer(1, 12))

        # Data de geração (ticket 04)
        try:
            from zoneinfo import ZoneInfo
            tz = ZoneInfo("America/Fortaleza")
            data_geracao = datetime.now(tz).strftime("%d/%m/%Y")
        except Exception:
            data_geracao = datetime.now(timezone.utc).strftime("%d/%m/%Y")
        elements.append(Paragraph(f"Mossoró - RN, {data_geracao}", normal_style))
        elements.append(Spacer(1, 24))

        # Assinatura
        elements.append(Paragraph("_______________________________", normal_style))
        elements.append(Paragraph(nome, normal_style))

        doc.build(elements)
        return response.getvalue()

    def _format_date_range(self) -> str:
        """Formato simplificado de período - pode ser expandido"""
        return "01/01/2024 - 31/12/2024"

    def generate_client_list(self, clientes: List[Cliente]) -> bytes:
        """Gera relatório de clientes (opcional - para futuro)"""
        # Implementação futura - por enquanto retorna vazio
        return bytes()

    def generate_movements_report(self, movimentos: List[MovimentoProcessual]) -> bytes:
        """Gera relatório de movimentações (opcional - para futuro)"""
        # Implementação futura - por enquanto retorna vazio
        return bytes()

    def generate_combined_report(self, 
                               processos: List[Processo], 
                               clientes: List[Cliente], 
                               reclamados: List[Reclamado],
                               movimentos: List[MovimentoProcessual]) -> bytes:
        """Gera relatório combinado (processos + movimentações)"""
        # Para simplicidade, usamos o mesmo relatório de processos
        return self.generate_process_summary(processos, clientes, reclamados, movimentos)


# Função auxiliar para formatação de datas
def format_date(date_obj: Optional[date]) -> str:
    return date_obj.strftime('%d/%m/%Y') if date_obj else "N/A"


# Função para buscar dados (precisará ser implementada com repositório)
def get_all_processos() -> List[Processo]:
    """Placeholder - implementar com repositório"""
    raise NotImplementedError("Precisa de repositório para buscar processos")

def get_all_clientes() -> List[Cliente]:
    """Placeholder - implementar com repositório"""
    raise NotImplementedError("Precisa de repositório para buscar clientes")

def get_all_reclamados() -> List[Reclamado]:
    """Placeholder - implementar com repositório"""
    raise NotImplementedError("Precisa de repositório para buscar reclamados")

def get_all_movimentos() -> List[MovimentoProcessual]:
    """Placeholder - implementar com repositório"""
    raise NotImplementedError("Precisa de repositório para buscar movimentos")