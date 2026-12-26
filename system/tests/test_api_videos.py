"""فيديو الدعوة: الطلب من اللوحة، رمز سيرفر التصوير، والتنزيل من صفحة العميل."""

import json
import shutil
import tempfile
import urllib.error
from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone

from system.models import Customer, Invitation, InvitationVideo, Template
from system.services import _delete_invitation

MP4 = b"\x00\x00\x00\x18ftypmp42" + b"0" * 64
MEDIA = tempfile.mkdtemp()


def tearDownModule():
    shutil.rmtree(MEDIA, ignore_errors=True)


@override_settings(PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"],
                   MEDIA_ROOT=MEDIA, GITHUB_VIDEO_TOKEN="ghp-test")
class InvitationVideoTests(TestCase):
    def setUp(self):
        self.template = Template.objects.create(name="قالب", slug="tpl", document={"version": 1, "blocks": []})
        self.customer = Customer.objects.create(name="عميل", phone="0100")
        self.inv = Invitation.objects.create(
            customer=self.customer, template=self.template, slug="one", name_one="ليلى", name_two="أحمد",
            status="draft", event_date=timezone.now(), venue="القاعة", password="1234")
        self.url = f"/api/v1/dashboard/invitations/{self.inv.pk}/video/"
        self.client.force_login(User.objects.create_user("staff", password="x", is_staff=True))

    def request_video(self):
        """يطلب فيديو ويرجّع الرمز اللي اتبعت لـGitHub."""
        with patch("system.api.videos._dispatch") as dispatch:
            response = self.client.post(self.url)
        self.assertEqual(response.status_code, 200, response.content)
        return dispatch.call_args.args[0]

    def send(self, url, token, **kwargs):
        return self.client.post(url, HTTP_X_VIDEO_TOKEN=token, **kwargs)

    def upload(self, token, data=MP4):
        return self.send("/api/v1/video-job/upload/", token,
                         data={"file": SimpleUploadedFile("v.mp4", data), "duration": "46.5"})

    def test_guards(self):
        self.client.logout()
        for method in ("get", "post", "patch"):
            self.assertEqual(getattr(self.client, method)(self.url).status_code, 401)
        self.client.force_login(User.objects.create_user("member", password="x"))
        self.assertEqual(self.client.post(self.url).status_code, 403)
        for token in ("", "nope", "x" * 200):
            self.assertEqual(self.client.get("/api/v1/video-job/", HTTP_X_VIDEO_TOKEN=token).status_code, 403)
            self.assertEqual(self.upload(token).status_code, 403)

    def test_full_flow(self):
        self.assertEqual(self.client.get(self.url).json()["state"], "none")
        token = self.request_video()
        self.assertNotIn(token, json.dumps(list(InvitationVideo.objects.values()), default=str))
        self.assertEqual(self.client.get(self.url).json()["state"], "queued")
        # طلب تاني وهي شغالة
        self.assertEqual(self.client.post(self.url).status_code, 409)

        self.client.logout()
        job = self.client.get("/api/v1/video-job/", HTTP_X_VIDEO_TOKEN=token).json()
        page = self.client.get(job["url"].replace("http://testserver", ""))
        self.assertEqual(page.status_code, 200)             # مسودة وعليها كلمة سر
        self.assertContains(page, '"mode": "view"')
        self.assertNotContains(page, "facebook.com/tr")
        self.inv.refresh_from_db()
        self.assertEqual(self.inv.public_views, 0)
        self.send("/api/v1/video-job/", token, data=json.dumps({"progress": 60}), content_type="application/json")
        self.assertEqual(InvitationVideo.objects.get().progress, 60)
        self.assertEqual(self.upload(token, b"<html>not a video</html>").status_code, 400)
        self.assertEqual(self.upload(token).status_code, 200)

        # الرمز مات: لا رفع تاني ولا فتح للمسودة
        self.assertEqual(self.upload(token).status_code, 403)
        self.assertEqual(self.client.get(f"/i/one/?video={token}").status_code, 404)
        video = InvitationVideo.objects.get()
        self.assertEqual((video.status, video.size, video.duration), ("ready", len(MP4), 46.5))

    def test_token_opens_its_own_invitation_only(self):
        token = self.request_video()
        Invitation.objects.create(customer=self.customer, template=self.template, slug="two",
                                  status="draft", event_date=timezone.now())
        self.assertEqual(self.client.get(f"/i/two/?video={token}").status_code, 404)

    def test_new_video_replaces_old_file_and_marks_outdated(self):
        self.upload(self.request_video())
        old = InvitationVideo.objects.get().file
        self.assertFalse(self.client.get(self.url).json()["outdated"])
        Invitation.objects.filter(pk=self.inv.pk).update(paid_amount=500)
        self.assertFalse(self.client.get(self.url).json()["outdated"])
        Invitation.objects.filter(pk=self.inv.pk).update(venue="قاعة تانية")
        self.assertTrue(self.client.get(self.url).json()["outdated"])

        token = self.request_video()
        body = self.client.get(self.url).json()
        self.assertEqual((body["state"], body["file"]["name"]), ("queued", "one.mp4"))   # القديم لسه متاح
        self.upload(token)
        self.assertFalse(old.storage.exists(old.name))
        self.assertFalse(self.client.get(self.url).json()["outdated"])

    def test_failure_and_timeout_can_be_retried(self):
        token = self.request_video()
        self.send("/api/v1/video-job/", token, data=json.dumps({"error": "capture"}), content_type="application/json")
        self.assertEqual(self.client.get(self.url).json()["error"], "capture")
        token = self.request_video()
        InvitationVideo.objects.update(requested_at=timezone.now() - timedelta(hours=2))
        body = self.client.get(self.url).json()
        self.assertEqual((body["state"], body["error"]), ("failed", "timeout"))
        self.assertEqual(self.upload(token).status_code, 403)
        self.request_video()

    def test_dispatch_errors(self):
        denied = urllib.error.HTTPError("https://api.github.com", 401, "no", {}, None)
        for error in (denied, TimeoutError()):
            with patch("system.api.videos.urllib.request.urlopen", side_effect=error):
                self.assertEqual(self.client.post(self.url).status_code, 502)
            self.assertEqual(self.client.get(self.url).json()["state"], "failed")
        with override_settings(GITHUB_VIDEO_TOKEN=""):
            self.assertEqual(self.client.post(self.url).status_code, 503)
            self.assertFalse(self.client.get(self.url).json()["configured"])

    def test_client_download_only_when_enabled(self):
        self.upload(self.request_video())
        page = f"/api/v1/client/one/{self.inv.client_token}/"
        self.assertIsNone(self.client.get(page).json()["video"])
        self.assertEqual(self.client.patch(self.url, {"clientEnabled": "yes"},
                                           content_type="application/json").status_code, 400)
        body = self.client.patch(self.url, {"clientEnabled": True}, content_type="application/json").json()
        self.assertTrue(body["clientEnabled"])
        self.assertFalse(body["outdated"])
        self.assertEqual(self.client.get(page).json()["video"]["name"], "one.mp4")

    def test_purge_deletes_file(self):
        self.upload(self.request_video())
        file = InvitationVideo.objects.get().file
        _delete_invitation(self.inv)
        self.assertFalse(file.storage.exists(file.name))
        self.assertFalse(InvitationVideo.objects.exists())
