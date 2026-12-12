"""Lazy adapter around the existing scam model; heavy ML imports happen on first use."""
from functools import lru_cache

from app.services.scam_explanation import explain_prediction


@lru_cache(maxsize=1)
def _model_module():
    # Importing classifier_model loads OCR, embedding and classifier assets once.
    import classifier_model
    return classifier_model


def predict_text(message: str) -> dict:
    model = _model_module()
    prediction = model.predict_scam(message.strip())
    return {**prediction, **explain_prediction(message, prediction)}


def process_image(image_path: str) -> dict:
    model = _model_module()
    result = model.process_image(image_path)
    return {
        **result,
        **explain_prediction(result["translated_text"], result),
    }
