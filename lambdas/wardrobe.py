import json
import os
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


def add_viewable_image_url(item):
    """Return a short lived URL, supporting both new and old table records."""
    if not BUCKET_NAME:
        raise RuntimeError("BUCKET_NAME Lambda environment variable is not configured.")

    image_key = item.get("image_key")
    if not image_key:
        old_image_url = item.get("image_url", "")
        image_key = unquote(urlparse(old_image_url).path).lstrip("/")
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


def scan_all():
    items = []
    response = table.scan()
    items.extend(response.get("Items", []))
    while response.get("LastEvaluatedKey"):
        response = table.scan(ExclusiveStartKey=response["LastEvaluatedKey"])
        items.extend(response.get("Items", []))
    return items


def lambda_handler(event, context):
    try:
        request_context = event.get("requestContext", {})
        method = request_context.get("http", {}).get("method", "GET")
        item_id = (event.get("pathParameters") or {}).get("item_id")

        if method == "GET":
            items = [add_viewable_image_url(item) for item in scan_all()]
            return reply(200, {"items": items})

        if method == "PUT" and item_id:
            try:
                body = json.loads(event.get("body") or "{}")
            except json.JSONDecodeError:
                return reply(400, {"error": "Request body must contain valid JSON."})

            if not isinstance(body, dict):
                return reply(400, {"error": "Request body must be a JSON object."})
            category = body.get("category")
            if not isinstance(category, str) or category not in (
                "Top",
                "Bottom",
                "Shoes",
            ):
                return reply(400, {"error": "category must be Top, Bottom, or Shoes."})
            name = body.get("name", "")
            if not isinstance(name, str) or not name.strip() or len(name.strip()) > 80:
                return reply(
                    400,
                    {"error": "Item title is required and must be 80 characters or fewer."},
                )

            result = table.update_item(
                Key={"item_id": item_id},
                UpdateExpression="SET #name = :name, #category = :category",
                ExpressionAttributeNames={
                    "#item_id": "item_id",
                    "#name": "name",
                    "#category": "category",
                },
                ExpressionAttributeValues={
                    ":name": name.strip(),
                    ":category": category,
                },
                ConditionExpression="attribute_exists(#item_id)",
                ReturnValues="ALL_NEW",
            )
            return reply(200, {"item": add_viewable_image_url(result["Attributes"])})

        if method == "DELETE" and item_id:
            table.delete_item(Key={"item_id": item_id})
            return reply(200, {"message": "Deleted"})

        return reply(400, {"error": "Unsupported wardrobe operation."})
    except dynamodb.meta.client.exceptions.ConditionalCheckFailedException:
        return reply(404, {"error": "Wardrobe item was not found."})
    except Exception as exc:
        print(f"Wardrobe request failed: {exc}")
        return reply(
            500,
            {"error": "Wardrobe operation failed. Check Lambda logs and configuration."},
        )
