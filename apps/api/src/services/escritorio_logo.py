"""Validação do logo do Escritório: conteúdo real PNG/JPEG, no máximo 2 MB."""
import io

LOGO_MAX_BYTES = 2 * 1024 * 1024

_CONTENT_TYPES = {"PNG": "image/png", "JPEG": "image/jpeg"}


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
