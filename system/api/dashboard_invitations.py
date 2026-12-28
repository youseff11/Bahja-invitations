"""الدعوات في لوحة التحكم: القائمة، النسخ، الحذف وسلة المحذوفات، والإنشاء.

«حذف» بيودّي الدعوة لسلة المحذوفات (‎deleted_at‎ + مسودة) — من السلة تترجع
أو تتمسح نهائي بـ‎_delete_invitation‎ (الدعوة وضيوفها وردودها وملفاتها).

السلوك مطابق لـ‎dashboard_invitations‎ و‎invitation_create‎ في ‎views.py‎ القديم —
وبنعيد استخدام ‎_duplicate_invitation‎ و‎_delete_invitation‎ بدل نسخهم (فيهم منطق
الأصول والملفات المشتركة).
"""

from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

from django.conf import settings
from django.db import transaction
from django.db.models import F, Q, Sum
from django.db.models.fields.json import KT
from django.http import Http404
from django.urls import path
from django.utils import timezone

from ..models import Asset, Customer, Invitation, Plan, Settlement, Template
from ..services import _delete_invitation, _duplicate_invitation
from .dashboard_common import (
    editor_url,
    TEMPLATE_HEAVY_FIELDS,
    fmt_dt,
    iso,
    money,
    staff_api,
    with_guest_rsvp_counts,
)
from .http import ApiError, json_body

EVENT_TYPES = ["زفاف", "خطوبة", "كتب كتاب", "حنة", "عيد ميلاد", "تخرّج", "عقيقة"]


def _invitation_row(inv) -> dict:
    return {
        "id": inv.pk,
        "title": inv.title,
        "slug": inv.slug,
        "customerName": inv.customer.name,
        "templateName": inv.template.name,
        "status": inv.status,
        "guests": inv.guest_total,
        "rsvps": inv.rsvp_total,
        "views": inv.public_views,
        "paidAmount": money(inv.paid_amount),
        "paymentStatus": inv.payment_status,
        "unpaidDeadline": iso(inv.unpaid_deadline),
        "createdAt": iso(inv.created_at),
        "createdLabel": fmt_dt(inv.created_at, "j M Y"),
        "createdTitle": fmt_dt(inv.created_at, "j F Y — g:i A"),
        "url": inv.get_absolute_url(),
        "clientUrl": inv.get_client_followup_url(),
        "venueUrl": inv.get_venue_url(),
        "editorUrl": editor_url("invitations", inv.pk),
    }


@staff_api("GET", "POST")
def invitations(request):
    if request.method == "POST":
        return _create_invitation(request)

    Invitation.draft_unpaid_overdue()  # اللي عدّت ساعتها وحسابها «لسه» تظهر مسودة
    q = (request.GET.get("q") or "").strip()
    status = request.GET.get("status", "")
    template_id = (request.GET.get("template") or "").strip()
    # الصفحة بتعرض أسماء وأرقام بس — من غير مستند الدعوة ولا مستند قالبها (كان ٢٥ ثانية)
    qs = with_guest_rsvp_counts(
        Invitation.objects.select_related("customer", "template", "plan").defer(
            "document",
            *(f"template__{field}" for field in TEMPLATE_HEAVY_FIELDS),
        )
    ).order_by("-created_at", "-id")
    if q:
        qs = qs.filter(
            Q(title__icontains=q) | Q(customer__name__icontains=q)
            | Q(slug__icontains=q) | Q(name_one__icontains=q) | Q(name_two__icontains=q)
        )
    if status:
        qs = qs.filter(status=status)
    if template_id.isdigit():
        qs = qs.filter(template_id=int(template_id))
    else:
        template_id = ""
    # القوالب اللي عليها دعوات بس، وأسماء بس
    template_choices = (
        Template.objects.filter(invitations__isnull=False)
        .values_list("pk", "name").distinct().order_by("name")
    )
    return {
        "filters": {"q": q, "status": status, "template": template_id},
        "statusChoices": [{"value": value, "label": label}
                          for value, label in Invitation.STATUS_CHOICES],
        "paymentChoices": [value for value, _ in Invitation.PAYMENT_CHOICES],
        "templateChoices": [{"id": pk, "name": name} for pk, name in template_choices],
        "totalPaid": money(qs.aggregate(t=Sum("paid_amount"))["t"] or 0),
        "settlement": _settlement_info(),
        "results": [_invitation_row(inv) for inv in qs],
        "trashCount": Invitation.all_objects.filter(deleted_at__isnull=False).count(),
    }


