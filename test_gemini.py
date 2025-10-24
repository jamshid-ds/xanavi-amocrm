#!/usr/bin/env python3
"""
Test Gemini API configuration
"""
import os
from dotenv import load_dotenv
import google.generativeai as genai

print("=" * 60)
print("GEMINI API TEST")
print("=" * 60)

# Load environment
load_dotenv()
api_key = os.getenv("GEMINI_API_KEY")

if not api_key:
    print("❌ GEMINI_API_KEY not found in .env")
    exit(1)

print(f"✅ API Key found: {api_key[:20]}...{api_key[-4:]}")

# Configure Gemini
print("\n🔧 Configuring Gemini...")
genai.configure(api_key=api_key)

# Create model
print("🤖 Creating model: gemini-2.5-pro...")
model = genai.GenerativeModel("gemini-2.5-pro")
print(f"   Model object: {model}")
print(f"   Model._client: {model._client}")

if model._client is None:
    print("❌ ERROR: model._client is None!")
    print("   This means genai.configure() didn't work properly")
else:
    print("✅ model._client initialized")

# Test simple request
print("\n📝 Testing simple request...")
try:
    response = model.generate_content("Say hello in one word")
    print(f"✅ Response: {response.text}")
except Exception as e:
    print(f"❌ Request failed: {e}")
    import traceback
    traceback.print_exc()

# Test count_tokens
print("\n🔢 Testing count_tokens...")
try:
    tokens = model.count_tokens("Hello world").total_tokens
    print(f"✅ Token count: {tokens}")
except Exception as e:
    print(f"❌ count_tokens failed: {e}")
    import traceback
    traceback.print_exc()

print("\n" + "=" * 60)
print("TEST COMPLETE")
print("=" * 60)
