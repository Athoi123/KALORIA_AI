"""Shared Gemini call helper: retries transient errors and falls back across models.

Free-tier quotas are enforced per model, so when one model returns 429/503 the
next model in the chain is tried. Override the chain with GEMINI_MODELS
(comma-separated, in priority order).
"""

import os


DEFAULT_MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.6-flash"]

_RETRYABLE = ("503", "UNAVAILABLE", "429", "RESOURCE_EXHAUSTED", "TIMEOUT", "TIMED OUT", "DEADLINE", "404", "NOT_FOUND")


def model_chain() -> list:
    env = os.getenv("GEMINI_MODELS", "")
    models = [m.strip() for m in env.split(",") if m.strip()]
    return models or DEFAULT_MODELS


def generate_with_fallback(client, contents, config=None):
    """Call generate_content, moving to the next model on transient/quota errors."""
    last_error = None

    for model in model_chain():
        try:
            response = client.models.generate_content(model=model, contents=contents, config=config)
            if not (getattr(response, "parsed", None) or (response.text or "").strip()):
                raise ValueError("Empty model response")
            return response
        except Exception as exc:
            last_error = exc
            code = getattr(exc,"code",None)
            print(f"Gemini {model}: {type(exc).__name__} ({code})")
            if not any(token in str(exc).upper() for token in _RETRYABLE) and code not in (404,429,500,502,503,504):
                raise
    raise RuntimeError("No available Gemini model") from last_error
