"""Regras puras de exibição das partes do Processo (Cliente e Reclamado)."""
from apps.api.src.models.reclamado import Reclamado


def reclamado_display_name(reclamado: Reclamado | None) -> str:
    """Nome de exibição do Reclamado: `nome` (pessoa física) ou `razao` (jurídica); vazio se ausente."""
    if reclamado is None:
        return ""
    return (reclamado.nome if reclamado.tipo == "pf" else reclamado.razao) or ""
