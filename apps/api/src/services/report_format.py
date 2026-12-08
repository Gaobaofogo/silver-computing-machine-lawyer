"""Formatadores puros de exibição para relatórios no padrão Access.

Reutilizáveis pela Declaração de Hipossuficiência e pela Procuração por Cliente.
Recebem valores já decifrados e devolvem strings prontas para o PDF
(string vazia quando o valor está ausente).
"""
from apps.api.src.models.cliente import EstadoCivil


def _digitos(valor) -> str:
    return "".join(c for c in str(valor or "") if c.isdigit())


def formatar_cpf(cpf) -> str:
    """11 dígitos → 000.000.000-00; qualquer outra coisa → só os dígitos."""
    d = _digitos(cpf)
    if len(d) == 11:
        return f"{d[:3]}.{d[3:6]}.{d[6:9]}-{d[9:]}"
    return d


def formatar_telefone(telefone) -> str:
    """11 dígitos → (DD) 9XXXX-XXXX; 10 dígitos → (DD) XXXX-XXXX; senão como está."""
    d = _digitos(telefone)
    if len(d) == 11:
        return f"({d[:2]}) {d[2:7]}-{d[7:]}"
    if len(d) == 10:
        return f"({d[:2]}) {d[2:6]}-{d[6:]}"
    return (telefone or "").strip()


_ESTADO_CIVIL_NEUTRO = {
    EstadoCivil.SOLTEIRO: "Solteiro(a)",
    EstadoCivil.CASADO: "Casado(a)",
    EstadoCivil.DIVORCIADO: "Divorciado(a)",
    EstadoCivil.VIUVO: "Viúvo(a)",
    EstadoCivil.SEPARADO_JUDICIALMENTE: "Separado(a) Judicialmente",
}


def formatar_estado_civil(estado_civil) -> str:
    """EstadoCivil → nomenclatura neutra do Access (Casado(a), Solteiro(a)…)."""
    if estado_civil is None:
        return ""
    try:
        return _ESTADO_CIVIL_NEUTRO[EstadoCivil(estado_civil)]
    except ValueError:
        return str(estado_civil)


def formatar_endereco(endereco) -> str:
    """"Logradouro, Número - Bairro - Cidade - UF - CEP - Complemento".

    Partes vazias são omitidas junto com o separador; CEP só com dígitos.
    """
    if not endereco:
        return ""
    if not isinstance(endereco, dict):
        endereco = endereco.model_dump() if hasattr(endereco, "model_dump") else dict(endereco)

    def parte(chave):
        v = endereco.get(chave)
        v = getattr(v, "value", v)
        return str(v).strip() if v else ""

    cabeca = ", ".join(p for p in (parte("logradouro"), parte("numero")) if p)
    partes = [cabeca, parte("bairro"), parte("cidade"), parte("uf"),
              _digitos(endereco.get("cep")), parte("complemento")]
    return " - ".join(p for p in partes if p)


def formatar_contato_escritorio(telefone) -> str:
    """"Telefone {telefone}", ou vazio quando o Escritório não tem telefone."""
    tel = formatar_telefone(telefone)
    return f"Telefone {tel}" if tel else ""
