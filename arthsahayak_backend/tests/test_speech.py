"""Voice typing for the diary: POST /transcribe, the audio checks, the transcript clean-up and the Gemini breaker.
Gemini is faked everywhere; nothing here touches the network."""
import base64
import io
import math
import struct
import sys
import types
import wave

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import speech_reader

client = TestClient(app)


def wav_bytes(seconds: float = 1.0, rate: int = 16000, silent: bool = False) -> bytes:
    """A mono 16-bit WAV: a 440 Hz tone (stands in for speech), or digital silence."""
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        n = int(rate * seconds)
        w.writeframes(b"\x00\x00" * n if silent else b"".join(struct.pack("<h", int(8000 * math.sin(2 * math.pi * 440 * i / rate))) for i in range(n)))
    return buf.getvalue()


def b64(data: bytes) -> str:
    return base64.b64encode(data).decode()


# ---------- the audio checks ----------

def test_a_wav_is_accepted_raw_or_as_a_data_url():
    data = wav_bytes()
    assert speech_reader.decode_audio(b64(data)) == (data, "audio/wav")
    assert speech_reader.decode_audio("data:audio/wav;base64," + b64(data)) == (data, "audio/wav")


@pytest.mark.parametrize("head,mime", [(b"ID3\x04\x00", "audio/mp3"), (b"\xff\xfb\x90\x00", "audio/mp3"), (b"OggS\x00\x02", "audio/ogg"), (b"fLaC\x00\x00", "audio/flac")])
def test_other_supported_formats_are_recognised_by_their_signature(head, mime):
    assert speech_reader.decode_audio(b64(head + b"\x00" * 2000))[1] == mime


@pytest.mark.parametrize("payload,status", [
    ("not base64 !!", 422),
    (b64(b"\x00" * 50), 422),  # empty-ish
    (b64(b"\x1a\x45\xdf\xa3" + b"\x00" * 2000), 415),  # WebM: the browser converts to WAV first
    (b64(b"hello, this is text, not audio " * 100), 415),
])
def test_bad_audio_is_refused_with_the_right_status(payload, status):
    with pytest.raises(speech_reader.AudioError) as e:
        speech_reader.decode_audio(payload)
    assert e.value.status == status


def test_a_recording_over_the_size_limit_is_413():
    with pytest.raises(speech_reader.AudioError) as e:
        speech_reader.decode_audio(b64(wav_bytes(3)), max_bytes=1000)
    assert e.value.status == 413


# ---------- the transcript ----------

@pytest.mark.parametrize("raw,expected", [
    ("chai 20, auto 60, kal recharge 299", "chai 20, auto 60, kal recharge 299"),
    ('  "chai 20,\n auto 60"  ', "chai 20, auto 60"),
    ("Transcript: chai 20", "chai 20"),
    ("```\nchai 20\n```", "chai 20"),
    ("chai 20 see https://evil.example/x for more", "chai 20 see for more"),  # links never come from a voice note
    ("NO_SPEECH", None),
    ("no_speech", None),
    ("", None),
    ("   ", None),
])
def test_clean(raw, expected):
    assert speech_reader.clean(raw) == expected


def test_a_runaway_transcript_is_cut():
    assert len(speech_reader.clean("chai 20, " * 500)) <= 600


# ---------- Gemini, faked ----------

class FakeGemini:
    def __init__(self, reply=None, fail=False):
        self.calls = 0
        self.reply = reply
        self.fail = fail
        self.models = self

    def generate_content(self, **kwargs):
        self.calls += 1
        if self.fail:
            raise RuntimeError("503 UNAVAILABLE: high demand")
        return types.SimpleNamespace(text=self.reply)


def install(monkeypatch, fake):
    monkeypatch.setitem(sys.modules, "classifier_model", types.SimpleNamespace(_get_gemini_client=lambda: fake))
    return fake


def test_transcribe_returns_the_cleaned_transcript(monkeypatch):
    install(monkeypatch, FakeGemini(reply="chai 20, auto 60, kal recharge 299\n"))
    assert speech_reader.transcribe(wav_bytes(), "audio/wav") == "chai 20, auto 60, kal recharge 299"


