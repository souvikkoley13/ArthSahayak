"""Tests for the pieces that let the API run in 512 MB: Gemini screenshot reading, the model store
converter and the slim embedder.

Tests that need the real model files or optional packages skip themselves (CI has neither).
"""
import os
import sys
import types
from pathlib import Path

import pytest

from app.services import scam_service, vision_reader

MODEL_DIR = Path(os.getenv("EMBEDDING_MODEL_DIR") or Path(__file__).resolve().parents[1] / "models" / "minilm")


# ---------- Gemini screenshot reading ----------

class FakeClient:
    """Stands in for google.genai.Client: `outcomes` are returned/raised in order, one per call."""

    def __init__(self, outcomes):
        self.outcomes, self.models_used = list(outcomes), []
        self.models = self

    def generate_content(self, model, contents, config):
        self.models_used.append(model)
        outcome = self.outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return types.SimpleNamespace(text=outcome)


class ApiErr(Exception):
    def __init__(self, code):
        super().__init__(f"HTTP {code}")
        self.code = code


@pytest.fixture
def fake_classifier(monkeypatch):
    """A fake `classifier_model` module so no model, key or network is needed."""
    module = types.ModuleType("classifier_model")
    module.client = None
    module._get_gemini_client = lambda: module.client
    module._load_models = lambda: None
    module.remove_timestamps = lambda t: " ".join(t.replace("11:30 AM", "").split())
    module.predict_scam = lambda t: {"prediction": "SCAM", "scam_probability": 91.0, "risk": "VERY HIGH"}
    monkeypatch.setitem(sys.modules, "classifier_model", module)
    scam_service._model_module.cache_clear()
    yield module
    scam_service._model_module.cache_clear()


@pytest.fixture
def png(tmp_path):
    path = tmp_path / "shot.png"
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + b"0" * 16)
    return str(path)


def test_screenshot_text_is_returned(fake_classifier, png):
    fake_classifier.client = FakeClient(["  Pay ₹499 fee now  "])
    assert vision_reader.read_screenshot(png) == "Pay ₹499 fee now"
    assert fake_classifier.client.models_used == ["gemini-3.5-flash-lite"]


@pytest.mark.parametrize("reply", ["NO_TEXT", "no_text", "", "   "])
def test_picture_without_text_is_a_value_error(fake_classifier, png, reply):
    fake_classifier.client = FakeClient([reply])
    with pytest.raises(ValueError, match="No text"):
        vision_reader.read_screenshot(png)


def test_busy_primary_model_falls_back_to_the_second(fake_classifier, png):
    fake_classifier.client = FakeClient([ApiErr(429), "hello"])
    assert vision_reader.read_screenshot(png) == "hello"
    assert fake_classifier.client.models_used == ["gemini-3.5-flash-lite", "gemini-3.5-flash"]


def test_bad_request_is_not_retried_and_total_failure_is_a_runtime_error(fake_classifier, png):
    fake_classifier.client = FakeClient([ApiErr(400)])
    with pytest.raises(RuntimeError):
        vision_reader.read_screenshot(png)
    assert len(fake_classifier.client.models_used) == 1
    fake_classifier.client = FakeClient([ApiErr(503), ApiErr(500)])
    with pytest.raises(RuntimeError):
        vision_reader.read_screenshot(png)


def test_process_image_uses_gemini_by_default(fake_classifier, monkeypatch, png):
    monkeypatch.delenv("OCR_ENGINE", raising=False)
    monkeypatch.setattr(vision_reader, "read_screenshot", lambda p: "11:30 AM Pay ₹499 registration fee now")
    result = scam_service.process_image(png)
    assert result["translated_text"] == "Pay ₹499 registration fee now"  # timestamp removed
    assert result["original_text"].startswith("11:30 AM")
    assert result["prediction"] == "SCAM" and result["scam_probability"] == 91.0 and result["signals"] is not None


def test_process_image_can_still_use_easyocr(fake_classifier, monkeypatch, png):
    monkeypatch.setenv("OCR_ENGINE", "easyocr")
    fake_classifier.process_image = lambda p: {
        "original_text": "o", "cleaned_text": "c", "translated_text": "legacy", "prediction": "LEGIT",
        "scam_probability": 5.0, "risk": "VERY LOW"}
    monkeypatch.setattr(vision_reader, "read_screenshot", lambda p: pytest.fail("Gemini must not be used"))
    assert scam_service.process_image(png)["translated_text"] == "legacy"


