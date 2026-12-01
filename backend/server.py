from fastapi import FastAPI, APIRouter, HTTPException, Depends, File, UploadFile, Header, Response, Request, Form
from fastapi.responses import JSONResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
import asyncpg
from pymongo.errors import DuplicateKeyError
from pydantic import EmailStr, field_validator
import os
import logging
import time
import httpx
from urllib.parse import quote
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional
import uuid
import io
import json
import zipfile
import re
from datetime import datetime, timezone
import requests
from PIL import Image as PILImage
from supabase_store import SupabaseDatabase

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# Supabase Postgres configuration. The direct database URL is server-only.
SUPABASE_URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
SUPABASE_ANON_KEY = os.environ.get("SUPABASE_ANON_KEY", "")
SUPABASE_SERVICE_ROLE_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
SUPABASE_DB_URL = os.environ.get("SUPABASE_DB_URL", "")
SUPABASE_STORAGE_BUCKET = os.environ.get("SUPABASE_STORAGE_BUCKET", "yearbook-private")
db_pool = None
db = None

APP_BASE_URL = os.environ.get("APP_BASE_URL", "http://localhost:3000").rstrip("/")

# Supabase Storage Configuration
APP_NAME = "digital-yearbook"

# Create the main app
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# ================== MODELS ==================

class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)
    name: str = Field(min_length=1, max_length=80)

    @field_validator("name")
    @classmethod
    def name_must_not_be_blank(cls, value):
        if not value.strip():
            raise ValueError("Name is required")
        return value.strip()

