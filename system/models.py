"""نماذج البيانات لمنصة "فرحة"."""

from __future__ import annotations

import hashlib
import json
import secrets
import uuid
from datetime import timedelta
from decimal import Decimal
from urllib.parse import quote

from django.conf import settings
from django.core.validators import MinValueValidator, RegexValidator
from django.db import DatabaseError, models
from django.urls import reverse
from django.utils import timezone
from django.utils.text import slugify
from django.utils.translation import get_language

from . import blocks as blocks_engine
from . import images


def _pick(ar: str, en: str) -> str:
    """يرجّع النص الإنجليزي وقت تفعيل الإنجليزية لو كان متوفّراً، وإلا العربي."""
    if (get_language() or "").startswith("en") and (en or "").strip():
        return en
    return ar


def _new_client_token() -> str:
    """رمز عشوائي طويل لرابط متابعة صاحب الدعوة."""
    return secrets.token_urlsafe(32).replace("-", "").replace("_", "")[:40]


def _new_venue_token() -> str:
    """رمز عشوائي طويل لرابط بوابة القاعة.

    منفصل عن رمز العميل عن قصد: الرابطين بيروحوا لناس مختلفة، ولازم
    نقدر نغيّر واحد من غير ما نكسر التاني.
    """
    return secrets.token_urlsafe(32).replace("-", "").replace("_", "")[:40]


class TimeStampedModel(models.Model):
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


# --------------------------------------------------------------------------
class Customer(TimeStampedModel):
    name = models.CharField("الاسم", max_length=120)
    email = models.EmailField("البريد الإلكتروني", blank=True)
    phone = models.CharField("رقم الهاتف", max_length=40, blank=True, db_index=True)
    notes = models.TextField("ملاحظات", blank=True)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL,
        null=True, blank=True, related_name="customer_profile",
    )

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "عميل"
        verbose_name_plural = "العملاء"

    def __str__(self) -> str:
        return self.name


# --------------------------------------------------------------------------
class Plan(TimeStampedModel):
    name = models.CharField("الاسم", max_length=80)
    slug = models.SlugField("المعرّف", unique=True)
    price = models.DecimalField("السعر", max_digits=10, decimal_places=2, default=0)
    old_price = models.DecimalField(
        "السعر قبل الخصم", max_digits=10, decimal_places=2, null=True, blank=True
    )
    accent = models.CharField("لون الباقة", max_length=20, default="#b8914f")
    tagline = models.CharField("سطر تعريفي", max_length=160, blank=True)
    description = models.TextField("الوصف", blank=True)
    bullets = models.JSONField("النقاط المعروضة", default=list, blank=True)

    # نسخة إنجليزية اختيارية — لو فاضية بيرجع للعربي تلقائياً
    name_en = models.CharField("الاسم (EN)", max_length=80, blank=True)
    tagline_en = models.CharField("سطر تعريفي (EN)", max_length=160, blank=True)
    description_en = models.TextField("الوصف (EN)", blank=True)
    bullets_en = models.JSONField("النقاط المعروضة (EN)", default=list, blank=True)
    features = models.JSONField(
        "المزايا المفعّلة", default=list, blank=True,
        help_text="مفاتيح المزايا التي تتيحها الباقة (rsvp, countdown, gallery ...)",
    )
    max_guests = models.PositiveIntegerField("أقصى عدد ضيوف", default=0,
                                             help_text="صفر = بلا حد")
    max_images = models.PositiveIntegerField("أقصى عدد صور", default=0)
    is_featured = models.BooleanField("باقة مميّزة", default=False)
    is_active = models.BooleanField("مفعّلة", default=True)
    sort_order = models.PositiveIntegerField("الترتيب", default=0)

    class Meta:
        ordering = ["sort_order", "price"]
        verbose_name = "باقة"
        verbose_name_plural = "الباقات والأسعار"

    def __str__(self) -> str:
        return self.name

    @property
    def feature_set(self) -> set[str]:
        return {str(f) for f in (self.features or [])}

    # ---- العرض ثنائي اللغة ----
    @property
    def display_name(self) -> str:
        return _pick(self.name, self.name_en)

    @property
    def display_tagline(self) -> str:
        return _pick(self.tagline, self.tagline_en)

    @property
    def display_description(self) -> str:
        return _pick(self.description, self.description_en)

    @property
    def display_bullets(self) -> list:
        en = self.bullets_en or []
        if (get_language() or "").startswith("en") and en:
            return en
        return self.bullets or []


# --------------------------------------------------------------------------
# «بدون»: قالب مالوش تصنيف — مابيظهرش كفلتر في معرض القوالب ومابيتحذفش
NO_CATEGORY = "none"

# الفئات اللي بتتزرع أول مرة (migration ‎0015‎) — بعدها الجدول هو المرجع.
DEFAULT_CATEGORIES = [
    (NO_CATEGORY, "بدون"),
    ("wedding", "زفاف"),
    ("engagement", "خطوبة"),
    ("henna", "حنة"),
    ("katb_ketab", "كتب كتاب"),
    ("birthday", "عيد ميلاد"),
    ("graduation", "تخرّج"),
    ("aqiqah", "عقيقة"),
    ("corporate", "مناسبة عمل"),
    ("other", "أخرى"),
]


class TemplateCategory(TimeStampedModel):
    """فئة قوالب (زفاف، خطوبة…) — بتتدار من إدارة البيانات وبتظهر كفلتر في المعرض."""

    value = models.SlugField(
        "المعرّف", max_length=30, unique=True, blank=True,
        help_text="رمز إنجليزي قصير بيتخزّن مع القالب. سيبه فاضي ويتولّد تلقائياً، "
                  "ومابيتغيّرش بعد الحفظ.")
    name = models.CharField("الاسم", max_length=60)
    sort_order = models.PositiveIntegerField("الترتيب", default=0)

    class Meta:
        ordering = ["sort_order", "id"]
        verbose_name = "فئة قوالب"
        verbose_name_plural = "فئات القوالب"

    def __str__(self) -> str:
        return self.name

    def save(self, *args, **kwargs):
        if not self.value:
            base = slugify(self.name, allow_unicode=False)[:24] or "category"
            value, i = base, 2
            while TemplateCategory.objects.filter(value=value).exclude(pk=self.pk).exists():
                value = f"{base}-{i}"
                i += 1
            self.value = value
        super().save(*args, **kwargs)


def category_choices() -> list[tuple[str, str]]:
    """اختيارات تصنيف القالب من الجدول (بتتقرا كل مرة، فالتعديل يظهر فوراً)."""
    try:
        return list(TemplateCategory.objects.values_list("value", "name"))
    except DatabaseError:  # الجدول لسه ماتعملوش ‎migrate‎
        return list(DEFAULT_CATEGORIES)


def default_category() -> str:
    """تصنيف القالب الجديد لو ماتحددش (أو اتحدد تصنيف مش موجود)."""
    values = [value for value, _name in category_choices()]
    if "wedding" in values:
        return "wedding"
    return values[0] if values else NO_CATEGORY


# --------------------------------------------------------------------------
# أجزاء الدعوة اللي ممكن تتبدّل في قسم «اعملوا دعوتكم بذوقكم» (بالترتيب جوه التلفون)
COMPOSE_PARTS = ("intro", "ayah", "invite", "countdown", "calendar", "program", "location", "rsvp", "closing")


