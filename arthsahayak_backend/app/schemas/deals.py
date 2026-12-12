from pydantic import BaseModel, Field, HttpUrl


class DealSearchRequest(BaseModel):
    product: str = Field(min_length=2, max_length=200)
    found_price: float = Field(gt=0, le=10_000_000)
    budget: float = Field(gt=0, le=10_000_000)
    product_url: HttpUrl | None = None