def _settlement_info() -> dict:
    """خانة التصفية: اللي لسه متصفاش بين الشريكين (لكل الدعوات، من غير الفلتر) وآخر تصفية."""
    last = Settlement.objects.first()
    return {
        "pending": money(Settlement.pending()),
        "lastAmount": money(last.amount) if last else None,
        "lastAt": iso(last.created_at) if last else None,
        "lastLabel": fmt_dt(last.created_at, "j M Y") if last else None,
    }


@staff_api("POST")
def invitations_settle(request):
    """«تم التصفية»: بيسجّل اللي لسه متصفاش فالخانة ترجع صفر وتبدأ تعدّ من الأول."""
    amount = Settlement.pending()
    if amount <= 0:
        raise ApiError(400, "nothing_to_settle", "مفيش حاجة لسه متصفتش.")
    Settlement.objects.create(amount=amount)
    return {"settled": money(amount), "settlement": _settlement_info()}


@staff_api("GET")
def invitations_income(request):
    """كل المبالغ بأيامها (لكل الدعوات اللي مش في السلة، من غير الفلتر): الواجهة بتجمع منها
    أي فترة وتحسب الأسابيع. ‎estimated‎ = اتدفع قبل سجل الدفعات فتاريخه يوم عمل الدعوة."""
    entries = []
    paid = (Invitation.objects.filter(paid_amount__gt=0)
            .only("title", "paid_amount", "created_at").prefetch_related("payments"))
    for inv in paid:
        left = inv.paid_amount
        # من الأحدث: لو «المدفوع» اتقلّل من إدارة البيانات، المجموع يفضل مساوي ليه
        for payment in inv.payments.all():
            amount = min(payment.amount, left)
            if amount > 0:
                entries.append(_income_entry(inv, amount, payment.created_at, False))
            left -= max(amount, 0)
        if left > 0:
            entries.append(_income_entry(inv, left, inv.created_at, True))
    entries.sort(key=lambda entry: entry["date"], reverse=True)
    return {"today": timezone.localdate().isoformat(), "entries": entries}


def _income_entry(inv, amount, when, estimated) -> dict:
    return {
        "invitationId": inv.pk,
        "title": inv.title,
        "amount": money(amount),
        "date": timezone.localtime(when).date().isoformat(),
        "estimated": estimated,
    }


@staff_api("PATCH", "DELETE")
def invitation_detail(request, pk):
    inv = _get_or_404(pk)
    if request.method == "PATCH":
        data = json_body(request)
        if "status" in data:
            return _update_status(inv, data)
        if "paymentStatus" in data:
            return _update_payment_status(inv, data)
        if "favorite" in data:
            return _update_favorite(inv, data)
        return _update_paid_amount(inv, data)
    return _move_to_trash(inv)


def _move_to_trash(inv) -> dict:
    """الحذف من الجدول: الدعوة بتبقى مسودة (اللينك يقف) وتروح السلة بكل حاجتها."""
    inv.deleted_at = timezone.now()
    inv.status = "draft"
    inv.save(update_fields=["deleted_at", "status", "updated_at"])
    return {"deleted": True, "trashed": True, "title": inv.title}