class Template(TimeStampedModel):
    """قالب دعوة — مستند blocks كامل قابل للتعديل في المحرر."""

    SOURCE_CHOICES = [
        ("builtin", "مدمج"),
        ("editor", "محفوظ من المحرر"),
        ("import", "مستورد"),
    ]

    name = models.CharField("الاسم", max_length=120)
    # ‎blank‎: لو اتساب فاضي ‎save()‎ بيولّده من الاسم — من غيرها لوحة
    # الأدمن كانت بترفض الحفظ بـ«هذا الحقل مطلوب».
    slug = models.SlugField("المعرّف", unique=True, max_length=140, blank=True)
    category = models.CharField("التصنيف", max_length=30,
                                choices=category_choices, default="wedding")
    collection = models.CharField("المجموعة", max_length=40, default="Premium", blank=True)
    description = models.TextField("الوصف", blank=True)

    # نسخة إنجليزية اختيارية — لو فاضية بيرجع للعربي تلقائياً
    name_en = models.CharField("الاسم (EN)", max_length=120, blank=True)
    description_en = models.TextField("الوصف (EN)", blank=True)

    cover_image = models.ImageField("صورة الغلاف", upload_to="template_covers/%Y/%m/",
                                    blank=True, null=True)
    cover_url = models.URLField("رابط صورة الغلاف", blank=True)

    document = models.JSONField("مستند القالب", default=blocks_engine.empty_document,
                                blank=True)
    # ناتج الرندر الجاهز للمعاينة، يُعاد بناؤه تلقائياً لو تغيّر المستند.
    preview_render = models.JSONField("نسخة المعاينة الجاهزة", default=dict,
                                      blank=True, editable=False)

    source = models.CharField("المصدر", max_length=20,
                              choices=SOURCE_CHOICES, default="editor")
    source_file = models.FileField("الملف الأصلي", upload_to="template_sources/%Y/%m/",
                                   blank=True, null=True)

    # سكربتات القالب المستورد المسموح بتشغيلها في وضع sandbox.
    runtime_scripts = models.JSONField("JavaScript القالب", default=list, blank=True)
    runtime_root_attrs = models.JSONField("بيانات غلاف JavaScript", default=dict, blank=True)

    required_features = models.JSONField("المزايا التي يحتاجها", default=list, blank=True)

    # حتت القالب لقسم «اعملوا دعوتكم بذوقكم» في الرئيسية: {"intro": "/media/…webp", "ayah": …}
    # (لقطات حقيقية من القالب). الأجزاء المسموحة في ‎COMPOSE_PARTS‎.
    compose_pieces = models.JSONField("حتت قسم «بذوقكم»", default=dict, blank=True)

    # ألوان نفس التصميم: كل لون قالب مستقل بمستنده، واللي ليه ‎variant_of‎ بيتعرض للعميل
    # جوه كارت القالب الأساسي كدايرة لون. مستوى واحد بس (الأساسي نفسه ‎variant_of‎ بتاعه فاضي).
    variant_of = models.ForeignKey("self", on_delete=models.SET_NULL, null=True, blank=True,
                                   related_name="variants", verbose_name="لون من قالب")
    color = models.CharField("لون الدايرة", max_length=7, blank=True,
                             validators=[RegexValidator(r"^#[0-9a-fA-F]{6}$", "اكتب اللون بالشكل #7a1224.")])
    color_name = models.CharField("اسم اللون", max_length=40, blank=True)
    color_name_en = models.CharField("اسم اللون (EN)", max_length=40, blank=True)

    is_active = models.BooleanField("معروض للعملاء", default=True)
    sort_order = models.PositiveIntegerField("الترتيب", default=0)
    usage_count = models.PositiveIntegerField("عدد مرات الاستخدام", default=0)

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL,
                                   null=True, blank=True, related_name="templates_created")

    class Meta:
        ordering = ["sort_order", "-created_at"]
        verbose_name = "قالب"
        verbose_name_plural = "القوالب"

    def __str__(self) -> str:
        return self.name

    # ---- العرض ثنائي اللغة ----
    @property
    def display_name(self) -> str:
        return _pick(self.name, self.name_en)

    @property
    def display_description(self) -> str:
        return _pick(self.description, self.description_en)

    def save(self, *args, **kwargs):
        if not self.slug:
            base = slugify(self.name, allow_unicode=False) or "template"
            slug = base
            i = 2
            while Template.objects.filter(slug=slug).exclude(pk=self.pk).exists():
                slug = f"{base}-{i}"
                i += 1
            self.slug = slug[:140]
        super().save(*args, **kwargs)

    @property
    def cover_src(self) -> str:
        if self.cover_image:
            return self.cover_image.url
        return self.cover_url or ""

    def get_document(self) -> dict:
        return blocks_engine.normalize_document(self.document)


# --------------------------------------------------------------------------
class FAQ(TimeStampedModel):
    """سؤال وإجابة يظهران في صفحة Home ويمكن إدارتهما من لوحة Django."""

    question_ar = models.CharField("السؤال بالعربية", max_length=240)
    answer_ar = models.TextField("الإجابة بالعربية")
    question_en = models.CharField("السؤال بالإنجليزية", max_length=240, blank=True)
    answer_en = models.TextField("الإجابة بالإنجليزية", blank=True)
    is_active = models.BooleanField("ظاهر", default=True)
    order = models.PositiveIntegerField("الترتيب", default=0)

    class Meta:
        ordering = ["order", "id"]
        verbose_name = "سؤال شائع"
        verbose_name_plural = "الأسئلة الشائعة"

    def __str__(self):
        return self.question_ar

    @property
    def display_question(self):
        return self.question_en if (get_language() or "").startswith("en") and self.question_en else self.question_ar

    @property
    def display_answer(self):
        return self.answer_en if (get_language() or "").startswith("en") and self.answer_en else self.answer_ar


# --------------------------------------------------------------------------
def _asset_path(instance, filename: str) -> str:
    return f"assets/{timezone.now():%Y/%m}/{uuid.uuid4().hex[:12]}/{filename}"


class Asset(TimeStampedModel):
    """صورة أو ملف مرفوع يُستخدم داخل الدعوات والقوالب."""

    KIND_CHOICES = [("image", "صورة"), ("audio", "صوت"),
                    ("video", "فيديو"), ("other", "أخرى")]

    file = models.FileField("الملف", upload_to=_asset_path)
    thumb = models.FileField("مصغّرة", upload_to=_asset_path, blank=True, null=True)
    # النسخة الأصلية بتتحفظ عشان القص يفضل غير هدّام — تقدر تعيد القص
    # من الأصل أي وقت من غير ما تفقد جودة.
    source = models.FileField("الأصل", upload_to=_asset_path, blank=True, null=True)
    kind = models.CharField("النوع", max_length=10, choices=KIND_CHOICES, default="image")
    original_name = models.CharField("الاسم الأصلي", max_length=200, blank=True)
    width = models.PositiveIntegerField(default=0)
    height = models.PositiveIntegerField(default=0)
    size_bytes = models.PositiveBigIntegerField(default=0)
    # الفيديو اللي اتنقل لمكتبة الافتتاحيات بيختفي من مكتبة الفيديوهات العامة
    # ومن شبكة الفيديو في المحرر — بيفضل في الافتتاحيات بس.
    is_intro = models.BooleanField("منقول للافتتاحيات", default=False)
    invitation = models.ForeignKey("Invitation", on_delete=models.CASCADE,
                                   null=True, blank=True, related_name="assets")
    template = models.ForeignKey(Template, on_delete=models.CASCADE,
                                 null=True, blank=True, related_name="assets")
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL,
                                    null=True, blank=True, related_name="assets")

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "ملف"
        verbose_name_plural = "الملفات"

    def __str__(self) -> str:
        return self.original_name or self.file.name

    @property
    def url(self) -> str:
        return self.file.url if self.file else ""

    @property
    def thumb_url(self) -> str:
        return self.thumb.url if self.thumb else self.url

    @property
    def source_url(self) -> str:
        """الأصل لو محفوظ، وإلا الملف المعروض — بيستخدمه القص."""
        return self.source.url if self.source else self.url


