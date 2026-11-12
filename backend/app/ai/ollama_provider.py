"""Ollama AI provider implementation.

Connects to a locally running Ollama server.
Supports qwen3:14b (preferred) and qwen3:4b (fallback).
All Ollama-specific logic is confined to this module.
"""
import os
from typing import List, Optional

import httpx

from app.ai.provider import AIProvider
from app.ai.exceptions import AIUnavailableError, AIModelNotFoundError

# Supported models in preference order (supports Qwen, Llama 3, Mistral, CodeLlama, Phi, etc.)
PREFERRED_MODELS = [
    "qwen3:14b", "qwen3:4b",
    "llama3:8b", "llama3", "llama3.1", "llama3.2",
    "mistral:7b", "mistral",
    "qwen2.5:7b", "qwen2.5:14b", "qwen2.5", "qwen2",
    "codellama", "deepseek-r1", "phi3", "llama2",
]


class OllamaProvider(AIProvider):
    """Ollama HTTP client with automatic model selection."""

    def __init__(
        self,
        base_url: Optional[str] = None,
        model_preference: Optional[str] = None,
        timeout: int = 120,
    ):
        self.base_url = (base_url or os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")).rstrip("/")
        self.model_preference = model_preference or os.getenv("OLLAMA_MODEL_PREFERENCE", "auto")
        self.timeout = timeout
        self._selected_model: Optional[str] = None
        self._available_models: Optional[List[str]] = None

    def _fetch_models(self) -> List[str]:
        """Fetch list of available models from Ollama."""
        urls_to_try = [self.base_url]
        if "localhost" in self.base_url or "127.0.0.1" in self.base_url:
            urls_to_try.append(self.base_url.replace("localhost", "host.docker.internal").replace("127.0.0.1", "host.docker.internal"))
        elif "host.docker.internal" in self.base_url:
            urls_to_try.append(self.base_url.replace("host.docker.internal", "localhost"))

        last_error = None
        for candidate_url in urls_to_try:
            try:
                resp = httpx.get(f"{candidate_url}/api/tags", timeout=5)
                resp.raise_for_status()
                data = resp.json()
                self.base_url = candidate_url
                return [m["name"] for m in data.get("models", [])]
            except httpx.ConnectError as e:
                last_error = f"Cannot connect to Ollama at {candidate_url}"
            except httpx.TimeoutException:
                last_error = f"Ollama connection timed out at {candidate_url}"
            except Exception as exc:
                last_error = f"Ollama error: {exc}"

        raise AIUnavailableError(last_error or f"Cannot connect to Ollama at {self.base_url}")

    def _select_model(self, available: List[str]) -> str:
        """Select the best available model based on preference."""
        if not available:
            raise AIModelNotFoundError("No models installed in Ollama. Run: ollama pull llama3:8b (or mistral / qwen2.5)")

        if self.model_preference != "auto":
            # Explicit model preference
            for model in available:
                if model == self.model_preference or model.startswith(self.model_preference + ":"):
                    return model
            raise AIModelNotFoundError(
                f"Configured model '{self.model_preference}' not found in Ollama. "
                f"Available: {available}"
            )

        # Auto selection: match against PREFERRED_MODELS
        for preferred in PREFERRED_MODELS:
            for model in available:
                if model == preferred or model.startswith(preferred.split(":")[0] + ":"):
                    return model

        # Fallback to the first installed model in Ollama if none from preferred matched
        if available:
            return available[0]

        raise AIModelNotFoundError(
            f"No supported model found. Supported: {PREFERRED_MODELS}. "
            f"Available in Ollama: {available}. "
            f"Run: ollama pull llama3:8b"
        )

    def is_available(self) -> bool:
        try:
            self._available_models = self._fetch_models()
            self._select_model(self._available_models)
            return True
        except (AIUnavailableError, AIModelNotFoundError):
            return False

    def get_available_models(self) -> List[str]:
        if self._available_models is None:
            try:
                self._available_models = self._fetch_models()
            except AIUnavailableError:
                return []
        return self._available_models

    def get_selected_model(self) -> str:
        if self._selected_model is None:
            available = self.get_available_models()
            self._selected_model = self._select_model(available)
        return self._selected_model

    def chat(self, prompt: str, temperature: float = 0.1) -> str:
        """Send a prompt to Ollama and return the response text."""
        model = self.get_selected_model()
        payload = {
            "model": model,
            "prompt": prompt,
            "stream": False,
            "options": {
                "temperature": temperature,
                "num_predict": 4096,
            },
        }
        try:
            resp = httpx.post(
                f"{self.base_url}/api/generate",
                json=payload,
                timeout=self.timeout,
            )
            resp.raise_for_status()
            data = resp.json()
            return data.get("response", "")
        except httpx.ConnectError:
            raise AIUnavailableError(f"Cannot connect to Ollama at {self.base_url}")
        except httpx.TimeoutException:
            raise AIUnavailableError(f"Ollama request timed out (>{self.timeout}s)")
        except Exception as exc:
            raise AIUnavailableError(f"Ollama request failed: {exc}")