class UserLogin(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

class EmailRequest(BaseModel):
    email: EmailStr

class TokenRequest(BaseModel):
    token: str = Field(min_length=20, max_length=4096)

class RefreshTokenRequest(BaseModel):
    refresh_token: str = Field(min_length=20, max_length=2000)

class PasswordResetComplete(TokenRequest):
    password: str = Field(min_length=12, max_length=128)

class UserResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")
    user_id: str
    email: str
    name: str
    picture: Optional[str] = None
    created_at: str

class ClassCreate(BaseModel):
    name: str
    graduation_year: int
    school_name: str
    description: Optional[str] = ""

class ClassResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")
    class_id: str
    name: str
    graduation_year: int
    school_name: str
    description: str
    join_code: str
    created_by: str
    created_at: str
    member_count: int = 0

class JoinClass(BaseModel):
    join_code: str

class TimeCapsuleItem(BaseModel):
    model_config = ConfigDict(extra="ignore")
    item_id: str
    class_id: str
    uploaded_by: str
    uploader_name: str
    file_type: str
    original_filename: str
    storage_path: str
    caption: Optional[str] = ""
    created_at: str

class PostItCreate(BaseModel):
    message: str
    color: Optional[str] = "yellow"

class PostItResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")
    postit_id: str
    board_owner_id: str
    author_id: str
    author_name: str
    message: str
    color: str
    created_at: str

class PhotoNoteCreate(BaseModel):
    back_note: Optional[str] = ""

class BoardPhotoResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")
    photo_id: str
    board_owner_id: str
    author_id: str
    author_name: str
    storage_path: str
    back_note: str
    created_at: str

class ReportCreate(BaseModel):
    reason: Optional[str] = ""

class ReportResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")
    report_id: str
    item_type: str  # "postit" or "photo"
    item_id: str
    reporter_id: str
    reporter_name: str
    reason: str
    created_at: str

class SeniorQuoteCreate(BaseModel):
    quote: str

class SeniorQuoteResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")
    quote_id: str
    class_id: str
    user_id: str
    user_name: str
    quote: str
    photo_path: Optional[str] = None
    created_at: str

class ProfileUpdate(BaseModel):
    spotify_url: Optional[str] = None
    favorite_movie: Optional[str] = None
    ten_year_vision: Optional[str] = None
    future_self_message: Optional[str] = None
    favorite_memory: Optional[str] = None
    dream_job: Optional[str] = None
    life_motto: Optional[str] = None
    biggest_achievement: Optional[str] = None
    advice_to_freshmen: Optional[str] = None
    bucket_list_item: Optional[str] = None
    song_of_my_life: Optional[str] = None
    instagram: Optional[str] = None
    twitter: Optional[str] = None
    tiktok: Optional[str] = None
    snapchat: Optional[str] = None
    linkedin: Optional[str] = None
    # Theme customization
    theme_preset: Optional[str] = None  # e.g., "default", "pink", "blue", "green", "dark", "retro"
    bg_color_1: Optional[str] = None
    bg_color_2: Optional[str] = None
    bg_color_3: Optional[str] = None
    accent_color: Optional[str] = None
    text_color: Optional[str] = None
    section_bg: Optional[str] = None

REPORT_THRESHOLD = 5  # Number of reports to auto-takedown
MAX_CAPSULE_UPLOAD_BYTES = 25 * 1024 * 1024
MAX_CAPSULE_EXPORT_BYTES = 250 * 1024 * 1024
ALLOWED_IMAGE_TYPES = {
    ".jpg": ("image/jpeg", "JPEG"), ".jpeg": ("image/jpeg", "JPEG"),
    ".png": ("image/png", "PNG"), ".gif": ("image/gif", "GIF"),
    ".webp": ("image/webp", "WEBP"),
}
MAX_PROFILE_PHOTO_BYTES = 5 * 1024 * 1024
MAX_BOARD_PHOTO_BYTES = 10 * 1024 * 1024
MAX_QUOTE_PHOTO_BYTES = 10 * 1024 * 1024
MAX_VOICE_MEMO_BYTES = 1024 * 1024

async def read_upload_limited(file: UploadFile, max_bytes: int, label: str) -> bytes:
    """Read at most max_bytes plus one sentinel byte from an uploaded file."""
    data = await file.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise HTTPException(status_code=413, detail=f"{label} must be {max_bytes // (1024 * 1024)} MB or smaller")
    if not data:
        raise HTTPException(status_code=400, detail=f"{label} cannot be empty")
    return data

def validate_image_upload(filename: str, content_type: str, data: bytes) -> tuple[str, str]:
    """Check extension, declared MIME type, and actual image format."""
    extension = Path(filename or "").suffix.lower()
    expected = ALLOWED_IMAGE_TYPES.get(extension)
    if not expected or content_type != expected[0]:
        raise HTTPException(status_code=400, detail="Upload a JPG, PNG, GIF, or WEBP image")
    try:
        image = PILImage.open(io.BytesIO(data))
        if image.format != expected[1]:
            raise ValueError("Image extension does not match its contents")
        image.verify()
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Please upload a valid image file") from exc
    return extension[1:], expected[0]

# ================== STORAGE HELPERS ==================

def init_storage():
    """Return private Storage credentials; the service key never leaves the API."""
    if not SUPABASE_URL or not SUPABASE_SERVICE_ROLE_KEY:
        raise RuntimeError("Supabase Storage is not configured")
    return {
        "Authorization": f"Bearer {SUPABASE_SERVICE_ROLE_KEY}",
        "apikey": SUPABASE_SERVICE_ROLE_KEY,
    }

def put_object(path: str, data: bytes, content_type: str) -> dict:
    """Upload or replace a private object in Supabase Storage."""
    from urllib.parse import quote
    safe_path = quote(path.lstrip("/"), safe="/")
    resp = requests.post(
        f"{SUPABASE_URL}/storage/v1/object/{SUPABASE_STORAGE_BUCKET}/{safe_path}",
        headers={**init_storage(), "Content-Type": content_type, "x-upsert": "true"},
        data=data, timeout=120,
    )
    resp.raise_for_status()
    return {"path": path}

def get_object(path: str) -> tuple:
    """Download a private object from Supabase Storage."""
    from urllib.parse import quote
    safe_path = quote(path.lstrip("/"), safe="/")
    resp = requests.get(
        f"{SUPABASE_URL}/storage/v1/object/{SUPABASE_STORAGE_BUCKET}/{safe_path}",
        headers=init_storage(), timeout=60,
    )
    resp.raise_for_status()
    return resp.content, resp.headers.get("Content-Type", "application/octet-stream")

def delete_object(path: str) -> None:
    """Delete a private object from Supabase Storage."""
    resp = requests.delete(
        f"{SUPABASE_URL}/storage/v1/object/{SUPABASE_STORAGE_BUCKET}",
        headers={**init_storage(), "Content-Type": "application/json"},
        json={"prefixes": [path.lstrip("/")]}, timeout=60,
    )
    if resp.status_code not in (200, 202, 204, 404):
        resp.raise_for_status()

def validate_capsule_file(filename: str, content_type: str, data: bytes) -> str:
    """Validate the supported capsule formats and return the archive file type."""
    if len(data) > MAX_CAPSULE_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File must be 25 MB or smaller")
    extension = Path(filename or "").suffix.lower()
    if extension == ".pdf":
        if content_type != "application/pdf" or not data.startswith(b"%PDF-"):
            raise HTTPException(status_code=400, detail="Please upload a valid PDF file")
        return "document"
    expected = ALLOWED_IMAGE_TYPES.get(extension)
    if not expected or content_type != expected[0]:
        raise HTTPException(status_code=400, detail="Upload a JPG, PNG, GIF, WEBP, or PDF file")
    try:
        image = PILImage.open(io.BytesIO(data))
        if image.format != expected[1]:
            raise ValueError("File extension does not match image format")
        image.verify()
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Please upload a valid image file") from exc
    return "photo"

# ================== AUTH HELPERS ==================
def normalize_email(email: str) -> str:
    return email.strip().lower()

def auth_response(data: dict, token: str, refresh_token: Optional[str] = None) -> JSONResponse:
    response = JSONResponse(content={**data, "token": token, "refresh_token": refresh_token})
    response.delete_cookie(key="session_token", path="/")
    return response

async def supabase_auth_request(path: str, method: str = "POST", body: Optional[dict] = None, token: Optional[str] = None):
    """Call Supabase Auth without exposing server credentials to the browser."""
    if not SUPABASE_URL or not SUPABASE_ANON_KEY:
        raise HTTPException(status_code=503, detail="Supabase Auth is not configured")
    headers = {"apikey": SUPABASE_ANON_KEY, "Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.request(method, f"{SUPABASE_URL}/auth/v1/{path}", headers=headers, json=body)
    except httpx.HTTPError as exc:
        logger.exception("Supabase Auth request failed")
        raise HTTPException(status_code=503, detail="Account service is temporarily unavailable") from exc
    try:
        result = response.json()
    except ValueError:
        result = {}
    if not response.is_success:
        detail = result.get("msg") or result.get("message") or result.get("error_description") or "Authentication failed"
        code = result.get("code", "")
        status = 403 if code == "email_not_confirmed" or "email not confirmed" in str(detail).lower() else response.status_code
        raise HTTPException(status_code=status if status < 500 else 503, detail=detail)
    return result


async def profile_for_auth_user(auth_user: dict) -> dict:
    user_id = str(auth_user.get("id") or "")
    email = normalize_email(auth_user.get("email") or "")
    if not user_id or not email:
        raise HTTPException(status_code=401, detail="Supabase returned incomplete account data")
    metadata = auth_user.get("user_metadata") or {}
    profile = await db.users.find_one({"user_id": user_id})
    if not profile:
        profile = {
            "user_id": user_id,
            "email": email,
            "name": str(metadata.get("name") or email.split("@", 1)[0])[:80],
            "picture": metadata.get("picture"),
            "created_at": auth_user.get("created_at") or datetime.now(timezone.utc),
        }
        try:
            await db.users.insert_one(profile)
        except DuplicateKeyError:
            profile = await db.users.find_one({"user_id": user_id})
            if not profile:
                raise
    elif profile.get("email") != email:
        await db.users.update_one({"user_id": user_id}, {"$set": {"email": email}})
        profile["email"] = email
    if isinstance(profile.get("created_at"), datetime):
        profile["created_at"] = profile["created_at"].isoformat()
    return profile


async def get_current_user(authorization: str = Header(None)):
    """Verify the Supabase Auth access token and resolve its yearbook profile."""
    token = authorization[7:] if authorization and authorization.startswith("Bearer ") else None
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    auth_user = await supabase_auth_request("user", method="GET", token=token)
    if not auth_user.get("email_confirmed_at") and not auth_user.get("confirmed_at"):
        raise HTTPException(status_code=403, detail="Verify your email before signing in")
    return await profile_for_auth_user(auth_user)

def generate_join_code() -> str:
    """Generate a 6-character alphanumeric join code."""
    import random
    import string
    return ''.join(random.choices(string.ascii_uppercase + string.digits, k=6))

# ================== AUTH ROUTES ==================

@api_router.get("/auth/me")
async def get_me(user: dict = Depends(get_current_user)):
    """Get current user info."""
    return {
        "user_id": user["user_id"],
        "email": user["email"],
        "name": user["name"],
        "picture": user.get("picture"),
        "created_at": user["created_at"]
    }


@api_router.post("/auth/register")
async def supabase_register(user_data: UserCreate):
    """Create accounts through Supabase Auth; Supabase sends verification email."""
    redirect = quote(f"{APP_BASE_URL}/auth/verify", safe="")
    result = await supabase_auth_request(
        f"signup?redirect_to={redirect}",
        body={"email": normalize_email(str(user_data.email)), "password": user_data.password, "data": {"name": user_data.name}},
    )
    if result.get("session"):
        session = result["session"]
        profile = await profile_for_auth_user(result["user"])
        return auth_response({"user": profile}, session["access_token"], session.get("refresh_token"))
    return {"message": "Account created. Check your email to verify it before signing in."}


@api_router.post("/auth/login")
async def supabase_login(credentials: UserLogin):
    result = await supabase_auth_request(
        "token?grant_type=password",
        body={"email": normalize_email(str(credentials.email)), "password": credentials.password},
    )
    profile = await profile_for_auth_user(result["user"])
    return auth_response({"user": profile}, result["access_token"], result.get("refresh_token"))


@api_router.post("/auth/refresh")
async def refresh_supabase_session(request_data: RefreshTokenRequest):
    result = await supabase_auth_request(
        "token?grant_type=refresh_token", body={"refresh_token": request_data.refresh_token}
    )
    profile = await profile_for_auth_user(result["user"])
    return auth_response({"user": profile}, result["access_token"], result.get("refresh_token"))


@api_router.post("/auth/resend-verification")
async def supabase_resend_verification(request_data: EmailRequest):
    redirect = quote(f"{APP_BASE_URL}/auth/verify", safe="")
    await supabase_auth_request(
        f"resend?redirect_to={redirect}", body={"type": "signup", "email": normalize_email(str(request_data.email))}
    )
    return {"message": "If the account needs verification, an email is on the way."}


@api_router.post("/auth/password-reset/request")
async def supabase_request_password_reset(request_data: EmailRequest):
    redirect = quote(f"{APP_BASE_URL}/auth/reset", safe="")
    await supabase_auth_request(
        f"recover?redirect_to={redirect}", body={"email": normalize_email(str(request_data.email))}
    )
    return {"message": "If an account exists, reset instructions are on the way."}


@api_router.post("/auth/password-reset/complete")
async def supabase_complete_password_reset(request_data: PasswordResetComplete):
    await supabase_auth_request(
        "user", method="PUT", body={"password": request_data.password}, token=request_data.token
    )
    return {"message": "Password updated. Please sign in with your new password."}

@api_router.post("/auth/logout")
async def logout(request: Request, user: dict = Depends(get_current_user)):
    """Revoke the Supabase refresh session."""
    authorization = request.headers.get("Authorization", "")
    token = authorization[7:] if authorization.startswith("Bearer ") else None
    if token:
        await supabase_auth_request("logout", method="POST", token=token)
    
    return JSONResponse(content={"message": "Logged out"})

# ================== CLASS ROUTES ==================

@api_router.post("/classes", response_model=ClassResponse)
async def create_class(class_data: ClassCreate, user: dict = Depends(get_current_user)):
    """Create a new class."""
    class_id = f"class_{uuid.uuid4().hex[:12]}"
    join_code = generate_join_code()
    
    # Ensure unique join code
    while await db.classes.find_one({"join_code": join_code}):
        join_code = generate_join_code()
    
    class_doc = {
        "class_id": class_id,
        "name": class_data.name,
        "graduation_year": class_data.graduation_year,
        "school_name": class_data.school_name,
        "description": class_data.description or "",
        "join_code": join_code,
        "created_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.classes.insert_one(class_doc)
    
    # Add creator as member
    membership = {
        "membership_id": f"mem_{uuid.uuid4().hex[:12]}",
        "class_id": class_id,
        "user_id": user["user_id"],
        "joined_at": datetime.now(timezone.utc).isoformat()
    }
    await db.class_memberships.insert_one(membership)
    
    return ClassResponse(
        class_id=class_id,
        name=class_data.name,
        graduation_year=class_data.graduation_year,
        school_name=class_data.school_name,
        description=class_data.description or "",
        join_code=join_code,
        created_by=user["user_id"],
        created_at=class_doc["created_at"],
        member_count=1
    )

@api_router.post("/classes/join")
async def join_class(join_data: JoinClass, user: dict = Depends(get_current_user)):
    """Join a class using a join code."""
    class_doc = await db.classes.find_one({"join_code": join_data.join_code.upper()}, {"_id": 0})
    if not class_doc:
        raise HTTPException(status_code=404, detail="Invalid join code")
    
    # Check if already a member
    existing = await db.class_memberships.find_one({
        "class_id": class_doc["class_id"],
        "user_id": user["user_id"]
    })
    if existing:
        raise HTTPException(status_code=400, detail="Already a member of this class")
    
    membership = {
        "membership_id": f"mem_{uuid.uuid4().hex[:12]}",
        "class_id": class_doc["class_id"],
        "user_id": user["user_id"],
        "joined_at": datetime.now(timezone.utc).isoformat()
    }
    await db.class_memberships.insert_one(membership)
    
    member_count = await db.class_memberships.count_documents({"class_id": class_doc["class_id"]})
    
    return ClassResponse(
        class_id=class_doc["class_id"],
        name=class_doc["name"],
        graduation_year=class_doc["graduation_year"],
        school_name=class_doc["school_name"],
        description=class_doc.get("description", ""),
        join_code=class_doc["join_code"],
        created_by=class_doc["created_by"],
        created_at=class_doc["created_at"],
        member_count=member_count
    )

@api_router.get("/classes", response_model=List[ClassResponse])
async def get_my_classes(user: dict = Depends(get_current_user)):
    """Get all classes the user is a member of."""
    memberships = await db.class_memberships.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).to_list(100)
    
    class_ids = [m["class_id"] for m in memberships]
    classes = []
    
    for class_id in class_ids:
        class_doc = await db.classes.find_one({"class_id": class_id}, {"_id": 0})
        if class_doc:
            member_count = await db.class_memberships.count_documents({"class_id": class_id})
            classes.append(ClassResponse(
                class_id=class_doc["class_id"],
                name=class_doc["name"],
                graduation_year=class_doc["graduation_year"],
                school_name=class_doc["school_name"],
                description=class_doc.get("description", ""),
                join_code=class_doc["join_code"],
                created_by=class_doc["created_by"],
                created_at=class_doc["created_at"],
                member_count=member_count
            ))
    
    return classes

@api_router.get("/classes/{class_id}", response_model=ClassResponse)
async def get_class(class_id: str, user: dict = Depends(get_current_user)):
    """Get class details."""
    # Verify membership
    membership = await db.class_memberships.find_one({
        "class_id": class_id,
        "user_id": user["user_id"]
    })
    if not membership:
        raise HTTPException(status_code=403, detail="Not a member of this class")
    
    class_doc = await db.classes.find_one({"class_id": class_id}, {"_id": 0})
    if not class_doc:
        raise HTTPException(status_code=404, detail="Class not found")
    
    member_count = await db.class_memberships.count_documents({"class_id": class_id})
    
    return ClassResponse(
        class_id=class_doc["class_id"],
        name=class_doc["name"],
        graduation_year=class_doc["graduation_year"],
        school_name=class_doc["school_name"],
        description=class_doc.get("description", ""),
        join_code=class_doc["join_code"],
        created_by=class_doc["created_by"],
        created_at=class_doc["created_at"],
        member_count=member_count
    )

@api_router.get("/classes/{class_id}/members")
async def get_class_members(class_id: str, user: dict = Depends(get_current_user)):
    """Get all members of a class."""
    # Verify membership
    membership = await db.class_memberships.find_one({
        "class_id": class_id,
        "user_id": user["user_id"]
    })
    if not membership:
        raise HTTPException(status_code=403, detail="Not a member of this class")
    
    memberships = await db.class_memberships.find(
        {"class_id": class_id}, {"_id": 0}
    ).to_list(500)
    
    members = []
    for mem in memberships:
        user_doc = await db.users.find_one({"user_id": mem["user_id"]}, {"_id": 0})
        if user_doc:
            members.append({
                "user_id": user_doc["user_id"],
                "name": user_doc["name"],
                "picture": user_doc.get("picture"),
                "joined_at": mem["joined_at"]
            })
    
    return members

# ================== TIME CAPSULE ROUTES ==================

@api_router.post("/classes/{class_id}/capsule/upload")
async def upload_to_capsule(
    class_id: str,
    file: UploadFile = File(...),
    caption: str = Form(""),
    user: dict = Depends(get_current_user)
):
    """Upload a supported photo or PDF to the class time capsule."""
    # Verify membership
    membership = await db.class_memberships.find_one({
        "class_id": class_id,
        "user_id": user["user_id"]
    })
    if not membership:
        raise HTTPException(status_code=403, detail="Not a member of this class")
    
    original_filename = Path(file.filename or "memory").name
    content_type = file.content_type or "application/octet-stream"
    data = await file.read(MAX_CAPSULE_UPLOAD_BYTES + 1)
    file_type = validate_capsule_file(original_filename, content_type, data)
    ext = Path(original_filename).suffix.lower()

    # Upload to storage
    path = f"{APP_NAME}/capsule/{class_id}/{uuid.uuid4()}.{ext}"
    result = put_object(path, data, content_type)
    
    # Store reference in DB
    item_id = f"cap_{uuid.uuid4().hex[:12]}"
    item_doc = {
        "item_id": item_id,
        "class_id": class_id,
        "uploaded_by": user["user_id"],
        "uploader_name": user["name"],
        "file_type": file_type,
        "original_filename": original_filename,
        "storage_path": result["path"],
        "content_type": content_type,
        "caption": caption,
        "is_deleted": False,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.time_capsule_items.insert_one(item_doc)
    
    return TimeCapsuleItem(
        item_id=item_id,
        class_id=class_id,
        uploaded_by=user["user_id"],
        uploader_name=user["name"],
        file_type=file_type,
        original_filename=original_filename,
        storage_path=result["path"],
        caption=caption,
        created_at=item_doc["created_at"]
    )

@api_router.get("/classes/{class_id}/capsule")
async def get_capsule_items(class_id: str, user: dict = Depends(get_current_user)):
    """Get all time capsule items for a class."""
    # Verify membership
    membership = await db.class_memberships.find_one({
        "class_id": class_id,
        "user_id": user["user_id"]
    })
    if not membership:
        raise HTTPException(status_code=403, detail="Not a member of this class")
    
    items = await db.time_capsule_items.find(
        {"class_id": class_id, "is_deleted": False}, {"_id": 0}
    ).sort("created_at", -1).to_list(500)
    
    return items

@api_router.delete("/classes/{class_id}/capsule/{item_id}")
async def delete_capsule_item(class_id: str, item_id: str, user: dict = Depends(get_current_user)):
    """Remove an uploader's own item from a class capsule."""
    item = await db.time_capsule_items.find_one({
        "class_id": class_id, "item_id": item_id, "is_deleted": False
    }, {"_id": 0})
    if not item:
        raise HTTPException(status_code=404, detail="Memory not found")
    if item.get("uploaded_by") != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the uploader can remove this memory")
    try:
        delete_object(item["storage_path"])
    except Exception as exc:
        logger.exception("Capsule object delete failed")
        raise HTTPException(status_code=502, detail="Could not remove the stored file; please try again") from exc
    await db.time_capsule_items.update_one(
        {"item_id": item_id}, {"$set": {"is_deleted": True, "deleted_at": datetime.now(timezone.utc).isoformat()}}
    )
    return {"message": "Memory removed"}

@api_router.get("/classes/{class_id}/capsule/export")
async def export_capsule(class_id: str, user: dict = Depends(get_current_user)):
    """Download original archive files and a JSON metadata index."""
    membership = await db.class_memberships.find_one({"class_id": class_id, "user_id": user["user_id"]})
    if not membership:
        raise HTTPException(status_code=403, detail="Not a member of this class")
    class_doc = await db.classes.find_one({"class_id": class_id}, {"_id": 0})
    if not class_doc:
        raise HTTPException(status_code=404, detail="Class not found")
    items = await db.time_capsule_items.find(
        {"class_id": class_id, "is_deleted": False}, {"_id": 0}
    ).sort("created_at", 1).to_list(5000)
    archive_buffer = io.BytesIO()
    index_items = []
    export_bytes = 0
    try:
        with zipfile.ZipFile(archive_buffer, "w", zipfile.ZIP_DEFLATED) as archive:
            for item in items:
                safe_name = Path(item.get("original_filename") or "memory").name
                archive_path = f"memories/{item['item_id']}-{safe_name}"
                contents, _content_type = get_object(item["storage_path"])
                export_bytes += len(contents)
                if export_bytes > MAX_CAPSULE_EXPORT_BYTES:
                    raise HTTPException(status_code=413, detail="This archive is too large to export in one file")
                archive.writestr(archive_path, contents)
                index_items.append({
                    "item_id": item["item_id"], "file": archive_path,
                    "caption": item.get("caption", ""),
                    "contributor": item.get("uploader_name", ""),
                    "created_at": item.get("created_at", ""),
                    "file_type": item.get("file_type", "")
                })
            archive.writestr("archive-index.json", json.dumps({
                "class": {"name": class_doc.get("name", ""), "school_name": class_doc.get("school_name", ""), "graduation_year": class_doc.get("graduation_year")},
                "exported_at": datetime.now(timezone.utc).isoformat(),
                "memories": index_items
            }, indent=2, ensure_ascii=False))
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Capsule export failed")
        raise HTTPException(status_code=502, detail="Could not prepare the archive export") from exc
    filename = re.sub(r"[^A-Za-z0-9_-]+", "-", class_doc.get("name", "class")).strip("-") or "class"
    return Response(
        content=archive_buffer.getvalue(), media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{filename}-archive.zip"'}
    )

# ================== SENIOR QUOTES ROUTES ==================

@api_router.post("/classes/{class_id}/quotes")
async def create_senior_quote(
    class_id: str,
    file: UploadFile = File(...),
    quote: str = Form(...),
    user: dict = Depends(get_current_user)
):
    """Create or update a senior quote (one per user per class)."""
    # Verify membership
    membership = await db.class_memberships.find_one({
        "class_id": class_id,
        "user_id": user["user_id"]
    })
    if not membership:
        raise HTTPException(status_code=403, detail="Not a member of this class")
    
    # Check if user already has a quote
    existing = await db.senior_quotes.find_one({
        "class_id": class_id,
        "user_id": user["user_id"]
    }, {"_id": 0})
    
    # Upload photo
    data = await read_upload_limited(file, MAX_QUOTE_PHOTO_BYTES, "Quote photo")
    ext, content_type = validate_image_upload(file.filename, file.content_type or "", data)
    path = f"{APP_NAME}/quotes/{class_id}/{user['user_id']}.{ext}"
    result = put_object(path, data, content_type)
    
    if existing:
        # Update existing quote
        await db.senior_quotes.update_one(
            {"quote_id": existing["quote_id"]},
            {"$set": {
                "quote": quote,
                "photo_path": result["path"],
                "updated_at": datetime.now(timezone.utc).isoformat()
            }}
        )
        return SeniorQuoteResponse(
            quote_id=existing["quote_id"],
            class_id=class_id,
            user_id=user["user_id"],
            user_name=user["name"],
            quote=quote,
            photo_path=result["path"],
            created_at=existing["created_at"]
        )
    else:
        # Create new quote
        quote_id = f"sqt_{uuid.uuid4().hex[:12]}"
        quote_doc = {
            "quote_id": quote_id,
            "class_id": class_id,
            "user_id": user["user_id"],
            "user_name": user["name"],
            "quote": quote,
            "photo_path": result["path"],
            "is_deleted": False,
            "created_at": datetime.now(timezone.utc).isoformat()
        }
        await db.senior_quotes.insert_one(quote_doc)
        
        return SeniorQuoteResponse(
            quote_id=quote_id,
            class_id=class_id,
            user_id=user["user_id"],
            user_name=user["name"],
            quote=quote,
            photo_path=result["path"],
            created_at=quote_doc["created_at"]
        )

@api_router.get("/classes/{class_id}/quotes")
async def get_senior_quotes(class_id: str, user: dict = Depends(get_current_user)):
    """Get all senior quotes for a class."""
    # Verify membership
    membership = await db.class_memberships.find_one({
        "class_id": class_id,
        "user_id": user["user_id"]
    })
    if not membership:
        raise HTTPException(status_code=403, detail="Not a member of this class")
    
    quotes = await db.senior_quotes.find(
        {"class_id": class_id, "is_deleted": False}, {"_id": 0}
    ).sort("created_at", -1).to_list(500)
    
    return quotes

@api_router.get("/classes/{class_id}/quotes/mine")
async def get_my_senior_quote(class_id: str, user: dict = Depends(get_current_user)):
    """Get current user's senior quote for a class."""
    quote = await db.senior_quotes.find_one({
        "class_id": class_id,
        "user_id": user["user_id"],
        "is_deleted": False
    }, {"_id": 0})
    
    return quote

@api_router.delete("/classes/{class_id}/quotes")
async def delete_my_senior_quote(class_id: str, user: dict = Depends(get_current_user)):
    """Delete current user's senior quote."""
    result = await db.senior_quotes.update_one(
        {"class_id": class_id, "user_id": user["user_id"]},
        {"$set": {"is_deleted": True}}
    )
    if result.modified_count == 0:
        raise HTTPException(status_code=404, detail="Quote not found")
    return {"message": "Quote deleted"}

# ================== PROFILE ROUTES ==================

@api_router.get("/profiles/{user_id}")
async def get_profile(user_id: str, user: dict = Depends(get_current_user)):
    """Get a user's profile."""
    # Get user info
    profile_user = await db.users.find_one({"user_id": user_id}, {"_id": 0, "password_hash": 0})
    if not profile_user:
        raise HTTPException(status_code=404, detail="User not found")

    user_memberships = await db.class_memberships.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).to_list(100)
    user_classes = {m["class_id"] for m in user_memberships}
    profile_memberships = await db.class_memberships.find(
        {"user_id": user_id}, {"_id": 0}
    ).to_list(100)
    profile_classes = {m["class_id"] for m in profile_memberships}
    shared_class_ids = user_classes.intersection(profile_classes)
    if user_id != user["user_id"] and not shared_class_ids:
        raise HTTPException(status_code=403, detail="Profiles are visible only to classmates")
    
    # Get profile data
    profile_data = await db.profiles.find_one({"user_id": user_id}, {"_id": 0})
    
    # Get senior quotes for shared classes
    senior_quotes = []
    for class_id in shared_class_ids:
        quote = await db.senior_quotes.find_one({
            "class_id": class_id,
            "user_id": user_id,
            "is_deleted": False
        }, {"_id": 0})
        if quote:
            class_info = await db.classes.find_one({"class_id": class_id}, {"_id": 0})
            quote["class_name"] = class_info.get("name") if class_info else "Unknown"
            senior_quotes.append(quote)
    
    return {
        "user": profile_user,
        "profile": profile_data or {},
        "senior_quotes": senior_quotes,
        "shared_classes": list(shared_class_ids)
    }

@api_router.put("/profiles/me")
async def update_my_profile(profile_data: ProfileUpdate, user: dict = Depends(get_current_user)):
    """Update current user's profile."""
    update_data = {k: v for k, v in profile_data.dict().items() if v is not None}
    update_data["updated_at"] = datetime.now(timezone.utc).isoformat()
    
    await db.profiles.update_one(
        {"user_id": user["user_id"]},
        {"$set": update_data},
        upsert=True
    )
    
    profile = await db.profiles.find_one({"user_id": user["user_id"]}, {"_id": 0})
    return profile

@api_router.post("/profiles/me/voice")
async def upload_voice_memo(
    file: UploadFile = File(...),
    user: dict = Depends(get_current_user)
):
    """Upload a voice memo (max 15 seconds)."""
    content_type = file.content_type or ""
    audio_types = {"audio/webm": "webm", "audio/wav": "wav", "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/ogg": "ogg"}
    if content_type not in audio_types:
        raise HTTPException(status_code=400, detail="Upload a WEBM, WAV, MP3, M4A, or OGG audio file")
    data = await read_upload_limited(file, MAX_VOICE_MEMO_BYTES, "Audio file")
    
    # Upload to storage
    ext = audio_types[content_type]
    path = f"{APP_NAME}/voice/{user['user_id']}.{ext}"
    result = put_object(path, data, content_type)
    
    # Update profile
    await db.profiles.update_one(
        {"user_id": user["user_id"]},
        {"$set": {
            "voice_memo_path": result["path"],
            "voice_updated_at": datetime.now(timezone.utc).isoformat()
        }},
        upsert=True
    )
    
    return {"message": "Voice memo uploaded", "path": result["path"]}

@api_router.post("/profiles/me/photo")
async def upload_profile_photo(
    file: UploadFile = File(...),
    user: dict = Depends(get_current_user)
):
    """Upload a profile photo."""
    data = await read_upload_limited(file, MAX_PROFILE_PHOTO_BYTES, "Profile photo")
    ext, content_type = validate_image_upload(file.filename, file.content_type or "", data)
    # Upload to storage
    path = f"{APP_NAME}/profiles/{user['user_id']}.{ext}"
    result = put_object(path, data, content_type)
    
    # Update profile
    await db.profiles.update_one(
        {"user_id": user["user_id"]},
        {"$set": {
            "profile_photo_path": result["path"],
            "photo_updated_at": datetime.now(timezone.utc).isoformat()
        }},
        upsert=True
    )
    
    return {"message": "Profile photo uploaded", "path": result["path"]}

@api_router.delete("/profiles/me/voice")
async def delete_voice_memo(user: dict = Depends(get_current_user)):
    """Delete current user's voice memo."""
    await db.profiles.update_one(
        {"user_id": user["user_id"]},
        {"$unset": {"voice_memo_path": "", "voice_updated_at": ""}}
    )
    return {"message": "Voice memo deleted"}

# ================== BULLETIN BOARD ROUTES ==================

@api_router.post("/boards/{board_owner_id}/postits")
async def add_postit(
    board_owner_id: str,
    postit_data: PostItCreate,
    user: dict = Depends(get_current_user)
):
    """Add a post-it note to someone's bulletin board."""
    # Verify board owner exists
    board_owner = await db.users.find_one({"user_id": board_owner_id}, {"_id": 0})
    if not board_owner:
        raise HTTPException(status_code=404, detail="User not found")
    
    # Verify they share a class
    author_memberships = await db.class_memberships.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).to_list(100)
    author_classes = {m["class_id"] for m in author_memberships}
    
    owner_memberships = await db.class_memberships.find(
        {"user_id": board_owner_id}, {"_id": 0}
    ).to_list(100)
    owner_classes = {m["class_id"] for m in owner_memberships}
    
    if not author_classes.intersection(owner_classes):
        raise HTTPException(status_code=403, detail="You must share a class to post on this board")
    
    postit_id = f"pit_{uuid.uuid4().hex[:12]}"
    postit_doc = {
        "postit_id": postit_id,
        "board_owner_id": board_owner_id,
        "author_id": user["user_id"],
        "author_name": user["name"],
        "message": postit_data.message,
        "color": postit_data.color or "yellow",
        "is_deleted": False,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.postits.insert_one(postit_doc)
    
    return PostItResponse(
        postit_id=postit_id,
        board_owner_id=board_owner_id,
        author_id=user["user_id"],
        author_name=user["name"],
        message=postit_data.message,
        color=postit_data.color or "yellow",
        created_at=postit_doc["created_at"]
    )

@api_router.post("/boards/{board_owner_id}/photos")
async def add_board_photo(
    board_owner_id: str,
    file: UploadFile = File(...),
    back_note: str = Form(""),
    user: dict = Depends(get_current_user)
):
    """Add a photo to someone's bulletin board."""
    # Verify board owner exists
    board_owner = await db.users.find_one({"user_id": board_owner_id}, {"_id": 0})
    if not board_owner:
        raise HTTPException(status_code=404, detail="User not found")
    
    # Verify they share a class
    author_memberships = await db.class_memberships.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).to_list(100)
    author_classes = {m["class_id"] for m in author_memberships}
    
    owner_memberships = await db.class_memberships.find(
        {"user_id": board_owner_id}, {"_id": 0}
    ).to_list(100)
    owner_classes = {m["class_id"] for m in owner_memberships}
    
    if not author_classes.intersection(owner_classes):
        raise HTTPException(status_code=403, detail="You must share a class to post on this board")
    
    # Upload to storage
    data = await read_upload_limited(file, MAX_BOARD_PHOTO_BYTES, "Board photo")
    ext, content_type = validate_image_upload(file.filename, file.content_type or "", data)
    path = f"{APP_NAME}/boards/{board_owner_id}/{uuid.uuid4()}.{ext}"
    result = put_object(path, data, content_type)
    
    photo_id = f"bph_{uuid.uuid4().hex[:12]}"
    photo_doc = {
        "photo_id": photo_id,
        "board_owner_id": board_owner_id,
        "author_id": user["user_id"],
        "author_name": user["name"],
        "storage_path": result["path"],
        "content_type": content_type,
        "back_note": back_note,
        "is_deleted": False,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.board_photos.insert_one(photo_doc)
    
    return BoardPhotoResponse(
        photo_id=photo_id,
        board_owner_id=board_owner_id,
        author_id=user["user_id"],
        author_name=user["name"],
        storage_path=result["path"],
        back_note=back_note,
        created_at=photo_doc["created_at"]
    )

@api_router.get("/boards/{board_owner_id}")
async def get_board(board_owner_id: str, user: dict = Depends(get_current_user)):
    """Get all items on a user's bulletin board."""
    # Verify board owner exists
    board_owner = await db.users.find_one({"user_id": board_owner_id}, {"_id": 0})
    if not board_owner:
        raise HTTPException(status_code=404, detail="User not found")

    if board_owner_id != user["user_id"]:
        viewer_memberships = await db.class_memberships.find(
            {"user_id": user["user_id"]}, {"_id": 0, "class_id": 1}
        ).to_list(100)
        owner_memberships = await db.class_memberships.find(
            {"user_id": board_owner_id}, {"_id": 0, "class_id": 1}
        ).to_list(100)
        viewer_classes = {entry["class_id"] for entry in viewer_memberships}
        owner_classes = {entry["class_id"] for entry in owner_memberships}
        if not viewer_classes.intersection(owner_classes):
            raise HTTPException(status_code=403, detail="Boards are visible only to classmates")
    
    # Get post-its
    postits = await db.postits.find(
        {"board_owner_id": board_owner_id, "is_deleted": False}, {"_id": 0}
    ).sort("created_at", -1).to_list(100)
    
    # Get photos
    photos = await db.board_photos.find(
        {"board_owner_id": board_owner_id, "is_deleted": False}, {"_id": 0}
    ).sort("created_at", -1).to_list(100)
    
    return {
        "board_owner": {
            "user_id": board_owner["user_id"],
            "name": board_owner["name"],
            "picture": board_owner.get("picture")
        },
        "postits": postits,
        "photos": photos
    }

# ================== FILE SERVING ROUTES ==================

@api_router.get("/files/{path:path}")
async def serve_file(
    path: str,
    user: dict = Depends(get_current_user)
):
    """Serve a referenced file only to its owner or an authorized classmate."""
    capsule_item = await db.time_capsule_items.find_one(
        {"storage_path": path, "is_deleted": False}, {"_id": 0, "class_id": 1}
    )
    if capsule_item:
        allowed = await db.class_memberships.find_one({
            "class_id": capsule_item["class_id"], "user_id": user["user_id"]
        })
        if not allowed:
            raise HTTPException(status_code=403, detail="You are not a member of this archive")
    else:
        quote = await db.senior_quotes.find_one(
            {"photo_path": path, "is_deleted": False}, {"_id": 0, "class_id": 1}
        )
        if quote:
            allowed = await db.class_memberships.find_one({
                "class_id": quote["class_id"], "user_id": user["user_id"]
            })
            if not allowed:
                raise HTTPException(status_code=403, detail="You are not a member of this archive")
        else:
            board_photo = await db.board_photos.find_one(
                {"storage_path": path, "is_deleted": False}, {"_id": 0, "board_owner_id": 1}
            )
            if board_photo:
                if board_photo["board_owner_id"] == user["user_id"]:
                    allowed = True
                else:
                    owner_memberships = await db.class_memberships.find(
                        {"user_id": board_photo["board_owner_id"]}, {"_id": 0, "class_id": 1}
                    ).to_list(100)
                    class_ids = [m["class_id"] for m in owner_memberships]
                    allowed = class_ids and await db.class_memberships.find_one({
                        "user_id": user["user_id"], "class_id": {"$in": class_ids}
                    })
                if not allowed:
                    raise HTTPException(status_code=403, detail="You are not a classmate of this board owner")
            else:
                profile = await db.profiles.find_one(
                    {"$or": [{"profile_photo_path": path}, {"voice_memo_path": path}]},
                    {"_id": 0, "user_id": 1}
                )
                if not profile:
                    raise HTTPException(status_code=404, detail="File not found")
                if profile["user_id"] != user["user_id"]:
                    owner_memberships = await db.class_memberships.find(
                        {"user_id": profile["user_id"]}, {"_id": 0, "class_id": 1}
                    ).to_list(100)
                    class_ids = [m["class_id"] for m in owner_memberships]
                    allowed = class_ids and await db.class_memberships.find_one({
                        "user_id": user["user_id"], "class_id": {"$in": class_ids}
                    })
                    if not allowed:
                        raise HTTPException(status_code=403, detail="Profile files are visible only to classmates")
    try:
        data, content_type = get_object(path)
        return Response(content=data, media_type=content_type)
    except Exception as e:
        logger.error(f"File serve error: {e}")
        raise HTTPException(status_code=404, detail="File not found")

# ================== HEALTH CHECK ==================

@api_router.get("/")
async def root():
    return {"message": "Digital Yearbook API", "status": "running"}

@api_router.get("/health")
async def health():
    if db_pool is None:
        raise HTTPException(status_code=503, detail="Database is not connected")
    try:
        await db_pool.fetchval("SELECT 1")
    except Exception as exc:
        logger.warning("Health check database query failed: %s", exc)
        raise HTTPException(status_code=503, detail="Database is unavailable") from exc
    return {"status": "healthy", "database": "connected"}

# ================== REPORT ROUTES ==================

@api_router.post("/reports/postit/{postit_id}")
async def report_postit(
    postit_id: str,
    report_data: ReportCreate,
    user: dict = Depends(get_current_user)
):
    """Report a post-it note."""
    # Verify postit exists
    postit = await db.postits.find_one({"postit_id": postit_id, "is_deleted": False}, {"_id": 0})
    if not postit:
        raise HTTPException(status_code=404, detail="Post-it not found")
    
    # Check if user already reported this
    existing_report = await db.reports.find_one({
        "item_type": "postit",
        "item_id": postit_id,
        "reporter_id": user["user_id"]
    })
    if existing_report:
        raise HTTPException(status_code=400, detail="You have already reported this post-it")
    
    # Create report
    report_id = f"rep_{uuid.uuid4().hex[:12]}"
    report_doc = {
        "report_id": report_id,
        "item_type": "postit",
        "item_id": postit_id,
        "reporter_id": user["user_id"],
        "reporter_name": user["name"],
        "reason": report_data.reason or "",
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.reports.insert_one(report_doc)
    
    # Check if threshold reached
    report_count = await db.reports.count_documents({"item_type": "postit", "item_id": postit_id})
    if report_count >= REPORT_THRESHOLD:
        await db.postits.update_one(
            {"postit_id": postit_id},
            {"$set": {"is_deleted": True, "deleted_reason": "auto_reported"}}
        )
        return {"message": "Content has been automatically removed due to multiple reports", "removed": True, "report_count": report_count}
    
    return {"message": "Report submitted", "removed": False, "report_count": report_count}

@api_router.post("/reports/photo/{photo_id}")
async def report_photo(
    photo_id: str,
    report_data: ReportCreate,
    user: dict = Depends(get_current_user)
):
    """Report a photo."""
    # Verify photo exists
    photo = await db.board_photos.find_one({"photo_id": photo_id, "is_deleted": False}, {"_id": 0})
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found")
    
    # Check if user already reported this
    existing_report = await db.reports.find_one({
        "item_type": "photo",
        "item_id": photo_id,
        "reporter_id": user["user_id"]
    })
    if existing_report:
        raise HTTPException(status_code=400, detail="You have already reported this photo")
    
    # Create report
    report_id = f"rep_{uuid.uuid4().hex[:12]}"
    report_doc = {
        "report_id": report_id,
        "item_type": "photo",
        "item_id": photo_id,
        "reporter_id": user["user_id"],
        "reporter_name": user["name"],
        "reason": report_data.reason or "",
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.reports.insert_one(report_doc)
    
    # Check if threshold reached
    report_count = await db.reports.count_documents({"item_type": "photo", "item_id": photo_id})
    if report_count >= REPORT_THRESHOLD:
        await db.board_photos.update_one(
            {"photo_id": photo_id},
            {"$set": {"is_deleted": True, "deleted_reason": "auto_reported"}}
        )
        return {"message": "Content has been automatically removed due to multiple reports", "removed": True, "report_count": report_count}
    
    return {"message": "Report submitted", "removed": False, "report_count": report_count}

@api_router.get("/reports/{item_type}/{item_id}")
async def get_reports(
    item_type: str,
    item_id: str,
    user: dict = Depends(get_current_user)
):
    """Get reports for an item (only owner/uploader can see reporters)."""
    if item_type not in ["postit", "photo", "capsule"]:
        raise HTTPException(status_code=400, detail="Invalid item type")
    
    # Get the item to check ownership
    if item_type == "postit":
        item = await db.postits.find_one({"postit_id": item_id}, {"_id": 0})
        is_owner = item.get("board_owner_id") == user["user_id"] if item else False
    elif item_type == "photo":
        item = await db.board_photos.find_one({"photo_id": item_id}, {"_id": 0})
        is_owner = item.get("board_owner_id") == user["user_id"] if item else False
    else:  # capsule
        item = await db.time_capsule_items.find_one({"item_id": item_id}, {"_id": 0})
        is_owner = item.get("uploaded_by") == user["user_id"] if item else False
    
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    
    reports = await db.reports.find(
        {"item_type": item_type, "item_id": item_id}, {"_id": 0}
    ).to_list(100)
    
    report_count = len(reports)
    
    # Check if current user has reported
    user_has_reported = any(r["reporter_id"] == user["user_id"] for r in reports)
    
    if is_owner:
        # Owner sees full details
        return {
            "report_count": report_count,
            "user_has_reported": user_has_reported,
            "reporters": [{"name": r["reporter_name"], "reason": r["reason"], "created_at": r["created_at"]} for r in reports]
        }
    else:
        # Others just see count
        return {
            "report_count": report_count,
            "user_has_reported": user_has_reported,
            "reporters": []
        }

@api_router.post("/reports/capsule/{item_id}")
async def report_capsule_item(
    item_id: str,
    report_data: ReportCreate,
    user: dict = Depends(get_current_user)
):
    """Report a time capsule item."""
    # Verify item exists
    item = await db.time_capsule_items.find_one({"item_id": item_id, "is_deleted": False}, {"_id": 0})
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    
    # Check if user already reported this
    existing_report = await db.reports.find_one({
        "item_type": "capsule",
        "item_id": item_id,
        "reporter_id": user["user_id"]
    })
    if existing_report:
        raise HTTPException(status_code=400, detail="You have already reported this item")
    
    # Create report
    report_id = f"rep_{uuid.uuid4().hex[:12]}"
    report_doc = {
        "report_id": report_id,
        "item_type": "capsule",
        "item_id": item_id,
        "reporter_id": user["user_id"],
        "reporter_name": user["name"],
        "reason": report_data.reason or "",
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.reports.insert_one(report_doc)
    
    # Check if threshold reached
    report_count = await db.reports.count_documents({"item_type": "capsule", "item_id": item_id})
    if report_count >= REPORT_THRESHOLD:
        await db.time_capsule_items.update_one(
            {"item_id": item_id},
            {"$set": {"is_deleted": True, "deleted_reason": "auto_reported"}}
        )
        return {"message": "Content has been automatically removed due to multiple reports", "removed": True, "report_count": report_count}
    
    return {"message": "Report submitted", "removed": False, "report_count": report_count}

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=False,
    allow_origins=os.environ.get('CORS_ORIGINS', 'http://localhost:3000').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
async def startup():
    global db_pool, db
    if not SUPABASE_URL or not SUPABASE_ANON_KEY or not SUPABASE_SERVICE_ROLE_KEY:
        raise RuntimeError("SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY are required")
    if not SUPABASE_DB_URL:
        raise RuntimeError("SUPABASE_DB_URL must be configured in backend/.env")
    db_pool = await asyncpg.create_pool(SUPABASE_DB_URL, min_size=1, max_size=10)
    db = SupabaseDatabase(db_pool)
    await db_pool.fetchval("SELECT 1")
    logger.info("Connected to Supabase Postgres and Storage configuration is present")

@app.on_event("shutdown")
async def shutdown():
    if db_pool:
        await db_pool.close()

