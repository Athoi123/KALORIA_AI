import tempfile, secrets, time, jwt
from pathlib import Path
from fastapi import Request, Response, HTTPException
from fastapi.responses import JSONResponse
from tools.persistence import get_user_food_logs, StorageError, matches
from pydantic import Field
import os
import re


from dotenv import load_dotenv
from fastapi import FastAPI, File, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
import uvicorn

load_dotenv()

# Import the Navigation reasoning layer and specific tools as needed

from tools.ai_responder import process_chat
from tools.food_detection import detect_food
from tools.calorie_estimator import estimate_calories
from tools.persistence import load_profile, save_food_log, save_profile, validate_password

app = FastAPI(title="Kaloria AI", description="End-to-end Backend Server powering Kaloria")

# Mount the static frontend directory
app.mount("/static", StaticFiles(directory=Path(__file__).parent / "frontend"), name="static")


@app.get("/")
def serve_dashboard():
    """Serve the interactive HTML dashboard."""
    return FileResponse(Path(__file__).parent / "frontend/index.html")


# --- API ENDPOINTS ---

@app.post("/api/scan-food")
async def scan_food_endpoint(file: UploadFile = File(...)):
    """Receives the uploaded image (multipart field 'file') and returns detect_food() output directly."""
    image = await file.read(4_000_001)
    if not image or len(image) > 4_000_000:
        return {"status": "error", "message": "Choose an image under 4 MB."}
    with tempfile.TemporaryDirectory() as folder:
        target = Path(folder) / "meal.jpg"
        target.write_bytes(image)
        result = await run_in_threadpool(detect_food, str(target))
    if result.get("status") in ("nutrition_lookup_error","nutrition_data_error"):
        return {"status":result["status"], "message":"Nutrition unavailable. Try manual logging."}
    if result.get("status") == "error":
        return {"status": "error", "message": "Could not analyze this image. Try another photo or manual logging."}
    return result


class ManualLogRequest(BaseModel):
    food_name: str
    weight_g: int = Field(gt=0)


@app.post("/api/estimate-food")
def estimate_food_endpoint(req: ManualLogRequest):
    result = estimate_calories(req.food_name, req.weight_g)
    if result.get("error") or "calories" not in result:
        return {"status":"error", "message":"No nutrition result. Check the food name or retry later."}
    return {"status":"success", "data":{"food_name": req.food_name, **result}}


SECRET = os.getenv("SESSION_SECRET") or (None if os.getenv("VERCEL") else secrets.token_hex(32))


@app.exception_handler(StorageError)
async def unavailable(request, exc):
    return JSONResponse({"status":"error","message":"Account storage unavailable. Please retry later."}, status_code=503)


def session_user(request):
    if not SECRET:
        raise StorageError()
    try:
        return jwt.decode(request.cookies.get("kaloria", ""), SECRET, algorithms=["HS256"],
                          options={"require":["exp","sub","email"]})
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Please sign in again.")


def signed_in(profile, response):
    if not SECRET:
        raise StorageError()
    claims = {"sub": profile["id"], "email": profile["email"], "exp": int(time.time()) + 86400}
    response.set_cookie("kaloria", jwt.encode(claims, SECRET, algorithm="HS256"),
                        httponly=True, secure=bool(os.getenv("VERCEL")), samesite="lax", max_age=86400)
    return {"status":"success","data":{k:profile.get(k) for k in ("email","name","age","weight","job","condition")}}


@app.post("/api/auth/logout")
def logout(response: Response):
    response.delete_cookie("kaloria")
    return {"status":"success"}


class ProfileRequest(BaseModel):
    name: str
    email: str
    password: str
    age: int
    weight: int
    job: str = "desk_job"
    condition: str = "none"


@app.post("/api/auth/register")
def register_user(req: ProfileRequest, response: Response):
    if not SECRET:
        raise StorageError()
    email = req.email.strip().lower()
    if not re.match(r"^[^@]+@[^@]+\.[^@]+$", email):
        return {"status": "error", "message": "Enter a valid email address."}
    if not validate_password(req.password):
        return {"status": "error", "message": "Password must be at least 8 characters and include letters and numbers."}
    if load_profile(email):
        return {"status": "error", "message": "An account with this email already exists."}

    saved = save_profile(req.model_dump())
    return signed_in(saved["profile"], response)


class LoginRequest(BaseModel):
    email: str
    password: str


@app.post("/api/auth/login")
def login_user(req: LoginRequest, response: Response):
    profile = load_profile(req.email)
    if not profile or not matches(profile, req.password):
        return {"status":"error","message":"Incorrect login. Older accounts without a password hash need a verified reset."}
    if not profile.get("password_hash"):
        profile = save_profile(profile, update=True)["profile"]
    return signed_in(profile, response)


class ProfileEdit(ProfileRequest):
    password: str = ""


@app.post("/api/auth/update-profile")
def update_user_profile(req: ProfileEdit, request: Request, response: Response):
    user = session_user(request)
    existing = load_profile(user["email"])
    if not existing or existing["id"] != user["sub"] or existing["email"] != req.email.strip().lower():
        raise HTTPException(403, "Account mismatch")
    fields = req.model_dump(exclude={"password","email"})
    updated = save_profile({**existing, **fields}, update=True)
    return signed_in(updated["profile"], response)


@app.get("/api/food-log")
def history(request: Request):
    return {"status":"success", "data":get_user_food_logs(session_user(request)["email"])}


class FoodEntryRequest(BaseModel):
    user_email: str
    food_name: str
    calories: int = Field(ge=0)
    protein: int = 0
    carbs: int = 0
    fat: int = 0


@app.post("/api/food-log")
def save_food_entry(req: FoodEntryRequest, request: Request):
    user = session_user(request)
    if user["email"] != req.user_email.strip().lower():
        raise HTTPException(403, "Account mismatch")
    saved = save_food_log({**req.model_dump(), "user_id":user["sub"]})
    return {"status": "success", "data": saved}


class ChatRequest(BaseModel):
    user_message: str
    user_profile: dict


@app.post("/api/chat")
def chat_endpoint(req: ChatRequest):
    """Connects to AI Responder Toolkit"""
    result = process_chat(
        user_id=req.user_profile.get("name", "User"),
        message=req.user_message,
        context=req.user_profile,
        goal_type=req.user_profile.get("condition", "maintenance"),
    )
    return result


class DailyHealthRequest(BaseModel):
    user_id: str = "uuid-1234"
    daily_target: int = 2000


@app.post("/api/daily-health")
def daily_health_endpoint(req: DailyHealthRequest, request: Request):
    from datetime import datetime, timezone
    today = datetime.now(timezone.utc).date()
    entries = history(request)["data"]
    total = sum(row["calories"] for row in entries
                if datetime.fromisoformat(row["logged_at"]).astimezone(timezone.utc).date() == today)
    return {"status":"success","data":{"total_consumed":total,"remaining":max(0,req.daily_target-total)}}


if __name__ == "__main__":
    print("🚀 Starting Kaloria AI Server...")
    print("🌍 View Dashboard at: http://localhost:8000")
    uvicorn.run("app:app", host="0.0.0.0", port=8000, reload=True)
