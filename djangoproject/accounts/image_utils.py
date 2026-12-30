"""Helpers for processing user-uploaded images."""

import uuid
from io import BytesIO

from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from PIL import Image, ImageOps


MAX_IMAGE_UPLOAD_MB = 10
MAX_IMAGE_UPLOAD_BYTES = MAX_IMAGE_UPLOAD_MB * 1024 * 1024


class InvalidImageError(ValidationError):
    pass


def validate_image_upload(file):
    """Reject uploaded images larger than ``MAX_IMAGE_UPLOAD_BYTES``."""
    size = getattr(file, "size", None) if file else None
    if size is not None and size > MAX_IMAGE_UPLOAD_BYTES:
        raise ValidationError(
            f"Image is too large ({size / (1024 * 1024):.1f} MB). "
            f"Maximum size is {MAX_IMAGE_UPLOAD_MB} MB."
        )
    return file


def resize_profile_picture(field_file, *, max_size=512, quality=85, max_input_size=None):
    """Downscale + re-encode an uploaded image to a smaller JPEG, in place.

    - Honors EXIF orientation, flattens to RGB, caps the longest edge at
      ``max_size`` px, and re-encodes as optimized JPEG without metadata.
    - Must be called BEFORE the model row is saved (uses ``save=False``).
    - Raises ``InvalidImageError`` if the file can't be re-encoded, so the
      original and its metadata are never stored.
    - With ``max_input_size``, rejects longer edges before decoding the pixels.
    """
    if not field_file:
        return
    try:
        field_file.open("rb")
        field_file.seek(0)
        img = Image.open(field_file)
        if max_input_size and max(img.size) > max_input_size:
            raise InvalidImageError(f"This photo is too large. The longest side can be {max_input_size} pixels.")
        img = ImageOps.exif_transpose(img)
        img = img.convert("RGB")
        img.thumbnail((max_size, max_size), Image.LANCZOS)
        img.info = {}  # Pillow otherwise carries JPEG comments over.
        buffer = BytesIO()
        img.save(buffer, format="JPEG", quality=quality, optimize=True)
        buffer.seek(0)
    except InvalidImageError:
        raise
    except Exception as exc:
        raise InvalidImageError("This image couldn't be processed. Try a different photo.") from exc

    # Uploaded filenames can contain personal details.
    field_file.save(f"{uuid.uuid4().hex}.jpg", ContentFile(buffer.read()), save=False)
