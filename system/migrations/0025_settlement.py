from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('system', '0024_invitation_paid_in_full'),
    ]

    operations = [
        migrations.CreateModel(
            name='Settlement',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('amount', models.DecimalField(decimal_places=2, max_digits=12, verbose_name='المبلغ المتصفّي')),
                ('created_at', models.DateTimeField(auto_now_add=True, verbose_name='وقت التصفية')),
            ],
            options={
                'verbose_name': 'تصفية',
                'verbose_name_plural': 'التصفيات',
                'ordering': ['-created_at', '-id'],
            },
        ),
    ]
