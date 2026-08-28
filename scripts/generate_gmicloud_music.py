#!/usr/bin/env python3
"""
GMI Cloud MiniMax Music 3.0 Soundtrack Generator for Call of Duty Three.js FPS.
Official Documentation: https://docs.gmicloud.ai/model-quickstarts/audio/minimax-music-3-0
Console: https://console.gmicloud.ai/user-console/ie/model-hub/audio/minimax-music-3-0
API Endpoint: https://console.gmicloud.ai/api/v1/ie/requestqueue/apikey/requests
"""

import os
import sys
import time
import json
import argparse
import urllib.request
import urllib.error
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[1]
OUTPUT_DIR = BASE_DIR / "public" / "audio"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

# GMI Cloud API Endpoints
API_URL = "https://console.gmicloud.ai/api/v1/ie/requestqueue/apikey/requests"

def get_api_key():
    """Retrieve GMI Cloud API key from environment variable or .env file."""
    key = os.environ.get("GMI_API_KEY") or os.environ.get("GMICLOUD_API_KEY")
    if not key:
        env_file = BASE_DIR / ".env"
        if env_file.exists():
            for line in env_file.read_text(encoding="utf-8").splitlines():
                line = line.strip()
                if line.startswith("GMI_API_KEY=") or line.startswith("GMICLOUD_API_KEY="):
                    key = line.split("=", 1)[1].strip().strip('"').strip("'")
                    break
    return key

def extract_audio_url(data: dict) -> str | None:
    """Extracts the audio download URL from a GMI Cloud response object."""
    # 1. Check top-level outcome.audio_url
    outcome = data.get("outcome", {})
    if isinstance(outcome, dict):
        if outcome.get("audio_url"):
            return outcome.get("audio_url")
        
        # 2. Check outcome.medias list
        medias = outcome.get("medias", [])
        if medias and isinstance(medias, list):
            first_media = medias[0]
            if isinstance(first_media, dict) and first_media.get("url"):
                return first_media.get("url")

        # 3. Check outcome.media_urls list
        media_urls = outcome.get("media_urls", [])
        if media_urls and isinstance(media_urls, list):
            first_url = media_urls[0]
            if isinstance(first_url, dict) and first_url.get("url"):
                return first_url.get("url")
            elif isinstance(first_url, str):
                return first_url

    # 4. Fallback check at top level
    if data.get("audio_url"):
        return data.get("audio_url")
    return None

def generate_track(prompt: str, lyrics: str, output_filename: str = "combat_theme.mp3") -> bool:
    """
    Submits a music generation request to GMI Cloud MiniMax Music 3.0,
    polls until ready, and downloads the resulting MP3 audio file.
    """
    api_key = get_api_key()
    if not api_key:
        print("[GMI Cloud] Error: API key not found.")
        print("[GMI Cloud] Please set your API key using one of the following methods:")
        print("  1. In PowerShell: $env:GMI_API_KEY = \"your_api_key_here\"")
        print("  2. In .env file:  GMI_API_KEY=your_api_key_here")
        return False

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "User-Agent": "COD-ThreeJS-MusicGen/1.0"
    }

    payload = {
        "model": "minimax-music-3.0",
        "payload": {
            "lyrics": lyrics,
            "prompt": prompt,
            "sample_rate": 44100,
            "bitrate": 256000,
            "format": "mp3"
        }
    }

    print(f"\n[GMI Cloud] Submitting request for '{output_filename}'...")
    print(f"[GMI Cloud] Model: minimax-music-3.0")
    print(f"[GMI Cloud] Prompt: {prompt[:80]}...")
    
    req = urllib.request.Request(
        API_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers=headers,
        method="POST"
    )

    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        error_body = e.read().decode("utf-8", errors="ignore")
        print(f"[GMI Cloud] HTTP {e.code} Error: {e.reason}")
        print(f"[GMI Cloud] Response body: {error_body}")
        return False
    except Exception as e:
        print(f"[GMI Cloud] Connection error: {e}")
        return False

    request_id = data.get("request_id")
    status = data.get("status")
    print(f"[GMI Cloud] Request submitted successfully!")
    print(f"[GMI Cloud] Request ID: {request_id}")
    print(f"[GMI Cloud] Initial Status: {status}")

    # Immediate success check (if returned synchronously)
    if status == "success":
        audio_url = extract_audio_url(data)
        if audio_url:
            return download_audio(audio_url, output_filename)

    if not request_id:
        print("[GMI Cloud] Error: No request_id returned.")
        return False

    # Asynchronous polling loop (typically takes 20-50 seconds)
    status_url = f"{API_URL}/{request_id}"
    print("[GMI Cloud] Waiting for MiniMax Music 3.0 generation to complete (polling status)...")

    for attempt in range(1, 61):
        time.sleep(4)
        status_req = urllib.request.Request(status_url, headers=headers, method="GET")

        try:
            with urllib.request.urlopen(status_req, timeout=30) as s_resp:
                s_data = json.loads(s_resp.read().decode("utf-8"))
                current_status = s_data.get("status")
                print(f"[GMI Cloud] [{attempt * 4}s] Status: {current_status}")

                if current_status == "success":
                    audio_url = extract_audio_url(s_data)
                    if audio_url:
                        return download_audio(audio_url, output_filename)
                    else:
                        print(f"[GMI Cloud] Generation succeeded but audio URL could not be parsed: {s_data}")
                        return False
                elif current_status == "failed":
                    print(f"[GMI Cloud] Generation failed: {s_data}")
                    return False
        except Exception as e:
            print(f"[GMI Cloud] Polling warning (retrying): {e}")

    print("[GMI Cloud] Error: Request timed out after 240 seconds.")
    return False

