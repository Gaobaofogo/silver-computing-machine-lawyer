"""Validação do logo do Escritório: conteúdo real PNG/JPEG, no máximo 2 MB."""
import io
from dataclasses import dataclass
from typing import Protocol

LOGO_MAX_BYTES = 2 * 1024 * 1024

_CONTENT_TYPES = {"PNG": "image/png", "JPEG": "image/jpeg"}


class LogoTooLarge(ValueError):
    """O arquivo passa de `LOGO_MAX_BYTES`."""

    def __init__(self) -> None:
        super().__init__("logo excede 2 MB")


class LogoNotImage(ValueError):
    """O conteúdo não decodifica como PNG nem JPEG."""

    def __init__(self) -> None:
        super().__init__("logo deve ser PNG ou JPEG")


@dataclass(frozen=True)
class Logo:
    data: bytes
    content_type: str


class _AsyncReadable(Protocol):
    async def read(self, size: int = -1) -> bytes: ...


async def read_logo(arquivo: _AsyncReadable) -> Logo:
    """Lê o upload (no máximo `LOGO_MAX_BYTES` + 1 bytes) e valida o conteúdo.

    Levanta `LogoTooLarge` ou `LogoNotImage`; a mensagem é a que a API devolve.
    """
    data = await arquivo.read(LOGO_MAX_BYTES + 1)
    if len(data) > LOGO_MAX_BYTES:
        raise LogoTooLarge()
    content_type = logo_content_type(data)
    if content_type is None:
        raise LogoNotImage()
    return Logo(data, content_type)


def logo_content_type(data: bytes) -> str | None:
    """Content type do logo se os bytes decodificam como PNG ou JPEG, senão None.

    Ignora extensão e content type declarados: só o conteúdo conta.
    """
    from PIL import Image, UnidentifiedImageError

    try:
        with Image.open(io.BytesIO(data)) as img:
            fmt = img.format
            img.verify()
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError):
        return None
    return _CONTENT_TYPES.get(fmt)
