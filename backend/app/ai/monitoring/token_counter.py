"""
Token Usage Counter and Estimator for AI Invocations.
"""
from typing import Tuple


class TokenCounter:
    """Estimates and counts token consumption across prompts and completions."""

    @staticmethod
    def estimate_tokens(text: str) -> int:
        """
        Estimates token count (~4 characters per token for English logistics data).
        """
        if not text:
            return 0
        return max(1, len(text) // 4)

    @classmethod
    def calculate_call_tokens(cls, prompt: str, completion: str) -> Tuple[int, int, int]:
        """
        Returns: (prompt_tokens: int, completion_tokens: int, total_tokens: int)
        """
        p_tokens = cls.estimate_tokens(prompt)
        c_tokens = cls.estimate_tokens(completion)
        return p_tokens, c_tokens, p_tokens + c_tokens
