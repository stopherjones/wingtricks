import hashlib
import json
import os
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

JSON_PATH = os.getenv("BIRDS_JSON_PATH", "birds.json")
SOURCE_FIELD = os.getenv("SOURCE_DESCRIPTION_FIELD", "sourceDescription")
MAX_WORDS = 20
MAX_RETRIES = 3
RETRY_DELAY_SECONDS = 10
BATCH_SIZE = 15

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "").strip()
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
GROQ_MODEL = os.getenv("GROQ_MODEL", "gpt-oss-120b")

CONTACT_EMAIL = os.getenv("CONTACT_EMAIL", "").strip()
USER_AGENT = (
    f"wingtricks-tighten/1.0 (mailto:{CONTACT_EMAIL})"
    if CONTACT_EMAIL
    else "wingtricks-tighten/1.0 (+https://github.com)"
)
HEADERS_BASE = {
    "Content-Type": "application/json",
    "User-Agent": USER_AGENT,
}


def _hash_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]


def _read_http_error(err: urllib.error.HTTPError) -> str:
    try:
        detail = err.read().decode("utf-8", errors="replace")
    except Exception:
        detail = ""
    return f"HTTP {err.code}: {err.reason}" + (f" — {detail}" if detail else "")


def get_source_description(entry: dict) -> str:
    """Return the raw source extract, migrating `description` into SOURCE_FIELD once."""
    source_desc = (entry.get(SOURCE_FIELD) or "").strip()
    desc = (entry.get("description") or "").strip()

    if source_desc:
        return source_desc

    # First-time migration: if `description` isn't already flagged as a summary,
    # preserve it as the original source description.
    if desc and not entry.get("descriptionIsSummary"):
        entry[SOURCE_FIELD] = desc
        return desc

    return ""


def is_candidate(entry: dict) -> bool:
    source_desc = get_source_description(entry)
    if not source_desc:
        return False
    # Skip Wikidata stubs like "species of bird"
    if source_desc.lower().startswith("species of "):
        return False
    # Skip if already summarised for this exact source extract
    if (
        entry.get("descriptionIsSummary")
        and entry.get("description")
        and entry.get("sourceDescriptionHash") == _hash_text(source_desc)
    ):
        return False
    if len(source_desc.split()) <= MAX_WORDS:
        return False
    return True


def build_prompt(batch: list[tuple[str, dict]]) -> str:
    payload = {
        code: {
            "common": entry.get("common", ""),
            "description": get_source_description(entry),
        }
        for code, entry in batch
    }
    return (
        f"Summarise each bird description below into a single, crisp, natural sentence "
        f"of AT MOST {MAX_WORDS} words. Keep the most distinctive trait, habitat, or range. "
        f"Do not invent facts not present in the source text. Use British English spelling. "
        f"Return ONLY a valid JSON object mapping each code to its summary string.\n\n"
        f"{json.dumps(payload, ensure_ascii=False)}"
    )


def call_gemini(prompt: str) -> dict:
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{GEMINI_MODEL}:generateContent?key={GEMINI_API_KEY}"
    )
    body = json.dumps({
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.2},
    }).encode("utf-8")
    req = urllib.request.Request(url, data=body, headers=HEADERS_BASE)
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"Gemini {_read_http_error(e)}") from e
    text = data["candidates"][0]["content"]["parts"][0]["text"]
    return json.loads(text)


def call_groq(prompt: str) -> dict:
    url = "https://api.groq.com/openai/v1/chat/completions"
    headers = {**HEADERS_BASE, "Authorization": f"Bearer {GROQ_API_KEY}"}
    body = json.dumps({
        "model": GROQ_MODEL,
        "temperature": 0.2,
        "response_format": {"type": "json_object"},
        "messages": [{"role": "user", "content": prompt}],
    }).encode("utf-8")
    req = urllib.request.Request(url, data=body, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"Groq {_read_http_error(e)}") from e
    text = data["choices"][0]["message"]["content"]
    return json.loads(text)


def call_with_retries(prompt: str, label: str):
    """Try Gemini then Groq, retrying each up to MAX_RETRIES times. Returns the parsed dict or None."""
    providers = []
    if GEMINI_API_KEY:
        providers.append(("Gemini", call_gemini))
    if GROQ_API_KEY:
        providers.append(("Groq", call_groq))

    for name, fn in providers:
        for attempt in range(1, MAX_RETRIES + 1):
            try:
                result = fn(prompt)
                if result:
                    return result
                print(f"{label}: {name} attempt {attempt} returned no usable JSON.")
            except Exception as e:
                print(f"{label}: {name} attempt {attempt} failed: {e}")
            if attempt < MAX_RETRIES:
                time.sleep(RETRY_DELAY_SECONDS * attempt)
    return None


def main():
    with open(JSON_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)

    print(f"GROQ key set: {bool(GROQ_API_KEY)}, length: {len(GROQ_API_KEY)}")
    print(f"GEMINI key set: {bool(GEMINI_API_KEY)}, length: {len(GEMINI_API_KEY)}")
    print(f"GROQ_MODEL: {GROQ_MODEL}")

    species = data.get("species", {})
    candidates = [(code, entry) for code, entry in species.items() if is_candidate(entry)]
    print(f"Found {len(candidates)} descriptions to summarise.")

    if not candidates:
        return

    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    updated = 0
    failed_entries = 0
    rejected = 0

    for i in range(0, len(candidates), BATCH_SIZE):
        batch = candidates[i : i + BATCH_SIZE]
        batch_no = i // BATCH_SIZE + 1
        prompt = build_prompt(batch)
        result = call_with_retries(prompt, f"Batch {batch_no}")

        if not result:
            print(f"SKIPPED batch {batch_no}: {len(batch)} entries left unsummarised, will retry next run.")
            failed_entries += len(batch)
            continue

        for code, entry in batch:
            summary = (result.get(code) or "").strip()
            words = len(summary.split())
            if summary and words > MAX_WORDS:
                print(f"REJECTED {code}: summary has {words} words (limit {MAX_WORDS}), will retry next run.")
                rejected += 1
                continue
            if summary:
                source_desc = get_source_description(entry)
                entry[SOURCE_FIELD] = source_desc
                entry["description"] = summary
                entry["descriptionIsSummary"] = True
                entry["sourceDescriptionHash"] = _hash_text(source_desc)
                entry["summaryUpdatedAt"] = now
                updated += 1

        time.sleep(1.5)

    if updated:
        data["updatedAt"] = now
        with open(JSON_PATH, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
            f.write("\n")

    print(f"Updated {updated} descriptions.")
    print(f"Left unsummarised: {failed_entries} (failed batches), {rejected} (over word limit).")


if __name__ == "__main__":
    main()
