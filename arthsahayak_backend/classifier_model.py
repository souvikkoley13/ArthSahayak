
import os
import re
import json
import joblib
from dotenv import load_dotenv

import numpy as np

from google import genai


load_dotenv()


# ==========================================
# CONFIGURATION / LAZY MODEL INITIALIZATION
# ==========================================

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH = os.getenv("SCAM_MODEL_PATH", os.path.join(BASE_DIR, "scam_classifier.pkl"))
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
USE_GPU = os.getenv("USE_GPU", "false").strip().lower() in {"1", "true", "yes"}

reader = None
client = None
embedding_model = None
classifier = None
encoder = None


def _load_ocr():
    """Load the OCR reader once. Only screenshots need it, so text checks never pay for it."""
    global reader

    if reader is None:
        import easyocr  # imported here so the text path works without EasyOCR/PyTorch loaded

        print("Loading OCR model...")
        reader = easyocr.Reader(["en", "hi", "mr"], gpu=USE_GPU)


def _load_models():
    """Load the embedding model and classifier once, on first request rather than API import."""
    global client, embedding_model, classifier, encoder

    if embedding_model is None:
        print("Loading embedding model...")
        from app.embedder import SlimEmbedder  # memory-mapped ONNX model, see app/embedder.py

        embedding_model = SlimEmbedder()

    if classifier is None or encoder is None:
        if not os.path.isfile(MODEL_PATH):
            raise FileNotFoundError(
                f"Scam model file not found. Place scam_classifier.pkl at {MODEL_PATH} "
                "or set SCAM_MODEL_PATH."
            )
        print("Loading scam classifier...")
        with open(MODEL_PATH, "rb") as file:
            saved_data = joblib.load(file)
        classifier = saved_data["model"]
        encoder = saved_data["encoder"]

    print("Scam ML resources are ready.")


def _get_gemini_client():
    global client
    if client is None:
        api_key = os.getenv("GEMINI_API_KEY")
        if not api_key:
            raise RuntimeError("GEMINI_API_KEY is not configured on the backend.")
        client = genai.Client(api_key=api_key)
    return client


# ==========================================
# 1. OCR
# ==========================================

def detect_message_from_image(image_path):

    _load_ocr()
    results = reader.readtext(
        image_path,
        detail=0,
        paragraph=True
    )

    extracted_text = " ".join(results)

    return extracted_text.strip()


# ==========================================
# 2. REMOVE TIMESTAMPS
# ==========================================

def remove_timestamps(text):

    patterns = [
        r'\b\d{1,2}[:.]\d{2}\s?(?:AM|PM|am|pm)?\b',
        r'\[\d{1,2}[:.]\d{2}\]',
        r'\b(?:Yesterday|Today),?\s*\d{1,2}[:.]\d{2}\s?(?:AM|PM)?\b',
        r'\b\d{1,2}/\d{1,2}/\d{2,4},?\s*\d{1,2}[:.]\d{2}\s?(?:AM|PM)?\b'
    ]

    for pattern in patterns:
        text = re.sub(
            pattern,
            '',
            text,
            flags=re.IGNORECASE
        )

    text = re.sub(r'\s+', ' ', text)

    return text.strip()


# ==========================================
# 3. TRANSLATION
# ==========================================

def translate_message(text):

    if not text.strip():
        return ""

    prompt = f"""
Translate the following message into English.

The message may contain multiple languages,
including Hindi, Marathi, English, French,
or code-mixed language.

Instructions:
- Translate all non-English portions.
- Preserve the original meaning and tone.
- Preserve urgency and suspicious wording.
- Preserve URLs, numbers, OTPs and currency values.
- Do not omit any information.
- Do not add explanations.
- Return only the translated message.

Message:
{text}
"""

    response = _get_gemini_client().models.generate_content(
        model=GEMINI_MODEL,
        contents=prompt
    )

    if not response.text:
        raise RuntimeError("Translation API returned an empty response.")

    return response.text.strip()


# ==========================================
# 4. GENERATE EMBEDDING
# ==========================================

def generate_embedding(text):

    _load_models()
    embedding = list(
        embedding_model.embed([text])
    )[0]

    embedding = np.array(
        embedding,
        dtype=np.float32
    ).reshape(1, -1)

    norm = np.linalg.norm(embedding, axis=1, keepdims=True)  # same as sklearn's normalize(): L2 per row
    embedding = embedding / np.where(norm == 0, 1, norm)

    return embedding


# ==========================================
# 5. SCAM PREDICTION
# ==========================================

def predict_scam(text):

    _load_models()
    embedding = generate_embedding(text)

    probabilities = classifier.predict_proba(embedding)[0]

    scam_class = encoder.transform(["SCAM"])[0]

    scam_index = list(classifier.classes_).index(scam_class)

    scam_probability = float(probabilities[scam_index])

    predicted_class = classifier.predict(embedding)[0]
    predicted_label = encoder.inverse_transform(
        [predicted_class]
    )[0]

    # Risk categories
    if scam_probability < 0.20:
        risk = "VERY LOW"
    elif scam_probability < 0.40:
        risk = "LOW"
    elif scam_probability < 0.60:
        risk = "MODERATE"
    elif scam_probability < 0.80:
        risk = "HIGH"
    else:
        risk = "VERY HIGH"

    return {
        "prediction": predicted_label,
        "scam_probability": scam_probability * 100,
        "risk": risk
    }


# ==========================================
# 6. COMPLETE IMAGE PROCESSING
# ==========================================

def process_image(image_path):

    if not os.path.isfile(image_path):
        raise FileNotFoundError(
            f"Image not found: {image_path}"
        )

    print("\nExtracting text...")

    extracted = detect_message_from_image(image_path)

    if not extracted:
        raise ValueError("No text detected in the image.")

    print("Cleaning message...")

    cleaned = remove_timestamps(extracted)

    print("Translating message...")

    translated = translate_message(cleaned)

    if not translated:
        raise ValueError("Translation produced empty text.")

    print("Generating prediction...")

    prediction = predict_scam(translated)

    return {
        "original_text": extracted,
        "cleaned_text": cleaned,
        "translated_text": translated,
        "prediction": prediction["prediction"],
        "scam_probability": prediction["scam_probability"],
        "risk": prediction["risk"]
    }


# ==========================================
# 7. TEST ONE IMAGE AT A TIME
# ==========================================

if __name__ == "__main__":

    image_path = "image.png"

    result = process_image(image_path)

    print("\n========== RESULTS ==========")

    print("\nOriginal OCR:")
    print(result["original_text"])

    print("\nCleaned Text:")
    print(result["cleaned_text"])

    print("\nTranslated Message:")
    print(result["translated_text"])

    print("\nPrediction:")
    print(result["prediction"])

    print(
        f"Scam Probability: "
        f"{result['scam_probability']:.2f}%"
    )

    print("Risk Level:", result["risk"])

    print("\n=============================")
