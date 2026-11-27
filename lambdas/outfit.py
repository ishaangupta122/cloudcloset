import json
import os
import random
from urllib.parse import unquote, urlparse

import boto3


dynamodb = boto3.resource("dynamodb")
s3 = boto3.client("s3")
table = dynamodb.Table(os.environ.get("TABLE_NAME", "WardrobeItems"))
BUCKET_NAME = os.environ.get("BUCKET_NAME", "")
URL_EXPIRATION_SECONDS = 3600


def reply(status, payload):
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(payload),
    }


def scan_all():
    items = []
    response = table.scan()
    items.extend(response.get("Items", []))
    while response.get("LastEvaluatedKey"):
        response = table.scan(ExclusiveStartKey=response["LastEvaluatedKey"])
        items.extend(response.get("Items", []))
    return items


def pick(items, category):
    matches = [item for item in items if item.get("category") == category]
    return random.choice(matches) if matches else None


def add_viewable_image_url(item):
    """Return a short lived URL, supporting both new and old table records."""
    if not BUCKET_NAME:
        raise RuntimeError("BUCKET_NAME Lambda environment variable is not configured.")

    image_key = item.get("image_key")
    if not image_key:
        image_key = unquote(urlparse(item.get("image_url", "")).path).lstrip("/")
        bucket_prefix = f"{BUCKET_NAME}/"
        if image_key.startswith(bucket_prefix):
            image_key = image_key[len(bucket_prefix) :]

    if image_key:
        item["image_url"] = s3.generate_presigned_url(
            "get_object",
            Params={"Bucket": BUCKET_NAME, "Key": image_key},
            ExpiresIn=URL_EXPIRATION_SECONDS,
        )
    else:
        item["image_url"] = ""
    return item


def lambda_handler(event, context):
    try:
        items = scan_all()
        outfit = {
            "top": pick(items, "Top"),
            "bottom": pick(items, "Bottom"),
            "shoes": pick(items, "Shoes"),
        }
        outfit = {
            category: add_viewable_image_url(item) if item else None
            for category, item in outfit.items()
        }
        return reply(200, outfit)
    except Exception as exc:
        print(f"Outfit generation failed: {exc}")
        return reply(
            500,
            {
                "error": "Could not generate an outfit. Check Lambda logs and table configuration."
            },
        )