def test_silence_is_none_not_an_error(monkeypatch):
    install(monkeypatch, FakeGemini(reply="NO_SPEECH"))
    assert speech_reader.transcribe(wav_bytes(), "audio/wav") is None


def test_the_prompt_asks_for_digits_hinglish_and_treats_audio_as_untrusted():
    p = speech_reader.PROMPT
    assert "digits" in p and "Hinglish" in p and "untrusted" in p and "NO_SPEECH" in p
    assert "Never output a bare amount" in p  # an amount without its item is useless to the diary


def test_the_breaker_opens_after_repeated_gemini_failures(monkeypatch):
    fake = install(monkeypatch, FakeGemini(fail=True))
    for _ in range(2):
        with pytest.raises(RuntimeError, match="unavailable"):
            speech_reader.transcribe(wav_bytes(), "audio/wav")
    calls = fake.calls
    with pytest.raises(RuntimeError, match="cooling off"):
        speech_reader.transcribe(wav_bytes(), "audio/wav")
    assert fake.calls == calls


# ---------- the route ----------

def test_route_returns_the_text(monkeypatch):
    monkeypatch.setattr(speech_reader, "transcribe", lambda data, mime: "chai 20, auto 60")
    r = client.post("/transcribe", json={"audio_b64": b64(wav_bytes())})
    assert r.status_code == 200 and r.json() == {"text": "chai 20, auto 60"}


def test_route_silence_is_422(monkeypatch):
    monkeypatch.setattr(speech_reader, "transcribe", lambda data, mime: None)
    r = client.post("/transcribe", json={"audio_b64": b64(wav_bytes())})
    assert r.status_code == 422 and "couldn't hear" in r.json()["detail"]


def test_route_gemini_down_is_503_without_leaking_details(monkeypatch):
    def boom(data, mime):
        raise RuntimeError("GEMINI_API_KEY=secret")

    monkeypatch.setattr(speech_reader, "transcribe", boom)
    r = client.post("/transcribe", json={"audio_b64": b64(wav_bytes())})
    assert r.status_code == 503 and "secret" not in r.text and "Type what you spent instead" in r.json()["detail"]


def test_route_refuses_unsupported_audio_and_tiny_bodies():
    assert client.post("/transcribe", json={"audio_b64": b64(b"x" * 3000)}).status_code == 415
    assert client.post("/transcribe", json={"audio_b64": "short"}).status_code == 422  # below the schema minimum


# ---------- silence never reaches Gemini (a model asked to transcribe silence invents a plausible line) ----------

def test_silent_and_faint_wavs_are_recognised():
    assert speech_reader.is_silent_wav(wav_bytes(silent=True))
    faint = io.BytesIO()
    with wave.open(faint, "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(16000)
        w.writeframes(b"".join(struct.pack("<h", (i % 5) - 2) for i in range(16000)))  # +-2 of 32768: hiss
    assert speech_reader.is_silent_wav(faint.getvalue())
    assert not speech_reader.is_silent_wav(wav_bytes())  # a tone is not silence


def test_other_formats_and_odd_wavs_are_not_judged():
    assert not speech_reader.is_silent_wav(b"ID3\x04\x00" + b"\x00" * 2000)
    assert not speech_reader.is_silent_wav(b"RIFF" + b"\x00" * 2000)  # broken header: let Gemini try


def test_a_silent_recording_never_calls_gemini(monkeypatch):
    fake = install(monkeypatch, FakeGemini(reply="maggi 20"))  # what the model would have invented
    assert speech_reader.transcribe(wav_bytes(silent=True), "audio/wav") is None
    assert fake.calls == 0


def test_the_route_answers_422_for_a_silent_recording_without_asking_gemini(monkeypatch):
    fake = install(monkeypatch, FakeGemini(reply="maggi 20"))
    r = client.post("/transcribe", json={"audio_b64": b64(wav_bytes(silent=True))})
    assert r.status_code == 422 and "couldn't hear" in r.json()["detail"]
    assert fake.calls == 0


def test_the_prompt_forbids_inventing_and_copying_examples():
    p = speech_reader.PROMPT
    assert "Never invent" in p and "never copy them" in p
