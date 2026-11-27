import base64
import binascii
import json
import os
import uuid

import boto3


s3 = boto3.client("s3")
dynamodb = boto3.resource("dynamodb")
table = dynamodb.Table(os.environ.get("TABLE_NAME", "WardrobeItems"))

BUCKET_NAME = os.environ.get("BUCKET_NAME", "")
MAX_IMAGE_SIZE = 4 * 1024 * 1024
URL_EXPIRATION_SECONDS = 3600
ALLOWED_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
}
ALLOWED_CATEGORIES = {"Top", "Bottom", "Shoes"}


def reply(status, payload):
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(payload),
    }


def parse_request_body(event):
    body = event.get("body") or "{}"
    if event.get("isBase64Encoded"):
        body = base64.b64decode(body).decode("utf-8")
    return json.loads(body) if isinstance(body, str) else body


def parse_item_id(value):
    if not value:
        return str(uuid.uuid4())
    try:
        return str(uuid.UUID(value))
    except (ValueError, AttributeError, TypeError):
        return None


def lambda_handler(event, context):
    try:
        if not BUCKET_NAME:
            return reply(
                500,
                {"error": "BUCKET_NAME Lambda environment variable is not configured."},
            )

        try:
            body = parse_request_body(event)
        except (json.JSONDecodeError, UnicodeDecodeError, binascii.Error):
            return reply(400, {"error": "Request body must contain valid JSON."})

        if not isinstance(body, dict):
            return reply(400, {"error": "Request body must be a JSON object."})

        category = body.get("category")
        content_type = body.get("content_type", "image/jpeg")
        encoded_image = body.get("image", "")
        name = body.get("name", "")

        if not isinstance(content_type, str):
            return reply(400, {"error": "content_type must be a string."})
        content_type = content_type.split(";")[0].lower()
        if not isinstance(encoded_image, str):
            return reply(400, {"error": "image must be a base64 string."})
        if not isinstance(name, str):
            return reply(400, {"error": "Item title must be text."})
        name = name.strip()

        if not isinstance(category, str) or category not in ALLOWED_CATEGORIES:
            return reply(400, {"error": "category must be Top, Bottom, or Shoes."})
        if content_type not in ALLOWED_TYPES:
            return reply(400, {"error": "Use a JPEG or PNG image."})
        if not name or len(name) > 80:
            return reply(
                400,
                {"error": "Item title is required and must be 80 characters or fewer."},
            )
        if not encoded_image:
            return reply(400, {"error": "image is required."})

        maximum_encoded_length = 4 * ((MAX_IMAGE_SIZE + 2) // 3)
        if len(encoded_image) > maximum_encoded_length:
            return reply(400, {"error": "Image must be 4 MB or smaller."})

        try:
            image_data = base64.b64decode(encoded_image, validate=True)
        except (binascii.Error, ValueError):
            return reply(400, {"error": "image must contain valid base64 data."})

        if not image_data or len(image_data) > MAX_IMAGE_SIZE:
            return reply(400, {"error": "Image must be non-empty and at most 4 MB."})

        if content_type == "image/jpeg" and not image_data.startswith(b"\xff\xd8\xff"):
            return reply(400, {"error": "The selected file is not a valid JPEG image."})
        if content_type == "image/png" and not image_data.startswith(b"\x89PNG\r\n\x1a\n"):
            return reply(400, {"error": "The selected file is not a valid PNG image."})

        item_id = parse_item_id(body.get("item_id"))
        if not item_id:
            return reply(400, {"error": "item_id must be a valid UUID."})

        image_key = f"{item_id}{ALLOWED_TYPES[content_type]}"
        s3.put_object(
            Bucket=BUCKET_NAME,
            Key=image_key,
            Body=image_data,
            ContentType=content_type,
        )
        image_url = s3.generate_presigned_url(
            "get_object",
            Params={"Bucket": BUCKET_NAME, "Key": image_key},
            ExpiresIn=URL_EXPIRATION_SECONDS,
        )

        item = {
            "item_id": item_id,
            "category": category,
            "name": name,
            "image_key": image_key,
            "content_type": content_type,
            "image_url": image_url,
        }
        stored_item = {key: value for key, value in item.items() if key != "image_url"}
        table.put_item(Item=stored_item)

        return reply(
            200,
            {
                "message": "Saved successfully",
                "item_id": item_id,
                "url": image_url,
                "item": item,
            },
        )
    except Exception as exc:
        print(f"Upload failed: {exc}")
        return reply(
            500,
            {
                "error": "Upload failed. Check Lambda logs and AWS resource configuration."
            },
        )