# --------------------------------------------------------------------------
class DocumentMediaKey(models.Model):
    """مفتاح وسائط واحد مذكور في مستند قالب أو دعوة.

    فهرس مقلوب لسؤال «الصورة دي مستخدمة ولا لأ؟». من غيره الإجابة كانت
    بتتطلب مسح كل مستندات القوالب والدعوات على كل فتحة للمحرر — **١٦.٤
    ثانية مقيسة على السيرفر**. بيتحدّث وقت الحفظ بس، بإشارة في
    ``system/signals.py``، فمافيش كاش يقدم ولا نتيجة قديمة.

    ``key`` هو المجلد السداسي من مسار الأصل
    (``assets/YYYY/MM/<12 hex>/…``) — شوف ``system/mediakeys.py`` لسبب
    اختياره بدل اسم الملف.
    """

    key = models.CharField("مفتاح الأصل", max_length=12, db_index=True)
    template = models.ForeignKey(Template, on_delete=models.CASCADE,
                                 null=True, blank=True, related_name="media_keys")
    invitation = models.ForeignKey("Invitation", on_delete=models.CASCADE,
                                   null=True, blank=True, related_name="media_keys")

    class Meta:
        verbose_name = "مفتاح وسائط"
        verbose_name_plural = "مفاتيح الوسائط"
        # الأسامي مكتوبة صراحةً عشان تطابق الهجرة بالحرف — من غيرها
        # ‎makemigrations‎ بيولّد اسم من عنده وبيفضل شايف فرق كل مرة.
        indexes = [
            models.Index(fields=["template", "key"],
                         name="system_docu_templat_9c1a3f_idx"),
            models.Index(fields=["invitation", "key"],
                         name="system_docu_invitat_4b7e2d_idx"),
        ]

    def __str__(self) -> str:
        return self.key


# --------------------------------------------------------------------------
class LiveInvitationManager(models.Manager):
    """المدير الافتراضي: الدعوات اللي مش في سلة المحذوفات بس.

    كل مكان في الموقع (اللوحة، المحرر، الصفحة العامة، الضيوف، الإحصائيات) بيستخدم
    ‎Invitation.objects‎ فالمحذوفة بتختفي منه كله لوحدها. اللي محتاج يشوفها (السلة،
    الاسترجاع، فحص تكرار الرابط، فهرس الوسائط) بيستخدم ‎Invitation.all_objects‎.
    """

    def get_queryset(self):
        return super().get_queryset().filter(deleted_at__isnull=True)


class Invitation(TimeStampedModel):
    STATUS_CHOICES = [
        ("draft", "مسودة"),
        ("review", "بانتظار المراجعة"),
        ("published", "منشورة"),
        ("archived", "مؤرشفة"),
    ]

    customer = models.ForeignKey(Customer, on_delete=models.CASCADE,
                                 related_name="invitations")
    template = models.ForeignKey(Template, on_delete=models.PROTECT,
                                 related_name="invitations")
    # الباقة اختيارية: ممكن تعمل دعوة من غير ما تعلن باقات وأسعار خالص.
    # الدعوة اللي مالهاش باقة بتاخد كل المزايا (شوف ‎allowed_features‎).
    # ‎SET_NULL‎ عشان مسح باقة مايتمنعش ولا يمسح الدعوات اللي عليها.
    plan = models.ForeignKey(Plan, on_delete=models.SET_NULL, related_name="invitations",
                             null=True, blank=True, verbose_name="الباقة")

    title = models.CharField("عنوان داخلي", max_length=180, blank=True)
    slug = models.SlugField("الرابط", unique=True, blank=True, max_length=60)
    client_token = models.CharField(
        "رمز رابط العميل", max_length=40, unique=True, default=_new_client_token,
        editable=False, db_index=True,
    )
    # رابط القاعة: صلاحيته على الضيوف بس — يمسح، يسجّل دخول، ويشوف
    # مين دخل ومين لسه. مالوش أي وصول للمحرر ولا لبيانات العميل.
    venue_token = models.CharField(
        "رمز رابط القاعة", max_length=40, unique=True, default=_new_venue_token,
        editable=False, db_index=True,
    )

    status = models.CharField("الحالة", max_length=20,
                              choices=STATUS_CHOICES, default="draft", db_index=True)

    # بيانات المناسبة — مصدر الحقيقة الذي تتغذى منه البلوكات تلقائياً
    event_type = models.CharField("نوع المناسبة", max_length=40, default="زفاف")
    name_one = models.CharField("الاسم الأول", max_length=120, default="")
    name_two = models.CharField("الاسم الثاني", max_length=120, blank=True, default="")
    event_date = models.DateTimeField("تاريخ ووقت المناسبة", null=True, blank=True)
    venue = models.CharField("اسم القاعة", max_length=180, blank=True)
    address = models.CharField("العنوان", max_length=250, blank=True)
    map_url = models.URLField("رابط الخريطة", blank=True)
    whatsapp = models.CharField("رقم واتساب", max_length=40, blank=True)

    document = models.JSONField("مستند الدعوة", default=blocks_engine.empty_document,
                                blank=True)

    expires_at = models.DateTimeField("ينتهي في", null=True, blank=True)
    password = models.CharField("كلمة سر الدعوة", max_length=64, blank=True,
                                help_text="اتركها فارغة لدعوة مفتوحة")

    public_views = models.PositiveIntegerField("عدد المشاهدات", default=0)
    published_at = models.DateTimeField(null=True, blank=True)

    # اللي العميل دفعه فعلاً (بالجنيه) — بيتكتب يدوي من جدول الدعوات في اللوحة،
    # ومالوش علاقة بسعر الباقة. إجماليه بيظهر فوق الجدول.
    paid_amount = models.DecimalField("المدفوع", max_digits=10, decimal_places=2, default=0)
    # «الحساب»: لسه / عربون / دفع بالكامل / هدية. الدعوة المنشورة اللي حسابها «لسه»
    # بترجع مسودة بعد ‎UNPAID_GRACE‎ بالظبط من آخر مرة اتنشرت (‎live_since‎)؛ أي اختيار
    # تاني بيوقّف العدّاد.
    PAYMENT_UNPAID = "unpaid"
    PAYMENT_CHOICES = [
        (PAYMENT_UNPAID, "لسه"),
        ("deposit", "عربون"),
        ("paid", "دفع بالكامل"),
        ("gift", "هدية"),
    ]
    payment_status = models.CharField("الحساب", max_length=10, choices=PAYMENT_CHOICES,
                                      default=PAYMENT_UNPAID)
    live_since = models.DateTimeField("منشورة من", null=True, blank=True)
    # سلة المحذوفات: «حذف» من اللوحة بيحط الوقت هنا ويرجّعها مسودة بدل ما يمسحها،
    # فضيوفها وردودها وصورها بيفضلوا زي ما هم لحد ما تترجع أو تتمسح نهائي من السلة.
    deleted_at = models.DateTimeField("اتحذفت في", null=True, blank=True, db_index=True)

    # اختياري لكل دعوة: صاحبها يضيف معازيمه ويبعت لكل واحد رابطه من صفحة المتابعة.
    # مقفول = الصفحة للقراءة بس زي ما كانت، والأسامي اللي اتضافت بتفضل محفوظة.
    client_guests_enabled = models.BooleanField("العميل يدير المعازيم", default=False)

    # فيديو الدعوة (‎InvitationVideo‎): مفتوح = العميل يقدر ينزّله من صفحة المتابعة بتاعته.
    client_video_enabled = models.BooleanField("العميل ينزّل الفيديو", default=False)

    # نجمة صفحة «نماذج»: الدعوات اللي فريق العمل بيبعتها عيّنات للعملاء.
    is_favorite = models.BooleanField("مفضلة في النماذج", default=False)

    objects = LiveInvitationManager()
    all_objects = models.Manager()

    UNPAID_GRACE = timedelta(hours=1)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "دعوة"
        verbose_name_plural = "الدعوات"
        indexes = [models.Index(fields=["status", "-created_at"])]
        # ‎_base_manager‎ (الوصول من FK زي ‎guest.invitation‎) يفضل شايف كل الصفوف
        base_manager_name = "all_objects"

    def __str__(self) -> str:
        return self.title or self.slug

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = secrets.token_urlsafe(8).replace("-", "").replace("_", "")[:12].lower()
        if not self.client_token:
            self.client_token = _new_client_token()
        if not self.venue_token:
            self.venue_token = _new_venue_token()
        if not self.title:
            names = " و ".join(n for n in [self.name_one, self.name_two] if n)
            self.title = names or f"دعوة {self.slug}"
        touched = []
        if self.status == "published" and not self.published_at:
            self.published_at = timezone.now()
            touched.append("published_at")
        # كل مرة الدعوة تتحوّل لمنشورة تاخد ساعة جديدة لحد ما الحساب يتعلّم (عربون/دفع/هدية)
        if self.status == "published" and (
                self.live_since is None or getattr(self, "_db_status", None) != "published"):
            self.live_since = timezone.now()
            touched.append("live_since")
        if touched and kwargs.get("update_fields") is not None:
            kwargs["update_fields"] = {*kwargs["update_fields"], *touched}
        super().save(*args, **kwargs)
        self._db_status = self.status

    @classmethod
    def from_db(cls, db, field_names, values):
        instance = super().from_db(db, field_names, values)
        instance._db_status = instance.__dict__.get("status")
        return instance

    @property
    def unpaid_deadline(self):
        """امتى الدعوة المنشورة هترجع مسودة لو الحساب ماتعلّمش — ‎None‎ لو مفيش عدّاد."""
        if (self.status != "published" or self.payment_status != self.PAYMENT_UNPAID
                or not self.live_since):
            return None
        return self.live_since + self.UNPAID_GRACE

    @property
    def unpaid_overdue(self) -> bool:
        deadline = self.unpaid_deadline
        return deadline is not None and deadline <= timezone.now()

    @classmethod
    def draft_unpaid_overdue(cls) -> int:
        """يرجّع كل دعوة منشورة عدّت ساعتها وحسابها لسه «لسه» لمسودة (‎UPDATE‎ واحد)."""
        return cls.objects.filter(
            status="published", payment_status=cls.PAYMENT_UNPAID,
            live_since__lte=timezone.now() - cls.UNPAID_GRACE,
        ).update(status="draft", updated_at=timezone.now())

    def get_absolute_url(self) -> str:
        return reverse("invitation_public", kwargs={"slug": self.slug})

    # طول الكود اللي بيظهر في رابط متابعة الردود. ‎12‎ حرف من ‎[A-Za-z0-9]‎ ≈ ‎71‎ بت —
    # مستحيل يتخمّن، والبحث دايماً متقيّد بالـslug فمفيش تصادم بين دعوتين.
    CLIENT_CODE_LENGTH = 12
    # نسخة صورة معاينة لينك الردود. واتساب بيحفظ المعاينة لكل لينك لوحده، فلو اتبعت مرة
    # ومعاينته فشلت بيفضل من غير صورة. الرقم ده بيتحط في آخر اللينك (‎?v=‎) وفي رابط الصورة،
    # فلما الصورة تتغيّر ارفعه وكل اللينكات الجديدة تبقى جديدة على واتساب.
    RESPONSES_SHARE_VERSION = 2
    # نفس الفكرة لرابط القاعة (وليها نسخة في ‎frontend/src/features/guests/links.ts‎)
    VENUE_SHARE_VERSION = 1
    # نفس الفكرة لرابط تصريح الدخول (‎passSharePath‎ في React)
    PASS_SHARE_VERSION = 1

    @property
    def client_code(self) -> str:
        return (self.client_token or "")[: self.CLIENT_CODE_LENGTH]

    @classmethod
    def by_client_code(cls, slug: str, code: str, queryset=None):
        """الدعوة من رابط المتابعة: الكود القصير (‎/responses/‎) أو الرمز الكامل (‎/client/‎ القديم)."""
        code = (code or "").strip()
        if not (cls.CLIENT_CODE_LENGTH <= len(code) <= 64) or not code.isalnum():
            return None
        qs = (queryset if queryset is not None else cls.objects).filter(slug=slug)
        invitation = qs.filter(client_token__startswith=code).first()
        if invitation is None or not invitation.client_token.startswith(code):
            return None             # ‎startswith‎ على SQLite مش حسّاس لحالة الحروف
        return invitation

    def get_client_followup_url(self) -> str:
        """رابط متابعة الردود اللي بيتبعت لصاحب الدعوة: ‎/i/<slug>/responses/<code>/?v=N‎."""
        return reverse("invitation_client_responses", kwargs={
            "slug": self.slug, "token": self.client_code,
        }) + f"?v={self.RESPONSES_SHARE_VERSION}"

    def get_venue_url(self) -> str:
        """رابط بوابة القاعة — ده اللي بيتبعت للقاعة/الاستقبال."""
        return reverse("invitation_venue", kwargs={
            "slug": self.slug, "token": self.venue_token,
        }) + f"?v={self.VENUE_SHARE_VERSION}"

    def get_document(self) -> dict:
        return blocks_engine.normalize_document(self.document)

    @property
    def is_live(self) -> bool:
        if self.status != "published":
            return False
        if self.unpaid_overdue:
            return False
        if self.expires_at and self.expires_at < timezone.now():
            return False
        return True

    @property
    def allowed_features(self) -> set[str]:
        """مزايا الباقة + أي مزايا اتشترت كإضافات في الطلب.

        من غير الجزء التاني، حد يدفع في إضافة «موسيقى» فوق باقة
        مافيهاش موسيقى ما كانش هياخد حاجة — ولا حد كان هيلاحظ.
        """
        if self.plan is None:
            # من غير باقة = مفيش قيود: كل الأقسام والمزايا مفتوحة
            return blocks_engine.all_features()
        features = set(self.plan.feature_set)
        order = getattr(self, "order", None)
        if order is not None:
            features |= order.addon_features
        return features

    @property
    def attending_count(self) -> int:
        return self.rsvps.filter(status="attending").count()

    @property
    def total_attending_people(self) -> int:
        agg = self.rsvps.filter(status="attending").aggregate(
            total=models.Sum("companions")
        )
        return self.attending_count + (agg["total"] or 0)


