"""Helpers de criptografia AES-256-GCM (ADR-0009, decisão D2 2026-11-16).

Um único ponto de cifra/decifra para CPF/CNPJ em repouso.
Chave em variável de ambiente APP_CRYPTO_KEY: 32 bytes, base64.
Formato do token: "enc:v1:<base64(nonce || ciphertext+tag)>".
"""
import base64
import os
import secrets

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

_PREFIX = "enc:v1:"


def _load_key() -> bytes:
    raw = os.getenv("APP_CRYPTO_KEY")
    if not raw:
        raise RuntimeError(
            "APP_CRYPTO_KEY não definida. Gere 32 bytes aleatórios em base64 "
            "(ex.: `python -c 'import os,base64; print(base64.b64encode(os.urandom(32)).decode())'`)."
        )
    try:
        key = base64.b64decode(raw)
    except Exception as e:
        raise RuntimeError("APP_CRYPTO_KEY inválida: não é base64.") from e
    if len(key) != 32:
        raise RuntimeError("APP_CRYPTO_KEY deve ter 32 bytes após decode base64.")
    return key


def encrypt(plaintext: str) -> str:
    nonce = secrets.token_bytes(12)
    ct = AESGCM(_load_key()).encrypt(nonce, plaintext.encode("utf-8"), None)
    return _PREFIX + base64.b64encode(nonce + ct).decode("ascii")


def decrypt(token: str) -> str:
    if not is_encrypted(token):
        raise ValueError("valor não está cifrado no formato enc:v1:")
    raw = base64.b64decode(token[len(_PREFIX):])
    nonce, ct = raw[:12], raw[12:]
    return AESGCM(_load_key()).decrypt(nonce, ct, None).decode("utf-8")


def is_encrypted(value) -> bool:
    return isinstance(value, str) and value.startswith(_PREFIX)
