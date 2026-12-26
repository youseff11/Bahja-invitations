"""القوالب في لوحة التحكم: القائمة، الإخفاء/الحذف، الإنشاء، واستيراد ZIP/HTML.

مطابق لـ‎dashboard_templates‎ و‎template_create‎ في ‎views.py‎ القديم. الاستيراد بيعدّي
على ‎templateimport.import_template‎ بنفس حدوده (٥٠ ميجا للملف، حماية ZIP bomb، المسارات
الخارجة عن الفولدر…) — وبنرفض الحجم الكبير قبل ما الملف يتقرا في الذاكرة.
"""

from __future__ import annotations

import logging
import re

from django import forms
from django.db import transaction
from django.db.models import Count, Q
from django.http import Http404
from django.urls import path, reverse

from .. import blocks as blocks_engine
from .. import templateimport
from ..forms import TemplateForm
from .. import compose
from ..models import NO_CATEGORY, Invitation, Template, category_choices
from .dashboard_common import (
    editor_url,
    check_upload,
    raise_invalid,
    snake_keys,
    staff_api,
)
from .http import ApiError, json_body

logger = logging.getLogger(__name__)
COLOR_RE = re.compile(r"#[0-9a-f]{6}")


def _template_row(tpl, labels: dict) -> dict:
    blocks = (tpl.document or {}).get("blocks") if isinstance(tpl.document, dict) else None
    return {
        "id": tpl.pk,
        "slug": tpl.slug,
        "name": tpl.name,
        "description": tpl.description,
        "category": tpl.category,
        "categoryLabel": labels.get(tpl.category, tpl.category),
        "source": tpl.source,
        "sourceLabel": tpl.get_source_display(),
        "blocks": len(blocks or []),
        "uses": tpl.uses,
        "isActive": tpl.is_active,
        "cover": tpl.cover_src or None,
        "variantOf": tpl.variant_of_id,
        "color": tpl.color,
        "colorName": tpl.color_name,
        "colorNameEn": tpl.color_name_en,
        "editorUrl": editor_url("templates", tpl.pk),
        "adminUrl": reverse("admin:system_template_change", args=[tpl.pk]),
        "previewUrl": reverse("template_demo", args=[tpl.slug]),
    }


def _get_or_404(pk) -> Template:
    try:
        return Template.objects.defer("preview_render", "runtime_scripts").get(pk=pk)
    except Template.DoesNotExist:
        raise Http404("القالب غير موجود.")


@staff_api("GET", "POST")
def templates(request):
    if request.method == "POST":
        return _create_template(request)
    # المستند محتاجينه لعدد الأقسام بس؛ المعاينة الجاهزة والسكربتات لأ
    qs = Template.objects.defer("preview_render", "runtime_scripts").annotate(
        uses=Count("invitations"))
    choices = category_choices()
    labels = dict(choices)
    return {
        "categories": [{"value": value, "label": label} for value, label in choices],
        "results": [_template_row(tpl, labels) for tpl in qs],
    }


def _quick_edit(request, tpl) -> dict:
    """تعديل سريع للاسم والوصف والتصنيف من كارت القالب — اللي مابيتبعتش مابيتغيّرش."""
    data = json_body(request)
    update_fields = []
    if "name" in data:
        name = str(data["name"] or "").strip()
        max_length = Template._meta.get_field("name").max_length
        if not name:
            raise ApiError(400, "validation_error", "اسم القالب مطلوب.",
                           fields={"name": "اسم القالب مطلوب."})
        if len(name) > max_length:
            message = f"الاسم أطول من {max_length} حرف."
            raise ApiError(400, "validation_error", message, fields={"name": message})
        tpl.name = name
        update_fields.append("name")
    if "description" in data:
        tpl.description = str(data["description"] or "").strip()
        update_fields.append("description")
    if "category" in data:
        category = str(data["category"] or "")
        if category not in {value for value, _label in category_choices()}:
            raise ApiError(400, "validation_error", "التصنيف غير صالح.",
                           fields={"category": "التصنيف غير صالح."})
        tpl.category = category
        update_fields.append("category")
    if "composePieces" in data:
        # حتت قسم «بذوقكم» (‎system/compose.py‎ فيه الشكل)
        try:
            tpl.compose_pieces = compose.clean(data["composePieces"])
        except compose.ComposeError as exc:
            raise ApiError(400, "validation_error", str(exc)) from None
        update_fields.append("compose_pieces")
    if update_fields:
        tpl.save(update_fields=[*update_fields, "updated_at"])
    return {"id": tpl.pk, "name": tpl.name, "description": tpl.description,
            "category": tpl.category, "composePieces": tpl.compose_pieces or {}}


