"""Formatadores puros de exibição para relatórios no padrão Access.

Reutilizáveis pela Declaração de Hipossuficiência e pela Procuração por Cliente.
Recebem valores já decifrados e devolvem strings prontas para o PDF
(string vazia quando o valor está ausente).
"""
from collections.abc import Mapping
from typing import Any

from apps.api.src.models.cliente import Endereco, EstadoCivil


def _digits(value: object) -> str:
    return "".join(c for c in str(value or "") if c.isdigit())


def format_cpf(cpf: str | None) -> str:
    """11 dígitos → 000.000.000-00; qualquer outra coisa → só os dígitos."""
    d = _digits(cpf)
    if len(d) == 11:
        return f"{d[:3]}.{d[3:6]}.{d[6:9]}-{d[9:]}"
    return d


def format_phone(phone: str | None) -> str:
    """11 dígitos → (DD) 9XXXX-XXXX; 10 dígitos → (DD) XXXX-XXXX; senão como está."""
    d = _digits(phone)
    if len(d) == 11:
        return f"({d[:2]}) {d[2:7]}-{d[7:]}"
    if len(d) == 10:
        return f"({d[:2]}) {d[2:6]}-{d[6:]}"
    return (phone or "").strip()


_NEUTRAL_ESTADO_CIVIL = {
    EstadoCivil.SOLTEIRO: "Solteiro(a)",
    EstadoCivil.CASADO: "Casado(a)",
    EstadoCivil.DIVORCIADO: "Divorciado(a)",
    EstadoCivil.VIUVO: "Viúvo(a)",
    EstadoCivil.SEPARADO_JUDICIALMENTE: "Separado(a) Judicialmente",
}


def format_estado_civil(estado_civil: EstadoCivil | str | None) -> str:
    """EstadoCivil → nomenclatura neutra do Access (Casado(a), Solteiro(a)…)."""
    if estado_civil is None:
        return ""
    try:
        return _NEUTRAL_ESTADO_CIVIL[EstadoCivil(estado_civil)]
    except ValueError:
        return str(estado_civil)


def format_endereco(endereco: Endereco | Mapping[str, Any] | None) -> str:
    """"Logradouro, Número - Bairro - Cidade - UF - CEP - Complemento".

    Partes vazias são omitidas junto com o separador; CEP só com dígitos.
    """
    if not endereco:
        return ""
    fields: Mapping[str, Any] = (
        endereco.model_dump() if isinstance(endereco, Endereco) else endereco
    )

    def part(key: str) -> str:
        v = fields.get(key)
        v = getattr(v, "value", v)
        return str(v).strip() if v else ""

    head = ", ".join(p for p in (part("logradouro"), part("numero")) if p)
    parts = [head, part("bairro"), part("cidade"), part("uf"),
             _digits(fields.get("cep")), part("complemento")]
    return " - ".join(p for p in parts if p)


def format_office_contact(phone: str | None) -> str:
    """"Telefone {telefone}", ou vazio quando o Escritório não tem telefone."""
    formatted = format_phone(phone)
    return f"Telefone {formatted}" if formatted else ""


def format_cnpj(cnpj: str | None) -> str:
    """14 dígitos → 00.000.000/0000-00; qualquer outra coisa → só os dígitos."""
    d = _digits(cnpj)
    if len(d) == 14:
        return f"{d[:2]}.{d[2:5]}.{d[5:8]}/{d[8:12]}-{d[12:]}"
    return d


_AREA_LABELS = {
    "Trabalhista": "Direito do Trabalho",
    "Civel": "Direito Civil",
    "Previdenciario": "Direito Previdenciário",
    "Tributario": "Direito Tributário",
    "Penal": "Direito Penal",
}

_RITO_LABELS = {
    "Ordinario": "Ordinário",
    "Sumario": "Sumário",
    "Especial": "Especial",
}


def _lookup_label(table: Mapping[str, str], value: object) -> str:
    raw = getattr(value, "value", value)
    if raw is None:
        return ""
    return table.get(str(raw), str(raw))


def format_area(area: object) -> str:
    """Área do Processo → rótulo do Access ("Direito do Trabalho"…); desconhecida → valor cru."""
    return _lookup_label(_AREA_LABELS, area)


def format_rito(rito: object) -> str:
    """Rito do Processo → rótulo do Access ("Ordinário"…); desconhecido → valor cru."""
    return _lookup_label(_RITO_LABELS, rito)
