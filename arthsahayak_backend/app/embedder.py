"""Small-footprint sentence embedder: ONNX Runtime + SentencePiece, no FastEmbed, no PyTorch.

It reproduces FastEmbed's `paraphrase-multilingual-MiniLM-L12-v2` pipeline (tokenize with the model's
own SentencePiece vocabulary, truncate to 128 tokens, run the ONNX graph, mean-pool over real tokens),
so the saved classifier sees the vectors it was trained on. Two things keep it small:
- the ONNX weights are memory-mapped (see `model_store`): about 110 MB resident instead of 330 MB;
- the vocabulary is loaded by SentencePiece (about 55 MB) instead of the Hugging Face `tokenizers`
  JSON (about 290 MB). Token ids are mapped the way XLM-R does: <s>=0, <pad>=1, </s>=2, <unk>=3 and
  every other piece id + 1. On 4,500 test strings this gives the same ids as the Hugging Face tokenizer
  except in 4 rare tie-break cases (one token segmented differently), which moves a vector negligibly.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np

from app import model_store


class SlimEmbedder:
    def __init__(self, model_dir: str | Path | None = None):
        import onnxruntime as ort
        import sentencepiece

        model_dir = model_store.ensure_model(model_dir)
        config = json.loads((model_dir / "tokenizer_config.json").read_text(encoding="utf-8"))
        limits = [v for v in (config.get("model_max_length"), config.get("max_length")) if isinstance(v, int) and 0 < v < 10**6]
        self._max_tokens = min(limits) if limits else 128
        self._sp = sentencepiece.SentencePieceProcessor(model_file=str(model_dir / model_store.SPM_FILE))

        options = ort.SessionOptions()
        options.enable_cpu_mem_arena = False  # don't keep scratch buffers around between requests
        options.enable_mem_pattern = False
        options.intra_op_num_threads = 1
        options.inter_op_num_threads = 1
        self._session = ort.InferenceSession(str(model_dir / "model.onnx"), options, providers=["CPUExecutionProvider"])
        self._input_names = {i.name for i in self._session.get_inputs()}

    def tokenize(self, text: str) -> list[int]:
        """<s> pieces </s>, truncated to the model's limit (the two special tokens count towards it)."""
        pieces = [3 if i == 0 else i + 1 for i in self._sp.encode(text)]  # sp <unk>=0 -> 3, others shift by one
        return [0] + pieces[: self._max_tokens - 2] + [2]

    def embed(self, documents: list[str]) -> list[np.ndarray]:
        """One mean-pooled (not yet normalised) vector per document, like FastEmbed's `embed`."""
        vectors = []
        for text in documents:
            tokens = self.tokenize(text)
            ids = np.array([tokens], dtype=np.int64)
            mask = np.ones_like(ids)
            feed = {"input_ids": ids}
            if "attention_mask" in self._input_names:
                feed["attention_mask"] = mask
            if "token_type_ids" in self._input_names:
                feed["token_type_ids"] = np.zeros_like(ids)
            hidden = self._session.run(None, feed)[0]  # (1, tokens, 384)
            summed = np.sum(hidden, axis=1, where=mask[:, :, np.newaxis].astype(bool), dtype=np.float64)
            pooled = summed / np.maximum(np.sum(mask, axis=1, keepdims=True), 1e-9)
            vectors.append(pooled.astype(hidden.dtype, copy=False)[0])
        return vectors