@staff_api("PATCH", "DELETE")
def template_detail(request, pk):
    tpl = _get_or_404(pk)
    if request.method == "PATCH":
        return _quick_edit(request, tpl)
    # الدعوات بتاخد نسخة مستقلة من المستند وقت الإنشاء، فحذف القالب مابيأثرش عليها —
    # بس اللي اتستخدم بنسيبه عشان الإحصائيات تفضل صح
    used = Invitation.all_objects.filter(template=tpl).count()  # ومعاها اللي في السلة (‎PROTECT‎)
    if used:
        raise ApiError(
            409, "template_in_use",
            f"«{tpl.name}» متستخدم في {used} دعوة — اخفيه بدل ما تحذفه.")
    name = tpl.name
    with transaction.atomic():
        # لو ده الأساسي: أول لون تحته ياخد مكانه عشان المجموعة ماتتفكش
        heir = tpl.variants.only("id").first()
        if heir:
            tpl.variants.exclude(pk=heir.pk).update(variant_of=heir)
        tpl.delete()
    return {"deleted": True, "name": name}


VARIANTS_MAX = 8


def _variant_text(row: dict, key: str, field: str) -> str:
    value = str(row.get(key) or "").strip()
    max_length = Template._meta.get_field(field).max_length
    if len(value) > max_length:
        raise ApiError(400, "validation_error", f"اسم اللون أطول من {max_length} حرف.")
    return value


@staff_api("PUT")
def template_variants(request, pk):
    """ألوان نفس التصميم: ‎PUT {members: [{id, color, colorName, colorNameEn}]}‎.

    أول واحد هو الأساسي (كارته اللي بيظهر)، والقايمة بتستبدل مجموعة القالب كلها:
    اللي اتشال منها بيرجع قالب لوحده."""
    tpl = _get_or_404(pk)
    rows = json_body(request).get("members")
    if (not isinstance(rows, list) or not rows
            or not all(isinstance(r, dict) and type(r.get("id")) is int for r in rows)):
        raise ApiError(400, "validation_error", "members لازم تكون قايمة قوالب.")
    if len(rows) > VARIANTS_MAX:
        raise ApiError(400, "validation_error", f"أقصى عدد {VARIANTS_MAX} ألوان للقالب الواحد.")
    ids = [r["id"] for r in rows]
    if len(set(ids)) != len(ids):
        raise ApiError(400, "validation_error", "فيه قالب متكرر في الألوان.")

    root = tpl.variant_of_id or tpl.pk
    with transaction.atomic():
        found = {t.pk: t for t in Template.objects.filter(pk__in=ids).only(
            "id", "name", "variant_of", "color", "color_name", "color_name_en")}
        if len(found) != len(ids):
            raise ApiError(400, "validation_error", "فيه قالب مش موجود في القايمة.")
        # قالب من مجموعة ألوان تانية (أساسي فيها أو تابع) لازم يتشال منها الأول
        leads = set(Template.objects.filter(variant_of__in=ids).values_list("variant_of", flat=True))
        for t in found.values():
            if (t.variant_of_id or t.pk) != root and (t.variant_of_id or t.pk in leads):
                raise ApiError(400, "validation_error",
                               f"«{t.name}» متجمّع مع قالب تاني — شيله من هناك الأول.")
        for row in rows:
            t = found[row["id"]]
            t.color = str(row.get("color") or "").strip().lower()
            if t.color and not COLOR_RE.fullmatch(t.color):
                raise ApiError(400, "validation_error", "اللون لازم يكون بالشكل #7a1224.")
            t.color_name = _variant_text(row, "colorName", "color_name")
            t.color_name_en = _variant_text(row, "colorNameEn", "color_name_en")
            t.variant_of_id = None if t.pk == ids[0] else ids[0]
        Template.objects.filter(Q(variant_of=root) | Q(pk=root)).exclude(pk__in=ids).update(variant_of=None)
        Template.objects.bulk_update(
            found.values(), ["variant_of", "color", "color_name", "color_name_en"])
    return {"id": ids[0], "name": found[ids[0]].name, "count": len(ids)}


@staff_api("POST")
def template_toggle(request, pk):
    tpl = _get_or_404(pk)
    tpl.is_active = not tpl.is_active
    tpl.save(update_fields=["is_active", "updated_at"])
    return {"id": tpl.pk, "name": tpl.name, "isActive": tpl.is_active}


class _CoverForm(forms.Form):
    cover_image = forms.ImageField(label="صورة الغلاف", error_messages={
        "required": "اختر صورة الخلفية.",
    })