# --------------------------------------------------------------------------
class Settlement(models.Model):
    """«تم التصفية» بين الشريكين: كل ضغطة بتسجّل اللي اتصفّى ساعتها.
    اللي لسه متصفاش = مجموع «المدفوع» لكل الدعوات − مجموع التصفيات."""

    amount = models.DecimalField("المبلغ المتصفّي", max_digits=12, decimal_places=2)
    created_at = models.DateTimeField("وقت التصفية", auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        verbose_name = "تصفية"
        verbose_name_plural = "التصفيات"

    def __str__(self):
        return f"{self.amount} — {self.created_at:%Y-%m-%d}"

    @classmethod
    def pending(cls):
        paid = Invitation.objects.aggregate(t=models.Sum("paid_amount"))["t"] or 0
        settled = cls.objects.aggregate(t=models.Sum("amount"))["t"] or 0
        return paid - settled


# --------------------------------------------------------------------------
class MusicTrack(TimeStampedModel):
    """مكتبة الموسيقى — تُرفع مرة وتُختار في أي دعوة جديدة.

    منفصلة عن Asset عن قصد: دي مكتبة منسّقة بأسماء عربية وترتيب عرض،
    مش ملفات مرفوعة لدعوة بعينها.
    """

    name = models.CharField("الاسم", max_length=120)
    file = models.FileField("الملف", upload_to="music/%Y/%m/", blank=True)
    external_url = models.URLField("رابط خارجي", blank=True,
                                   help_text="بديل للرفع — رابط مباشر لملف صوتي.")
    note = models.CharField("ملاحظة", max_length=200, blank=True)
    is_active = models.BooleanField("متاحة للاختيار", default=True)
    order = models.PositiveIntegerField("الترتيب", default=0)

    class Meta:
        ordering = ["order", "name"]
        verbose_name = "مقطوعة موسيقية"
        verbose_name_plural = "مكتبة الموسيقى"

    def __str__(self) -> str:
        return self.name

    @property
    def url(self) -> str:
        if self.file:
            return self.file.url
        return self.external_url or ""




# --------------------------------------------------------------------------
class CustomFont(TimeStampedModel):
    """خط مرفوع أو مرتبط برابط مباشر لاستخدامه في الدعوات والقوالب."""

    STYLE_CHOICES = [
        ("normal", "عادي"),
        ("italic", "مائل"),
    ]

    name = models.CharField("اسم الخط", max_length=120)
    name_en = models.CharField("الاسم الإنجليزي", max_length=120, blank=True)
    family = models.CharField(
        "اسم العائلة في CSS", max_length=120,
        help_text="اكتب اسم العائلة كما سيظهر في CSS، مثل MyFont.",
    )
    file = models.FileField("ملف الخط", upload_to="fonts/%Y/%m/", blank=True)
    external_url = models.URLField(
        "رابط مباشر للخط", blank=True,
        help_text="اختياري — استخدمه بدلاً من رفع الملف.",
    )
    weight = models.PositiveIntegerField("الوزن", default=400)
    style = models.CharField("النمط", max_length=10, choices=STYLE_CHOICES, default="normal")
    is_active = models.BooleanField("متاح للاستخدام", default=True)
    order = models.PositiveIntegerField("الترتيب", default=0)
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL,
        null=True, blank=True, related_name="fonts_uploaded",
    )

    class Meta:
        ordering = ["order", "name"]
        verbose_name = "خط مرفوع"
        verbose_name_plural = "مكتبة الخطوط"

    def __str__(self):
        return self.name

    @property
    def url(self) -> str:
        if self.file:
            return self.file.url
        return self.external_url or ""

    @property
    def css_family(self) -> str:
        # اسم العائلة يدخل كقيمة CSS؛ الاقتباس يحمي الأسماء التي تحتوي مسافات.
        return "'" + self.family.replace("'", "\\'") + "'"