def test_empty_after_cleaning_is_a_value_error(fake_classifier, monkeypatch, png):
    monkeypatch.setattr(vision_reader, "read_screenshot", lambda p: "11:30 AM")
    with pytest.raises(ValueError):
        scam_service.process_image(png)


# ---------- model store: external-data conversion ----------

def test_conversion_moves_big_tensors_out_and_keeps_results(tmp_path):
    onnx = pytest.importorskip("onnx")
    ort = pytest.importorskip("onnxruntime")
    import numpy as np
    from onnx import TensorProto, helper, numpy_helper

    from app import model_store

    big = np.arange(5000, dtype=np.float32).reshape(50, 100)
    small = np.ones((1, 100), dtype=np.float32)
    graph = helper.make_graph(
        [helper.make_node("Add", ["X", "BIG"], ["T"]), helper.make_node("Add", ["T", "SMALL"], ["Y"])],
        "g",
        [helper.make_tensor_value_info("X", TensorProto.FLOAT, [50, 100])],
        [helper.make_tensor_value_info("Y", TensorProto.FLOAT, [50, 100])],
        [numpy_helper.from_array(big, "BIG"), numpy_helper.from_array(small, "SMALL")],
    )
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 13)])
    model.ir_version = 8
    src, dst = tmp_path / "src.onnx", tmp_path / "out" / "model.onnx"
    src.write_bytes(model.SerializeToString())

    assert model_store.convert_to_external_data(src, dst) == 1  # only BIG is over the 1 KB threshold

    converted = onnx.load(str(dst), load_external_data=False)
    tensors = {t.name: t for t in converted.graph.initializer}
    assert tensors["BIG"].data_location == TensorProto.EXTERNAL and not tensors["BIG"].raw_data
    entries = {e.key: e.value for e in tensors["BIG"].external_data}
    assert entries["location"] == "model.onnx.data" and int(entries["offset"]) % 4096 == 0
    assert int(entries["length"]) == big.nbytes
    assert tensors["SMALL"].raw_data and not tensors["SMALL"].external_data  # small tensors stay inline

    x = np.random.default_rng(0).standard_normal((50, 100)).astype(np.float32)
    options = ort.SessionOptions()
    want = ort.InferenceSession(str(src), options, providers=["CPUExecutionProvider"]).run(None, {"X": x})[0]
    got = ort.InferenceSession(str(dst), options, providers=["CPUExecutionProvider"]).run(None, {"X": x})[0]
    assert np.array_equal(want, got)


# ---------- slim embedder (needs the converted model on disk) ----------

needs_model = pytest.mark.skipif(not (MODEL_DIR / "model.onnx").exists(), reason="run scripts/fetch_models.py first")


@needs_model
def test_tokenizer_matches_the_huggingface_tokenizer():
    pytest.importorskip("onnxruntime")
    pytest.importorskip("sentencepiece")
    from app.embedder import SlimEmbedder

    emb = SlimEmbedder(MODEL_DIR)
    assert emb.tokenize("Hello world") == [0, 35378, 8999, 2]
    assert emb.tokenize("Pay ₹499 registration fee now!") == [0, 17166, 87316, 617, 5046, 164498, 114498, 5036, 38, 2]
    assert emb.tokenize("नमस्ते दोस्तों") == [0, 68700, 97883, 99154, 2]
    assert emb.tokenize("") == [0, 2]
    long = emb.tokenize("word " * 500)
    assert len(long) == 128 and long[0] == 0 and long[-1] == 2


@needs_model
def test_embedding_shape_and_classifier_probability_are_stable():
    pytest.importorskip("onnxruntime")
    pytest.importorskip("sentencepiece")
    pytest.importorskip("sklearn")
    pytest.importorskip("joblib")
    import numpy as np

    from app.embedder import SlimEmbedder

    vec = SlimEmbedder(MODEL_DIR).embed(["Pay ₹499 registration fee to join"])[0]
    assert vec.shape == (384,) and np.isfinite(vec).all()

    import classifier_model  # the real one: golden values from the original FastEmbed pipeline

    priya = "Hi Priya! Work from home job: like YouTube videos and earn ₹2,500 per day. Pay ₹499 registration fee to join. DM us on Telegram now, only 10 seats left! Register at earn-daily.xyz/join"
    real = "Hi, this is the HR team at Nimbus Labs. You have an interview on Monday 11 AM for the SDE internship. Stipend 25,000 per month. Please confirm on this email."
    assert classifier_model.predict_scam(priya)["scam_probability"] == pytest.approx(99.69, abs=0.05)
    assert classifier_model.predict_scam(real)["scam_probability"] == pytest.approx(23.95, abs=0.05)