@staff_api("POST", "DELETE")
def template_cover(request, pk):
    """إضافة/تغيير (‎POST‎) أو حذف (‎DELETE‎) خلفية كارت القالب (صورة الغلاف)."""
    tpl = _get_or_404(pk)
    if request.method == "DELETE":
        if tpl.cover_image:
            tpl.cover_image.delete(save=False)
        tpl.cover_url = ""
        tpl.save(update_fields=["cover_image", "cover_url", "updated_at"])
        return {"id": tpl.pk, "name": tpl.name, "cover": None}

    upload = request.FILES.get("coverImage")
    check_upload(upload, label="صورة الغلاف")
    form = _CoverForm({}, {"cover_image": upload})
    if not form.is_valid():
        raise_invalid(form)
    if tpl.cover_image:
        tpl.cover_image.delete(save=False)
    tpl.cover_image = form.cleaned_data["cover_image"]
    # الصورة المرفوعة بتتقدّم على الرابط في ‎cover_src‎؛ نفضّيه عشان مايرجعش لو اتحذفت
    tpl.cover_url = ""
    tpl.save(update_fields=["cover_image", "cover_url", "updated_at"])
    return {"id": tpl.pk, "name": tpl.name, "cover": tpl.cover_src or None}


def _create_template(request) -> dict:
    """قالب فارغ — بعده فريق العمل بيروح للمحرر."""
    check_upload(request.FILES.get("coverImage"), label="صورة الغلاف")
    form = TemplateForm(snake_keys(request.POST), {"cover_image": request.FILES.get("coverImage")})
    if not form.is_valid():
        raise_invalid(form)
    template = form.save(commit=False)
    template.document = blocks_engine.empty_document()
    template.preview_render = {}
    template.source = "editor"
    template.created_by = request.user
    template.is_active = True
    template.sort_order = 0
    template.runtime_scripts = []
    template.runtime_root_attrs = {}
    template.required_features = []
    # Template.save() يولّد slug فريداً تلقائياً لو تركه المستخدم فارغاً.
    template.save()
    return {
        "id": template.pk,
        "name": template.name,
        "editorUrl": editor_url("templates", template.pk),
    }


@staff_api("POST")
def template_import(request):
    upload = request.FILES.get("file")
    if upload is None:
        raise ApiError(400, "validation_error", "ارفع ملف HTML أو أرشيف ZIP.",
                       fields={"file": "ارفع ملف HTML أو أرشيف ZIP."})
    # حد الاستيراد (٥٠ ميجا) قبل أي قراءة للملف في الذاكرة
    if upload.size > templateimport.MAX_ARCHIVE_BYTES:
        raise ApiError(400, "import_failed", "حجم الملف أكبر من 50 ميجابايت.")

    category = request.POST.get("category") or NO_CATEGORY
    if category not in {value for value, _label in category_choices()}:
        raise ApiError(400, "validation_error", "التصنيف غير صالح.",
                       fields={"category": "التصنيف غير صالح."})
    try:
        tpl = templateimport.import_template(
            upload, name=(request.POST.get("name") or "").strip(), category=category)
    except templateimport.ImportError_ as exc:
        raise ApiError(400, "import_failed", str(exc))
    except Exception as exc:
        # الرسالة العامة كانت بتبلع الاستثناء الحقيقي — بيتسجّل كامل في سجل السيرفر،
        # وبيتعرض ملخّصه لفريق العمل عشان يوصفه (زي الـview القديم).
        logger.exception("فشل استيراد قالب: %s", getattr(upload, "name", "?"))
        raise ApiError(
            400, "import_failed",
            ("تعذّر قراءة الملف. جرّب أرشيف ZIP فيه index.html. "
             f"(السبب الفني: {type(exc).__name__}: {exc})")[:400])

    chars = templateimport.document_text_length(tpl.document)
    return {
        "id": tpl.pk,
        "name": tpl.name,
        "blocks": len(tpl.document.get("blocks", [])),
        "chars": chars,
        "tracks": getattr(tpl, "imported_tracks", 0),
        "scripts": len(getattr(tpl, "runtime_scripts", []) or []),
        # ملف صغير بيعدّي، بس ننبّه فريق العمل عشان يراجع المعاينة
        "thinContent": chars < templateimport.MIN_VISIBLE_CHARS,
    }


urlpatterns = [
    path("dashboard/templates/", templates, name="api_dashboard_templates"),
    path("dashboard/templates/import/", template_import, name="api_dashboard_template_import"),
    path("dashboard/templates/<int:pk>/", template_detail, name="api_dashboard_template"),
    path("dashboard/templates/<int:pk>/toggle/", template_toggle,
         name="api_dashboard_template_toggle"),
    path("dashboard/templates/<int:pk>/variants/", template_variants,
         name="api_dashboard_template_variants"),
    path("dashboard/templates/<int:pk>/cover/", template_cover,
         name="api_dashboard_template_cover"),
]
