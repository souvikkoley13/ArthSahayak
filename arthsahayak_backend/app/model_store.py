"""Fetch the embedding model and convert it so it fits in a 512 MB host.

The classifier was trained on `paraphrase-multilingual-MiniLM-L12-v2` embeddings. That ONNX model is
one 224 MB file whose biggest tensor (the 250k-word embedding table, 192 MB) normally gets copied
into RAM. Re-writing the tensors into a side file ("external data") lets ONNX Runtime memory-map
them instead: only the pages a request touches are loaded, and the resident size drops from about
330 MB to about 150 MB. The weights are byte-for-byte the same, so the embeddings are identical.

`convert_to_external_data` edits the protobuf directly (standard library only, a few MB of RAM), so
it also runs inside a small build container where `onnx.load` (about 500 MB) might not.
"""
from __future__ import annotations

import logging
import mmap
import os
import shutil
from pathlib import Path

logger = logging.getLogger(__name__)

REPO_ID = "Qdrant/paraphrase-multilingual-MiniLM-L12-v2-onnx-Q"  # the model FastEmbed uses for this name
REVISION = "faf4aa4225822f3bc6376869cb1164e8e3feedd0"
MODEL_FILE = "model_optimized.onnx"
SMALL_FILES = ("tokenizer_config.json", "config.json")
# The Hugging Face `tokenizer.json` for this model needs ~290 MB of RAM once loaded (250k-piece vocabulary);
# SentencePiece loads the same vocabulary from the original model file in ~55 MB.
SPM_REPO_ID = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
SPM_REVISION = "e8f8c211226b894fcb81acc59f3b34ba3efd5f42"
SPM_FILE = "sentencepiece.bpe.model"
DATA_NAME = "model.onnx.data"
DEFAULT_DIR = Path(__file__).resolve().parents[1] / "models" / "minilm"


# ---------------------------------------------------------------- protobuf wire helpers

def _read_varint(buf, pos: int) -> tuple[int, int]:
    result = shift = 0
    while True:
        b = buf[pos]
        pos += 1
        result |= (b & 0x7F) << shift
        if not b & 0x80:
            return result, pos
        shift += 7


def _varint(n: int) -> bytes:
    out = bytearray()
    while True:
        b = n & 0x7F
        n >>= 7
        out.append(b | (0x80 if n else 0))
        if not n:
            return bytes(out)


def _walk(buf, start: int, end: int):
    """Yield (field_number, wire_type, field_start, value_start, value_end) for each field in buf[start:end]."""
    pos = start
    while pos < end:
        field_start = pos
        key, pos = _read_varint(buf, pos)
        field, wire = key >> 3, key & 7
        if wire == 0:
            value_start = pos
            _, pos = _read_varint(buf, pos)
            value_end = pos
        elif wire == 2:
            length, pos = _read_varint(buf, pos)
            value_start, value_end = pos, pos + length
            pos = value_end
        elif wire == 1:
            value_start, value_end = pos, pos + 8
            pos = value_end
        elif wire == 5:
            value_start, value_end = pos, pos + 4
            pos = value_end
        else:
            raise ValueError(f"unsupported protobuf wire type {wire}")
        if pos > end:
            raise ValueError("truncated protobuf field")
        yield field, wire, field_start, value_start, value_end


def _len_field(field: int, payload: bytes) -> bytes:
    return _varint(field << 3 | 2) + _varint(len(payload)) + payload


def _string_entry(key: str, value: str) -> bytes:  # onnx StringStringEntryProto
    return _len_field(1, key.encode()) + _len_field(2, value.encode())


# ---------------------------------------------------------------- conversion

def convert_to_external_data(src: Path, dst_model: Path, data_name: str = DATA_NAME,
                             min_bytes: int = 1024, align: int = 4096) -> int:
    """Rewrite `src` as `dst_model` plus a data file beside it; returns the number of tensors moved.

    ModelProto.graph (field 7) -> GraphProto.initializer (field 5) -> TensorProto.raw_data (field 9)
    is moved to the data file and replaced by external_data (13) entries and data_location (14).
    """
    dst_model.parent.mkdir(parents=True, exist_ok=True)
    data_path = dst_model.parent / data_name
    moved = 0
    with open(src, "rb") as f, mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as buf, open(data_path, "wb") as data:

        def tensor(vs: int, ve: int) -> bytes:
            nonlocal moved
            raw_span = None
            kept: list[bytes] = []
            for field, wire, fs, v0, v1 in _walk(buf, vs, ve):
                if field == 9 and wire == 2 and v1 - v0 >= min_bytes:
                    raw_span = (v0, v1)
                else:
                    kept.append(bytes(buf[fs:(v1 if wire != 2 else v1)]))
            if raw_span is None:
                return b"".join(kept)
            offset = data.tell()
            pad = (-offset) % align
            data.write(b"\0" * pad)
            offset += pad
            for chunk_start in range(raw_span[0], raw_span[1], 1 << 24):
                data.write(buf[chunk_start:min(chunk_start + (1 << 24), raw_span[1])])
            length = raw_span[1] - raw_span[0]
            moved += 1
            external = b"".join(_len_field(13, _string_entry(k, v)) for k, v in
                                (("location", data_name), ("offset", str(offset)), ("length", str(length))))
            return b"".join(kept) + external + _varint(14 << 3) + _varint(1)  # data_location = EXTERNAL

        def graph(vs: int, ve: int) -> bytes:
            parts: list[bytes] = []
            for field, wire, fs, v0, v1 in _walk(buf, vs, ve):
                parts.append(_len_field(5, tensor(v0, v1)) if field == 5 and wire == 2 else bytes(buf[fs:v1]))
            return b"".join(parts)

        out: list[bytes] = []
        for field, wire, fs, v0, v1 in _walk(buf, 0, len(buf)):
            out.append(_len_field(7, graph(v0, v1)) if field == 7 and wire == 2 else bytes(buf[fs:v1]))
    dst_model.write_bytes(b"".join(out))
    return moved


# ---------------------------------------------------------------- download

def model_ready(model_dir: Path) -> bool:
    return all((model_dir / n).is_file() for n in ("model.onnx", DATA_NAME, SPM_FILE, *SMALL_FILES))


def ensure_model(model_dir: str | os.PathLike | None = None, force: bool = False) -> Path:
    """Return the directory holding the converted model, downloading and converting it first if needed."""
    model_dir = Path(model_dir or os.getenv("EMBEDDING_MODEL_DIR") or DEFAULT_DIR)
    if model_ready(model_dir) and not force:
        return model_dir
    from huggingface_hub import hf_hub_download  # build/dev time only

    logger.info("Fetching %s into %s (one-off, about 240 MB)", REPO_ID, model_dir)
    model_dir.mkdir(parents=True, exist_ok=True)
    scratch = model_dir / "_download"
    try:
        for name in SMALL_FILES:
            shutil.copyfile(hf_hub_download(REPO_ID, name, revision=REVISION, local_dir=scratch), model_dir / name)
        shutil.copyfile(hf_hub_download(SPM_REPO_ID, SPM_FILE, revision=SPM_REVISION, local_dir=scratch), model_dir / SPM_FILE)
        raw = Path(hf_hub_download(REPO_ID, MODEL_FILE, revision=REVISION, local_dir=scratch))
        moved = convert_to_external_data(raw, model_dir / "model.onnx")
        logger.info("Moved %d tensors to %s", moved, DATA_NAME)
    finally:
        shutil.rmtree(scratch, ignore_errors=True)
    return model_dir
