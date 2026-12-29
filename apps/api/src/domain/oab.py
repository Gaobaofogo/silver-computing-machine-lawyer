"""Forma normal da inscrição na OAB, usada nas buscas do DJEN.

Dígitos sem pontos nem zeros à esquerda, mais a letra opcional: "12345", "12345-A".
A letra nunca é descartada, porque "12345" e "12345-A" são inscrições diferentes.
"""
from dataclasses import dataclass
import re

from apps.api.src.models.cliente import UF

_NUMERO = re.compile(r"0*([1-9][0-9]*)-?([A-Z]?)")


@dataclass(frozen=True, order=True)
class OabNormal:
    numero: str
    uf: str

    @classmethod
    def ler(cls, numero: str | None, uf: str | None) -> "OabNormal | None":
        """A OAB na forma normal, ou None se não dá para ler."""
        achado = _NUMERO.fullmatch(re.sub(r"[.\s]", "", numero or "").upper())
        uf = (uf or "").strip().upper()
        if achado is None or uf not in UF.__members__:
            return None
        digitos, letra = achado.groups()
        return cls(f"{digitos}-{letra}" if letra else digitos, uf)

    @classmethod
    def da_chave(cls, chave: str) -> "OabNormal":
        """Inverso de `str(oab)`: "12345-A/CE"."""
        numero, uf = chave.split("/")
        return cls(numero, uf)

    def __str__(self) -> str:
        return f"{self.numero}/{self.uf}"

    @property
    def grafias(self) -> list[str]:
        """Como os tribunais escrevem o número: com letra, "12345-A" e "12345A"."""
        return [self.numero, self.numero.replace("-", "")] if "-" in self.numero else [self.numero]