def _update_paid_amount(inv, data) -> dict:
    """تعديل «المدفوع» يدوي من الجدول — فاضي = صفر."""
    raw = str(data.get("paidAmount") or "").strip().replace(",", "")
    raw = raw.translate(str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789"))
    try:
        amount = Decimal(raw or "0")
    except InvalidOperation:
        amount = None
    if amount is None or not amount.is_finite() or amount < 0 or amount >= Decimal("1e8"):
        message = "اكتب مبلغ صحيح."
        raise ApiError(400, "validation_error", message, fields={"paidAmount": message})
    inv.set_paid_amount(amount.quantize(Decimal("1"), rounding=ROUND_HALF_UP))  # جنيه صحيح زي العرض
    return {"id": inv.pk, "paidAmount": money(inv.paid_amount)}


def _update_favorite(inv, data) -> dict:
    """نجمة صفحة «نماذج». ‎update()‎ مش ‎save()‎: مجرد علامة، فمابتغيّرش ‎updated_at‎ للدعوة."""
    value = data.get("favorite")
    if not isinstance(value, bool):
        message = "قيمة المفضلة لازم تكون true أو false."
        raise ApiError(400, "validation_error", message, fields={"favorite": message})
    Invitation.objects.filter(pk=inv.pk).update(is_favorite=value)
    return {"id": inv.pk, "favorite": value}


def _update_status(inv, data) -> dict:
    """تغيير الحالة (مسودة/منشورة/…) من الجدول من غير فتح المحرر.
    ‎save()‎ بيحط ‎published_at‎ أول مرة تتنشر."""
    status = str(data.get("status") or "").strip()
    if status not in dict(Invitation.STATUS_CHOICES):
        message = "حالة غير معروفة."
        raise ApiError(400, "validation_error", message, fields={"status": message})
    if status != inv.status:
        inv.status = status
        inv.save(update_fields=["status", "updated_at"])  # ‎save()‎ بيزوّد ‎published_at/live_since‎
    return {"id": inv.pk, "status": inv.status, "unpaidDeadline": iso(inv.unpaid_deadline)}


def _update_payment_status(inv, data) -> dict:
    """«الحساب»: لسه / عربون / دفع بالكامل / هدية. الرجوع لـ«لسه» في دعوة منشورة = ساعة
    جديدة من دلوقتي، مش رجوع فوري لمسودة."""
    value = str(data.get("paymentStatus") or "").strip()
    if value not in dict(Invitation.PAYMENT_CHOICES):
        message = "حالة حساب غير معروفة."
        raise ApiError(400, "validation_error", message, fields={"paymentStatus": message})
    if value != inv.payment_status:
        was_unpaid = inv.payment_status == Invitation.PAYMENT_UNPAID
        inv.payment_status = value
        fields = ["payment_status", "updated_at"]
        if value == Invitation.PAYMENT_UNPAID and not was_unpaid and inv.status == "published":
            inv.live_since = timezone.now()
            fields.append("live_since")
        inv.save(update_fields=fields)
    return {"id": inv.pk, "paymentStatus": inv.payment_status,
            "unpaidDeadline": iso(inv.unpaid_deadline)}


@staff_api("POST")
def invitation_duplicate(request, pk):
    src = _get_or_404(
        pk, Invitation.objects.select_related("customer", "template", "plan"))
    dup = _duplicate_invitation(src)
    return {"id": dup.pk, "title": dup.title, "sourceTitle": src.title}


# ---------------------------------------------------------------- سلة المحذوفات
def _trash_queryset():
    return with_guest_rsvp_counts(
        Invitation.all_objects.filter(deleted_at__isnull=False)
        .select_related("customer", "template")
        .defer("document", *(f"template__{field}" for field in TEMPLATE_HEAVY_FIELDS))
    ).order_by("-deleted_at", "-id")


def _trash_row(inv) -> dict:
    return {
        "id": inv.pk,
        "title": inv.title,
        "slug": inv.slug,
        "customerName": inv.customer.name,
        "templateName": inv.template.name,
        "guests": inv.guest_total,
        "rsvps": inv.rsvp_total,
        "paidAmount": money(inv.paid_amount),
        "deletedAt": iso(inv.deleted_at),
        "deletedLabel": fmt_dt(inv.deleted_at, "j M Y — g:i A"),
        "createdLabel": fmt_dt(inv.created_at, "j M Y"),
    }


@staff_api("GET")
def invitations_trash(request):
    return {"results": [_trash_row(inv) for inv in _trash_queryset()]}


def _get_trashed_or_404(pk):
    try:
        return Invitation.all_objects.get(pk=pk, deleted_at__isnull=False)
    except Invitation.DoesNotExist:
        raise Http404("الدعوة مش في سلة المحذوفات.")


@staff_api("POST")
def invitation_restore(request, pk):
    """ترجع لقايمة الدعوات زي ما كانت — مسودة، وتتنشر تاني من الجدول وقت ما تحب."""
    inv = _get_trashed_or_404(pk)
    inv.deleted_at = None
    inv.save(update_fields=["deleted_at", "updated_at"])
    return {"id": inv.pk, "title": inv.title, "status": inv.status}


@staff_api("DELETE")
def invitation_purge(request, pk):
    """مسح نهائي من السلة بس: الدعوة وضيوفها وردودها وملفاتها اللي مش مستخدمة في حتة تانية."""
    inv = _get_trashed_or_404(pk)
    title = inv.title
    _delete_invitation(inv)
    return {"deleted": True, "title": title}


# ---------------------------------------------------------------- النماذج
def _cover_thumbs(urls) -> dict:
    """رابط الغلاف ← مصغّرته (‎480px‎) من مكتبة الصور؛ الأصل ‎1200px‎ تقيل على شبكة فيها كل الدعوات."""
    names = [url.removeprefix(settings.MEDIA_URL) for url in urls]
    assets = Asset.objects.filter(file__in=names).exclude(thumb="").exclude(thumb=None)
    return {asset.url: asset.thumb_url for asset in assets}


def _sample_row(inv, thumbs) -> dict:
    template_cover = inv.template.cover_src or None
    share_image = (inv.share_image or "").strip()
    return {
        "id": inv.pk,
        "templateId": inv.template_id,
        "templateName": inv.template.display_name,
        "templateCover": template_cover,
        "cover": thumbs.get(share_image, share_image) or template_cover,
        "names": " & ".join(n for n in (inv.name_one.strip(), inv.name_two.strip()) if n)
                 or inv.title,
        "eventType": inv.event_type,
        "status": inv.status,
        "isLive": inv.is_live,
        "favorite": inv.is_favorite,
        "createdAt": inv.created_at.isoformat(),
        "url": inv.get_absolute_url(),
    }


@staff_api("GET")
def invitations_samples(request):
    """صفحة «نماذج»: كل الدعوات باسم قالبها وبغلافها هي (صورة المشاركة)، عشان عيّنة تتبعت لعميل بسرعة.

    الشغّالة الأول (رابطها بيفتح عند العميل)، ودعوات نفس القالب جنب بعض والأحدث قبل.
    دعوة من غير غلاف بتاخد غلاف قالبها، زي معاينة رابطها على واتساب بالظبط.
    """
    Invitation.draft_unpaid_overdue()
    # الغلاف بيتقري من جوه المستند في القاعدة، من غير تحميل المستندات نفسها
    rows = (Invitation.objects.select_related("template")
            .annotate(share_image=KT("document__settings__share_image"))
            .defer("document", *(f"template__{field}" for field in TEMPLATE_HEAVY_FIELDS))
            .order_by("template__sort_order", "template_id", "-created_at", "-id"))
    thumbs = _cover_thumbs([inv.share_image for inv in rows if inv.share_image])
    return {"results": sorted((_sample_row(inv, thumbs) for inv in rows), key=lambda r: not r["isLive"])}


def _get_or_404(pk, queryset=None):
    try:
        return (queryset or Invitation.objects.all()).get(pk=pk)
    except Invitation.DoesNotExist:
        raise Http404("الدعوة غير موجودة.")


# ---------------------------------------------------------------- الإنشاء
@staff_api("GET")
def invitation_options(request):
    """خيارات نموذج «دعوة جديدة»: كل القوالب (حتى المخفية) والباقات والعملاء."""
    # كل القوالب — حتى المخفية: «الإخفاء» بيشيل القالب من المعرض العام بس. الظاهرة الأول.
    templates = (Template.objects.order_by("-is_active", "sort_order", "-created_at")
                 .defer(*TEMPLATE_HEAVY_FIELDS))
    return {
        "templates": [
            {"id": t.pk, "name": t.name, "cover": t.cover_src or None, "isActive": t.is_active,
             "variantOf": t.variant_of_id}
            for t in templates
        ],
        "plans": [
            {"id": p.pk, "name": p.name, "price": money(p.price)}
            for p in Plan.objects.filter(is_active=True)
        ],
        "customers": [
            {"id": c.pk, "name": c.name, "phone": c.phone}
            for c in Customer.objects.all()[:200]
        ],
        "eventTypes": EVENT_TYPES,
    }


def _create_invitation(request) -> dict:
    data = json_body(request)

    def text(key: str) -> str:
        return str(data.get(key) or "").strip()

    template_id = str(data.get("templateId") or "").strip()
    template = Template.objects.filter(pk=template_id).first() if template_id.isdigit() else None
    if template is None:
        raise ApiError(400, "validation_error", "اختر قالباً.",
                       fields={"templateId": "اختر قالباً."})

    # الباقة اختيارية — «بدون باقة» = كل المزايا مفتوحة
    plan = None
    plan_id = str(data.get("planId") or "").strip()
    if plan_id:
        plan = Plan.objects.filter(pk=plan_id).first() if plan_id.isdigit() else None
        if plan is None:
            raise ApiError(400, "validation_error", "الباقة غير موجودة.",
                           fields={"planId": "الباقة غير موجودة."})

    customer_id = str(data.get("customerId") or "").strip()
    customer = Customer.objects.filter(pk=customer_id).first() if customer_id.isdigit() else None
    if not customer:
        name = text("customerName")
        if not name:
            message = "اكتب اسم العميل أو اختر عميلاً موجوداً."
            raise ApiError(400, "validation_error", message,
                           fields={"customerName": message})
        customer = Customer.objects.create(
            name=name[:120],
            phone=text("customerPhone")[:40],
            email=text("customerEmail")[:200],
        )

    with transaction.atomic():
        invitation = Invitation.objects.create(
            customer=customer, template=template, plan=plan,
            name_one=text("nameOne")[:120],
            name_two=text("nameTwo")[:120],
            event_type=(text("eventType") or "زفاف")[:40],
            document=template.get_document(),   # نسخة مستقلة من القالب
            status="draft",
        )
        Template.objects.filter(pk=template.pk).update(usage_count=F("usage_count") + 1)
    return {
        "id": invitation.pk,
        "editorUrl": editor_url("invitations", invitation.pk),
    }


urlpatterns = [
    path("dashboard/invitations/", invitations, name="api_dashboard_invitations"),
    path("dashboard/invitations/settle/", invitations_settle,
         name="api_dashboard_invitations_settle"),
    path("dashboard/invitations/income/", invitations_income,
         name="api_dashboard_invitations_income"),
    path("dashboard/invitations/options/", invitation_options,
         name="api_dashboard_invitation_options"),
    path("dashboard/invitations/<int:pk>/", invitation_detail,
         name="api_dashboard_invitation"),
    path("dashboard/invitations/<int:pk>/duplicate/", invitation_duplicate,
         name="api_dashboard_invitation_duplicate"),
    path("dashboard/invitations/samples/", invitations_samples,
         name="api_dashboard_invitations_samples"),
    path("dashboard/invitations/trash/", invitations_trash,
         name="api_dashboard_invitations_trash"),
    path("dashboard/invitations/<int:pk>/restore/", invitation_restore,
         name="api_dashboard_invitation_restore"),
    path("dashboard/invitations/<int:pk>/purge/", invitation_purge,
         name="api_dashboard_invitation_purge"),
]
