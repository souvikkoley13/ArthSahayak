from pydantic import BaseModel, Field


class ScamTextRequest(BaseModel):
    message: str = Field(min_length=1, max_length=20_000)


class ScamPrediction(BaseModel):
    success: bool = True
    prediction: str
    scam_probability: float = Field(ge=0, le=100)
    risk: str
    reasoning: str
    signals: list[str]


class ScamImageResult(BaseModel):
    success: bool = True
    original_text: str
    cleaned_text: str
    translated_text: str
    prediction: str
    scam_probability: float = Field(ge=0, le=100)
    risk: str
    reasoning: str
    signals: list[str]
