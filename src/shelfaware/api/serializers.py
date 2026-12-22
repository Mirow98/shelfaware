from django.contrib.auth import get_user_model
from rest_framework import serializers


class MeSerializer(serializers.ModelSerializer):
    """The authenticated user."""

    class Meta:
        """Meta options."""

        model = get_user_model()
        fields = ["id", "username"]