# --------------------------------------------------------------------------
class FavoriteCategory(TimeStampedModel):
    """تصنيف في مكتبة المفضلة (مثلاً «برنامج اليوم» أو «العد التنازلي»)."""

    name = models.CharField("اسم التصنيف", max_length=80, unique=True)

    class Meta:
        ordering = ["id"]
        verbose_name = "تصنيف مفضلة"
        verbose_name_plural = "تصنيفات المفضلة"

    def __str__(self):
        return self.name


class FavoriteBlock(TimeStampedModel):
    """قسم محفوظ في مكتبة المفضلة لإعادة استخدامه في أي مستند."""

    name = models.CharField("اسم المفضلة", max_length=120)
    category = models.ForeignKey(
        FavoriteCategory, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="favorites", verbose_name="التصنيف",
    )
    block_type = models.CharField("نوع القسم", max_length=60)
    block_data = models.JSONField("بيانات القسم", default=dict)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL,
        null=True, blank=True, related_name="favorite_blocks",
    )

    class Meta:
        ordering = ["-updated_at", "name"]
        verbose_name = "عنصر مفضل"
        verbose_name_plural = "مكتبة المفضلة"

    def __str__(self):
        return self.name


# --------------------------------------------------------------------------
class IntroVideo(TimeStampedModel):

    """معرض فيديوهات الافتتاحية — يترفع مرة ويتختار في أي دعوة.

    نفس فكرة ``MusicTrack``: مكتبة منسّقة بأسماء عربية وترتيب عرض، مش
    ملفات مرفوعة لدعوة واحدة.
    """

    name = models.CharField("الاسم", max_length=120)
    file = models.FileField("الفيديو", upload_to="intro_videos/%Y/%m/", blank=True)
    poster = models.ImageField("صورة الغلاف", upload_to="intro_videos/%Y/%m/",
                               blank=True, null=True)
    external_url = models.URLField("رابط خارجي", blank=True,
                                   help_text="بديل للرفع — رابط مباشر لملف فيديو.")
    seconds = models.FloatField("المدة بالثواني", default=0)
    note = models.CharField("ملاحظة", max_length=200, blank=True)
    is_active = models.BooleanField("متاح للاختيار", default=True)
    order = models.PositiveIntegerField("الترتيب", default=0)

    class Meta:
        ordering = ["order", "name"]
        verbose_name = "فيديو افتتاحية"
        verbose_name_plural = "معرض الافتتاحيات"

    def __str__(self) -> str:
        return self.name

    @property
    def url(self) -> str:
        if self.file:
            return self.file.url
        return self.external_url or ""

    @property
    def poster_url(self) -> str:
        return self.poster.url if self.poster else ""


# --------------------------------------------------------------------------
class Guest(TimeStampedModel):
    invitation = models.ForeignKey(Invitation, on_delete=models.CASCADE,
                                   related_name="guests")
    name = models.CharField("الاسم", max_length=120)
    phone = models.CharField("رقم الهاتف", max_length=40, blank=True)
    group_name = models.CharField("المجموعة", max_length=80, blank=True)
    plus_ones_allowed = models.PositiveIntegerField("مرافقون مسموح بهم", default=0)
    token = models.CharField("رمز الضيف", max_length=32, unique=True, blank=True)

    # ---- تصريح الدخول
    # الكود ده هو اللي بيتقرا بالعين على الباب لو الـQR مارضيش يتمسح،
    # فلازم يبقى قصير وسهل النطق — مش الـtoken الطويل.
    pass_code = models.CharField("كود التصريح", max_length=16, unique=True, blank=True)
    entries_allowed = models.PositiveIntegerField("عدد الدخلات المسموحة", default=1)
    entries_used = models.PositiveIntegerField("عدد الدخلات المستخدمة", default=0)
    SOURCE_CHOICES = [("manual", "مسمى"), ("rsvp", "تسجيل ذاتي")]
    source = models.CharField("النوع", max_length=10,
                              choices=SOURCE_CHOICES, default="manual")

    checked_in = models.BooleanField("دخل القاعة", default=False)
    checked_in_at = models.DateTimeField(null=True, blank=True)
    note = models.CharField("ملاحظة", max_length=250, blank=True)
    # صاحب الدعوة نسخ رابط المعزوم عشان يبعته — مش تأكيد إنه وصل.
    invite_sent_at = models.DateTimeField("الدعوة اتبعتت في", null=True, blank=True)
    # نفس الفكرة لتصريح الدخول، لما صاحب الدعوة هو اللي بيسلّمه (‎pass_by_host‎).
    pass_sent_at = models.DateTimeField("التصريح اتسلّم في", null=True, blank=True)

    class Meta:
        ordering = ["name"]
        verbose_name = "ضيف"
        verbose_name_plural = "الضيوف"

    def __str__(self) -> str:
        return self.name

    def save(self, *args, **kwargs):
        if not self.token:
            self.token = self.new_token()
        if not self.pass_code:
            self.pass_code = self.new_pass_code()
        super().save(*args, **kwargs)

    @staticmethod
    def new_pass_code() -> str:
        """كود قصير يتقرا بالعين. بنتجنّب الحروف اللي بتتلخبط (I/O/0/1)."""
        alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
        for _ in range(20):
            code = "FRH-" + "".join(secrets.choice(alphabet) for _ in range(6))
            if not Guest.objects.filter(pass_code=code).exists():
                return code
        # احتمال بعيد جداً — بنطوّل الكود بدل ما نفشل
        return "FRH-" + secrets.token_hex(5).upper()

    @property
    def entries_left(self) -> int:
        return max(0, self.entries_allowed - self.entries_used)

    @property
    def pass_status(self) -> str:
        """``active`` لسه فيه دخلات · ``used`` خلصت · ``none`` مفيش تصريح."""
        if self.entries_allowed <= 0:
            return "none"
        return "used" if self.entries_left == 0 else "active"

    @property
    def pass_status_label(self) -> str:
        return {"active": "نشط", "used": "مستخدم", "none": "بدون"}[self.pass_status]

    def grant_entries(self, count: int) -> None:
        """يحدّد عدد الدخلات المسموحة (الضيف + مرافقينه)."""
        self.entries_allowed = max(0, int(count))
        self.save(update_fields=["entries_allowed", "updated_at"])

    def consume_entry(self) -> bool:
        """يستهلك دخلة واحدة. يرجّع False لو التصريح خلص."""
        if self.entries_left <= 0:
            return False
        self.entries_used += 1
        if not self.checked_in:
            self.checked_in = True
            self.checked_in_at = timezone.now()
        self.save(update_fields=["entries_used", "checked_in",
                                 "checked_in_at", "updated_at"])
        return True

    @staticmethod
    def new_token() -> str:
        """رمز الضيف = كلمة السر بتاعته. لازم يكون عشوائي بما يكفي إن حد
        مايقدرش يخمّنه ويشوف دعوة مش بتاعته أو يرد بدل ضيف تاني."""
        return secrets.token_urlsafe(24).replace("-", "").replace("_", "")[:24]

    def get_absolute_url(self) -> str:
        from django.urls import reverse
        return reverse("invitation_guest",
                       kwargs={"slug": self.invitation.slug, "token": self.token})

    @property
    def latest_rsvp(self):
        return self.rsvps.order_by("-created_at").first()

    @property
    def rsvp_status(self) -> str:
        r = self.latest_rsvp
        return r.status if r else ""

    @property
    def rsvp_answers(self) -> list:
        """إجابات الأسئلة الإضافية في آخر رد للضيف — للكشف والتصدير."""
        r = self.latest_rsvp
        rows = getattr(r, "answers", None) if r else None
        return rows if isinstance(rows, list) else []


