"""AI-specific exceptions."""


class AIUnavailableError(Exception):
    """Raised when the AI provider (Ollama) is not reachable."""
    pass


class AIModelNotFoundError(Exception):
    """Raised when no supported model is available in Ollama."""
    pass


class AIOutputParseError(Exception):
    """Raised when the AI output cannot be parsed into a valid structure."""
    pass
