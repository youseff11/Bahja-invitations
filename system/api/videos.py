"""فيديو الدعوة: زرار الأدمن بيطلبه، وسيرفر GitHub بيصوّره، والملف بيترفع هنا.

الاستضافة مابتستحملش تشغيل كروم وتصوير فيديو، فالتصوير بيتم في
‎.github/workflows/invitation-video.yml‎ بسكربتات ‎tools/invitation-video‎:

1. الأدمن يطلب ← صف ‎InvitationVideo‎ برمز جديد، ونشغّل الـworkflow بـ‎GITHUB_VIDEO_TOKEN‎.
2. السيرفر بالرمز ده بيجيب رابط الدعوة (‎?video=<الرمز>‎ — بيفتح المسودة ومابيعدّش مشاهدة)،
   يبلّغ بالتقدم، ويرفع الـMP4.
3. الرمز بيموت مع نهاية المهمة أو مهلتها.

العميل بينزّله من صفحة المتابعة بتاعته بس لو الأدمن فتحهوله (‎client_video_enabled‎).
"""

from __future__ import annotations

import json
import logging
import urllib.error
import urllib.request

from django.conf import settings
from django.db import transaction
from django.urls import path
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_exempt

from ..models import Invitation, InvitationVideo
from .dashboard_common import iso, staff_api
from .guests_common import invitation_or_404
from .http import ApiError, api_view, json_body

log = logging.getLogger(__name__)

WORKFLOW = "invitation-video.yml"
MAX_BYTES = 40 * 1024 * 1024
TOKEN_HEADER = "HTTP_X_VIDEO_TOKEN"


# ---------------------------------------------------------------- لوحة التحكم
def file_payload(video) -> dict | None:
    if not video or not video.file:
        return None
    return {
        "url": video.file.url,
        "name": f"{video.invitation.slug}.mp4",
        "size": video.size,
        "duration": round(video.duration),
        "madeAt": iso(video.made_at),
    }


def _payload(invitation) -> dict:
    video = InvitationVideo.objects.filter(invitation=invitation).first()
    return {
        "configured": bool(settings.GITHUB_VIDEO_TOKEN),
        "state": video.state if video else "none",
        "progress": video.progress if video else 0,
        "error": (video.error or "timeout") if video and video.state == video.FAILED else "",
        "file": file_payload(video),
        # الدعوة اتعدّلت بعد آخر فيديو: الفيديو بقى قديم
        "outdated": bool(video and video.file and video.made_hash != InvitationVideo.content_of(invitation)),
        "clientEnabled": invitation.client_video_enabled,
    }


def _dispatch(token: str) -> None:
    """يشغّل الـworkflow. الرمز بيتبعت كمدخل، والسكربت بيقراه من ملف الحدث من غير ما يطبعه."""
    request = urllib.request.Request(
        f"https://api.github.com/repos/{settings.GITHUB_VIDEO_REPO}/actions/workflows/{WORKFLOW}/dispatches",
        data=json.dumps({"ref": settings.GITHUB_VIDEO_REF, "inputs": {"token": token}}).encode(),
        headers={
            "Authorization": f"Bearer {settings.GITHUB_VIDEO_TOKEN}",
            "Accept": "application/vnd.github+json",
            "Content-Type": "application/json",
            "User-Agent": "bahja-video",
        },
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=15):
        pass


def _start(invitation) -> None:
    if not settings.GITHUB_VIDEO_TOKEN:
        raise ApiError(503, "video_not_configured", "مفتاح GitHub لسه متحطش على السيرفر.")
    with transaction.atomic():
        video, _ = InvitationVideo.objects.select_for_update().get_or_create(invitation=invitation)
        if video.is_active and video.token_hash:
            raise ApiError(409, "video_in_progress", "الفيديو بيتعمل دلوقتي.")
        token = video.start()
    try:
        _dispatch(token)
    except urllib.error.HTTPError as exc:
        log.warning("video dispatch failed: HTTP %s", exc.code)
        video.fail("github_denied" if exc.code in (401, 403, 404) else "github_error")
        raise ApiError(502, "video_dispatch_failed",
                       "GitHub رفض الطلب. راجع المفتاح وصلاحيته." if exc.code in (401, 403, 404)
                       else "GitHub مش بيرد دلوقتي. جرّب تاني بعد شوية.")
    except OSError:
        log.warning("video dispatch failed: network")
        video.fail("github_error")
        raise ApiError(502, "video_dispatch_failed", "GitHub مش بيرد دلوقتي. جرّب تاني بعد شوية.")


@staff_api("GET", "POST", "PATCH")
def invitation_video(request, pk):
    """‎GET‎ الحالة · ‎POST‎ اعمل فيديو · ‎PATCH {clientEnabled}‎ افتحه أو اقفله للعميل."""
    invitation = invitation_or_404(pk)
    if request.method == "POST":
        _start(invitation)
    elif request.method == "PATCH":
        enabled = json_body(request).get("clientEnabled")
        if not isinstance(enabled, bool):
            raise ApiError(400, "invalid_value", "القيمة لازم تكون تشغيل أو إيقاف.")
        Invitation.objects.filter(pk=invitation.pk).update(client_video_enabled=enabled)
        invitation.client_video_enabled = enabled
    return _payload(invitation)


# ---------------------------------------------------------------- سيرفر التصوير
def _job(request) -> InvitationVideo:
    video = InvitationVideo.by_token(request.META.get(TOKEN_HEADER, ""))
    if video is None:
        raise ApiError(403, "invalid_video_token", "المهمة خلصت أو الرمز غلط.")
    return video


@csrf_exempt
@never_cache
@api_view("GET", "POST")
def video_job(request):
    """‎GET‎ رابط الدعوة للتصوير · ‎POST {progress}‎ أو ‎{error}‎."""
    video = _job(request)
    if request.method == "GET":
        video.status, video.progress = video.RUNNING, max(video.progress, 5)
        video.save(update_fields=["status", "progress"])
        token = request.META[TOKEN_HEADER]
        return {"url": request.build_absolute_uri(f"{video.invitation.get_absolute_url()}?video={token}")}
    data = json_body(request)
    if data.get("error"):
        video.fail(str(data["error"]))
    elif isinstance(data.get("progress"), int):
        video.progress = max(video.progress, min(99, data["progress"]))
        video.save(update_fields=["progress"])
    return {"ok": True}


@csrf_exempt
@never_cache
@api_view("POST")
def video_upload(request):
    video = _job(request)
    upload = request.FILES.get("file")
    if upload is None or not 0 < upload.size <= MAX_BYTES:
        raise ApiError(400, "invalid_video", "الملف ناقص أو كبير.")
    head = upload.read(12)
    upload.seek(0)
    if head[4:8] != b"ftyp":
        raise ApiError(400, "invalid_video", "الملف مش MP4.")
    try:
        duration = min(600.0, max(0.0, float(request.POST.get("duration") or 0)))
    except ValueError:
        duration = 0.0
    video.finish(upload, duration)
    return {"ok": True}


urlpatterns = [
    path("dashboard/invitations/<int:pk>/video/", invitation_video, name="api_invitation_video"),
    path("video-job/", video_job, name="api_video_job"),
    path("video-job/upload/", video_upload, name="api_video_upload"),
]
