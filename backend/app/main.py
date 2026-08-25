from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.database import engine, Base
from app.api.router import api_router
from app.core.config import settings

# Import all models so SQLAlchemy can create tables
from app.models import User, Shipment, TrackingEvent, Address  # noqa: F401

Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="ICMS - International Courier Management System API",
    version="1.0.0",
    description="Backend API for UniEx Express International Courier",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix="/api")


@app.get("/")
def root():
    return {"message": "ICMS API is running", "version": "1.0.0", "docs": "/docs"}
