"""Lazy adapter around the existing scam model; heavy ML imports happen on first use."""
import logging
import os
import threading
from functools import lru_cache

from app.services import vision_reader
from app.services.scam_explanation import explain_prediction

logger = logging.getLogger(__name__)
_LOAD_LOCK = threading.Lock()


@lru_cache(maxsize=1)
def _model_module():
    # Importing classifier_model is cheap; the embedding model and classifier load on first use (see warm_up).
    import classifier_model
    return classifier_model


def warm_up() -> None:
    """Load the embedding model and classifier now, so the first real request isn't slow.

    Loading memory-maps the embedding model (a few seconds). The lock stops a warm-up and
    a request from loading it twice. If the model files are missing they are downloaded first.
    """
    model = _model_module()
    with _LOAD_LOCK:
        model._load_models()


def predict_text(message: str) -> dict:
    warm_up()
    model = _model_module()
    prediction = model.predict_scam(message.strip())
    return {**prediction, **explain_prediction(message, prediction)}


def process_image(image_path: str) -> dict:
    """Screenshot -> English text -> scam prediction.

    By default Gemini reads and translates the picture (no local OCR, so it fits a 512 MB host).
    Set OCR_ENGINE=easyocr to use the original EasyOCR + translate pipeline (needs `requirements-ocr.txt`).
    """
    warm_up()
    model = _model_module()
    if os.getenv("OCR_ENGINE", "gemini").strip().lower() == "easyocr":
        result = model.process_image(image_path)
        return {**result, **explain_prediction(result["translated_text"], result)}

    text = vision_reader.read_screenshot(image_path)
    cleaned = model.remove_timestamps(text)
    if not cleaned:
        raise ValueError("No text detected in the image.")
    result = {"original_text": text, "cleaned_text": cleaned, "translated_text": cleaned, **model.predict_scam(cleaned)}
    return {**result, **explain_prediction(cleaned, result)}
