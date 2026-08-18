"""Abstract AI provider base class."""
from abc import ABC, abstractmethod
from typing import List


class AIProvider(ABC):
    """Abstract base for AI providers. Currently only OllamaProvider is implemented."""

    @abstractmethod
    def is_available(self) -> bool:
        """Check if the provider is reachable."""
        ...

    @abstractmethod
    def get_available_models(self) -> List[str]:
        """Return list of available model names."""
        ...

    @abstractmethod
    def get_selected_model(self) -> str:
        """Return the model that will be used (after auto-selection)."""
        ...

    @abstractmethod
    def chat(self, prompt: str, temperature: float = 0.1) -> str:
        """Send a prompt and return the response text."""
        ...
