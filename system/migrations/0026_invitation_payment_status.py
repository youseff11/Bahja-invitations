from django.db import migrations, models


def carry_paid_in_full(apps, schema_editor):
    """«دفع بالكامل» القديمة بتبقى ‎paid‎ والباقي ‎unpaid‎ (الافتراضي)."""
    Invitation = apps.get_model("system", "Invitation")
    Invitation.objects.filter(paid_in_full=True).update(payment_status="paid")


def back_to_paid_in_full(apps, schema_editor):
    Invitation = apps.get_model("system", "Invitation")
    Invitation.objects.exclude(payment_status="unpaid").update(paid_in_full=True)


class Migration(migrations.Migration):

    dependencies = [
        ('system', '0025_settlement'),
    ]

    operations = [
        migrations.AddField(
            model_name='invitation',
            name='payment_status',
            field=models.CharField(
                choices=[('unpaid', 'لسه'), ('deposit', 'عربون'), ('paid', 'دفع بالكامل'),
                         ('gift', 'هدية')],
                default='unpaid', max_length=10, verbose_name='الحساب'),
        ),
        migrations.RunPython(carry_paid_in_full, back_to_paid_in_full),
        migrations.RemoveField(
            model_name='invitation',
            name='paid_in_full',
        ),
    ]