# --------------------------------------------------------------------------
class RSVPResponse(TimeStampedModel):
    STATUS_CHOICES = [("attending", "سيحضر"), ("declined", "اعتذر"),
                      ("maybe", "غير متأكد")]

    invitation = models.ForeignKey(Invitation, on_delete=models.CASCADE,
                                   related_name="rsvps")
    guest = models.ForeignKey(Guest, on_delete=models.SET_NULL, null=True, blank=True,
                              related_name="rsvps")
    name = models.CharField("الاسم", max_length=120)
    phone = models.CharField("رقم الهاتف", max_length=40, blank=True)
    status = models.CharField("الحالة", max_length=20,
                              choices=STATUS_CHOICES, default="attending")
    companions = models.PositiveIntegerField("عدد المرافقين", default=0,
                                             validators=[MinValueValidator(0)])
    message = models.TextField("رسالة", blank=True)
    # إجابات الأسئلة الإضافية اللي صاحب الدعوة ضافها لفورم التأكيد:
    # ‎[{"i": 0, "q": "السؤال", "a": "الإجابة"}]‎
    #
    # نص السؤال بيتخزّن مع الإجابة مش رقمه بس، عشان لو السؤال اتشال أو
    # اتغيّر بعد كده يفضل الرد مفهوم — كشف قديم مكتوب فيه «٣: أيوه»
    # مالوش أي قيمة.
    answers = models.JSONField("إجابات إضافية", default=list, blank=True)
    is_approved = models.BooleanField("معتمدة للعرض", default=True)
    ip_hash = models.CharField(max_length=64, blank=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "تأكيد حضور"
        verbose_name_plural = "تأكيدات الحضور"

    def __str__(self) -> str:
        return f"{self.name} — {self.get_status_display()}"


# --------------------------------------------------------------------------
class Order(TimeStampedModel):
    STATUS_CHOICES = [
        ("new", "جديد"), ("contacted", "تم التواصل"),
        ("in_progress", "قيد التنفيذ"), ("completed", "مكتمل"),
        ("cancelled", "ملغي"),
    ]

    customer = models.ForeignKey(Customer, on_delete=models.CASCADE,
                                 related_name="orders")
    plan = models.ForeignKey(Plan, on_delete=models.PROTECT, related_name="orders")
    template = models.ForeignKey(Template, on_delete=models.SET_NULL, null=True,
                                 blank=True, related_name="orders")
    invitation = models.OneToOneField(Invitation, on_delete=models.SET_NULL, null=True,
                                      blank=True, related_name="order")

    event_type = models.CharField("نوع المناسبة", max_length=50, default="زفاف")
    event_date = models.DateField("تاريخ المناسبة", null=True, blank=True)
    names = models.CharField("أسماء أصحاب المناسبة", max_length=200, blank=True)
    message = models.TextField("ملاحظات", blank=True)
    status = models.CharField("الحالة", max_length=20,
                              choices=STATUS_CHOICES, default="new", db_index=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "طلب"
        verbose_name_plural = "الطلبات"

    def __str__(self) -> str:
        return f"طلب #{self.pk} — {self.customer.name}"

    # -- الإضافات ----------------------------------------------------------
    @property
    def addons_total(self):
        """إجمالي الإضافات بأسعارها **وقت الشراء** مش أسعارها الحالية."""
        return sum((oa.price for oa in self.order_addons.all()), Decimal("0"))

    @property
    def total_price(self):
        return (self.plan.price or Decimal("0")) + self.addons_total

    @property
    def addon_features(self) -> set[str]:
        """المزايا اللي الإضافات المتشترية بتفتحها في الدعوة."""
        return {
            oa.addon.code.strip()
            for oa in self.order_addons.select_related("addon")
            if oa.addon.code.strip()
        }


# --------------------------------------------------------------------------
class PlanAddon(TimeStampedModel):
    """إضافة اختيارية بسعر زيادة فوق سعر الباقة.

    ``code`` بيربط الإضافة بميزة حقيقية في المحرك (music, rsvp, gallery…).
    لو اتحطّت، شراء الإضافة **بيفتح** الميزة دي في الدعوة اللي هتتعمل من
    الطلب — من غير ما حد يعدّل الباقة بالإيد. وسيبها فاضية لو الإضافة
    خدمة مش ميزة (زي «تسليم خلال ٢٤ ساعة»).

    الأسعار بتتغيّر مع الوقت، عشان كده الطلب بيصوّر السعر وقت الشراء في
    ``OrderAddon`` — تعديل السعر هنا مايعيدش كتابة الطلبات القديمة.
    """

    name = models.CharField("الاسم", max_length=120)
    name_en = models.CharField("الاسم (EN)", max_length=120, blank=True)
    code = models.CharField(
        "مفتاح الميزة", max_length=40, blank=True,
        help_text="اختياري — مفتاح ميزة في المحرك (music / rsvp / gallery …). "
                  "لو اتحط، شراء الإضافة بيفتح الميزة في الدعوة.",
    )
    price = models.DecimalField("السعر", max_digits=10, decimal_places=2, default=0,
                                validators=[MinValueValidator(0)])
    description = models.CharField("وصف مختصر", max_length=200, blank=True)
    plans = models.ManyToManyField(
        Plan, blank=True, related_name="addons", verbose_name="الباقات",
        help_text="سيبها فاضية عشان الإضافة تظهر مع كل الباقات.",
    )
    is_active = models.BooleanField("مفعّلة", default=True)
    sort_order = models.PositiveIntegerField("الترتيب", default=0)

    class Meta:
        ordering = ["sort_order", "price", "id"]
        verbose_name = "إضافة"
        verbose_name_plural = "الإضافات"

    def __str__(self) -> str:
        return f"{self.name} ({self.price})"

    @property
    def display_name(self) -> str:
        return _pick(self.name, self.name_en)

    def available_for(self, plan) -> bool:
        """الإضافة متاحة للباقة دي؟ مفيش باقات محدّدة = متاحة للكل."""
        if not self.pk:
            return False
        linked = self.plans.all()
        return not linked.exists() or (plan is not None and plan in linked)


# --------------------------------------------------------------------------
class OrderAddon(models.Model):
    """إضافة متشترية في طلب — بسعرها وقت الشراء مش سعرها الحالي."""

    order = models.ForeignKey("Order", on_delete=models.CASCADE,
                              related_name="order_addons")
    addon = models.ForeignKey(PlanAddon, on_delete=models.PROTECT,
                              related_name="order_addons")
    # صورة من وقت الشراء — الاسم كمان، عشان لو الإضافة اتغيّر اسمها
    # الطلب القديم يفضل مقروء زي ما اتعمل
    name = models.CharField("الاسم وقت الشراء", max_length=120, blank=True)
    price = models.DecimalField("السعر وقت الشراء", max_digits=10, decimal_places=2,
                                default=0)

    class Meta:
        unique_together = [("order", "addon")]
        verbose_name = "إضافة الطلب"
        verbose_name_plural = "إضافات الطلب"

    def __str__(self) -> str:
        return f"{self.name or self.addon.name} — {self.price}"


# --------------------------------------------------------------------------
class SiteSetting(models.Model):
    """إعدادات الموقع العامة — سجل واحد بس.

    مش في ``settings.py`` عشان المستخدم يقدر يغيّرها من اللوحة من غير
    نشر جديد، ومش في المستند عشان دي مش بتاعة دعوة بعينها.
    """

    preview_cta_enabled = models.BooleanField("شريط «عجبك القالب؟»", default=True)
    preview_cta_text = models.CharField("النص", max_length=120,
                                        default="عجبك القالب ده؟")
    whatsapp_enabled = models.BooleanField("إظهار واتساب", default=True)
    whatsapp_number = models.CharField(
        "رقم الواتساب", max_length=30, blank=True,
        help_text="بالكود الدولي، مثال: +201559403203",
    )
    whatsapp_message = models.CharField(
        "الرسالة الجاهزة", max_length=300,
        default="السلام عليكم، عايز أطلب دعوة بقالب: {template}",
        help_text="{template} بتتبدّل باسم القالب اللي الزائر شايفه.",
    )
    facebook_enabled = models.BooleanField("إظهار فيسبوك", default=True)
    facebook_url = models.URLField("رابط صفحة فيسبوك", max_length=300, blank=True)
    instagram_enabled = models.BooleanField("إظهار إنستجرام", default=True)
    instagram_url = models.URLField("رابط إنستجرام", max_length=300, blank=True)

    # ---- الباقات في الصفحة الرئيسية
    plans_public = models.BooleanField(
        "إظهار الباقات والأسعار في الموقع", default=True,
        help_text="اقفله لو مش عايز تعلن أسعارك. قسم الباقات بيختفي من "
                  "الصفحة الرئيسية ومعاه زرار «شوف الباقات» ولينك "
                  "«الباقات» في القايمة. الباقات نفسها مابتتمسحش.",
    )

    # ---- استقبال الطلبات
    orders_enabled = models.BooleanField(
        "نموذج «اطلب دعوتك» في الموقع", default=True,
        help_text="اقفله لو بتاخد الطلبات على واتساب. القسم بيختفي من "
                  "الصفحة، وأزرار «اطلب دعوتك» بتوجّه على واتساب، "
                  "والسيرفر بيرفض أي إرسال للنموذج — مش بيتخبّى بس.",
    )

    # ---- زر واتساب العائم
    whatsapp_float_enabled = models.BooleanField(
        "زر واتساب عائم في الموقع", default=True,
        help_text="أيقونة واتساب ثابتة في ركن كل صفحات الموقع. محتاجة "
                  "«رقم الواتساب» تحت.",
    )
    whatsapp_cta_message = models.CharField(
        "رسالة الزر العائم", max_length=300,
        default="السلام عليكم، حابب أستفسر عن الدعوات الرقمية",
        blank=True,
        help_text="الرسالة الجاهزة اللي هتتكتب للزائر لما يدوس الأيقونة. "
                  "دي غير رسالة شريط «عجبك القالب؟» اللي فيها {template}.",
    )

    # ---- المظهر
    dark_mode_enabled = models.BooleanField(
        "الوضع الليلي (الدارك مود) في الموقع", default=True,
        help_text="اقفله والموقع يفضل فاتح دايماً لكل الزوار، وزرار "
                  "الشمس/القمر بيختفي من القايمة. اختيار الزائر القديم "
                  "مابيتمسحش — يرجع لو فتحته تاني.",
    )

    # ---- اللغة
    translation_enabled = models.BooleanField(
        "الترجمة (زرار العربي/English) في الموقع", default=True,
        help_text="اقفلها والموقع كله يفضل عربي لكل الزوار، وزرار اللغة "
                  "بيختفي من القايمة. السيرفر نفسه بيرجّع عربي — مش بيتخبّى بس.",
    )

    # ---- عرض القوالب في الصفحة الرئيسية
    templates_mobile_columns = models.PositiveSmallIntegerField(
        "عدد القوالب في الصف على التلفون",
        choices=[(1, "قالب واحد في الصف"), (2, "قالبين في الصف")],
        default=1,
        help_text="بيأثّر على قسم القوالب في الصفحة الرئيسية على شاشة التلفون بس.",
    )
    templates_layout = models.CharField(
        "شكل عرض القوالب في الرئيسية", max_length=12,
        choices=[("showcase", "تلفون بيشغّل القالب والقوالب حواليه"), ("grid", "شبكة كروت (الشكل القديم)")],
        default="showcase",
        help_text="التلفون: الزائر بيجرّب القالب الحقيقي جوه تلفون. الشبكة: كروت القوالب بالتصنيفات.",
    )

    # ---- قسم «اعملوا دعوتكم بذوقكم» في الرئيسية
    compose_template_ids = models.JSONField(
        "قوالب عرض التلفون في الرئيسية", default=list, blank=True,
        help_text="أرقام القوالب اللي بتظهر حوالين التلفون بالترتيب. فاضية = كل القوالب المفعّلة.",
    )

    class Meta:
        verbose_name = "إعدادات الموقع"
        verbose_name_plural = "إعدادات الموقع"

    def __str__(self) -> str:
        return "إعدادات الموقع"

    def save(self, *args, **kwargs):
        # سجل واحد بس مهما حصل. ‎objects.create()‎ بيبعت
        # ‎force_insert=True‎، ومع pk ثابت ده بيضرب ‎IntegrityError‎ لو
        # السجل موجود — فبنحوّلها لتحديث بدل ما تقع في وش اللي نده.
        self.pk = 1
        kwargs["force_insert"] = False
        super().save(*args, **kwargs)

    @classmethod
    def load(cls) -> "SiteSetting":
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj

    @property
    def whatsapp_digits(self) -> str:
        """wa.me عايز أرقام بس — من غير + ولا مسافات ولا شرط."""
        return "".join(ch for ch in self.whatsapp_number if ch.isdigit())

    @property
    def has_contact_link(self) -> bool:
        """فيه وسيلة تواصل واحدة على الأقل شغّالة؟"""
        return bool((self.whatsapp_enabled and self.whatsapp_digits)
                    or (self.facebook_enabled and self.facebook_url))

    @property
    def whatsapp_url(self) -> str:
        """رابط wa.me الجاهز للزر العائم — أو فاضي لو مفيش رقم."""
        if not (self.whatsapp_enabled and self.whatsapp_digits):
            return ""
        text = (self.whatsapp_cta_message or "").strip()
        base = f"https://wa.me/{self.whatsapp_digits}"
        return f"{base}?text={quote(text)}" if text else base

    @property
    def whatsapp_float_ready(self) -> bool:
        """الزر العائم هيظهر فعلاً؟ مفعّل + فيه رقم."""
        return bool(self.whatsapp_float_enabled and self.whatsapp_url)

    @property
    def preview_cta_ready(self) -> bool:
        """الشريط هيظهر فعلاً؟

        مفعّل **و** فيه لينك واحد على الأقل. شريط من غير أزرار ضوضاء،
        فبيتخفي بالكامل — وده كان بيحصل بالصمت: التوجل مفتوح والشريط
        مش باين ومحدش يعرف ليه. اللوحة بتحذّر من الحالة دي دلوقتي.
        """
        return bool(self.preview_cta_enabled and self.has_contact_link)


# --------------------------------------------------------------------------
def _hero_path(instance, filename: str) -> str:
    return f"home/{uuid.uuid4().hex[:12]}/{filename}"


class HomeHero(models.Model):
    """هيرو الصفحة الرئيسية — سجل واحد: الخلفية (دارك/لايت × عربي/إنجليزي) والكلام المكتوب.

    أي حقل فاضي بيرجع للقيمة الافتراضية المترجمة في الواجهة، فتعديل حقل واحد
    مابيخلّيش الباقي يفضى. الصور بتتضغط وتتحوّل WebP عند الحفظ (‎images.compress_hero‎).
    """

    IMAGE_FIELDS = ("bg_light_ar", "bg_light_en", "bg_dark_ar", "bg_dark_en")

    bg_light_ar = models.ImageField("خلفية لايت — عربي", upload_to=_hero_path, blank=True,
                                    help_text="مقاس مناسب: 1672×941 (نسبة 16:9 تقريباً). بتتضغط تلقائياً.")
    bg_light_en = models.ImageField("خلفية لايت — إنجليزي", upload_to=_hero_path, blank=True)
    bg_dark_ar = models.ImageField("خلفية دارك — عربي", upload_to=_hero_path, blank=True)
    bg_dark_en = models.ImageField("خلفية دارك — إنجليزي", upload_to=_hero_path, blank=True)

    top_ar = models.CharField("السطر الصغير — عربي", max_length=120, blank=True)
    top_en = models.CharField("السطر الصغير — إنجليزي", max_length=120, blank=True)
    main_ar = models.CharField("العنوان الرئيسي — عربي", max_length=160, blank=True)
    main_en = models.CharField("العنوان الرئيسي — إنجليزي", max_length=160, blank=True)
    sub_ar = models.CharField("الوصف — عربي", max_length=300, blank=True)
    sub_en = models.CharField("الوصف — إنجليزي", max_length=300, blank=True)
    cta_ar = models.CharField("زرار البدء — عربي", max_length=60, blank=True)
    cta_en = models.CharField("زرار البدء — إنجليزي", max_length=60, blank=True)
    plans_ar = models.CharField("زرار الباقات — عربي", max_length=60, blank=True)
    plans_en = models.CharField("زرار الباقات — إنجليزي", max_length=60, blank=True)

    # ثلاث خانات «ثقة» تحت الأزرار: قيمة + تسمية (عربي/إنجليزي)
    trust1_value_ar = models.CharField("خانة ١ — القيمة (عربي)", max_length=30, blank=True)
    trust1_label_ar = models.CharField("خانة ١ — التسمية (عربي)", max_length=60, blank=True)
    trust1_value_en = models.CharField("خانة ١ — القيمة (إنجليزي)", max_length=30, blank=True)
    trust1_label_en = models.CharField("خانة ١ — التسمية (إنجليزي)", max_length=60, blank=True)
    trust2_value_ar = models.CharField("خانة ٢ — القيمة (عربي)", max_length=30, blank=True)
    trust2_label_ar = models.CharField("خانة ٢ — التسمية (عربي)", max_length=60, blank=True)
    trust2_value_en = models.CharField("خانة ٢ — القيمة (إنجليزي)", max_length=30, blank=True)
    trust2_label_en = models.CharField("خانة ٢ — التسمية (إنجليزي)", max_length=60, blank=True)
    trust3_value_ar = models.CharField("خانة ٣ — القيمة (عربي)", max_length=30, blank=True)
    trust3_label_ar = models.CharField("خانة ٣ — التسمية (عربي)", max_length=60, blank=True)
    trust3_value_en = models.CharField("خانة ٣ — القيمة (إنجليزي)", max_length=30, blank=True)
    trust3_label_en = models.CharField("خانة ٣ — التسمية (إنجليزي)", max_length=60, blank=True)

    class Meta:
        verbose_name = "هيرو الصفحة الرئيسية"
        verbose_name_plural = "هيرو الصفحة الرئيسية"

    def __str__(self) -> str:
        return "هيرو الصفحة الرئيسية"

    @classmethod
    def load(cls) -> "HomeHero":
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj

    def save(self, *args, **kwargs):
        self.pk = 1  # سجل واحد
        previous = type(self).objects.filter(pk=1).first()
        for name in self.IMAGE_FIELDS:
            field = getattr(self, name)
            old = getattr(previous, name) if previous else None
            replaced = bool(old) and (not field or field.name != old.name)
            if field and not field._committed:           # ملف جديد لسه ماتخزّنش: نضغطه
                field.file = images.compress_hero(field.file)
                field.name = field.file.name
            if replaced:
                old.storage.delete(old.name)               # الصورة القديمة مالهاش لازمة
        super().save(*args, **kwargs)


def _invitation_video_path(video, filename: str) -> str:
    """اسم عشوائي: الرابط يوصل للي معاه الصفحة بس، ومايتخزّنش مكانه فيديو قديم في الكاش."""
    return f"invitation_videos/{uuid.uuid4().hex}.mp4"


class InvitationVideo(models.Model):
    """فيديو MP4 للدعوة، بيتصوّر بره الموقع (‎tools/invitation-video‎ على GitHub Actions).

    صف واحد لكل دعوة: طلب جديد بيستخدم نفس الصف، والفيديو القديم بيفضل شغال لحد ما الجديد يوصل.
    """

    QUEUED, RUNNING, READY, FAILED = "queued", "running", "ready", "failed"
    STATUS_CHOICES = [(QUEUED, "في الطابور"), (RUNNING, "بيتصوّر"), (READY, "جاهز"), (FAILED, "فشل")]
    ACTIVE = (QUEUED, RUNNING)
    # أطول من مهلة الشغلانة على GitHub (45 دقيقة) + وقت الطابور
    TIMEOUT = timedelta(minutes=60)

    invitation = models.OneToOneField(Invitation, on_delete=models.CASCADE, related_name="video",
                                      verbose_name="الدعوة")
    status = models.CharField("الحالة", max_length=10, choices=STATUS_CHOICES, default=QUEUED)
    # بصمة رمز المهمة، مش الرمز نفسه: بيفتح الدعوة للتصوير ويرفع الملف، وبيموت مع نهاية المهمة
    token_hash = models.CharField("بصمة الرمز", max_length=64, blank=True, db_index=True)
    progress = models.PositiveSmallIntegerField("التقدم", default=0)
    error = models.CharField("سبب الفشل", max_length=200, blank=True)
    file = models.FileField("الفيديو", upload_to=_invitation_video_path, blank=True)
    size = models.PositiveIntegerField("الحجم", default=0)
    duration = models.FloatField("المدة بالثواني", default=0)
    requested_at = models.DateTimeField("اتطلب في", default=timezone.now)
    # بصمة اللي بيبان في الدعوة وقت الطلب، عشان نعرف إن الفيديو بقى قديم
    content_hash = models.CharField("بصمة المحتوى", max_length=64, blank=True)
    made_hash = models.CharField("بصمة محتوى الفيديو الحالي", max_length=64, blank=True)
    made_at = models.DateTimeField("اتعمل في", null=True, blank=True)

    class Meta:
        verbose_name = "فيديو دعوة"
        verbose_name_plural = "فيديوهات الدعوات"

    def __str__(self) -> str:
        return f"فيديو {self.invitation}"

    @property
    def is_active(self) -> bool:
        return self.status in self.ACTIVE and timezone.now() - self.requested_at < self.TIMEOUT

    @property
    def state(self) -> str:
        """الحالة زي ما بتتعرض: مهمة عدّت مهلتها من غير رد = فشلت."""
        return self.FAILED if self.status in self.ACTIVE and not self.is_active else self.status

    @staticmethod
    def hash_token(token: str) -> str:
        return hashlib.sha256(token.encode()).hexdigest()

    @staticmethod
    def content_of(invitation) -> str:
        seen = [invitation.document, invitation.name_one, invitation.name_two, invitation.venue,
                invitation.address, str(invitation.event_date), invitation.event_type]
        return hashlib.sha256(json.dumps(seen, ensure_ascii=False, sort_keys=True).encode()).hexdigest()

    def start(self) -> str:
        """مهمة جديدة: بيرجّع الرمز (المرة الوحيدة اللي بيتشاف فيها)."""
        token = secrets.token_urlsafe(32)
        self.status, self.progress, self.error = self.QUEUED, 0, ""
        self.token_hash, self.requested_at = self.hash_token(token), timezone.now()
        self.content_hash = self.content_of(self.invitation)
        self.save()
        return token

    def fail(self, reason: str) -> None:
        self.status, self.error, self.token_hash = self.FAILED, reason[:200], ""
        self.save(update_fields=["status", "error", "token_hash"])

    def finish(self, upload, duration: float) -> None:
        old = self.file.name
        self.file.save("video.mp4", upload, save=False)
        self.status, self.progress, self.error, self.token_hash = self.READY, 100, "", ""
        self.size, self.duration, self.made_at = upload.size, duration, timezone.now()
        self.made_hash = self.content_hash
        self.save()
        if old:
            self.file.storage.delete(old)

    @classmethod
    def by_token(cls, token: str) -> "InvitationVideo | None":
        """المهمة الشغالة صاحبة الرمز ده، أو ‎None‎."""
        if not token or len(token) > 100:
            return None
        video = cls.objects.select_related("invitation").filter(token_hash=cls.hash_token(token)).first()
        return video if video and video.is_active else None
