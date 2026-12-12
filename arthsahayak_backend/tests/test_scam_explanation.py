from app.services.scam_explanation import explain_prediction


def test_scam_reasoning_includes_detected_indicators():
    message = "Act now: send your OTP to claim your prize."
    prediction = {
        "prediction": "SCAM",
        "scam_probability": 97.4,
        "risk": "VERY HIGH",
    }

    result = explain_prediction(message, prediction)

    assert "SCAM" in result["reasoning"]
    assert "97.4%" in result["reasoning"]
    assert any("urgency or account restriction" in signal for signal in result["signals"])
    assert any("request for sensitive credentials" in signal for signal in result["signals"])
    assert any("prize, reward" in signal for signal in result["signals"])
    assert "does not provide per-word attribution" in result["reasoning"]


def test_legit_result_with_no_signals_is_not_claimed_safe():
    prediction = {
        "prediction": "LEGIT",
        "scam_probability": 2.1,
        "risk": "VERY LOW",
    }

    result = explain_prediction("Your appointment is confirmed.", prediction)

    assert result["signals"] == []
    assert "No common English-language scam indicators" in result["reasoning"]
    assert "not a guarantee" in result["reasoning"]
