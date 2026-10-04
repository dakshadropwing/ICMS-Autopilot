import asyncio
import os
import sys

# add backend to path
sys.path.insert(0, os.path.abspath('backend'))

from app.core.config import settings

print("Backend RAZORPAY_KEY_ID:", settings.RAZORPAY_KEY_ID)