def download_audio(audio_url: str, output_filename: str) -> bool:
    """Downloads the generated MP3 from Google Cloud Storage to public/audio/."""
    target_file = OUTPUT_DIR / output_filename
    print(f"[GMI Cloud] Downloading generated audio from: {audio_url}")
    try:
        urllib.request.urlretrieve(audio_url, str(target_file))
        file_size_kb = target_file.stat().st_size / 1024
        print(f"[GMI Cloud] SUCCESS! Saved {file_size_kb:.1f} KB soundtrack to: {target_file}")
        return True
    except Exception as e:
        print(f"[GMI Cloud] Error downloading audio: {e}")
        return False

def main():
    parser = argparse.ArgumentParser(description="GMI Cloud MiniMax Music 3.0 Generator for COD FPS")
    parser.add_argument("--check", action="store_true", help="Check if API key is configured")
    parser.add_argument("--prompt", type=str, default=None, help="Custom musical prompt")
    parser.add_argument("--lyrics", type=str, default=None, help="Custom structured lyrics with [intro], [verse], [drop], etc.")
    parser.add_argument("--output", type=str, default="combat_theme.mp3", help="Output MP3 filename")
    args = parser.parse_args()

    print("================================================================================")
    print("   GMI CLOUD MINIMAX MUSIC 3.0 SOUNDTRACK GENERATOR (CALL OF DUTY FPS)   ")
    print("================================================================================")

    key = get_api_key()
    if args.check:
        if key:
            masked = key[:6] + "..." + key[-4:] if len(key) > 10 else "***"
            print(f"[GMI Cloud] API Key Status: CONFIGURED ({masked})")
        else:
            print("[GMI Cloud] API Key Status: NOT CONFIGURED")
            print("[GMI Cloud] Set $env:GMI_API_KEY = \"your_key\" or add GMI_API_KEY in .env")
        return

    # Default Call of Duty Modern Warfare Combat Theme
    default_prompt = (
        "Call of Duty Modern Warfare combat theme, intense cinematic war drums, "
        "aggressive distorted 808 bass, hybrid orchestral strings, industrial synth pulses, "
        "military action, high adrenaline, 138 bpm"
    )

    default_lyrics = (
        "[intro]\n"
        "(Heavy rhythmic war drums, low ominous sub-bass pulse)\n"
        "[inst]\n"
        "(Aggressive electric guitar distortion, tactical brass stabs, rapid hi-hats, relentless military combat drive)\n"
        "[break]\n"
        "(Staccato combat strings, heartbeat kick, rising synth tension)\n"
        "[drop]\n"
        "(Full tactical assault drop, thunderous hybrid percussion, epic brass crescendo)\n"
        "[outro]\n"
        "(Low resonant bass echo, fading military snare roll)"
    )

    prompt = args.prompt or default_prompt
    lyrics = args.lyrics or default_lyrics

    generate_track(prompt, lyrics, args.output)

if __name__ == "__main__":
    main()
