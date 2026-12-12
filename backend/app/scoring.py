"""STUB (owner: P1). Replace with the full file from the guide."""
from .schemas import DomainInfo, Flag

W_LLM = 0.7
W_MODEL = 0.3


def fuse(llm, rules, domains, w_llm=W_LLM, model=None, w_model=W_MODEL) -> int:
    return int(rules if llm is None else llm)


def merge_flags(llm_flags: list[Flag], rule_flags: list[Flag]) -> list[Flag]:
    return sorted(llm_flags, key=lambda f: f.start)


def rules_explanation(score: int, flags: list[Flag], lang: str) -> str:
    return "Stub explanation."
