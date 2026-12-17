"""Schema Pydantic — Seções de um Documento do Escritório (ADR-0014; spec
escritorio-secoes-dos-documentos, seção API).

O PUT troca a lista inteira; `contratado` (CONTRATADO em texto formatado) só
vale para o documento que o tem (`DocumentoEscritorio.tem_contratado`), regra
conferida por `check_documento`, já que o documento vem do caminho.
"""
import json

from pydantic import BaseModel, ConfigDict, field_validator, model_validator
from pydantic_core import PydanticCustomError

from apps.api.src.models.escritorio import DocumentoEscritorio
from apps.api.src.services import texto_formatado

MAX_SECOES = 50
MAX_TITULO = 200
MAX_CORPO_BYTES = 200 * 1024


class ContratadoForaDoContrato(ValueError):
    """`contratado` enviado para um documento sem CONTRATADO; a mensagem é a que a API devolve."""

    def __init__(self) -> None:
        super().__init__("contratado só é aceito no documento contrato")


def _invalid(message: str) -> PydanticCustomError:
    """Erro de validação cuja `msg` é só `message`, sem o prefixo "Value error, "
    que o Pydantic põe nos `ValueError` (a tela mostra a `msg` como veio)."""
    return PydanticCustomError("documento_escritorio", "{message}", {"message": message})


def _validate_corpo(corpo: dict | None, name: str) -> dict | None:
    """Limite de tamanho (JSON serializado) + allowlist do texto formatado."""
    if corpo is None:
        return None
    size = len(json.dumps(corpo, ensure_ascii=False, separators=(",", ":")).encode())
    if size > MAX_CORPO_BYTES:
        raise _invalid(f"{name} acima de 200 KB")
    try:
        return texto_formatado.validate(corpo)
    except texto_formatado.TextoFormatadoInvalido as exc:
        raise _invalid(str(exc)) from exc


class SecaoSchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    titulo: str | None = None
    corpo: dict | None = None

    @field_validator("titulo")
    @classmethod
    def strip_titulo(cls, v: str | None) -> str | None:
        v = (v or "").strip() or None
        if v is not None and len(v) > MAX_TITULO:
            raise _invalid(f"título da Seção acima de {MAX_TITULO} caracteres")
        return v

    @field_validator("corpo")
    @classmethod
    def validate_corpo(cls, v: dict | None) -> dict | None:
        return _validate_corpo(v, "corpo da Seção")

    @model_validator(mode="after")
    def require_titulo_or_corpo(self) -> "SecaoSchema":
        if self.titulo is None and self.corpo is None:
            raise _invalid("Seção sem título ou corpo")
        return self


class DocumentoEscritorioSchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    secoes: list[SecaoSchema]
    contratado: dict | None = None

    @field_validator("secoes", mode="before")
    @classmethod
    def limit_secoes(cls, v):
        if isinstance(v, list) and len(v) > MAX_SECOES:
            raise _invalid(f"no máximo {MAX_SECOES} Seções por documento")
        return v

    @field_validator("contratado")
    @classmethod
    def validate_contratado(cls, v: dict | None) -> dict | None:
        return _validate_corpo(v, "contratado")

    def check_documento(self, documento: DocumentoEscritorio) -> None:
        """Levanta `ContratadoForaDoContrato` se `contratado` veio para documento sem CONTRATADO."""
        if not documento.tem_contratado and "contratado" in self.model_fields_set:
            raise ContratadoForaDoContrato()
